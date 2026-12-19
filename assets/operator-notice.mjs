// Presentation only. A calculation, an observation and a reader posting are
// independent facts. This interface has no evidence of publisher stops or sends.
import {health,stamp} from './operations-data.mjs';
import {sessionOn,wallDay} from '../signals/src/panel/market.mjs';
const finite=Number.isFinite;
const late=(at,now)=>!finite(at)||at>now+5000||now-at>90000;
const zones={CT:'America/Chicago',UTC:'UTC'};
const clocks=new Map();
function when(at,zone,exact=false) {
  if(!finite(at))return 'Unknown';
  const key=zone+exact;
  if(!clocks.has(key))clocks.set(key,new Intl.DateTimeFormat('en-US',{
    timeZone:zones[zone],month:'short',day:'numeric',hour:'numeric',minute:'2-digit',
    ...(exact?{year:'numeric',second:'2-digit'}:{})
  }));
  return clocks.get(key).format(at)+' '+zone;
}

export function readerRecord(feed,now){
  return feed?.id && !feed.approx && typeof feed.simulated==='boolean' &&
    finite(feed.posted) && finite(feed.asOf) && feed.posted<=now+5000 &&
    feed.asOf<=Math.min(now,feed.posted)+5000 ? feed:null;
}

// A local status is usable only if the session acknowledges this exact run.
export function dayResult(dayRows,session,now){
  const get=(rows,name)=>rows.find(r=>r?.name===name)?.body;
  const shown=get(dayRows,'session')?.shown;
  const raw=get(dayRows,'status')?.run;
  const same=shown?.run && typeof raw?.id==='string' && raw.id===shown.run && raw?.state==='finished' &&
    stamp(shown.asOf)===stamp(raw.asOf) && stamp(shown.finished)===stamp(raw.finished);
  const day=session && same && stamp(raw.started)>=session.started && stamp(raw.finished)>=stamp(raw.started) &&
    typeof raw.madeUp==='boolean' && stamp(raw.asOf)<=stamp(raw.finished)+5000 && stamp(raw.finished)<=now+5000 ?
    {id:raw.id,start:stamp(raw.started),end:stamp(raw.finished),asOf:stamp(raw.asOf),state:'finished',simulated:raw.madeUp}:null;
  const dayHeartbeat=Math.min(...['session','status'].map(name=>stamp(dayRows.find(r=>r?.name===name)?.sent_at)));
  return {day,dayHeartbeat};
}

export function newest(report){
  if(report.local||report.snapshot)return report.runs?.[0];
  const latest=report.runs?.[0],day=report.day;
  if(!latest || day?.start>latest.start)return day;
  return latest;
}

export function nightIssue(report,now){
  const n=report.night;
  if(n?.state==='failed')return 'Nightly run stopped';
  if(late(report.nightHeartbeat,now))return 'Nightly report delayed';
  if(!n || !finite(n.start) || n.start>now+5000 ||
     (n.state==='finished' && (!finite(n.end)||n.end<n.start||n.end>now+5000||
       !finite(n.asOf)||n.asOf>n.end+5000)))return 'Nightly result unconfirmed';
  return '';
}

// What the exchange's calendar says of `now`, for the Engine page's cards and for Live
// Operations: one rule for both, so the two pages never say different things of one hour.
//   known     the calendar is on hand and reaches today
//   market    today's session by the calendar, or null on a day the exchange is shut
//   previous  the daytime session on hand began on an earlier Central day
//   shut      known, and now is outside the market's hours (five minutes are left after the
//             close, for the closing pull)
//   going     today's own session, not yet ended: its last run is due after the close
//   during    inside the hours, from five minutes after the open: undefined when not known,
//             so the notice then guesses from the session, as it did
//   unbegun   inside the hours by the calendar, from the open, and the session on hand is an
//             earlier day's and has ended: no session of today has begun
export function hours(calendar,session,now){
  const date=wallDay(now,'America/Chicago');
  const known=Boolean(calendar && calendar.through>=date);
  const market=known?sessionOn(calendar,date):null;
  const inside=from=>Boolean(market && now>=+market.opens+from && now<=+market.closes+300000);
  const previous=Boolean(session && wallDay(session.started,'America/Chicago')!==date);
  return {known,market,previous,going:Boolean(session && !previous && session.state!=='ended'),
    shut:known && !inside(0),during:known?inside(300000):undefined,
    unbegun:inside(0) && previous && session.state==='ended'};
}

