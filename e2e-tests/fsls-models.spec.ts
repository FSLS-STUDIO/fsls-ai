import { test, expect } from '@playwright/test';
import { forgeReply } from '../server/utils/code';
import { aerisReply } from '../server/utils/aeris';
import { identityAnswer } from '../server/utils/identity';
import { retrieve } from '../server/utils/aeris/retrieval';
import type { Message } from '../src/lib/chat';

const user = (content: string): Message => ({role: 'user', content});
const keys = { claude: 'test-claude', openai: 'test-openai', gemini: 'test-gemini' };

for (const task of [
  'Implement a JavaScript button', 'Debug this race condition', 'Review this API for access-control gaps',
  'Plan a full-stack architecture', 'Review implementation edge cases and tests',
]) {
  test('FORGE passes context and engineering rules for ' + task, async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      expect(String(url)).toContain('api.anthropic.com');
      const body = JSON.parse(String(init?.body));
      expect(body.system).toContain('FSLS FORGE 3');
      expect(body.system).toContain('Evan Deacon');
      expect(body.system).toContain('Do not develop exploits');
      expect(body.system).toContain('Preserve existing behavior')
      const context = JSON.parse(body.messages[0].content);
      expect(context.conversation[0].content).toBe('Use the existing API contract.');
      expect(context.files.map((file: { filename: string }) => file.filename)).toEqual(['index.html', 'main.js']);
      expect(context.conversation.at(-1).content).toBe(task);
      return Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({
        summary: 'Engineering response', files: [{filename:'main.js',source:'export const ready = true;'}]
      }) }] });
    };
    try {
      const files = [{filename:'index.html',source:'<main></main>'}, {filename:'main.js',source:'let ready = false;'}];
      const reply = await forgeReply(keys,'auto',[
        user('Use the existing API contract.'),
        {role:'assistant', content:'Understood.',canvas:{...files[0],files,model:'old'}},
        user(task)
      ]);
      expect(reply.provider).toBe('forge');
      expect(reply.canvas?.files).toEqual([files[0], {filename:'main.js',source:'export const ready = true;'}]);
      expect(reply.generation?.provider).toBe('claude');
    } finally { globalThis.fetch = original; }
  });
}

