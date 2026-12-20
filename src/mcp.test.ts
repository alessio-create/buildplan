// Claude's tools (server/tools.ts, served by server/mcp.ts): each change lands in the workspace file and in the card's
// activity as Claude's; names are found case-insensitively; a refused change says what to fix and leaves the file
// byte for byte as it was; a title is never enough for a change; and the stdio server answers a real MCP client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Board } from './model.ts';

const home = mkdtempSync(join(tmpdir(), 'bp-mcp-'));
process.env.BUILDPLAN_HOME = home;
const store = await import('../server/store.ts');
const { callTool } = await import('../server/tools.ts');

/** A tool's answer: its text, or a failed assertion when it refused. */
const ok = (name: string, args: object) => {
  const r = callTool(name, args);
  assert.ok(!r.isError, `${name} refused: ${r.content[0].text}`);
  return r.content[0].text;
};
/** A tool's refusal, in words. */
const no = (name: string, args: object) => {
  const r = callTool(name, args);
  assert.equal(r.isError, true, `${name} should refuse, said: ${r.content[0].text}`);
  return r.content[0].text;
};
const ids = (t: string) => [...t.matchAll(/\[([a-z0-9]{4,24})\]/g)].map((m) => m[1]);
const fileOf = (ws: string) => join(home, 'workspaces', `${ws}.json`);
const boardIn = (ws: string, name: string): Board => store.readWorkspace(ws)!.boards.find((b) => b.name === name)!;

// One workspace, made by create_board, used by every test below.
const made = ok('create_board', { workspace: 'Studio Rossi', board: 'App prenotazioni' });
const [WS, BOARD] = ids(made);
const col = (name: string) => boardIn(WS, 'App prenotazioni').columns.find((c) => c.name === name)!.id;
const cardOn = (id: string) => boardIn(WS, 'App prenotazioni').cards.find((c) => c.id === id)!;

test('create_board makes the workspace when missing, and refuses a second board with the same name', () => {
  assert.match(made, /^Made workspace Studio Rossi \[\w+\]\. Made board App prenotazioni \[\w+\] in Studio Rossi\. Columns: Ricevuto, In coda/);
  assert.equal(store.listWorkspaces().length, 1);
  const again = ok('create_board', { workspace: 'studio rossi', board: 'Sito' });
  assert.doesNotMatch(again, /Made workspace/);
  assert.equal(store.listWorkspaces().length, 1);
  assert.match(no('create_board', { workspace: 'Studio Rossi', board: 'SITO' }), /already has a board «Sito»/);
});

test('find_board and find_card: case-insensitive, with ids; unknown names list what there is', () => {
  assert.equal(ok('find_board', { workspace: 'STUDIO ROSSI', board: 'app PRENOTAZIONI' }), `Studio Rossi [${WS}] / App prenotazioni [${BOARD}]`);
  assert.equal(ok('find_board', { board: 'app prenotazioni' }), `Studio Rossi [${WS}] / App prenotazioni [${BOARD}]`);
  assert.equal(no('find_board', { board: 'Shop' }), 'No board «Shop». Boards: Studio Rossi / App prenotazioni, Studio Rossi / Sito.');
  assert.match(no('find_board', { workspace: 'Bianchi', board: 'x' }), /^No workspace «Bianchi»\. Workspaces: Studio Rossi\.$/);
  const t = ok('create_card', { board: 'App prenotazioni', column: 'Ricevuto', title: 'Find me please' });
  assert.match(ok('find_card', { title: 'FIND ME', board: 'app prenotazioni' }), new RegExp(`«Find me please» \\[${ids(t)[0]}\\] in Ricevuto on App prenotazioni`));
  assert.equal(ok('find_card', { title: 'nothing like it' }), 'No card has «nothing like it» in its title.');
});

test('create_card: the card with its fields lands in the file, its activity by Claude', () => {
  const t = ok('create_card', {
    workspace: 'Studio Rossi', board: 'App prenotazioni', column: 'in coda', title: 'Slots API',
    description: 'The booking slots', labels: ['alta', 'Feature'], due: '2027-01-20', hours: 6, days: 2, who: 'Giuseppe',
  });
  const [id] = ids(t);
  assert.equal(t, `Added AP-${cardOn(id).num} «Slots API» [${id}] in In coda on App prenotazioni.\nIts description: add a «Done when: …» line with the result someone can check. Improve it with update_card.`);
  const file = JSON.parse(readFileSync(fileOf(WS), 'utf8'));
  const card = file.boards.find((b: Board) => b.id === BOARD).cards.find((c: { id: string }) => c.id === id);
  assert.equal(card.columnId, col('In coda'));
  assert.equal(card.description, 'The booking slots');
  assert.deepEqual([card.due, card.hours, card.days, card.who], ['2027-01-20', 6, 2, 'Giuseppe']);
  assert.equal(card.labelIds.length, 2);
  assert.deepEqual(card.activity.map((a: { by: string; text: string }) => [a.by, a.text]), [
    ['Claude', 'added this card to In coda'],
    ['Claude', 'set priority Alta, added label Feature, added a description, set the due date to 20 Jan 2027, set the hours to 6 hours, set the days to 2 days, gave it to Giuseppe'],
  ]);
});

