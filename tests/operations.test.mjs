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
