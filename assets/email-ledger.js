export const statuses = {queued:'Queued',sending:'Sending',retry:'Will retry',accepted:'Accepted by email service',
  delivered:'Delivered to mail server',expired:'Expired',cancelled:'Cancelled',failed:'Failed',bounced:'Bounced',
  complained:'Marked as spam',suppressed:'Stopped by email service'};
const el=(tag,cls,...content)=>{
  const n=document.createElement(tag);
  n.className=cls;
  n.append(...content);
  return n;
};
const date=value=>new Date(value).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'});
function action(label,fn){
  const b=el('button','',label);
  b.type='button';
  b.onclick=fn;
  return b;
}
function entry(row) {
  const kind=row.count>1 ? 'Combined · '+row.count : row.count ? 'Scheduled' : 'One-time';
  const subject=row.message?.subject || (row.attempts?'Content unavailable':'Awaiting preparation');
  const stamp=row.accepted_at ? 'Accepted ' + date(row.accepted_at) : 'Due '+date(row.due);
  const brief=el('summary','mail-row',
    el('span','mail-identity',el('b','',subject),el('small','',kind+' · '+row.account)),
    el('span','mail-clock',stamp),
    el('span','mail-pill '+row.status,statuses[row.status]||'Unknown'));
  const facts=el('dl','mail-facts');
  for(const [name,value] of [['Due',date(row.due)],['Attempts',String(row.attempts)],
    ['Prepared',row.prepared_at&&date(row.prepared_at)],['Provider accepted',row.accepted_at&&date(row.accepted_at)],
    ['Delivery receipt recorded',row.delivered_at&&date(row.delivered_at)],
    ['Last outcome',row.result_at&&date(row.result_at)],['Job reference',row.id]]) {
    if(value)facts.append(el('div','',el('dt','',name),el('dd','',value)));
  }
  const detail=el('div','mail-detail',facts);
  if(row.message) {
    detail.append(el('article','mail-copy',el('small','',row.reconstructed?'Reconstructed from pilot template':'Archived message'),
      el('h3','',subject),el('pre','',row.message.text)));
    // The archived HTML is data, never executable DOM.
    if(row.message.html)detail.append(el('details','mail-source',el('summary','','HTML source'),el('pre','',row.message.html)));
  } else detail.append(el('p','',row.attempts?'No message snapshot is available for this job.':'No email has been prepared.'));
  if(row.note)detail.prepend(el('p','',row.note));
  return el('details','mail-record',brief,detail);
}

export function ledger(read) {
  const section=el('details','mail-ledger');
  const filter=el('select','');
  filter.setAttribute('aria-label','Delivery status');
  filter.add(new Option('All statuses',''));
  for(const [key,title] of Object.entries(statuses))filter.add(new Option(title,key));
  const refresh=action('Refresh ledger',()=>load());
  const note=el('p','mail-note');
  note.setAttribute('role','status');
  const list=el('div','mail-list');
  const more=action('Load older emails',()=>load(cursor));
  more.hidden=true;
  let version=0,cursor;
  function clear(){
    version++;
    cursor=null;
    list.replaceChildren();
    note.textContent='';
    more.hidden=true;
  }
  async function load(after){
    if(!after)clear();
    const stamp=++version;
    note.textContent='Checking delivery records…';
    more.hidden=true;
    try{
      const rows=await read({status:filter.value,...after});
      if(stamp!==version || !section.isConnected || !section.open)return;
      list.append(...rows.map(entry));
      note.textContent=list.childElementCount ? list.childElementCount+' shown · newest due first · local time' : 'No matching emails.';
      if(rows.length===25){
        cursor={before:rows.at(-1).due,cursor:rows.at(-1).id};
        more.hidden=false;
      }
    }catch{
      if(stamp!==version)return;
      clear();
      note.textContent='Records unavailable. Check owner access and try again.';
    }
  }
  section.ontoggle=()=>section.open?load():clear();
  filter.onchange=()=>load();
  section.append(el('summary','','Delivery ledger · Owners only'),
    el('p','mail-note','Signal emails for all accounts · Up to 35 days. Acceptance means the provider took the message. Delivery confirms the receiving mail server accepted it. Inbox placement and opens are unknown.'),
    el('div','mail-tools',filter,refresh),note,list,more);
  return section;
}
