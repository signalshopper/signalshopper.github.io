// Live Operations asks for the run on show together with the machines' rows (assets/operations-data.mjs,
// assets/operations-live.js), so a load waits for the slowest answer and not for one after another.
// The desk here is made up: each question is answered when the test says, and every row is invented.
// This file holds the one function that asks. What the page does with each answer is held where the page is
// run, tests/operations-page.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import {readings} from '../assets/operations-data.mjs';

// A made-up desk. `asked` is what it has been asked so far; answer(name, value) and refuse(name, error) end a question.
function madeUpDesk() {
  const asked=[],open={};
  const question=name=>{asked.push(name);return new Promise((done,fail)=>{open[name]={done,fail};});};
  return {asked,
    answer:(name,value)=>open[name].done(value),
    refuse:(name,error)=>open[name].fail(error),
    desk:{panelFiles:machine=>question(machine),publishedRun:provider=>question('run of '+provider)}};
}
const nightRows=[{name:'status',body:{invented:true},sent_at:'2026-12-18T12:00:00Z'}];
const dayRows=[{name:'session',body:{invented:true},sent_at:'2026-12-18T15:00:00Z'}];
const runOnShow={run:'invented-run',engine_run:'invented',shown_at:'2026-12-18T12:05:00Z',as_of:'2026-12-18T12:00:00Z',made_up:true,symbols:['TEST']};

test('the run on show is asked for with the rows, before any of them has answered',async()=>{
  const {desk,asked,answer}=madeUpDesk();
  const reading=readings(desk);
  assert.deepEqual(asked,['mac-mini','mac-mini-day','run of signalshopper']);
  // Answered in the other order, the slowest last: the reading is whole only then.
  let whole=false;
  reading.then(()=>{whole=true;});
  answer('run of signalshopper',runOnShow);answer('mac-mini-day',dayRows);
  await new Promise(done=>setImmediate(done));
  assert.equal(whole,false);
  answer('mac-mini',nightRows);
  assert.deepEqual(await reading,{rows:nightRows,day:dayRows,run:runOnShow,lost:null});
  assert.equal(asked.length,3,'each is asked once');
});

test('each question carries the page\'s time limit',async()=>{
  const {desk,answer}=madeUpDesk();
  let limits=0;
  const reading=readings(desk,work=>{limits+=1;return work;});
  assert.equal(limits,3);
  answer('mac-mini',nightRows);answer('mac-mini-day',[]);answer('run of signalshopper',null);
  assert.deepEqual(await reading,{rows:nightRows,day:[],run:null,lost:null});
});

test('the daytime rows may be missing, and the run may fail: the night\'s rows still come',async()=>{
  const {desk,answer,refuse}=madeUpDesk();
  const reading=readings(desk);
  const why=new Error('timeout');
  refuse('mac-mini-day',new Error('none'));refuse('run of signalshopper',why);answer('mac-mini',nightRows);
  assert.deepEqual(await reading,{rows:nightRows,day:[],run:null,lost:why});
});

test('a sign-in that ended while the run was asked for is handed on, for the page to say',async()=>{
  const {desk,answer,refuse}=madeUpDesk();
  const reading=readings(desk);
  const ended=Object.assign(new Error('signed out'),{signedOut:true});
  answer('mac-mini',nightRows);answer('mac-mini-day',dayRows);refuse('run of signalshopper',ended);
  assert.equal((await reading).lost,ended);
});

test('the night\'s rows failing fails the reading, as before',async()=>{
  const {desk,answer,refuse}=madeUpDesk();
  const reading=readings(desk);
  const ended=Object.assign(new Error('signed out'),{signedOut:true});
  refuse('mac-mini',ended);answer('mac-mini-day',dayRows);answer('run of signalshopper',runOnShow);
  await assert.rejects(reading,error=>error===ended);
});

test('a desk that cannot ask at all fails the reading and throws nothing past it',async()=>{
  await assert.rejects(readings({panelFiles(){throw new Error('no client');},publishedRun:async()=>null}),/no client/);
});
