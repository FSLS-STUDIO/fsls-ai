// Only compute from explicitly labelled inputs. No eval, extrapolation or live lookups.
export function evidence(id: string, q: string) {
  const number = (v:number)=>Number(v.toPrecision(8));
  const findings:string[] = [];
  if (id==='radar') {
    const rows = [...q.matchAll(/\b([01]\d|2[0-3]):([0-5]\d)\s*(?:UTC|Z)\s+(\d{1,2},\d{3}|\d{1,5})\s*(?:ft|feet)\b/gi)];
    for(let i=1;i<Math.min(rows.length,21);i++) {
      const a=rows[i-1], b=rows[i];
      const dt=(+b[1]-+a[1])*60 + +b[2]- +a[2];
      const dh=Number(b[3].replace(',',''))-Number(a[3].replace(',',''));
      findings.push(dt>0 ? 'Assuming same day and track, sample '+i+' to '+(i+1)+': '+dh+' ft over '+dt+' min = '+number(dh/dt)+' ft/min mean vertical rate. No location or live status implied.' : 'Non-increasing timestamps. Verify dates and order before deriving rates.');
    }
  }
  if(id==='vector') {
    const cpu=q.match(/\b(?:main[- ]thread|cpu)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*ms\b/i);
    const gpu=q.match(/\bgpu\s*[:=]?\s*(\d+(?:\.\d+)?)\s*ms\b/i);
    if(cpu && gpu && +cpu[1]>0 && +gpu[1]>0 && Number.isFinite(+cpu[1]+ +gpu[1])) findings.push('Overlapped frame stages, no cap or other stalls: slower stage '+Math.max(+cpu[1],+gpu[1])+' ms implies approximately '+number(1000/Math.max(+cpu[1],+gpu[1]))+' FPS. Verify with a controlled frame-time trace.');
  }
  if(id==='atlas' || id==='aeris') {
    const rho=q.match(/\bdensity\s*[:=]?\s*(\d+(?:\.\d+)?)\s*kg\/m(?:\^?3|³)/i);
    const speed=q.match(/\bspeed\s*[:=]?\s*(\d+(?:\.\d+)?)\s*m\/s\b/i);
    if(rho && speed && /dynamic pressure/i.test(q) && +rho[1]>0 && Number.isFinite(+rho[1]*(Number(speed[1])**2)))
      findings.push('Dynamic pressure for the supplied pair only: 0.5 × '+rho[1]+' × '+speed[1]+'² = '+number(0.5*+rho[1]*(Number(speed[1])**2))+' Pa.');
    const counts=[...q.matchAll(/\b(\d{1,8}) successes (?:in|out of) (\d{1,8})\b/gi)];
    if(/pool/i.test(q)&&counts.length>1&&counts.every(c=>+c[2]>0&&+c[1]<=+c[2]))
      findings.push('Assuming disjoint counts, pooled % = '+number(100*counts.reduce((s,c)=>s+ +c[1],0)/counts.reduce((s,c)=>s+ +c[2],0))+'; unweighted mean % = '+number(100*counts.reduce((s,c)=>s+ +c[1]/+c[2],0)/counts.length)+'.');
  }
  return findings.join('\n');
}
