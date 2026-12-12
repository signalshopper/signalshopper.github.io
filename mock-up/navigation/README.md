# Moving between the site's pages: the map, the proposal, the mock-up and the plan

Written 11 December 2026, from the site's `main` at `6eed22a`. Nothing here is on the live site. This folder is for looking at and is not to be merged into `main`.

- To look: open `index.html` in this folder in a browser. It works straight from the file.
- The yellow striped bar at the top is the mock-up's own. It flips between signed out, signed in, and signed in and on the Engine's list.
- Screenshots of each page in each state are in `shots/`.
- No sign-in, no request to the sign-in service, no real data. Every figure and the account's address are made up, and marked so.

## 1. The map of what is there

Every page on `main`. The open pull request on the site (number 26, `claude/live-signals-from-database`) adds no page. It changes `assets/account.js`, one line of `sign-in.html`, and files under `signals/`.

"Who may see it" is about what the page shows. Every file can be fetched by anyone.

| Address | What it is for | Who may see it | Ways in | Ways out | Header and footer |
|---|---|---|---|---|---|
| `/` | The front page | Everyone | The brand on the sign-in page. "← SignalShopper" on My Signals, Live Signals, Symbols, Signal Store, Host, the game, the qualitative pages. | Its own sections. Live Signals. Host signals (in the menu only from 1280px, and in the footer). Sign in. Signal Store. My Signals and the qualitative pages, each by an icon with no words. The game, by the rook. | Its own header. Under 768px the menu is hidden and there is no button to open it. A full footer, where eight links go nowhere. |
| `/sign-in.html` | Signing in | Everyone | The front page's header, and nowhere else. | The brand. "Contact us". Signed in: Live Signals, the front page, Sign out. | The brand alone. No footer. |
| `/quantitative-signals/index.html` | My Signals: sample cards and delivery times | Everyone. Nothing on it belongs to an account yet. | The tabs. An icon on the front page. | "← Back to SignalShopper". The tabs. Live Signals. The API documentation. | A heading of its own, then the four tabs. No footer. No account entry. |
| `/quantitative-signals/live.html` | Live Signals | Everyone. A desk's notes show to that desk. After pull request 26, the house provider's signals come from the database for a signed-in person. | The front page's menu and footer. The tabs. Host, the game, the provider API, the sign-in page. | "← SignalShopper". The tabs. Symbols. The "Plug in" box: Host, the provider API. | The four tabs in one line. A one-line footer. No account entry. |
| `/quantitative-signals/symbol.html` | Symbols: one symbol, every view | As Live Signals | The tabs. "All views" on Live Signals. | "← SignalShopper". The tabs. | As Live Signals. |
| `/quantitative-signals/store.html` | Signal Store | Everyone | The tabs. The front page. | "← Back to SignalShopper". The tabs. The agreement. A trial request. Live Signals. | As My Signals. |
| `/quantitative-signals/signals-agreement.html` | The signals agreement | Everyone | Signal Store only. | Back to Signal Store. A link to `/privacy.html`, which does not exist. | A heading of its own. No footer. |
| `/quantitative-signals/api-documentation.html` | Reading signals by API | Everyone | My Signals only. | Back to My Signals. Host. The provider API. | A heading of its own. No footer. |
| `/quantitative-signals/panel.html` | The Engine: the engine machine's control panel | People on the control panel's list. Anyone else sees a sign-in form, or a line saying the account is not let in. | An "Engine" link in the front page's header, drawn only for a person on the list. No other page has it. | None. | Neither. A strip with the account's address and "Sign out". |
| `/host/` | Host your signals, for providers | Everyone | The front page (menu from 1280px, footer). Live Signals' "Plug in" box. The API documentation. | "← SignalShopper". Live Signals. The provider API. | A short header of its own. No footer. |
| `/signals/docs/` | The provider API | Everyone | Host. Live Signals' "Plug in" box. The API documentation. | "← Live Signals". Host. | A side list of its own. No way to the front page. |
| `/game/` | Beat the model | Everyone | The rook on the front page. | "← SignalShopper". Live Signals. | As Host. |
| `/qualitative-signals/` | The message archive | Everyone | An icon on the front page. | Back to the front page. The word map. One message. | A back link. No footer. |
| `/qualitative-signals/wordmap.html` | The word map | Everyone | The message archive. | Back to the front page. The archive. | As the archive. |
| `/qualitative-signals/messages/…` | One message | Everyone | The message archive. | Back to the archive. | A back link. |
| `/assets/favicon.ico.html`, `/public/index.html` | Leftovers: a favicon tool and an empty React template | Everyone | None. | None. | Neither. |

