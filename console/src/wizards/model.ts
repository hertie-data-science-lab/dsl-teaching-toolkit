// What the wizards derive and decide, as pure functions: org and repo names (research/07
// section 1), terms, which step a wizard opens at (inputs.md rule 8), the two forbidden
// format pairs (research/06 C1, C2) and the request args each wizard sends.

import { neverMaterial } from '../edit/badges';
import { compileAll, withheldBy } from '../edit/glob';
import type { TreeEntry } from '../github/client';
import { seasonOf, termRank } from '../model/catalogue';
import { termOf } from '../model/discovery';
import { kebab } from '../model/format';
import { DEFAULT_FORMATS, HANDLE_RE, SUBMIT_VIA_DEFAULT } from '../model/policy';
import { defaultStarter, type Starter } from '../tiers/grading';
import type { Values } from '../tiers/types';

/** The lab's bot: an owner of every course and semester org until the console app replaces it. */
export const BOT = 'hertie-dsl-bot';

/** The console app's slug (`VITE_GH_APP_SLUG`); empty in a build without one, which drops the install step. */
export const APP_SLUG: string = (import.meta.env as { VITE_GH_APP_SLUG?: string } | undefined)?.VITE_GH_APP_SLUG ?? '';

export const NEW_ORG_URL = 'https://github.com/account/organizations/new?plan=free';

/** The app's install page for one org, straight to its permissions when the org's id is known. */
export function installUrl(slug: string, orgId: number | null): string {
  const base = `https://github.com/apps/${encodeURIComponent(slug)}/installations/new`;
  return orgId === null ? base : `${base}/permissions?target_id=${orgId}`;
}

export const peopleUrl = (org: string) => `https://github.com/orgs/${encodeURIComponent(org)}/people`;

/** `hertie-<course-slug>-<code>`: lower case, no year; the code is folded to lower case. */
export function courseOrgName(name: string, code: string): string {
  const parts = ['hertie', kebab(name), kebab(code)].filter(Boolean);
  return parts.join('-');
}

/** The course slug inside a course org's name: `hertie-dsl-demo-course-e1234` -> `dsl-demo-course`. */
export function courseSlugOf(org: string, code: string): string {
  let s = org.toLowerCase().replace(/^hertie-/, '');
  const c = kebab(code);
  if (c && s.endsWith(`-${c}`)) s = s.slice(0, -(c.length + 1));
  return s;
}

/** `hertie-<course-slug>-<termtag>`. */
export function cohortOrgName(courseOrg: string, code: string, term: string): string {
  return `hertie-${courseSlugOf(courseOrg, code)}-${term}`;
}

export const TERM_RE = /^[fs]\d{4}$/;

export function termLabel(term: string): string {
  return termOf(term).label;
}

/** The semester after `term`: f2026 -> s2027 -> f2027. */
export function nextTerm(term: string): string {
  const k = seasonOf(term);
  if (k?.season === 'f') return `s${k.year + 1}`;
  return k?.season === 's' ? `f${k.year}` : term;
}

/** The semester before `term`: f2026 -> s2026 -> f2025. */
export function prevTerm(term: string): string {
  const k = seasonOf(term);
  if (k?.season === 's') return `f${k.year - 1}`;
  return k?.season === 'f' ? `s${k.year}` : term;
}

/** The semester a course starts next, from the date: Fall from January to July, else next Spring. */
export function upcomingTerm(now: number): string {
  const d = new Date(now);
  return d.getUTCMonth() <= 6 ? `f${d.getUTCFullYear()}` : `s${d.getUTCFullYear() + 1}`;
}

/**
 * Terms a new semester can be for, oldest first: the first three not taken, from the one
 * running now (the one before `upcomingTerm`), so a course registered mid-semester can set
 * that semester up too.
 */
export function cohortTerms(existing: string[], now: number): string[] {
  const out: string[] = [];
  for (let t = prevTerm(upcomingTerm(now)); out.length < 3; t = nextTerm(t)) if (!existing.includes(t)) out.push(t);
  return out;
}

/** The term New semester starts on: the upcoming one, or the first free one after it. */
export function defaultCohortTerm(terms: string[], now: number): string {
  const up = termRank(upcomingTerm(now));
  return terms.find((t) => termRank(t) >= up) ?? terms[0];
}

/** The fYYYY / sYYYY term an org name carries, as the engine reads it (`course.semester_of`); null when it has none. */
export function orgTerm(org: string): string | null {
  return /[fs]\d{4}/.exec(org.toLowerCase())?.[0] ?? null;
}

