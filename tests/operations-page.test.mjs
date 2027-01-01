// Live Operations, run as a page: what it asks for, and what it draws.
//
// The page's own script, assets/operations-live.js, is run here as it is served. Each of its import lines is
// answered with the real module, but for the site's header, which is made up: an account, and a desk whose
// answers the test gives. The browser's document, window, address, fetch and timers are made up too, so a test
// says when a second passes and when a question is answered. Nothing here matches the script's own text: a
// rewording that keeps what the page does leaves every test green.
//
// The made-up page is small. An element keeps the text it was given, finds a part by its id, its class or its
// tag when that text names one, and holds what was appended to it. That is all the page's scripts ask of one.
//
// Every row, time, run name and address here is invented.

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {engineData,feedData,nightData} from '../assets/operations-data.mjs';
import {dayResult} from '../assets/operator-notice.mjs';
import {sessionBadge,historyContext,oneLine,triage,details,WAITING} from '../assets/operations.mjs';
import {timingPanel,timings} from '../assets/run-timing.mjs';

const calendar=JSON.parse(readFileSync(new URL('../signals/src/panel/market.json',import.meta.url)));
const CT=text=>Date.parse(text+'-06:00'),iso=ms=>new Date(ms).toISOString();
const sentAt=(name,body,ms)=>({name,body,sent_at:iso(ms)});
// A daytime session that began at `began`, made one run, was last heard from at `heard`, and waits for a run due at `next`.
const dayRows=(began,heard,next,more={})=>[sentAt('session',{state:'waiting',started:iso(began),updated:iso(heard),every:300,next:iso(next),
  runs:{finished:1,due:79,failed:0,skipped:0},...more},heard),
  sentAt('ledger',{lines:[{kind:'run-started',run:'day-1',at:iso(began+60000)},{kind:'run-finished',run:'day-1',at:iso(began+90000)}]},heard)];
// The night of 18 December, finished and on the feed.
const nightRows=at=>[sentAt('status',{run:{id:'night-18',state:'finished',madeUp:false,asOf:iso(CT('2026-12-18T15:00:00')),
  started:iso(CT('2026-12-18T17:00:00')),finished:iso(CT('2026-12-18T17:02:00'))},symbols:[]},at-1000)];
const onShow={run:'record',engine_run:'night-18',as_of:iso(CT('2026-12-18T15:00:00')),shown_at:iso(CT('2026-12-18T17:02:05')),made_up:false};
// A session of 15 December, last heard from that day.
const oldRows=dayRows(CT('2026-12-15T08:35:00'),CT('2026-12-15T14:55:00'),CT('2026-12-15T15:00:00'));
const evening=CT('2026-12-18T19:34:00'),monday=CT('2026-12-21T11:00:00');
const ended=()=>Object.assign(new Error('signed out'),{signedOut:true});

// ---- The made-up page.

const camel=name=>name.replace(/-(.)/g,(_,letter)=>letter.toUpperCase());
function element(tag) {
  let html='';
  const parts=new Map(),classes=new Set();
  const el={tag,id:'',className:'',textContent:'',hidden:false,isConnected:true,dataset:{},style:{},attributes:{},children:[],parent:null,
    listeners:{},
    get innerHTML(){return html;},
    set innerHTML(value){html=String(value);parts.clear();el.children=[];},
    get firstElementChild(){return el.children[0]||(html.includes('<')?part('<first>'):null);},
    classList:{add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name),
      toggle:(name,on)=>{if(on)classes.add(name);else classes.delete(name);}},
    setAttribute(name,value){el.attributes[name]=String(value);},
    getAttribute:name=>el.attributes[name]??null,
    removeAttribute(name){delete el.attributes[name];},
    addEventListener(kind,heard){(el.listeners[kind]||=[]).push(heard);},
    append(...nodes){for(const node of nodes){node.parent=el;el.children.push(node);}},
    replaceChildren(){html='';parts.clear();el.children=[];},
    remove(){if(el.parent)el.parent.children=el.parent.children.filter(node=>node!==el);el.parent=null;},
    before(){},after(){},focus(){},
    contains:()=>false,closest:()=>null,matches:()=>false,
    querySelectorAll:()=>[],
    querySelector(selector){
      const below=node=>node.children.flatMap(child=>[child,...below(child)]);
      const data=/^\[data-([a-z-]+)\]$/.exec(selector);
      if(data)return below(el).find(node=>camel(data[1]) in node.dataset)||null;
      const id=/^#([\w-]+)$/.exec(selector),named=/^\.([\w-]+)$/.exec(selector),tagged=/^[a-z]+$/.test(selector);
      if(id)return below(el).find(node=>node.id===id[1])||(html.includes(`id="${id[1]}"`)?part(selector):null);
      if(named)return new RegExp(`class="(?:[^"]* )?${named[1]}(?: [^"]*)?"`).test(html)?part(selector):null;
      if(tagged)return html.includes('<'+selector)?part(selector):null;
      // A tag inside a class, as the chart of Run timing asks for its own two.
      const inside=/^\.([\w-]+) ([a-z]+)$/.exec(selector);
      if(inside)return el.querySelector('.'+inside[1])&&html.includes('<'+inside[2])?part(selector):null;
      return null;
    }};
  // One part of the text this element was given, the same one each time it is asked for, until the text changes.
  function part(selector){if(!parts.has(selector))parts.set(selector,element(selector));return parts.get(selector);}
  el.partsNow=()=>[...parts.values()];
  return el;
}
// Everything the page shows under an element: its own text, each part's, and each appended element's.
const shown=el=>[el.innerHTML,el.textContent,...el.partsNow().map(shown),...el.children.map(shown)].join('\n');