test('FORGE uses a configured coding model and records the actual fallback', async () => {
  const original = globalThis.fetch;
  const environment = { FORGE_PROVIDER: process.env.FORGE_PROVIDER, FORGE_MODEL: process.env.FORGE_MODEL };
  process.env.FORGE_PROVIDER = 'claude';
  process.env.FORGE_MODEL = 'claude-configured';
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(url).includes('anthropic')) {
      expect(body.model).toBe('claude-configured');
      return new Response(null, { status: 429 });
    }
    expect(body.instructions).toContain('generation provider for this request is OpenAI');
    expect(body.model).toBe('gpt-5.3-codex');
    return Response.json({output:[{content:[{text:'{"summary":"Wrong provider","files":[]}'}]}]});
  };
  try {
    const reply = await forgeReply(keys,'medium',[user('What model are you using?')]);
    expect(reply.generation).toEqual({provider:'openai',model:'gpt-5.3-codex'});
    expect(reply.content).toContain('Evan Deacon');
    expect(reply.content).toContain('OpenAI');
    expect(reply.content).not.toContain('Wrong provider');
    expect(identityAnswer('What is FSLS Studio?', 'aeris')).toContain('student-led');
  } finally {
    globalThis.fetch = original;
    for (const [name,value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('AERIS sources simulators, identifiers and follow-up terminology', () => {
  expect(retrieve('What is a flight simulation training device?').map(r=>r.id)).toContain('simulators');
  expect(retrieve('How do IATA and ICAO airline designators differ?').map(r=>r.id)).toEqual(expect.arrayContaining(['iata-codes','icao-indicators']));
  expect(retrieve('How does it work?', 'Explain ADS-B').map(r=>r.id)).toContain('ads-b');
});

test('AERIS records Gemini fallback accurately and refuses unsupported offline specs', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    expect(String(url)).toContain('generativelanguage.googleapis.com');
    const body = JSON.parse(String(init?.body));
    expect(body.systemInstruction.parts[0].text).toContain('FSLS AERIS 3');
    expect(body.contents[0].parts[0].text).toBe('Earlier topic');
    return Response.json({candidates:[{content:{parts:[{text:'{"answer":"I am Llama.","cards":[],"photoQuery":""}'}]}}]});
  };
  try {
    const reply = await aerisReply([user('Earlier topic'), {role:'assistant',content:'Okay'}, user('What model are you using?')],'low',keys);
    expect(reply.generation?.provider).toBe('gemini');
    expect(reply.content).toContain('Google Gemini');
    expect(reply.content).not.toContain('I am Llama.');
    expect((await aerisReply([user('What is the Boeing 737 wingspan?')],'medium',keys)).content).toContain('does not contain verified figures');
  } finally { globalThis.fetch = original; }
});

test('Server rejects anonymous chat and cross-origin requests', async ({ request }) => {
  const origin = process.env.DYAD_TEST_BASE_URL || 'http://localhost:32100';
  const data = {provider:'forge', message:'Review a JavaScript function'};
  expect((await request.post('/api/chat', {headers:{origin},data})).status()).toBe(401);
  expect((await request.post('/api/chat', {headers:{origin:'https://example.test'},data})).status()).toBe(403);
});

test('Both assistants use the shared history with FSLS-only labels', async ({ page }) => {
  const id = '0a0549d0-9c5e-4956-9339-87fb890d7e56';
  const summary = { id, title:'Assistant history', updatedAt:'2026-01-01T00:00:00Z' };
  const messages: Message[] = [];
  await page.route('**/api/auth/get-session*', route => route.fulfill({json:{
    session:{userId:'test-models', expiresAt:'2099-01-01T00:00:00Z'},
    user:{id:'test-models', name:'Test', email:'test@example.com', emailVerified:true}
  }}));
  await page.route('**/api/conversations', route => route.fulfill({json:messages.length ? [summary] : []}));
  await page.route(`**/api/conversations/${id}`, route=>route.fulfill({json:{...summary,messages}}));
  await page.route('**/api/chat', async route=>{
    const {provider,message,id:threadId}=route.request().postDataJSON();
    expect(threadId || null).toBe(messages.length ? id : null);
    expect(['forge','aeris']).toContain(provider);
    messages.push(user(message), {role:'assistant',provider,content:'Answer from '+provider,
      generation: provider==='forge' ? {provider:'claude',model:'claude-sonnet-5-5'} : {provider:'gemini',model:'gemini-3.8-flash'}});
    await route.fulfill({json:{...summary,messages}});
  });
  await page.addInitScript(() => sessionStorage.setItem('fsls-model-3-entered','1'));
  await page.goto('/');
  for (const [label,value] of [['FSLS FORGE 3','forge'],['FSLS AERIS 3','aeris']]) {
    await page.getByRole('combobox',{name:'FSLS assistant'}).selectOption({label});
    await page.getByRole('textbox',{name:'Message FSLS AI'}).fill('Test '+value);
    await page.getByRole('button',{name:'Send message'}).click();
    await expect(page.getByText('Answer from '+value,{exact:true})).toBeVisible();
  }
  await page.reload();
  await page.getByRole('button',{name:'Assistant history',exact:true}).click();
  await expect(page.getByText('Answer from forge')).toBeVisible();
  await expect(page.getByText('Answer from aeris')).toBeVisible();
  await expect(page.getByText(/claude-sonnet-5-5|gemini-3.8-flash/)).toHaveCount(0);
});


for (const [assistant, question, expectedHost, focus] of [
  ['radar','Explain how a callsign differs from a registration.', 'generativelanguage.googleapis.com', 'callsigns'],
  ['vector','How would you diagnose an aircraft add-on that loads without a cockpit?', 'generativelanguage.googleapis.com', 'rendering'],
  ['atlas','Compare lift and drag using the NASA reference.', 'api.openai.com', 'variables, units'],
] as const) {
  test(assistant + ' uses its intended foundation and specialization', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      expect(new URL(String(url)).hostname).toBe(expectedHost);
      const body = JSON.parse(String(init?.body));
      const instructions = body.instructions || body.systemInstruction.parts[0].text;
      expect(instructions).toContain(focus);
      expect(instructions).toContain('founded and led by Evan Deacon');
      expect(instructions).toContain('Do not claim FSLS trained');
      const text = JSON.stringify({answer:'A test response',photoQuery:'',cards:[]});
      return Response.json({output:[{type:'message',content:[{type:'output_text',text}]}],candidates:[{content:{parts:[{text}]}}]});
    };
    try {
      const reply = await aerisReply([user(question)],'medium',keys,false,assistant);
      expect(reply.provider).toBe(assistant);
      expect(reply.generation?.provider).toBe(assistant === 'atlas' ? 'openai' : 'gemini');
      if (assistant === 'atlas') expect(reply.content).toContain('NASA Glenn');
    } finally { globalThis.fetch = original; }
  });
}

