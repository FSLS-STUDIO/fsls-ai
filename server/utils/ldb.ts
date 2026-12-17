import catalog from './ldb-catalog.json' with { type: 'json' };

export function ldbContext(text: string, coding = false) {
  const topic = /\b(ldb|liver(?:y|ies)|glb|cesium|fsls track|aircraft (?:model|viewer)|3d (?:aircraft|plane))\b/i.test(text);
  if (!topic) return '';
  const tokens = new Set(text.toUpperCase().split(/[^A-Z0-9]+/));
  const airlines = catalog.airlines.filter(a => text.toLowerCase().includes(a.name.toLowerCase()) ||
    [...tokens].some(t => t === a.icao || t.replace(/\d+[A-Z]?$/, '') === a.icao ||
      (a.iata && t.startsWith(a.iata) && /^\d+[A-Z]?$/.test(t.slice(a.iata.length))) ||
      (a.iata && text.split(/\W+/).includes(a.iata)))).slice(0,6);
  const types = Object.entries(catalog.types).filter(([code]) => tokens.has(code));
  return `FSLS LDB is the built-in aircraft and livery engine. Open LDB in the composer for lookup, 3D preview, GLB download, or to prepare a Chat or Code prompt. The built-in directory has ${catalog.airlines.length} airlines and ${Object.keys(catalog.types).length} type codes. Directory entries are simulation metadata, not proof of fleet, live flight or exact asset availability. Never invent model URLs or claim a live lookup. Matches: ${JSON.stringify({airlines,types})}.
  ${coding ? 'For relevant aircraft apps use the supplied engine. Reference <script src="fsls-ldb.js"></script> before app.js in root index.html. Preview and ZIP inject the real file automatically. Do not generate that file. Use window.FslsStudioLdb.getAirlines(), getTypecodeMap(), resolveAirline("WJA142"), resolveTypecode("B38M") synchronously offline. Show useful directory UI first. Only on explicit online action outside offline preview await engine.init(), then await engine.getModelGlb({airline:"WJA",typecode:"B38M"}) where engine is window.FslsStudioLdb. Result has url, optional blob, label, source, fam. Display actual source and family, handle failures, no exact match guarantee. Use findLiveries({airline,typecode}) after init for candidates. Never persist blob URLs. For Cesium use createCesiumModel(viewer,{callsign,typecode,lat,lon,altM,headingDeg}). Explain online requirements.' : ''}`;
}