// What the page was given, and what a test may do to it. `rows` and `run` are what the desk answers, each a
// value, an Error to refuse with, or 'held' to leave the question open until answer() or refuse() ends it.
async function open({at=evening,account={known:true,email:'reader@example.test',listed:true},night=nightRows(at),day=oldRows,run=onShow,
  market=calendar,marketOk=true,signedIn=true,hidden=false}={}) {
  // `tick` is the page's own clock, which a browser counts from the page's start. Here it steps once for each thing saved in
  // another window, and stands still otherwise: so what the header says of a save bears that save's own time, as it does
  // where a browser's clock is coarse.
  let now=at,serial=0,tick=1;
  const timers=[],asked=[],fetched=[],held={};
  const root=element('main');
  const document={hidden,activeElement:null,listeners:{},getElementById:id=>id==='operations'?root:null,createElement:element,
    addEventListener(kind,heard){(this.listeners[kind]||=[]).push(heard);}};
  // What the browser itself tells the window is heard in the order they asked. Chrome keeps that order also for one that
  // asks to be first (a third word, true). What one of them begins runs as far as it can before the next one hears.
  const asks=[],window={addEventListener:(kind,heard)=>{asks.push({kind,heard});}};
  const hears=async(kind,more={})=>{
    if(kind==='storage')tick++;
    const event={timeStamp:tick,...more};
    for(const one of asks.filter(ask=>ask.kind===kind)){one.heard(event);await settle();}
  };
  const location={pathname:'/quantitative-signals/operations.html',hash:''};
  const settle=async()=>{for(let turn=0;turn<4;turn++)await new Promise(done=>setImmediate(done));};
  // The site's header is loaded before the page's script, so it asked before the page did. It looks, and then says who is signed in.
  let look=async()=>{};
  window.addEventListener('storage',()=>look());
  const tell=()=>{for(const heard of document.listeners['signalshopper:account']||[])heard();};
  const question=(name,with_)=>{
    asked.push(name);
    if(with_==='held')return new Promise((done,fail)=>{held[name]={done,fail};});
    return with_ instanceof Error?Promise.reject(with_):Promise.resolve(with_);
  };
  const page={root,document,asked,fetched,settle,answers:{night,day,run},
    desk:{panelFiles:machine=>question(machine,machine==='mac-mini'?page.answers.night:page.answers.day),
      publishedRun:provider=>question('run of '+provider,page.answers.run),signedIn:()=>signedIn},
    answer:async(name,value)=>{held[name].done(value);await settle();},
    refuse:async(name,error)=>{held[name].fail(error);await settle();},
    // Time passes: each timer that falls due is run in its turn, and the page is left to finish what it began.
    async pass(ms) {
      const end=now+ms;
      for(;;){
        const next=timers.filter(timer=>timer.due<=end).sort((a,b)=>a.due-b.due)[0];
        if(!next)break;
        now=next.due;
        if(next.every)next.due+=next.every;else timers.splice(timers.indexOf(next),1);
        next.run();
        await settle();
      }
      now=end;await settle();
    },
    // The message the page shows in place of a report, and the link under it.
    message(){const said=root.querySelector('[data-op-error]');return said?[said.textContent,said.parent.children[1].textContent,said.parent.children[1].href]:null;},
    part:id=>root.querySelector('#'+id),
    // The site's header finds that somebody else is signed in, or nobody, and says so as it does on the page.
    async becomes(now){Object.assign(account,now);tell();await settle();},
    // Something is saved in another window of the same browser. The header finds `now` of the account, once `found` is done.
    // `saved` is what the browser says of it: the key, and what was kept under it before and after. With none, it says
    // nothing, as when everything kept is taken away.
    async elsewhere(now={},found=null,saved={}){look=async()=>{await found;Object.assign(account,now);tell();};await hears('storage',saved);},
    // The same, but the header finds somebody of whom it knows nothing yet: its record changes and it says nothing, as
    // while its first question about a person is open.
    async unsaid(now={},saved={}){look=async()=>{Object.assign(account,now);};await hears('storage',saved);},
    // The header's record changes with no save, no sign-in and no word that the page hears: as when a page comes back from
    // the browser's back-and-forward store while the header's question about somebody is open.
    async silently(now={}){Object.assign(account,now);await settle();},
    // Another part of this page says that the sign-in changed. The header looks, and its record changes without a word.
    async signedHere(now={}){Object.assign(account,now);await hears('signalshopper:sign-in');},
    // The tab is put behind another, or looked at again.
    async looked(at){document.hidden=!at;for(const heard of document.listeners.visibilitychange||[])heard();await settle();},
    close(){Date.now=clock;delete globalThis.document;delete globalThis.location;}};
  const clock=Date.now;
  Date.now=()=>now;
  globalThis.document=document;globalThis.location=location;
  const browser={document,window,location,performance:{now:()=>tick},
    fetch:address=>{fetched.push(address);
      return market==='held'?new Promise(()=>{}):market instanceof Error?Promise.reject(market):
        Promise.resolve({ok:market!==null&&marketOk,json:async()=>market});},
    setTimeout:(run,ms)=>{timers.push({id:++serial,due:now+ms,run});return serial;},
    clearTimeout:id=>{const found=timers.findIndex(timer=>timer.id===id);if(found>=0)timers.splice(found,1);},
    setInterval:(run,every)=>{timers.push({id:++serial,due:now+every,run,every});return serial;}};
  // The script's import lines, each answered: the site's header with the made-up one, the rest with the real module.
  const source=readFileSync(new URL('../assets/operations-live.js',import.meta.url),'utf8');
  const IMPORT=/^import\s*\{([^}]*)\}\s*from\s*'\.\/([^']+)';\n/gm;
  const header={account,theDesk:async()=>page.desk};
  const names=[],values=[];
  for(const [,list,from] of source.matchAll(IMPORT)) {
    const module=from==='site-header.js'?header:await import(new URL('../assets/'+from,import.meta.url));
    for(const name of list.split(',').map(one=>one.trim()).filter(Boolean)) {
      assert.ok(name in module,`${from} gives the page "${name}"`);
      names.push(name);values.push(module[name]);
    }
  }
  const body=source.replace(IMPORT,'');
  assert.doesNotMatch(body,/^\s*import\b/m,'an import line this test does not know how to answer');
  try {
    new Function(...names,...Object.keys(browser),'"use strict";'+body)(...values,...Object.values(browser));
    await settle();
  } catch(error) {page.close();throw error;}
  return page;
}
// A page is opened, looked at, and closed whatever the look finds.
const withPage=(given,look)=>async()=>{const page=await open(given);try{await look(page);}finally{page.close();}};

// What the modules say of the same rows, for a test to hold the drawn page to.
function reportOf(rows,at,market=calendar){
  const parsed=engineData(rows,at);
  Object.assign(parsed,nightData(nightRows(at)),dayResult(rows,parsed.session,at));
  return {...parsed,feed:feedData(onShow,at),market,checked:at};
}

// ---- The calendar. The quality role's should-fix 1 on site 102 (comment 7859975891).

test('the page asks for the exchange\'s calendar once and draws by it: market shut, a previous session is grey and nothing is called late',
  withPage({},async page=>{
    assert.deepEqual(page.fetched,['/signals/src/panel/market.json']);
    assert.equal(page.part('state').innerHTML,'<span class="badge muted">Previous session</span>');
    assert.equal(page.part('op-notice').innerHTML,'');
    assert.equal(page.part('session-check').textContent,'','no advice under a grey badge');
    assert.match(shown(page.root),/<h1>Live Operations<\/h1>/);
    // The badge is the one the calendar's rule gives, not the session's plain state.
    assert.deepEqual(sessionBadge(reportOf(oldRows,evening),evening),['muted','Previous session']);
    // Half a minute on, the page reads again and has asked for the calendar no second time.
    await page.pass(30000);
    assert.equal(page.asked.length,6,'the rows and the run were read again');
    assert.deepEqual(page.fetched,['/signals/src/panel/market.json']);
  }));

test('with no calendar the page says what it said before there was one',async()=>{
  for(const market of [null,new Error('no answer')]) {
    await withPage({market},async page=>{
      assert.match(page.part('op-notice').innerHTML,/Reader feed over 10 min behind · Intraday · Report delayed/);
      assert.equal(page.part('state').innerHTML,'<span class="badge warn">Report delayed</span>');
      assert.deepEqual(sessionBadge(reportOf(oldRows,evening,null),evening),['warn','Report delayed']);
    })();
  }
});

test('a calendar that comes with a refusal is not read: the page has none',
  withPage({marketOk:false},async page=>{
    // The answer holds the whole calendar and is marked as not found. Read all the same, it would turn the badge grey.
    assert.equal(page.part('state').innerHTML,'<span class="badge warn">Report delayed</span>');
    assert.match(page.part('op-notice').innerHTML,/Intraday · Report delayed/);
  }));

test('a reader who signs out while the page waits for the calendar is shown no report when the wait ends',async()=>{
  const signIn=['Sign in to view Live Operations.','Sign in','/sign-in.html?next=%2Fquantitative-signals%2Foperations.html'];
  await withPage({market:'held',account:{known:true,email:'reader@example.test',listed:true}},async page=>{
    assert.equal(page.asked.length,3,'the rows and the run have answered, and the calendar has not');
    assert.equal(page.root.innerHTML,WAITING);
    await page.becomes({email:'',listed:false});
    assert.deepEqual(page.message(),signIn);
    await page.pass(9000);
    assert.deepEqual(page.message(),signIn);
    assert.doesNotMatch(shown(page.root),/<h1>Live Operations<\/h1>|Posted Dec 18/);
    assert.equal(page.asked.length,3,'and nothing is asked for in nobody\'s name');
  })();
});

test('in market hours the drawn badge and the line over Run history go by the session\'s clock',
  withPage({at:monday,day:dayRows(CT('2026-12-18T08:35:00'),monday-1000,CT('2026-12-18T15:00:00'))},async page=>{
    // An earlier day's session whose machine is heard from, waiting for a run that was due on Friday.
    assert.equal(page.part('state').innerHTML,'<span class="badge warn">Run overdue</span>');
    assert.match(page.part('op-notice').innerHTML,/Run overdue/);
    assert.equal(page.part('history-note').textContent,'Run overdue · Check the intraday session before relying on this report.');
    assert.equal(page.part('history-note').hidden,false);
    assert.equal(page.part('history').classList.contains('as-observed'),true);
  }));

