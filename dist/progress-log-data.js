/* Spreadsheet rows come from the saved calendar, including unfinished logs. */
(() => {
  'use strict';
  const tracking=window.GymTracking,progress=window.GymProgressData;
  const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  const text=value=>typeof value==='string'?value.trim():'';
  const compare=(a,b)=>a<b?-1:a>b?1:0;
  const numeric=value=>(typeof value==='number'||typeof value==='string'&&value.trim()!=='')?value:null;
  const count=value=>tracking.count(numeric(value));
  const weight=value=>tracking.weight(numeric(value));
  function minutes(value){
    const raw=numeric(value);if(raw===null)return null;
    const result=Number(raw);return Number.isFinite(result)&&result>=0&&result<=1440?result:null;
  }
  function validDay(day){
    if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
    const parsed=new Date(day+'T00:00:00.000Z');
    return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===day;
  }
  function build(records,lookup,options={}){
    if(!object(records))return [];
    if(!object(options))options={};
    const from=validDay(options.from)?options.from:'',through=validDay(options.through)?options.through:'9999-12-31';
    const status=['completed','planned'].includes(options.status)?options.status:'all';
    const query=progress.normalize(text(options.query)),rows=[];
    for(const [day,items]of Object.entries(records)){
      if(!validDay(day)||day<from||day>through||!Array.isArray(items))continue;
      const seen=new Set();
      for(const record of items){
        if(!object(record)||!text(record.id)||seen.has(record.id))continue;
        seen.add(record.id);
        const done=record.done===true;
        if(status==='completed'&&!done||status==='planned'&&done)continue;
        const found=typeof lookup==='function'?lookup(record):null,source=object(found)?found:{};
        const name=text(source.name)||text(record.name)||record.id,group=text(source.group)||text(record.group)||'Activity';
        const comment=typeof record.comment==='string'?record.comment:'';
        if(query&&!progress.normalize(name+' '+group+' '+comment).includes(query))continue;
        const exercise={name,group,equipment:text(source.equipment),tracking:['time','reps'].includes(source.tracking)?source.tracking:undefined};
        const safeRecord={tracking:record.tracking,minutes:numeric(record.minutes),source:text(record.source),name:text(record.name),weightKind:record.weightKind};
        const recovery=record.recovery===true,mode=tracking.mode(safeRecord,exercise)==='time'?'time':'reps';
        const entries=!recovery&&mode==='reps'?tracking.entries(record):[record];
        const token=progress.token(day,record.id),time=/^([01]\d|2[0-3]):[0-5]\d$/.test(text(record.time))?text(record.time):'';
        const candidateDistance=object(record.distance)?{value:numeric(record.distance.value),unit:record.distance.unit}:null;
        const distance=!recovery&&progress.distanceKm(candidateDistance)!==null?{value:Number(candidateDistance.value),unit:candidateDistance.unit}:null;
        entries.forEach((entry,entryIndex)=>rows.push({
          key:JSON.stringify([token,entryIndex]),token,day,id:record.id,name,group,done,tracking:mode,
          entryIndex,entryCount:entries.length,
          sets:!recovery&&mode==='reps'?count(entry.sets):null,
          reps:!recovery&&mode==='reps'?count(entry.reps):null,
          weight:!recovery?weight(entry.weight):null,weightUnit:tracking.weightUnit(entry),
          assistance:!recovery&&tracking.assistance(safeRecord,exercise),
          minutes:!recovery&&mode==='time'?minutes(record.minutes):null,
          distance:distance?{...distance}:null,time,comment,recovery
        }));
      }
    }
    const chronological=(a,b)=>compare(a.time||'24:00',b.time||'24:00')||compare(a.token,b.token)||a.entryIndex-b.entryIndex;
    rows.sort((a,b)=>options.sort==='exercise'
      ?compare(progress.normalize(a.name),progress.normalize(b.name))||compare(b.day,a.day)||chronological(a,b)
      :(options.sort==='date-asc'?compare(a.day,b.day):compare(b.day,a.day))||chronological(a,b));
    return rows;
  }
  function summarize(rows){
    const result={workouts:0,totalSets:0,totalReps:0,minutes:0},workouts=new Set(),timed=new Set(),entries=new Set();
    for(const row of Array.isArray(rows)?rows:[]){
      if(!object(row)||typeof row.token!=='string'||!row.token)continue;
      workouts.add(row.token);
      if(row.recovery)continue;
      if(row.tracking==='time'){
        if(!timed.has(row.token)){result.minutes+=minutes(row.minutes)||0;timed.add(row.token)}
      }else if(row.tracking==='reps'){
        const key=JSON.stringify([row.token,row.entryIndex]);
        if(entries.has(key))continue;entries.add(key);
        const sets=count(row.sets),reps=count(row.reps);
        if(sets!==null&&reps!==null){result.totalSets+=sets;result.totalReps+=sets*reps}
      }
    }
    result.workouts=workouts.size;return result;
  }
  window.GymProgressLogData={build,summarize};
})();
