// Where a desk's own notes are kept: SignalShopper's Supabase project.
// Both values are public by design. The key only says which project a browser is talking to. What a
// person may read or write is decided by the database, row by row (desk/schema.sql), not by this key.
// Never put a secret or service key here: this file is served to every visitor.
// Leave either value empty and <signal-desk-notes> draws nothing.

export const DESK = {
  url: 'https://cjwybuhogxyayjnuxpem.supabase.co',
  key: 'sb_publishable_mY04D4GZBph7ss23Hh_FNg_t34i1uZr',
};