test('a card named against the rule is still made, and the answer says what to change; a good name or no new name, nothing', () => {
  const t = ok('create_card', { workspace: 'Studio Rossi', board: 'App prenotazioni', column: 'In coda', title: 'Gennaio · Slots fatto' });
  const [id] = ids(t);
  assert.match(t, /\nIts name: no date or period in the name: the due date and the Gantt hold it; no status word: the column holds it\. Rename it with update_card\.\nIts description: no description: say in plain words what this card changes and for whom\. Improve it with update_card\.$/);
  assert.equal(cardOn(id).title, 'Gennaio · Slots fatto');
  assert.doesNotMatch(ok('update_card', { card: id, title: 'Slots per la prenotazione' }), /Its name/);
  assert.doesNotMatch(ok('update_card', { card: id, hours: 2 }), /Its name/);
  const many = ok('create_cards', { workspace: 'Studio Rossi', board: 'App prenotazioni', tasks: [{ title: 'Calendario dello studio' }, { title: 'Q1 · report' }] });
  assert.deepEqual(many.split('\n').filter((l) => l.includes('Name:')).length, 1);
});

test('update_card moves and changes a card; `by` names another agent, marked as one', () => {
  const [id] = ids(ok('create_card', { board: BOARD, column: 'In coda', title: 'Login page' }));
  assert.equal(ok('update_card', { card: id, column: 'IN CORSO' }), `Saved AP-${cardOn(id).num} «Login page» [${id}] in In corso on App prenotazioni: moved from In coda to In corso.`);
  ok('update_card', { card: id, labels: ['Media'], hours: 3, who: 'Hodaya', by: 'Agent 7' });
  const c = cardOn(id);
  assert.equal(c.columnId, col('In corso'));
  assert.deepEqual(c.activity!.slice(-2).map((a) => [a.by, a.text]), [
    ['Claude', 'moved from In coda to In corso'], ['Agent 7 · agent', 'set priority Media, set the hours to 3 hours, gave it to Hodaya'],
  ]);
  ok('update_card', { card: id, hours: null, who: null });
  assert.deepEqual([cardOn(id).hours, cardOn(id).who], [undefined, undefined]);
});

test('add_comment: signed Claude; a name given is marked as an agent, never a bare person', () => {
  const [id] = ids(ok('create_card', { board: BOARD, column: 'In corso', title: 'Fase 4 · Card detail' }));
  assert.match(ok('add_comment', { card: id, text: 'Tests pass.' }), /as Claude\.$/);
  ok('add_comment', { card: id, text: 'Seen.', author: 'Alessio' });
  assert.deepEqual(cardOn(id).comments.map((m) => [m.author, m.text]), [['Claude', 'Tests pass.'], ['Alessio · agent', 'Seen.']]);
});

test('update_card to the column the card is already in: it keeps its place and logs no move', () => {
  const a = ids(ok('create_card', { board: BOARD, column: 'Staging', title: 'Stay first' }))[0];
  ok('create_card', { board: BOARD, column: 'Staging', title: 'Second in staging' });
  const before = cardOn(a).activity!.length;
  ok('update_card', { card: a, column: 'Staging', hours: 2 });
  assert.equal(cardOn(a).order, 0);
  assert.deepEqual(cardOn(a).activity!.slice(before).map((x) => x.text), ['set the hours to 2 hours']);
});

test('find_card with a workspace and no board searches only that client', () => {
  ok('create_board', { workspace: 'Other client', board: 'Their app' });
  ok('create_card', { workspace: 'Other client', board: 'Their app', column: 'In coda', title: 'Shared title login' });
  ok('create_card', { board: BOARD, column: 'In coda', title: 'Shared title login' });
  const mine = ok('find_card', { title: 'Shared title login', workspace: 'Studio Rossi' }).split('\n');
  assert.equal(mine.length, 1);
  assert.match(mine[0], /on App prenotazioni$/);
  assert.equal(ok('find_card', { title: 'Shared title login' }).split('\n').length, 2);
});

