import { runsOf } from '../signals/src/panel/when.mjs';

export const stamp = value => typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
const count = n => Number.isSafeInteger(n) && n >= 0;
export function sessionOf(s) {
  if (!s?.runs || !['running','waiting','ended'].includes(s.state)) return null;
  const {finished,failed,skipped,due} = s.runs;
  if (![finished,failed,skipped,due].every(count) || finished+failed+skipped > due ||
      !(s.every>0 && Number.isFinite(s.every)) || !Number.isFinite(stamp(s.started)) ||
      !(stamp(s.updated)>=stamp(s.started))) return null;
  return {finished,failed,skipped,due,state:s.state,ending:s.ending,
    first:stamp(s.first), started:stamp(s.started), updated:stamp(s.updated),
    next:s.state==='ended'?NaN:stamp(s.next), every:s.every,
    latest:stamp(s.latest?.started), ended:stamp(s.ended)};
}

// Ledger warnings may contain only a run ID, time and symbol. Never borrow
// categories from the latest status, the number of warnings or a different run.
const symbolName = x => typeof x==='string' && /^[A-Z][A-Z0-9.-]{0,15}$/.test(x);
const categories = ['currentCorrelation','dailyPrior','weeklyPair','shortHistory','recordBound','other'];
function validExpiry(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const at=Date.parse(value);
  return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===value;
}
function warningEvidence(run,start,end) {
  const events=run.events.filter(e=>e.kind==='warning');
  const named=events.filter(e=>symbolName(e.symbol));
  const warningSymbols=[...new Set(named.map(e=>e.symbol))];
  const terminals=run.events.filter(e=>['run-finished','run-failed'].includes(e.kind));
  const terminal=terminals.length===1 && terminals[0];
  const warnings=count(terminal?.warnings)?Math.max(events.length,terminal.warnings):events.length;
  const result={warnings,warningSymbols,unnamed:warnings-named.length};
  const s=terminal?.warningSummary;
  if(!warnings||!end||terminal?.kind!=='run-finished'||s?.v!==1||run.events.filter(e=>e.kind==='run-started').length!==1||
     events.some(e=>!(stamp(e.at)>=start && stamp(e.at)<=end))||
     (terminal.warnings!==undefined && terminal.warnings!==events.length)||
     !categories.every(k=>count(s[k]))||categories.reduce((n,k)=>n+s[k],0)!==events.length||
     !Array.isArray(s.affected)||s.affected.length!==s.currentCorrelation) return result;
  const affected=[];
  const remaining=new Map();
  for(const {symbol} of named)remaining.set(symbol,(remaining.get(symbol)||0)+1);
  for(const item of s.affected) {
    if(!remaining.get(item?.symbol)||!validExpiry(item.expiry))return result;
    remaining.set(item.symbol,remaining.get(item.symbol)-1);
    affected.push({symbol:item.symbol,expiry:item.expiry});
  }
  result.warningSummary={...Object.fromEntries(categories.map(k=>[k,s[k]])),affected};
  return result;
}

// Only show events scoped to this session. A truncated ledger cannot explain the
// missing rows, so counts always come from the session, never the graph.
export function engineData(rows, now) {
  const get = name => rows.find(r=>r?.name===name)?.body;
  const session = sessionOf(get('session'));
  const heartbeat = Math.max(...rows.map(r=>stamp(r?.sent_at)).filter(Number.isFinite));
  const log = get('ledger')?.lines;
  const runs = session && Array.isArray(log) ? runsOf(log).flatMap(r=>{
    const start=stamp(r.started), end=stamp(r.ended);
    const event=r.events.find(e=>e.kind==='run-started');
    if (!event || typeof r.id!=='string' || !(start>=session.started && start<=now+5000) ||
        (session.state==='ended' && !(start<=session.ended))) return [];
    const complete = end>=start && end<=now+5000;
    return [{id:r.id, start, end:complete?end:null,
      seconds:complete?(end-start)/1000:null, state:complete?r.state:
        session.state==='running' && start>=session.latest ? 'running':'unknown',
      symbols:[...new Set(r.symbols.filter(x=>typeof x==='string'))],
      simulated:event.madeUp===true, ...warningEvidence(r,start,complete?end:null)}];
  }) : [];
  const skips = get('session')?.skipped;
  if (session && Array.isArray(skips)) {
    for (const skip of skips) {
      const start=stamp(skip?.due);
      if(Number.isFinite(start)) runs.push({start,state:'skipped',seconds:null});
    }
  }
  runs.sort((a,b)=>b.start-a.start);
  // A newer status or session heartbeat cannot establish ledger freshness.
  const historyHeartbeat=Math.min(...['session','ledger'].map(name=>stamp(rows.find(r=>r?.name===name)?.sent_at)));
  return {session,heartbeat,historyHeartbeat,runs};
}

export function feedData(row,now) {
  if(!row?.run || typeof row.engine_run!=='string' || !row.engine_run.trim() ||
     !(stamp(row.shown_at)<=now+5000) || !Number.isFinite(stamp(row.as_of)) ||
     typeof row.made_up!=='boolean') return null;
  return {id:row.engine_run, posted:stamp(row.shown_at), asOf:stamp(row.as_of),
    simulated:row.made_up,symbols:Array.isArray(row.symbols)?row.symbols.filter(x=>typeof x==='string'):[]};
}

