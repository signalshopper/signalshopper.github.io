import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cards,processes,match} from '../assets/processes.mjs';
const cal=JSON.parse(readFileSync(new URL('../signals/src/panel/market.json',import.meta.url)));
const t=Date.parse('2026-12-14T17:36:00Z');
const at=s=>new Date(t+s*1000).toISOString();
const row=(name,body)=>({name,body,sent_at:at(-1)});
const run={id:'day',started:at(-40),finished:at(-25),asOf:at(-46),state:'finished',madeUp:false};
const day=[row('session',{state:'waiting',updated:at(-25),started:at(-3000),every:300,next:at(240),
  runs:{finished:37,due:79,failed:0,skipped:0},shown:{run:'day',finished:run.finished,asOf:run.asOf}}),row('status',{run})];
const night=[row('status',{run:{...run,id:'night',asOf:at(-180000),started:at(-120000),finished:at(-119900)}}),
  row('schedule',{zone:'America/Chicago',runs:[{at:'17:00',weekdays:[1,2,3,4,5]}]})];
const shown={run:'record',engine_run:'day',as_of:at(-46),shown_at:at(-10),made_up:false};
const r=processes(day,night,shown,t);
test('separate deadlines and exact publication identity',()=>{
 const text=cards(r,t,cal);
 for(const token of ['11:40 AM','5:00 PM','37 of 79','On feed','Different run'])assert.ok(text.includes(token),token);
 assert.equal(match(r.day,{...r.feed,asOf:0}),'Unconfirmed');
 assert.equal(match(r.day,{...r.feed,simulated:true}),'Unconfirmed');
 assert.equal(match(r.day,{...r.feed,posted:t-100000}),'Unconfirmed');
});
test('missing day, no relays or no provider cannot claim a current run',()=>{
 const text=cards(processes([],night,null,t),t,cal);
 assert.match(text,/Awaiting relay/);assert.match(text,/5:00 PM/);assert.doesNotMatch(text,/On feed/);
 assert.match(cards({},t,cal),/Report delayed/);
});
test('stale relay, stale market time and market closure are distinct',()=>{
 assert.match(cards(r,t+120000,cal),/Report delayed/);
 assert.match(cards(r,t+850000,cal),/Over 10 min behind/);
 assert.match(cards(r,Date.parse('2026-12-25T17:30Z'),cal),/Market closed/);
});
test('a changed status never inherits a previous publication',()=>{
 const newer=processes([day[0],row('status',{run:{...run,id:'after'}})],night,shown,t);
 assert.equal(newer.day,null);
 assert.equal(processes(day,night,{...shown,as_of:at(800)},t).feed,null);
 assert.match(cards(r,t,cal,true),/17:40|5:40 PM/);
});

// Item engine-page-three-amber-lines. Every time, count and run name below is invented.
// On the evening of Friday 18 December 2026 the notice said "Intraday · Report delayed · Run
// overdue" of a session three days old, beside a card that said "Previous session" and showed
// no next run. The market was shut and the night's run was on the feed.
const CT=s=>Date.parse(s+'-06:00');
const iso=ms=>new Date(ms).toISOString();
const sent=(name,body,ms)=>({name,body,sent_at:iso(ms)});
// A daytime session that began at `began`, made one run, was last heard from at `heard`, and waits for a run due at `next`.
const session=(began,heard,next,more={})=>[sent('session',{state:'waiting',started:iso(began),updated:iso(heard),every:300,next:iso(next),
  runs:{finished:1,due:79,failed:0,skipped:0},...more},heard),
  sent('ledger',{lines:[{kind:'run-started',run:'day-1',at:iso(began+60000)},{kind:'run-finished',run:'day-1',at:iso(began+90000)}]},heard)];
// The night's run of 18 December, finished at 5:02 PM Central, heard from a second before `now`, and on the feed.
const nightOf=now=>[sent('status',{run:{id:'night-18',state:'finished',madeUp:false,asOf:iso(CT('2026-12-18T15:00:00')),
  started:iso(CT('2026-12-18T17:00:00')),finished:iso(CT('2026-12-18T17:02:00'))}},now-1000),
  sent('schedule',{zone:'America/Chicago',runs:[{at:'17:00',weekdays:[1,2,3,4,5]}]},now-1000)];
