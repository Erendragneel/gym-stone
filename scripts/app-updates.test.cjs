'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../dist/app-updates.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function target(extra={}){
 const events=new Map();
 return Object.assign({addEventListener(type,listener){const list=events.get(type)||[];list.push(listener);events.set(type,list);},emit(type,event={}){return Promise.all((events.get(type)||[]).map(listener=>listener(event)));}},extra);
}
function fixture({controlled=true,save=async()=>{},saved=true,foreign=false}={}){
 let now=1_000_000,updates=0,reloads=0;const nodes=[];
 const url='https://example.test/gym/dist/sw.js',worker=target({scriptURL:foreign?'https://example.test/other/sw.js':url,state:'activated'});
 const registration=target({active:worker,waiting:null,installing:null,update:async()=>{updates++;}});
 const serviceWorker=target({controller:controlled?worker:null,ready:Promise.resolve(registration)});
 const window=target({isSecureContext:true,GymScreenshotStore:{whenIdle:save,blocked:false}});
 const document=target({visibilityState:'visible',body:{append(node){nodes.push(node);}},createElement(tag){return target({tagName:tag.toUpperCase(),children:[],hidden:false,disabled:false,textContent:'',setAttribute(){},append(...children){this.children.push(...children);}});}});
 const navigator={serviceWorker,onLine:true};
 const context={window,document,navigator,location:{href:'https://example.test/gym/dist/index.html',reload(){reloads++;}},URL,Date:{now:()=>now},storageOK:saved};
 Object.defineProperty(context,'localStorage',{get(){throw Error('Updater accessed player localStorage');}});
 Object.defineProperty(context,'indexedDB',{get(){throw Error('Updater accessed player IndexedDB');}});
 vm.runInNewContext(source,context);
 const banner=nodes[0],message=banner.children[0],actions=banner.children[1];
 return {window,document,navigator,registration,worker,banner,message,reload:actions.children[0],later:actions.children[1],advance(ms){now+=ms;},updates:()=>updates,reloads:()=>reloads};
}
(async()=>{
 const active=fixture();await tick();assert.equal(active.updates(),1,'Startup must check the existing app worker');
 await active.window.emit('online');await active.document.emit('visibilitychange');await tick();assert.equal(active.updates(),1,'Resume events must not repeatedly fetch within the throttle');
 active.advance(15*60*1000+1);await active.document.emit('visibilitychange');await tick();assert.equal(active.updates(),2,'Foreground return must check after the throttle expires');
 active.advance(15*60*1000+1);active.navigator.onLine=false;await active.window.emit('online');await tick();assert.equal(active.updates(),2,'Offline updates must be skipped');
 active.navigator.onLine=true;active.document.visibilityState='hidden';await active.window.emit('online');await tick();assert.equal(active.updates(),2,'Hidden pages must not initiate update checks');
 active.document.visibilityState='visible';await active.document.emit('visibilitychange');await tick();assert.equal(active.updates(),3);
 assert.equal(active.banner.hidden,true);await active.navigator.serviceWorker.emit('controllerchange');assert.equal(active.banner.hidden,false);assert.equal(active.reloads(),0,'An installed update must never automatically reload');
 await active.later.emit('click');assert.equal(active.banner.hidden,true);assert.equal(active.reloads(),0);
 const firstInstall=fixture({controlled:false});await tick();firstInstall.navigator.serviceWorker.controller=firstInstall.worker;await firstInstall.navigator.serviceWorker.emit('controllerchange');assert.equal(firstInstall.banner.hidden,true,'Initial service-worker activation is not an app update');
 const alien=fixture({foreign:true});await tick();assert.equal(alien.updates(),0,'Do not update a worker belonging to a different application');
 let finishSave;const pendingSave=new Promise(resolve=>{finishSave=resolve;});
 const writing=fixture({save:()=>pendingSave});await tick();await writing.navigator.serviceWorker.emit('controllerchange');
 const clicked=writing.reload.emit('click');await tick();assert.equal(writing.reloads(),0,'Reload raced an unfinished player-data write');assert(writing.reload.disabled);
 finishSave();await clicked;assert.equal(writing.reloads(),1,'Explicit reload must proceed after saved writes finish');
 const unsaved=fixture({saved:false});await tick();await unsaved.reload.emit('click');assert.equal(unsaved.reloads(),0,'Unsaved session changes must remain open');assert.match(unsaved.message.textContent,/could not be saved/);assert.equal(unsaved.reload.disabled,false);
 const failed=fixture({save:async()=>{throw Error('Storage unavailable');}});await tick();await failed.reload.emit('click');assert.equal(failed.reloads(),0);assert.match(failed.message.textContent,/Keep this page open/);
 const installing=fixture();await tick();const newer=target({scriptURL:installing.worker.scriptURL,state:'installing'});installing.registration.installing=newer;
 await installing.registration.emit('updatefound');newer.state='installed';await newer.emit('statechange');assert.equal(installing.banner.hidden,false);assert.equal(installing.reloads(),0);
 console.log('PASS: throttled startup/online/foreground checks, app-worker isolation, explicit update prompt, pending-save ordering and failed-save preservation.');
})().catch(error=>{console.error(error);process.exitCode=1;});
