// The semester's marks as one CSV, and a CSV of marks as edits to one assignment's grid. Both are
// worked out in the browser from files the signed-in instructor can read; neither writes anything.

import type { Table } from '../edit/csv';
import { blank, isObj, type Path } from '../edit/yamlText';
import { plural, str } from './format';
import { cellValue, decimal, hasNews, noMark, studentMarks, unitDaysLate, type Person, type Sheet, type Told, type Unit } from './marks';
import { emailKey, isAuditor, sameHandle, type RosterRow } from './people';

/** The first columns, as the engine's semester grades file names them (gradebook._REGISTRAR_FIELDS). */
export const EMAIL_COLUMN = 'hertie_email';
const IDENTITY = [EMAIL_COLUMN, 'name', 'github_handle'];

/** One assignment as the download reads it: its saved sheet (null before the hand out) and what it is marked by. */
export interface MarkedAssignment {
  slug: string;
  sheet: Sheet | null;
  /** The sheet's blocks as written, by unit (`sheetUnits`), which `told` is compared with. */
  blocks: Record<string, unknown>;
  told: Told;
  questions: Record<string, unknown> | null;
  rate: number | null;
  external: boolean;
}

/** An assignment's column names: `<slug>` is the final grade, `score` what it is worked out from. */
const columnsOf = (slug: string, questions: string[]): string[] => [slug, ...['returned', 'score', ...questions, 'days_late', 'penalty'].map((c) => `${slug}:${c}`)];

/** One student's cells for one assignment: the unit they are in, their own final grade. */
function cellsOf(a: MarkedAssignment, handle: string): Record<string, string> {
  const mine = (pr: Person) => handle !== '' && sameHandle(pr.handle, handle);
  const u = a.sheet?.units.find((x) => x.people.some(mine));
  if (!u) return {};
  const days = unitDaysLate(u.info, a.external, u.daysLate);
  const m = studentMarks({
    group: a.sheet!.group, team: u.key, score: u.score, questions: a.questions, max: null, rate: a.rate, daysLate: days, latePenalty: u.latePenalty,
    adjustment: u.people.find(mine)!.adjustment, feedback: null, teamFeedback: null, questionFeedback: {},
  });
  return {
    [a.slug]: m.final,
    [`${a.slug}:returned`]: noMark(u.score) ? '' : hasNews(a.blocks[u.key], u.key, a.told, a.rate, days, u.latePenalty) ? 'no' : 'yes',
    [`${a.slug}:score`]: str(m.score['']) || m.total, // one score as typed (a word too), else the questions added up
    ...Object.fromEntries(Object.keys(a.questions ?? {}).map((q) => [`${a.slug}:${q}`, str(m.score[q])])),
    [`${a.slug}:days_late`]: str(m.daysLate),
    [`${a.slug}:penalty`]: m.penalty,
  };
}

/**
 * Every enrolled student's marks for the semester, as the sheets hold them now, returned or not.
 * The rows are the semester grades file's (gradebook.render_registrar_csv): auditors left out, a
 * student who has not joined a row with no handle, by email.
 */
