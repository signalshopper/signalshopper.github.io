// The admin page says each fact once, and keeps what an owner must not miss in sight: what opens the signals and that the
// Engine keeps its own list, on each tab that has the card; that there is always an owner; and what a role does, where it
// is chosen. A part that is folded stays as the owner left it, though the page is drawn again at each change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const js = text('../assets/admin-page.js');
const css = text('../assets/admin-page.css');
const { ROLES, holds } = await import(`data:text/javascript;base64,${Buffer.from(text('../assets/admin-rules.js')).toString('base64')}`);

// The page's own functions, by name, over a helper that keeps what it is asked to draw.
const el = (tag, attrs = {}, children = []) => ({ tag, attrs, children: [children].flat(9).filter((one) => one !== null && one !== undefined && one !== false) });
const piece = (name) => {
  const from = js.indexOf(`function ${name}(`);
  return from < 0 ? '' : js.slice(from, js.indexOf('\n}\n', from) + 3);
};
const line = (start) => { const from = js.indexOf(start); return from < 0 ? '' : js.slice(from, js.indexOf(';\n', js.indexOf('[el(', from)) + 2); };
const PEOPLE = [{ email: 'a@example.test', role: 'owner', joined: '2026-12-01', confirmed: true }, { email: 'b@example.test', role: null, joined: '2026-12-01', confirmed: true }];
const page = (state = {}) => {
  const kept = { hasLicences: true, people: PEOPLE, opened: {}, ...state };
  const source = `${line('const folded = ')}\n${['drawRule', 'drawChoice', 'beyondGrid', 'drawRoles'].map(piece).join('\n')}\nreturn { drawRule, drawChoice, drawRoles };`;
  return { state: kept, ...new Function('el', 'state', 'ROLES', 'holds', source)(el, kept, ROLES, holds) };
};
const all = (node) => (typeof node === 'string' ? [] : [node, ...node.children.flatMap(all)]);
const words = (node) => (typeof node === 'string' ? [node] : [node.attrs.text, ...node.children.flatMap(words)]).filter(Boolean);
// What is in sight: a folded part shows its first line alone, and what is only read out is not seen.
const seen = (node) => {
  if (typeof node === 'string') return [node];
  if (node.attrs.class === 'sr-only') return [];
  const inside = node.tag === 'details' && node.attrs.open === false ? node.children.filter((one) => one.tag === 'summary') : node.children;
  return [node.attrs.text, ...inside.flatMap(seen)].filter(Boolean);
};

test('the card at the top keeps its first sentence and the word on the Engine in sight, and folds the rest', () => {
  assert.deepEqual(seen(page().drawRule()), ['Roles and licences open the signals.', 'The Engine does not follow roles yet: it keeps its own list.']);
  assert.deepEqual(seen(page({ hasLicences: false }).drawRule()), ['Roles open the signals.', 'The Engine does not follow roles yet: it keeps its own list.']);
  assert.deepEqual(seen(page({ opened: { rule: true } }).drawRule()), ['Roles and licences open the signals.',
    'An account reads the signals, on the site and by email, only with a role or a licence.', 'The Engine does not follow roles yet: it keeps its own list.']);
  assert.equal((js.match(/^ {4}drawRule\(\),$/gm) || []).length, 3, 'on People, Licences and Roles');
});

test('a part stays open or folded when the page is drawn again', () => {
  const at = page();
  const fold = (name, open) => all(at.drawRoles()).find((one) => one.tag === 'details' && one.children[0].attrs['data-key'] === `fold-${name}`).attrs.on.toggle({ target: { open } });
  fold('rules', true);
  assert.deepEqual(at.state.opened, { rules: true });
  assert.ok(seen(at.drawRoles()).includes('You can give a role to an address before it signs up. It waits for them.'));
  assert.ok(!seen(at.drawRoles()).some((one) => one.startsWith('An account reads')), 'the other is as it was');
  fold('rules', false);
  assert.ok(!seen(at.drawRoles()).includes('You can give a role to an address before it signs up. It waits for them.'));
});

test('the Roles tab is one grid: what each role opens is said once, with a line for what the grid cannot say', () => {
  const roles = all(page().drawRoles()).find((one) => one.attrs.role === 'table');
  const rows = roles.children.map((row) => row.children.map((cell) => words(cell).join(' ')));
  assert.deepEqual(rows, [
    ['', 'Signals', 'The Engine', 'This page', ''],
    ['No role 1 now', 'What a licence gives', 'No', 'No', 'Everyone who signs up starts here.'],
    ['Guest 0 now', 'Everything, until the last day', 'No', 'No', 'For a partner who is not a customer.'],
    ['Team 0 now', 'Everything', 'Yes', 'No', 'Never charged. For SignalShopper’s own people.'],
    ['Owner 1 now', 'Everything', 'Yes', 'Yes', 'As team, and this page: gives and takes roles, and blocks accounts.'],
  ]);
  assert.deepEqual(roles.children.slice(1).map((row) => row.children.map((cell) => cell.attrs.role)),
    ROLES.map(() => ['rowheader', 'cell', 'cell', 'cell', 'cell']), 'a screen reader reads it as the table it is');
  for (const [at, role] of ROLES.entries()) assert.ok(role.short.endsWith(rows[at + 1][4]), 'the line is the role’s own sentence');
});

test('the rules fold under their heading, all eight are kept, and that there is always an owner stays in sight', () => {
  const notes = all(page().drawRoles()).find((one) => one.attrs.class === 'card notes');
  assert.deepEqual(seen(notes), ['The rules', 'There is always an owner. Nobody changes their own role, so the owner who is asking is still one afterwards.']);
  assert.equal(words(notes).length, 9);
  for (const kept of ['A role counts only once the person has signed up', 'A guest’s time ends by itself', 'A blocked account’s role does not count', 'Nobody can edit History', 'the larger of their role and their licences', 'The Engine does not yet'])
    assert.ok(words(notes).some((one) => one.includes(kept)), kept);
});

test('a person’s page shows the sentence of the chosen role, and reads out the others', () => {
  const { drawChoice } = page();
  for (const chosen of ROLES) {
    const drawn = ROLES.map((role) => drawChoice(role, { role: chosen.id }, () => {}, true));
    assert.deepEqual(drawn.flatMap(seen), ROLES.flatMap((role) => (role === chosen ? [role.name, role.short] : [role.name])));
    assert.deepEqual(drawn.flatMap(words), ROLES.flatMap((role) => [role.name, role.short]));
  }
  // The person's page asks for it. The box that adds people has two roles and keeps both sentences.
  assert.ok(js.includes('...ROLES.map((each) => drawChoice(each, form, change, true)),'));
  assert.ok(js.includes(".map((role) => drawChoice(role, box, change)),"));
  assert.deepEqual(drawChoice(ROLES[1], { role: 'team' }, () => {}).children.flatMap(seen), [ROLES[1].name, ROLES[1].short]);
});

test('what is only read out is hidden from sight and not from a screen reader, and a folded part is easy to press', () => {
  const rule = /\.sr-only \{([^}]*)\}/.exec(css)?.[1] || '';
  assert.match(rule, /clip-path: inset\(50%\)/);
  assert.doesNotMatch(rule, /display: none|visibility/);
  assert.match(css.slice(css.indexOf('@media (max-width: 700px)')), /summary \{ min-height: 44px;/);
});
