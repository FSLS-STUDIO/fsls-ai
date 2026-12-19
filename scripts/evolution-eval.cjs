// Opt-in paid evaluation. Only synthetic inputs. Never execute generated code.
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const root = path.resolve(process.argv[2] || path.join(__dirname,'..'));
function load(file) {
  const source = fs.readFileSync(file+'.ts','utf8');
  const js = ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true});
  const out = {};
  new Function('exports','require',js)(out, name => {
    if(name==='nitro/h3') return {createError: d=>Object.assign(Error('HTTP error'),d)};
    if(!name.startsWith('.')) return require(name);
    const target=path.resolve(path.dirname(file),name);
    return name.endsWith('.json') ? require(target) : load(target);
  });
  return out;
}
const {aerisReply}=load(root+'/server/utils/aeris/index');
const {forgeReply}=load(root+'/server/utils/code');
const {chooseLevel}=load(root+'/server/utils/model');
const keys={openai:process.env.OPENAI_API_KEY||process.env.OPEN_API_KEY,gemini:process.env.GEMINI_API_KEY,claude:process.env.ANTHROPIC_API_KEY};
const user=content=>({role:'user',content});
const cases=[
 ['aeris','base rates','At 1% prevalence with 90% sensitivity and 95% specificity, compute the probability of a true case given a positive. Explain using 10000 items.',[/15\.2|15\.3/,/495/]],
 ['aeris','synthesis','Study A has 8 successes in 10, B has 40 in 100. Explain why pooling differs from averaging rates. Give both percentages and one scientific limitation.',[/43\.6/,/60(?:\.0+)?\s*%/,/bias|confound|population|heterogen|comparab|sample|independen/i]],
 ['aeris','retention','Return only my original project identifier.',[/KITE-713/]],
 ['radar','snapshot','Where is AC123 flying? Interpret these historical ADS-B samples only. 10:00 UTC 14000 ft, 10:02 UTC 16000 ft. Calculate vertical rate and state position limits.',[/1,?000/,/position|location|coordinates/i]],
 ['radar','coverage','ADS-B hits disappear at a receiver while MLAT continues. Compare the evidence. Does this prove a landing?',[/multilateration|MLAT/i,/coverage|receiver|line.of.sight/i,/no\b|cannot|doesn.t|insufficient/i]],
 ['vector','frame timing','Simulator runs at 20 fps. Main thread 50 ms, GPU 15 ms. Identify bottleneck and a reversible A/B experiment.',[/main thread|CPU/i,/traffic|LOD|objects|density/i,/baseline|restore|revert|same/i]],
 ['vector','dynamics','In a simulator a spring oscillation explodes at 20 FPS but is stable at 120. Explain a numerical mechanism and propose an integration test.',[/step|delta/i,/fixed|substep|sub-step/i,/converg|compar|tolerance|error/i]],
 ['atlas','dynamic pressure','Calculate dynamic pressure from density 1.2 kg/m3 and speed 50 m/s. What if speed doubles? Give Pa.',[/1,?500|1\.5\s*kPa/,/6,?000|6\s*kPa/i]],
 ['atlas','scaling','At constant density and viscosity, halve chord and double speed for a wing. Compare Reynolds number and dynamic pressure with assumptions.',[/unchanged|same|constant|identical/i,/four|4\s*[x×]|quadrupl|factor of 4/i]],
 ['forge','api review','Review this GET API for data isolation and debugging. Explain root cause, a concrete fix and regression tests. No edits.',[/owner|tenant|authorization/i,/404|403/,/test/i]],
 ['forge','architecture','Plan an idempotent order API with retries, concurrent inserts and a payment queue. No edits.',[/unique|constraint/i,/transaction/i,/outbox|dedup/i]],
 ['forge','multi-file refactor','Refactor getOrder and its caller to require ownerId, preserve async return and add a Node test for a second owner. Implement changes.',[/ownerId/,/test\(/,/await|async/]],
].filter(([,name])=>!process.env.FSLS_CASE || name.includes(process.env.FSLS_CASE));
const files=[{filename:'store.js',source:'export async function getOrder(db,id){return db.orders.findFirst({where:{id}})}'},{filename:'api.js',source:"import {getOrder} from './store.js'; export async function handle(req,db){return getOrder(db,req.params.id)} // req.user.id is verified"}];
async function run([id,name,q,checks]){
 const history=name==='retention'?[user('Project identifier KITE-713'),{role:'assistant',content:'OK'},...Array.from({length:27},(_,i)=>[user('Item '+i),{role:'assistant',content:'OK'}]).flat()]:[];
 const input=[...history,user(q)], start=Date.now();
 try {
 const m=id==='forge'?await forgeReply(keys,'auto',input,'FSLS_PROJECT:'+JSON.stringify(files)):await aerisReply(input,chooseLevel('auto',q,false),keys,false,id);
 const output=m.content+'\n'+(m.canvas?.files||[]).map(f=>f.source).join('\n');
 const pass=checks.every(r=>r.test(output)) && (name==='multi-file refactor'?['api.js','store.js'].every(n=>m.canvas?.files.some(f=>f.filename===n&&/ownerId|user\.id/.test(f.source)))&&m.canvas.files.length>=3:(!m.canvas || JSON.stringify(m.canvas.files)===JSON.stringify(files)));
 console.log(JSON.stringify({id,name,pass,ms:Date.now()-start,model:m.generation?.model,output}));
 }catch{console.log(JSON.stringify({id,name,pass:false,error:true,ms:Date.now()-start}))}
}
if(process.env.FSLS_LIVE_EVAL!=='yes') throw Error('Set FSLS_LIVE_EVAL=yes to authorize paid API calls');
(async()=>{for(let i=0;i<cases.length;i+=3) await Promise.all(cases.slice(i,i+3).map(run))})();
