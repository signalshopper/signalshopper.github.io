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
    (!Object.hasOwn(modes,kind)&&kind!=='unclassified')||(due!=null&&(!finite(due)||due>start)))return null;
  const elapsed=(end-start)/1000;
  const posted=stamp(row.posted);
  const receipt=kind==='day'&&posted>=end&&posted<due+300000&&posted<=now+5000?
    {posted,postDelay:(posted-end)/1000,toPost:(posted-due)/1000}:{};
  // Independently truncated whole-second clocks may differ by up to a second.
  const exact=finite(seconds)&&seconds>0&&seconds<86400&&Number.isSafeInteger(seconds*10)&&Math.abs(seconds-elapsed)<=1;
  // Only unavailable precision permits a clock estimate. Do not retain
  // any part of a run with an invalid supplied duration.
  if(seconds!=null&&!exact)return null;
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
// Invalid session metadata cannot turn an after-hours event into a regular
// run. Without a complete plan use clocks only, and never invent a due time.
function boundaries(s){
  const begin=stamp(s?.started),first=stamp(s?.first),last=stamp(s?.last);
  const calendar=t=>finite(begin)&&finite(t)&&t%60000===0&&
    ![0,6].includes(new Date(t).getUTCDay())&&
    new Date(t).toISOString().slice(0,10)===new Date(begin).toISOString().slice(0,10)&&
    s.every===300&&[43,79].includes(s.runs?.due);
  const opening=calendar(first)&&ct(first,'hour')==='08:35'&&begin<=first;
  const close=t=>calendar(t)&&ct(t,'hour')==='16:20'&&begin<t;
  const closing=close(last),latest=s?.latest,due=stamp(latest?.due);
  const worked=latest?.worked===true&&close(due)&&stamp(s.updated)>=due;
  const complete=worked&&s.state==='ended'&&s.ending==='over'&&
    s.runs.finished===s.runs.due&&s.runs.failed===0&&s.runs.skipped===0;
  const classify=e=>{
    const start=e.start;
    if(closing&&start>=last&&start<last+300000)return 'private';
    // Independently documented successful close with matching event pair.
    if(complete&&start>=due&&start<due+300000&&start===stamp(latest.started)&&
      e.end===stamp(latest.ended)&&e.end<=stamp(s.ended))return 'private';
    if(opening&&start>=first&&start<first+(s.runs.due-1)*300000)return 'day';
    if(!opening&&closing){
      const hour=ct(start,'hour');
      if(start<last&&hour>='08:35'&&hour<(s.runs.due===79?'15:05':'12:05'))return 'day';
    }
    return 'unclassified';
  };
  return {classify,confirmed:closing&&worked,closing};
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
// The subprocess can publish its timing before the session records its
// outcome. Keep that row for the plot without charging it to runs.finished.
function pendingClose(s){
  // The relay can read the session while still waiting for the close,
  // then read the ledger after it finishes. Final waiting has next=null.
  if(s?.state==='waiting'&&stamp(s.next)===stamp(s.last)){
    const plan=schedule(s);
    if(!plan)return false;
    // Keeper leaves latest null if nothing started and retains the newest 50 skips.
    if(s.latest===null){
      const {finished,failed,skipped,due}=s.runs,first=stamp(s.first);
      const kept=Math.min(skipped,50);
      return finished===0&&failed===0&&skipped===due-1&&Array.isArray(s.skipped)&&
        s.skipped.length===kept&&stamp(s.updated)>=first+(skipped-1)*300000&&
        s.skipped.every((row,i)=>stamp(row?.due)===first+(skipped-kept+i)*300000);
    }
    const due=stamp(s.latest?.due),slot=plan(due);
    return slot?.kind==='day'&&slot.due===due;
  }
  return s?.state==='running'&&s.latest?.worked===null&&s.latest.ended===null&&
    stamp(s.latest.due)===stamp(s.last);
}
function records(rows,night,now){
  const s=field(rows,'session'),h=s?.timingHistory,events=ledger(rows);
  const status=field(rows,'status')?.run;
  const list=[],seen=new Set();
  function duration(row,event){
    const live=status?.state==='finished'&&status.id===row.id&&
      stamp(status.started)===row.start&&stamp(status.finished)===row.end?status.seconds:null;
    const supplied=[row.seconds,event?.seconds,live].filter(v=>v!=null);
    return new Set(supplied).size>1?NaN:supplied[0];
  }
  const plan=night?null:schedule(s),fallback=night?null:boundaries(s);
  const from=stamp(s?.started),to=stamp(s?.ended);
  const hasVersion=h?.v===1&&Array.isArray(h.runs)&&h.runs.length<=3000&&!!plan&&
    !s.runs.failed&&!s.runs.skipped&&Array.isArray(s.skipped)&&!s.skipped.length&&
    stamp(s.updated)<=now+5000&&
    (s.state!=='ended'||(s.ending==null||s.ending==='over')&&s.runs.finished===s.runs.due);
  const sessionValid=night||finite(from)&&from<=now+5000;
  if(!sessionValid)return {rows:[],omitted:0};
  let omitted=0,closingConflict=false;
  if(hasVersion&&!night)for(const t of h.runs){
    const id=t?.id,old=events.get(id);
    const row={id,start:stamp(t?.start),end:stamp(t?.end),due:stamp(t?.due),kind:t?.kind,seconds:t?.seconds,posted:t?.posted};
    row.seconds=duration(row,old);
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
    if(!night&&plan&&!scheduleInfo){
      // A skipped slot is excluded from the plot. Do not silently discard
      // a matching close completion when deciding whether the count is safe.
      if(fallback.classify(e)==='private'&&measured({...e,kind:'private'},now))closingConflict=true;
      omitted++;continue;
    }
    if(!night&&!scheduleInfo)scheduleInfo={kind:fallback.classify(e)};
    const seconds=duration(e);
    list.push({...e,...scheduleInfo,seconds});
  }
  if(night&&status?.state==='finished'&&status.madeUp!==true&&validId(status.id)&&!events.has(status.id)){
    list.push({kind:'night',id:status.id,start:stamp(status.started),end:stamp(status.finished),seconds:status.seconds});
  }
  const result=clean(list,now);
  const reported=s?.runs?.finished;
  const ahead=!night&&pendingClose(s)&&result.rows.some(row=>row.kind==='private');
  if(!night&&Number.isSafeInteger(reported)&&result.rows.length>reported+Number(ahead))
    return {rows:[],omitted:list.length+omitted,unsupported:true,closingConflict:true};
  return {...result,omitted:omitted+result.omitted,unsupported:!!h&&!hasVersion,closingConflict};
}
// A current publication proves only the exact matching run. An absent
// receipt cannot establish an attempted, delayed or withheld publication.
export function withReceipts(report,receipts,now){
  const duplicate=repeated(receipts,'id'),same=repeated(report.rows,'id');
  const map=new Map(receipts.map(x=>[x.id,x]));
  const rows=report.rows.map(row=>{
    const item=map.get(row.id);
    if(finite(row.posted))return row;
    if(!item||duplicate.has(row.id)||same.has(row.id)||item.simulated!==false||['private','unclassified'].includes(row.kind)||
       !finite(item.asOf)||!finite(item.posted)||item.asOf>item.posted||item.posted>now+5000||
       item.posted<row.end||item.approx)return row;
    return {...row,posted:item.posted,postDelay:(item.posted-row.end)/1000,
      toPost:finite(row.due)?(item.posted-row.due)/1000:null};
  });
  return {...report,rows};
}
// A failure or skip clears the full timing history. The session still keeps
// the latest attempt and the newest skips, including a skipped final slot.
function uncertainClose(s,rows,privateDone){
  const last=stamp(s.last),attempt=s.latest;
  const atClose=stamp(attempt?.due)===last;
  const skipped=Array.isArray(s.skipped)&&s.skipped.some(slot=>stamp(slot?.due)===last);
  const failed=atClose&&attempt.worked===false;
  const {finished,due}=s.runs;
  const regular=rows.filter(row=>row.kind==='day').length;
  if((skipped&&(atClose||!s.runs.skipped))||(failed&&!s.runs.failed))return true;
  // A stopped session can end after the closing clock without reaching the
  // last slot, or while that slot is still running. Neither adds a finish.
  const interrupted=s.ending==='told'||s.ending==='broke';
  if(interrupted&&(stamp(attempt?.due)<last||(atClose&&attempt.worked===null)))return privateDone;
  if(privateDone)return skipped||failed||regular>=finished||stamp(s.updated)<last;
  if(skipped||failed||stamp(s.updated)<last||regular===finished)return false;
  // After the final update the keeper briefly waits with no next slot.
  // In either final state the clock alone cannot identify the lost slot.
  return (s.state==='ended'||(s.state==='waiting'&&s.next===null))&&finished<due;
}
export function timings(day,night,now,feed){
  const a=records(day,false,now),b=records(night,true,now);
  const s=field(day,'session'),done=s?.runs?.finished;
  const boundary=boundaries(s);
  const privateDone=boundary.confirmed||(!pendingClose(s)&&a.rows.some(r=>r.kind==='private'));
  const sessions=priorSessions(s,now);
  // Only Live Operations compares the regular count with the scheduled total.
  if(sessions.sessionInfo?.partial&&(a.closingConflict||uncertainClose(s,a.rows,privateDone)))
    sessions.sessionInfo.uncertainClose=true;
  const unclear=!privateDone&&!boundary.closing&&(done===s?.runs?.due||
    a.rows.some(r=>r.kind==='unclassified'));
  const expected=!unclear&&Number.isSafeInteger(done)&&done>=0?Math.max(0,done-Number(privateDone)):null;
  a.omitted+=a.rows.filter(r=>r.kind==='unclassified').length;
  return withReceipts({...sessions,rows:[...a.rows,...b.rows],expected,dayOmitted:a.omitted,nightOmitted:b.omitted,unsupported:a.unsupported},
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
export function timingLine(row,only=keys){
  return only.map(k=>labels[keys.indexOf(k)]+' '+value(row,k)).join(' · ');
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
const {dailyRows,comparison}=(()=>{
// Read the optional verified aggregate independently of live run timing.
// sessionDay must come from the active session's validated Central date.
const finite=Number.isFinite;
const shape=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&
  Object.keys(x).length===fields.split(' ').length&&fields.split(' ').every(k=>Object.hasOwn(x,k));
const day=s=>{
  if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d$/.test(s))return NaN;
  const time=Date.parse(s+'T00:00Z');
  return finite(time)&&new Date(time).toISOString().startsWith(s)?time:NaN;
};
const num=(x,limit)=>finite(x)&&x>=0&&x<limit&&Number(x.toFixed(2))===x;
function metric(m,n,threshold,limit){
  if(!m||!Number.isInteger(m.n)||m.n<0||m.n>n)return false;
  if(!m.n)return shape(m,'n');
  return shape(m,'n median mean p95 maximum'+(threshold?' within60':''))&&
    [m.median,m.mean,m.p95,m.maximum].every(x=>num(x,limit))&&
    m.median<=m.p95&&m.p95<=m.maximum&&m.mean<=m.maximum&&
    (!threshold||Number.isInteger(m.within60)&&m.within60>=0&&m.within60<=m.n&&
      (m.maximum<=60?m.within60===m.n:m.within60<m.n));
}
function valid(d){
  if(!shape(d,'date mode every prep compute total acknowledged private')||
      !['regular','early'].includes(d.mode)||d.every!==300)return false;
  const n=d.mode==='regular'?78:42,p=d.private;
  return metric(d.prep,n,false,300)&&d.prep.n===n&&metric(d.compute,n,false,86400)&&
    metric(d.total,n,true,86400)&&d.total.n===n&&metric(d.acknowledged,n,true,300)&&
    shape(p,'prep compute total')&&Number.isInteger(p.prep)&&num(p.prep,300)&&
    Number.isInteger(p.total)&&p.total>p.prep&&p.total<86400&&
    (p.compute===null||num(p.compute,86400)&&Number.isSafeInteger(p.compute*10)&&p.compute>0&&Math.abs(p.total-p.prep-p.compute)<=1);
}
function dailyRows(session,sessionDay,mode){
  const h=session?.timingTrends,asOf=day(sessionDay);
  if(!['regular','early','private'].includes(mode)||!finite(asOf)||!shape(h,'v asOfDay days')||
    h.v!==1||sessionDay!==h.asOfDay||!Array.isArray(h.days)||h.days.length>20)return [];
  const out=[];
  let prev=-Infinity;
  for(const d of h.days){
    const t=day(d?.date);
    if(!(prev<t&&t<asOf&&t>asOf-30*86400000)||[0,6].includes(new Date(t).getUTCDay())||!valid(d))return [];
    prev=t;
    if(mode==='private'){
      const single=x=>finite(x)?{median:x,n:1,mean:x,p95:x,maximum:x}:{n:0};
      out.push({date:d.date,prep:single(d.private.prep),compute:single(d.private.compute),
        total:{...single(d.private.total),within60:Number(d.private.total<=60)},acknowledged:{n:0}});
    }else if(mode===d.mode)out.push(d);
  }
  return out;
}
const fmt=x=>finite(x)?Number(x.toFixed(2))+' s':'Unknown';
function comparison(rows,key){
  if(rows.length<2)return 'Need two comparable completed sessions';
  const [a,b]=rows.slice(-2);
  if(![a,b].every(r=>r[key].n===r.total.n))return 'Trend unavailable · incomplete precision';
  const diff=+(b[key].median-a[key].median).toFixed(2);
  return (diff===0?'Unchanged':fmt(Math.abs(diff))+(diff>0?' slower':' faster'))+
    ' · '+b.date+' vs '+a.date;
}
return {dailyRows,comparison};
})();
// The active session owns the date anchor. An optional history never supplies
// its own authority, active-day timings, diagnostics or receipt identities.
// Keep the original report anchor checks. Also expire completed summaries
// against the current Chicago calendar date, independently of relay activity.
// UTC ordinals here represent date labels, not 24-hour elapsed intervals.
const marketDate=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',
  calendar:'iso8601',year:'numeric',month:'2-digit',day:'2-digit'});
function enforceWindow(report,now){
  const prior=report?.prior;
  if(!prior)return false;
  let today=NaN;
  if(finite(now)&&Math.abs(now)<=8640000000000000){
    const parts=Object.fromEntries(marketDate.formatToParts(now).map(x=>[x.type,x.value]));
    today=Date.UTC(+parts.year,+parts.month-1,+parts.day);
  }
  const anchor=Date.parse(report.sessionInfo.anchor+'T00:00:00Z');
  const valid=today>=anchor;
  const eligible=row=>{
    const date=Date.parse(row.date+'T00:00:00Z');
    return valid&&date<today&&date>today-30*86400000;
  };
  // Every validated day has a private pull. Dates are in ascending order.
  if(eligible(prior.close[0]))return false;
  const close=prior.close.filter(eligible);
  if(close.length){
    report.prior={regular:prior.regular.filter(eligible),early:prior.early.filter(eligible),close};
  }else{
    delete report.prior;
    if(valid)report.priorExpired=true;
    else report.priorInvalid=true;
  }
  return true;
}
function priorSessions(s,now){
  if(!s||!schedule(s)||stamp(s.updated)>now+5000)return {};
  const anchor=s.first.slice(0,10);
  const partial=s.state!=='ended'||s.ending!=='over'||s.runs.finished!==s.runs.due||
    !!s.runs.skipped||!!s.runs.failed;
  const sessionInfo={anchor,partial,regular:s.runs.due===79};
  if(!s.timingTrends)return {sessionInfo};
  const regular=dailyRows(s,anchor,'regular'),early=dailyRows(s,anchor,'early');
  const close=dailyRows(s,anchor,'private');
  if(!close.length)return {sessionInfo,priorInvalid:true};
  const result={sessionInfo,prior:{regular,early,close}};
  enforceWindow(result,now);
  return result;
}
function priorView(report,mode,which,key,open,group){
  if(mode==='night'||!report?.sessionInfo)return '';
  const {sessionInfo:info,prior}=report;
  if(report.priorExpired)return '<p id="historical-trends" tabindex="-1" class="rt-note">Historical trends · No prior sessions remain within the 30-day window.</p>';
  if(!prior)return '<p id="historical-trends" tabindex="-1" class="rt-note">Historical trends · '+(report.priorInvalid?'Prior sessions unverified.':'No prior sessions supplied.')+'</p>';
  const pull=mode==='private';
  const cohort=pull?'close':which||(info.regular?'regular':'early');
  const list=prior[cohort];
  const name={regular:'regular',early:'early close',close:'private pull'}[cohort];
  const measure=labels[keys.indexOf(key)];
  const trend=list.length>1?comparison(list,key):'';
  const label=list.length+' prior '+name+' '+(list.length===1?'day':'days');
  const latest=list.at(-1)?.[key];
  const headline=trend?trend.split(' · ')[0]:latest?.n?fmt(latest.median):'';
  const toggle='<button type="button" id="historical-trends" data-rt="prior" aria-controls="rt-prior" aria-expanded="'+open+
    '" style="text-align:left;white-space:normal;max-width:100%;padding-left:0;color:#abd1ff">'+
    (open?'▾ ':'▸ ')+'Historical trends · '+label+(headline?' · '+measure+' '+headline:'')+
    (!list.length?' · View other sessions':'')+'</button>';
  const choices=group('Prior measure',keys.map((k,i)=>['prior-'+k,labels[i]]),'prior-'+key);
  const types=pull?'':group('Prior day type',[['regular','Regular ('+prior.regular.length+')'],
    ['early','Early close ('+prior.early.length+')']],cohort);
  const max=Math.max(1,...list.map(d=>d[key].median??0));
  const detail=list.slice().reverse().map(d=>{
    const m=d[key],a=d.acknowledged,full=m.n===d.total.n;
    const delay=a.n?' · '+a.within60+' of '+a.n+' within 60 s · Peak '+fmt(a.maximum):' · Timing unknown';
    return '<div style="border-top:1px solid var(--edge);padding:10px 0">'+
      '<div class="rt-baseline"><time>'+d.date+'</time><b>'+fmt(m.median)+'</b></div>'+
      (m.n?'<div aria-hidden="true" style="height:5px;margin:5px 0;border-radius:4px;background:#79b7ff;width:'+100*m.median/max+'%"></div>':'')+
      '<p class="rt-note">'+(full?'':'Partial coverage · ')+m.n+' of '+d.total.n+' timed'+
      (pull?'':' · Mean '+fmt(m.mean)+' · p95 '+fmt(m.p95)+' · Peak '+fmt(m.maximum))+'</p>'+
      '<p class="rt-note">Total within 60 s · '+d.total.within60+' of '+d.total.n+'</p>'+
      (pull?'':'<p class="rt-note">Confirmed posts · '+a.n+' of '+d.total.n+delay+
        (a.n<d.total.n?' · '+(d.total.n-a.n)+' unknown':'')+'</p>')+'</div>';
  }).join('');
  return toggle+'<div id="rt-prior" '+(open?'':'hidden')+'>'+
    '<div class="rt-options">'+types+choices+'</div>'+
    '<p class="rt-note">'+(pull?'One separate private pull per day':'Daily medians · Five-minute schedule')+
    ' · Before '+info.anchor+' CT. Only retained completed days appear.</p>'+
    '<p class="rt-direction" role="status">'+(list.length?comparison(list,key):'No verified days of this type')+'</p>'+
    (list.length?'<div class="rt-scroll" tabindex="0" data-rt="prior-list" role="region" aria-label="Earlier completed sessions">'+detail+'</div>':'')+
    '<p class="rt-note">Total ends at calculation finish. Site acknowledgements exclude browser refresh.</p></div>';
}
export function timingPanel({showRunTotal=false}={}){
  let priorOpen=false,which=null,priorKey='total';
  let mode='day',range=Infinity,key='total',selected=null,ref=false,expanded=false;
  const group=(name,items,val)=>'<div class="rt-switch" role="group" aria-label="'+name+'">'+items.map(([v,title])=>
    '<button type="button" data-rt="'+v+'" aria-pressed="'+(val===v)+'">'+title+'</button>').join('')+'</div>';
  // Reuse the hosts' existing clocks. A hidden or detached view must
  // never be recreated by an old response or by a clock callback.
  function expire(host,report){
    if(!enforceWindow(report,Date.now()))return false;
    if(host?.isConnected&&host.querySelector('.rt'))paint(host,report,capture(host));
    return true;
  }
  function paint(host,report,focus){
    if(!host)return;
    enforceWindow(report,Date.now());
    const retained=(report?.rows||[]).filter(r=>r.kind===mode);
    const rows=retained.slice(-range);
    const total=retained.length,omitted=(mode==='night'?report?.nightOmitted:report?.dayOmitted)||0;
    const estimate=rows.filter(r=>!r.exact).length,derived=rows.filter(r=>r.derived).length;
    const known=mode==='day'&&finite(report?.expected)&&!(showRunTotal&&report.sessionInfo?.uncertainClose);
    const missing=known&&report.expected!==total;
    const dayInfo=mode==='night'?null:report?.sessionInfo;
    const planned=dayInfo?.regular?78:42;
    const status=dayInfo?.partial?'Partial session'+(known&&report.expected<=planned?
      ' · '+report.expected+' of '+planned+' regular slots complete'+
        (showRunTotal?'. The ‘Runs completed’ target includes one scheduled private closing run.':''):
      showRunTotal&&mode==='day'?' · Number of completed regular slots unknown.':''):'';
    const title='<div class="rt-head"><h2>Run timing</h2>'+group('Run type',Object.entries(modes),mode)+'</div>';
    const options='<div class="rt-options">'+group('Timing range',[[12,'12 runs'],[24,'24 runs'],[Infinity,'All']],range)+
      '<label><input type="checkbox" data-rt="ref" '+(ref?'checked':'')+'>60 s line</label></div>';
    // The three counts are one number while every finished run is kept and shown, and the card says that number
    // twice more. They are given when they differ, and when the number of finished runs is not known.
    const same=rows.length>0&&rows.length===total&&!missing&&(known||mode!=='day');
    const line=[report?.saved?'Saved':'',rows.length?ct(rows.at(-1).start,'date')+' CT':'',
      same?'':rows.length+' shown · '+total+' retained'+(known?' of '+report.expected+' finished':''),
      status,missing?'Partial history':'',omitted?omitted+' excluded from '+(mode==='night'?'night':'day')+' source':'',
      report?.unsupported&&mode!=='night'?'History format unavailable':''].filter(Boolean).join(' · ');
    const coverage='<p class="rt-coverage">'+line+'</p>';
    const empty=known&&report.expected===0&&dayInfo?.partial?
      'No completed intraday runs for '+dayInfo.anchor+' CT yet.':
      'No verified '+modes[mode].toLowerCase()+' timings for this session. Check report coverage.';
    const note='<p class="rt-note">'+(estimate?'≈ '+estimate+' computed from whole-second clocks. ':'')+
      (derived?'Schedule matched from session slots. ':'')+'— Unknown. Total excludes posting and screen refresh.</p>';
    host.innerHTML='<div class="rt" role="region" aria-label="Calculation timing">'+title+coverage+(rows.length?
      options+'<p class="rt-caption">Median time · select for trend</p>'+metrics(rows,key)+
      chart(rows,ref)+'<output id="reading"></output>'+receiptSummary(rows)+note+
      '<details data-key="run-timing" '+(expanded?'open':'')+'><summary data-rt="details">All '+rows.length+' timings and definitions</summary>'+
      detail(rows)+'</details>':'<p class="rt-empty">'+empty+'</p>')+
      priorView(report,mode,which,priorKey,priorOpen,group)+'</div>';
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
        else if(v==='prior')priorOpen=!priorOpen;
        else if(v==='regular'||v==='early')which=v;
        else if(v.startsWith('prior-'))priorKey=v.slice(6);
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
  function reset(){priorOpen=false;which=null;priorKey='total';mode='day';range=Infinity;key='total';selected=null;expanded=ref=false}
  function showHistory(host,report){
    if(!host||!report?.sessionInfo)return;
    mode='day';
    priorOpen=true;
    which=null;
    paint(host,report);
    const heading=host.querySelector('#historical-trends');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'center'});
  }
  return {paint,capture,expire,reset,showHistory};
}