test('add_checklist, add_checklist_item and set_item_done, each in the activity as Claude', () => {
  const [id] = ids(ok('create_card', { board: BOARD, column: 'In corso', title: 'Checklist card' }));
  ok('add_checklist', { card: id, title: 'Backend', items: ['Slots table', 'Auth'] });
  ok('add_checklist_item', { card: id, checklist: 'backend', text: 'Emails' });
  assert.equal(ok('set_item_done', { card: id, item: 'slots TABLE' }), 'Ticked «Slots table» in Backend.');
  const c = cardOn(id);
  assert.deepEqual(c.checklists[0].items.map((i) => [i.text, i.done]), [['Slots table', true], ['Auth', false], ['Emails', false]]);
  assert.deepEqual(c.activity!.slice(1).map((a) => [a.by, a.text]), [
    ['Claude', 'added checklist Backend'], ['Claude', 'added Slots table to Backend'], ['Claude', 'added Auth to Backend'],
    ['Claude', 'added Emails to Backend'], ['Claude', 'ticked Slots table'],
  ]);
  ok('set_item_done', { card: id, item: c.checklists[0].items[0].id, done: false });
  assert.equal(cardOn(id).checklists[0].items[0].done, false);
  assert.match(no('add_checklist_item', { card: id, checklist: 'Frontend', text: 'x' }), /^No checklist is called «Frontend» on this card\. Checklists: Backend \[\w+\]\.$/);
});

test('create_cards: a plan in one call, dependsOn indexes turned into the new cards ids', () => {
  const t = ok('create_cards', {
    board: 'App prenotazioni',
    tasks: [
      { title: 'Database', column: 'In coda', hours: 4, labels: ['Feature'] },
      { title: 'API', hours: 8, dependsOn: [0] },
      { title: 'App', column: 'In coda', dependsOn: [0, 1], who: 'Giuseppe' },
    ],
  });
  const [db, api, app] = ids(t);
  assert.match(t, /^Added 3 cards to App prenotazioni:\n0\. AP-\d+ «Database»/);
  assert.equal(cardOn(api).columnId, col('Ricevuto')); // no column: the first
  assert.deepEqual(cardOn(api).dependsOn, [db]);
  assert.deepEqual(cardOn(app).dependsOn, [db, api]);
  assert.deepEqual(cardOn(app).activity!.map((a) => a.by), ['Claude', 'Claude']);
  assert.match(cardOn(app).activity![1].text, /now waits for Database, now waits for API/);
});

