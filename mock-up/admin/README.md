# Mock-up: an admin screen

A drawing of a page where the owner sees everyone who has an account, decides what each person can see, and keeps the licences firms have bought. It is for looking at and clicking. Nothing here is on the site, and nothing here would go to the site as it is.

Open `index.html`. Every person, firm, address, date and change is made up. Nothing is sent anywhere, and what you change lasts until the page is reloaded.

## What it is for

Anyone can make an account. Some of those people are the team, who should see and use everything without paying. The page lets the owner give them that, and see at a glance who can see what, and why.

## The screens

| Screen | What it holds |
|---|---|
| People | Everyone with an account or an invitation: how they sign in, their role, their firm's licence, what they can see now and why, and when they were last seen. Filters, a search box, "Add people", and a way to give one role to several people at once. |
| One person | Opens beside the list, or over it on a phone. The role is chosen from a short list that says what each role opens. A guest gets an end date. A note goes into History. Below it: the licence that covers them, with a way on to one or off it. Blocking is set apart at the bottom. |
| Licences | One row for each firm: the licence, how many people are on it out of how many it allows, when it started and when it runs to. A box at the top counts the licences that end within 30 days. "Add a licence" starts one. |
| One licence | Opens beside the list. The kind of licence, the signal for a single signal licence, the date it runs to, how many people it allows, and the people on it. "End this licence" first lists the people who would stop seeing what it gives. |
| Roles | The four roles side by side, what each opens, how many people hold each, and the rules the page keeps. |
| History | Every change: when, to whom, what, by whom, and the note. |

At the top of People, one box says which rule is in force. Today that is testing: anyone who signs in sees everything. "Turn testing off" first lists the people who would then see nothing.

## The roles

A role is given by the owner. A licence is bought by a firm. A person sees whatever the larger of the two gives.

| Role | Signals and symbols | Engine panel | This page | Charged |
|---|---|---|---|---|
| No role | What their licence gives | No | No | By their licence |
| Guest | Everything, until a date | No | No | Never |
| Team | Everything | Yes | No | Never |
| Owner | Everything | Yes | Yes | Never |

Team is the one role for everyone in the house, developers included. The owner said on 12 December 2026: "Merge Team and Developer". Asked whether the Engine control panel should then be a tick for each person or open to the whole team, the owner said: "Whole team". So everyone on the team can open it.

## The licences

Asked whether paying customers should be managed on this page too, the owner said on 12 December 2026: "Yes, add licences". They are the four the Store names. The page takes no payment and holds no card or invoice: it records what was agreed, once the contract is signed.

| Licence | What it opens | Who it covers |
|---|---|---|
| Evaluation | Every signal, until a date. Free | The people named, up to the number allowed |
| Single signal | One signal | The people named, up to the number allowed |
| Full suite | Every signal | The people named, up to the number allowed |
| Firm-wide | Every signal | Everyone with a confirmed address at the firm, and anyone named |

A licence belongs to a firm, not to a person. It ends by itself on its date, and the owner moves the date when the firm renews. A guest is now for a partner who is not a customer; a firm that is trying the signals gets an Evaluation licence.

## Rules the page keeps

- There is always at least one owner. The last owner cannot be changed or blocked.
- Nobody changes their own role.
- Making someone an owner asks first, and says what an owner can do.
- A role given to an address that has not signed up waits for it, and counts only once the email is confirmed.
- A guest's time and a licence both end by themselves on their date.
- A licence never holds more people than it allows.
- Blocked beats everything.
- The Engine control panel opens for the team and the owners, and for nobody else.
- Every change is written in History.
- A person who is not an owner is shown no Admin link, and the page gives them nothing. Signed in is not let in.

## For the owner to decide

1. **The roles.** Decided: four, with Team and Developer as one. No role, Guest, Team, Owner.
2. **The Engine panel.** Decided: the whole team and the owners can open it. Today it has a list of its own, so the real build either reads that list from the roles or fills it from them.
3. **More than one owner.** Drawn as allowed, with a confirmation.
4. **Guests.** Drawn as a role with an end date, which could also serve a trial asked for on the Store.
5. **Guest and Evaluation.** Both give everything until a date. Drawn as: Guest for a partner, Evaluation for a firm that may buy. One of them could go.
6. **Firm-wide by address.** Drawn as covering every confirmed address at the firm's own domain, so the firm's people need not be named one by one. The other choice is naming each person, as the other licences do.
7. **How many people a licence allows.** Drawn as a number the owner sets on each licence. The Store does not state one today.

## What the real page would need

This is not built. It is written here so the drawing is not mistaken for something simple.

- One table of roles in the database, keyed by email, with the end date, and one table of changes.
- A table of licences, one for each firm, and a table of the people on each.
- A single signal licence means a person reads one signal and not the others. Today the feeds are read whole or not at all, so the feeds' rule has to learn about signals. This is the largest piece.
- Functions in the database that list people and change roles, and that check for themselves that the caller is an owner. The browser never holds a key that can do more than the signed-in person may.
- The first owner is put in from the database's own side, once.
- The feeds' rule for who may read learns about roles, so turning testing off means something.
- The Engine's own list is either read from the roles or kept as it is.
- A page at `/admin/`, and an Admin link in the header for owners only.

## Checked

In Chrome, at 1440px and 375px, 26 pictures in `shots/`: no error, nothing fails to load, no page wider than its screen. The Admin link shows for the owner only.

Clicked through by script: giving a role, the owner confirmation, the lock on your own row and on the machine's account, an end date in the past refused, block and unblock, adding people (a line that is not an email is refused and nothing is drawn from it), turning testing off, one role for several people, search, and History filling as each change is made. For licences: adding a person, a full licence refusing one more, fewer people allowed than are on it refused, a single signal licence changed to a full suite, a person covered by their firm's address without being named, ending a licence early and starting it again, putting a person on a licence and taking them off from their own panel, and adding a licence.

## Not checked

- Anything real: no account, no database, no sign-in.
- Real phones, Safari, a screen reader.