export function marksTable(students: RosterRow[], assignments: MarkedAssignment[]): Table {
  const rows = students.filter((s) => !isAuditor(s)).map((s) => ({ s, key: emailKey(s.email) })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return {
    header: [...IDENTITY, ...assignments.flatMap((a) => columnsOf(a.slug, Object.keys(a.questions ?? {})))],
    rows: rows.map(({ s }) => ({ [EMAIL_COLUMN]: s.email, name: s.name, github_handle: s.handle, ...Object.assign({}, ...assignments.map((a) => cellsOf(a, s.handle))) })),
  };
}

/** The assignment an import fills: its declared questions (none: one score), its units, and each one's score as the grid shows it. */
export interface ImportTarget {
  slug: string;
  questions: string[];
  units: Unit[];
  students: RosterRow[];
  scoreOf: (u: Unit) => unknown;
}

export interface ImportPlan {
  /** Why nothing in the file can be read; '' when it can. */
  error: string;
  /** The column the rows were matched on. */
  keyColumn: string;
  matched: number;
  unmatched: { key: string; why: string }[];
  /** Columns that are neither this assignment's (a download's own included) nor who the student is. */
  ignored: string[];
  /** Cells that hold no number where points are needed: left out. */
  invalid: { key: string; column: string; value: string }[];
  /** Blank cells the import fills, and marks already in the grid it would change. */
  filled: number;
  changed: number;
  /** The cells to edit, as typing them would. */
  edits: [Path, string | number | null][];
}

const same = (a: unknown, b: string) => (decimal(a) !== null ? decimal(a) === decimal(b) : str(a).trim() === b);

/**
 * The unit an email names, or its part before the @ where one enrolled student has it; else why
 * there is none. With `handles` the key may be a GitHub handle too, and one that is a student's
 * handle and another's email names neither.
 */
function unitByEmail(key: string, t: ImportTarget, handles = false): Unit | string {
  const onSheet = handles ? unitByHandle(key, t) : undefined;
  const emailIs = (email: string) => emailKey(key.includes('@') ? email : email.split('@')[0]) === emailKey(key);
  const found = t.students.filter((s) => !isAuditor(s) && s.email && (emailIs(s.email) || (handles && sameHandle(s.handle, key))));
  if (!found.length) return onSheet ?? 'not an enrolled student';
  const unit = unitByHandle(found[0].handle, t);
  if (new Set(found.map((s) => emailKey(s.email))).size > 1 || (onSheet && onSheet !== unit)) return 'more than one student';
  return unit ?? (found[0].handle ? 'not on this mark sheet' : 'has not joined yet');
}

const unitByHandle = (handle: string, t: ImportTarget): Unit | undefined => (handle ? t.units.find((u) => sameHandle(u.key, handle)) : undefined);

/** What importing `table` would do to the grid of an individual assignment. A blank cell never clears a mark. */
export function planImport(table: Table, t: ImportTarget): ImportPlan {
  const { header } = table;
  const named = (...names: string[]) => names.map((n) => header.find((h) => h.toLowerCase() === n)).find((h) => h !== undefined);
  // With no column named for it, the first says who each row is, by email or handle.
  const namedKey = named(EMAIL_COLUMN, 'email', 'github_handle');
  const keyColumn = namedKey ?? header[0] ?? '';
  // Each mark to fill (null: the one score) and the file's column for it.
  const cols = (t.questions.length ? t.questions : [null])
    .map((q) => ({ q, column: (q === null ? [`${t.slug}:score`, 'score', t.slug] : [`${t.slug}:${q}`, q]).find((n) => header.includes(n)) }))
    .filter((c): c is { q: string | null; column: string } => c.column !== undefined);
  const used = cols.map((c) => c.column);
  const known = [keyColumn, ...used, ...columnsOf(t.slug, [])];
  const plan: ImportPlan = {
    error: '', keyColumn, matched: 0, unmatched: [], invalid: [], filled: 0, changed: 0, edits: [],
    ignored: header.filter((h) => h && !known.includes(h) && ![...IDENTITY, 'email'].includes(h.toLowerCase())),
  };
  const twice = [keyColumn, ...used].find((h) => header.filter((x) => x === h).length > 1);
  if (!cols.length)
    plan.error = t.questions.length
      ? `No column is named after a question of this assignment (${t.questions.join(', ')}).`
      : `There is no score column. This assignment has one score per student: name its column score. For points per question, declare the questions first with Set points per question.`;
  else if (used.includes(keyColumn)) plan.error = `No column says who each row is: add one named ${EMAIL_COLUMN}, email or github_handle.`;
  else if (twice !== undefined) plan.error = `The file has more than one column named ${twice}.`;
  if (plan.error) return plan;

  const rows = table.rows.map((row, i) => {
    const key = row[keyColumn].trim();
    const at = !key ? 'blank' : keyColumn.toLowerCase() === 'github_handle' ? unitByHandle(key, t) ?? 'not on this mark sheet' : unitByEmail(key, t, namedKey === undefined);
    return { row, key: key || `line ${table.lines?.[i] ?? i + 2}`, at };
  });
  for (const { row, key, at } of rows) {
    if (typeof at === 'string') {
      plan.unmatched.push({ key, why: at });
      continue;
    }
    // Which of two rows is right is not ours to say.
    if (rows.filter((r) => r.at === at).length > 1) {
      plan.unmatched.push({ key, why: 'more than once in the file' });
      continue;
    }
    plan.matched++;
    const score = t.scoreOf(at);
    let edited = false;
    for (const { q, column } of cols) {
      const raw = row[column].trim();
      if (!raw) continue;
      if (q !== null && decimal(raw) === null) {
        plan.invalid.push({ key, column, value: raw });
        continue;
      }
      const now = q !== null ? (isObj(score) ? score[q] : null) : score;
      if (same(now, raw)) continue;
      edited = true;
      if (q === null ? noMark(now) : blank(now)) plan.filled++;
      else plan.changed++;
      plan.edits.push([q === null ? at.scorePath : [...at.scorePath, q], cellValue(raw)]);
    }
    // Points per question take the place of a single score typed before the questions were declared.
    if (edited && t.questions.length && !isObj(score) && !blank(score)) plan.changed++;
  }
  return plan;
}

/** The preview's lines about what is left out: rows, columns and cells, each named. */
export function leftOut(p: ImportPlan): string[] {
  return [
    ...(p.unmatched.length ? [`${plural(p.unmatched.length, 'row')} not matched: ${p.unmatched.map((u) => `${u.key} (${u.why})`).join(', ')}`] : []),
    ...(p.invalid.length ? [`${plural(p.invalid.length, 'cell')} left out, not a number: ${p.invalid.map((c) => `${c.key} ${c.column} “${c.value}”`).join(', ')}`] : []),
    ...(p.ignored.length ? [`${plural(p.ignored.length, 'column')} ignored: ${p.ignored.join(', ')}`] : []),
  ];
}
