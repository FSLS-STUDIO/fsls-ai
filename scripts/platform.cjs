const {neon}=require('@neondatabase/serverless');
const fs=require('node:fs'),assert=require('node:assert/strict');
const sql=neon(process.env.DATABASE_URL);
const test=process.argv[2]==='test';
const schema=test?'fsls2_test_'+require('node:crypto').randomBytes(6).toString('hex'):'fsls2';
const q=(s,p=[])=>sql.query(s.replaceAll('fsls2',schema),p);
async function run(){
 if(!test && process.argv[2]!=='install')throw Error('Choose test or install');
 const [ddl,...functions]=fs.readFileSync(__dirname+'/platform.sql','utf8').split('-- split');
 const statements=[...ddl.replace(/^--.*$/gm,'').split(';').filter(x=>x.trim()),...functions];
 if(!test) statements.push(`insert into fsls2.accounts(uid,email,joined) select id::text,email,"createdAt" from neon_auth."user" where "emailVerified"`,
 `insert into fsls2.events(uid,rid,at,assistant,tier,state,units) select owner_id::text,gen_random_uuid(),last_request,'legacy','Free','ok',jsonb_build_object('messages',requests) from public.fsls_chat_usage where usage_day=current_date and requests>0`);
 await sql.transaction(statements.map(s=>q(s)));
 if(!test)return console.log('Installed');
 try{
 await q("insert into fsls2.accounts(uid,email) values('test','test@example.invalid')");
 const snapshot=async()=> (await q("select fsls2.snapshot('test',false) s"))[0].s;
 const manage=(op,data={})=>q("select fsls2.manage('founder','test',$1,$2::jsonb)",[op,JSON.stringify(data)]);
 assert.equal((await snapshot()).plan,'Free');
 await q("update fsls2.accounts set status='pending'");
 await manage('approve');assert.equal((await snapshot()).plan,'Pro');
 await manage('revoke');assert.equal((await snapshot()).plan,'Free');
 await manage('override',{messages:1,seconds:0,concurrent:5});
 const reserve=async (r,units={messages:1})=>(await q("select fsls2.reserve('test',false,$1,'forge',$2,1) r",[r,JSON.stringify(units)]))[0].r;
 const uuid=require('node:crypto').randomUUID;
 assert.match(await reserve(uuid(),{messages:1,deep:1}),/deep/);
 const ids=Array.from({length:5},()=>uuid());
 const results=await Promise.all(ids.map(id=>reserve(id)));
 assert.equal(results.filter(x=>x==='ok').length,1);
 assert.match(await reserve(ids[results.indexOf('ok')]),/Duplicate/);
 assert.equal((await snapshot()).used.messages,1);
 await q("update fsls2.events set state='failed'");assert.equal(await reserve(uuid()),'ok');
 await q("update fsls2.events set at=now()-interval '26 hours'");assert.equal(await reserve(uuid()),'ok');
 await manage('reset');await q("update fsls2.settings set config=config||'{\"dailyMicros\":0}'");
 assert.match(await reserve(uuid()),/spending/);
 await manage('suspend');assert.match(await reserve(uuid()),/unavailable/);
 assert.equal((await q('select * from fsls2.audit')).length,5);
 console.log('Passed plans, audit, overrides, quotas, concurrency, deduplication, refund, rollover, cap and suspension');
 }finally{await q('drop schema fsls2 cascade')}
}
run().catch(e=>{console.error(e.code,e.message.slice(0,180),e.where);process.exitCode=1})
