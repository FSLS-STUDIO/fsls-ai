import {test,expect} from '@playwright/test';
import {projectCheck} from '../server/utils/project-check';
import {meter} from '../server/utils/meter';
import {prepare} from '../server/utils/dispatch';
import type {Profile} from '../server/utils/platform';

test('Generation 2 maps language and dependency conflicts',()=>{
 const report=projectCheck([{filename:'src/main.py',source:'print(1)'},{filename:'package.json',source:JSON.stringify({dependencies:{react:'18'},devDependencies:{react:'19'}})}]);
 expect(report.inventory[0].language).toBe('Python');
 expect(report.warnings).toContain('Conflicting dependency versions for react');
});
test('meter combines provider response formats across attempts',()=>{
 const m=meter();
 m.record('gemini',{usageMetadata:{promptTokenCount:40,totalTokenCount:100}});
 m.record('openai',{usage:{input_tokens:25,output_tokens:10}});
 expect(m.totals.input).toBe(65);expect(m.totals.output).toBe(70);
});
test('deep research requires and performs two cited web passes',async()=>{
 const prior=globalThis.fetch,env=process.env.GEMINI_API_KEY;
 process.env.GEMINI_API_KEY='mock';
 let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({candidates:[{content:{parts:[{text:'Verified '+calls}]},groundingMetadata:{groundingChunks:[{web:{uri:'https://example.org/evidence',title:'Source'}}]}}]})};
 try{
 const m=meter();
 const j=prepare({provider:'aeris',mode:'auto',tool:'chat',deep:true},[{role:'user',content:'Compare airport codes'}],{rule:{provider:'gemini'},prefs:{},plan:'Pro'} as Profile,m.record);
 expect(j.units.web).toBe(2);expect(j.units.deep).toBe(1);
 const r=await j.run();expect(calls).toBe(2);expect(r.answer.content).toContain('Verified 2');expect(r.answer.content).toContain('Initial research');
 }finally{globalThis.fetch=prior;if(env===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=env}
});
test('anonymous control requests fail closed',async({request})=>{
 expect((await request.get('/api/control')).status()).toBe(401);
 expect((await request.get('/api/account')).status()).toBe(401);
});
test('daily usage, upgrade request and settings work on mobile',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const user={id:'example',emailVerified:true,name:'Test',email:'test@example.invalid'};
 await page.route('**/api/auth/get-session*',r=>r.fulfill({json:{user,session:{userId:user.id,expiresAt:'2099-01-01T00:00:00Z'}}}));
 await page.route('**/api/conversations',r=>r.fulfill({json:[]}));
 let status='none',prefs={};
 await page.route('**/api/account',r=>{
 if(r.request().method()==='POST'){
 const body=r.request().postDataJSON();if(body.action==='request')status='pending';else prefs=body.prefs;
 }
 return r.fulfill({json:{status,plan:'Free',prefs,capabilities:[],limits:{messages:40},used:{messages:40},nextReset:new Date(Date.now()+3600000).toISOString()}});
 });
 await page.addInitScript(() => sessionStorage.setItem('fsls-model-3-entered','1'));
  await page.goto('/');
 await expect(page.getByRole('button',{name:'Send message'})).toBeDisabled();
 await page.getByRole('button',{name:'Open conversations'}).click();
 await page.getByRole('button',{name:'Daily usage'}).click();
 await expect(page.getByRole('dialog',{name:/FSLS AI Model 3/}).getByRole('progressbar')).toHaveAttribute('aria-valuenow','100');
 await expect(page.getByText('Control Center')).toHaveCount(0);
 await page.getByText('Request Pro access').click();
 await expect(page.getByText(/Pro request · pending/)).toBeVisible();
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await page.getByLabel('Display name').fill('Pilot');
 await page.getByText('Save preferences').click();
 await expect.poll(()=>prefs).toMatchObject({name:'Pilot'});
 await page.route('**/api/memory',r=>r.fulfill({json:[]}));
 await page.getByRole('button',{name:'Personalization',exact:true}).click();
 await page.getByLabel('Base personality').selectOption('Technical');
 await page.getByLabel('Enable personal memory').check();
 await page.getByRole('button',{name:'Save personalization',exact:true}).click();
 await expect.poll(()=>prefs).toMatchObject({personal:{personality:'Technical',memoryEnabled:true}});
});
