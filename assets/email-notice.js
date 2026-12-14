// Only the cadence crosses into email. Keep selections, quotes, account details and tracking out.
const home = 'https://signalshopper.com/quantitative-signals/';
const copy = {
  once: ['Your link to My Signals', 'Here’s the link you requested.', 'Sign in to see the latest published update. This one-time request doesn’t change your email schedule.'],
  morning: ['Your morning update from SignalShopper', 'Your morning check-in', 'Open My Signals to review the latest published figures. Check the date on the page to see which session they cover.'],
  evening: ['The evening update is ready · SignalShopper', 'The evening update is ready', 'New closing figures are available. Sign in to review the latest session in My Signals.'],
  combined: ['Your combined update from SignalShopper', 'Your updates in one place', 'We grouped the reminders you scheduled for this time into one email. Sign in to review your signals together.']
};
export function notice(kind) {
  if (!Object.hasOwn(copy,kind)) throw new Error('Unknown delivery format');
  const [subject,title,detail] = copy[kind];
  const why = kind==='once' ? 'You requested this email from My Signals.' : 'You chose this schedule in My Signals.';
  const manage = 'To change your schedule or unsubscribe, open Email updates in My Signals.';
  const text = [title,detail,'Open My Signals\n'+home,why+' '+manage].join('\n\n');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f2f5f8;font-family:Arial,sans-serif;color:#172a42">
<div style="display:none;max-height:0;overflow:hidden">${detail}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:20px 10px">
<div style="max-width:510px;text-align:left;background:white;border-radius:14px;overflow:hidden;border:1px solid #dae4eb">
<div style="padding:19px 24px;background:#102d43;color:white;font-size:19px;font-weight:bold">Signal<span style="color:#7ae1c9">Shopper</span></div>
<div style="padding:24px"><h1 style="font-size:25px;line-height:1.24;margin:0 0 14px">${title}</h1>
<p style="font-size:16px;line-height:1.55;margin:0 0 22px">${detail}</p>
<a href="${home}" style="display:inline-block;background:#07685c;color:white;font-weight:bold;text-decoration:none;padding:14px 19px;border-radius:7px">Open My Signals &#8594;</a>
<p style="font-size:13px;line-height:1.55;color:#506478;border-top:1px solid #dce5ec;padding-top:18px;margin:26px 0 0">${why} ${manage}</p>
</div></div></td></tr></table></body></html>`;
  return {subject,text,html};
}