// The owner's rule of 19 December 2026: in market hours, on a trading day by the calendar, the
// notice stays amber when no daytime session began that day. An earlier day's session that still
// waits says so by its old clock, "Run overdue". One that ended has no clock, and said nothing:
// of itself it is whole, or it ended on a day the exchange was shut. Its machine heard from, it
// is said in the same words, since the same thing is true: the machine is up, the market is open
// and no session of today has begun. Not heard from, the report is what is missing, and that
// line stands. A session that stopped says so itself. `state` is `health`'s.
const UNHEARD=['Report unavailable','Report delayed','Session unknown'];
export function neverBegan(state,when){
  return Boolean(when?.unbegun) && state[1]!=='Session stopped' && !UNHEARD.includes(state[1]);
}

// Live Operations' badge, quiet exactly when the notice is: the market shut, and no session of
// today still going. Then it takes the Intraday card's two labels. A stopped session is always
// said. In market hours, and with no calendar, the badge is the session's state as it was: a
// session of an earlier day whose clock is overdue is then the one sign that today's never began.
// An earlier day's session that ended has no such clock, and its own state would be green or
// grey: it is amber, in the same words (`neverBegan`). One already amber keeps its own words.
export function intradayState(state,when){
  if(neverBegan(state,when) && state[0]!=='warn')return ['warn','Run overdue'];
  if(state[1]==='Session stopped' || !when.shut || when.going)return state;
  if(!when.market)return ['muted','Market closed'];
  if(when.previous)return ['muted','Previous session'];
  return state;
}

