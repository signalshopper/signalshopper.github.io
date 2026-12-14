// Report only. No private timings are bundled or cached. All durations are seconds.
const finite=Number.isFinite;
const keys=['prep','compute','total'];
const labels=['Prep','Compute','Total'];
const modes={day:'Intraday',private:'Close',night:'Nightly'};
const field=(rows,name)=>Array.isArray(rows)?rows.find(r=>r?.name===name)?.body:null;
const validId=id=>typeof id==='string'&&id.trim().length>0;
const stamp=s=>{
  if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(Z|[+-]00:00)$/.test(s))return NaN;
  const t=Date.parse(s);
  return finite(t)&&new Date(t).toISOString().slice(0,19)===s.slice(0,19)?t:NaN;
};
function repeated(rows,key){
  const seen=new Set(),bad=new Set();
  for(const r of rows){
    const value=r[key];
    if(!validId(value)&&!finite(value))continue;
    if(seen.has(value))bad.add(value);
    seen.add(value);
  }
  return bad;
}
function measured(row,now){
  const {id,start,end,due,seconds,kind}=row;
  if(!validId(id)||!finite(start)||!finite(end)||end<=start||end>now+5000||
    !Object.hasOwn(modes,kind)||(due!=null&&(!finite(due)||due>start)))return null;
  const elapsed=(end-start)/1000;
  const posted=stamp(row.posted);
  const receipt=kind==='day'&&posted>=end&&posted<due+300000&&posted<=now+5000?
    {posted,postDelay:(posted-end)/1000,toPost:(posted-due)/1000}:{};
  // Independently truncated whole-second clocks may differ by up to a second.
  const exact=finite(seconds)&&seconds>0&&Number.isSafeInteger(seconds*10)&&Math.abs(seconds-elapsed)<=1;
  return {...receipt,id,kind,start,end,due,prep:due==null?null:(start-due)/1000,
    compute:exact?seconds:elapsed,exact,total:due==null?null:(end-due)/1000,derived:!!row.derived};
}
function clean(rows,now){
  const duplicates=['id','start','due','end'].map(key=>[key,repeated(rows,key)]);
  const accepted=[];
  for(const row of rows){
    if(duplicates.some(([key,dups])=>dups.has(row[key])))continue;
    const result=measured(row,now);
    if(result)accepted.push(result);
  }
  return {rows:accepted.sort((a,b)=>a.start-b.start),omitted:rows.length-accepted.length};
}
// Older day relays contain only clocks. Reconstruct a slot only on a complete
// single-day regular schedule with one distinct final private slot. Never round
// to a five-minute mark without the session's own boundaries.
function schedule(s){
  const first=stamp(s?.first),last=stamp(s?.last),n=s?.runs?.due,step=s?.every*1000;
  if(!finite(first)||!finite(last)||!Number.isSafeInteger(n)||n<3||n>3000||
     !finite(s?.every)||step!==300000||last-first>=86400000||last<=first+(n-1)*step)return null;
  const begin=stamp(s.started),updated=stamp(s.updated),end=stamp(s.ended);
  if(![43,79].includes(n)||![first,last,begin,updated].every(t=>finite(t)&&t%1000===0)||
    first%60000||last%60000||!['running','waiting','ended'].includes(s.state)||begin>first||
    begin<first-30900000||updated<begin||updated>=last+27600000||
    !Number.isInteger(s.runs.finished)||s.runs.finished<0||s.runs.finished>n||
    (s.state==='ended'&&(!finite(end)||end>updated))||[0,6].includes(new Date(first).getUTCDay()))return null;
  const finalDay=first+(n-2)*step;
  if(ct(last,'hour')!=='16:20'||ct(first,'hour')!=='08:35'||!['15:00','12:00'].includes(ct(finalDay,'hour')))return null;
  const skipped=new Set((Array.isArray(s.skipped)?s.skipped:[]).map(r=>stamp(r?.due)));
  return start=>{
    const slot=start>=last?last:first+Math.floor((start-first)/step)*step;
    if(slot<first||slot>finalDay&&slot!==last||start-slot>=step||skipped.has(slot))return null;
    return {due:slot,kind:slot===last?'private':'day',derived:true};
  };
}
function ledger(rows){
  const byId=new Map(),lines=field(rows,'ledger')?.lines;
  if(Array.isArray(lines))for(const line of lines){
    if(!validId(line?.run)||!['run-started','run-finished','run-failed'].includes(line.kind))continue;
    if(!byId.has(line.run))byId.set(line.run,{id:line.run});
    const v=byId.get(line.run);
    if(line.kind==='run-started'){
      if('start' in v||line.madeUp===true)v.reject=true;
      v.start=stamp(line.at);
    }else{
      if('end' in v||line.kind!=='run-finished')v.reject=true;
      v.end=stamp(line.at);v.seconds=line.seconds;
    }
  }
  return byId;
}
function records(rows,night,now){
  const s=field(rows,'session'),h=s?.timingHistory,events=ledger(rows);
  const status=field(rows,'status')?.run;
  const list=[],seen=new Set();
  const plan=night?null:schedule(s);
  const from=stamp(s?.started),to=stamp(s?.ended);
  const hasVersion=h?.v===1&&Array.isArray(h.runs)&&h.runs.length<=3000&&!!plan&&
    !s.runs.failed&&!s.runs.skipped&&Array.isArray(s.skipped)&&!s.skipped.length&&
    stamp(s.updated)<=now+5000&&
    (s.state!=='ended'||(s.ending==null||s.ending==='over')&&s.runs.finished===s.runs.due);
  const sessionValid=night||finite(from)&&from<=now+5000;
  if(!sessionValid)return {rows:[],omitted:0};
  let omitted=0;
  if(hasVersion&&!night)for(const t of h.runs){
    const id=t?.id,old=events.get(id);
    const row={id,start:stamp(t?.start),end:stamp(t?.end),due:stamp(t?.due),kind:t?.kind,seconds:t?.seconds,posted:t?.posted};
    seen.add(id);
    // A retained timing can predate the visible warning ledger. Shared
    // events must agree exactly whenever they are present.
    const slot=plan(row.start);
    if(!slot||slot.kind!==row.kind||slot.due!==row.due||row.start<from||finite(to)&&row.end>to||
       typeof id!=='string'||!/^\d{8}T\d{6}Z$/.test(id)||id!==t?.start?.replace?.(/[-:]/g,'')||
       ![t?.start,t?.end,t?.due].every(x=>typeof x==='string'&&x.length===20&&x.endsWith('Z'))||
       row.end>stamp(s.updated)||row.kind==='day'&&row.end>=Math.min(stamp(s.last),
         row.due===stamp(s.first)+(s.runs.due-2)*300000?stamp(s.last):row.due+300000)||
       old?.reject||t?.madeUp===true||
       (t?.state!=null&&t.state!=='finished')||
       (old&&(('start' in old&&old.start!==row.start)||('end' in old&&old.end!==row.end))))row.kind=null;
    list.push(row);
  }
  for(const e of events.values()){
    if(seen.has(e.id)||!('end' in e))continue;
    if(!night&&finite(from)&&e.start<from)continue;
    if(e.reject||!finite(e.start)||!night&&finite(to)&&e.end>to){omitted++;continue}
    let scheduleInfo=night?{kind:'night'}:plan?.(e.start);
    if(!night&&plan&&!scheduleInfo){omitted++;continue}
    if(!night&&!scheduleInfo){
      const last=stamp(s?.last);
      if(finite(last)&&e.start>=last)scheduleInfo={kind:'private'};
      else scheduleInfo={kind:'day'};
    }
    const seconds=e.seconds??(status?.state==='finished'&&status.id===e.id&&
      stamp(status.started)===e.start&&stamp(status.finished)===e.end?status.seconds:null);
    list.push({...e,...scheduleInfo,seconds});
  }
  if(night&&status?.state==='finished'&&status.madeUp!==true&&validId(status.id)&&!events.has(status.id)){
    list.push({kind:'night',id:status.id,start:stamp(status.started),end:stamp(status.finished),seconds:status.seconds});
  }
  const result=clean(list,now);
  const reported=s?.runs?.finished;
  if(!night&&Number.isSafeInteger(reported)&&result.rows.length>reported)
    return {rows:[],omitted:list.length+omitted,unsupported:true};
  return {...result,omitted:omitted+result.omitted,unsupported:!!h&&!hasVersion};
}
// A current publication proves only the exact matching run. An absent
// receipt cannot establish an attempted, delayed or withheld publication.
export function withReceipts(report,receipts,now){
  const duplicate=repeated(receipts,'id'),same=repeated(report.rows,'id');
  const map=new Map(receipts.map(x=>[x.id,x]));
  const rows=report.rows.map(row=>{
    const item=map.get(row.id);
    if(finite(row.posted))return row;
    if(!item||duplicate.has(row.id)||same.has(row.id)||item.simulated!==false||row.kind==='private'||
       !finite(item.asOf)||!finite(item.posted)||item.asOf>item.posted||item.posted>now+5000||
       item.posted<row.end||item.approx)return row;
    return {...row,posted:item.posted,postDelay:(item.posted-row.end)/1000,
      toPost:finite(row.due)?(item.posted-row.due)/1000:null};
  });
  return {...report,rows};
}
export function timings(day,night,now,feed){
  const a=records(day,false,now),b=records(night,true,now);
  const s=field(day,'session'),done=s?.runs?.finished;
  const last=stamp(s?.last);
  const privateDone=a.rows.some(r=>r.kind==='private')||
    (finite(last)&&stamp(s?.latest?.due)===last&&s?.latest?.worked===true);
  const expected=Number.isSafeInteger(done)&&done>=0?Math.max(0,done-Number(privateDone)):null;
  return withReceipts({rows:[...a.rows,...b.rows],expected,dayOmitted:a.omitted,nightOmitted:b.omitted,unsupported:a.unsupported},
    feed?[feed]:[],now);
}
export function savedTimings(data){
  const input=data.runs.filter(x=>x.state==='finished');
  const every=data.session?.every;
  const list=input.map(r=>({id:String(r.start),start:r.start,end:r.end,due:r.due,
    kind:finite(r.due)&&ct(r.due,'hour')==='16:20'&&every===300?'private':'day'}));
  const result=clean(list,data.local||data.checked);
  return {rows:result.rows,dayOmitted:result.omitted,nightOmitted:0,saved:true};
}
const formats=new Map();
function ct(t,mode='short'){
  if(!finite(t))return 'Unknown';
  if(!formats.has(mode))formats.set(mode,new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',
    ...(mode==='date'||mode==='long'?{month:'short',day:'numeric'}:{}),
    ...(mode==='date'?{}:{hour:'numeric',minute:'2-digit'}),...(mode==='exact'?{second:'2-digit'}:{}),
    ...(mode==='hour'?{hourCycle:'h23'}:{})}));
  return formats.get(mode).format(t);
}
const fmt=n=>finite(n)?Number(n.toFixed(2))+' s':'—';
const value=(row,k)=>k==='compute'&&row&&!row.exact?'≈'+fmt(row.compute):fmt(row?.[k]);
export function matchTiming(report,run){
  if(!report||run?.state!=='finished'||run.simulated)return null;
  const matches=report.rows.filter(r=>r.kind!=='night'&&r.start===run.start&&r.end===run.end&&
    (report.saved?r.due===run.due:validId(run.id)&&r.id===run.id));
  return matches.length===1?matches[0]:null;
}
export function timingLine(row){
  return keys.map((k,i)=>labels[i]+' '+value(row,k)).join(' · ');
}
export function stats(rows,key){
  const v=rows.map(r=>r[key]).filter(finite).sort((a,b)=>a-b),n=v.length;
  if(!n)return {n};
  return {n,median:(v[Math.floor((n-1)/2)]+v[Math.floor(n/2)])/2,
    mean:v.reduce((a,b)=>a+b,0)/n,p95:v[Math.ceil(.95*n)-1],max:v[n-1],over:v.filter(x=>x>60).length};
}
export function direction(rows,key){
  const size=Math.min(12,Math.floor(rows.length/2));
  if(size<3)return 'Need 6 comparable runs for a trend';
  const a=stats(rows.slice(-2*size,-size),key),b=stats(rows.slice(-size),key);
  if(a.n!==size||b.n!==size)return 'Trend unavailable · incomplete timing';
  const delta=+(b.median-a.median).toFixed(2);
  return (delta===0?'Unchanged':delta>0?'↑ '+fmt(delta)+' slower':'↓ '+fmt(-delta)+' faster')+
    ' · last '+size+' median '+fmt(b.median)+' vs '+fmt(a.median)+' for previous '+size;
}
function chart(rows,ref){
  const width=640,height=140,top=Math.max(5,ref?60:0,...rows.flatMap(r=>keys.map(k=>r[k]??0)));
  const hi=Math.ceil((top+1)/10)*10;
  const x=i=>rows.length===1?width/2:width*i/(rows.length-1);
  const y=n=>height*(1-n/hi);
  const grid=[0,.5,1].map(a=>'<path d="M0 '+a*height+'H640" stroke="#334158" stroke-dasharray="4 6"/>').join('');
  const limit=ref?'<path d="M0 '+y(60)+'H640" stroke="#f4a6ab" stroke-dasharray="7 4"/>':'';
  const series=keys.map(k=>{
    let d='',pen=false;
    for(const [i,r] of rows.entries()){
      const n=r[k];
      if(!finite(n)){pen=false;continue}
      d+=(pen?'L':'M')+x(i).toFixed(2)+','+y(n).toFixed(2)+'h.01';
      pen=true;
    }
    return '<path class="rt-'+k+'" d="'+d+'" fill="none" stroke="currentColor" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5"/>';
  }).join('');
  const axis=[...new Set([0,Math.floor((rows.length-1)/2),rows.length-1])].map(i=>{
    const r=rows[i];return '<span>'+ct(r.due??r.start,r.kind==='night'?'date':'short')+'</span>';
  }).join('');
  return '<div class="rt-chart"><div class="rt-scale"><span>'+hi+'s</span><span>'+hi/2+'</span><span>0</span></div>'+
    '<div class="rt-graph"><svg viewBox="0 0 640 140" preserveAspectRatio="none" aria-hidden="true">'+grid+limit+series+'</svg>'+
    (ref?'<small style="top:'+100*y(60)/height+'%">60 s</small>':'')+
    '<i></i><input id="scrub" aria-label="Inspect run timing" type="range" min="0" max="'+(rows.length-1)+'">'+
    '<div class="rt-axis">'+axis+'</div></div></div>';
}
function metrics(rows,key){
  const s=stats(rows,key);
  return '<div class="rt-kpis">'+keys.map((k,i)=>{
    const v=stats(rows,k);
    return '<button type="button" class="rt-'+k+'" data-rt="'+k+'" aria-pressed="'+(k===key)+'"><span>'+
      labels[i]+'</span><b>'+fmt(v.median)+'</b></button>';
  }).join('')+'</div><div class="rt-baseline"><strong>'+labels[keys.indexOf(key)]+' · '+s.n+
    ' timed</strong> <span>p95 <b>'+fmt(s.p95)+'</b> · Peak <b>'+fmt(s.max)+'</b></span></div>'+
    '<p class="rt-direction">'+direction(rows,key)+'</p>';
}
function detail(rows){
  return '<div class="rt-scroll" tabindex="0" role="region" aria-label="Completed run timing details"><table>'+
    '<thead><tr><th>Scheduled CT</th><th>Start</th><th>Finish</th><th>Prep</th><th>Compute</th><th>Total</th><th>Posted</th><th>To post</th></tr></thead><tbody>'+
    rows.slice().reverse().map(r=>'<tr><th scope="row">'+ct(r.due,'long')+'</th><td>'+ct(r.start,'exact')+'</td><td>'+ct(r.end,'exact')+'</td>'+
      keys.map(k=>'<td>'+value(r,k)+'</td>').join('')+'<td>'+ct(r.posted,'exact')+'</td><td>'+fmt(r.toPost)+'</td></tr>').join('')+'</tbody></table></div>'+
    '<p>Prep runs from the scheduled time through waiting, terminal startup and the data pull. Compute is elapsed engine time, including local feed generation. Total runs from scheduled time to finish. Separate whole-second timestamps can cause rounding differences.</p>'+
    '<p>Posted is a confirmed site receipt. To post runs from scheduled time to receipt. It excludes browser refresh. Missing receipts are unknown. A short calculation alone cannot establish one-minute readiness.</p>'+
    '<p>p95 is the 95th percentile by nearest rank. The trend compares equal groups of consecutive retained runs. The chart spaces completed runs evenly. Gaps in the record can hide other runs.</p>';
}
function receiptSummary(rows){
  const total=stats(rows,'total'),sent=stats(rows,'toPost');
  return '<div class="rt-receipts"><span>Calculated within 60 s <b>'+(total.n?(total.n-total.over)+' of '+total.n:'Unknown')+'</b></span><span>Totals over 60 s <b>'+(total.n?total.over+' of '+total.n:'Unknown')+'</b></span>'+
    '<span>Confirmed posts <b>'+rows.filter(r=>finite(r.posted)).length+' of '+rows.length+'</b></span>'+
    (sent.n?'<span>Posted within 60 s <b>'+(sent.n-sent.over)+' of '+sent.n+'</b></span><span>Slowest post <b>'+fmt(sent.max)+'</b></span>':'')+'</div>';
}
export function timingPanel(){
  let mode='day',range=Infinity,key='total',selected=null,ref=false,expanded=false;
  const group=(name,items,val)=>'<div class="rt-switch" role="group" aria-label="'+name+'">'+items.map(([v,title])=>
    '<button type="button" data-rt="'+v+'" aria-pressed="'+(val===v)+'">'+title+'</button>').join('')+'</div>';
  function paint(host,report,focus){
    if(!host)return;
    const retained=(report?.rows||[]).filter(r=>r.kind===mode);
    const rows=retained.slice(-range);
    const total=retained.length,omitted=(mode==='night'?report?.nightOmitted:report?.dayOmitted)||0;
    const estimate=rows.filter(r=>!r.exact).length,derived=rows.filter(r=>r.derived).length;
    const known=mode==='day'&&finite(report?.expected);
    const missing=known&&report.expected!==total;
    const title='<div class="rt-head"><h2>Run timing</h2>'+group('Run type',Object.entries(modes),mode)+'</div>';
    const options='<div class="rt-options">'+group('Timing range',[[12,'12 runs'],[24,'24 runs'],[Infinity,'All']],range)+
      '<label><input type="checkbox" data-rt="ref" '+(ref?'checked':'')+'>60 s line</label></div>';
    const coverage='<p class="rt-coverage">'+(report?.saved?'Saved · ':'')+(rows.length?ct(rows.at(-1).start,'date')+' CT · ':'')+
      rows.length+' shown · '+total+' retained'+(known?' of '+report.expected+' finished':'')+
      (missing?' · Partial history':'')+(omitted?' · '+omitted+' excluded from '+(mode==='night'?'night':'day')+' source':'')+
      (report?.unsupported&&mode!=='night'?' · History format unavailable':'')+'</p>';
    const note='<p class="rt-note">'+(estimate?'≈ '+estimate+' computed from whole-second clocks. ':'')+
      (derived?'Schedule matched from session slots. ':'')+'— Unknown. Total excludes posting and screen refresh.</p>';
    host.innerHTML='<div class="rt" role="region" aria-label="Calculation timing">'+title+coverage+(rows.length?
      options+'<p class="rt-caption">Median time · select for trend</p>'+metrics(rows,key)+
      chart(rows,ref)+'<output id="reading"></output>'+receiptSummary(rows)+note+
      '<details data-key="run-timing" '+(expanded?'open':'')+'><summary data-rt="details">All '+rows.length+' timings and definitions</summary>'+
      detail(rows)+'</details>':'<p class="rt-empty">No verified '+modes[mode].toLowerCase()+' timings in this report. Check report coverage.</p>')+'</div>';
    const slider=host.querySelector('#scrub');
    if(slider){
      let i=rows.findIndex(r=>r.start===selected);
      slider.value=i<0?rows.length-1:i;
      function inspect(){
        const idx=Number(slider.value),r=rows[idx];
        host.querySelector('.rt-graph i').style.left=(rows.length===1?50:100*idx/(rows.length-1))+'%';
        const when=finite(r.due)?ct(r.due,'long')+' due':ct(r.start,'long')+' start';
        const text=when+' · '+timingLine(r);
        host.querySelector('#reading').textContent=text;
        slider.setAttribute('aria-valuetext',text.replaceAll('—','unknown'));
      }
      inspect();
      slider.oninput=()=>{selected=rows[Number(slider.value)].start;inspect()};
      const details=host.querySelector('.rt details');
      details.ontoggle=()=>{expanded=details.open};
    }
    for(const button of host.querySelectorAll('button[data-rt],input[data-rt]')){
      const v=button.dataset.rt;
      const act=e=>{
        e.stopPropagation();
        if(v==='ref')ref=button.checked;
        else if(keys.includes(v))key=v;
        else {if(Object.hasOwn(modes,v))mode=v;else range=Number(v);selected=null}
        paint(host,report,v);
      };
      if(v==='ref')button.onchange=act;else button.onclick=act;
    }
    if(focus){
      const node=focus==='scrub'?slider:[...host.querySelectorAll('[data-rt]')].find(el=>el.dataset.rt===focus);
      node?.focus({preventScroll:true});
    }
  }
  function capture(host){
    const active=document.activeElement;
    if(!host||!host.contains(active))return null;
    return active.id==='scrub'?'scrub':active.dataset.rt;
  }
  function reset(){mode='day';range=Infinity;key='total';selected=null;expanded=ref=false}
  return {paint,capture,reset};
}
