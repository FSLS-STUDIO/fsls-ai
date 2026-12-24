import type {Message} from '../../src/lib/chat';

const airports={YYC:[51.114,-114.020],YVR:[49.195,-123.179],YYZ:[43.677,-79.631],JFK:[40.641,-73.778],LAX:[33.942,-118.409],LHR:[51.470,-0.454]} as const;
type Lookup={path:string;label:string;prefix?:string};

export function radarLookup(question:string):Lookup|undefined{
  if(!/\b(where|find|show|track|lookup|look up|identify|around|near|currently)\b/i.test(question)||
    /\b(yesterday|historical|sample|last week|example|suppose)\b/i.test(question))return;
  const hex=question.match(/\b(?:icao24|icao hex|hex)\s*[:=]?\s*([a-f0-9]{6})\b/i)?.[1];
  if(hex)return {path:'hex/'+hex.toLowerCase(),label:'ICAO24 '+hex.toUpperCase()};
  const registration=question.match(/\bregistration\s*[:=]?\s*([a-z0-9]{1,3}-?[a-z0-9]{2,6})\b/i)?.[1];
  if(registration)return {path:'registration/'+registration.toUpperCase(),label:registration.toUpperCase()};
  const airport=question.match(/\b(?:near|around)\s+(YYC|YVR|YYZ|JFK|LAX|LHR|Calgary)\b/i)?.[1]?.toUpperCase();
  const coordinates=question.match(/\b(?:near|around)\s+(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/i);
  const place=airport==='CALGARY'?'YYC':airport;
  const point=place?airports[place as keyof typeof airports]:coordinates?[Number(coordinates[1]),Number(coordinates[2])]:undefined;
  if(point&&Math.abs(point[0])<=90&&Math.abs(point[1])<=180){
    const radius=Math.min(50,Math.max(1,Number(question.match(/\b(\d{1,3})\s*(?:nm|nautical miles)\b/i)?.[1]||25)));
    return {path:'point/'+point.join('/')+'/'+radius,label:radius+' NM around '+(place||point.join(', ')),prefix:/\bwestjet\b/i.test(question)?'WJA':undefined};
  }
  const flight=question.match(/\b([A-Z]{2,3}\s?\d{1,5}[A-Z]?)\b/i)?.[1]?.toUpperCase().replace(/\s/g,'');
  if(flight)return {path:'callsign/'+flight,label:flight};
}
const number=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:null;
const code=(v:unknown)=>typeof v==='string'&&/^[A-Z0-9-]{1,12}$/i.test(v.trim())?v.trim().toUpperCase():null;

export async function liveRadar(query:Lookup,fetcher=fetch,clock=Date.now):Promise<Message>{
  const answer=(content:string):Message=>({role:'assistant',provider:'radar',content});
  try{
    const response=await fetcher('https://api.adsb.lol/v2/'+query.path,{redirect:'manual',signal:AbortSignal.timeout(4500)});
    if(!response.ok)throw Error('Feed rejected request');
    const feed=await response.json() as {now?:unknown;ac?:Record<string,unknown>[]|null};
    const now=clock();
    const generated=number(feed.now,1e12,now+30000);
    if(!generated||now-generated>120000)return answer('ADS-B feed timestamp is unavailable or stale. No live position can be confirmed.');
    if(feed.ac!==null&&!Array.isArray(feed.ac))throw Error('Invalid feed format');
    const rows=(feed.ac||[]).filter(a=>a&&(!query.prefix||code(a.flight)?.startsWith(query.prefix)));
    const lines=rows.slice(0,10).map(a=>{
      const lat=number(a.lat,-90,90),lon=number(a.lon,-180,180);
      const seen=number(a.seen,0,300),positionAge=number(a.seen_pos,0,86400);
      if(seen===null||now-generated+seen*1000>120000)return null;
      const fields=[code(a.hex),code(a.r),code(a.t)].filter(Boolean);
      const altitude=a.alt_baro==='ground'?'on ground':number(a.alt_baro,-1500,90000);
      if(altitude!==null)fields.push(typeof altitude==='number'?altitude+' ft barometric':altitude);
      const gs=number(a.gs,0,2000),track=number(a.track,0,360),heading=number(a.true_heading,0,360);
      if(gs!==null)fields.push(gs+' kt ground speed');
      if(track!==null)fields.push(track+'° track');
      if(heading!==null)fields.push(heading+'° true heading');
      if(code(a.squawk)&&/^[0-7]{4}$/.test(String(a.squawk)))fields.push('squawk '+a.squawk);
      if(lat!==null&&lon!==null&&positionAge!==null&&now-generated+positionAge*1000<=120000)fields.push(lat.toFixed(4)+', '+lon.toFixed(4)+' (position observed '+new Date(generated-positionAge*1000).toISOString()+')');
      return '- **'+(code(a.flight)||code(a.hex)||'Unknown aircraft')+'** · '+(fields.join(' · ')||'No position or metadata reported')+' · last heard '+new Date(generated-seen*1000).toISOString();
    }).filter(Boolean);
    return answer('**ADS-B snapshot · '+query.label+'**\n\n'+(lines.length?lines.join('\n'):'No recent matching observations in this snapshot. Coverage gaps are possible.')+'\n\n[ADSB.lol](https://www.adsb.lol/) · feed generated '+new Date(generated).toISOString()+' UTC. Community receiver coverage and displayed results are limited. For awareness only.');
  }catch{
    return answer('The ADS-B feed is temporarily unavailable. No current aircraft observation could be verified.');
  }
}
