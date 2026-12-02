/* Package the current app plus legacy posters. Older atlases remain available
 * from their immutable Git commit through the service worker compatibility path. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
function validateOutput(output){
 const target=path.resolve(output),parent=fs.realpathSync(path.dirname(target));
 assert(parent===fs.realpathSync(root),'Pages output must be a fresh direct-child directory of this checkout');
 assert(!fs.existsSync(target),'Pages output already exists; use a fresh directory');
 return target;
}
function includeDistPath(relative,used){
 if(relative.startsWith('assets/motion-v18/'))return relative.endsWith('-poster.webp');
 if(relative.startsWith('assets/anatomy-v1/'))return used.has(relative);
 return true;
}
function assemble(output){
 const target=validateOutput(output);
 const catalog=JSON.parse(fs.readFileSync(path.join(root,'dist/exercises.json'),'utf8')),used=new Set();
 for(const record of catalog)for(const v of[record,...Object.values(record.variants||{})])for(const asset of[v.image,v.poster,v.animation?.atlas].filter(Boolean)){
  assert(typeof asset==='string'&&!asset.includes('\\')&&!path.posix.isAbsolute(asset)&&!asset.split('/').some(p=>!p||p==='.'||p==='..')&&!/^https?:/.test(asset),'Pages catalog contains an unsafe/nonlocal visual path');used.add(asset);
 }
 let plannedBytes=fs.statSync(path.join(root,'index.html')).size;
 const preflight=dir=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){const source=path.join(dir,e.name),rel=path.relative(path.join(root,'dist'),source).replaceAll('\\','/');assert(!e.isSymbolicLink(),'Pages source contains a symbolic link: '+rel);if(!includeDistPath(rel,used))continue;if(e.isDirectory())preflight(source);else{assert(e.isFile(),'Pages source contains a nonregular entry: '+rel);plannedBytes+=fs.statSync(source).size;}}};
 preflight(path.join(root,'dist'));assert(plannedBytes<1_000_000_000,'Pages package exceeds hosting limit before copying');
 fs.mkdirSync(target,{recursive:true});fs.copyFileSync(path.join(root,'index.html'),path.join(target,'index.html'));
 fs.cpSync(path.join(root,'dist'),path.join(target,'dist'),{recursive:true,filter:source=>{
  const rel=path.relative(path.join(root,'dist'),source).replaceAll('\\','/');
  assert(!fs.lstatSync(source).isSymbolicLink(),'Pages source contains a symbolic link: '+rel);
  return includeDistPath(rel,used);
 }});
 let bytes=0;const walk=dir=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isDirectory())walk(file);else bytes+=fs.statSync(file).size;}};walk(target);
 assert(bytes<1_000_000_000,'Pages package exceeds hosting limit');fs.writeFileSync(path.join(target,'.nojekyll'),'');
 console.log(JSON.stringify({output:target,bytes,referencedAssets:used.size,legacyAtlasCommit:'76eb1b45eee1a0176db9d06e2158a07c2e9ed1af'}));
}
if(require.main===module)assemble(process.argv[2]||path.join(root,'_site'));
module.exports={assemble,validateOutput,includeDistPath};