test('with the market shut the same heard session is grey, and nothing over Run history calls it overdue',
  withPage({at:CT('2026-12-21T19:01:00'),day:dayRows(CT('2026-12-18T08:35:00'),CT('2026-12-21T19:01:00')-1000,CT('2026-12-18T15:00:00'))},async page=>{
    const at=CT('2026-12-21T19:01:00');
    assert.equal(page.part('state').innerHTML,'<span class="badge muted">Previous session</span>');
    assert.equal(page.part('history-note').textContent,'');
    assert.equal(page.part('history').classList.contains('as-observed'),false);
    assert.deepEqual(historyContext(reportOf(page.answers.day,at),at),{mark:false,words:''});
  }));

// The owner's answer of 19 December 2026: the notice stays amber in market hours when no session began that day.
// An earlier day's session that ended whole, its machine still heard from, drew a green badge and no line of its own.
const endedRows=(began,ended,heard)=>[sentAt('session',{state:'ended',ending:'over',started:iso(began),updated:iso(ended),ended:iso(ended),
  every:300,next:null,runs:{finished:79,due:79,failed:0,skipped:0}},heard),
  sentAt('ledger',{lines:[{kind:'run-started',run:'day-1',at:iso(began+60000)},{kind:'run-finished',run:'day-1',at:iso(began+90000)}]},heard)];
test('in market hours an earlier day\'s session that ended is drawn amber: the badge, the notice, the advice and the line over Run history',
  withPage({at:monday,day:endedRows(CT('2026-12-18T08:35:00'),CT('2026-12-18T15:05:00'),monday-1000)},async page=>{
    assert.equal(page.part('state').innerHTML,'<span class="badge warn">Run overdue</span>');
    assert.match(page.part('op-notice').innerHTML,/<strong>Reader feed over 10 min behind · Run overdue<\/strong>/);
    assert.equal(page.part('session-check').textContent,'Check daytime diagnostics for the scheduled start. Verify a new start or a recorded skip.');
    assert.equal(page.part('history-note').textContent,'Run overdue · Check the intraday session before relying on this report.');
    assert.equal(page.part('history-note').hidden,false);
    assert.equal(page.part('history').classList.contains('as-observed'),true);
    assert.equal(page.part('next').textContent,'Session ended','what the card says of the session itself is as it was');
  }));

test('with the market shut the same ended session is grey, and with no calendar it is as it was',async()=>{
  const at=CT('2026-12-21T19:01:00');
  await withPage({at,day:endedRows(CT('2026-12-18T08:35:00'),CT('2026-12-18T15:05:00'),at-1000)},async page=>{
    assert.equal(page.part('state').innerHTML,'<span class="badge muted">Previous session</span>');
    assert.equal(page.part('op-notice').innerHTML,'');
    assert.equal(page.part('history-note').textContent,'');
  })();
  await withPage({at:monday,market:null,day:endedRows(CT('2026-12-18T08:35:00'),CT('2026-12-18T15:05:00'),monday-1000)},async page=>{
    assert.equal(page.part('state').innerHTML,'<span class="badge ok">Session complete</span>');
    assert.equal(page.part('op-notice').innerHTML,'');
    assert.equal(page.part('history-note').textContent,'');
  })();
});

// Should-fix 2 of the same comment: the nine seconds, and what the page says after them.
test('a calendar that never answers is given up after nine seconds, and for good: the page then says what it said with none',
  withPage({market:'held'},async page=>{
    // The rows and the run have answered. The report waits for the calendar, and the page says it is reading.
    assert.equal(page.asked.length,3);
    assert.equal(page.root.innerHTML,WAITING);
    assert.equal(page.root.getAttribute('aria-busy'),'true');
    await page.pass(8999);
    assert.equal(page.root.innerHTML,WAITING,'not before the ninth second');
    await page.pass(1);
    assert.match(page.part('op-notice').innerHTML,/Reader feed over 10 min behind · Intraday · Report delayed/);
    assert.equal(page.root.getAttribute('aria-busy'),null);
    // It is not asked for again while the page is open. The evening notice stays until the page is loaded again.
    await page.pass(60000);
    assert.deepEqual(page.fetched,['/signals/src/panel/market.json']);
    assert.match(page.part('op-notice').innerHTML,/Reader feed over 10 min behind · Intraday · Report delayed/);
  }));

// ---- The reading. The quality role's should-fix 1 on site 104 (comment 7860378490).

test('the page asks for both machines\' rows and the run on show at once, each once, and draws when the last has answered',
  withPage({night:'held',day:'held',run:'held'},async page=>{
    assert.deepEqual(page.asked,['mac-mini','mac-mini-day','run of signalshopper']);
    await page.answer('run of signalshopper',onShow);
    await page.answer('mac-mini-day',oldRows);
    assert.equal(page.root.innerHTML,WAITING,'two of three have answered');
    await page.answer('mac-mini',nightRows(evening));
    assert.match(shown(page.root),/<h1>Live Operations<\/h1>/);
    assert.match(shown(page.root),/Posted Dec 18, 5:02 PM/);
    assert.equal(page.asked.length,3);
  }));

test('no rows for the night is said first, whatever the run answered',async()=>{
  for(const run of [onShow,ended(),new Error('timeout')]) {
    await withPage({night:[],run},async page=>{
      assert.deepEqual(page.message(),['No Engine records are available to this account.','Try again','/quantitative-signals/operations.html']);
      assert.doesNotMatch(shown(page.root),/Live Operations/);
    })();
  }
});

test('a sign-in that ended is said, with the way back in: from the run, from the night\'s rows, and from the desk',async()=>{
  const signInAgain=['Sign in again to view Live Operations.','Sign in','/sign-in.html?next=%2Fquantitative-signals%2Foperations.html'];
  await withPage({run:ended()},async page=>{assert.deepEqual(page.message(),signInAgain);})();
  await withPage({night:ended()},async page=>{assert.deepEqual(page.message(),signInAgain);})();
  await withPage({signedIn:false},async page=>{assert.deepEqual(page.message(),signInAgain);})();
});

test('the run failing any other way leaves the report drawn with no feed; the daytime rows failing are taken as none',async()=>{
  await withPage({run:new Error('timeout')},async page=>{
    assert.equal(page.message(),null);
    assert.match(shown(page.root),/<h3>Publication unverified<\/h3>/);
    assert.doesNotMatch(shown(page.root),/Posted Dec 18/);
  })();
  await withPage({day:new Error('none')},async page=>{
    assert.equal(page.message(),null);
    assert.equal(page.part('machine').textContent,'Daytime report unavailable. Nightly status is shown separately.');
    assert.match(shown(page.root),/Posted Dec 18, 5:02 PM/);
  })();
});

test('the night\'s rows failing, or not answering in nine seconds, is said as unavailable and tried again',async()=>{
  const unavailable=['The Engine report is unavailable. Retrying automatically.','Try again','/quantitative-signals/operations.html'];
  await withPage({night:new Error('no answer')},async page=>{assert.deepEqual(page.message(),unavailable);})();
  await withPage({night:'held'},async page=>{
    await page.pass(8999);
    assert.equal(page.message(),null);
    await page.pass(1);
    assert.deepEqual(page.message(),unavailable);
    // Tried again by itself, half a minute after the page opened: the rows answer this time, and the report is drawn.
    page.answers.night=nightRows(evening);
    await page.pass(21000);
    assert.equal(page.message(),null);
    assert.match(shown(page.root),/<h1>Live Operations<\/h1>/);
  })();
});

// ---- The waiting line. Still open from the first reading of site 102 (comment 7859153148, should-fix 2).