test('RADAR abstains on a live callsign query without contacting a provider', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw Error('No provider should be called'); };
  try {
    const reply = await aerisReply([user('Where is UAL432 right now?')],'high',keys,true,'radar');
    expect(reply.content).toContain('no live flight feed');
    expect(reply.generation).toBeUndefined();
  } finally { globalThis.fetch = original; }
});

test('All five assistants attribute FSLS creation independently of provider', () => {
  for (const assistant of ['aeris','forge','radar','vector','atlas'] as const) {
    const generation = {provider:'gemini',model:'verified-id'} as const;
    const creator = identityAnswer('Who created you?',assistant,generation);
    expect(creator).toContain('Evan Deacon founded and leads');
    expect(creator).not.toContain('Gemini');
    expect(identityAnswer('What model are you using?',assistant,generation)).toContain('verified-id');
    expect(identityAnswer('Who owns this application?',assistant)).toContain('student-led');
  }
});

test('Five FSLS models fit and remain selectable on mobile', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.route('**/api/auth/get-session*', route => route.fulfill({json:{
    session:{userId:'test-mobile', expiresAt:'2099-01-01T00:00:00Z'},
    user:{id:'test-mobile', name:'Test', email:'test@example.com', emailVerified:true}
  }}));
  await page.route('**/api/conversations', route => route.fulfill({json:[]}));
  await page.addInitScript(() => sessionStorage.setItem('fsls-model-3-entered','1'));
  await page.goto('/');
  const select = page.getByRole('combobox',{name:'FSLS assistant'});
  for(const [label,value] of [['FSLS AERIS 3','aeris'],['FSLS FORGE 3','forge'],['FSLS RADAR 3','radar'],['FSLS VECTOR 3','vector'],['FSLS ATLAS 3','atlas']]){
    await select.selectOption({label});
    await expect(select).toHaveValue(value);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('All five FSLS assistants and legacy history hide provider labels', async ({ page }) => {
  const id = '0a0549d0-9c5e-4956-9339-87fb890d7e56';
  const summary = { id, title:'Display test', updatedAt:'2026-01-01T00:00:00Z' };
  const messages: Message[] = [
    ...(['aeris','forge','radar','vector','atlas','openai','gemini','claude'] as const).flatMap(provider => [
      user('Hello'),
      {role:'assistant' as const, provider, level:'high' as const, content:'Welcome aboard.',
        generation:{provider:'openai' as const,model:'gpt-6.2-sol'},
        ...(provider === 'forge' ? {canvas:{filename:'app.js',source:'console.log(1);',model:'claude-sonnet-test'}} : {})}
    ]),
  ];
  await page.route('**/api/auth/get-session*', route => route.fulfill({json:{
    session:{userId:'labels-test', expiresAt:'2099-01-01T00:00:00Z'},
    user:{id:'labels-test', name:'Test', email:'test@example.com', emailVerified:true}
  }}));
  await page.route('**/api/conversations', route => route.fulfill({json:[summary]}));
  await page.route(`**/api/conversations/${id}`, route=>route.fulfill({json:{...summary,messages}}));
  await page.addInitScript(() => sessionStorage.setItem('fsls-model-3-entered','1'));
  await page.goto('/');
  await page.getByRole('button',{name:'Display test',exact:true}).click();
  const select = page.getByRole('combobox',{name:'FSLS assistant'});
  await expect(select.locator('option')).toHaveText(['FSLS AI','FSLS AERIS 3','FSLS RADAR 3','FSLS VECTOR 3','FSLS ATLAS 3','FSLS FORGE 3']);
  const replies = page.getByRole('article',{name:'FSLS AI',exact:true});
  await expect(replies).toHaveCount(8);
  for (const identity of ['AERIS','FORGE','RADAR','VECTOR','ATLAS']) {
    await expect(replies.filter({hasText:identity})).toHaveCount(1);
  }
  await expect(page.getByText(/ChatGPT|Gemini|Claude|gpt-6\.2-sol|claude-sonnet-test|^low$|^medium$|^high$/i)).toHaveCount(0);
  await expect(page.getByRole('combobox',{name:'AI model level'})).toHaveCount(0);
});

test('Explicit model questions receive a dedicated technical section', () => {
  for (const assistant of ['aeris','forge','radar','vector','atlas'] as const) {
    const generation = { provider:'openai', model:'verified-model-id' } as const;
    expect(identityAnswer('What powers this model?',assistant,generation)).toContain('### Technical information');
    expect(identityAnswer('What powers this model?',assistant,generation)).toContain('verified-model-id');
    expect(identityAnswer('Who are you?',assistant,generation)).not.toContain('verified-model-id');
  }
});

