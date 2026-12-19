import test from 'node:test';
import assert from 'node:assert/strict';
import {engineData,nightData,feedData,comparison,health,localDay,summary} from '../assets/operations-data.mjs';

const now=Date.UTC(2026,11,14,17),time=n=>new Date(now+n*1000).toISOString();
const row=(name,body)=>({name,body,sent_at:time(-2)});
const s={started:time(-100),updated:time(-5),next:time(200),every:300,state:'waiting',
  runs:{finished:1,failed:0,skipped:0,due:79}};
const ledger=[{kind:'run-started',run:'day',at:time(-12)},{kind:'run-finished',run:'day',at:time(-5)}];
const data=(input=s,lines=ledger)=>engineData([row('session',input),row('ledger',{lines})],now);
const visible={run:'db-id',engine_run:'day',shown_at:time(-1),as_of:time(-16),made_up:false,symbols:['TEST']};
const feed=feedData(visible,now),day=data().runs[0];

test('heartbeat and schedule are independent',()=>{
  assert.equal(health(data(),now)[0],'ok');
  assert.equal(health(data(),now+90001)[0],'warn');
  assert.equal(health(data({...s,next:time(-65)}),now)[1],'Run overdue');
  assert.equal(health(data({...s,updated:time(20)}),now)[0],'muted');
  assert.equal(health(data({...s,next:null}),now)[0],'muted');
});
test('a nightly report cannot establish a daytime session',()=>{
  const night=[row('status',{run:{id:'n',started:time(-60),finished:time(-51),state:'finished'}})];
  assert.equal(health(engineData(night,now),now)[1],'Session unknown');
  assert.equal(nightData(night).night.id,'n');
});
test('rejected or inconsistent reports cannot read as healthy',()=>{
  for(const runs of [{...s.runs,due:0},{...s.runs,skipped:-1},{...s.runs,failed:'0'}])assert.equal(data({...s,runs}).session,null);
  for(const field of ['failed','skipped'])assert.equal(health(data({...s,runs:{...s.runs,[field]:1}}),now)[0],'warn');
  assert.equal(health(data({...s,state:'ended',ending:'broke'}),now)[0],'bad');
  assert.equal(health(data({...s,state:'ended',ending:'over'}),now)[0],'warn');
});
test('the last active run can have no next slot',()=>{
  assert.equal(health(data({...s,state:'running',next:null}),now)[1],'Computing');
});
test('exclude prior-night, incomplete and later runs from performance',()=>{
  const lines=[{run:'old',kind:'run-started',at:time(-500)},...ledger,{run:'orphan',kind:'run-finished',at:time(-1)},
    {run:'night',kind:'run-started',at:time(-1)}];
  const result=data({...s,state:'ended',ended:time(-3)},lines);
  assert.deepEqual(result.runs.map(r=>r.id),['day']);
  assert.equal(result.runs[0].seconds,7);
  assert.deepEqual(summary([11,10,9,20,null,NaN]),{median:10.5,max:20});
});
test('provider UUID alone never matches an engine ID',()=>{
  assert.equal(comparison(day,feed),'Published');
  assert.equal(comparison(day,feedData({...visible,engine_run:'other',run:'day'},now)),'Not current');
  assert.equal(comparison(day,{...feed,simulated:true}),'Unknown');
  assert.equal(comparison(day,{...feed,posted:now-100000}),'Unknown');
});
test('an inaccessible publication or unverified report is unknown',()=>{
  for (const value of [null,{...visible,shown_at:'invalid'},{...visible,shown_at:time(90)},{...visible,engine_run:''}]) {
    assert.equal(comparison(day,feedData(value,now)),'Unknown');
  }
  assert.equal(comparison({...day,state:'failed'},feed),'Unknown');
  assert.equal(comparison(day,{posted:now-300000,approx:true}),'Private');
  assert.equal(comparison(day,{posted:now-20000,approx:true}),'Unknown');
});
test('local reports validate totals and times and omit arbitrary fields',()=>{
  const session={...s.runs,state:'waiting',updated:now-5000,started:now-100000,next:now+200000,every:300};
  const input={format:'ss-day-1',session,checked:now,runs:[{...day,total:9,pull:2,due:day.start-2000,extra:'omit'}]};
  const cleaned=localDay(input,now);
  assert.equal(cleaned.runs[0].extra,undefined);
  assert.equal(cleaned.runs[0].id,undefined);
  assert.throws(()=>localDay({...input,checked:now+10000},now));
  assert.throws(()=>localDay({...input,runs:[]},now));
  assert.throws(()=>localDay({...input,runs:[{...input.runs[0],seconds:2}]},now));
});

