// Where a desk's own notes are kept: SignalShopper's Supabase project.
// Both values are public by design. The key only says which project a browser is talking to. What a
// person may read or write is decided by the database, row by row (desk/schema.sql), not by this key.
// Never put a secret or service key here: this file is served to every visitor.
// Leave either value empty and <signal-desk-notes> draws nothing.

//
// `signIn` is the page a person is sent to when a view needs them signed in: the Sign in button of a
// provider whose signals are for signed-in people. It is a path on the site. The page is given
// `?next=` with the path to come back to, and it keeps the sign-in where src/desk.js finds it.
// This is the one place the address is written. Leave it empty and the button is not drawn.

export const DESK = {
  url: 'https://cjwybuhogxyayjnuxpem.supabase.co',
  key: 'sb_publishable_mY04D4GZBph7ss23Hh_FNg_t34i1uZr',
  signIn: '/sign-in.html',
};