test('while the first report is read the page says so; a later reading does not write over the report on show',
  withPage({night:'held',day:'held',run:'held'},async page=>{
    assert.equal(page.root.innerHTML,WAITING);
    assert.equal(page.root.getAttribute('aria-busy'),'true');
    await page.answer('mac-mini',nightRows(evening));await page.answer('mac-mini-day',oldRows);await page.answer('run of signalshopper',onShow);
    assert.equal(page.root.getAttribute('aria-busy'),null);
    assert.match(page.root.innerHTML,/<h1>Live Operations<\/h1>/);
    // Half a minute on the page reads again. The questions are open, and the report stays as it was.
    const drawn=page.root.innerHTML;
    await page.pass(30000);
    assert.equal(page.asked.length,6);
    assert.equal(page.root.getAttribute('aria-busy'),'true');
    assert.equal(page.root.innerHTML,drawn);
    assert.doesNotMatch(shown(page.root),/Checking Engine access/);
  }));

// ---- Who the page is drawn for. Nothing here is changed; these hold it while the tests above lean on it.

test('nobody signed in, or an account not on the Engine\'s list, is asked nothing and shown no report',async()=>{
  await withPage({account:{known:true,email:'',listed:false}},async page=>{
    assert.deepEqual(page.message(),['Sign in to view Live Operations.','Sign in','/sign-in.html?next=%2Fquantitative-signals%2Foperations.html']);
    assert.deepEqual([page.asked,page.fetched],[[],['/signals/src/panel/market.json']]);
  })();
  await withPage({account:{known:true,email:'reader@example.test',listed:false}},async page=>{
    assert.deepEqual(page.message(),['Engine access is required for Live Operations.','Try again','/quantitative-signals/operations.html']);
    assert.deepEqual(page.asked,[]);
  })();
  await withPage({account:{known:false,email:'',listed:false}},async page=>{
    assert.equal(page.message(),null);
    await page.pass(10000);
    assert.deepEqual(page.message(),['The account service has not answered.','Try again','/quantitative-signals/operations.html']);
    assert.deepEqual(page.asked,[]);
  })();
});

// ---- Another window of the same browser. The header hears it, and so does the page.

test('a sign-out in another window is said at once, with the way back in, and stays said',
  withPage({account:{known:true,email:'reader@example.test',listed:true}},async page=>{
    const signIn=['Sign in to view Live Operations.','Sign in','/sign-in.html?next=%2Fquantitative-signals%2Foperations.html'];
    assert.match(shown(page.root),/<h1>Live Operations<\/h1>/);
    await page.elsewhere({email:'',listed:false});
    assert.deepEqual(page.message(),signIn,'not half a minute later');
    assert.doesNotMatch(shown(page.root),/<h1>Live Operations<\/h1>|Posted Dec 18/);
    await page.pass(60000);
    assert.deepEqual(page.message(),signIn);
    assert.equal(page.asked.length,3,'and nothing is asked for in nobody\'s name');
  }));

test('until the header has found out who is signed in, the page shows nothing of the report',
  withPage({account:{known:true,email:'reader@example.test',listed:true}},async page=>{
    // The header has spoken to this page before, as it has to every page that shows a report.
    await page.becomes({});
    assert.match(shown(page.root),/<h1>Live Operations<\/h1>/);
    let found;
    await page.elsewhere({email:'',listed:false},new Promise(done=>{found=done;}));
    assert.equal(shown(page.root).trim(),'','the report goes before anybody has looked');
    found();await page.settle();
    assert.equal(page.message()?.[0],'Sign in to view Live Operations.');
  }));

test('anything else saved in another window: the report is read again at once, and stands again',
  withPage({account:{known:true,email:'reader@example.test',listed:true}},async page=>{
    // A setting of another page, or the same person's sign-in made new. No time passes here.
    await page.elsewhere();
    assert.equal(page.asked.length,6);
    assert.match(shown(page.root),/<h1>Live Operations<\/h1>/);
    assert.match(shown(page.root),/Posted Dec 18, 5:02 PM/);
  }));

// ---- The report stays where nothing has changed for the person (the design pass on site 153, comment 8008026246).
// Each time the header named the same person again, the page cleared its report and read it anew: a reader fell back to
// the top of the page, and the part they had opened was closed. Every page below is one that the header has spoken to.

// What a browser keeps of a sign-in, for an invented person.
const session=id=>JSON.stringify({user:{id}});
const DESK_KEY='signalshopper.desk';
// A page with its report on show, which the header has named its reader to, and whose next questions stay open: so a
// reading in place can be told from a report that was cleared and drawn again.
const standing=look=>withPage({},async page=>{
  await page.becomes({});
  const drawn=page.root.innerHTML;
  assert.match(drawn,/<h1>Live Operations<\/h1>/);
  page.answers={night:'held',day:'held',run:'held'};
  const asked=page.asked.length;
  await look(page,drawn,asked);
});

test('the header names the same person again, still on the list: the report stays, and is read again in place',
  standing(async(page,drawn,asked)=>{
    await page.becomes({});
    assert.equal(page.root.innerHTML,drawn,'nothing was cleared');
    assert.doesNotMatch(shown(page.root),/Checking Engine access/);
    assert.equal(page.asked.length,asked+3,'and it is read again');
    await page.answer('mac-mini',nightRows(evening));await page.answer('mac-mini-day',oldRows);await page.answer('run of signalshopper',onShow);
    assert.match(shown(page.root),/Posted Dec 18, 5:02 PM/);
  }));

test('a save in another window that changes nobody leaves the report where it is: another page\'s setting, and the same person\'s sign-in made new',async()=>{
  for(const saved of [
    {key:'signalshopper.another-page',oldValue:'one',newValue:'two'},
    {key:'signalshopper.another-page',oldValue:'one',newValue:null},
    {key:DESK_KEY,oldValue:session('reader-1'),newValue:session('reader-1')}]) {
    await standing(async(page,drawn,asked)=>{
      let found;
      await page.elsewhere({},new Promise(done=>{found=done;}),saved);
      assert.equal(page.root.innerHTML,drawn,'it stands while the header looks');
      found();await page.settle();
      assert.equal(page.root.innerHTML,drawn,'and when the header names the same person');
      assert.equal(page.asked.length,asked+3);
    })();
  }
});

test('a save that can change who is signed in clears the report at once, before the header has looked',async()=>{
  for(const saved of [
    {key:DESK_KEY,oldValue:session('reader-1'),newValue:session('reader-2')},
    {key:DESK_KEY,oldValue:session('reader-1'),newValue:null},
    {key:DESK_KEY,oldValue:null,newValue:session('reader-1')},
    {key:DESK_KEY,oldValue:'not to be read',newValue:session('reader-1')},
    {key:DESK_KEY,oldValue:session('reader-1'),newValue:'{"user":{}}'},
    {key:DESK_KEY,oldValue:'{"user":{}}',newValue:'{"user":{}}'},
    {key:null,oldValue:null,newValue:null},
    {}]) {
    await standing(async(page,drawn,asked)=>{
      let found;
      await page.elsewhere({},new Promise(done=>{found=done;}),saved);
      assert.equal(shown(page.root).trim(),'',JSON.stringify(saved));
      assert.equal(page.asked.length,asked,'and nothing is asked until the header has said who is there');
      found();await page.settle();
      assert.equal(page.root.innerHTML,WAITING,'the same person after all: read anew');
      assert.equal(page.asked.length,asked+3);
    })();
  }
});

test('the header names somebody else, or the same person no longer on the list, or nobody: the report goes at once',async()=>{
  await standing(async(page,drawn,asked)=>{
    await page.becomes({email:'other@example.test'});
    assert.equal(page.root.innerHTML,WAITING,'another person on the list: the first one\'s report is not theirs');
    assert.equal(page.asked.length,asked+3);
    // And back: the first person is not the one named last, so nothing of the second stands on for them.
    await page.becomes({email:'reader@example.test'});
    assert.equal(page.root.innerHTML,WAITING);
  })();
  await standing(async(page,drawn,asked)=>{
    // While a reading in place is under way, too.
    await page.becomes({});
    assert.equal(page.root.innerHTML,drawn);
    await page.becomes({listed:false});
    assert.equal(page.message()?.[0],'Engine access is required for Live Operations.');
    assert.doesNotMatch(shown(page.root),/<h1>Live Operations<\/h1>/);
    assert.equal(page.asked.length,asked+3,'nothing more is asked');
    // On the list again: the report that stood before is gone, and is read anew.
    await page.becomes({listed:true});
    assert.equal(page.root.innerHTML,WAITING);
  })();
  await standing(async(page,drawn,asked)=>{
    await page.becomes({email:'',listed:false});
    assert.equal(page.message()?.[0],'Sign in to view Live Operations.');
    await page.becomes({email:'reader@example.test',listed:true});
    assert.equal(page.root.innerHTML,WAITING);
  })();
});

