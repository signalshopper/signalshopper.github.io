# The whole app, named for what each page holds: a mock-up

Written 12 December 2026. Nothing here is on the live site. This folder is for looking at and is not to be merged into `main`.

- To look: open `my.html` in this folder in a browser. It works straight from the file.
- The yellow striped bar at the top is the mock-up's own. It flips between signed out, signed in, and signed in and on the Engine's list. It also flips the first link's name between "My Signals" and "Watchlist".
- Pictures of each page are in `shots/`, at 1440px and at 375px wide.
- No sign-in, no request to any service, no real data. Every symbol, provider and figure is made up, and marked so.

## The fault this answers

My Signals, Live Signals and Symbols show the same views, cut three ways. No name says which cut it is.

| Page today | What it is | Why the name misleads |
|---|---|---|
| My Signals | A grid of sample cards, one for each kind of signal | Nothing on it belongs to the reader but the watch list |
| Live Signals | One provider, everything it publishes | "Live" is not what sets it apart |
| Symbols | One symbol, every provider's view of it | The clearest of the three |
| Signal Store | Licences, and a few signals with previews | It has the same heading as My Signals |

## The shape

Providers publish signals about symbols. Each page is named for one of those things, and says in one line what it holds.

| Link | The question it answers | What is on it | Today |
|---|---|---|---|
| My Signals (or Watchlist) | What is new on what I follow, and what is sent to me? | The watch list, with the latest from every provider on each symbol. My deliveries. API access. | `/quantitative-signals/index.html` |
| Symbols | What does everyone say about this symbol? | One symbol, a part of the page for each provider that covers it | `/quantitative-signals/symbol.html`, as it is |
| Providers | What does this provider publish? | The providers in a row. For the chosen one: who it is, what it covers, its views across every symbol, then its views of one symbol. | `/quantitative-signals/live.html`, renamed |
| Store | What can I get, and how? | The licences. Then every kind of signal: the ones live now, and the ones not built yet. | `/quantitative-signals/store.html`, with the sample cards of My Signals |
| For providers | How do I publish here? | Hosting a feed, checking it, getting listed, the provider API | `/host/`, renamed from "Host signals" |
| Engine | | The house engine's panel | Unchanged: last, set apart, for people on its list alone |

Three rules hold it together:

1. A symbol's name, wherever it shows, leads to that symbol's page.
2. A provider's name, wherever it shows, leads to that provider's page.
3. Every page shows its name and one line saying what it holds. Today two pages share a heading and two show none.

"Deliver" on any view adds it to the reader's deliveries, which are listed on My Signals.

## What differs from what was said or agreed before

- **The shape of My Signals agreed on 11 December.** Its watch list, its deliveries and its API access stay. Three of its parts move to the page named for them: "By symbol" is the Symbols page, "Across every symbol" is on Providers, and "Not built yet" is in the Store. This is the one place where the mock-up changes something already agreed.
- **The first link's name.** The sketch said "Watchlist". The agreed page also holds deliveries, so "My Signals" fits once the page is the reader's own. The switch shows both.
- **"For providers" is one link, not a menu.** The page it leads to already leads on to the provider API.
- **Engine is not under "For providers".** It is the house's own panel, not a thing for providers, so it stays where the owner put it.

## The choices that are the owner's

| Choice | Recommended | The other way |
|---|---|---|
| The first link's name | My Signals | Watchlist |
| The parts of the agreed My Signals that repeat other pages | Move them, as drawn | Keep them on My Signals as well. The page is longer, and shows the same views as Symbols and Providers. |
| Live Signals' name | Providers | Keep "Live Signals" |
| "Host signals" | For providers | Keep "Host signals" |
| The sample cards | In the Store, as its catalogue | Stay on My Signals |

## The files

| File | What it is |
|---|---|
| `my.html` | My Signals, signed out and signed in |
| `symbols.html` | Symbols |
| `providers.html` | Providers |
| `store.html` | Store |
| `other.html` | A stand-in for the pages not drawn: the front page, For providers, Engine, Account |
| `shape.js`, `shape.css` | The switch, the made-up figures and the pages' look. Nothing in these would go to the site. |
| `shots/` | The pictures |

The header is the one in `../navigation/`, drawn with this proposal's links. `../navigation/site-header.js` gained a door for that, which the real script does not have.

## What was checked

- Each page at 1440px and at 375px, in Chrome: no error thrown, nothing fails to load, and no page is wider than its screen.
- The header's links for each visitor. Signed out: Symbols, Providers, Store, For providers. Signed in: My Signals first. On the Engine's list: Engine last.
- Signing in on My Signals turns the invitation into the page. The name switch changes the link, the heading and the title. A symbol's link opens that symbol with the choices kept.
- The earlier mock-up in `../navigation/` still draws its own links.

## What was not checked

- Anything real: a sign-in, a provider's feed, a delivery. The views are rows of made-up bars.
- Real phones, Safari, a screen reader, keyboard use.
- The licences' words. They are short stand-ins, not the Store's own text.
- How long the real Providers page is with ten providers in the row.