### Dead ends

1. **The Engine page.** No link leaves it, in any of its three states. "Sign out" reloads the same page as a sign-in form, still with no way out.
2. **The provider API** (`/signals/docs/`). It leads to Live Signals and to Host, never to the front page.
3. **The signals agreement.** One way back, and one link to a privacy page that does not exist.
4. **The API documentation.** One way back, to My Signals.
5. **The front page on a phone.** Under 768px the menu is hidden with no button to open it. Live Signals is reached from the footer alone.
6. **The two leftover pages.** Nothing leads in or out.

### Reached only by typing the address

- The Engine page, from every page but the front page. A person on the list who is on Live Signals has no link to it. A person not on the list is never shown one.
- The sign-in page, from every page but the front page.
- The two leftover pages.
- My Signals and the qualitative pages have no worded link on the front page, only an icon.

### Where a signed-in person is not told so, or cannot sign out

- **Every page but the front page.** Only the front page's header shows the account and "Sign out". My Signals, Live Signals, Symbols, Signal Store, Host, the provider API and the game show nothing.
- **Live Signals and Symbols.** The one sign of being signed in is inside the box of a desk's notes, which has a sign-in form of its own and a "Sign out" of its own.
- **Three sign-in forms.** The sign-in page, the notes box, and the Engine page each have one. Only the sign-in page brings a person back to where they were.
- **No account page.** The nearest thing is the sign-in page when visited already signed in.
- **The Engine page.** Its "Sign out" leaves the person on a sign-in form with no way to the rest of the site.

### Headers and footers

There are seven different tops: the front page's, the sign-in page's, the four tabs (written out in four files, in two styles), Host's and the game's, the provider API's side list, the plain back links, and the Engine's strip. Only the front page has a real footer. None of this is shared: each page carries its own copy.

## 2. The proposal

One header on every page, the Engine page included. The brand is the way home. Written once.

### What it holds

Left to right: the brand, the links, the account.

| Visitor | Links | At the right |
|---|---|---|
| Signed out | Live Signals, Symbols, Signal Store, Host signals | "Sign in", and a "Start free trial" button |
| Signed in | My Signals, Live Signals, Symbols, Signal Store, Host signals | A button with the account's address. It opens a short menu: who is signed in, Account, Sign out. |
| Signed in and on the Engine's list | The same, then Engine, set a little apart | The same |

- The link for the page a person is on is marked, as the tabs mark it today.
- The Engine link is not in any page's HTML. The script adds it after the database says the person is on the list, as `assets/account.js` does today. Signed in is not let in: a signed-in person not on the list never sees the link, and the Engine page itself still tells them so.
- The four tabs go. They are the header's links now.
- The front page's own sections (Signal types, For professionals, Signal samples, Pricing) are places on one page, so they move to a slim row under the header, on the front page alone.

### On a phone

Under 1024px the bar holds the brand, then "Sign in" for a visitor or the account's letter for a signed-in person, then a "Menu" button. The menu opens under the bar: the links one to a line, then the account (who is signed in, Account, Sign out) or the trial button. Nothing is hidden with no way to reach it, which is the fault on the front page today.

### Where a person lands

