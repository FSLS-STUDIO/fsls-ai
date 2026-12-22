import {test,expect} from '@playwright/test';
import {memoryCandidate,communication,titleFor,forgetTarget} from '../server/utils/personal-rules';
import {personalSchema} from '../src/lib/personal';

test('durable extraction rejects unsupported, speculative and sensitive statements',()=>{
  expect(memoryCandidate('My name is Jamie.')).toMatchObject({category:'name',value:'Jamie'});
  expect(memoryCandidate('My preferred programming language is TypeScript.')).toMatchObject({category:'language',value:'TypeScript'});
  expect(memoryCandidate('Remember that I am working on an aircraft catalog')).toMatchObject({category:'explicit'});
  expect(memoryCandidate('Remember that my password is secret')).toBeUndefined();
  expect(memoryCandidate('My project is maybe a tracker')).toBeUndefined();
  expect(memoryCandidate('My project is bank account details')).toBeUndefined();
  expect(memoryCandidate('I am at the airport today')).toBeUndefined();
  expect(forgetTarget('Forget my preferred name.')).toBe('preferred name');
});

test('personal settings allow communication choices and never set privileged fields',()=>{
  const personal={personality:'Technical',traits:{length:'Detailed'},guidance:'Use examples'} as const;
  expect(personalSchema.safeParse({...personal,role:'founder'}).success).toBe(false);
  expect(communication({personal},false)).toMatchObject({style:'Analytical and technically precise',instructions:{response:'Use examples'}});
  expect(communication({personal},true).instructions).toBeUndefined();
  expect(communication({personal:{instructionsEnabled:false},instructions:'Legacy'} ,false).instructions).toBeUndefined();
  expect(titleFor('Can you explain Boeing 737 aircraft systems?','')).toBe('Boeing 737 aircraft systems');
});
