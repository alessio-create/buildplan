// Request a change (src/contact.ts, phase 18): the workspace's contact checked when saved, old files loading without one;
// the contact as it travels in a share, checked again from a forged link; the message and the addresses a tap opens, for
// each kind of item, in English and Italian; no contact, no button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ASK_TEXT, askHrefs, askText, checkContact, reachable, shareContact, type AskAbout } from './contact.ts';
import { applyOp, checkWorkspace, newBoard, newWorkspace } from './model.ts';
import { packLink } from './proposal.ts';
import { SEND, buildShare, buildViews, decodeShare, encodeShare, type BundleShare } from './share.ts';

process.env.BUILDPLAN_HOME = mkdtempSync(join(tmpdir(), 'bp-contact-'));
const store = await import('../server/store.ts');

test('a contact is checked when saved: good numbers and emails in, bad ones refused in words, empty is none', () => {
  assert.deepEqual(checkContact({ name: '  Alessio  D\'Aleo ', whatsapp: '+39 333 123-4567', email: ' alessio@studio.it ' }),
    { name: 'Alessio D\'Aleo', whatsapp: '+393331234567', email: 'alessio@studio.it' });
  assert.deepEqual(checkContact({ whatsapp: '+1 (415) 555 0100' }), { whatsapp: '+14155550100' });
  assert.deepEqual(checkContact({ email: 'a.b+c@sub.example.co.uk' }), { email: 'a.b+c@sub.example.co.uk' });
  for (const empty of [undefined, null, {}, { name: ' ', whatsapp: '', email: '' }]) assert.equal(checkContact(empty), undefined);
  for (const bad of ['393331234567', '+0039 333 1234567', '+39 333', '+39 333 123 4567 890 12', '+39 abc 1234567', 'javascript:alert(1)', '+39/333/1234567']) {
    assert.throws(() => checkContact({ whatsapp: bad }), /international format/, bad);
  }
  for (const bad of ['alessio', 'alessio@', '@studio.it', 'a@b', 'a b@studio.it', 'javascript:alert(1)//@x.com', 'a@x.com?cc=b@y.com', 'a@x.com\r\nBcc: b@y.com', '"a"@x.com', `${'a'.repeat(250)}@x.com`]) {
    assert.throws(() => checkContact({ email: bad }), /email/, bad);
  }
  assert.throws(() => checkContact({ name: 'x'.repeat(81) }), /80/);
  assert.throws(() => checkContact({ whatsapp: 393331234567 }), /text/);
  assert.throws(() => checkContact('alessio@studio.it'), /name, a WhatsApp number and an email/);
  assert.throws(() => checkContact([]), /name, a WhatsApp number and an email/);
});

test('the server saves it, clears it and refuses a bad one; a file from before has none and loads', () => {
  const w = store.createWorkspace('Studio Rossi');
  assert.equal(store.readWorkspace(w.id)!.contact, undefined, 'a new workspace has none');
  store.contactWorkspace(w.id, { name: 'Alessio', whatsapp: '+39 333 1234567' });
  assert.deepEqual(store.readWorkspace(w.id)!.contact, { name: 'Alessio', whatsapp: '+393331234567' });
  assert.deepEqual(store.listWorkspaces().find((x) => x.id === w.id)!.contact, { name: 'Alessio', whatsapp: '+393331234567' }, 'the menu gets it');
  assert.throws(() => store.contactWorkspace(w.id, { email: 'not an email' }), /email/);
  assert.deepEqual(store.readWorkspace(w.id)!.contact, { name: 'Alessio', whatsapp: '+393331234567' }, 'a refused one changes nothing');
  store.contactWorkspace(w.id, { name: '', whatsapp: '', email: '' });
  assert.equal(store.readWorkspace(w.id)!.contact, undefined, 'all empty: none');
  assert.ok(!readFileSync(join(process.env.BUILDPLAN_HOME!, 'workspaces', `${w.id}.json`), 'utf8').includes('contact'));
  // A file written before phase 18: no contact field at all.
  const old = { ...newWorkspace('Vecchio'), id: 'old00001' };
  assert.equal(checkWorkspace(JSON.parse(JSON.stringify(old))).contact, undefined);
  writeFileSync(join(process.env.BUILDPLAN_HOME!, 'workspaces', 'old00001.json'), JSON.stringify(old));
  assert.equal(store.readWorkspace('old00001')!.name, 'Vecchio');
  assert.throws(() => checkWorkspace({ ...old, contact: 'alessio' }), /shape/);
  assert.throws(() => checkWorkspace({ ...old, contact: { whatsapp: 39 } }), /shape/);
});