test('a save that the header has already spoken of does not clear what the page drew for it, also where the clock is coarse',
  standing(async(page,drawn,asked)=>{
    // The made-up header says who is signed in before the page hears of the save, at the save's own time.
    await page.elsewhere({},null,{key:DESK_KEY,oldValue:session('reader-1'),newValue:session('reader-2')});
    assert.equal(page.root.innerHTML,drawn,'the same person, named before the page heard: the report stands');
    await page.elsewhere({email:'',listed:false},null,{key:DESK_KEY,oldValue:session('reader-1'),newValue:null});
    assert.equal(page.message()?.[0],'Sign in to view Live Operations.','the sentence is not wiped by the save it answers');
  }));

// ---- The header shows somebody else, and does not know of them yet (the Fable read of site 167, its first should-fix).
// Its record then says their address and "not known yet", where it went on holding what was known of the person before.
// The page reads that record at each half minute and when its tab is looked at again. It waits for the header's word,
// ten seconds at most, as it does when it is loaded.

const NEW={email:'other@example.test',listed:false,known:false};
const SWAP={key:DESK_KEY,oldValue:session('reader-1'),newValue:session('reader-2')};
const NO_ANSWER=['The account service has not answered.','Try again','/quantitative-signals/operations.html'];

test('somebody else is shown and the header does not know of them yet: the page says nothing of them and asks nothing, at its half minute and when its tab is looked at again',
  standing(async(page,drawn,asked)=>{
    await page.pass(25000);
    assert.equal(page.root.innerHTML,drawn);
    await page.unsaid(NEW,SWAP);
    assert.equal(shown(page.root).trim(),'','the report of the person before goes at the save');
    await page.pass(6000); // the page's half minute falls in here
    assert.equal(page.message(),null,'not "Engine access is required": nothing is known of them');
    await page.looked(false);await page.looked(true);
    assert.equal(page.message(),null);
    assert.equal(shown(page.root).trim(),'');
    assert.equal(page.asked.length,asked,'and nothing is asked in their name');
    // The header's word, when the database has answered: on the list.
    await page.becomes({known:true,listed:true});
    assert.equal(page.root.innerHTML,WAITING);
    assert.equal(page.asked.length,asked+3);
  }));

test('the header never comes to know of them: after ten seconds the page says that the account service has not answered, with a way on, and a late word takes its place',async()=>{
  for(const [late,then] of [[{known:true,listed:false},'Engine access is required for Live Operations.'],[{known:true,listed:true},null]]) {
    await standing(async(page)=>{
      // Long after the page was loaded: the ten seconds that began then are over.
      await page.pass(60000);
      const asked=page.asked.length;
      await page.unsaid(NEW,SWAP);
      await page.pass(9999);
      assert.equal(page.message(),null);
      await page.pass(1);
      assert.deepEqual(page.message(),NO_ANSWER);
      await page.pass(60000);
      assert.deepEqual(page.message(),NO_ANSWER,'it stays said, and nothing is asked');
      assert.equal(page.asked.length,asked);
      await page.becomes(late);
      if(then)assert.equal(page.message()?.[0],then);
      else assert.equal(page.root.innerHTML,WAITING);
    })();
  }
});

test('a wait that the header\'s word ended does not cut the next one short',
  standing(async(page)=>{
    await page.pass(60000);
    await page.unsaid(NEW,SWAP);
    // The tab is looked at again meanwhile: the page reads the record once more, and that starts no second wait.
    await page.pass(5000);
    await page.looked(false);await page.looked(true);
    await page.pass(3000);
    await page.becomes({known:true,listed:false});
    assert.equal(page.message()?.[0],'Engine access is required for Live Operations.');
    // A third person, two seconds before the first wait would have ended.
    await page.unsaid({email:'third@example.test',listed:false,known:false},{key:DESK_KEY,oldValue:session('reader-2'),newValue:session('reader-3')});
    assert.equal(page.message(),null,'what was said of the second person goes');
    await page.pass(2500);
    assert.equal(page.message(),null,'the first wait\'s ten seconds are over, and nothing is said');
    await page.pass(7499);
    assert.equal(page.message(),null);
    await page.pass(1);
    assert.deepEqual(page.message(),NO_ANSWER);
  }));

// The Fable read of site 168 (comment 8120651144), its should-fixes 1 and 2: two things the page does that no test held.

test('a wait begins by a reading alone, long after the load and with no save heard, each time the record says "not known yet"',
  standing(async(page)=>{
    await page.pass(60000);
    const asked=page.asked.length;
    // The record says "not known yet", and the page has heard nothing. It finds out at its next half minute.
    await page.silently(NEW);
    const before=page.root.innerHTML;
    await page.pass(29999);
    assert.equal(page.root.innerHTML,before,'the page has not read the record yet');
    await page.pass(1); // the half minute: the wait begins here, and not at the load or at a save
    await page.pass(9999);
    assert.notDeepEqual(page.message(),NO_ANSWER);
    await page.pass(1);
    assert.deepEqual(page.message(),NO_ANSWER,'ten seconds after that reading');
    assert.equal(page.asked.length,asked,'and nothing was asked in their name');
    // The header's word ends it. Then the same again, of a third person: a second wait begins by a reading too, this
    // time the one made when the tab is looked at again.
    await page.becomes({known:true,listed:false});
    assert.equal(page.message()?.[0],'Engine access is required for Live Operations.');
    await page.silently({email:'third@example.test',listed:false,known:false});
    await page.pass(2000);
    await page.looked(false);await page.looked(true);
    await page.pass(9999);
    assert.notDeepEqual(page.message(),NO_ANSWER);
    await page.pass(1);
    assert.deepEqual(page.message(),NO_ANSWER,'ten seconds after the tab was looked at again');
    assert.equal(page.asked.length,asked);
  }));

test('a wait that ran out lets the next one begin: a third person saved after the sentence, with no word between, is waited for too',
  standing(async(page)=>{
    await page.pass(60000);
    const asked=page.asked.length;
    await page.unsaid(NEW,SWAP);
    await page.pass(10000);
    assert.deepEqual(page.message(),NO_ANSWER);
    // The header has said nothing. A third person is saved in another window.
    await page.pass(5000);
    await page.unsaid({email:'third@example.test',listed:false,known:false},{key:DESK_KEY,oldValue:session('reader-2'),newValue:session('reader-3')});
    assert.equal(page.message(),null,'what was said goes at the save');
    assert.equal(shown(page.root).trim(),'');
    await page.pass(9999);
    assert.equal(page.message(),null);
    await page.pass(1);
    assert.deepEqual(page.message(),NO_ANSWER,'the page does not stay empty for good');
    assert.equal(page.asked.length,asked);
    // And a word that comes then takes the sentence's place.
    await page.becomes({known:true,listed:true});
    assert.equal(page.root.innerHTML,WAITING);
  }));

test('a sign-in changed by another part of this page is waited for in the same way',
  standing(async(page)=>{
    await page.pass(60000);
    const asked=page.asked.length;
    await page.signedHere(NEW);
    assert.equal(shown(page.root).trim(),'');
    await page.pass(9999);
    assert.equal(page.message(),null);
    await page.pass(1);
    assert.deepEqual(page.message(),NO_ANSWER);
    assert.equal(page.asked.length,asked);
  }));