test('a refused change says what to fix and leaves the file byte-identical', () => {
  const [id] = ids(ok('create_card', { board: BOARD, column: 'In coda', title: 'Untouched' }));
  const before = readFileSync(fileOf(WS));
  const same = () => assert.ok(readFileSync(fileOf(WS)).equals(before), 'the file changed');
  assert.equal(no('create_card', { board: BOARD, column: 'Done', title: 'X' }),
    'No column «Done». Columns: Ricevuto, In coda, In corso, Serve feedback, Staging, Da rilasciare, In produzione, In attesa.');
  same();
  assert.match(no('create_card', { board: BOARD, column: 'In coda', title: 'X', labels: ['Urgent'] }), /^No label «Urgent»\. Labels: Bassa \(priority\), Media \(priority\)/);
  same();
  assert.match(no('update_card', { card: id, column: 'Done' }), /^No column «Done»/);
  same();
  assert.match(no('update_card', { card: 'zzzz9999', title: 'Y' }), /^No card with the id «zzzz9999»: a change needs the card's id\. Call find_card for it\.$/);
  same();
  assert.match(no('create_cards', { board: BOARD, tasks: [{ title: 'Good' }, { title: 'Bad', dependsOn: [5] }] }), /^Task 1 \(«Bad»\): dependsOn 5 is not another task's index \(0 to 1\)\.$/);
  same();
  assert.match(no('create_cards', { board: BOARD, tasks: [{ title: 'Good' }, { title: 'Bad', column: 'Nope' }] }), /^Task 1 \(«Bad»\): No column «Nope»/);
  same();
  assert.match(no('add_comment', { card: id, text: '   ' }), /A comment is 1 to/);
  same();
  assert.match(no('set_item_done', { card: id, item: 'Auth' }), /^No item reads «Auth» on this card\. Items: none\.$/);
  same();
  assert.match(no('create_card', { board: BOARD, title: 'No column' }), /column: /); // the shape check
  same();
});

test('a title is never enough for a change: the cards it matches are listed with their ids', () => {
  const [a] = ids(ok('create_card', { board: BOARD, column: 'In coda', title: 'Payments page' }));
  const [b] = ids(ok('create_card', { board: BOARD, column: 'In coda', title: 'Payments API' }));
  const before = readFileSync(fileOf(WS));
  const both = no('update_card', { card: 'payments', column: 'In corso' });
  assert.match(both, /^No card with the id «payments»: a change needs the card's id\. 2 cards match that title: /);
  assert.ok(both.includes(`[${a}]`) && both.includes(`[${b}]`));
  assert.match(no('add_comment', { card: 'Payments page', text: 'hi' }), new RegExp(`One card matches that title: AP-\\d+ «Payments page» \\[${a}\\]`));
  assert.ok(readFileSync(fileOf(WS)).equals(before));
});

test('attach_file: a file on this computer onto a card, listed by get_card; remove_attachment only an agent\'s', () => {
  const [id] = ids(ok('create_card', { board: BOARD, column: 'In corso', title: 'Proof card' }));
  const dir = mkdtempSync(join(tmpdir(), 'bp-proof-'));
  const png = join(dir, 'proof.png');
  writeFileSync(png, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
  writeFileSync(join(dir, 'notes.md'), '# Done');
  const t = ok('attach_file', { card: id, path: png });
  const [att] = ids(t);
  assert.match(t, new RegExp(`^Attached «proof\\.png» \\[${att}\\] \\(an image, 16 B\\) to AP-\\d+ «Proof card» \\[${id}\\]`));
  ok('attach_file', { card: id, path: join(dir, 'notes.md'), name: 'Test report.md', by: 'Agent 7' });
  const c = cardOn(id);
  assert.deepEqual(c.attachments!.map((a) => [a.name, a.type, a.by]), [['proof.png', 'image/png', 'Claude'], ['Test report.md', 'text/markdown', 'Agent 7 · agent']]);
  assert.deepEqual(c.activity!.slice(-2).map((a) => [a.by, a.text]), [['Claude', 'attached proof.png'], ['Agent 7 · agent', 'attached Test report.md']]);
  assert.ok(existsSync(join(home, 'files', WS, att)));
  assert.match(ok('get_card', { card: id }), new RegExp(`Attachments:\\n  proof\\.png \\[${att}\\], image/png, 16 B, by Claude, .+\\n  Test report\\.md \\[\\w+\\], text/markdown`));

  // Refused, the card untouched: no file, a folder, too big; a person's file is never an agent's to remove.
  const before = readFileSync(fileOf(WS));
  assert.match(no('attach_file', { card: id, path: join(dir, 'nothere.png') }), /^No file at /);
  mkdirSync(join(dir, 'folder'));
  assert.match(no('attach_file', { card: id, path: join(dir, 'folder') }), /^No file at /);
  writeFileSync(join(dir, 'big.bin'), Buffer.alloc(10 * 1024 * 1024 + 1));
  assert.equal(no('attach_file', { card: id, path: join(dir, 'big.bin') }), 'big.bin is 10.0 MB: a card takes files up to 10 MB.');
  const mine = store.attachFile(WS, BOARD, id, Buffer.from('x'), 'mine.txt', 'text/plain', 'Alessio').attachment;
  const withMine = readFileSync(fileOf(WS));
  assert.ok(!before.equals(withMine));
  assert.equal(no('remove_attachment', { card: id, attachment: 'MINE.TXT' }), '«mine.txt» was attached by Alessio: only a person removes it, in the app.');
  assert.match(no('remove_attachment', { card: id, attachment: 'nope' }), /^No attachment is called «nope» on this card\. Attachments: proof\.png \[/);
  assert.ok(readFileSync(fileOf(WS)).equals(withMine), 'refusals leave the file byte-identical');
  assert.ok(existsSync(join(home, 'files', WS, mine.id)));

  assert.match(ok('remove_attachment', { card: id, attachment: 'proof.png' }), /^Removed «proof\.png» from AP-\d+ «Proof card»/);
  assert.ok(!existsSync(join(home, 'files', WS, att)), 'its file is gone from disk');
  assert.equal(cardOn(id).activity!.at(-1)!.text, 'removed attachment proof.png');
});

test('the stdio server: a client lists the tools and makes a change through it', async () => {
  const child = spawn(process.execPath, [new URL('../server/mcp.ts', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')],
    { env: { ...process.env, BUILDPLAN_HOME: home }, stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = '';
  const waiting = new Map<number, (v: any) => void>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); }
  });
  let n = 0;
  const rpc = (method: string, params: object) => new Promise<any>((done) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    waiting.set(++n, done);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
  });
  try {
    await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '0' } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const list = await rpc('tools/list', {});
    assert.deepEqual(list.result.tools.map((t: { name: string }) => t.name).sort(), [
      'add_checklist', 'add_checklist_item', 'add_comment', 'archive_card', 'attach_file', 'create_board', 'create_card', 'create_cards', 'create_label', 'find_board', 'find_card',
      'get_board', 'get_card', 'item_to_card', 'list_workspaces', 'move_checklist_item', 'remove_attachment', 'restore_card', 'set_item_done', 'update_card',
    ]);
    const made = await rpc('tools/call', { name: 'create_card', arguments: { board: 'App prenotazioni', column: 'In coda', title: 'Over stdio' } });
    assert.ok(!made.result.isError, made.result.content[0].text);
    const [id] = ids(made.result.content[0].text);
    assert.deepEqual(cardOn(id).activity!.map((a) => [a.by, a.text, a.agent]), [['Claude', 'added this card to In coda', 'claude']]);
    const bad = await rpc('tools/call', { name: 'update_card', arguments: { card: id, column: 'Done' } });
    assert.equal(bad.result.isError, true);
    assert.match(bad.result.content[0].text, /^No column «Done»/);
  } finally { child.kill(); }
});

test('the chat: with a board on screen Claude gets its ids and the Buildplan tools, and only those', async () => {
  const { chatRequest } = await import('./studio.ts');
  const { boardFlags } = await import('../server/claude.ts');
  const on = chatRequest([], 'add a card', { ws: WS, wsName: 'Studio Rossi', board: BOARD, boardName: 'App prenotazioni' });
  assert.equal(on.board, true);
  assert.ok(on.system.includes(`«App prenotazioni» [${BOARD}] in workspace «Studio Rossi» [${WS}]`));
  const off = chatRequest([], 'hi');
  assert.equal(off.board, false);
  assert.match(off.system, /No board is open/);
  const f = boardFlags();
  const config = JSON.parse(f[f.indexOf('--mcp-config') + 1]);
  assert.deepEqual(Object.keys(config.mcpServers), ['buildplan']);
  assert.match(config.mcpServers.buildplan.args[0], /server[\\/]mcp\.ts$/);
  assert.equal(config.mcpServers.buildplan.env.BUILDPLAN_HOME, home);
  assert.equal(config.mcpServers.buildplan.env.BUILDPLAN_CHAT, '1', 'the chat signs as Claude and is no connected client');
  const allowed = f[f.indexOf('--allowedTools') + 1].split(',');
  assert.equal(allowed.length, 18); // archive_card and restore_card since phase 17: an archive deletes nothing
  assert.ok(allowed.every((t) => t.startsWith('mcp__buildplan__')));
  assert.ok(!allowed.some((t) => /attach_file|remove_attachment/.test(t)), 'the chat reads no file and deletes nothing');
  assert.equal(f[f.indexOf('--permission-mode') + 1], 'dontAsk');
});

test('the idea behind a card: create_card, create_cards and update_card take it; get_card shows it after the description', () => {
  const [id] = ids(ok('create_card', { board: BOARD, column: 'In coda', title: 'Reminder emails', description: 'The day before each booking', idea: 'No-shows cost the studio: a reminder proves they drop.' }));
  assert.equal(cardOn(id).idea, 'No-shows cost the studio: a reminder proves they drop.');
  assert.match(ok('get_card', { card: id }), /\nDescription:\nThe day before each booking\nIdea: No-shows cost the studio: a reminder proves they drop\.\n/);
  assert.match(ok('update_card', { card: id, idea: 'Fewer no-shows.' }), /: changed the idea\.$/);
  assert.equal(cardOn(id).idea, 'Fewer no-shows.');
  ok('update_card', { card: id, idea: '' });
  assert.ok(!('idea' in cardOn(id)), 'an empty idea clears it');
  assert.doesNotMatch(ok('get_card', { card: id }), /Idea:/, 'none: no line');
  const [, two] = ids(ok('create_cards', { board: BOARD, tasks: [{ title: 'Plain' }, { title: 'With an idea', idea: 'Why it is there.' }] }));
  assert.equal(cardOn(two).idea, 'Why it is there.');
});
