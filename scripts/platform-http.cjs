// Run only against an isolated, randomly named schema. No production auth or model secrets in the test server.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const sql=require('@neondatabase/serverless').neon(process.env.DATABASE_URL);
const schema='fsls2_http_'+crypto.randomBytes(8).toString('hex');
const tmp=fs.mkdtempSync(path.join(process.cwd(),'.output','fixture-'));
const tokens=[crypto.randomUUID(),crypto.randomUUID()];
const ids=[crypto.randomUUID(),crypto.randomUUID()];
const auth=http.createServer((req,res)=>{
 const i=tokens.indexOf(req.headers.cookie?.split('=')[1]);
 res.setHeader('content-type','application/json');
 res.end(JSON.stringify(i<0?null:{user:{id:ids[i],email:i+'@example.invalid',emailVerified:true,name:'Test'}}));
});
async function main(){
 const [ddl,...fn]=fs.readFileSync(__dirname+'/platform.sql','utf8').replaceAll('fsls2',schema).split('-- split');
 const statements=[...ddl.replace(/^--.*$/gm,'').split(';').filter(s=>s.trim()),...fn,
 'create table '+schema+'.fsls_conversations(id uuid default gen_random_uuid(),owner_id text,title text,messages jsonb,updated_at timestamptz default now())',
 'create table '+schema+'.fsls_chat_images(id uuid,conversation_id uuid,image bytea)'];
 const personal=fs.readFileSync(__dirname+'/personal.sql','utf8').split(';').map(s=>s.trim()).filter(s=>s&&!['BEGIN','COMMIT'].includes(s)).map(s=>s.replaceAll('fsls2.',schema+'.').replaceAll('public.fsls_',schema+'.fsls_'));
 await sql.transaction([...statements,...personal].map(s=>sql.query(s)));
 let child;
 try{
 fs.cpSync('.output/server',tmp,{recursive:true});
 for(const file of fs.readdirSync(tmp,{recursive:true}).filter(f=>f.endsWith('.mjs'))){
 const name=path.join(tmp,file);
 const original=fs.readFileSync(name,'utf8');
 const modified=original.replaceAll('fsls2.',schema+'.').replaceAll('public.fsls_',schema+'.fsls_');
 if(modified!==original)fs.writeFileSync(name,modified);
 }
 await new Promise(r=>auth.listen(0,'127.0.0.1',r));
 const port=32000+crypto.randomInt(1000),origin='http://127.0.0.1:'+port;
 child=require('child_process').spawn(process.execPath,[path.join(tmp,'index.mjs')],{windowsHide:true,stdio:['ignore','ignore','inherit'],env:{SystemRoot:process.env.SystemRoot,FSLS_FOUNDER_ID:ids[1],HOST:'127.0.0.1',PORT:String(port),DATABASE_URL:process.env.DATABASE_URL,NEON_AUTH_BASE_URL:'http://127.0.0.1:'+auth.address().port}});
 async function call(route,i,body,expected=200){
 const r=await fetch(origin+'/api/'+route,{method:body?'POST':'GET',headers:{origin,cookie:'test='+tokens[i],'content-type':'application/json'},body:body&&JSON.stringify(body)});
 assert.equal(r.status,expected,route+' got '+r.status+' expected '+expected);return r.json();
 }
 for(let i=0;i<60;i++){try{await fetch(origin);break}catch{await new Promise(r=>setTimeout(r,100))}}
 assert.equal((await call('account',0)).plan,'Free');
 await call('account',0,{action:'request',plan:'Pro'},400);
 await call('account',0,{action:'request'});
 const change={action:'approve',uid:ids[0],detail:{}};
 await call('control',0,change,403);
 const dashboard=await call('control',1);
 assert.equal(dashboard.users[0].status,'pending');
 await call('control',1,change);
 assert.equal((await call('account',0)).plan,'Pro');
 await call('control',1,{...change,action:'revoke'});
 assert.equal((await call('account',0)).plan,'Free');
 await call('control',1,{action:'configure',detail:{...dashboard.settings.config,global:{...dashboard.settings.config.global,seconds:0,messages:1}}});
 await call('chat',0,{provider:'aeris',deep:true,message:'Find sources'},429);
 const saved=await call('chat',0,{provider:'radar',message:'Where is AC123 right now?'});
 assert.equal(saved.messages.length,2);
 assert.equal((await call('account',0)).used.messages,1);
 await call('chat',0,{provider:'aeris',message:'test'},429);
 assert.equal((await call('conversations/'+saved.id,0)).messages.length,2);
 await call('control',1,{action:'rollback',detail:{version:1}});
 assert.equal((await call('control',1)).settings.config.global.messages,40);
 await sql.query("update "+schema+".settings set config=jsonb_set(config,'{global,seconds}','0') where version=(select max(version) from "+schema+".settings)");
 const temporary=await call('chat',0,{temporary:true,provider:'radar',message:'Where is CA123 right now?'});
 assert.equal(temporary.temporary,true);
 assert.equal((await call('conversations',0)).length,1);
 assert.equal((await call('title',1,{id:saved.id})).updated,false);
 assert.equal((await call('title',0,{id:saved.id})).updated,true);
 assert.equal((await call('title',0,{id:saved.id})).updated,false);
 await call('conversations/'+saved.id,1,undefined,404);
 await sql.query('update '+schema+'.accounts set prefs=$1 where uid=$2',[{personal:{memoryEnabled:true,historyEnabled:true}},ids[0]]);
 const {personalContext}=await import(require('node:url').pathToFileURL(path.join(tmp,'_chunks','personal.mjs')).href);
 const introduced=await call('chat',0,{provider:'aeris',message:'My name is Test Pilot.'});
 assert.equal((await personalContext(ids[0],null,'What is my name?',{memoryEnabled:true})).memories[0].value,'Test Pilot');
 assert.equal((await personalContext(ids[1],null,'What is my name?',{memoryEnabled:true})).memories.length,0);
 assert.equal((await personalContext(ids[0],null,'What is my name?',{memoryEnabled:false})).memories.length,0);
 assert.equal((await personalContext(ids[0],null,'What did I tell you about Pilot?',{historyEnabled:true})).excerpts[0].id,introduced.id);
 await sql.query('delete from '+schema+'.fsls_conversations where id=$1',[introduced.id]);
 assert.equal((await personalContext(ids[0],null,'What did I tell you about Pilot?',{historyEnabled:true})).excerpts.length,0);
 const manual=await call('chat',0,{provider:'aeris',message:'A discussion about models'});
 await sql.query("update "+schema+".fsls_conversations set title='Manual name',title_state='manual' where id=$1",[manual.id]);
 assert.equal((await call('title',0,{id:manual.id})).updated,false);
 assert.equal((await call('memory',0))[0].value,'Test Pilot');
 assert.equal((await call('memory',1)).length,0);
 await call('memory',1,{action:'edit',key:'name',value:'Other name'},404);
 assert.equal((await call('memory',0,{action:'edit',key:'name',value:'New Pilot'}))[0].value,'New Pilot');
 await call('chat',0,{message:'Forget my name'});
 assert.equal((await call('memory',0)).length,0);
 console.log('HTTP passed personal memory isolation, edit and forget, temporary chat and asynchronous titles');
 console.log('HTTP passed default plan, forged plan rejection, founder approval/revoke, config, quotas, save, history and rollback');
 }finally{child?.kill();auth.close();await sql.query('drop schema '+schema+' cascade');fs.rmSync(tmp,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1});
