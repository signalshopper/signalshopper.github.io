import {operatorNotice,nightIssue,statusFor,readerRecord,newest,hours,intradayState,neverBegan} from './operator-notice.mjs';
import {timingPanel,savedTimings,timingLine,matchTiming} from './run-timing.mjs';
import {comparison,health} from './operations-data.mjs';

const zone='America/Chicago';
const clock = (t,options={hour:'numeric',minute:'2-digit'}) => Number.isFinite(t) ?
  new Date(t).toLocaleString('en-US',{timeZone:zone,...options}) : '—';
const full = t => clock(t,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const precise = t => clock(t,{hour:'numeric',minute:'2-digit',second:'2-digit'});
const date = t => clock(t,{weekday:'short',month:'short',day:'numeric',year:'numeric'});
const seconds = n=>Number.isFinite(n)?Number(n.toFixed(1))+' s':'—';
const esc = text=>String(text??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const icons={
  check:'M4 12l5 5L20 6',
  pulse:'M2 12h5l3-9 4 18 3-9h5', lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  send:'M4 14v6h16v-6M12 16V3m-5 5 5-5 5 5', arrow:'M6 18 18 6M6 6h12v12',
  refresh:'M21 5v6h-6M3 19v-6h6M4 9a8 8 0 0 1 15-2l2 4M3 13l2 4a8 8 0 0 0 15-2',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  down:'m6 9 6 6 6-6', bars:'M5 20V9M12 20V4M19 20v-7'
};
const icon=name=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
const badge=(kind,text)=>`<span class="badge ${kind}">${esc(text)}</span>`;
const label={finished:'Finished',failed:'Stopped',running:'Running',unknown:'Incomplete',skipped:'Skipped'};
const hue={finished:'ok',failed:'bad',running:'blue',unknown:'muted',skipped:'warn'};
const duration = (at,now) => {
  if (!Number.isFinite(at)) return '—';
  const n=Math.ceil((at-now)/1000);
  if (n<1) return n< -60?'Overdue':'Due now';
  return [n>=3600?Math.floor(n/3600):null,Math.floor(n/60)%60,n%60].filter(x=>x!==null).map(x=>String(x).padStart(2,'0')).join(':');
};

// Publication and impact are independent. An old or absent feed match does
// not identify a fault. Only validated event summaries can name an expiry.
export function triage(r) {
  const n=r.warnings,s=r.warningSummary;
  const audit=n?warningCount(n)+' · Diagnostics':'Diagnostics';
  if(r.state==='failed')return {kind:'stopped',head:'Run stopped · Operator review',tip:'Check the last published time before using the feed.',audit};
  if(r.state==='skipped')return {kind:'review',head:'No run for this slot',tip:'Check the session log for the skip reason.',audit};
  if(r.state==='unknown')return {kind:'review',head:'Completion unconfirmed',tip:'Check for a later report before relying on this result.',audit};
  if(n&&!s)return {kind:'review',head:'Impact unknown',tip:'Share the run ID with Operations for review.',audit};
  if(s?.currentPricing) {
    const affected=[...new Map(s.affected.map(a=>[a.symbol+'|'+a.expiry,a])).values()];
    const extra=n-s.currentPricing;
    const unknown=s.other?' · '+s.other+' unclassified':'';
    const scopes=affected.map(item=>{
      const stamp=new Date(item.expiry+'T00:00:00Z');
      const fmt={month:'short',day:'numeric',timeZone:'UTC'};
      if(Number.isFinite(r.start)&&stamp.getUTCFullYear()!==new Date(r.start).getUTCFullYear())fmt.year='numeric';
      return esc(item.symbol)+' · '+stamp.toLocaleDateString('en-US',fmt);
    });
    const head=scopes.length===1?scopes[0]+' · Price unavailable':
      scopes.length+' expirations unpriced';
    return {kind:'partial',head:head+unknown,scopes:scopes.length>1?scopes:null,
      tip:'If affected, check '+(scopes.length===1?'this expiration':'these expirations')+' on the next published run.',
      audit:extra?extra+' other notice'+(extra===1?'':'s')+' · Diagnostics':'Diagnostics'};
  }
  if(s?.other)return {kind:'review',head:s.other+' unclassified · Impact unknown',tip:'Ask Operations to review this run.',audit};
  if(s?.dailyPrior)return {kind:'recency',head:'Daily history · Prior close unverified',audit:n+' notice'+(n===1?'':'s')+' · Diagnostics'};
  if(n)return {kind:'background',head:'Historical calculations only',audit:n+' background notice'+(n===1?'':'s')+' · Diagnostics'};
  if(r.state==='running')return {kind:'running',head:'Calculation in progress'};
  return {kind:'plain',head:n===0?'No warnings recorded':'Timing only · Warning details unavailable'};
}

const hasIssue=r=>['failed','unknown','skipped'].includes(r.state)||r.warnings>0;
// A finished run with nothing to report is one line in Run history: its time and its total. It says that it has
// no warning, that its total is known, and that the feed was read. Without one of these the row keeps all its lines.
export function oneLine(r,match,timing) {
  return r.state==='finished' && r.warnings===0 && !r.simulated && match!=='Unknown' && Number.isFinite(timing?.total);
}
const warningCount=n=>n+' warning'+(n===1?'':'s');
const feedNote={
  Published:'This run matches the observed feed.',
  Private:'This run started after the last observed publication.',
  'Not current':'Another run is on the feed. Earlier publication history is unavailable.',
  Unknown:'Publication is unconfirmed.'
};
const stops={
  failed:['Run stopped','No completed result is confirmed for this run.',
    'Find the first failed stage in the engine log. Check its inputs and the last successful stage.',
    'Check that a later scheduled run finishes that stage and completes.'],
  skipped:['Scheduled slot skipped','There is no new result for this slot.',
    'Check the session log at this scheduled time for the skip reason and the previous run’s finish.',
    'Confirm that the next scheduled slot starts and finishes.'],
  unknown:['Completion unknown','The report has no confirmed end for this run.',
    'Check the daytime report time and look for a finish or stop event in the engine log.',
    'Refresh status and match the result to this run. Escalate a missing report to Operations.']
};
export function groups(s) {
  if(!s)return '';
  const affected=s.affected.map(item=>esc(item.symbol)+' · '+esc(item.expiry)).join(', ');
  const items=[
    [s.currentPricing,'Current pricing',affected+' went unpriced because an estimated input was outside model limits.',
      'Check bid and ask quotes, timestamps and the model’s inputs. Keep model limits in place.'],
    [s.dailyPrior,'Daily history','Daily bars end before the run date. The prior close can be normal during trading.',
      'Compare with the last completed session. If a close is still missing after the evening refresh, check the daily source.'],
    [s.recordBound,'Historical pricing','The model held an input at its limit for past prices.',
      'Check historical inputs on the next rebuild. Ask Quant to review recurring adjustments.'],
    [s.weeklyPair,'Missing snapshots','Historical trades omit weeks without both option snapshots.',
      'Check snapshots two weeks and one day before expiry. Restore missing snapshots where authorized. Verify pairs on the next rebuild.'],
    [s.shortHistory,'Short history','Some past weeks lack enough observations to fit the forecast.',
      'Check the required lookback and archive coverage. Verify fewer exclusions after the next rebuild or document the limit.'],
    [s.other,'Unclassified','The effect of these warnings is unknown.',
      'Find the warnings by run ID in the engine log and identify the affected checks.']
  ];
  return `<div class="cause-head" aria-hidden="true"><span>Warnings</span><span>Impact</span><span>Operator checks</span></div>
    <ul class="causes">${items.filter(([n])=>n).map(([n,name,impact,check])=>
    `<li><strong><span>${n}</span> ${name}</strong><div>${impact}</div><div><b>Operator</b> ${check}</div></li>`).join('')}</ul>`;
}
export function details(r,match,data) {
  const checked=matchTiming(data.timing,r);
  const timing=checked?timingLine(checked)+(checked.exact?'':' · Compute from whole-second clocks')+
    (Number.isFinite(checked.posted)?' · Posted '+precise(checked.posted)+' CT · '+seconds(checked.toPost)+' from due':''):
    r.state==='finished'?'Timing unverified':'';
  const run=r.id?'Run <code>'+esc(r.id)+'</code>':(r.state==='skipped'?'Scheduled ':'Started ')+full(r.start)+' CT';
  const meta=[r.simulated?'Simulated input':'',run,r.state==='skipped'?'':timing,Number.isFinite(r.end)?'Ended '+precise(r.end):''].filter(Boolean).join(' · ');
  const feed=r.state==='finished'?feedNote[match]:'';
  const symbols=r.symbols?.length?'Completed symbols · '+esc(r.symbols.join(' · ')):'';
  if(!hasIssue(r))return `<div class="more">${meta}. ${r.state==='finished'&&r.warnings===0?'No warnings recorded. ':''}${feed}<br>${symbols}</div>`;
  const stop=stops[r.state],s=r.warningSummary;
  const title=[stop?.[0],r.warnings?warningCount(r.warnings):''].filter(Boolean).join(' · ');
  const problem=[stop?.[1],feed,r.warnings&&!s?'The report omits the cause and impact of these warnings.':''].filter(Boolean).join(' ');
  const operator=[stop?.[2],r.warnings&&!s?'Find this run in the engine log by ID and time. Identify each warning and check the affected outputs.':''].filter(Boolean).join(' ');
  const verify=[stop?.[3],s?.currentPricing?'Only a validated price for the same symbol and expiration on a newer published grid confirms recovery. Check for a repeat refusal. This row stays in history.':r.warnings?'Confirm the same checks pass for these symbols on a later run. This row keeps its original warnings.':''].filter(Boolean).join(' ');
  const warned=r.warningSymbols?.length?'Symbols with warnings · '+esc(r.warningSymbols.join(', '))+(r.unnamed?' · '+warningCount(r.unnamed)+' without a symbol':''):'';
  const saved=data.local||data.snapshot;
  const href=(data.snapshot?'https://signalshopper.com':'')+'/quantitative-signals/panel.html?machine=mac-mini-day';
  const user=match==='Not current'?'Read the latest published run for current coverage.':triage(r).kind==='recency'?'Compare the prior daily bar with the last completed session.':triage(r).kind==='background'?'Review these checks when comparing historical results or daily coverage.':stop?'Check the feed timestamp before using the last published result.':
    s?.currentPricing?'A blank price is unavailable. Never count it as zero. Use a priced expiration or wait.':
    'Check the feed time and symbol coverage in Providers. Copy the run ID and share it with Operations for review.';
  return `<div class="more remedy">
    <h3 class="${r.state==='failed'?'bad':'muted'}">${title}</h3>
    <p>${problem}</p>
    ${warned?'<p class="affected">'+warned+'</p>':''}
    ${groups(s)}
    <dl><dt>You</dt><dd>${user}</dd>
    ${operator?'<dt>Operator</dt><dd>'+operator+'</dd>':''}
    <dt>Verify</dt><dd>${verify}</dd></dl>
    <div class="run-meta">${meta}</div>
    ${symbols&&(!warned||r.warningSymbols.length!==r.symbols.length||!r.symbols.every(x=>r.warningSymbols.includes(x)))?'<p class="completed">'+symbols+'</p>':''}
    <div class="remedy-actions">
    ${r.id?'<button type="button" data-copy>Copy run ID</button>':''}
    <a href="${href}" data-check>Current daytime diagnostics ↗</a>
    ${!stop?'<a href="'+(data.snapshot?'https://signalshopper.com':'')+'/quantitative-signals/live.html" data-feed>Open Providers ↗</a>':''}
    <span role="status"></span></div>
    ${saved?'<p>Saved report. Current diagnostics may show a different run.</p>':''}
  </div>`;
}

// The notice and the session's badge, as the Engine page's cards work them out: by the exchange's
// calendar (`data.market`, the panel's market.json). With no calendar both are as they were.
export function noticeOf(data,now){
  return operatorNotice(data,now,hours(data.market,data.session,now));
}
export function sessionBadge(data,now){
  return intradayState(health(data,now),hours(data.market,data.session,now));
}

// What the page shows from the moment access is known until the first report is drawn. They
// are the words the page opens with (operations.html), so no line is new.
// The line over Run history: that the daytime report is old, or what the session's clock says.
// The clock is read as the notice reads it, so an earlier day's session is not called overdue
// with the market shut. In market hours one that ended is, as the notice calls it.
export function historyContext(data,now){
  const s=data.session,when=hours(data.market,s,now),state=sessionBadge(data,now);
  const stale=[data.heartbeat,data.historyHeartbeat].some(t=>!Number.isFinite(t)||now-t>90000||t>now+5000);
  const quiet=when.shut && !when.going;
  const reason=!quiet && (s?.state==='waiting' && now-s.next>60000 || neverBegan(health(data,now),when))?'Run overdue':state[1];
  const overdue=['Run delayed','Run overdue','Session unknown','Schedule unknown','Session stopped'].includes(reason);
  return {mark:stale||overdue,words:stale?'Daytime report delayed or unavailable. Status reflects the last observation.':
    overdue?reason+' · Check the intraday session before relying on this report.':''};
}

export const WAITING='<p role="status">Checking Engine access…</p>';

export function dashboard(root,refresh) {
  const chart=timingPanel({showRunTotal:true});
  let data,filter='all',limit=6;
  const announce=statusFor(root);
  let lastNote,lastBox;
  const by=id=>root.querySelector('#'+id);
  function buttonSet(items,value,group) {
    return `<div class="switch" role="group" aria-label="${group}">${items.map(([id,name])=>
      `<button type="button" data-choice="${id}" aria-pressed="${id===value}">${name}</button>`).join('')}</div>`;
  }
  function history() {
    const rows=data.runs.map(r=>({r,match:comparison(r,data.feed),impact:triage(r)}));
    const list=rows.filter(({impact,match})=>{
      if(filter==='all')return true;
      if(filter==='issues')return ['stopped','partial','review','recency'].includes(impact.kind);
      if(filter==='background')return impact.kind==='background';
      return match===filter;
    });
    const saved=data.local||data.snapshot;
    return `<div class="row"><h2>Run history <small>${list.length}</small></h2>
      ${buttonSet([['all','All'],['issues','Issues'],['background','Background'],['Published','Published'],['Private','Private']],filter,'History filter')}</div>
      ${!saved&&data.timing?.prior?'<a class="text-link" id="prior-link" href="#historical-trends" style="min-height:44px">Historical trends ↑</a>':''}
      <p class="history-note" id="history-note" ${saved?'':'hidden'}>${saved?'Saved report · Status at capture only.':''}</p>
      ${filter==='issues'&&!data.feed?'<p class="history-note warn">Feed unconfirmed. Check the latest publication time before relying on these results.</p>':''}
      ${filter==='issues'?'<p class="history-note">Includes stops, gaps, pricing exceptions and unverified checks.</p>':''}
      ${list.slice(0,limit).map(({r,match,impact})=>{
        const id=r.id?'run-'+r.id:r.state+'-'+r.start;
        const published=match==='Published';
        const finished=r.state==='finished';
        const outcome=finished?match==='Unknown'?'Feed unconfirmed':match:label[r.state];
        const tone=finished?published?'ok':match==='Private'?'blue':'muted':hue[r.state];
        const focused=published||r===data.runs[0]&&match!=='Not current';
        const older=match==='Not current';
        const hint=!older&&focused&&impact.tip;
        const heading=older&&impact.kind==='partial'?
          impact.head.replace('Price unavailable','Unpriced in this run').replace('expirations unpriced','expirations unpriced in this run'):impact.head;
        const scopes=impact.scopes;
        const scope=scopes?`<span class="scope">${scopes.slice(0,3).join(' / ')}${scopes.length>3?
          '<span class="scope-more"> · Show all '+scopes.length+'</span><span class="scope-rest"> / '+scopes.slice(3).join(' / ')+'</span>':''}</span>`:'';
        const timing=matchTiming(data.timing,r);
        // What leaves sight is still read out, and is in the opened run.
        if(oneLine(r,match,timing))return `<details class="entry ${impact.kind}${focused?' featured':''}" data-key="${esc(id)}">
          <summary class="run-line clean">
            <span class="outcome"><b class="${older?'op-sr':tone}">${published?icon('check'):''}${outcome}${published?'<span class="at-check">at check</span>':''}</b>
              <span>${precise(r.start)}<span class="op-sr"> · Finished</span></span>
              <span class="rt-run"><span class="op-sr">${timingLine(timing,['prep','compute'])} · </span>${timingLine(timing,['total'])}</span></span>
            <span class="op-sr">${heading}</span>
            <span class="drill"><span class="op-sr">Run details</span>${icon('down')}</span>
          </summary>${details(r,match,data)}</details>`;
        const showTime=r.state==='skipped'?'Scheduled ':'';
        return `<details class="entry ${impact.kind}${focused?' featured':''}" data-key="${esc(id)}">
          <summary class="run-line">
            <span class="outcome"><b class="${tone}">${published?icon('check'):''}${outcome}${published?'<span class="at-check">at check</span>':''}</b>
              <span>${r.simulated?'Simulated · ':''}${showTime}${precise(r.start)}${finished?' · Finished':''}</span>
              ${finished?'<span class="rt-run">'+timingLine(timing)+'</span>':''}</span>
            <span class="effect"><strong>${heading}</strong>${scope}${hint?'<span>'+hint+'</span>':''}</span>
            <span class="drill"><span>${impact.audit||'Run details'}</span>${icon('down')}</span>
          </summary>${details(r,match,data)}</details>`;
      }).join('') || `<p class="empty">${rows.length?'No matching runs in this report.':'Run history unavailable. Check when the daytime report last arrived.'}</p>`}
      ${list.length>6?`<button id="more" class="more-btn">${limit===6?'Show all '+list.length+' runs':'Show fewer runs'}</button>`:''}
      <p class="caption">Times are engine starts in Central time. Each finding applies only to that run. Only the latest feed can be matched.</p>`;
  }
  function paint(focus=false) {
    const timingFocus=chart.capture(by('plot'));
    const active=document.activeElement;
    const target=focus&&root.contains(active)?active:null;
    const {session:s,runs,feed:f,checked,snapshot}=data;
    const latest=newest(data);
    const saved=data.local||snapshot;
    const observed=saved?f:readerRecord(f,Date.now());
    const day=!data.local && data.day?.start===latest?.start && data.day?.id===latest?.id?data.day:null;
    const matched=!saved && !observed?.simulated && !day?.simulated && (!day||day.asOf===observed?.asOf) &&
      comparison(latest,observed)==='Published';
    const meter=s?.due?100*s.finished/s.due:0;
    const link=snapshot?'https://signalshopper.com':'';
    const status=health(data,data.local||(snapshot?checked:Date.now()));
    const symbols=Array.isArray(f?.symbols)&&f.symbols.length?f.symbols:null;
    const last=f?.approx?'around '+full(f.posted):full(f?.posted);
    const night=data.night;
    const nightMatch=comparison(night,observed);
    const nightStatus=label[night?.state]||'Unknown';
    const caption=snapshot?'Saved report':'Last checked';
    root.innerHTML=`<div class="title row"><div><h1>Live Operations</h1><p>${date(checked)} <span>·</span> Central time</p></div>
      <div class="controls"><div><b>${caption}</b><time>${precise(checked)}</time></div>
      <button id="refresh" aria-label="${snapshot?'Reload saved report':'Refresh status'}" title="${snapshot?'Reload saved report':'Refresh status'}">${icon('refresh')}</button>
      <a href="${link}/quantitative-signals/panel.html">Engine ${icon('arrow')}</a></div></div>
      <div id="op-notice"></div>
      <div class="board"><section class="panel session">
        <div class="row"><h2>${icon('pulse')} Intraday session</h2><div id="state">${badge(...status)}</div></div>
        <div class="progress"><div><strong>${s?.finished??'—'} <em>/ ${s?.due??'—'}</em></strong><p>Runs completed</p></div>
          <div class="countdown"><strong id="counter"></strong><p id="next"></p></div></div>
        <div class="meter" role="img" aria-label="${Math.round(meter)} percent complete"><i style="width:${meter}%"></i></div>
        <div class="metrics"><span>Stopped <b class="${s?.failed?'bad':''}">${s?.failed??'—'}</b></span><span>Skipped <b class="${s?.skipped?'warn':''}">${s?.skipped??'—'}</b></span>
        <span>Interval <b>${s?Number((s.every/60).toFixed(1))+' min':'—'}</b></span></div>
        <div class="note" id="machine"></div><p id="session-check" class="detail" hidden></p></section>
        <section class="panel chart-box" id="plot"></section></div>
      <div class="pair"><section class="panel private">
      <div class="row"><h2>${icon('lock')} Intraday calculation</h2>${badge(latest?.state==='failed'?'bad':latest?.state==='skipped'?'warn':'muted',label[latest?.state]||'Unknown')}</div>
      <h3>${latest?full(latest.end??latest.start):'Awaiting daytime report'}</h3>
      <p>${latest?.simulated||day?.simulated?'Simulated':matched?'Run ID matches the reader feed':saved?'Saved calculation report':latest?.state==='finished'?'No verified match to the latest posting':'Check Run history for details.'}</p>
      <p class="detail">${day?.asOf?'Market data as of '+full(day.asOf)+(Number.isFinite(day.symbols)?' · '+day.symbols+' symbols':''):'A finish alone does not confirm publication.'}</p>
      <details class="explain"><summary>What’s being tested? ${icon('down')}</summary>
        <p>SignalShopper’s scheduled engine runs test collection and computation. A completed run does not certify fresh inputs or prove delivery.</p>
        ${latest?.symbols?.length?`<p>Latest run · ${latest.symbols.length} ${latest.symbols.length===1?'symbol':'symbols'}<br>${esc(latest.symbols.join(' · '))}</p>`:''}
        ${snapshot?'<p>Separate offline tests cover the fits of two of our models. They have no verified live trial in this report.</p>':''}</details></section>
      <section class="panel publication">
      <div class="row"><h2>${icon('send')} Reader feed</h2>${badge(!observed||observed.simulated?'warn':'muted',!observed?'Unverified':observed.simulated?'Simulated':observed.approx?'Estimate':'Last posting')}</div>
      <h3>${observed?'Posted '+last:'Publication unverified'}</h3>
      <p>${observed?.asOf?'Market data as of '+full(observed.asOf)+(symbols?' · '+symbols.length+' symbols':''):observed?'The monitor reports posting time only. Market data time is unknown.':'Check the feed record and posting time. Access can limit what appears here.'}</p>
      ${observed?.id?`<details class="explain"><summary>Published run ${icon('down')}</summary><p>${esc(observed.id)}<br>${esc(symbols?.join(' · ')||'No symbol list available.')}</p></details>`:''}
      <a class="text-link" href="${link}/quantitative-signals/live.html">Open Providers ${icon('arrow')}</a></section></div>
      <section class="panel night">
      <div class="row"><h2>${icon('time')} End of day</h2><span id="op-night">${badge('muted',nightStatus)}</span></div>
      <div class="night-data">
        <div>Weekday schedule<b>${data.weeknights?'5:00 PM CT':'Unconfirmed'}</b></div>
        <div>${night?.state==='running'?'Started':'Last result'}<b>${full(night?.state==='running'?night.start:night?.end)}</b></div>
        <div>Data as of<b>${full(night?.asOf)}</b></div>
        <div>Feed match<b>${night?.simulated?'Simulated':nightMatch==='Private'?'Newer than feed':nightMatch}</b></div>
      </div>
      <p class="caption">Separate nightly calculation${night?.symbols?' · '+Number(night.symbols)+' symbols':''}${night?.simulated?' · Simulated':''} · Report ${full(data.nightHeartbeat)}${f?.approx?' · Publication time alone cannot confirm a matching run.':''}</p>
      ${night?.state==='failed'?`<p class="detail">The nightly run stopped. Check the last feed time. Operators should review the failed stage in <a class="text-link" href="${link}/quantitative-signals/panel.html">Nightly diagnostics ↗</a> and confirm the next scheduled run finishes.</p>`:''}
      </section>
      <section id="history" class="panel">${history()}</section>
      <footer>${snapshot?'Saved observations · Reload this file after the next project check.':'Read-only · Refreshes every 30 seconds while visible.'} Posting time does not verify a reader’s screen or inbox.</footer>`;
    chart.paint(by('plot'),data.timing,timingFocus);
    tick();
    if(target) {
      if(target.id) by(target.id)?.focus({preventScroll:true});
      else if(target.dataset.choice) root.querySelector('[data-choice="'+target.dataset.choice+'"]')?.focus({preventScroll:true});
    }
  }
  function tick() {
    if(!data || !by('counter'))return;
    if(data.timing?.prior)chart.expire(by('plot'),data.timing);
    if(data.timing?.priorExpired||data.timing?.priorInvalid)by('prior-link')?.remove();
    const {session:s,heartbeat,checked,snapshot}=data,now=data.local||(snapshot?checked:Date.now());
    // A saved report is read as it was captured. A live one goes by the calendar, as the Engine page's card does.
    const state=data.local||snapshot?health(data,now):sessionBadge(data,now);
    const box=by('op-notice'),noteHtml=noticeOf(data,now);
    if(lastNote!==noteHtml || box!==lastBox){
      const open=box.firstElementChild?.open,held=box.contains(document.activeElement);
      box.innerHTML=lastNote=noteHtml;lastBox=box;
      if(open && box.firstElementChild)box.firstElementChild.open=true;
      if(held)(box.querySelector('summary')||by('refresh')).focus({preventScroll:true});
      announce();
    }
    const issue=nightIssue(data,now);
    const nightBadge=badge(data.night?.state==='failed'?'bad':issue?'warn':'muted',
      issue==='Nightly report delayed'?'Report delayed':issue==='Nightly result unconfirmed'?'Unconfirmed':label[data.night?.state]||'Unknown');
    if(by('op-night').innerHTML!==nightBadge)by('op-night').innerHTML=nightBadge;
    const saved=data.local||snapshot;
    by('state').innerHTML=saved&&(Date.now()-now>1200000 || (s?.next && Date.now()>s.next))?badge('muted','Saved report'):badge(state[0]==='ok'&&noteHtml?'muted':state[0],state[1]);
    const valid=Number.isFinite(s?.next)&&Number.isFinite(heartbeat)&&now-heartbeat<=90000&&heartbeat<=now+5000;
    const ahead=valid&&s.next>Date.now();
    by('counter').textContent=valid?(saved&&!ahead?clock(s.next):duration(s.next,Date.now())):s?.state==='running'?'Running':'—';
    by('next').textContent=s?.state==='ended'?'Session ended':valid?(saved&&!ahead?'Scheduled at capture':'Next run · '+clock(s.next)):'Next run unconfirmed';
    const advice=saved?'':{
      'Check session':'Open Issues in Run history. Match any gaps to the session log and check the next scheduled result.',
      'Session stopped':'Check the stop reason in the session log and confirm the next scheduled session reports progress.',
      'Report delayed':'Check the last report time before relying on this view. Operators should verify the daytime relay and confirm a newer report.',
      'Report unavailable':'Verify daytime reporting with Operations and refresh to check for a new report.',
      'Session unknown':'Check the daytime session record with Operations. Refresh to verify the schedule and run totals.',
      'Schedule unknown':'Ask Operations to check the schedule. Confirm the next run time appears on refresh.',
      'Run delayed':'Check the active stage in daytime diagnostics. Verify the run reaches a finish or stop event.',
      'Run overdue':'Check daytime diagnostics for the scheduled start. Verify a new start or a recorded skip.'
    }[state[1]]||'';
    const historyNote=by('history-note');
    if(saved)by('history').classList.add('as-observed');
    if(historyNote&&!saved) {
      const {mark,words:context}=historyContext(data,now);
      by('history').classList.toggle('as-observed',mark);
      if(historyNote.textContent!==context){historyNote.textContent=context;historyNote.hidden=!context;}
    }
    const note=by('session-check');
    if(note.textContent!==advice){note.textContent=advice;note.hidden=!advice;}
    by('machine').textContent=data.local?'Private report saved '+full(data.local):!s?'Daytime report unavailable. Nightly status is shown separately.':(snapshot?'Last completion · '+precise(data.runs.find(r=>r.state==='finished')?.end):
      'Mini report · '+(Number.isFinite(heartbeat)?full(heartbeat):'Unknown'))+(s?.state==='running'?' · Computing':'');
  }
  root.addEventListener('click',e=>{
    if(e.target.closest('#prior-link')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){
      chart.showHistory(by('plot'),data.timing);
      return;
    }
    const b=e.target.closest('button');if(!b||b.closest('#imports'))return;
    if(b.hasAttribute('data-copy')) {
      const entry=b.closest('.entry'),status=b.parentElement.querySelector('[role=status]');
      const id=entry.querySelector('code').textContent;
      const manual=()=>{status.textContent='Select and copy the run ID above.';};
      try {navigator.clipboard.writeText(id).then(()=>{status.textContent='Run ID copied.';},manual);}
      catch {manual();}
      return;
    }
    if(b.id==='refresh') return refresh();
    if(b.closest('#plot'))return;
    if(b.closest('#history')) {
      if(b.id==='more')limit=limit===6?Infinity:6;
      else {filter=b.dataset.choice;limit=6;}
      by('history').innerHTML=history();tick();
    }
    const next=b.id?by(b.id):root.querySelector('[data-choice="'+b.dataset.choice+'"]');
    next?.focus({preventScroll:true});
  });
  return {tick,show(next){
    const expanded=[...root.querySelectorAll('details[open]')].map(d=>d.dataset.key||d.parentElement.className);
    const active=document.activeElement;
    const detail=active?.closest('details');
    const restore=detail&&(detail.dataset.key||detail.parentElement.className);
    const focusKey=['[data-copy]','[data-check]','[data-feed]'].find(key=>active?.matches(key))||'summary';
    const jump=!data&&location.hash==='#historical-trends';
    data=next.local||next.snapshot?{...next,timing:savedTimings(next)}:next; paint(true);
    if(jump)chart.showHistory(by('plot'),data.timing);
    for(const d of root.querySelectorAll('details')) {
      const name=d.dataset.key||d.parentElement.className;
      if(expanded.includes(name))d.open=true;
      if(restore===name)(d.querySelector(focusKey)||d.querySelector('summary')).focus({preventScroll:true});
    }
  },clear(){chart.reset();data=null;lastBox=lastNote=null;root.replaceChildren();announce();},
  // Reading has begun and nothing is drawn yet: say so, and leave a report or a message alone.
  waiting(){if(!data && !root.firstElementChild)root.innerHTML=WAITING;}};
}
