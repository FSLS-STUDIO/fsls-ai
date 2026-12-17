import liveryCatalog from '../ldb-catalog.json' with { type: 'json' };
import fsls from './fsls.json' with { type: 'json' };
import aviation from './aviation.json' with { type: 'json' };

const records = [
  ...fsls.map(record => ({ ...record, collection: 'FSLS public' })),
  ...aviation.map(record => ({ ...record, collection: 'Public aviation' })),
];
export type Reference = typeof records[number];

function normalize(text: string) {
  return ' ' + text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
}

export function retrieve(question: string, previousQuestion = ''): Reference[] {
  const current = normalize(question);
  const previous = normalize(previousQuestion);
  const followUp = /\b(it|its|that|those|they|them|there|again)\b/i.test(question) || /^\s*(and|what about|how about)\b/i.test(question);
  return records.map(reference => ({
    reference,
    score: reference.terms.reduce((score, term) => score + (current.includes(normalize(term)) ? 2 + term.length : 0), 0),
    earlier: followUp && reference.terms.some(term => previous.includes(normalize(term))),
  })).filter(match => match.score > 0 || match.earlier)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4).map(match => match.reference);
}

export function referenceNotes(references: Reference[]) {
  return references.map(record => `- **${record.title}** (${record.collection}). ${record.text}` +
    (record.url ? ` [Source](${record.url})` : ' Source: FSLS project brief.')).join('\n');
}

export function needsVerifiedData(question: string) {
  return /\b(wingspan|maximum takeoff weight|mtow|ceiling|cruise speed|fuel capacity|engine thrust|seat count|range|live status|currently flying|runway length|frequency|how (far|fast|high|heavy|long)|dimensions|specifications)\b/i.test(question);
}

export function ldbDirectoryNotes(question: string, references: Reference[]) {
  if (!references.some(record => record.id === 'ldb')) return '';
  const words = new Set(question.toUpperCase().split(/[^A-Z0-9]+/));
  const normalizedQuestion = normalize(question);
  const airlines = liveryCatalog.airlines.filter(airline =>
    normalizedQuestion.includes(normalize(airline.name)) || words.has(airline.icao) ||
    (airline.iata && question.split(/\W+/).includes(airline.iata))
  ).slice(0, 4);
  const types = Object.entries(liveryCatalog.types).filter(([code]) => words.has(code)).slice(0, 4);
  const entries = [
    ...airlines.map(airline => `- ${airline.name} — ${airline.icao} / ${airline.iata || 'no IATA code in LDB'}`),
    ...types.map(([code, entry]) => `- ${code} — ${entry.variantKey || entry.fam} (LDB mapping)`),
  ];
  return entries.length ? '\n\n**FSLS LDB directory matches**\n\n' + entries.join('\n') : '';
}
