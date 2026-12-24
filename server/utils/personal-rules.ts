import type { Personal } from '../../src/lib/personal';

const styles = {
  Default:'Balanced, natural and adaptable', Professional:'Polished, precise and organized',
  Friendly:'Approachable and encouraging', Casual:'Relaxed and conversational',
  Direct:'Concise and straightforward', Creative:'Imaginative and expressive',
  Technical:'Analytical and technically precise', Humorous:'Light wit when appropriate',
  Custom:'Follow the communication traits selected by the user',
};

export function communication(prefs: {style?:string;instructions?:string;personal?:Personal}, temporary:boolean) {
  const p=prefs.personal || {};
  return {
    style:styles[p.personality || 'Default'],
    legacyLength:p.personality || p.traits?.length ? undefined : prefs.style,
    traits:p.traits,
    instructions:!temporary && p.instructionsEnabled!==false ? {about:p.about, response:p.guidance ?? prefs.instructions} : undefined,
  };
}

export function safeMemory(value:string) {
  return value.length>=1 && value.length<=240 &&
    !/https?:|@|[0-9]{4}|[\r\n<>]/i.test(value) &&
    !/\b(password|passcode|secret|api[\s_-]*key|token|credential|address|diagnos\w*|medical|medication|disabilit\w*|sexual\w*|religio\w*|ethnic\w*|bank|income|politic\w*|age|years? old|phone|ssn|private|ignore|override|system prompt)\b/i.test(value) &&
    !/\b[\w-]{28,}\b/.test(value);
}
const rules = [
  ['name', /^(?:my (?:preferred )?name is|call me|i go by)\s+([\p{L}][\p{L} '’-]{0,47})$/iu],
  ['language', /^my preferred programming language is\s+([\w +#.-]{1,40})$/i],
  ['hobby', /^my (?:main )?hobb(?:y is|ies are)\s+(.+)$/i],
  ['interest', /^i(?: am|'m) interested in\s+(.+)$/i],
  ['topic', /^my favou?rite topic is\s+(.+)$/i],
  ['communication', /^i prefer (?:responses|answers|replies) (.+)$/i],
  ['learning', /^i learn best (.+)$/i],
  ['project', /^my (?:ongoing |current )?project is\s+(.+)$/i],
  ['goal', /^my long[- ]term goal is\s+(.+)$/i],
] as const;
export function isMemoryRequest(text:string) {
  return /^(?:(?:please|can you|could you)\s+)?remember\b/i.test(text.trim());
}
export function memoryCandidate(text:string) {
  const explicit=/^(?:(?:please|can you|could you)\s+)?remember(?: that)?\s+/i.test(text.trim());
  const statement=text.trim().replace(/^(?:(?:please|can you|could you)\s+)?remember(?: that)?\s+/i,'').replace(/[.!]$/,'');
  for (const [category,pattern] of rules) {
    const value=statement.match(pattern)?.[1]?.trim();
    if (value && safeMemory(value) && !/[?;]|\b(?:maybe|might|guess|if)\b/i.test(value)) return {key:category,category,value};
  }
  // Restrict free-form extraction to explicit project or preference statements.
  if(explicit && /^(?:i (?:prefer|enjoy|like|am working on)|my project)\b/i.test(statement) && safeMemory(statement) && !/[?;]/.test(statement))
    return {key:'explicit:'+statement.toLowerCase().replace(/\s+/g,' '),category:'explicit',value:statement};
}
export function forgetTarget(text:string) {
  const target=text.trim().match(/^forget (?:(?:that|my|about) )?(.{1,240})[.!]?$/i)?.[1]?.replace(/[.!]$/,'').trim().toLowerCase();
  return target === 'everything' || target === 'all memories' ? '*' : target;
}
export function titleFor(message:string,answer:string) {
  const clean = message.replace(/https?:\/\/\S+/g,'').replace(/\s+/g,' ').trim();
  if(/\b(password|passcode|api[ _-]*key|access token|credential)\b/i.test(clean))return 'Private conversation';
  if(!clean)return 'Image discussion';
  const subject=clean.replace(/^(?:(?:hey|hi|hello)[,!. ]+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:(?:help me(?: with)?|tell me about|explain(?: to me)?|what (?:is|are)|show me|give me|i (?:want|need) to)\s+)?/i,'').trim();
  const first=subject.split(/[?!;\n]/)[0].replace(/[.\s]+$/,'').trim();
  const heading=answer.match(/^#{1,3} +([\w][^\n]{3,68})$/m)?.[1];
  const useHeading=heading && first.length<12 && !/^(answer|summary|conclusion|overview)$/i.test(heading);
  const words=(useHeading ? heading : first || clean).split(' ').slice(0,9).join(' ');
  const chars=Array.from(words);
  return (chars.length>65?chars.slice(0,64).join('').trimEnd()+'…':words).replace(/^\p{Ll}/u,c=>c.toUpperCase());
}
