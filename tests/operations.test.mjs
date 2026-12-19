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
// That the page asks for the calendar, hands it to its report and draws the notice, the badge and the line over
// Run history by it is held in tests/operations-page.test.mjs, which runs the page. The Engine page's cards
// are held to the same calendar in tests/processes.test.mjs.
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
  // That the page calls this when a reading begins, and that a report on show is left alone, is held where the
  // page is run: tests/operations-page.test.mjs.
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
test('Live Operations: a stopped session is never greyed, and the close has five minutes',()=>{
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
  // That the page draws this badge and this line over Run history, and does not wait for the calendar without
  // end, is held where the page is run: tests/operations-page.test.mjs.
});

// The owner's answer of 19 December 2026: in market hours, on a trading day by the calendar the page holds, the
// notice stays amber when no daytime session began that day. One state said nothing of it: an earlier day's
// session that ended, with its machine still heard from. It now says what the page says of an earlier day's
// session that still waits: "Run overdue", and an amber badge.
// A daytime session that began at `began`, ended at `ended` in the way `ending` names, and whose machine was last heard from at `heard`.
const endedRows=(began,ended,heard,more={})=>[sentAt('session',{state:'ended',ending:'over',started:iso(began),updated:iso(ended),ended:iso(ended),
  every:300,next:null,runs:{finished:79,due:79,failed:0,skipped:0},...more},heard),
  sentAt('ledger',{lines:[{kind:'run-started',run:'day-1',at:iso(began+60000)},{kind:'run-finished',run:'day-1',at:iso(began+90000)}]},heard)];
const fridayBegan=CT('2026-12-18T08:35:00'),fridayEnded=CT('2026-12-18T15:05:00');
const OVERDUE='Run overdue · Check the intraday session before relying on this report.';
test('Live Operations: in market hours an earlier day\'s session that ended, its machine heard from, is amber, "Run overdue"',()=>{
  const monday=CT('2026-12-21T11:00:00');
  const whole=reportAt(endedRows(fridayBegan,fridayEnded,monday-1000),monday);
  assert.equal(health(whole,monday)[1],'Session complete','of itself the session is whole, and green');
  assert.deepEqual(sessionBadge(whole,monday),['warn','Run overdue']);
  assert.match(noticeOf(whole,monday),/<strong>Reader feed over 10 min behind · Run overdue<\/strong>/);
  assert.match(noticeOf(whole,monday),/Check the daytime schedule and latest start\./);
  assert.doesNotMatch(noticeOf(whole,monday),/op-stop/,'amber, and not a stop');
  assert.deepEqual(historyContext(whole,monday),{mark:true,words:OVERDUE});
  // From the open, before the reader feed is called behind: the one line there is.
  const open=CT('2026-12-21T08:31:00');
  const early=reportAt(endedRows(fridayBegan,fridayEnded,open-1000),open);
  assert.match(noticeOf(early,open),/<strong>Run overdue<\/strong>/);
  assert.deepEqual(sessionBadge(early,open),['warn','Run overdue']);
  // And through the five minutes after the close, as the market's hours are counted here.
  const closing=CT('2026-12-21T15:04:00');
  assert.match(noticeOf(reportAt(endedRows(fridayBegan,fridayEnded,closing-1000),closing),closing),/Run overdue/);
  // The session before it ended on a day the exchange was shut, and said so. That was of its own day.
  const afterChristmas=CT('2026-12-28T11:00:00');
  const shut=reportAt(endedRows(CT('2026-12-25T08:35:00'),CT('2026-12-25T08:35:05'),afterChristmas-1000,
    {ending:'shut',runs:{finished:0,due:79,failed:0,skipped:0}}),afterChristmas);
  assert.equal(health(shut,afterChristmas)[1],'Market closed');
  assert.deepEqual(sessionBadge(shut,afterChristmas),['warn','Run overdue']);
  assert.match(noticeOf(shut,afterChristmas),/Run overdue/);
  // One that ended with a run failed keeps its own amber badge, and the notice has the line.
  const gaps=reportAt(endedRows(fridayBegan,fridayEnded,monday-1000,{runs:{finished:78,due:79,failed:1,skipped:0}}),monday);
  assert.deepEqual(sessionBadge(gaps,monday),['warn','Check session']);
  assert.match(noticeOf(gaps,monday),/Run overdue/);
  assert.deepEqual(historyContext(gaps,monday),{mark:true,words:OVERDUE});
});
test('Live Operations: that line is said only in market hours by the calendar, of an earlier day, with the machine heard from',()=>{
  const said=(rows,at,market=calendar)=>[sessionBadge(reportAt(rows,at,market),at).join(' '),/Run overdue/.test(noticeOf(reportAt(rows,at,market),at))];
  // With the market shut: before the open, after the close, a Saturday, a day the exchange is shut.
  for(const at of ['2026-12-21T08:29:00','2026-12-21T15:06:00','2026-12-21T19:00:00']) {
    assert.deepEqual(said(endedRows(fridayBegan,fridayEnded,CT(at)-1000),CT(at)),['muted Previous session',false],at);
  }
  for(const at of ['2026-12-19T11:00:00','2026-12-25T11:00:00']) {
    assert.deepEqual(said(endedRows(fridayBegan,fridayEnded,CT(at)-1000),CT(at)),['muted Market closed',false],at);
  }
  const monday=CT('2026-12-21T11:00:00');
  // With no calendar the page cannot say the market is open, and says what it said.
  assert.deepEqual(said(endedRows(fridayBegan,fridayEnded,monday-1000),monday,null),['ok Session complete',false]);
  // A calendar that does not reach today is none.
  assert.deepEqual(said(endedRows(fridayBegan,fridayEnded,monday-1000),monday,{...calendar,through:'2026-12-20'}),['ok Session complete',false]);
  // Today's own session, ended whole before the close: nothing of today is missing.
  assert.deepEqual(said(endedRows(CT('2026-12-21T08:35:00'),CT('2026-12-21T10:30:00'),monday-1000),monday),['ok Session complete',false]);
  // The machine not heard from: the report is what is missing, and that is the line, as it was.
  const silent=reportAt(endedRows(fridayBegan,fridayEnded,fridayEnded),monday);
  assert.deepEqual(sessionBadge(silent,monday),['warn','Report delayed']);
  assert.match(noticeOf(silent,monday),/Intraday · Report delayed/);
  assert.doesNotMatch(noticeOf(silent,monday),/Run overdue/);
  // A session that stopped says so, and nothing is added to it.
  const broke=reportAt(endedRows(fridayBegan,fridayEnded,monday-1000,{ending:'broke'}),monday);
  assert.deepEqual(sessionBadge(broke,monday),['bad','Session stopped']);
  assert.match(noticeOf(broke,monday),/Session stopped/);
  assert.doesNotMatch(noticeOf(broke,monday),/Run overdue/);
  // No daytime rows at all: the report is unavailable, as it was.
  assert.deepEqual(said([],monday),['muted Report unavailable',false]);
  // What the calendar says of the hour, for both pages.
  assert.equal(hours(calendar,reportAt(endedRows(fridayBegan,fridayEnded,monday-1000),monday).session,monday).unbegun,true);
  assert.equal(hours(null,reportAt(endedRows(fridayBegan,fridayEnded,monday-1000),monday).session,monday).unbegun,false);
  assert.equal(hours(calendar,null,monday).unbegun,false);
  assert.equal(hours(calendar,reportAt(oldRows,monday).session,monday).unbegun,false,'a session still waiting has its own clock');
});
