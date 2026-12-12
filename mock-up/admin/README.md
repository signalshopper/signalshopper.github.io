# Mock-up: an admin screen

A drawing of a page where the owner sees everyone who has an account and decides what each person can see. It is for looking at and clicking. Nothing here is on the site, and nothing here would go to the site as it is.

Open `index.html`. Every person, address, date and change is made up. Nothing is sent anywhere, and what you change lasts until the page is reloaded.

## What it is for

Anyone can make an account. Some of those people are the team, who should see and use everything without paying. The page lets the owner give them that, and see at a glance who can see what, and why.

## The screens

| Screen | What it holds |
|---|---|
| People | Everyone with an account or an invitation: how they sign in, their role, their plan, what they can see now and why, and when they were last seen. Filters, a search box, "Add people", and a way to give one role to several people at once. |
| One person | Opens beside the list, or over it on a phone. The role is chosen from a short list that says what each role opens. A guest gets an end date. A note goes into History. Blocking is set apart at the bottom. |
| Roles | The four roles side by side, what each opens, how many people hold each, and the rules the page keeps. |
| History | Every change: when, to whom, what, by whom, and the note. |

At the top of People, one box says which rule is in force. Today that is testing: anyone who signs in sees everything. "Turn testing off" first lists the people who would then see nothing.

## The roles

A role is given by the owner. A plan is paid for. A person sees whatever the larger of the two gives.

| Role | Signals and symbols | Engine panel | This page | Charged |
|---|---|---|---|---|
| No role | What their plan gives | No | No | By their plan |
| Guest | Everything, until a date | No | No | Never |
| Team | Everything | If the owner ticks it | No | Never |
| Owner | Everything | Yes | Yes | Never |

Team is the one role for everyone in the house, developers included. The owner said on 12 December 2026: "Merge Team and Developer". The Engine control panel was the only thing that set Developer apart, so it is now a tick on a team member's own panel, given one person at a time.

## Rules the page keeps

- There is always at least one owner. The last owner cannot be changed or blocked.
- Nobody changes their own role.
- Making someone an owner asks first, and says what an owner can do.
- A role given to an address that has not signed up waits for it, and counts only once the email is confirmed.
- A guest's time ends by itself.
- Blocked beats everything.
- The Engine control panel is not part of being on the team. It is ticked for one person, and every owner has it.
- Every change is written in History.
- A person who is not an owner is shown no Admin link, and the page gives them nothing. Signed in is not let in.

## For the owner to decide

1. **The roles.** Decided: four, with Team and Developer as one. No role, Guest, Team, Owner.
2. **The Engine panel.** Drawn as a tick on a team member, and always there for an owner. This follows from the merge and is not yet the owner's word. The other choice is that everyone on the team can open it.
3. **More than one owner.** Drawn as allowed, with a confirmation.
4. **Guests.** Drawn as a role with an end date, which could also serve a trial asked for on the Store.
5. **Plan names.** "Basic" and "Full" are placeholders. The Store's levels are not decided, and nothing takes payment yet, so the plan column is read here and not changed.

## What the real page would need

This is not built. It is written here so the drawing is not mistaken for something simple.

- One table of roles in the database, keyed by email, with the end date, and one table of changes.
- Functions in the database that list people and change roles, and that check for themselves that the caller is an owner. The browser never holds a key that can do more than the signed-in person may.
- The first owner is put in from the database's own side, once.
- The feeds' rule for who may read learns about roles, so turning testing off means something.
- The Engine's own list is either read from the roles or kept as it is.
- A page at `/admin/`, and an Admin link in the header for owners only.

## Checked

In Chrome, at 1440px and 375px, 17 pictures in `shots/`: no error, nothing fails to load, no page wider than its screen. The Admin link shows for the owner only.

Clicked through by script: giving a role, giving and taking the Engine panel, the owner confirmation, the lock on your own row and on the machine's account, an end date in the past refused, block and unblock, adding people (a line that is not an email is refused and nothing is drawn from it), turning testing off, one role for several people, search, and History filling as each change is made.

## Not checked

- Anything real: no account, no database, no sign-in.
- Real phones, Safari, a screen reader.
