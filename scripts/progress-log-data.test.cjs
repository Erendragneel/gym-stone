const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),scope={};scope.window=scope;vm.createContext(scope);
for(const file of ['workout-tracking.js','progress-data.js','progress-log-data.js'])vm.runInContext(fs.readFileSync(path.join(root,'dist',file),'utf8'),scope,{filename:file});
const data=scope.GymProgressLogData,plain=value=>JSON.parse(JSON.stringify(value));
const catalog={curl:{name:'Dumbbell Curl',group:'Biceps'},assisted:{name:'Machine Assisted Pull-Up',group:'Back',equipment:'Machine'},recovery:{name:'Recovery day',group:'Recovery'}};
const lookup=record=>catalog[record.id];
const comment='Felt strong\n次回はゆっくり <img src=x onerror=alert(1)>';
const records={
  '2026-12-01':[
    {id:'curl',done:true,tracking:'reps',sets:999,reps:999,weight:999,setEntries:[{sets:1,reps:8,weight:20,weightUnit:'kg'},{sets:2,reps:6,weight:25,weightUnit:'lb'}],comment},
    {id:'run',name:'Evening Run',group:'Cardio',done:true,tracking:'time',minutes:30,distance:{value:5000,unit:'m'},time:'18:20',sets:99,reps:99,setEntries:[{sets:5,reps:5}]},
    {id:'assisted',done:true,tracking:'reps',sets:1,reps:5,weight:0,weightUnit:'kg'},
    {id:'blank',name:'Planned stretch',done:false,tracking:'time',minutes:null,comment:'Try after lunch'},
    {id:'recovery',done:false,recovery:true,tracking:'time',minutes:99,sets:99,reps:99,weight:99,distance:{value:5,unit:'km'}}
  ],
  '2026-11-30':[{id:'curl',done:true,tracking:'reps',sets:3,reps:10,weight:16}],
  '2026-12-03':[{id:'future',name:'Walk',done:false,tracking:'time',minutes:15,distance:{value:1,unit:'mi'}}]
};
function freeze(value){if(value&&typeof value==='object'){Object.freeze(value);Object.values(value).forEach(freeze)}return value}
const original=JSON.stringify(records);freeze(records);
let rows=data.build(records,lookup);
assert.equal(rows.length,8);assert.equal(new Set(rows.map(row=>row.key)).size,rows.length);
assert.equal(rows[0].day,'2026-12-03');assert.equal(rows.at(-1).day,'2026-11-30');
const curls=rows.filter(row=>row.day==='2026-12-01'&&row.id==='curl');
assert.deepEqual(plain(curls.map(row=>[row.entryIndex,row.entryCount,row.sets,row.reps,row.weight,row.weightUnit])),[[0,2,1,8,20,'kg'],[1,2,2,6,25,'lb']]);
assert.equal(curls[0].token,'2026-12-01|curl');assert.equal(curls[0].comment,comment);assert.equal(curls[1].comment,comment);
const run=rows.find(row=>row.id==='run');assert.equal(run.entryCount,1);assert.equal(run.sets,null);assert.equal(run.reps,null);assert.equal(run.minutes,30);assert.equal(run.time,'18:20');assert.deepEqual(plain(run.distance),{value:5000,unit:'m'});
const assisted=rows.find(row=>row.id==='assisted');assert.equal(assisted.assistance,true);assert.equal(assisted.weight,0);
const recovery=rows.find(row=>row.recovery);assert.equal(recovery.entryCount,1);assert.equal(recovery.minutes,null);assert.equal(recovery.weight,null);assert.equal(recovery.distance,null);
assert.deepEqual(plain(data.summarize(rows)),{workouts:7,totalSets:7,totalReps:55,minutes:45});
assert.deepEqual(plain(data.summarize([...rows,...rows])),plain(data.summarize(rows)));
assert.equal(JSON.stringify(records),original,'Building and summarizing must not mutate records');
assert.equal(data.build(records,lookup,{status:'completed'}).length,5);
assert.equal(data.build(records,lookup,{status:'planned'}).length,3);
assert.equal(data.build(records,lookup,{query:'BICEPS'}).length,3);
assert.equal(data.build(records,lookup,{query:'次回はゆっくり'}).length,2);
assert.equal(data.build(records,lookup,{query:'TRY AFTER LUNCH'}).length,1);
assert.equal(data.build(records,lookup,{from:'2026-12-01',through:'2026-12-01'}).length,6);
assert.equal(data.build(records,lookup,{from:'2026-12-03',through:'2026-12-01'}).length,0);
assert.equal(data.build(records,lookup,{sort:'date-asc'})[0].day,'2026-11-30');
const byExercise=data.build(records,lookup,{sort:'exercise'});assert.equal(byExercise[0].name,'Dumbbell Curl');assert.equal(byExercise.at(-1).name,'Walk');
const reversed=Object.fromEntries(Object.entries(records).reverse().map(([day,items])=>[day,[...items].reverse()]));
assert.deepEqual(plain(data.build(reversed,lookup).map(row=>row.key)),plain(rows.map(row=>row.key)),'Tie ordering follows stable identities');
const invalid={
  '2026-02-30':[{id:'bad-day',done:true}],bad:[{id:'bad-key',done:true}],
  '2026-12-01':[null,[],1,'bad',{id:3},{id:''},{id:'unknown',done:false,tracking:'reps',sets:true,reps:{},weight:Infinity,comment:9},{id:'unknown',done:true},
    {id:'bad',done:true,tracking:'reps',setEntries:[null,{sets:-1,reps:1.2,weight:10001}]},
    {id:'empty',done:false,tracking:'reps',setEntries:[]},
    {id:'bad-time',name:'Running',done:true,tracking:'time',minutes:1441,distance:{value:-1,unit:'km'},time:'25:99'},
    {id:'bad-distance',done:true,tracking:'time',minutes:'0',distance:{value:'',unit:'km'}},
    {id:'zero',done:true,tracking:'time',minutes:0,weight:0,distance:{value:0,unit:'mi'}}]
};
rows=data.build(invalid,()=>({name:42,group:[],equipment:Symbol('not text')}));
assert.equal(rows.length,7);assert.equal(rows.find(row=>row.id==='unknown').name,'unknown');
assert.equal(rows.find(row=>row.id==='unknown').sets,null);assert.equal(rows.find(row=>row.id==='unknown').weight,null);assert.equal(rows.find(row=>row.id==='unknown').comment,'');
assert.equal(rows.find(row=>row.id==='empty').sets,null);assert.equal(rows.find(row=>row.id==='bad-time').minutes,null);assert.equal(rows.find(row=>row.id==='bad-time').distance,null);assert.equal(rows.find(row=>row.id==='bad-time').time,'');
assert.equal(rows.find(row=>row.id==='bad-distance').distance,null);assert.deepEqual(plain(rows.find(row=>row.id==='zero').distance),{value:0,unit:'mi'});
assert.deepEqual(plain(data.summarize(rows)),{workouts:6,totalSets:0,totalReps:0,minutes:0});
for(const input of [null,undefined,[],false,12])assert.deepEqual(plain(data.build(input,lookup)),[]);
assert.deepEqual(plain(data.build({},lookup)),[]);assert.deepEqual(plain(data.summarize([])),{workouts:0,totalSets:0,totalReps:0,minutes:0});
assert.deepEqual(plain(data.summarize([null,{},1])),{workouts:0,totalSets:0,totalReps:0,minutes:0});
assert.equal(data.build({'2024-02-29':[{id:'leap',done:false}]},null,null).length,1);
console.log('PASS: complete calendar log rows, entry identity, mixed units/zero assistance, dormant-mode suppression, comments, filters/order, validation, unique totals and immutable inputs.');
