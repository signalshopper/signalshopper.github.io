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