const ws = () => {
  const w = newWorkspace('Studio Rossi');
  const b = newBoard('App prenotazioni');
  w.boards.push(b);
  applyOp(b, { kind: 'start', start: '2027-01-11' });
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Login', id: 'card0001' });
  applyOp(b, { kind: 'card', cardId: 'card0001', hours: 8, days: 2 });
  return { w, b, o: { today: '2026-12-18', start: '2027-01-11', lang: 'en' as const, withBoard: false, dashboard: b.views.find((v) => v.type === 'dashboard') } };
};

test('every kind and the bundle carry the workspace\'s contact, the number as digits; none without one; old links decode', async () => {
  const { w, b, o } = ws();
  for (const kind of [...SEND, 'proposal'] as const) assert.ok(!('contact' in buildShare(kind, w, b, o)), `${kind}: no contact, no field`);
  w.contact = { name: 'Alessio', whatsapp: '+393331234567', email: 'alessio@studio.it' };
  const want = { name: 'Alessio', whatsapp: '393331234567', email: 'alessio@studio.it' };
  for (const kind of [...SEND, 'proposal'] as const) {
    const s = buildShare(kind, w, b, o);
    assert.deepEqual(s.contact, want, kind);
    assert.deepEqual((await decodeShare(`#share=${await encodeShare(s)}`)).contact, want, `${kind} through its link`);
  }
  const bundle = buildViews(['plan', 'board', 'gantt', 'dashboard'], w, b, o);
  const back = await decodeShare(`#share=${await encodeShare(bundle)}`);
  assert.equal(back.kind, 'bundle');
  assert.deepEqual(back.contact, want);
  if (back.kind === 'bundle') for (const v of back.views) assert.deepEqual(v.contact, want, `${v.kind} in the bundle`);
  // A link from before phase 18: no contact, and it opens as it did.
  const { contact: _, ...old } = buildShare('board', w, b, o);
  const opened = await decodeShare(`#share=${await packLink(old)}`);
  assert.equal(opened.kind, 'board');
  assert.ok(!('contact' in opened));
});

test('a forged link: a javascript: email, junk numbers, a long name with control characters never reach the page', async () => {
  const { w, b, o } = ws();
  const forge = async (contact: unknown) => (await decodeShare(`#share=${await packLink({ ...buildShare('gantt', w, b, o), contact })}`)).contact;
  assert.equal(await forge({ email: 'javascript:alert(1)//@x.com' }), undefined);
  assert.equal(await forge({ email: 'a@x.com?bcc=all@y.com' }), undefined);
  assert.equal(await forge({ email: 'a@x.com\r\nBcc: all@y.com' }), undefined);
  for (const junk of ['javascript:alert(1)', '12345', '0393331234567', '39 333 1234567', '3933312345678901234', 393331234567, ['393331234567']]) {
    assert.equal(await forge({ whatsapp: junk }), undefined, String(junk));
  }
  assert.deepEqual(await forge({ whatsapp: '+393331234567' }), { whatsapp: '393331234567' }, 'a + in front is dropped');
  assert.deepEqual(await forge({ name: `A\u0000li\u001b${'x'.repeat(200)}`, email: 'ok@x.com', extra: '<script>' }), { name: `A li ${'x'.repeat(75)}`, email: 'ok@x.com' });
  assert.equal(await forge('alessio@x.com'), undefined);
  // In a bundle, each view's contact is checked as well.
  const bundle = buildViews(['plan', 'board'], w, b, o) as BundleShare;
  const back = await decodeShare(`#share=${await packLink({ ...bundle, contact: { email: 'javascript:x' }, views: bundle.views.map((v) => ({ ...v, contact: { whatsapp: 'x' } })) })}`);
  assert.ok(back.kind === 'bundle' && !back.contact && back.views.every((v) => !v.contact));
});

