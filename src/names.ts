// How a card is named, the same on every board: the rule (said in the agent tools' descriptions) and the checks the
// tools answer with when an agent makes or renames a card. A hint, never a refusal: people name cards as they like.

/** The naming rule, as the agent tools say it. */
export const NAMING = 'Name a card by its result: what exists or is decided when it is done («Landing del corso», «Approvazione LUMSA di nome e logo»), '
  + 'its first words telling it apart from the others (the Gantt shows about 30 characters), one colon at most for a detail. '
  + 'No date, month, quarter, week or sprint (the due date and the Gantt hold them), no phase, board or client in front (the phase label and the board hold them), '
  + 'no status word (the column holds it), no em dash, 70 characters at most, in the language of the people who read the board.';

const PERIOD = /^(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|january|february|march|april|may|june|july|august|september|october|november|december|q[1-4]|w\d{1,2}|week|settimana|sprint|fase \d|phase \d)\b/i;
const DATE = /\b\d{1,2}\/\d{1,2}\b|\b\d{4}-\d{2}-\d{2}\b/;
const STATUS = /\b(fatto|fatta|completato|completata|da fare|done|todo|to do|wip)\b/i;
const SEP = /^\s*[·:|\-\u2013\u2014]/;
const MAX = 70;

/** What to change in `title` to follow NAMING on `board`: none when it already does. */
export function nameNotes(title: string, board: { name: string; labels: { name: string; group: string }[] }): string[] {
  const t = title.trim();
  const notes: string[] = [];
  const lower = t.toLowerCase();
  if (PERIOD.test(t) || DATE.test(t)) notes.push('no date or period in the name: the due date and the Gantt hold it');
  for (const front of [board.name, ...board.labels.filter((l) => l.group === 'phase').map((l) => l.name)])
    if (front && lower.startsWith(front.toLowerCase()) && SEP.test(t.slice(front.length))) {
      notes.push(front === board.name ? 'no board name in front: the board holds it' : `no «${front}» in front: the phase label holds it`);
      break;
    }
  if (STATUS.test(t)) notes.push('no status word: the column holds it');
  if (t.includes('\u2014')) notes.push('no em dash: a colon or a comma');
  if (t.length > MAX) notes.push(`${MAX} characters at most (this is ${t.length})`);
  return notes;
}