// `shut` and `previous` are `hours` above, from a page that holds the exchange's calendar.
// Outside market hours nothing is late (the owner's standing choice, 17 December 2026). So when
// the market is shut, no intraday report, history or run is called delayed, overdue or unknown,
// unless today's own session is still going: its last run is due after the close, and that run
// can be late. What a session itself says always stays: a stopped session, a failed run, gaps.
// In market hours, and with no calendar, a session of an earlier day still raises one line,
// since this page cannot tell a day with no session planned from a session that never began.
// Not heard from, the line is that its report is delayed, and its old clock adds nothing.
// Heard from, the line is what its clock says, overdue or delayed or unknown: the machine is
// up and no session of today has begun. One that ended has no clock, and is said to be overdue
// all the same (`neverBegan`).
// A page with no calendar hands in none of these, and the notice is as it was.
export function operatorNotice(report,now,{utc=false,during,shut=false,previous=false,unbegun=false}={}){
  if(report.local||report.snapshot)return '';
  const zone=utc?'UTC':'CT',at=t=>when(t,zone),exact=t=>when(t,zone,true);
  const {session:s,day,historyHeartbeat}=report;
  const feed=readerRecord(report.feed,now),run=newest(report);
  const [tone,state]=health(report,now);
  const closed=state==='Market closed';
  const behind=(during??(s && s.state!=='ended')) && feed && now-feed.asOf>600000;
  const night=nightIssue(report,now);
  const issues=[],steps=new Set();
  let serious=false;
  function add(title,step,critical=false){
    issues.push(title);steps.add(step);serious||=critical;
  }
  const relay='Verify the daytime report time and refresh.';
  const verify='Check the observation time before using the forecast.';
  const history='Review the latest run in Run history.';
  const stamp=at(run?.end??run?.start);
  const current=run?.state==='finished';
  const failed=run?.state==='failed';
  const expected=s?.state==='running' && run?.state==='running';
  const same=day && day.id===run?.id && day.end===run?.end;
  const simulated=run?.simulated || (same && day.simulated);
  const newer=current && (!feed || run.end>feed.posted+5000 ||
    (run.id!==feed.id && run.end>feed.posted));
  const mismatch=current && feed && feed.id===run.id &&
    (run.end>feed.posted+5000 || run.simulated!==feed.simulated ||
      (same && (day.asOf!==feed.asOf || day.simulated!==feed.simulated)));
  if(failed)add('Intraday calculation stopped · '+stamp,history,true);
  else if(run?.state==='skipped')add('Intraday run skipped · '+stamp,history);
  else if(run?.state==='unknown' || (run?.state==='running'&&!expected))
    add('Intraday result unknown · '+stamp,history);
  else if(current && simulated)add('Simulated calculation · '+stamp,verify);
  else if(newer||mismatch)
    add('Calculation finished · '+stamp+' · Publication unconfirmed',verify);
  else if(s?.finished && !run && !closed)add('Intraday result unconfirmed',relay);

  if(!feed && !newer)add('Reader feed unverified',verify);
  if(feed?.simulated)add('Simulated reader feed','Check for a market forecast before use.');
  else if(behind)add('Reader feed over 10 min behind',verify);
  if(['broke','told'].includes(s?.ending))
    add('Session stopped','Check the session log before the next run.',true);
  const going=s && !previous && s.state!=='ended';
  if(!closed && !(shut && !going)){
    const unheard=UNHEARD.includes(state);
    if(unheard)add('Intraday · '+state,relay);
    else if(late(historyHeartbeat,now) && !(run===day && day && !late(report.dayHeartbeat,now)))
      add('Intraday history unverified',relay);
    const delay=s?.state==='waiting' && now-s.next>60000?'Run overdue':
      s?.state==='running' && now-s.updated>Math.max(600,s.every*2)*1000?'Run delayed':state;
    if(!(previous && unheard) && ['Schedule unknown','Run delayed','Run overdue'].includes(delay))
      add(delay,'Check the daytime schedule and latest start.');
  }
  if(neverBegan([tone,state],{unbegun}))add('Run overdue','Check the daytime schedule and latest start.');
  if(!closed){
    // Counts persist after recovery. Keep them in the session card and history.
    if(state==='Check session' && !failed && run?.state!=='skipped' &&
        (!current || !feed || feed.id!==run.id || mismatch) && !expected)
      add('Session gaps',history);
  }
  if(night)add(night,'Check end-of-day diagnostics.',report.night?.state==='failed');
  if(night==='Nightly run stopped'&&late(report.nightHeartbeat,now))issues.push('Nightly report delayed');
  if(!issues.length)return '';
  const last=!feed?'No verified forecast time.':feed.simulated?'Simulation as of '+at(feed.asOf)+'.':
    'Last confirmed forecast as of '+at(feed.asOf)+'.';
  const action=[...steps].slice(0,2).join(' ');
  const extra=[...steps].slice(2).join(' ');
  const recovery=extra?[extra]:[];
  if(newer||mismatch||!feed||behind||simulated||feed?.simulated)recovery.push(
    'Compare the run ID and observation time with the reader feed after refresh. A calculation alone cannot confirm posting or delivery.');
  if(steps.has(history)||steps.has(relay)||tone==='bad')recovery.push(
    'Verify a fresh session report and the next completed run. Check the session log for missing events.');
  if(night)recovery.push('Verify the nightly report time and the next successful finish separately.');
  return '<details class="op-note '+(serious?'op-stop':'')+'" data-open="operator" data-key="operator">'+
    '<summary><strong>'+issues.join(' · ')+'</strong><span>'+last+' '+action+'</span></summary>'+
    '<p>Intraday finish · '+exact(current?run.end:null)+
    (same?'<br>Intraday observation · '+exact(day.asOf):'')+'<br>Feed observation · '+exact(feed?.asOf)+
    '<br>Feed posting · '+exact(feed?.posted)+'<br>Intraday report · '+exact(report.heartbeat)+
    '<br>Nightly report · '+exact(report.nightHeartbeat)+'</p><p>'+recovery.join(' ')+'</p></details>';
}

// Persistent across paint calls. Clocks and diagnostic text are deliberately
// outside the live region. Clearing access also clears the last announcement.
export function statusFor(root){
  const live=document.createElement('span');
  live.className='op-sr';
  live.setAttribute('role','status');
  live.setAttribute('aria-atomic','true');
  root.before(live);
  return ()=>{
    const next=[...root.querySelectorAll('.op-note summary')].map(x=>
      [...x.children].map(c=>c.textContent).join('. ')).join(' ');
    if(live.textContent!==next)live.textContent=next;
  };
}