test('no contact, no button: nothing to open; a name alone is only "Prepared by"', () => {
  const about: AskAbout = { board: 'App', client: 'Rossi', lang: 'en', view: 'Plan' };
  assert.equal(reachable(undefined), false);
  assert.equal(reachable(shareContact({ name: 'Alessio' })), false);
  assert.deepEqual(askHrefs(about), {});
  assert.deepEqual(askHrefs({ ...about, contact: { name: 'Alessio' } }), {});
  assert.deepEqual(Object.keys(askHrefs({ ...about, contact: { whatsapp: '393331234567' } })), ['whatsapp']);
  assert.deepEqual(Object.keys(askHrefs({ ...about, contact: { email: 'a@x.com' } })), ['email']);
  assert.deepEqual(Object.keys(askHrefs({ ...about, contact: { whatsapp: '393331234567', email: 'a@x.com' } })), ['whatsapp', 'email']);
});

test('the message per kind of item, English and Italian, and its addresses URL-encoded', () => {
  const base = { board: 'App prenotazioni', client: 'Studio Rossi', contact: { name: 'Alessio', whatsapp: '393331234567', email: 'alessio@studio.it' } };
  const en = (x: Partial<AskAbout>) => askText({ ...base, lang: 'en', view: 'Plan', ...x });
  const it = (x: Partial<AskAbout>) => askText({ ...base, lang: 'it', view: 'Piano di lavoro', ...x });
  const head = { en: 'Hello Alessio,\nI would like a change to App prenotazioni (Studio Rossi).\n', it: 'Buongiorno Alessio,\nvorrei una modifica su App prenotazioni (Studio Rossi).\n' };
  // The whole page (the cover's button).
  assert.equal(en({ view: 'Plan + Board' }), `${head.en}Plan + Board.\n\n`);
  assert.equal(it({}), `${head.it}Piano di lavoro.\n\n`);
  // A plan's activity.
  assert.equal(en({ item: 'Login', start: '2027-01-11', last: '2027-01-12' }), `${head.en}Plan: Login, from 11 January 2027 to 12 January 2027.\n\n`);
  assert.equal(it({ item: 'Login', start: '2027-01-08', last: '2027-01-11' }), `${head.it}Piano di lavoro: Login, dall'8 gennaio 2027 all'11 gennaio 2027.\n\n`);
  assert.equal(en({ item: 'Testi' }), `${head.en}Plan: Testi.\n\n`, 'no dates: none said');
  // A phase and a milestone.
  assert.equal(en({ item: ASK_TEXT.en.phase('Design'), start: '2027-01-11', last: '2027-01-15' }), `${head.en}Plan: Phase Design, from 11 January 2027 to 15 January 2027.\n\n`);
  assert.equal(it({ item: ASK_TEXT.it.phase('Design'), start: '2027-01-11', last: '2027-01-15' }), `${head.it}Piano di lavoro: Fase Design, dall'11 gennaio 2027 al 15 gennaio 2027.\n\n`);
  assert.equal(en({ item: ASK_TEXT.en.milestone('Go live'), start: '2027-02-01', last: '2027-02-01' }), `${head.en}Plan: Milestone Go live, on 1 February 2027.\n\n`);
  assert.equal(it({ item: ASK_TEXT.it.milestone('Go live'), start: '2027-02-01', last: '2027-02-01' }), `${head.it}Piano di lavoro: Traguardo Go live, il 1° febbraio 2027.\n\n`);
  // A board's card (its due date), a timeline's bar and phase: English.
  assert.equal(en({ view: 'Board', item: 'Login', due: '2027-01-20' }), `${head.en}Board: Login, due 20 January 2027.\n\n`);
  assert.equal(en({ view: 'Timeline', item: 'Login', start: '2027-01-11', last: '2027-01-12' }), `${head.en}Timeline: Login, from 11 January 2027 to 12 January 2027.\n\n`);
  assert.equal(it({ view: 'Board', item: 'Login', due: '2027-01-20' }), `${head.it}Board: Login, scadenza 20 gennaio 2027.\n\n`);
  // No name: a plain greeting. No em dash anywhere.
  assert.equal(askText({ ...base, contact: { email: 'a@x.com' }, lang: 'en', view: 'Board' }).split('\n')[0], 'Hello,');
  assert.equal(askText({ ...base, contact: { email: 'a@x.com' }, lang: 'it', view: 'Board' }).split('\n')[0], 'Buongiorno,');
  for (const lang of ['en', 'it'] as const) assert.ok(!JSON.stringify(ASK_TEXT[lang]).includes('\u2014'));

  // The addresses: wa.me with the digits and the message encoded; mailto with a subject and the body in CRLF lines.
  const about: AskAbout = { ...base, board: 'App & co', lang: 'it', view: 'Piano di lavoro', item: 'Login #1?', start: '2027-01-11', last: '2027-01-12' };
  const h = askHrefs(about);
  assert.equal(h.whatsapp, `https://wa.me/393331234567?text=${encodeURIComponent(askText(about))}`);
  assert.match(h.whatsapp!, /^https:\/\/wa\.me\/393331234567\?text=Buongiorno%20Alessio%2C%0Avorrei%20una%20modifica%20su%20App%20%26%20co%20\(Studio%20Rossi\)\.%0APiano%20di%20lavoro%3A%20Login%20%231%3F%2C%20dall'11/);
  assert.ok(h.whatsapp!.endsWith('%0A%0A'), 'a blank line for the client\'s words');
  assert.equal(h.email, `mailto:alessio@studio.it?subject=Richiesta%20di%20modifica%3A%20App%20%26%20co&body=${encodeURIComponent(askText(about).replace(/\n/g, '\r\n'))}`);
  assert.ok(h.email!.includes('%0D%0A') && !h.email!.replace(/%0D%0A/g, '').includes('%0A'), 'mail lines break with CRLF');
  assert.equal(new URL(h.email!).searchParams.get('body'), askText(about).replace(/\n/g, '\r\n'), 'the body decodes back whole');
  assert.equal(new URL(h.whatsapp!).searchParams.get('text'), askText(about));
});

test('review: an email that would add mail headers is refused, invisible or direction-changing characters leave the name', () => {
  for (const email of ['x?bcc=spy%40evil.com&body=hi&a=b@studio.it', 'a%0D%0ACc:x@studio.it', 'a#b@studio.it', 'a=b@studio.it', 'a&b@studio.it']) {
    assert.equal(shareContact({ email }), undefined, `a link with ${email} keeps it`);
    assert.throws(() => checkContact({ email }), /email/, `the server saves ${email}`);
  }
  assert.deepEqual(checkContact({ email: "o'neil+bp@studio.it" }), { email: "o'neil+bp@studio.it" }, 'a plain address with + and an apostrophe still saves');
  const odd = 'Ale\u202Essio\u200B\u2028\u0085X';
  assert.equal(shareContact({ name: odd })?.name, 'Alessio X');
  assert.equal(checkContact({ name: odd })?.name, 'Alessio X');
  const href = askHrefs({ contact: { email: 'ok@studio.it' }, lang: 'en', board: 'B', client: 'C', view: 'Plan' } as AskAbout).email!;
  assert.ok(href.startsWith('mailto:ok@studio.it?subject='), href);
});
