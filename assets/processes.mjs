import {operatorNotice,nightIssue,dayResult} from './operator-notice.mjs';
import {engineData,feedData,health,nightData,stamp} from './operations-data.mjs';
import {nextRun,sessionOn,wallDay} from '../signals/src/panel/market.mjs';

const CT='America/Chicago';
const clean=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const finite=Number.isFinite;
const time=(t,zone,date=true)=>finite(t)?new Date(t).toLocaleString('en-US',{
  timeZone:zone,...(date?{month:'short',day:'numeric'}:{}),hour:'numeric',minute:'2-digit'
}):'Unknown';

export function match(run,feed){
  if(!run?.id || !feed?.id || !finite(run.end) || !finite(run.asOf) ||
      run.state!=='finished' || !finite(feed.posted))return 'Unknown';
  if(run.id===feed.id)return run.asOf===feed.asOf && run.end<=feed.posted+5000 &&
    run.simulated===feed.simulated && typeof run.simulated==='boolean' ? 'On feed':'Unconfirmed';
  return run.end>feed.posted+5000?'Newer than feed':'Different run';
}

export function processes(dayRows,nightRows,posted,now){
  const {session,heartbeat,runs,historyHeartbeat}=engineData(dayRows,now);
  const {night,nightHeartbeat}=nightData(nightRows);
  const get=(rows,name)=>rows.find(r=>r?.name===name)?.body;
  const {day,dayHeartbeat}=dayResult(dayRows,session,now);
  if(night)night.simulated=get(nightRows,'status')?.run?.madeUp;
  const feed=feedData(posted,now);
  return {session,heartbeat,day,dayHeartbeat,runs,historyHeartbeat,night,nightHeartbeat,
    feed:feed && feed.asOf<=Math.min(now,feed.posted)+5000?feed:null,
    schedule:get(nightRows,'schedule')};
}

export function cards(report,now,calendar,utc=false) {
  const {session:s,day,night,nightHeartbeat,feed,schedule}=report;
  const zone=utc?'UTC':CT;
  const at=t=>time(t,zone);
  const date=wallDay(now,CT);
  const known=calendar && calendar.through>=date;
  const market=known?sessionOn(calendar,date):null;
  const [tone,state]=health(report,now);
  const next=nextRun(schedule,now);
  const stale=!finite(nightHeartbeat)||now-nightHeartbeat>90000||nightHeartbeat>now+5000;
  const yesterday=s && wallDay(s.started,CT)!==date;
  const closed=known && !market;
  const uncertain=nightIssue(report,now);
  const nstate=night?.state==='failed'?'Failed':stale?'Report delayed':uncertain?'Unconfirmed':({failed:'Failed',finished:'Finished',running:'Computing'})[night?.state]||'Unknown';
  const label=state==='Session stopped'?state:closed?'Market closed':yesterday?'Previous session':s?state:'Awaiting relay';
  const dnext=closed||yesterday?'—':!s?'Unknown':s.state==='ended'?'Session ended':
    !finite(s.next)?'Unknown':at(s.next)+(market && s.next>market.closes?' · Closing pull':'');
  const item=(name,value)=>'<div><dt>'+name+'</dt><dd>'+clean(value)+'</dd></div>';
  const card=(name,icon,badge,color,run,when,summary)=>`<section class="process-card">
    <div class="process-top"><h2><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>${name}</h2>
    <span class="process-tag ${color}">${clean(badge)}</span></div>
    <dl>${item('Last finish',at(run?.end))}${item('Data as of',at(run?.asOf))}${item('Next run',when)}</dl>
    <div class="process-note"><span>${clean(summary)}</span><b>${clean(run?.simulated?'Simulated':run===night&&uncertain?'Unconfirmed':report.approx && run?.start>report.approx+60000?'Newer than feed':match(run,feed))}</b></div></section>`;
  const stats=s?`${s.finished} of ${s.due} finished · ${s.failed} failed · ${s.skipped} skipped`:'Daytime session data unavailable';
  const during=market && now>=+market.opens+300000 && now<=+market.closes+300000;
  // The market's hours by the calendar, with five minutes after the close for the closing pull.
  // Outside them the notice calls nothing intraday late. An unknown calendar silences nothing.
  // On a day the exchange is shut `during` is said as false, and not left for the notice to
  // guess from a session that still reads "waiting": the reader feed is not behind on a Saturday.
  const shut=Boolean(known && !(market && now>=+market.opens && now<=+market.closes+300000));
  const delayed=during && feed && now-feed.asOf>600000;
  const text=report.approx?'Posted around '+at(report.approx)+' · Market time unverified':
    !feed?'No visible publication record':feed.simulated?'Simulated data':
    'Data as of '+at(feed.asOf)+' · Published '+at(feed.posted);
  return `<div class="processes nums" aria-label="Calculation schedules">
    <div class="process-top"><span class="eyebrow">Processes · ${utc?'UTC':'Central time'}${known?' · '+(!market?'Market closed':now<market.opens?'Before open':now>market.closes?'After close':'Market open'):''}</span>
    <a href="/quantitative-signals/operations.html">Run history ↗</a></div>
    ${operatorNotice(report,now,{utc,during:known?Boolean(during):undefined,shut,previous:Boolean(yesterday)})}
    <div class="process-grid">
    ${card('Intraday'+(s?.every===300?' · 5 min':''),'M2 12h5l3-9 4 18 3-9h5',label,tone==='bad'?'stopped':closed||yesterday||tone==='muted'||tone==='ok'?'none':tone,day,dnext,stats)}
    ${card('End of day','M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z',nstate,night?.state==='failed'?'stopped':uncertain?'watch':'none',night,next?at(stamp(next.at)):'Unknown',next?.every||'Schedule unavailable')}
    </div><div class="reader-result"><strong>Reader feed</strong><span>${clean(text)}</span>${delayed?'<b class="watch">Over 10 min behind</b>':''}</div>
    <h2 class="process-section">End-of-day diagnostics</h2></div>`;
}
