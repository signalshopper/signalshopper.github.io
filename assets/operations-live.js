import {timings} from './run-timing.mjs';
import {dayResult} from './operator-notice.mjs';
import {account,theDesk} from './site-header.js';
import {engineData,feedData,nightData,localDay,readings} from './operations-data.mjs';
import {dashboard} from './operations.mjs';

const root=document.getElementById('operations');
const board=dashboard(root,()=>update());
let revision=0,busy=false,imported=null,currentReport=null;
// The exchange's hours, the panel's own file. Asked for once, beside everything else: with no
// answer the page has no calendar and says what it said before there was one. A request that
// never answers is given up after 9 seconds, as every other read here is, and for good: it is not asked
// for again until the page is loaded again. Until then the page says what it said with no calendar, the
// evening's notice of a late report among it. That is the slow answer, and not a new fault.
const calendar=Promise.race([
  fetch('/signals/src/panel/market.json').then(answer=>answer.ok?answer.json():null).catch(()=>null),
  new Promise(done=>setTimeout(()=>done(null),9000))]);
const controls=document.createElement('div');
controls.id='imports';
controls.hidden=true;
controls.innerHTML='<label>Load private report<input type="file" accept=".json" aria-label="Load private report"></label><button hidden>Clear</button><span role="status"></span>';
const file=controls.querySelector('input'),clear=controls.querySelector('button'),message=controls.querySelector('span');
function draw() {
  controls.hidden=!!currentReport.session && !imported;
  clear.hidden=!imported;
  message.textContent=imported?'Saved intraday report · Only in this tab':'Choose the saved daytime JSON. Your file stays in this tab.';
  board.show({...currentReport,...imported});
  root.querySelector('.title').after(controls);
}
file.addEventListener('change',async()=>{
  const picked=file.files[0],original=currentReport;
  file.value='';
  if(!picked||!original)return;
  try {
    if(picked.size>512000)throw Error();
    const report=localDay(JSON.parse(await picked.text()),Date.now());
    if(currentReport!==original)return;
    imported=report;
    draw();
  } catch {
    if(currentReport===original)message.textContent='Could not load that report. Choose the daytime JSON from Live Operations.';
  }
});
clear.onclick=()=>{imported=null;draw();};
function notice(message,signIn=false) {
  // Keep the same recovery link focused across identical retry failures.
  const previous=root.querySelector('[data-op-error]');
  if(previous?.textContent===message && previous.dataset.opError===String(signIn))return;
  board.clear();imported=null;currentReport=null;controls.remove();
  const box=document.createElement('section');
  box.className='panel';
  const p=document.createElement('p');
  p.setAttribute('role','status');
  p.dataset.opError=String(signIn);
  p.textContent=message;
  const link=document.createElement('a');
  link.className='text-link';
  link.href=signIn?'/sign-in.html?next='+encodeURIComponent(location.pathname):location.pathname;
  link.textContent=signIn?'Sign in':'Try again';
  box.append(p,link);root.append(box);
}
function limited(work) {
  let timer;
  return Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),9000);})])
    .finally(()=>clearTimeout(timer));
}
// What was being read is given up: an answer that comes later draws nothing.
function stop() {revision++;busy=false;root.removeAttribute('aria-busy');}
function reset() {
  stop();
  board.clear();imported=null;currentReport=null;controls.remove();
}
// The header has not said yet who is signed in, or says that it does not know yet of the person it now shows. The page
// waits for its word, and for ten seconds at most: then it says so, with a way on. One wait at a time, and the header's
// word ends it, so that a wait which is over never cuts the next one short.
// The header has a limit of its own on its question, and says when it has not been answered (`account.unanswered`).
// The page then says the same sentence at once, and waits no longer. A header that says no such thing leaves the ten
// seconds as they were.
const notAnswered=()=>notice('The account service has not answered.');
let unanswered=0;
function awaitWord() {
  if(unanswered)return;
  unanswered=setTimeout(()=>{unanswered=0;if(!account.known)notAnswered();},10000);
}
function cleared() {reset();awaitWord();}
async function update() {
  if(!account.known)return account.unanswered?notAnswered():awaitWord();
  if(busy || document.hidden)return;
  if(!account.email || !account.listed)
    return notice(!account.email?'Sign in to view Live Operations.':'Engine access is required for Live Operations.',!account.email);
  const request=++revision,email=account.email;
  const current=()=>revision===request && account.email===email && account.listed;
  busy=true;
  root.setAttribute('aria-busy','true');
  board.waiting();
  try {
    const desk=await limited(theDesk());
    if(!current()) return;
    // Both machines' rows and the run on show are asked for together: one wait, not one after another.
    const {rows,day,run,lost}=await readings(desk,limited);
    if(!current())return;
    if(!Array.isArray(rows)||!rows.length) return notice('No Engine records are available to this account.');
    const parsed=engineData(Array.isArray(day)?day:[],Date.now());
    Object.assign(parsed,nightData(rows),dayResult(Array.isArray(day)?day:[],parsed.session,Date.now()));
    let feed=null;
    try {if(lost)throw lost;feed=feedData(run,Date.now());}
    catch(error){if(error?.signedOut) throw error;}
    if(!current())return;
    if(!desk.signedIn())return notice('Sign in again to view Live Operations.',true);
    const market=await calendar;
    if(!current())return;
    currentReport={...parsed,feed,market,checked:Date.now(),timing:timings(day,rows,Date.now(),feed)};
    draw();
  } catch(error) {
    if(current())notice(error?.signedOut?'Sign in again to view Live Operations.':'The Engine report is unavailable. Retrying automatically.',Boolean(error?.signedOut));
  } finally {
    if(request===revision){busy=false;root.removeAttribute('aria-busy');}
  }
}
let told=0; // when the site's header last said who is signed in
let named=''; // whom it named then, if that person is on the Engine's list: only their report can stand here
// The header says who is signed in. The same person as before, still on the list: nothing has changed for them, so
// what stands here stays, and is read again in place as at each half minute. Anybody else, or nobody: it goes at once.
function accountChanged() {
  told=performance.now();
  clearTimeout(unanswered);unanswered=0;
  const same=account.listed && account.email===named;
  named=account.listed?account.email:'';
  // The word that the header has not been answered clears nothing by itself: the sentence, where it stands already,
  // stays as it is, and anything else gives way to it.
  if(!account.known)stop();else if(!same)reset();
  update();
}
document.addEventListener('signalshopper:account',accountChanged);
// Whether something saved in another window can change who is signed in here. A setting of another page cannot, and
// neither can the same person's sign-in made new. What cannot be read counts as a change, and so does an event that
// names no key, as when everything kept is taken away. It is the Engine page's own rule (signals/src/panel-live.js).
function changesSignIn({key,oldValue,newValue}) {
  if(key && key!=='signalshopper.desk')return false;
  const person=kept=>JSON.parse(kept).user.id;
  try {const was=person(oldValue);return !was || was!==person(newValue);}
  catch {return true;}
}
// Something was saved in another window that can change who is signed in: a sign-out, perhaps. What stands here goes
// at once. The header hears of it before this page does, and may have said already who is signed in. Then the page has
// cleared itself and drawn anew: cleared once more, it would lose that and stand empty until its next half minute.
// Then the page waits for the header's word about whoever is signed in now, as it does when it is loaded.
window.addEventListener('storage',event=>{if(told<event.timeStamp && changesSignIn(event))cleared();});
window.addEventListener('signalshopper:sign-in',cleared);
window.addEventListener('pagehide',reset);
window.addEventListener('pageshow',e=>{if(e.persisted)update();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){board.tick();update();}});
setInterval(()=>{if(!document.hidden)board.tick();},1000);
setInterval(()=>update(),30000);
update();