/** Terms a template or materials repo can be for: every semester's, newest first, then the next. */
export function contentTerms(existing: string[], now: number): string[] {
  const next = existing.length ? nextTerm(existing[0]) : upcomingTerm(now);
  return [...existing, next].filter((t, i, a) => a.indexOf(t) === i);
}

/** Room left for `-<handle>` on every student copy (`scaffold._TEMPLATE_SLUG_MAX`). */
const MAX_SLUG = 60;

/**
 * `assignment-<name>`, as `scaffold.template_repo` names a template (decision 0014): lower
 * case, every run of anything but letters and digits one `-`, a leading word "assignment"
 * not said twice. "" when nothing of the name is left.
 */
export function templateRepo(name: unknown): string {
  let slug = String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  slug = slug.replace(/^assignment(-|$)/, '').slice(0, MAX_SLUG).replace(/^-+|-+$/g, '');
  return slug ? `assignment-${slug}` : '';
}

/** A name that carries an ordinal ("Assignment 3", "A2: trees", "3. Trees"), which the schedule adds by itself. */
export function ordinalInName(name: unknown): boolean {
  const t = String(name ?? '');
  return /\b(assignment|a)[\s_-]*\d+\b/i.test(t) || /^\s*\d/.test(t);
}

export const ORDINAL_WARNING =
  "The number is set when the assignment joins a semester's schedule: an assignment numbered 3 becomes assignment-3, and each student's copy assignment-3-<handle>. Keep the number in the name anyway?";

/** The semesters a template can be added to: the live ones, newest first. */
export function liveSemesters<T extends { term: string }>(cohorts: T[], live: (c: T) => boolean): T[] {
  return cohorts.filter(live).sort((a, b) => termRank(b.term) - termRank(a.term));
}

export function materialsRepo(term: string): string {
  return `course-materials-${term}`;
}

// ------------------------------------------------------------------ steps

/**
 * The step a wizard shows when asked for `requested` (1-based): any step up to the first one
 * not yet done, never past it. A step whose predicate is already true is skipped on the way.
 */
export function openAt(done: boolean[], requested?: number): number {
  const first = done.findIndex((d) => !d);
  const limit = first < 0 ? done.length : first + 1;
  if (!requested || requested < 1) return limit;
  return Math.min(requested, limit);
}

/** The fields of one step as a stable string: a step stays verified only while they do. */
export function signature(v: Values, keys: string[]): string {
  return JSON.stringify(keys.map((k) => v[k] ?? null));
}

/**
 * `verified` with step `k` stamped `sig`. A step continued with changed answers drops the
 * stamps after it: they were confirmed against the old answers, and an optional step left
 * empty would otherwise still match and show done before the person reaches it again.
 */
export function stamp(verified: Record<string, string>, k: number, sig: string): Record<string, string> {
  if (verified[k] === sig) return verified;
  return { ...Object.fromEntries(Object.entries(verified).filter(([s]) => Number(s) < k)), [k]: sig };
}

// ------------------------------------------------------------------ New assignment

/**
 * Why `f` cannot be added to `formats` now, or null when it can: "none" stands alone, R
 * Markdown and Quarto never go together (C1), a notebook and Python files never go together
 * while tests run (C2).
 */
export function formatBlock(formats: string[], f: string, autograde: boolean): string | null {
  if (formats.includes(f)) return null;
  if (f === 'none') return null; // ticking it clears the rest
  if (formats.includes('none')) return '“No starter file” stands alone.';
  if ((f === 'qmd' && formats.includes('rmd')) || (f === 'rmd' && formats.includes('qmd'))) return 'R Markdown and Quarto cannot be combined.';
  if (autograde && ((f === 'py' && formats.includes('ipynb')) || (f === 'ipynb' && formats.includes('py')))) return 'A notebook and Python files together cannot run automatic tests.';
  return null;
}

/** Why automatic tests cannot be switched on, or null when they can. */
export function autogradeBlock(v: Values): string | null {
  const formats = (v.formats as string[] | undefined) ?? [];
  if (v.submit_via === 'shared_dropbox_repo') return 'A shared drop box holds every student’s work in one repo, so tests cannot run per student.';
  if (formats.includes('ipynb') && formats.includes('py')) return 'A notebook and Python files together cannot run automatic tests. Pick one format to turn tests on.';
  if (formats.length && formats.every((f) => f === 'latex' || f === 'none'))
    return 'A written report has no code for tests to run. Pick a notebook or code format to turn tests on.';
  return null;
}

