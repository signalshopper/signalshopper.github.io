# The trial request Worker

A "Request a trial" or "Talk to us" link on the site opens a form (`assets/trial-request.js`). The form
posts to this Cloudflare Worker, and the Worker mails the request to SignalShopper. The visitor never sees
the address it goes to: it is a secret of the Worker, in no file of this repo.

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

4. **Try it.** Open https://signalshopper.com/#pricing, press "Request a trial", fill it in and send. The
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
`http://localhost:8788/trial` and not to the deployed Worker.

## What keeps it from being misused

- It answers only pages on signalshopper.com (`ALLOWED_ORIGINS`).
- The form has a field no person sees. A request with that field filled in is dropped.
- Everything typed is cut to a set length and stripped of control characters before it goes in the mail.
- It can only mail the one address in `NOTIFY_TO`, whatever is posted to it.
- Optional: a limit of 5 requests a minute from one address. `wrangler.toml` says how to turn it on.
