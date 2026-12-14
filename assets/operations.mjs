import {comparison,health,summary} from './operations-data.mjs';

const zone='America/Chicago';
const clock = (t,options={hour:'numeric',minute:'2-digit'}) => Number.isFinite(t) ?
  new Date(t).toLocaleString('en-US',{timeZone:zone,...options}) : '—';
const full = t => clock(t,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const precise = t => clock(t,{hour:'numeric',minute:'2-digit',second:'2-digit'});
const date = t => clock(t,{weekday:'short',month:'short',day:'numeric',year:'numeric'});
const seconds = n=>Number.isFinite(n)?Number(n.toFixed(1))+' s':'—';
const esc = text=>String(text??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const icons={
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

export function dashboard(root,refresh) {
  let data,range=24,filter='all',limit=6,selected;
  const by=id=>root.querySelector('#'+id);
  function buttonSet(items,value,group) {
    return `<div class="switch" role="group" aria-label="${group}">${items.map(([id,name])=>
      `<button type="button" data-choice="${id}" aria-pressed="${id===value}">${name}</button>`).join('')}</div>`;
  }
  function plot() {
    const runs=data.runs.filter(r=>r.state==='finished' && Number.isFinite(r.seconds)).slice(0,range).reverse();
    const {median,max}=summary(runs.map(r=>r.seconds));
    const header=`<div class="row"><h2>Engine time</h2>${buttonSet([[12,'12 runs'],[24,'24 runs'],[Infinity,'All']],range,'Chart range')}</div>`;
    if(!runs.length) return header+'<p class="empty">No completed engine timings in this report.</p>';
    const hi=Math.max(5,Math.ceil(max/4)*4), width=700, height=128;
    const x=i=>runs.length===1?width/2:width*i/(runs.length-1);
    const y=n=>height*(1-n/hi);
    const points=runs.map((r,i)=>x(i)+','+y(r.seconds));
    const pos=Math.max(0,selected==null?runs.length-1:Math.min(selected,runs.length-1));
    const axis=Array.from(new Set([0,Math.round((runs.length-1)/2),runs.length-1])).map(i=>`<span>${clock(runs[i].start)}</span>`).join('');
    return header+`<div class="plot-info"><span>Median <b>${seconds(median)}</b></span><span>Peak <b>${seconds(max)}</b></span><output id="reading"></output></div>
      <div class="chart"><div class="ticks"><span>${hi}s</span><span>${hi/2}s</span><span>0s</span></div>
        <div class="graph">
        <svg viewBox="0 0 700 128" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="wash" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#50bcff" stop-opacity=".36"/><stop offset="1" stop-color="#3287ff" stop-opacity=".01"/></linearGradient></defs>
        <path d="M0 0H700M0 64H700M0 128H700" stroke="#2b3951" stroke-dasharray="4 5"/>
        <polygon points="${x(0)},128 ${points.join(' ')} ${x(runs.length-1)},128" fill="url(#wash)"/>
        <polyline points="${points.join(' ')}" stroke="#65bcff" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/></svg>
        <i id="cursor"></i><input id="scrub" aria-label="Inspect engine duration by run" type="range" min="0" max="${runs.length-1}" value="${pos}">
        <div class="axis">${axis}</div></div></div>
        <p class="caption">${runs.length} completed runs · Engine processing only, excluding the data pull.</p>`;
  }
  function inspect() {
    if(!by('scrub'))return;
    const list=data.runs.filter(r=>r.state==='finished' && Number.isFinite(r.seconds)).slice(0,range).reverse();
    const i=Number(by('scrub').value),r=list[i],hi=Math.max(5,Math.ceil(Math.max(...list.map(r=>r.seconds))/4)*4);
    by('cursor').style.left=(list.length===1?50:100*i/(list.length-1))+'%';
    by('cursor').style.setProperty('--y',100*(1-r.seconds/hi)+'%');
    const value=clock(r.start)+' · '+seconds(r.seconds);
    by('reading').textContent=value;
    by('scrub').setAttribute('aria-valuetext',value);
  }
  function history() {
    const list=data.runs.filter(r=>filter==='all'||(filter==='issues'?['failed','unknown','skipped'].includes(r.state)||r.warnings:comparison(r,data.feed)===filter));
    return `<div class="row"><h2>Run history <small>${list.length}</small></h2>
      ${buttonSet([['all','All'],['Private','Private'],['Published','Published'],['issues','Issues']],filter,'History filter')}</div>
      <div class="columns headings"><span>Engine start</span><span>Result</span><span>Engine time</span><span>Reader feed</span><span>Finished</span></div>
      ${list.slice(0,limit).map(r=>{
        const match=comparison(r,data.feed);
        const id=String(r.start);
        return `<details class="entry" data-key="${id}">
        <summary class="columns"><span>${precise(r.start)}</span><span class="${hue[r.state]}">${label[r.state]}${r.warnings?' ⚠':''}</span><span>${seconds(r.seconds)}</span>
        <span class="${match==='Published'?'ok':match==='Private'?'blue':'muted'}">${r.state==='finished'?match:'—'}</span><span>${precise(r.end)}</span>${icon('down')}</summary>
        <div class="more">${r.state==='skipped'?'Skipped slot. The time shown is the scheduled start.':
          (r.simulated?'Simulated input · ':'')+(r.id?'Run '+esc(r.id)+' · ':'')+
          (r.pull!==undefined?'Wait and pull '+seconds(r.pull)+' · Total from '+clock(r.due)+' due time '+seconds(r.total)+'. ':
          (r.symbols?.length?esc(r.symbols.join(' · '))+' · ':'')+(r.warnings??0)+' warnings. Engine time '+seconds(r.seconds)+'. ')}
          ${match==='Private'?'The engine started after the last observed publication.':match==='Published'?'The feed identifies this engine run.':match==='Not current'?'Another run is on the feed. Earlier publication history is unavailable.':'No confirmed publication match.'}</div></details>`;
      }).join('') || '<p class="empty">No matching runs in the available history.</p>'}
      ${list.length>6?`<button id="more" class="more-btn">${limit===6?'Show all '+list.length+' runs':'Show fewer runs'}</button>`:''}
      <p class="caption">Only the current publication can be matched. Earlier publications may have been replaced.</p>`;
  }
  function paint(focus=false) {
    const active=document.activeElement;
    const target=focus&&root.contains(active)?active:null;
    const {session:s,runs,feed:f,checked,snapshot}=data;
    const latest=runs.find(r=>r.state==='finished');
    const day=data.day?.start===latest?.start?data.day:null;
    const match=comparison(latest,f);
    const matched=match==='Published';
    const ahead=match==='Private';
    const meter=s?.due?100*s.finished/s.due:0;
    const link=snapshot?'https://signalshopper.com':'';
    const status=health(data,data.local||(snapshot?checked:Date.now()));
    const symbols=Array.isArray(f?.symbols)&&f.symbols.length?f.symbols:null;
    const last=f?.approx?'around '+full(f.posted):full(f?.posted);
    const night=data.night;
    const nightAge=(snapshot?checked:Date.now())-data.nightHeartbeat;
    const nightFresh=nightAge>=-5000 && nightAge<=90000;
    const nightMatch=comparison(night,f);
    const nightStatus=!nightFresh?'Report delayed':night?.state==='finished'&&!Number.isFinite(night.end)?'Unconfirmed':label[night?.state]||'Unknown';
    const caption=snapshot?'Saved report':'Last checked';
    root.innerHTML=`<div class="title row"><div><h1>Live Operations</h1><p>${date(checked)} <span>·</span> Central time</p></div>
      <div class="controls"><div><b>${caption}</b><time>${precise(checked)}</time></div>
      <button id="refresh" aria-label="${snapshot?'Reload saved report':'Refresh status'}" title="${snapshot?'Reload saved report':'Refresh status'}">${icon('refresh')}</button>
      <a href="${link}/quantitative-signals/panel.html">Engine ${icon('arrow')}</a></div></div>
      <div class="board"><section class="panel session">
        <div class="row"><h2>${icon('pulse')} Intraday session</h2><div id="state">${badge(...status)}</div></div>
        <div class="progress"><div><strong>${s?.finished??'—'} <em>/ ${s?.due??'—'}</em></strong><p>Runs completed</p></div>
          <div class="countdown"><strong id="counter"></strong><p id="next"></p></div></div>
        <div class="meter" role="img" aria-label="${Math.round(meter)} percent complete"><i style="width:${meter}%"></i></div>
        <div class="metrics"><span>Stopped <b class="${s?.failed?'bad':''}">${s?.failed??'—'}</b></span><span>Skipped <b class="${s?.skipped?'warn':''}">${s?.skipped??'—'}</b></span>
        <span>Interval <b>${s?Number((s.every/60).toFixed(1))+' min':'—'}</b></span></div>
        <div class="note" id="machine"></div></section>
        <section class="panel chart-box" id="plot">${plot()}</section></div>
      <div class="pair"><section class="panel private">
      <div class="row"><h2>${icon('lock')} Private testing</h2>${badge(ahead?'blue':matched?'ok':'muted',ahead?'Private':matched?'On feed':'Unconfirmed')}</div>
      <h3>${ahead?'Latest result is private':matched?'Latest result is published':latest?'Publication match unknown':'Awaiting daytime report'}</h3>
      <p>${latest?'Engine finished '+full(latest.end)+(latest.simulated||day?.simulated?' · Simulated':day?' · '+day.symbols+' symbols':''): 'The nightly panel does not supply daytime history.'}</p>
      <p class="detail">${ahead&&day?.asOf?'Market data as of '+full(day.asOf)+' · Intraday calculation':ahead?'The engine started after the latest feed update.':matched?'The engine ID matches the current reader feed.':'No matching daytime result has been verified.'}</p>
      <details class="explain"><summary>What’s being tested? ${icon('down')}</summary>
        <p>SignalShopper’s scheduled engine runs test collection and computation. A completed run does not certify fresh inputs or prove delivery.</p>
        ${latest?.symbols?.length?`<p>Latest run · ${latest.symbols.length} ${latest.symbols.length===1?'symbol':'symbols'}<br>${esc(latest.symbols.join(' · '))}</p>`:''}
        ${snapshot?'<p>Separate offline tests cover the Rough Bergomi and Rough Heston fits. They have no verified live trial in this report.</p>':''}</details></section>
      <section class="panel publication">
      <div class="row"><h2>${icon('send')} Published signals</h2>${badge(f?(f.simulated?'warn':'ok'):'muted',f?(f.simulated?'Simulated':'Published'):'Unknown')}</div>
      <h3>${f?'SignalShopper forecast':'Publication unverified'}</h3>
      <p>${f?'Posted '+last:'No current feed record available to this account.'}</p>
      <p class="detail">${f?.asOf?'Market data as of '+full(f.asOf)+(symbols?' · '+symbols.length+' symbols':''):f?'The monitor reports posting time only. Market data time is unknown.':'A missing record can also mean limited access.'}</p>
      ${f?.id?`<details class="explain"><summary>Published run ${icon('down')}</summary><p>${esc(f.id)}<br>${esc(symbols?.join(' · ')||'No symbol list available.')}</p></details>`:''}
      <a class="text-link" href="${link}/quantitative-signals/live.html">Open Providers ${icon('arrow')}</a></section></div>
      <section class="panel night">
      <div class="row"><h2>${icon('time')} End of day</h2>${badge(!nightFresh?'warn':nightStatus==='Unconfirmed'?'muted':hue[night?.state]||'muted',nightStatus)}</div>
      <div class="night-data">
        <div>Weekday schedule<b>${data.weeknights?'5:00 PM CT':'Unconfirmed'}</b></div>
        <div>${night?.state==='running'?'Started':'Last result'}<b>${full(night?.state==='running'?night.start:night?.end)}</b></div>
        <div>Data as of<b>${full(night?.asOf)}</b></div>
        <div>Feed match<b>${nightMatch==='Private'?'Newer than feed':nightMatch}</b></div>
      </div>
      <p class="caption">Separate nightly calculation${night?.symbols?' · '+Number(night.symbols)+' symbols':''}${night?.simulated?' · Simulated':''} · Report ${full(data.nightHeartbeat)}${f?.approx?' · Publication time alone cannot confirm a matching run.':''}</p>
      </section>
      <section id="history" class="panel">${history()}</section>
      <footer>${snapshot?'Saved observations · Reload this file after the next project check.':'Read-only · Refreshes every 30 seconds while visible.'} Posting time does not verify a reader’s screen or inbox.</footer>`;
    inspect(); tick();
    if(target) {
      if(target.id) by(target.id)?.focus({preventScroll:true});
      else if(target.dataset.choice) root.querySelector('[data-choice="'+target.dataset.choice+'"]')?.focus({preventScroll:true});
    }
  }
  function tick() {
    if(!data || !by('counter'))return;
    const {session:s,heartbeat,checked,snapshot}=data,now=data.local||(snapshot?checked:Date.now());
    const state=health(data,now);
    const saved=data.local||snapshot;
    by('state').innerHTML=saved&&(Date.now()-now>1200000 || (s?.next && Date.now()>s.next))?badge('muted','Saved report'):badge(...state);
    const valid=Number.isFinite(s?.next)&&Number.isFinite(heartbeat)&&now-heartbeat<=90000&&heartbeat<=now+5000;
    const ahead=valid&&s.next>Date.now();
    by('counter').textContent=valid?(saved&&!ahead?clock(s.next):duration(s.next,Date.now())):s?.state==='running'?'Running':'—';
    by('next').textContent=s?.state==='ended'?'Session ended':valid?(saved&&!ahead?'Scheduled at capture':'Next run · '+clock(s.next)):'Next run unconfirmed';
    by('machine').textContent=data.local?'Private report saved '+full(data.local):!s?'Daytime report unavailable. Nightly status is shown separately.':(snapshot?'Last completion · '+precise(data.runs.find(r=>r.state==='finished')?.end):
      'Mini report · '+(Number.isFinite(heartbeat)?full(heartbeat):'Unknown'))+(s?.state==='running'?' · Computing':'');
  }
  root.addEventListener('input',e=>{if(e.target.id==='scrub'){selected=Number(e.target.value);inspect();}});
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.closest('#imports'))return;
    if(b.id==='refresh') return refresh();
    if(b.closest('#plot')) {range=Number(b.dataset.choice);selected=null;by('plot').innerHTML=plot();inspect();}
    if(b.closest('#history')) {
      if(b.id==='more')limit=limit===6?Infinity:6;
      else {filter=b.dataset.choice;limit=6;}
      by('history').innerHTML=history();
    }
    const next=b.id?by(b.id):root.querySelector('[data-choice="'+b.dataset.choice+'"]');
    next?.focus({preventScroll:true});
  });
  return {tick,show(next){
    const expanded=[...root.querySelectorAll('details[open]')].map(d=>d.dataset.key||d.parentElement.className);
    const active=document.activeElement;
    const detail=active?.closest('details');
    const restore=detail&&(detail.dataset.key||detail.parentElement.className);
    data=next; paint(true);
    for(const d of root.querySelectorAll('details')) {
      const name=d.dataset.key||d.parentElement.className;
      if(expanded.includes(name))d.open=true;
      if(restore===name)d.querySelector('summary').focus({preventScroll:true});
    }
  },clear(){data=null;root.replaceChildren();}};
}
