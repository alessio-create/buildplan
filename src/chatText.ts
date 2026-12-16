/*
 * How Claude's words read in the chat: blocks (paragraphs, lists, short labels) and bold spans, from the little
 * markdown its prompt allows. Nothing else is read as markup, so a stray "#" or "*" shows as typed.
 */

export type Block = { kind: 'p' | 'label' | 'ul' | 'ol'; lines: string[] };

const BULLET = /^\s*[-•*]\s+/;
const NUMBER = /^\s*\d{1,2}[.)]\s+/;

/** The blocks of an answer: a blank line ends a paragraph, a line "- " or "1. " a list item, a short line ending in ":" a label. */
export function blocksOf(text: string): Block[] {
  const out: Block[] = [];
  const push = (kind: Block['kind'], line: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind !== 'label') last.lines.push(line);
    else out.push({ kind, lines: [line] });
  };
  let gap = true;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { gap = true; continue; }
    if (BULLET.test(line)) push('ul', line.replace(BULLET, ''));
    else if (NUMBER.test(line)) push('ol', line.replace(NUMBER, ''));
    else if (line.length <= 60 && /:$/.test(line.trim())) push('label', line.trim().replace(/:$/, ''));
    else {
      const last = out[out.length - 1];
      // A line straight under a paragraph continues it; after a list or a label it starts a new one.
      if (!gap && last?.kind === 'p') last.lines.push(line.trim());
      else out.push({ kind: 'p', lines: [line.trim()] });
    }
    gap = false;
  }
  return out;
}

/** A line cut into plain text and **bold** spans: [text, bold, text, …], bold at the odd places. */
export const spansOf = (line: string): string[] => {
  // A bold still being streamed ("**Intake fo", "**Intake form*") shows as plain text until it closes.
  const open = (line.match(/\*\*/g) ?? []).length % 2 === 1;
  return (open ? line.replace(/\*\*([^*]*)\*?$/, '$1') : line).split(/\*\*(.+?)\*\*/);
};

/** How long Claude worked, said short: "4 s", "1 min 12 s". */
export const tookText = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
};