test('the page does not say that the account service has not answered of a person the record knows',
  standing(async(page)=>{
    await page.pass(60000);
    // The sign-in is said to have changed, and the record holds the same person, known: the header has nothing to find out.
    await page.signedHere({});
    assert.equal(shown(page.root).trim(),'','what stood here goes, as before');
    await page.pass(10000);
    assert.equal(page.message(),null,'ten seconds on, nothing untrue is said');
    await page.pass(20000);
    assert.equal(page.root.innerHTML,WAITING,'and at the half minute the page reads again, as before');
  }));

test('a page loaded in a tab that nobody looks at says so after ten seconds all the same, as before',async()=>{
  await withPage({account:{known:false,email:'',listed:false},hidden:true},async page=>{
    assert.equal(page.message(),null);
    await page.pass(9999);
    assert.equal(page.message(),null);
    await page.pass(1);
    assert.deepEqual(page.message(),NO_ANSWER);
  })();
  // And a page whose header knew at once starts no wait: nothing is said ten seconds on.
  await withPage({},async page=>{
    await page.pass(10000);
    assert.equal(page.message(),null);
    assert.match(shown(page.root),/<h1>Live Operations<\/h1>/);
  })();
});

// ---- The header's own limit on its question (assets/site-header.js): after nine seconds without an answer it says so,
// by a word whose record reads "not known yet" and "not answered". The page then says its known sentence at once.

const SILENT={email:'other@example.test',listed:false,known:false,unanswered:true};
const said=page=>page.root.querySelector('[data-op-error]');

test('the header says that it has not been answered: the page says so at once, asks nothing, and a late word takes its place',async()=>{
  for(const [late,then] of [[{known:true,listed:false,unanswered:false},'Engine access is required for Live Operations.'],[{known:true,listed:true,unanswered:false},null]]) {
    await standing(async(page)=>{
      await page.pass(60000);
      const asked=page.asked.length;
      await page.unsaid(NEW,SWAP);
      await page.pass(9000);
      assert.equal(page.message(),null,'the page\'s own ten seconds are not over');
      await page.becomes(SILENT);
      assert.deepEqual(page.message(),NO_ANSWER,'at the header\'s word, not a second later');
      const first=said(page);
      // The page's own wait is over with the word: at its tenth second nothing is drawn anew, nor at a half minute.
      await page.pass(1000);
      await page.pass(60000);
      await page.looked(false);await page.looked(true);
      assert.equal(said(page),first,'the sentence that stands is the one that was drawn');
      assert.equal(page.asked.length,asked,'and nothing is asked in their name');
      await page.becomes(late);
      if(then)assert.equal(page.message()?.[0],then);
      else assert.equal(page.root.innerHTML,WAITING);
    })();
  }
});

test('the sentence the page drew by its own wait stays where it is when the header then says the same',
  standing(async(page)=>{
    await page.pass(60000);
    await page.unsaid(NEW,SWAP);
    await page.pass(10000);
    assert.deepEqual(page.message(),NO_ANSWER);
    const first=said(page);
    await page.becomes(SILENT);
    assert.equal(said(page),first,'not drawn anew: a way on that is in use stays in use');
    assert.deepEqual(page.message(),NO_ANSWER);
  }));

test('the header\'s word that it has not been answered takes the place of whatever stood, and gives up what was being read',
  standing(async(page,drawn,asked)=>{
    // The page reads for the person it knows; the questions stay open.
    await page.pass(30000);
    assert.equal(page.asked.length,asked+3);
    assert.equal(page.root.getAttribute('aria-busy'),'true');
    // The header meanwhile shows somebody else, and has not been answered about them.
    await page.becomes(SILENT);
    assert.deepEqual(page.message(),NO_ANSWER);
    assert.equal(page.root.getAttribute('aria-busy'),null);
    assert.doesNotMatch(shown(page.root),/<h1>Live Operations<\/h1>/,'the report of the person before is gone');
    // The answers to what was asked for the person before draw nothing.
    await page.answer('mac-mini',nightRows(evening));await page.answer('mac-mini-day',oldRows);await page.answer('run of signalshopper',onShow);
    assert.deepEqual(page.message(),NO_ANSWER);
    assert.doesNotMatch(shown(page.root),/<h1>Live Operations<\/h1>/);
  }));

test('the record still says "not answered" at a later reading: the sentence comes back at that reading, with no new wait',
  standing(async(page)=>{
    await page.pass(60000);
    const asked=page.asked.length;
    await page.unsaid(NEW,SWAP);
    await page.becomes(SILENT);
    assert.deepEqual(page.message(),NO_ANSWER);
    // Another part of this page says that the sign-in changed. The header looks, finds the same person with the
    // question still open, and says nothing.
    await page.signedHere({});
    assert.equal(page.message(),null,'what stood goes at once, as before');
    await page.looked(false);await page.looked(true);
    assert.deepEqual(page.message(),NO_ANSWER,'at the next reading, not ten seconds on');
    assert.equal(page.asked.length,asked);
  }));

test('at the page\'s load the header\'s word comes before the page\'s own ten seconds, and a header that never says it leaves them',async()=>{
  await withPage({account:{known:false,email:'reader@example.test',listed:false},hidden:true},async page=>{
    await page.pass(9000);
    assert.equal(page.message(),null);
    await page.becomes({unanswered:true});
    assert.deepEqual(page.message(),NO_ANSWER);
    assert.equal(page.asked.length,0);
  })();
  // An older copy of the header, which a browser may still hold: its record has no such word.
  await withPage({account:{known:false,email:'reader@example.test',listed:false}},async page=>{
    await page.pass(9999);
    assert.equal(page.message(),null);
    await page.pass(1);
    assert.deepEqual(page.message(),NO_ANSWER);
  })();
});

// ---- Each fact once. A finished run with nothing to report is one line in Run history: its time and its total. What
// leaves sight is read out and is in the opened run. A run with anything to say keeps every line, a clean run is told
// apart from one whose warnings are unavailable, and the line over Run timing counts the runs when its counts differ.

