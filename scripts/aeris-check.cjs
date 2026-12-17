const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const modules = new Map();
function load(file) {
  if (modules.has(file)) return modules.get(file).exports;
  const mod = { exports: {} };
  modules.set(file, mod);
  const code = ts.transpile(fs.readFileSync(file, 'utf8'), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  });
  const localRequire = name => {
    if (name === 'nitro/h3') return { createError: details => Object.assign(Error(details.data.detail), details) };
    if (name === '../gemini') return { geminiModel: () => 'gemini-mock', askGemini: async (key, request) => {
      assert.equal(key, 'gemini-key');
      assert.equal(request.assistant, 'aeris');
      if (request.input.at(-1).content === 'Fallback test') throw Error('Temporary Gemini error');
      return { answer: 'Everyday Gemini answer' };
    } };
    if (name === '../openai') return { askOpenAI: async () => ({ answer:'Everyday OpenAI answer' }) };
    if (name === '../chat-tools') return { runChatTool: async (tool, provider, keys, prompt) => {
      assert.equal(tool, 'web');
      assert.match(prompt, /primary sources/);
      if (provider === 'gemini') throw Error('No cited results');
      return { answer: { content: 'Web answer with a [source](https://example.com/).' } };
    } };
    if (!name.startsWith('.')) return require(name);
    const resolved = path.resolve(path.dirname(file), name);
    return name.endsWith('.json') ? require(resolved) : load(resolved + '.ts');
  };
  new Function('exports', 'require', 'module', code)(mod.exports, localRequire, mod);
  return mod.exports;
}

const { aerisReply, shouldSearch } = load(path.join(root, 'server/utils/aeris/index.ts'));
const { retrieve, ldbDirectoryNotes } = load(path.join(root, 'server/utils/aeris/retrieval.ts'));
const user = content => ({ role: 'user', content });
async function main() {
  delete process.env.AERIS_CF_ACCOUNT_ID;
  delete process.env.AERIS_CF_API_TOKEN;
  global.fetch = () => { throw Error('Catalog mode must not fetch'); };
  assert.equal(retrieve('How does ADS-B Out work?')[0].id, 'ads-b');
  assert.equal(retrieve('How does it work?', 'What is ADS-B?')[0].id, 'ads-b');
  assert.equal(retrieve('Tell me about TRACK')[0].id, 'track');
  assert.match(ldbDirectoryNotes('LDB WJA B38M', retrieve('LDB WJA B38M')), /WestJet[\s\S]*737-MAX-8/);
  assert.match((await aerisReply([user('Boeing 777 wingspan')], 'high')).content, /does not contain verified figures/);
  const track = await aerisReply([user('Tell me about TRACK')], 'low');
  assert.equal(track.provider, 'aeris');
  assert.match(track.content, /no verified information on TRACK coverage/);
  assert.match((await aerisReply([user('How do photosynthesis and respiration differ?')], 'low')).content, /catalog mode/);

  const keys = { gemini:'gemini-key', openai:'openai-key' };
  assert.equal((await aerisReply([user('Explain photosynthesis')], 'low', keys)).content, 'Everyday Gemini answer');
  assert.equal((await aerisReply([user('Fallback test')], 'medium', keys)).content, 'Everyday OpenAI answer');
  assert.equal(shouldSearch('What is a sunflower?'), false);
  assert.equal(shouldSearch('What happened today?'), true);
  assert.match((await aerisReply([user('What happened today?')], 'low', keys)).content, /Web answer/);
  assert.match((await aerisReply([user('Explain gravity')], 'low', keys, true)).content, /Web answer/);
  await assert.rejects(() => aerisReply([user('Search the web')], 'low', {}), { statusCode: 502 });

  process.env.AERIS_CF_ACCOUNT_ID = 'a'.repeat(32);
  process.env.AERIS_CF_API_TOKEN = 'mock-token';
  global.fetch = async (url, init) => {
    assert.match(url, /^https:\/\/api\.cloudflare\.com\//);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers.Authorization, 'Bearer mock-token');
    const payload = JSON.parse(init.body);
    assert.equal(payload.messages.at(-1).role, 'user');
    assert.match(payload.messages[0].content, /Meta Llama/);
    assert.ok(payload.messages.some(message => message.content === 'Please explain the basics.'));
    return Response.json({ success: true, result: { response: 'Here are the basics.' } });
  };
  const general = await aerisReply([user('Please explain the basics.'), { role: 'assistant', content: 'Of botany?' }, user('Yes.')], 'medium');
  assert.match(general.content, /Here are the basics/);
  assert.doesNotMatch(general.content, /mock-token/);
  global.fetch = async () => new Response(null, { status: 503 });
  assert.match((await aerisReply([user('Explain ADS-B')], 'low')).content, /matching catalog notes/);
  await assert.rejects(() => aerisReply([user('Explain photosynthesis')], 'high'), { statusCode: 502 });
  console.log('AERIS checks passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