/** The two refused combinations, whichever way they were reached (a resumed draft, say). */
export function formatError(v: Values): string | null {
  const f = (v.formats as string[] | undefined) ?? [];
  if (!f.length) return 'Choose at least one.';
  if (f.includes('none') && f.length > 1) return '“No starter file” stands alone.';
  if (f.includes('rmd') && f.includes('qmd')) return 'R Markdown and Quarto cannot be combined.';
  if (v.autograde === 'true' && f.includes('ipynb') && f.includes('py')) return 'A notebook and Python files together cannot run automatic tests.';
  return null;
}

/** Toggle `f` in the picker; ticking "No starter file" clears the rest. */
export function toggleFormat(formats: string[], f: string): string[] {
  if (formats.includes(f)) return formats.filter((x) => x !== f);
  if (f === 'none') return ['none'];
  return [...formats.filter((x) => x !== 'none'), f];
}

/** The starter the wizard creates with: the choice made, else decision 0028 rule 1 from the tests answer. */
export function starterChoice(v: Values): Starter {
  if (v.starter === 'derived' || v.starter === 'handwritten') return v.starter;
  return defaultStarter(!autogradeBlock(v) && v.autograde === 'true');
}

/** The `assignment.create` args (schemas/ops.json): the name and the template's own keys. No
 * number and no semester (decision 0014); an import is the console's, after creation. */
export function assignmentArgs(v: Values): Record<string, unknown> {
  const group = v.type === 'group';
  const submit = v.submit_via ?? SUBMIT_VIA_DEFAULT;
  return {
    name: typeof v.name === 'string' ? v.name.trim() : v.name,
    type: group ? 'group' : 'individual',
    submit_via: submit,
    formats: ((v.formats as string[] | undefined) ?? DEFAULT_FORMATS).join(','),
    autograde: !autogradeBlock(v) && v.autograde === 'true',
    starter: starterChoice(v),
  };
}

/** The `materials.create` args for the New materials form. */
export function materialsArgs(v: Values): Record<string, unknown> {
  return v.copy_from ? { semester: v.term, copy_from: v.copy_from } : { semester: v.term };
}

// ------------------------------------------------------------------ New assignment: import

export interface SourceRepo {
  owner: string;
  repo: string;
}

/** `owner/repo`, or a GitHub URL of it (any page of it, `.git` or not); null for anything else. */
export function parseSource(text: unknown): SourceRepo | null {
  const t = String(text ?? '').trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '').replace(/^git@github\.com:/i, '');
  const [owner = '', second = ''] = t.split('/');
  const repo = second.split(/[?#]/)[0].replace(/\.git$/, '');
  return HANDLE_RE.test(owner) && /^[A-Za-z0-9._-]{1,100}$/.test(repo) && repo !== '.' && repo !== '..' ? { owner, repo } : null;
}

/** What goes to students on `main` never includes these: they start unticked (repos.PUBLICATION_DENYLIST). */
export const IMPORT_UNTICKED_MAIN = ['solution', 'solutions', 'tests', 'grading_config.yml', 'grading.yml', '.env', '.env.*'];
/** The solution branch keeps its tests and model answer; only secrets start unticked. */
export const IMPORT_UNTICKED_SOLUTION = ['.env', '.env.*'];

/**
 * A path an import never copies, and the word the tree shows for it: never-material names;
 * the workflows the toolkit seeds (the hand-out button, aimed at this template); and, on
 * `solution`, grading_config.yml, which this wizard writes from its own answers.
 */
export function importFixed(branch: 'main' | 'solution'): (path: string) => string | null {
  return (path) =>
    neverMaterial(path) ? 'never copied'
    : path === '.github/workflows' || path.startsWith('.github/workflows/') ? 'set by the toolkit'
    : branch === 'solution' && path === 'grading_config.yml' ? 'set by this wizard'
    : null;
}

/** `importFixed` for one listed branch, with its submodules shown as never copied (a copy writes blobs only). */
export function sourceFixed(branch: 'main' | 'solution', entries: TreeEntry[]): (path: string) => string | null {
  const submodules = new Set(entries.filter((e) => e.type === 'commit').map((e) => e.path));
  const base = importFixed(branch);
  return (path) => (submodules.has(path) ? 'not copied' : base(path));
}

/** The files a copy takes: every blob of the source tree that is not fixed and not left out by a line. */
export function tickedEntries(entries: TreeEntry[], lines: string[], fixed: (path: string) => string | null): TreeEntry[] {
  const rules = compileAll(lines);
  return entries.filter((e) => e.type === 'blob' && !fixed(e.path) && !withheldBy(rules, e.path));
}