// Item engine-page-three-amber-lines. Every time, count and run name below is invented.
// On the evening of Friday 18 December 2026 Live Operations said "Reader feed over 10 min behind ·
// Intraday · Report delayed · Run overdue" of a daytime session three days old, with the market
// shut and the night's run on the feed. The page had no calendar at all.
import {readFileSync} from 'node:fs';
const {noticeOf,sessionBadge,historyContext,dashboard,WAITING}=await import('../assets/operations.mjs');
const {dayResult,hours,intradayState}=await import('../assets/operator-notice.mjs');
const calendar=JSON.parse(readFileSync(new URL('../signals/src/panel/market.json',import.meta.url)));
const CT=text=>Date.parse(text+'-06:00'),iso=ms=>new Date(ms).toISOString();
const sentAt=(name,body,ms)=>({name,body,sent_at:iso(ms)});
// A daytime session that began at `began`, made one run, was last heard from at `heard`, and waits for a run due at `next`.
const dayRows=(began,heard,next,more={})=>[sentAt('session',{state:'waiting',started:iso(began),updated:iso(heard),every:300,next:iso(next),
  runs:{finished:1,due:79,failed:0,skipped:0},...more},heard),
  sentAt('ledger',{lines:[{kind:'run-started',run:'day-1',at:iso(began+60000)},{kind:'run-finished',run:'day-1',at:iso(began+90000)}]},heard)];
// The page's report as assets/operations-live.js builds it, with the night of 18 December on the feed.
function reportAt(rows,at,market=calendar){
  const nightRows=[sentAt('status',{run:{id:'night-18',state:'finished',madeUp:false,asOf:iso(CT('2026-12-18T15:00:00')),
    started:iso(CT('2026-12-18T17:00:00')),finished:iso(CT('2026-12-18T17:02:00'))},symbols:[]},at-1000)];
  const parsed=engineData(rows,at);
  Object.assign(parsed,nightData(nightRows),dayResult(rows,parsed.session,at));
  const shown={run:'record',engine_run:'night-18',as_of:iso(CT('2026-12-18T15:00:00')),shown_at:iso(CT('2026-12-18T17:02:05')),made_up:false};
  return {...parsed,feed:feedData(shown,at),market,checked:at};
}
const oldRows=dayRows(CT('2026-12-15T08:35:00'),CT('2026-12-15T14:55:00'),CT('2026-12-15T15:00:00'));

test('Live Operations: with the market shut and the night on the feed, a previous session raises no notice',()=>{
  const evening=CT('2026-12-18T19:34:00');
  assert.equal(noticeOf(reportAt(oldRows,evening),evening),'');
  assert.deepEqual(sessionBadge(reportAt(oldRows,evening),evening),['muted','Previous session']);
  const saturday=CT('2026-12-19T11:00:00');
  assert.equal(noticeOf(reportAt(oldRows,saturday),saturday),'');
  assert.deepEqual(sessionBadge(reportAt(oldRows,saturday),saturday),['muted','Market closed']);
});
test('Live Operations: what is real is still said, and with no calendar the page says what it said',()=>{
  // Today's own session, not heard from since before the close, with its last run overdue.
  const after=CT('2026-12-18T16:30:00');
  const today=dayRows(CT('2026-12-18T08:35:00'),CT('2026-12-18T15:01:00'),CT('2026-12-18T16:20:00'));
  assert.match(noticeOf(reportAt(today,after),after),/Intraday · Report delayed · Run overdue/);
  assert.deepEqual(sessionBadge(reportAt(today,after),after),['warn','Report delayed']);
  // In market hours a previous session's report is still said to be missing, and no run of it is overdue.
  const monday=CT('2026-12-21T11:00:00');
  assert.match(noticeOf(reportAt(oldRows,monday),monday),/Intraday · Report delayed/);
  assert.doesNotMatch(noticeOf(reportAt(oldRows,monday),monday),/Run overdue/);
  // No calendar: the feed is called behind off the old session, and the report delayed, as before.
  const evening=CT('2026-12-18T19:34:00');
  assert.match(noticeOf(reportAt(oldRows,evening,null),evening),/Reader feed over 10 min behind · Intraday · Report delayed/);
  assert.equal(hours(null,null,evening).during,undefined);
});
test('Live Operations: both pages take the calendar from one rule, and the page hands its report the calendar',()=>{
  const read=name=>readFileSync(new URL('../assets/'+name,import.meta.url),'utf8');
  assert.match(read('processes.mjs'),/=hours\(calendar,s,now\)/);
  assert.match(read('operations.mjs'),/noteHtml=noticeOf\(data,now\)/);
  assert.doesNotMatch(read('operations.mjs'),/operatorNotice\(data,now\)/);
  assert.match(read('operations-live.js'),/currentReport=\{\.\.\.parsed,feed,market,/);
});
test('Live Operations: while the first report is read the page says so, in the words it opens with',()=>{
  assert.ok(readFileSync(new URL('../quantitative-signals/operations.html',import.meta.url),'utf8').includes(WAITING));
  const had=globalThis.document;
  globalThis.document={createElement:()=>({setAttribute(){},className:'',textContent:''})};
  try {
    const root={innerHTML:'',firstElementChild:null,before(){},addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],
      replaceChildren(){this.innerHTML='';this.firstElementChild=null;}};
    const board=dashboard(root,()=>{});
    board.clear();                       // as the page does when the account is known
    assert.equal(root.innerHTML,'');     // and this is what stayed on screen while the report was read
    board.waiting();
    assert.equal(root.innerHTML,WAITING);
    // A message already on the page is left alone.
    root.innerHTML='<section class="panel">a made-up message</section>';root.firstElementChild={};
    board.waiting();
    assert.match(root.innerHTML,/a made-up message/);
  } finally {globalThis.document=had;}
  assert.match(readFileSync(new URL('../assets/operations-live.js',import.meta.url),'utf8'),/root\.setAttribute\('aria-busy','true'\);\n  board\.waiting\(\);/);
});