- **After signing in:** back on the page they were on, as today. From the front page, or with nowhere to go back to: My Signals.
- **After signing out:** they stay on a page anyone may read, and the header redraws. From a page for signed-in people (the account, the Engine) they land on the front page.
- **The Engine page, signed out:** it sends the person to the one sign-in page and brings them back. Its own sign-in form goes.
- **One sign-in form.** The notes box's "Sign in" leads to the sign-in page too.

### How it is built, once

Two files, loaded by every page:

- `/assets/site-header.css`: the look. Every rule starts with `.site-header`, so a page's own styles for `header`, `a` and `button` do not reach in. This matters on the Engine page, whose stylesheet styles every `header`.
- `/assets/site-header.js`: one list of links, the three kinds of visitor, the menu. It asks who is signed in the way `assets/account.js` does (`desk.who()`, `desk.panelRole()`), and takes over that file's job.

A page writes one element and two tags:

    <link rel="stylesheet" href="/assets/site-header.css">
    <header class="site-header" data-site-header data-current="live" data-slim>
      <a class="sh-brand" href="/">SignalShopper</a>
    </header>
    <script type="module" src="/assets/site-header.js"></script>

The brand is written in the page, so there is a way home even if the script does not run. `data-current` says which link to mark. `data-slim` asks for the lower header (46px, against 64px) on the working pages: Live Signals, Symbols and the Engine. A page sets its own width and side space with two CSS variables. The mock-up's `site-header.css` is that stylesheet as it would ship. Its `site-header.js` differs only where its first comment says.

### The Engine page

- The header goes above the panel, slim, as wide as the panel. The panel's own code and stylesheet do not change.
- The strip under the old top goes. Its address and "Sign out" are in the header's account. Its one line, when the machine was last heard from, sits in the header's row from 1280px, and on a line of its own under the bar below that.
- So the page gives up 46px for the header and gets back the strip's 38px and 8px of the space above the panel's heading. On a wide screen the panel starts where it does today, to within a pixel.
- Live Signals does lose room: about 40px on a screen wider than 1180px, where today the tabs and the controls share one line. Narrower than that, nothing is lost.

### The choices that are the owner's

| Choice | Recommended | The other way |
|---|---|---|
| The links and their order | My Signals first, for signed-in people only. Then Live Signals, Symbols, Signal Store, Host signals. | The same five for everyone, in the tabs' order of today. Simpler, but a visitor is offered "My Signals". |
| Where Engine sits | In the header, last, set apart. It is one press from every page. | In the account's menu. The header is then the same width for everyone, and Engine is two presses away. |
| The account | A small account page, reached from the account's menu, which also holds Sign out. | No account page. The menu holds the address and Sign out alone. |
| The front page's own sections | A slim row under the header, on the front page alone. | Out of the top altogether. They stay in the footer. |
| Landing after signing in from the front page | My Signals. Until the refreshed My Signals is live, Live Signals. | Back on the front page, as today. |
| "Start free trial" | Shown to a visitor. Gone once signed in. | Shown to everyone. |

## 3. The mock-up

| File | What it is |
|---|---|
| `index.html` | The front page |
| `live.html` | Live Signals, with stand-in views and made-up numbers |
| `account.html` | The account page, which is new |
| `engine.html` | The Engine page, in its three states |
| `other.html` | A stand-in for the pages not drawn (My Signals, Symbols, Signal Store, Host signals), to show the header on them |
| `site-header.css`, `site-header.js` | The proposed header |
| `mock-up.css`, `mock-up.js` | The switch and the made-up marks. Nothing in these would go to the site. |
| `shots/` | Screenshots at 1440px and at 375px wide, and two at 1024px |

It uses the site's own stylesheets by their place in the repository (`signals/src/page.css`, `signals/src/panel/panel.css`) and the site's logo. The front page's look is written out by hand, because the real page gets it from Tailwind's script, which the mock-up does not load. The one thing fetched from outside is the Inter font, as on the real pages. Without it the text falls back to the system's font.

