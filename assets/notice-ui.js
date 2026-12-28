// Map the recorded outcome without guessing what happened at the inbox.
const outcomes = {
  queued: ['Queued','Waiting for the sender. Refresh status before requesting another email.'],
  sending: ['Sending','Wait for the result before requesting another email.'],
  retry: ['Retry pending','The sender will try again. Refresh status before making another request.'],
  accepted: ['Awaiting delivery receipt','The email service accepted this request. Delivery to the receiving server is still unconfirmed.'],
  delivered: ['Delivered to mail server','Check your inbox and junk folder. The receipt confirms acceptance by your mail server only.'],
  cancelled: ['Cancelled','This request was cancelled. Check your current schedule before making another request.'],
  expired: ['Expired','The send window closed. Open My Signals to review the publication time.'],
  failed: ['Failed','Delivery was not confirmed. Check My Signals before requesting another email.'],
  bounced: ['Bounced','The mail server returned this email. Check your address and contact support before resuming.'],
  complained: ['Marked as spam','Email to this address was stopped. Contact support if the report was unintended.'],
  suppressed: ['Stopped by email service','Email to this address was stopped. Contact support to review it.']
};
export const statuses = Object.fromEntries(Object.entries(outcomes).map(([id,[title]])=>[id,title]));
export function result(row, now = Date.now()) {
  const key = Object.hasOwn(outcomes,row.status) ? row.status : 'unknown';
  const age = now - Date.parse(row.due);
  const late = key==='accepted' && age>=1800000;
  const stalled = ['queued','retry','sending'].includes(key) && age>=900000;
  const [title,detail] = outcomes[key] || ['Status unknown','Refresh status. Check your inbox before trying again.'];
  const problem = ['failed','expired','bounced','complained','suppressed','unknown'].includes(key) || late || stalled;
  return {
    key,problem,
    title: late ? 'Receipt overdue' : stalled ? 'Send status overdue' : title,
    detail: late ? 'The provider accepted this email. No delivery receipt is recorded yet. Refresh status before trying again.' :
      stalled ? 'The usual send window has passed. Refresh status before making another request.' : detail,
    operator: ['bounced','suppressed','complained'].includes(key) ? 'Keep delivery to this address stopped. Review the provider event before reinstatement.' :
      problem ? 'Compare the job times with the provider events and worker status before any retry.' : ''
  };
}
export function groupHistory(history,now=Date.now()) {
  const grouped = new Map();
  for (const row of history) {
    const outcome = result(row,now);
    const scope = row.count>1 ? 'Combined' : row.count ? 'Scheduled' : 'One-time';
    const id = scope+' '+outcome.title;
    if (!grouped.has(id)) grouped.set(id,{...outcome,scope,rows:[]});
    grouped.get(id).rows.push(row);
  }
  return [...grouped.values()].sort((a,b)=>Number(b.problem)-Number(a.problem));
}
/** A moment in the reader's own time. A reader's page gives the minute, the owners' ledger the second too. */
export function stamp(value, seconds = true) {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('en-US',{
    year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',...(seconds ? { second:'2-digit' } : {}),timeZoneName:'short'
  }) : 'Time unavailable';
}

// A one-time request on its way: four steps, each proved by what the record holds and nothing more.
const MINUTE = 60000, DAY = 86400000;
const steps = ['Requested','Sending','Service accepted','Mail server receipt'];
const settled = ['delivered','cancelled','expired','failed','bounced','complained','suppressed'];
// Under the steps, and in the announcement, each outcome says one thing: its own sentence without the part the page now
// does by itself, or that sends the reader to the page they are on. The lists of emails keep the full sentence.
const brief = {
  'Queued':'Waiting for the sender.',
  'Retry pending':'The sender will try again.',
  'Send status overdue':'The usual send window has passed.',
  'Receipt overdue':'The provider accepted this email. No delivery receipt is recorded yet.',
  'Failed':'Delivery was not confirmed.',
  'Expired':'The send window closed. Review the publication time.',
  'Status unknown':'Check your inbox before trying again.'
};
/** The same four steps between the press and the database's answer. Nothing is known to have happened yet. */
export const unconfirmed = {title:'',detail:'',steps:steps.map((label,n) => ({label,state:n ? 'later' : 'asked',at:false,time:null}))};
/** The two longest sentences of a request that goes well, for the page to keep room for. */
export const longest = ['accepted','delivered'].map(key => outcomes[key].join('. '));
/** The newest one-time request of the last 24 hours, or undefined. */
export function lastRequest(history, now = Date.now()) {
  return requests(history,now)[0];
}
function requests(history, now) {
  return history.filter(row => row.count===0 && now-Date.parse(row.due)<DAY)
    .sort((a,b) => Date.parse(b.due)-Date.parse(a.due));
}
/** When the one-time limits next allow a request: five minutes apart, three in 24 hours. 0 when they allow one now. */
export function nextRequest(history, now = Date.now()) {
  const times = requests(history,now).map(row => Date.parse(row.due));
  const at = Math.max(times.length ? times[0]+5*MINUTE : 0, times.length>2 ? times[2]+DAY : 0);
  return at>now ? at : 0;
}
/** When a request can no longer change by the sender's hand: 15 minutes after the press. 0 once its outcome is final. */
export function watchUntil(row) {
  return row && !settled.includes(row.status) ? Date.parse(row.due)+15*MINUTE : 0;
}
/** The steps of one request, with the one it is at. A step that did not happen carries the outcome's own word. */
export function progress(row, now = Date.now()) {
  const outcome = result(row,now);
  const stopped = outcome.problem || outcome.key==='cancelled';
  const at = stopped ? (outcome.key==='suppressed' ? 2 : row.accepted_at || ['bounced','complained'].includes(outcome.key) ? 3 : 1)
    : {queued:0,retry:1,sending:1,accepted:2,delivered:3}[outcome.key];
  const times = [row.due,null,row.accepted_at,row.delivered_at];
  return { ...outcome, detail: brief[outcome.title] || outcome.detail, stopped, steps: steps.map((label,n) => ({
    label: stopped && n===at ? outcome.title : label,
    state: n<at || (n===at && outcome.key==='delivered') ? 'done' : n>at ? 'later' : stopped ? 'stopped' : 'now',
    at: n===at, time: n>at || (stopped && n===at) ? null : times[n],
  })) };
}