const UTC=ms=>iso(ms).slice(0,19)+'Z',runId=ms=>UTC(ms).replace(/[-:]/g,''),FIRST=CT('2026-12-21T08:35:00');
// A regular session of 21 December by 11:00: a run each five minutes, each begun 12 seconds after its slot and 41 long.
// `change` alters a run's two ledger lines, by its place from the first, and `kept` is how many the ledger still holds.
function morning({change={},kept=Infinity,state={}}={}) {
  const lines=[];
  for(let n=0;n<30;n++) {
    const due=FIRST+n*300000,start=due+12000,end=start+41000,run=runId(start);
    const {began={},ended={},without=false,warned=[]}=change[n]||{};
    if(n<30-kept)continue;
    lines.push({kind:'run-started',run,at:UTC(start),...began},...warned.map(symbol=>({kind:'warning',run,at:UTC(start+9000),symbol})));
    if(!without)lines.push({kind:'run-finished',run,at:UTC(end),seconds:41,warnings:warned.length,...ended});
  }
  const heard=monday+59000,last=CT('2026-12-21T16:20:00');
  return [sentAt('session',{state:'waiting',started:UTC(CT('2026-12-21T07:30:00')),updated:UTC(heard),every:300,first:UTC(FIRST),last:UTC(last),
    next:UTC(CT('2026-12-21T11:05:00')),skipped:[],runs:{finished:30,due:79,failed:0,skipped:0},...state},heard),sentAt('ledger',{lines},heard)];
}
const at11=monday+60000;
// The feed holds the run of the slot `n` from the first.
const onFeed=n=>({run:'record',engine_run:runId(FIRST+n*300000+12000),as_of:iso(FIRST+n*300000),shown_at:iso(FIRST+n*300000+60000),made_up:false,symbols:['AAA']});
const parted=html=>[...html.matchAll(/<details class="entry [\s\S]*?<\/details>/g)].map(([row])=>row);
const line=row=>/<summary[\s\S]*<\/summary>/.exec(row)[0];
// The words of a piece of the page: in sight, and with those that are only read out.
const words=html=>html.replace(/<svg[\s\S]*?<\/svg>/g,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const sight=html=>words(html.replace(/<(b|span) class="op-sr">[^<]*<\/\1>/g,''));
const historyOf=page=>/<section id="history"[\s\S]*?<\/section>/.exec(page.root.innerHTML)[0];
const coverage=page=>words(/<p class="rt-coverage">.*?<\/p>/.exec(page.part('plot').innerHTML)[0]);
const given=(more={},feed=onFeed(20))=>({at:at11,day:morning(more),run:feed});

test('a finished run with nothing to report is one line, its time and its total, and the rest is read out',withPage(given(),async page=>{
  const rows=parted(historyOf(page));
  assert.equal(rows.length,6);
  // The newest run began after the feed's, so it is Private, and that word stays in sight. So does Published.
  assert.equal(sight(line(rows[0])),'Private 11:00:12 AM Total 53 s');
  assert.equal(words(line(rows[0])),'Private 11:00:12 AM · Finished Prep 12 s · Compute 41 s · Total 53 s No warnings recorded Run details');
}));

test('a run that is not on the feed any more says so when it is opened and to a screen reader, and the published one says so in sight',
  withPage(given({},onFeed(28)),async page=>{
    const rows=parted(historyOf(page));
    assert.equal(sight(line(rows[1])),'Published at check 10:55:12 AM Total 53 s');
    assert.equal(sight(line(rows[2])),'10:50:12 AM Total 53 s');
    assert.equal(words(line(rows[2])),'Not current 10:50:12 AM · Finished Prep 12 s · Compute 41 s · Total 53 s No warnings recorded Run details');
    const opened=words(rows[2].slice(line(rows[2]).length+rows[2].indexOf('<summary')));
    for(const kept of ['Prep 12 s · Compute 41 s · Total 53 s','Ended 10:50:53 AM','No warnings recorded.',
      'Another run is on the feed. Earlier publication history is unavailable.'])assert.ok(opened.includes(kept),kept);
  }));

test('a run with anything to report keeps every line, and so does one whose warnings, total or feed are not known',async()=>{
  const full=async(more,feed,told,run=1)=>withPage(given(more,feed),async page=>{
    const row=line(parted(historyOf(page))[run]);
    assert.equal(sight(row),words(row),'nothing of it is out of sight');
    for(const said of told)assert.ok(sight(row).includes(said),`${said} in: ${sight(row)}`);
  })();
  const feed=onFeed(20);
  await full({change:{28:{warned:['AAA']}}},feed,['Private','· Finished','Prep 12 s · Compute 41 s · Total 53 s','Impact unknown','1 warning · Diagnostics']);
  await full({change:{28:{ended:{kind:'run-failed'}}}},feed,['Stopped','Run stopped · Operator review','Diagnostics']);
  await full({change:{28:{without:true}}},feed,['Incomplete','Completion unconfirmed']);
  await full({change:{28:{began:{madeUp:true}}}},feed,['Simulated · 10:55:12 AM','No warnings recorded','Run details']);
  // Two lengths of one run that do not agree: its timing is unknown.
  await full({change:{28:{ended:{seconds:300}}}},feed,['Total —','No warnings recorded']);
  // No word of the feed: publication is unconfirmed for every run.
  await full({},null,['Feed unconfirmed','Prep 12 s · Compute 41 s · Total 53 s','No warnings recorded']);
  // A slot that was skipped.
  await full({state:{skipped:[{due:UTC(CT('2026-12-21T11:01:00'))}],runs:{finished:30,due:79,failed:0,skipped:1}}},feed,['Skipped','Scheduled 11:01:00 AM','No run for this slot'],0);
});

test('a run whose warnings are unavailable is not taken for a clean one',()=>{
  const run={state:'finished',start:1,end:2},timing={total:53};
  assert.equal(oneLine({...run,warnings:0},'Not current',timing),true);
  assert.equal(oneLine(run,'Not current',timing),false);
  assert.equal(triage(run).head,'Timing only · Warning details unavailable');
  assert.doesNotMatch(details(run,'Not current',{}),/No warnings recorded/);
  for(const [other,match,total] of [[{warnings:1},'Private',53],[{warnings:0,state:'failed'},'Unknown',53],[{warnings:0,state:'running'},'Private',53],
    [{warnings:0,simulated:true},'Private',53],[{warnings:0},'Unknown',53],[{warnings:0},'Private',undefined]])
    assert.equal(oneLine({...run,...other},match,{total}),false);
});

const closeNote='The ‘Runs completed’ target includes one scheduled private closing run.';
// Identical totals and end times. A skip retains the preceding attempt. A failure
// records the attempt that failed. Neither session retains a full timing history.
function endedDay(regular,loss,missClose){
  const date=regular===78?'2026-12-21':'2026-12-24';
  const first=CT(date+'T08:35:00'),last=CT(date+'T16:20:00'),end=UTC(last+90000);
  const skipped=loss==='skipped',due=skipped&&missClose?first+(regular-1)*300000:last;
  return {state:'ended',ending:'over',ended:end,updated:end,first:UTC(first),last:UTC(last),
    started:UTC(first-300000),every:300,next:null,
    runs:{finished:regular,due:regular+1,failed:Number(!skipped),skipped:Number(skipped)},
    skipped:skipped?[{due:UTC(missClose?last:first),kind:'slept-past'}]:[],
    latest:{due:UTC(due),started:UTC(due),ended:UTC(due+40000),worked:skipped||!missClose}};
}
function finalCoverage(session,lines=[],showRunTotal=true){
  const report=timings([{name:'session',body:session},{name:'ledger',body:{lines}}],[],Date.parse(session.updated));
  const host=element('section');
  timingPanel({showRunTotal}).paint(host,report);
  return words(/<p class="rt-coverage">.*?<\/p>/.exec(host.innerHTML)[0]);
}
test('regular slots use the closing outcome even without a ledger on full and early schedules',()=>{
  for(const regular of [78,42])for(const loss of ['skipped','failed'])for(const missClose of [true,false]){
    const session=endedDay(regular,loss,missClose);
    const count=missClose?regular:regular-1;
    assert.ok(finalCoverage(session).includes(count+' of '+regular+' regular slots complete. '+closeNote));
  }
});
test('regular slots stay counted after an interruption before or during the private attempt',()=>{
  for(const regular of [78,42])for(const ending of ['told','broke']){
    const session=endedDay(regular,'skipped',true);
    const runs={...session.runs,skipped:0};
    for(const latest of [session.latest,{due:session.last,started:session.last,ended:null,worked:null}]){
      const line=finalCoverage({...session,ending,runs,latest,skipped:[]});
      assert.ok(line.includes(regular+' of '+regular+' regular slots complete. '+closeNote),line);
    }
  }
});
test('regular slots remain counted when the private ledger finishes before the session counter',()=>{
  for(const regular of [78,42])for(const loss of ['failed','skipped',null]){
    const session=endedDay(regular,loss,false);
    const last=Date.parse(session.last),first=Date.parse(session.first);
    const finished=regular-Number(!!loss);
    const runs={...session.runs,finished,failed:Number(loss==='failed')};
    const running={...session,state:'running',ending:null,ended:null,updated:session.last,runs,
      latest:{due:session.last,started:session.last,ended:null,worked:null}};
    const row=(due,kind)=>({id:runId(due+9000),kind,due:UTC(due),start:UTC(due+9000),end:UTC(due+51000),seconds:42});
    const lines=t=>[{run:t.id,kind:'run-started',at:t.start},{run:t.id,kind:'run-finished',at:t.end,seconds:t.seconds}];
    const history=Array.from({length:finished},(_,i)=>row(first+(regular-finished+i)*300000,'day'));
    const close=lines(row(last,'private'));
    for(const retained of [2,finished]){
      const tail=history.slice(-retained);
      const current=loss?running:{...running,timingHistory:{v:1,runs:tail}};
      const ledger=loss?tail.flatMap(lines).concat(close):close;
      const prior=tail.at(-1);
      const waiting={...current,state:'waiting',next:session.last,updated:prior.end,
        latest:{due:prior.due,started:prior.due,ended:prior.end,worked:true}};
      for(const snapshot of [waiting,current]){
        const report=timings([{name:'session',body:snapshot},{name:'ledger',body:{lines:ledger}}],[],last+59000);
        assert.equal(report.expected,finished);
        assert.equal(report.rows.filter(r=>r.kind==='day').length,retained);
        assert.equal(report.rows.filter(r=>r.kind==='private').length,1);
        assert.ok(!report.sessionInfo.uncertainClose);
        const host=element('section');
        timingPanel({showRunTotal:true}).paint(host,report);
        assert.ok(words(host.innerHTML).includes(finished+' of '+regular+' regular slots complete. '+closeNote));
      }
      const counted={...current,state:'waiting',updated:UTC(last+75000),runs:{...runs,finished:finished+1},
        latest:{...current.latest,ended:UTC(last+75000),worked:true}};
      assert.ok(finalCoverage(counted,ledger).includes(finished+' of '+regular+' regular slots complete. '+closeNote));
    }
  }
});
test('regular slots stay at zero when every regular slot was skipped before the private ledger arrives',()=>{
  for(const regular of [78,42]){
    const session=endedDay(regular,'skipped',false);
    const first=Date.parse(session.first),last=Date.parse(session.last);
    const skipped=Array.from({length:regular},(_,i)=>({due:UTC(first+i*300000),kind:'slept-past'})).slice(-50);
    const waiting={...session,state:'waiting',ended:null,ending:null,updated:UTC(last-1000),next:session.last,
      latest:null,skipped,runs:{due:regular+1,finished:0,failed:0,skipped:regular}};
    const lines=[{run:'close',kind:'run-started',at:UTC(last+9000)},
      {run:'close',kind:'run-finished',at:UTC(last+51000),seconds:42}];
    const read=body=>timings([{name:'session',body},{name:'ledger',body:{lines}}],[],last+59000);
    const report=read(waiting);
    assert.equal(report.expected,0);
    assert.deepEqual(report.rows.map(r=>r.kind),['private']);
    assert.ok(!report.sessionInfo.uncertainClose);
    for(const change of [{latest:undefined},{next:null},{skipped:skipped.slice(1)},
      {skipped:[...skipped.slice(1),skipped.at(-1)]},{runs:{...waiting.runs,skipped:regular-1}},
      {runs:{...waiting.runs,failed:1}}]){
      assert.ok(read({...waiting,...change}).sessionInfo.uncertainClose);
    }
  }
});
test('regular slots are unknown between the last counter update and session end without a closing outcome',()=>{
  for(const regular of [78,42]){
    const session=endedDay(regular,'failed',true);
    const waiting={...session,state:'waiting',ending:null,ended:null,updated:UTC(Date.parse(session.last)+75000)};
    delete waiting.latest;
    const line=finalCoverage(waiting);
    assert.ok(line.includes('Number of completed regular slots unknown.'),line);
  }
});
test('regular slots are unknown when a final total cannot separate the private close',()=>{
  for(const regular of [78,42]){
    const session=endedDay(regular,'failed',true);
    const last=Date.parse(session.last);
    const success=[{run:'close',kind:'run-started',at:UTC(last+1000)},
      {run:'close',kind:'run-finished',at:UTC(last+42000),seconds:41}];
    const full=Array.from({length:regular},(_,i)=>{
      const due=Date.parse(session.first)+i*300000;
      return success.map(event=>({...event,run:'day-'+i,at:UTC(due+Date.parse(event.at)-last)}));
    }).flat().concat(success);
    for(const [input,lines] of [
      [{...session,latest:null}], [{...session,latest:{...session.latest,worked:'false'}}],
      [session,success], [endedDay(regular,'skipped',true),success],
      [session,full], [endedDay(regular,'skipped',true),full],
      [{...endedDay(regular,'skipped',true),latest:endedDay(regular,'failed',false).latest}],
    ]){
      const line=finalCoverage(input,lines);
      assert.ok(line.includes('Number of completed regular slots unknown.'),line);
      assert.doesNotMatch(line,/of \d+ (regular slots complete|finished)/);
    }
    assert.ok(finalCoverage({...session,latest:null},success).includes((regular-1)+' of '+regular+' regular slots complete'));
    // Other timing panels do not show the Runs completed target.
    assert.ok(finalCoverage({...session,latest:null},[],false).includes(regular+' of '+regular+' regular slots complete'));
  }
});
test('the regular count explains the extra closing run in the total on full and early schedules',async()=>{
  for(const due of [79,43]){
    const state={runs:{finished:30,due,failed:0,skipped:0}};
    await withPage(given({state}),async page=>{
      assert.ok(words(page.root.innerHTML).includes('30 / '+due+' Runs completed'));
      assert.equal(coverage(page),'Dec 21 CT · Partial session · 30 of '+(due-1)+' regular slots complete. '+closeNote);
    })();
  }
  for(const state of [{runs:{finished:30,due:78,failed:0,skipped:0}},{last:UTC(CT('2026-12-21T16:10:00'))}]){
    await withPage(given({state}),async page=>assert.ok(!coverage(page).includes(closeNote)))();
  }
});

test('the line over Run timing gives its counts when they differ, and keeps every caution',async()=>{
  await withPage(given(),async page=>assert.equal(coverage(page),'Dec 21 CT · Partial session · 30 of 78 regular slots complete. '+closeNote))();
  await withPage(given({kept:24}),async page=>
    assert.equal(coverage(page),'Dec 21 CT · 24 shown · 24 retained of 30 finished · Partial session · 30 of 78 regular slots complete. '+closeNote+' · Partial history'))();
  await withPage(given({change:{3:{ended:{seconds:300}}}}),async page=>
    assert.equal(coverage(page),'Dec 21 CT · 29 shown · 29 retained of 30 finished · Partial session · 30 of 78 regular slots complete. '+closeNote+' · Partial history · 1 excluded from day source'))();
});

test('the counts are given while a part of the runs is chosen, and when the number of finished runs is not known',()=>{
  const row=n=>({id:'r'+n,kind:'day',start:FIRST+n*300000+12000,end:FIRST+n*300000+53000,due:FIRST+n*300000,prep:12,compute:41,total:53,exact:true});
  const rows=Array.from({length:30},(_,n)=>row(n));
  const drawn=(report,press,options={showRunTotal:true})=>{
    const host=element('section'),pressed=[];
    host.querySelectorAll=()=>[...host.innerHTML.matchAll(/<button type="button" data-rt="([^"]+)"/g)].map(([,rt])=>{
      const one=element('button');one.dataset.rt=rt;pressed.push(one);return one;});
    timingPanel(options).paint(host,report);
    if(press){const one=pressed.find(b=>b.dataset.rt===press);(one.onclick||one.listeners.click[0])({stopPropagation(){}});}
    return words(/<p class="rt-coverage">.*?<\/p>/.exec(host.innerHTML)[0]);
  };
  const partial={rows,expected:30,sessionInfo:{partial:true,regular:true}};
  assert.equal(drawn(partial).split(closeNote).length,2);
  assert.equal(drawn(partial,null,{}),'Dec 21 CT · Partial session · 30 of 78 regular slots complete');
  for(const mode of ['private','night'])assert.ok(!drawn(partial,mode).includes(closeNote));
  assert.ok(!drawn({...partial,expected:null}).includes(closeNote));
  assert.ok(!drawn({...partial,sessionInfo:{partial:false,regular:true}}).includes(closeNote));
  assert.equal(drawn({rows,expected:30}),'Dec 21 CT');
  assert.equal(drawn({rows,expected:30},'12'),'Dec 21 CT · 12 shown · 30 retained of 30 finished');
  assert.equal(drawn({rows,expected:null}),'Dec 21 CT · 30 shown · 30 retained');
  assert.equal(drawn({rows:[],expected:0}),'0 shown · 0 retained of 0 finished');
  assert.equal(drawn({rows,expected:30,unsupported:true}),'Dec 21 CT · History format unavailable');
});