In the mock-up, "Sign in" and "Sign out" flip the switch and show the landing rule in a line in the yellow bar. The real ones go to the sign-in page and to the sign-in service.

## 4. The plan for the real change

Small pull requests on the site's repository, in this order. Each is safe to merge alone. None is started.

Pull request 26 is open on the site and touches `assets/account.js`, `sign-in.html` and `signals/`. Everything under `signals/` is replaced whole by each install from the workspace repository, so a change there is made in the workspace, not by hand in the site.

| # | What | Files | Clashes with pull request 26 |
|---|---|---|---|
| 1 | The header's two files. No page loads them yet. | `assets/site-header.css`, `assets/site-header.js` (new) | No file in common. It needs `panelRole()` in `signals/src/desk.js`, which 26 brings. So it goes after 26, or carries the fallback that `assets/account.js` has today. |
| 2 | The front page takes the header. Its sections move to the slim row. The phone gets its menu. | `index.html` | None. `index.html` then stops loading `assets/account.js`, which 26 edits. That file is left in place and deleted in step 6. |
| 3 | My Signals, Live Signals, Symbols and Signal Store take the header. The tabs go. | `quantitative-signals/index.html`, `live.html`, `symbol.html`, `store.html` | None with 26. It does clash with the refreshed My Signals mock-up, which rewrites `quantitative-signals/index.html` and has an Engine tab of its own. Whichever lands second takes the header and drops that tab. |
| 4 | The Engine page takes the header. Its own sign-in form and strip go. | `quantitative-signals/panel.html` in the site. `src/panel-live.js` in the workspace, which installs as `signals/src/panel-live.js`. | 26 does not change `panel-live.js`. But it is under `signals/`, so the change is a workspace pull request first, then an install. |
| 5 | The account page, and the landing rules. | `account.html`, `assets/account-page.js` (new). `sign-in.html`, `assets/sign-in.js`. | Yes: 26 edits one line of `sign-in.html`. Do this after 26 is merged. |
| 6 | The rest of the pages take the header. The broken privacy link is mended or removed. The old account script and the two leftover pages go. | `host/index.html`, `game/index.html`, `quantitative-signals/api-documentation.html`, `quantitative-signals/signals-agreement.html`, `qualitative-signals/index.html`, `qualitative-signals/wordmap.html`. `docs/index.html` in the workspace, which installs as `signals/docs/index.html`. Deleted: `assets/account.js`, `assets/favicon.ico.html`, `public/index.html`. | Yes: 26 edits `assets/account.js`, which this deletes. Do this after 26 is merged. |
| 7 | One sign-in form. The notes box's "Sign in" leads to the sign-in page, and a page is told when a person signs in or out, so the header and the notes box agree without a reload. | `src/signal-desk-notes.js` and `src/desk.js` in the workspace. | Yes: 26 brings a newer `signals/src/desk.js` from the workspace. This is a workspace pull request on top of that copy, then an install. |

## What was not checked

- A real sign-in, the real database's answer for the Engine's list, and the Google round trip. The mock-up asks no service anything.
- Real phones and Safari. The 375px pictures are from Chrome, drawing each page in a frame 375px wide.
- The real panel inside the header. The Engine page in the mock-up is the panel's own stylesheet with hand-written, made-up contents, not the panel's code.
- The real views on Live Signals. The mock-up draws stand-ins.
- The Tailwind script's base styles against the header. The header's stylesheet sets what it needs itself, but the two have not been loaded together.
- Reading by a screen reader, and keyboard use beyond Escape closing the menus.
- A local branch named `claude/my-signals-refresh` was said to hold an uncommitted My Signals mock-up in the site's checkout. That checkout has no such branch and no uncommitted change. The mock-up found is in the workspace repository, at `signalshopper-frontend/deliveries/mockup/my-signals.html`. It was read, not changed.