// The quality role's must-fix on site 102 (comment 7859153148): in market hours the badge is not
// grey for an earlier day's session whose machine is heard from, and the notice still has a line.
test('Live Operations: in market hours a previous session whose machine is heard from is amber, "Run overdue"',()=>{
  const monday=CT('2026-12-21T11:00:00');
  const heard=dayRows(CT('2026-12-18T08:35:00'),monday-1000,CT('2026-12-18T15:00:00'));
  assert.deepEqual(sessionBadge(reportAt(heard,monday),monday),['warn','Run overdue']);
  assert.match(noticeOf(reportAt(heard,monday),monday),/Run overdue/);
  assert.deepEqual(sessionBadge(reportAt(heard,monday,null),monday),['warn','Run overdue'],'and with no calendar');
  // Not heard from, in market hours: amber too, as the notice's own line is.
  assert.deepEqual(sessionBadge(reportAt(oldRows,monday),monday),['warn','Report delayed']);
  // With the market shut the same heard session is grey, and nothing over Run history calls it overdue.
  const evening=CT('2026-12-21T19:01:00');
  const late=reportAt(dayRows(CT('2026-12-18T08:35:00'),evening-1000,CT('2026-12-18T15:00:00')),evening);
  assert.deepEqual(sessionBadge(late,evening),['muted','Previous session']);
  assert.equal(noticeOf(late,evening).includes('Run overdue'),false);
  assert.deepEqual(historyContext(late,evening),{mark:false,words:''});
  assert.equal(historyContext(reportAt(heard,monday),monday).words,'Run overdue · Check the intraday session before relying on this report.');
  assert.match(historyContext(reportAt(oldRows,evening),evening).words,/^Daytime report delayed or unavailable\./);
});
test('Live Operations: a stopped session is never greyed, the close has five minutes, and the page draws this badge',()=>{
  const saturday=CT('2026-12-19T11:00:00');
  assert.deepEqual(intradayState(['bad','Session stopped'],hours(calendar,null,saturday)),['bad','Session stopped']);
  const broke=dayRows(CT('2026-12-15T08:35:00'),CT('2026-12-15T14:55:00'),CT('2026-12-15T15:00:00'),{state:'ended',ending:'broke',ended:iso(CT('2026-12-15T14:55:00'))});
  // Not heard from, so the state is the report's. Heard from, it is the stop, and the stop is said on a shut day.
  const heardBroke=dayRows(CT('2026-12-15T08:35:00'),saturday-1000,CT('2026-12-15T15:00:00'),{state:'ended',ending:'broke',ended:iso(CT('2026-12-15T14:55:00'))});
  assert.deepEqual(sessionBadge(reportAt(heardBroke,saturday),saturday),['bad','Session stopped']);
  assert.match(noticeOf(reportAt(broke,saturday),saturday),/Session stopped/);
  // The close on Friday 18 December is 3:00 PM Central.
  assert.equal(hours(calendar,null,CT('2026-12-18T15:04:00')).shut,false);
  assert.equal(hours(calendar,null,CT('2026-12-18T15:06:00')).shut,true);
  assert.equal(hours(calendar,null,CT('2026-12-18T08:29:00')).shut,true);
  const page=readFileSync(new URL('../assets/operations.mjs',import.meta.url),'utf8');
  assert.match(page,/const state=data\.local\|\|snapshot\?health\(data,now\):sessionBadge\(data,now\);/);
  assert.match(page,/=historyContext\(data,now\);/);
  // The calendar is not waited for without end.
  assert.match(readFileSync(new URL('../assets/operations-live.js',import.meta.url),'utf8'),/const calendar=Promise\.race\(\[/);
});