export function health({session:s,heartbeat}, now) {
  if (!Number.isFinite(heartbeat) || heartbeat>now+5000) return ['muted','Report unavailable'];
  if (now-heartbeat>90000) return ['warn','Report delayed'];
  if (!s || !Number.isFinite(s.updated) || s.updated>now+5000) return ['muted','Session unknown'];
  if (s.ending==='shut') return ['muted','Market closed'];
  if (s.ending==='broke' || s.ending==='told') return ['bad','Session stopped'];
  if (s.failed || s.skipped) return ['warn','Check session'];
  if (s.state==='ended') return s.ending==='over' && s.finished===s.due ? ['ok','Session complete']:['warn','Check session'];
  if (s.state==='running' && now-s.updated>Math.max(600,s.every*2)*1000) return ['warn','Run delayed'];
  if (s.state==='waiting' && !Number.isFinite(s.next)) return ['muted','Schedule unknown'];
  if (Number.isFinite(s.next) && now-s.next>60000) return ['warn','Run overdue'];
  return ['ok',s.state==='running'?'Computing':'On schedule'];
}

// The panel's session.shown is a LOCAL output. Publication is established
// separately by the reader's visible provider row, never by a green engine.
export function comparison(run,feed) {
  if (!run || run.state!=='finished' || !feed) return 'Unknown';
  if (run.id && feed.id===run.id) return run.end<=feed.posted+5000 && run.simulated===feed.simulated?'Published':'Unknown';
  if (run.start>feed.posted+(feed.approx?60000:5000)) return 'Private';
  return feed.id && run.id?'Not current':'Unknown';
}

export function summary(values) {
  const list=values.filter(Number.isFinite).sort((a,b)=>a-b);
  const n=list.length;
  return n?{median:(list[Math.floor((n-1)/2)]+list[Math.floor(n/2)])/2,max:list.at(-1)}:{};
}

export function nightData(rows) {
  const get=name=>rows.find(row=>row?.name===name)?.body;
  const status=get('status'),run=status?.run,plan=get('schedule');
  const weeknights=plan?.zone==='America/Chicago' && Array.isArray(plan.runs) &&
    plan.runs.some(r=>r?.at==='17:00' && String(r?.weekdays)==='1,2,3,4,5');
  const night=run && ['running','finished','failed'].includes(run.state) && Number.isFinite(stamp(run.started)) ?
    {id:run.id,state:run.state,start:stamp(run.started),end:stamp(run.finished),asOf:stamp(run.asOf),
      simulated:run.madeUp===true,symbols:status.symbols?.length}:null;
  return {night,weeknights,nightHeartbeat:Math.max(...rows.map(r=>stamp(r?.sent_at)).filter(Number.isFinite))};
}

// Local observations contain timings only. No HTML, executable code or file names
// are used. Whitelist every field before drawing a saved daytime report.
export function localDay(input,now) {
  const s=input?.session,t=input?.checked;
  const time=n=>count(n)&&n>0&&n<8640000000000000;
  const valid=condition=>{if(!condition)throw Error('Invalid daytime report');};
  valid(input?.format==='ss-day-1' && time(t) && t<=now+5000 && time(s?.started) && s.started<=t);
  valid(['waiting','running','ended'].includes(s.state) && count(s.due) && s.due>0 && s.due<=3000);
  valid([s.finished,s.failed,s.skipped].every(count) && s.finished+s.failed+s.skipped<=s.due);
  valid(time(s.updated) && s.updated>=s.started && s.updated<=t+5000 && count(s.every) && s.every>0);
  valid(s.next===null||time(s.next));
  valid(Array.isArray(input.runs)&&input.runs.length<=s.due);
  const session={started:s.started,state:s.state,updated:s.updated,finished:s.finished,failed:s.failed,
    skipped:s.skipped,due:s.due,next:s.state==='ended'?null:s.next,every:s.every,
    ending:['over','broke','shut','told'].includes(s.ending)?s.ending:null};
  let prior=Infinity;
  const runs=input.runs.map(r=>{
    valid(time(r.start)&&r.start<prior&&r.start<=t+5000);
    prior=r.start;
    if(r.state==='skipped')return {start:r.start,state:r.state};
    valid(r.start>=s.started&&['finished','failed'].includes(r.state));
    valid(time(r.due)&&time(r.end)&&r.end<=t+5000&&[r.seconds,r.pull,r.total].every(count));
    valid(r.end-r.start===r.seconds*1000 && r.start-r.due===r.pull*1000 && r.pull+r.seconds===r.total);
    return {start:r.start,state:r.state,end:r.end,due:r.due,pull:r.pull,seconds:r.seconds,total:r.total};
  });
  for(const key of ['failed','finished','skipped'])valid(runs.filter(r=>r.state===key).length===s[key]);
  return {session,runs,local:t,heartbeat:t};
}

// What Live Operations asks the database, all at once: the night machine's rows, the daytime machine's
// rows and the run on show. The wait is the longest of the three, not their sum. `limited` puts the
// page's time limit on each. mac-mini reports night/status; the daytime schedule has a different folder,
// and missing separate rows are expected until an authorized day source exists: []. The night's rows
// failing fails the whole reading. The run failing does not: run is null and `lost` is why.
export function readings(desk,limited=work=>work) {
  const ask=asking=>{try{return limited(asking());}catch(error){return Promise.reject(error);}};
  return Promise.all([
    ask(()=>desk.panelFiles('mac-mini')),
    ask(()=>desk.panelFiles('mac-mini-day')).catch(()=>[]),
    ask(()=>desk.publishedRun('signalshopper')).then(run=>({run,lost:null}),lost=>({run:null,lost})),
  ]).then(([rows,day,shown])=>({rows,day,...shown}));
}
