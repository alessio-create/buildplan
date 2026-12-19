// Request a change (docs/plan.md, phase 18): whoever owns a workspace says how its clients reach them, a WhatsApp number
// and / or an email, and every shared page carries it so the client asks for a change in one tap. Here: the workspace's
// contact, checked at the server (checkContact); the contact as it travels in a share, checked again on the way back in
// from a link or an online file (shareContact: anyone can write a link); and what a tap opens, the wa.me or mailto
// address with the message written for the client (askText, askHrefs). Tested in contact.test.ts.
import { dayText, elide, type Lang } from './plan.ts';

/** The workspace's, as its owner typed it: `whatsapp` in international format (a + and 8 to 15 digits). Each optional. */
export interface Contact { name?: string; whatsapp?: string; email?: string }
/** What a share carries: the same, `whatsapp` as digits only (what wa.me takes). */
export interface ShareContact { name?: string; whatsapp?: string; email?: string }

export const NAME_MAX = 80;
const EMAIL_MAX = 254;
/**
 * An address a mail program takes: no spaces, quotes, brackets, colons or slashes anywhere, so never a `javascript:`;
 * and no ? & = % #, which in a mailto: would start its query, add a header (a hidden Bcc) or cut the message off.
 */
const EMAIL = /^[A-Za-z0-9.!$'*+^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
/** A name as text only: invisible and direction-changing characters dropped, control characters and line breaks as spaces. */
const plainName = (s: string) => s.replace(/\p{Cf}/gu, '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
/** E.164: a country code that does not start with 0, then the number; 8 to 15 digits in all. */
const PHONE = /^[1-9]\d{7,14}$/;

/** A number as typed ("+39 333 123-4567", "(0039) …" not taken): the + and its digits, spaces, dots, dashes and brackets left out. */
const digitsOf = (typed: string) => typed.replace(/[\s.()-]/g, '');

/**
 * The contact to save on a workspace, from a request body: `name` (at most 80 characters), `whatsapp` (international
 * format, the + first) and `email`, each optional, empty = none. Throws, in words, on anything else. Nothing set: undefined.
 */
export function checkContact(raw: unknown): Contact | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('The contact is a name, a WhatsApp number and an email.');
  const r = raw as Record<string, unknown>;
  for (const k of ['name', 'whatsapp', 'email']) if (r[k] !== undefined && typeof r[k] !== 'string') throw new Error(`The contact's ${k} is text.`);
  const name = plainName((r.name as string | undefined) ?? '');
  const phone = digitsOf((r.whatsapp as string | undefined) ?? '');
  const email = ((r.email as string | undefined) ?? '').trim();
  if (name.length > NAME_MAX) throw new Error(`The name is at most ${NAME_MAX} characters.`);
  if (phone && !(phone.startsWith('+') && PHONE.test(phone.slice(1)))) throw new Error('The WhatsApp number is in international format: a + and the country code, like +39 333 123 4567.');
  if (email && (email.length > EMAIL_MAX || !EMAIL.test(email))) throw new Error('The email is an address like name@studio.it.');
  const c: Contact = { ...(name && { name }), ...(phone && { whatsapp: phone }), ...(email && { email }) };
  return Object.keys(c).length ? c : undefined;
}

/**
 * What a share carries of a contact: from a workspace's (already checked) or from a link or an online file (anyone can
 * write one), each field again: a name cut at 80 characters with no control characters, the number as digits only (8 to
 * 15), a valid email. Nothing valid: undefined, and the page shows no button.
 */
export function shareContact(raw: unknown): ShareContact | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' ? plainName(r.name).slice(0, NAME_MAX).replace(/\s*\u2014\s*/g, ', ') : '';
  const phone = typeof r.whatsapp === 'string' ? r.whatsapp.replace(/^\+/, '') : '';
  const email = typeof r.email === 'string' ? r.email.trim() : '';
  const c: ShareContact = {
    ...(name && { name }), ...(PHONE.test(phone) && { whatsapp: phone }), ...(email.length <= EMAIL_MAX && EMAIL.test(email) && { email }),
  };
  return Object.keys(c).length ? c : undefined;
}

/** Can a client reach the owner from this contact: a number or an email. A name alone is only "Prepared by". */
export const reachable = (c?: ShareContact) => !!(c?.whatsapp || c?.email);

// ---------- What a tap opens ----------

/** Every word of the request, English and Italian. No em dash. */
export const ASK_TEXT = {
  en: {
    request: 'Request a change', ask: 'Ask for a change', by: (n: string) => `Prepared by ${n}`, whatsapp: 'WhatsApp', email: 'Email',
    hello: (n?: string) => (n ? `Hello ${n},` : 'Hello,'), want: (board: string, client: string) => `I would like a change to ${board} (${client}).`,
    subject: (board: string) => `Change request: ${board}`,
    phase: (n: string) => `Phase ${n}`, milestone: (n: string) => `Milestone ${n}`,
    span: (a: string, b: string) => (a === b ? `on ${a}` : `from ${a} to ${b}`), due: (d: string) => `due ${d}`,
  },
  it: {
    request: 'Chiedi una modifica', ask: 'Chiedi una modifica', by: (n: string) => `Preparato da ${n}`, whatsapp: 'WhatsApp', email: 'Email',
    hello: (n?: string) => (n ? `Buongiorno ${n},` : 'Buongiorno,'), want: (board: string, client: string) => `vorrei una modifica su ${board} (${client}).`,
    subject: (board: string) => `Richiesta di modifica: ${board}`,
    phase: (n: string) => `Fase ${n}`, milestone: (n: string) => `Traguardo ${n}`,
    span: (a: string, b: string) => elide(a === b ? `il ${a}` : `dal ${a} al ${b}`),
    due: (d: string) => `scadenza ${d}`,
  },
} as const;

/** What a change is asked about: the whole share (no `item`), or one of its items, with its days (YYYY-MM-DD). */
export interface AskAbout {
  board: string; client: string; contact?: ShareContact; lang: Lang;
  /** The view's name as the page says it: "Plan", "Piano di lavoro", "Timeline", "Board", "Plan + Board". */
  view: string;
  /** The item as the client reads it: an activity's or a card's title, "Phase Design", "Milestone Go live". */
  item?: string;
  start?: string; last?: string;
  /** A card's due date, when it has no days. */
  due?: string;
}

/**
 * The message, short, in `lang`: a greeting (the owner's name when set), the project and the client, the view and the
 * item with its dates, then a blank line where the client writes. Line breaks are \n.
 */
export function askText(a: AskAbout): string {
  const T = ASK_TEXT[a.lang], day = (iso: string) => dayText(iso, a.lang);
  const when = a.start && a.last ? T.span(day(a.start), day(a.last)) : a.due ? T.due(day(a.due)) : '';
  const what = a.item ? `${a.view}: ${a.item}${when ? `, ${when}` : ''}.` : `${a.view}.`;
  return `${T.hello(a.contact?.name)}\n${T.want(a.board, a.client)}\n${what}\n\n`;
}

/** The addresses a tap opens, for the channels the contact has: wa.me with the message, mailto with a subject and the message. */
export function askHrefs(a: AskAbout): { whatsapp?: string; email?: string } {
  const c = a.contact, text = askText(a);
  return {
    ...(c?.whatsapp && { whatsapp: `https://wa.me/${c.whatsapp}?text=${encodeURIComponent(text)}` }),
    // A mail body breaks its lines with CRLF (RFC 6068).
    ...(c?.email && { email: `mailto:${c.email}?subject=${encodeURIComponent(ASK_TEXT[a.lang].subject(a.board))}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}` }),
  };
}