const onFeed={run:'record',engine_run:'night-18',as_of:iso(CT('2026-12-18T15:00:00')),shown_at:iso(CT('2026-12-18T17:02:05')),made_up:false};
const old=session(CT('2026-12-15T08:35:00'),CT('2026-12-15T14:55:00'),CT('2026-12-15T15:00:00'));
const notice=html=>(html.match(/<details class="op-note[\s\S]*?<\/details>/)||[''])[0];
const drawn=(dayRows,now,calendar=cal)=>cards(processes(dayRows,nightOf(now),onFeed,now),now,calendar);

test('outside market hours nothing intraday is called late',()=>{
 const evening=CT('2026-12-18T19:01:00');
 const text=drawn(old,evening);
 assert.equal(notice(text),'','a previous session after the close: no notice at all');
 assert.match(text,/Previous session/);assert.match(text,/On feed/);
 assert.equal(notice(drawn(old,CT('2026-12-19T11:00:00'))),'','a Saturday');
 assert.equal(notice(drawn(old,CT('2026-12-25T11:00:00'))),'','a day the exchange is shut');
 assert.equal(notice(drawn([],evening)),'','no daytime report at all, after the close');
});
test('in market hours a previous session not heard from is said once, as a report delayed',()=>{
 const monday=CT('2026-12-21T11:00:00');
 const text=notice(drawn(old,monday));
 assert.match(text,/Intraday · Report delayed/);
 assert.doesNotMatch(text,/Run overdue|Run delayed|Schedule unknown|Check the daytime schedule/);
});
// The quality role's must-fix on site 102 (comment 7859153148). The machine is up, the market is
// open, and the only session on hand is an earlier day's: today's never began. Its old clock is
// then the one line there is, and it is said as it was before this item.
test('in market hours a previous session whose machine is heard from still raises what its clock says',()=>{
 const monday=CT('2026-12-21T11:00:00'),friday=CT('2026-12-18T08:35:00');
 const waiting=session(friday,monday-1000,CT('2026-12-18T15:00:00'));
 assert.match(notice(drawn(waiting,monday)),/<strong>[^<]*Run overdue<\/strong>/);
 assert.match(notice(drawn(waiting,monday)),/Check the daytime schedule and latest start\./);
 assert.doesNotMatch(notice(drawn(waiting,monday)),/Intraday · Report/);
 // Still "running" since Friday, and one with no next run.
 const running=session(friday,monday-1000,CT('2026-12-18T15:00:00'),{state:'running',updated:iso(CT('2026-12-18T15:00:00'))});
 assert.match(notice(drawn(running,monday)),/Run delayed/);
 const noNext=session(friday,monday-1000,CT('2026-12-18T15:00:00'),{next:null});
 assert.match(notice(drawn(noNext,monday)),/Schedule unknown/);
 // With no calendar at all it is the same.
 assert.match(notice(drawn(waiting,monday,null)),/Run overdue/);
 // And with the market shut the same session raises nothing: the evening's mend stands.
 const evening=CT('2026-12-21T19:01:00');
 assert.doesNotMatch(notice(drawn(session(friday,evening-1000,CT('2026-12-18T15:00:00')),evening)),/Run overdue|Intraday · /);
});
test('what is real is still said: today\'s own session, a stopped session, an unknown calendar',()=>{
 // Today's session waits for its last run, due after the close, and that run did not start.
 const after=CT('2026-12-18T16:30:00');
 const today=session(CT('2026-12-18T08:35:00'),after-1000,CT('2026-12-18T16:20:00'));
 assert.match(notice(drawn(today,after)),/Run overdue/);
 assert.doesNotMatch(notice(drawn(today,after)),/Intraday · Report delayed/);
 // The same session not heard from since the close.
 const silent=session(CT('2026-12-18T08:35:00'),CT('2026-12-18T15:01:00'),CT('2026-12-18T16:20:00'));
 assert.match(notice(drawn(silent,after)),/Intraday · Report delayed · Run overdue/);
 // In market hours today's session is judged as it always was.
 const noon=CT('2026-12-18T12:00:00');
 const late=session(CT('2026-12-18T08:35:00'),noon-400000,noon-300000);
 assert.match(notice(cards(processes(late,nightOf(noon),null,noon),noon,cal)),/Intraday · Report delayed · Run overdue/);
 // A session that stopped is said whatever the hour.
 const broke=session(CT('2026-12-15T08:35:00'),CT('2026-12-15T14:55:00'),CT('2026-12-15T15:00:00'),{state:'ended',ending:'broke',ended:iso(CT('2026-12-15T14:55:00'))});
 assert.match(notice(drawn(broke,CT('2026-12-18T19:01:00'))),/Session stopped/);
 // With no calendar the page cannot say the market is shut, and silences nothing.
 assert.match(notice(drawn(old,CT('2026-12-18T19:01:00'),null)),/Intraday · Report delayed/);
});

// The owner's answer of 19 December 2026: in market hours, on a trading day by the calendar, the notice stays
// amber when no daytime session began that day. An earlier day's session that ended, with its machine still
// heard from, raised no line of its own. It now raises the one a session still waiting raises.
const over=(began,ended,heard,more={})=>[sent('session',{state:'ended',ending:'over',started:iso(began),updated:iso(ended),ended:iso(ended),
  every:300,next:null,runs:{finished:79,due:79,failed:0,skipped:0},...more},heard),
  sent('ledger',{lines:[{kind:'run-started',run:'day-1',at:iso(began+60000)},{kind:'run-finished',run:'day-1',at:iso(began+90000)}]},heard)];
test('in market hours an earlier day\'s session that ended, its machine heard from, raises "Run overdue"',()=>{
 const monday=CT('2026-12-21T11:00:00'),began=CT('2026-12-18T08:35:00'),ended=CT('2026-12-18T15:05:00');
 const text=drawn(over(began,ended,monday-1000),monday);
 assert.match(notice(text),/<strong>Reader feed over 10 min behind · Run overdue<\/strong>/);
 assert.match(notice(text),/Check the daytime schedule and latest start\./);
 assert.doesNotMatch(notice(text),/op-stop/,'amber, and not a stop');
 // The card is as it was: grey, an earlier day's session, with no next run.
 assert.match(text,/<span class="process-tag none">Previous session<\/span>/);
 // From the open it is the one line.
 const open=CT('2026-12-21T08:31:00');
 assert.match(notice(drawn(over(began,ended,open-1000),open)),/<strong>Run overdue<\/strong>/);
 // One that ended on a day the exchange was shut.
 const after=CT('2026-12-28T11:00:00');
 assert.match(notice(drawn(over(CT('2026-12-25T08:35:00'),CT('2026-12-25T08:35:05'),after-1000,{ending:'shut',runs:{finished:0,due:79,failed:0,skipped:0}}),after)),/Run overdue/);
 // Not with the market shut, not with no calendar, not of today's own session, not of a silent machine, not of a stop.
 for(const at of ['2026-12-21T08:29:00','2026-12-21T19:01:00','2026-12-19T11:00:00','2026-12-25T11:00:00']) {
  assert.equal(notice(drawn(over(began,ended,CT(at)-1000),CT(at))),'',at);
 }
 assert.doesNotMatch(notice(drawn(over(began,ended,monday-1000),monday,null)),/Run overdue/);
 assert.doesNotMatch(notice(drawn(over(CT('2026-12-21T08:35:00'),CT('2026-12-21T10:30:00'),monday-1000),monday)),/Run overdue/);
 assert.match(notice(drawn(over(began,ended,ended),monday)),/Intraday · Report delayed/);
 assert.doesNotMatch(notice(drawn(over(began,ended,ended),monday)),/Run overdue/);
 assert.match(notice(drawn(over(began,ended,monday-1000,{ending:'broke'}),monday)),/Session stopped/);
 assert.doesNotMatch(notice(drawn(over(began,ended,monday-1000,{ending:'broke'}),monday)),/Run overdue/);
});
