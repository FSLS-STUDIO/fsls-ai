import { test,expect } from '@playwright/test';
import { evidence } from '../server/utils/evidence';
import { projectCheck } from '../server/utils/project-check';
import { workingContext, analysisLevel } from '../server/utils/model';
import { forgeReply } from '../server/utils/code';
import { aerisReply } from '../server/utils/aeris';

test('rank complete exchanges within budget and honor later corrections',()=>{
  const messages = Array.from({length:80},(_,i)=>[
    {role:'user' as const,content:'item '+i+(i===17?' preserve coolant':'')},
    {role:'assistant' as const,content:'a'.repeat(1600)}
  ]).flat();
  const result=workingContext([...messages,{role:'user',content:'Change coolant'}],false);
  expect(result[0].content).toBe('item 0');
  expect(result.some(m=>m.content==='item 17 preserve coolant')).toBeTruthy();
  expect(result.at(-1)?.content).toBe('Change coolant');
  expect(result.reduce((n,m)=>n+m.content.length,0)).toBeLessThanOrEqual(48000);
  expect(analysisLevel('Compare and verify','low','aeris')).toBe('high');
});
test('dimensioned calculations require matching units and valid time intervals',()=>{
  expect(evidence('atlas','dynamic pressure density 1 kg/m³ speed 10 m/s')).toContain('50 Pa');
  expect(evidence('atlas','dynamic pressure density 1 kg/m³ speed 10 knots')).toBe('');
  expect(evidence('vector','CPU 10 ms GPU 25 ms')).toContain('40 FPS');
  expect(evidence('aeris','pool 8 successes in 10 and 40 successes in 100')).toContain('43.636');
  expect(evidence('radar','11:00Z 10,000 ft 11:02Z 8000 ft')).toContain('-1000 ft/min');
  expect(evidence('radar','23:59Z 10,000 ft 00:01Z 8000 ft')).toContain('Verify dates');
});
test('no current position inferred from an identifier',async()=>{
  const m=await aerisReply([{role:'user',content:'Where is AC123 right now?'}],'low',{},false,'radar');
  expect(m.content).toContain('no live flight feed');
});
test('scan imports and test files across directory boundaries',()=>{
  const report=projectCheck([{filename:'src/index.ts',source:'export const x=1'},
    {filename:'tests/script.test.ts',source:"import {x} from '../src'; import './missing'; import 'react'"}]);
  expect(report.edges).toEqual(['tests/script.test.ts -> src/index.ts']);
  expect(report.tests).toHaveLength(1);
  expect(report.external).toContain('react');
  expect(report.warnings[0]).toContain('./missing');
});
test('protect manual edits during review and warn on broken changes',async()=>{
  const original=globalThis.fetch;
  const files=[{filename:'app.js',source:'export const original=1;'}];
  const edited='FSLS_PROJECT:'+JSON.stringify(files);
  let source="import './missing.js'";
  globalThis.fetch=async()=>Response.json({output:[{content:[{text:JSON.stringify({summary:'Done',files:[{filename:'app.js',source}]})}]}]});
  const run=(content:string)=>forgeReply({openai:'mock'},'auto',[{role:'user',content}],edited);
  try {
    expect((await run('Review only')).canvas?.files).toEqual(files);
    expect((await run('Change import')).content).toContain('unresolved relative import');
    source=' ';
    expect((await run('Change import')).canvas).toBeUndefined();
  } finally {globalThis.fetch=original;}
});
