(() => {
  'use strict';
  const data=window.GymProgressLogData, get=id=>document.getElementById(id);
  const make=(tag,text,className)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(className)el.className=className;return el};
  const formatNumber=value=>value==null?'—':Number(value).toLocaleString(undefined,{maximumFractionDigits:3});
  const formatDate=day=>new Date(day+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  const pageSize=50;
  let source={},lookup=()=>null,through='',filtered=[],page=1;
  const section=make('section',null,'workout-log');section.id='workout-log';section.setAttribute('aria-labelledby','workout-log-title');
  section.innerHTML=`<div class="log-heading"><div><span class="eyebrow">YOUR WORKOUT SPREADSHEET</span><h2 id="workout-log-title">Training log</h2><p>One row per set entry. All your numbers and notes in one place.</p></div><button type="button" id="log-export" class="secondary">Export CSV</button></div>
    <details id="log-filter-panel" class="log-filter-panel" open><summary>Search &amp; filters</summary><div class="log-filters"><label class="log-search">Search workouts<input id="log-search" type="search" placeholder="Exercise, muscle group, or comment"></label><label>Date range<select id="log-range"><option value="all">All dates</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></label><label>Status<select id="log-status"><option value="completed">Completed</option><option value="all">All logs</option><option value="planned">Planned</option></select></label><label>Sort by<select id="log-sort"><option value="date-desc">Newest first</option><option value="date-asc">Oldest first</option><option value="exercise">Exercise A–Z</option></select></label></div></details>
    <div class="log-totals" id="log-totals"></div>
    <div class="log-caption"><span id="log-count" role="status" aria-live="polite"></span><span>Select an exercise to edit · Scroll for all columns</span></div>
    <div class="log-sheet" role="region" aria-label="Workout tracking spreadsheet" tabindex="0"><table><caption class="log-sr-only">Training log. Each strength entry has its own row; time activities have one row.</caption><thead><tr><th scope="col" class="log-exercise-column">Exercise / activity</th><th scope="col">Date</th><th scope="col" class="log-numeric">Sets</th><th scope="col" class="log-numeric">Reps / set</th><th scope="col" class="log-numeric">Weight</th><th scope="col" class="log-numeric">Time (min)</th><th scope="col" class="log-numeric">Distance</th><th scope="col">Comment</th><th scope="col">Status</th></tr></thead><tbody id="log-body"></tbody></table><div class="log-empty" id="log-empty" hidden><strong>No workouts to show</strong><p id="log-empty-message"></p><button type="button" class="secondary" id="log-reset">Reset filters</button></div></div>
    <div class="log-pagination"><span id="log-page-label"></span><div><button type="button" id="log-previous" class="secondary">Previous</button><button type="button" id="log-next" class="secondary">Next</button></div></div>`;
  const analysis=get('performance-progress'),details=make('details',null,'progress-analysis');details.id='progress-analysis';
  details.append(make('summary','Exercise trends & personal bests'));
  analysis.before(section,details);details.append(analysis);
  const phone=window.matchMedia('(max-width:720px)');get('log-filter-panel').open=!phone.matches;
  phone.addEventListener('change',event=>{get('log-filter-panel').open=!event.matches});
  const activity=section.closest('.activity'),volume=make('details',null,'progress-analysis volume-analysis');
  volume.append(make('summary','Training time & activity totals'));
  for(const child of [...activity.children])if(child!==section&&child!==details&&!child.classList.contains('progress-date'))volume.append(child);
  activity.append(volume);
  const dateLabel=get('progress-date').parentElement;if(dateLabel.firstChild?.nodeType===Node.TEXT_NODE)dateLabel.firstChild.textContent='View through ';
  function edit(row){
    window.selectDay(row.day);window.GymNavigation.show('calendar');
    const details=[...document.querySelectorAll('.workout-details')].find(el=>el.dataset.id===row.id);
    if(details&&!details.hidden){details.open=true;details.scrollIntoView({block:'center'});const target=row.tracking==='reps'?details.querySelector('.set-entry[data-entry-index="'+row.entryIndex+'"] input'):details.querySelector('input');(target||details.querySelector('select,textarea'))?.focus({preventScroll:true})}
  }
  function renderRows(){
    const range=get('log-range').value,fromDate=new Date(through+'T12:00:00');
    if(range!=='all')fromDate.setDate(fromDate.getDate()-Number(range)+1);
    const from=range==='all'?undefined:fromDate.getFullYear()+'-'+String(fromDate.getMonth()+1).padStart(2,'0')+'-'+String(fromDate.getDate()).padStart(2,'0');
    filtered=data.build(source,lookup,{from,through,status:get('log-status').value,query:get('log-search').value,sort:get('log-sort').value});
    const totals=data.summarize(filtered),pages=Math.max(1,Math.ceil(filtered.length/pageSize));page=Math.max(1,Math.min(page,pages));
    get('log-totals').replaceChildren(...[['Workouts',totals.workouts],['Sets',totals.totalSets],['Total reps',totals.totalReps],['Minutes',totals.minutes]].map(([label,value])=>{const el=make('div');el.append(make('span',label),make('strong',formatNumber(value)));return el}));
    get('log-count').textContent=filtered.length+' entr'+(filtered.length===1?'y':'ies')+' · '+totals.workouts+' workout'+(totals.workouts===1?'':'s')+' · through '+formatDate(through);
    const body=get('log-body');body.replaceChildren();
    for(const row of filtered.slice((page-1)*pageSize,page*pageSize)){
      const tr=make('tr');tr.dataset.logKey=row.key;
      const date=make('td');date.append(make('span',formatDate(row.day)));if(row.time)date.append(make('small',row.time));
      const exercise=make('th',null,'log-exercise-column');exercise.scope='row';
      if(row.recovery)exercise.append(make('strong',row.name));else{const button=make('button',row.name,'log-name-edit');button.type='button';button.title='Edit this workout';button.setAttribute('aria-label','Edit '+row.name+' on '+formatDate(row.day)+(row.entryCount>1?', entry '+(row.entryIndex+1):''));button.onclick=()=>edit(row);exercise.append(button)}
      exercise.append(make('small',row.recovery?'Recovery':row.tracking==='reps'?'Entry '+(row.entryIndex+1)+' of '+row.entryCount:'Timed activity'));
      const weight=make('td',null,'log-numeric');weight.append(make('span',row.weight==null?'—':formatNumber(row.weight)+' '+row.weightUnit));if(row.assistance&&row.weight!=null)weight.append(make('small','Assistance'));
      const comment=make('td',null,'log-comment-cell');comment.append(make('div',row.comment||'—','log-comment-text'));
      const status=make('td');status.append(make('span',row.recovery?'Recovery':row.done?'Completed':'Planned','log-status '+(row.done?'log-completed':'log-planned')));
      tr.append(exercise,date,make('td',formatNumber(row.sets),'log-numeric'),make('td',formatNumber(row.reps),'log-numeric'),weight,make('td',formatNumber(row.minutes),'log-numeric'),make('td',row.distance?formatNumber(row.distance.value)+' '+row.distance.unit:'—','log-numeric'),comment,status);body.append(tr);
    }
    const empty=!filtered.length;get('log-empty').hidden=!empty;get('log-empty-message').textContent=Object.values(source).some(rows=>Array.isArray(rows)&&rows.length)?'Try All logs, a wider date range, or a different search.':'Log an activity from Today, or add an exercise to your calendar to start tracking.';
    get('log-export').disabled=empty;get('log-previous').disabled=page<=1;get('log-next').disabled=page>=pages;
    get('log-page-label').textContent=empty?'0 entries':((page-1)*pageSize+1)+'–'+Math.min(page*pageSize,filtered.length)+' of '+filtered.length+' entries';
  }
  const reset=()=>{get('log-search').value='';get('log-range').value='all';get('log-status').value='completed';get('log-sort').value='date-desc';page=1};
  for(const id of ['log-search','log-range','log-status','log-sort'])get(id)[id==='log-search'?'oninput':'onchange']=()=>{page=1;renderRows()};
  get('log-reset').onclick=()=>{reset();get('log-status').value='all';renderRows()};
  get('log-previous').onclick=()=>{page--;renderRows();get('log-body').closest('.log-sheet').scrollTop=0};
  get('log-next').onclick=()=>{page++;renderRows();get('log-body').closest('.log-sheet').scrollTop=0};
  const csvCell=value=>{let text=String(value??'');if(/^[=+@\-\t\r]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"'};
  get('log-export').onclick=()=>{
    const csv=[['Date','Start time','Exercise','Entry','Status','Sets','Reps per set','Total reps','Weight','Weight unit','Load type','Minutes','Distance','Distance unit','Comment'],...filtered.map(row=>[row.day,row.time,row.name,row.tracking==='reps'?row.entryIndex+1:'',row.recovery?'Recovery':row.done?'Completed':'Planned',row.sets,row.reps,row.sets!=null&&row.reps!=null?row.sets*row.reps:'',row.weight,row.weight==null?'':row.weightUnit,row.weight==null?'':row.assistance?'Assistance':'Load',row.minutes,row.distance?.value,row.distance?.unit,row.comment])].map(row=>row.map(csvCell).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'})),link=make('a');link.href=url;link.download='gym-stone-training-log-'+through+'.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const original=window.GymProgress.render;
  window.GymProgress.render=function(snapshot,records,exerciseOf,selected,today){original(snapshot,records,exerciseOf,selected,today);source=records;lookup=exerciseOf;through=selected;renderRows()};
  window.addEventListener('gym-account-changed',reset);
  const originalRender=window.render;
  window.render=function(){originalRender();get('progress-date').removeAttribute('max');get('progress-date').value=through};
  window.render();
})();
