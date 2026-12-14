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
export function stamp(value) {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('en-US',{
    year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'
  }) : 'Time unavailable';
}
