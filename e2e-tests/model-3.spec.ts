import {test,expect} from '@playwright/test';
import {radarLookup,liveRadar} from '../server/utils/live-radar';
import {memoryCandidate} from '../server/utils/personal-rules';

test('RADAR uses an attributed UTC observation and rejects stale positions',async()=>{
  const now=Date.parse('2026-12-24T22:00:00Z');
  const lookup=radarLookup('Find WestJet aircraft around Calgary');
  expect(lookup?.path).toBe('point/51.114/-114.02/25');
  const fetcher=async()=>Response.json({now,ac:[
    {flight:'WJA123',hex:'c00001',lat:51.2,lon:-114,seen:5,seen_pos:8,gs:220,squawk:'1200'},
    {flight:'WJA456',lat:51.5,lon:-114,seen:10,seen_pos:910},
    {flight:'ACA345',seen:5},
  ]});
  const reply=await liveRadar(lookup!,fetcher,()=>now);
  expect(reply.content).toContain('2026-12-24T21:59:52.000Z');
  expect(reply.content).toContain('220 kt');
  expect(reply.content).not.toContain('51.5000');
  expect(reply.content).not.toContain('ACA345');
  expect(radarLookup('What was DAL275 doing yesterday?')).toBeUndefined();
  expect((await liveRadar(lookup!,async()=>Response.json({now:now-900000,ac:[]}),()=>now)).content).toContain('stale');
});

test('Model 3 retains explicit memory extraction from the recovery release',()=>{
  expect(memoryCandidate('Please remember that my project is a livery catalog')).toMatchObject({category:'project',value:'a livery catalog'});
});

const account={plan:'Free',limits:{messages:40},used:{},prefs:{name:'<Pilot>'},nextReset:'2099-01-01',capabilities:[]};
for(const ready of [true,false]){
  test('mobile startup '+(ready?'uses real readiness and safely renders names':'offers retry and entry after degraded readiness'),async({page})=>{
    await page.setViewportSize({width:390,height:844});
    const user={id:'boot-test',name:'Pilot',email:'pilot@example.invalid',emailVerified:true};
    await page.route('**/api/auth/get-session*',r=>r.fulfill({json:{user,session:{userId:user.id,expiresAt:'2099-01-01T00:00:00Z'}}}));
    await page.route('**/api/account',r=>r.fulfill({json:account}));
    await page.route('**/api/startup',r=>r.fulfill({json:{chat:true,memory:ready,routing:true}}));
    await page.route('**/api/conversations',r=>r.fulfill({json:[]}));
    await page.clock.install();
    await page.goto('/');
    await expect(page.getByText('Waking up the models…',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'ENTER FSLS AI'})).toHaveCount(0);
    await page.clock.runFor(750);
    await expect(page.getByText('Supercharging intelligence…',{exact:true})).toBeVisible();
    await expect(page.getByText('Waking up the models…',{exact:true})).toHaveCount(0);
    await page.clock.runFor(6300);
    if(ready){
      await expect(page.getByText('Hello, <Pilot>.',{exact:true})).toBeVisible();
      await expect(page.getByRole('progressbar')).toHaveAttribute('value','100');
    }else{
      await expect(page.getByRole('button',{name:'Retry checks'})).toBeVisible();
      await expect(page.getByText('Your intelligence ecosystem is ready.')).toHaveCount(0);
    }
    await page.getByRole('button',{name:'ENTER FSLS AI'}).click();
    await expect(page.getByRole('textbox',{name:'Message FSLS AI'})).toBeVisible();
    await page.reload();
    await expect(page.getByText('Waking up the models…',{exact:true})).toBeVisible();
    await expect(page.getByRole('textbox',{name:'Message FSLS AI'})).toHaveCount(0);
  });
}
