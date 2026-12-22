type File = {filename:string;source:string};
const extensions = ['','.js','.jsx','.ts','.tsx','.mjs','.cjs','.json','.css','.vue'];
export function projectCheck(files:File[]) {
  const paths = new Set(files.map(f=>f.filename));
  const edges:string[] = [], warnings:string[] = [], packages = new Set<string>();
  const tests:string[] = [];
  for(const {filename,source} of files) {
    if (/(^|\/)(tests?\/|test_)|\.(test|spec)\./.test(filename)) tests.push(filename);
    if (/\.json$/.test(filename) && !/(tsconfig|jsconfig)/.test(filename)) {
      try { JSON.parse(source); } catch { warnings.push(filename+' may be invalid strict JSON'); }
    }
    if (!/\.[cm]?[jt]sx?$/.test(filename)) continue;
    const imports=source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"]([^'"\n]{1,180})['"]/g);
    for(const [,spec] of imports) {
      if (!spec.startsWith('.')) {
        if (/^[\w@-]/.test(spec)) packages.add(spec.split('/').slice(0,spec.startsWith('@')?2:1).join('/'));
        continue;
      }
      const parts=filename.split('/').slice(0,-1);
      for(const part of spec.split(/[?#]/)[0].split('/')) {
        if(part==='..' && parts.length && parts.at(-1)!=='..') parts.pop();
        else if(part!=='.' && part) parts.push(part);
      }
      const base=parts.join('/');
      const target=[base,base+'/index',base.replace(/\.js$/,'')].flatMap(p=>extensions.map(e=>p+e)).find(p=>paths.has(p));
      if(target) edges.push(filename+' -> '+target);
      else warnings.push(filename+' unresolved relative import '+spec);
    }
  }
  const languages:Record<string,string>={ts:'TypeScript',tsx:'React TypeScript',js:'JavaScript',jsx:'React JavaScript',py:'Python',rs:'Rust',go:'Go',cs:'C#',sql:'SQL',java:'Java',cpp:'C++',html:'HTML',css:'CSS'};
  const inventory=files.map(f=>({path:f.filename,language:languages[f.filename.split('.').pop()?.toLowerCase()||'']||'other',lines:f.source.split('\\n').length}));
  const manifest=files.find(f=>f.filename==='package.json');
  if(manifest) {
    try{
      const m=JSON.parse(manifest.source);
      for(const name of Object.keys(m.dependencies||{})){
        if(m.devDependencies?.[name] && m.devDependencies[name]!==m.dependencies[name]) warnings.push('Conflicting dependency versions for '+name);
      }
    }catch{ /* strict JSON warning already collected */ }
  }
  return {inventory,edges:[...new Set(edges)].slice(0,128),external:[...packages].slice(0,100),tests,warnings:[...new Set(warnings)].slice(0,32)};
}
