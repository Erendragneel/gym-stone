'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../dist/sw.js'),'utf8');
const scope='https://erendragneel.github.io/gym-stone/dist/';
const old='assets/motion-v18/male-g0-01_Bodyweight_Glute_Bridge-atlas.webp';
const immutable='https://raw.githubusercontent.com/Erendragneel/gym-stone/76eb1b45eee1a0176db9d06e2158a07c2e9ed1af/dist/';
function harness({localStatus=404,hit=null}={}){
 let handler;const calls=[],writes=[];const exact=Uint8Array.from([82,73,70,70,1,2,3,4,87,69,66,80]);
 const cache={match:async()=>hit,put:async(request,response)=>writes.push({url:request.url,bytes:Buffer.from(await response.arrayBuffer())}),keys:async()=>[]};
 const context={URL,Response,self:{registration:{scope},addEventListener:(type,fn)=>{if(type==='fetch')handler=fn;}},caches:{open:async()=>cache},fetch:async(request,options)=>{const url=typeof request==='string'?request:request.url;calls.push({url,options});return new Response(exact,{status:url.startsWith(immutable)?200:localStatus});}};
 vm.runInNewContext(source,context,{filename:'dist/sw.js'});
 async function request(relative=old,{method='GET',range=false,foreign=false}={}){let pending;const url=foreign?'https://other.example/'+relative:new URL(relative,scope).href;handler({request:{url,method,mode:'cors',headers:new Headers(range?{range:'bytes=0-9'}:{})},respondWith:p=>{pending=p;}});const response=pending?await pending:null;return {handled:Boolean(pending),response,bytes:response?Buffer.from(await response.arrayBuffer()):null};}
 return{calls,writes,request,exact:Buffer.from(exact)};
}
test('legacy local atlas404 falls back to exact immutable bytes with CORS and omitted credentials',async()=>{
 const h=harness(),r=await h.request();assert.equal(r.response.status,200);assert.deepEqual(r.bytes,h.exact);assert.equal(h.calls.length,2);assert.equal(h.calls[1].url,immutable+old);assert.equal(h.calls[1].options.mode,'cors');assert.equal(h.calls[1].options.credentials,'omit');assert.equal(h.writes[0].url,scope+old);assert.deepEqual(h.writes[0].bytes,h.exact);
});
test('successful local legacy atlas is served without fallback',async()=>{
 const h=harness({localStatus:200}),r=await h.request();assert.equal(r.response.status,200);assert.deepEqual(r.bytes,h.exact);assert.equal(h.calls.length,1);assert.equal(h.calls[0].url,scope+old);
});
test('missing current anatomy atlas and legacy poster are not rewritten',async()=>{
 for(const asset of ['assets/anatomy-v1/male-example-0123456789abcdef-atlas.webp',old.replace('-atlas','-poster')]){const h=harness(),r=await h.request(asset);assert.equal(r.response.status,404);assert.equal(h.calls.length,1);assert.equal(h.writes.length,0);}
});
test('foreign, nonGET and range requests are ignored',async()=>{
 for(const options of [{foreign:true},{method:'POST'},{range:true}]){const h=harness(),r=await h.request(old,options);assert.equal(r.handled,false);assert.equal(h.calls.length,0);assert.equal(h.writes.length,0);}
});
test('media cache hit returns stored bytes without local or immutable fetch',async()=>{
 const cached=Buffer.from('cached reviewed atlas'),h=harness({hit:new Response(cached)}),r=await h.request();assert.deepEqual(r.bytes,cached);assert.equal(h.calls.length,0);assert.equal(h.writes.length,0);
});
