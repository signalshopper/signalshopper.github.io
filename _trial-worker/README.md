# The request Worker

A "Request a free plan", "Request this licence" or "Talk to us" link on the site opens a form
(`assets/trial-request.js`). The form posts to this Cloudflare Worker, and the Worker mails the request to
SignalShopper. The visitor never sees the address it goes to: it is a secret of the Worker, in no file of
this repo.

## What a request for a free plan tells us

The free plan asks the most. The mail gives it in parts:

- **Who.** Name, work email, role, phone, and a page about them.
- **Their firm.** Its name, its site, the kind of firm, the assets it manages, how many are on the desk, and where.
- **What they trade.** The kinds of thing, the symbols they follow most, and how long they hold a trade.
- **How they would use the signals.** Which signals, what for, how they want to receive them, what they use today, when they would start, and how they heard of us.
- **What the request shows.** Not asked. The Worker adds these rows to every request, a paid licence's too:
  - whether the address is at a free mail service, and whether it matches the firm's site;
  - the site they came from, the first page of ours they opened, and the page the form was on, each as a path with nothing after a `?` or a `#`;
  - the browser's own line about itself (its User-Agent, cut at 160 letters), its language, the screen's size and the time zone;
  - the city, region and country, and the network, as Cloudflare sees the connection;
  - the time, in UTC.

  The form's last line names every one of these to the person. Add a row to the mail, and name it there and here.

**Who handles a request.** SignalShopper reads it. Cloudflare runs the form and carries the mail. The mailbox's provider holds the mail. The form says so. There is no database.

**What the page keeps in the browser.** One entry in the tab's session storage, `signalshopper.arrived`: the site the person came from and the first page of ours they opened. It is written on every page that loads the form's script, before any form is opened, and it goes when the tab is closed. The form sets no cookie. A privacy page should say this.

A name, a work email, a role, a firm and the kind of firm must be given. The rest may be left empty.
The lists to choose from are written twice, in `assets/trial-request.js` and in `worker.js`. Change both together.

## The order to change things in

**Deploy the Worker before the page reaches the site.** The page posts to `/request`. A Worker from before
knows only `/trial`. If the page is there first, the form still sends: it writes the new answers into the
note and posts the short request to `/trial`. Nothing typed is lost, but the mail is plainer and the note
is cut at 1,000 letters. Deployed first, the new Worker takes both the new page and a page a browser still holds.

- `worker.js`: the Worker.
- `wrangler.toml`: its settings.

This folder's name begins with an underscore so that GitHub Pages leaves it out of the site.

## Deploying (once)

From the root of this repo, with `wrangler` signed in to the Cloudflare account that holds the
signalshopper.com zone (`npx -y wrangler@3 login`):

1. **Turn on Email Routing.** In the Cloudflare dashboard, open the signalshopper.com zone, then
   Email → Email Routing, and enable it. It adds the mail records to the zone. Under Destination addresses,
   add the inbox the requests should arrive in, and click the link in the mail Cloudflare sends there.

2. **Tell the Worker that address.** It is asked for at the prompt and kept by Cloudflare:

       npx -y wrangler@3 secret put NOTIFY_TO --config _trial-worker/wrangler.toml

3. **Deploy.**

       npx -y wrangler@3 deploy --config _trial-worker/wrangler.toml

   This also makes the DNS record and certificate for `forms.signalshopper.com`, the name the form posts to.

4. **Try it.** Open https://signalshopper.com/#pricing, press "Request a free plan", fill it in and send. The
   mail arrives from `forms@signalshopper.com`, and replying to it answers the person who filled it in.

Deploy again (step 3) after any change to `worker.js` or `wrangler.toml`.

If a request does not arrive, watch the Worker while you send one:

    npx -y wrangler@3 tail --config _trial-worker/wrangler.toml

## Trying it on your own computer

Run the Worker here, writing each mail to the terminal and sending nothing:

    npx -y wrangler@3 dev --config _trial-worker/wrangler.toml --port 8788 --var DRY_RUN:1 --var ALLOWED_ORIGINS:http://localhost:8000

and, in another terminal, the site:

    python3 -m http.server 8000

Then open http://localhost:8000/#pricing. On a page served from `localhost`, the form posts to
`http://localhost:8788/request` and not to the deployed Worker.

The Worker's own checks run with `node --test tests/`.

## What keeps it from being misused

- It answers only pages on signalshopper.com (`ALLOWED_ORIGINS`).
- The form has a field no person sees. A request with that field filled in is dropped.
- Everything typed is cut to a set length and stripped of control characters before it goes in the mail.
- A choice from a list is taken only if it is on the list.
- It can only mail the one address in `NOTIFY_TO`, whatever is posted to it.
- Optional: a limit of 5 requests a minute from one address. `wrangler.toml` says how to turn it on.
