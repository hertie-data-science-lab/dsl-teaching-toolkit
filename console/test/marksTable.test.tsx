// @vitest-environment happy-dom
// Marks as a CSV: the semester's table (Download marks), and a file read as edits to one
// assignment's grid (Import marks; its dialog is in marking.test.tsx).

import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readTable, writeTable } from '../src/edit/csv';
import { YamlText } from '../src/edit/yamlText';
import { EnvCtx, type Env } from '../src/env';
import { GitHubClient } from '../src/github/client';
import type { Course } from '../src/model/discovery';
import { readSheet, readTold, sheetUnits, toldPath } from '../src/model/marks';
import { marksTable, planImport, type ImportTarget, type MarkedAssignment } from '../src/model/marksTable';
import { ROSTER_PATH, STUDENTS_FILE } from '../src/model/names';
import { parseRoster } from '../src/model/people';
import { StatusStore } from '../src/model/status';
import type { Assignment, Status } from '../src/model/types';
import { DispatchAdapter } from '../src/ops/adapter';
import { OpsSession } from '../src/ops/session';
import { AssignmentsScreen } from '../src/screens/Assignments';
import example from './fixtures/status.example.json';
import { FakeGitHub, fileBody } from './fake';
import { rosterFiles } from './roster';
import { StaticFiles } from './staticFiles';

const ORG = 'hertie-dsl-demo-f2026';
const ROSTER = rosterFiles(ORG, [
  'email,name,role,github_handle',
  'zoe@x.org,Zoe,enrolled,',
  'Ben@x.org,"Kay, Ben",enrolled,Ben-K',
  'ada@x.org,Ada,enrolled,ada-l',
  'aud@x.org,Aud,auditor,aud-t',
].join('\n'));
const STUDENTS = ROSTER[`${ORG}/semester-config/${STUDENTS_FILE}`], SYSTEM = ROSTER[`${ORG}/semester-config/${ROSTER_PATH}`];
const roster = (extra = '') => parseRoster(STUDENTS + extra, SYSTEM).rows;

const SOLO = 'submissions:\n  ada-l:\n    info:\n      days_late: 2\n    score_individual:\n      Q1: 8\n      Q2: 2\n    adjustment_individual: 1\n  ben-k:\n    info:\n      days_late: 0\n    score_individual:\n      Q1: 5\n      Q2:\n    adjustment_individual:\n';
const FLAT = 'submissions:\n  ada-l:\n    info:\n      days_late: 1\n    score_individual: 50\n  ben-k:\n    info:\n      days_late: 0\n    score_individual:\n';
const TEAM = 'teams:\n  geneva:\n    info:\n      days_late: 0\n    score_group:\n      Q1: 7\n    members:\n      ada-l:\n        adjustment_individual: 2\n      ben-k:\n        adjustment_individual:\n';

const marked = (slug: string, text: string | null, over: Partial<MarkedAssignment> = {}): MarkedAssignment => {
  const doc = new YamlText(text ?? '').toJS();
  return { slug, sheet: text === null ? null : readSheet(text, doc), blocks: sheetUnits(doc), told: readTold(null), questions: null, rate: 0.1, external: false, ...over };
};
const Q = { Q1: 10, Q2: { points: 5, file: 'report.tex' } };

describe('the semester’s marks as a table', () => {
  it('has a row per enrolled student by email, the not-joined one with no handle, and no auditor', () => {
    const t = marksTable(roster(), []);
    expect(writeTable(t)).toBe('hertie_email,name,github_handle\nada@x.org,Ada,ada-l\nBen@x.org,"Kay, Ben",Ben-K\nzoe@x.org,Zoe,\n');
  });

  it('gives an assignment with questions its final grade, points per question and lateness', () => {
    const t = marksTable(roster(), [marked('a1', SOLO, { questions: Q })]);
    expect(t.header.slice(3)).toEqual(['a1', 'a1:returned', 'a1:score', 'a1:Q1', 'a1:Q2', 'a1:days_late', 'a1:penalty']);
    expect(t.rows[0]).toMatchObject({ a1: '9', 'a1:returned': 'no', 'a1:score': '10', 'a1:Q1': '8', 'a1:Q2': '2', 'a1:days_late': '2', 'a1:penalty': '−20%' });
    expect(t.rows[1]).toMatchObject({ a1: '5', 'a1:Q1': '5', 'a1:Q2': '' });
    expect(writeTable(t).split('\n')[3]).toBe('zoe@x.org,Zoe,,,,,,,,');
  });

  it('gives an assignment with one score that score beside the final grade, and an unmarked one blanks', () => {
    const t = marksTable(roster(), [marked('exam', FLAT)]);
    expect(t.header.slice(3)).toEqual(['exam', 'exam:returned', 'exam:score', 'exam:days_late', 'exam:penalty']);
    expect(t.rows[0]).toMatchObject({ exam: '45', 'exam:score': '50', 'exam:days_late': '1' });
    expect(t.rows[1]).toMatchObject({ exam: '', 'exam:returned': '', 'exam:score': '' });
  });

  it('keeps a single score typed before the questions were declared, a word too', () => {
    const t = marksTable(roster(), [marked('a1', FLAT.replace(/score_individual:$/m, 'score_individual: pass'), { questions: Q })]);
    expect(t.rows[0]).toMatchObject({ a1: '45', 'a1:score': '50', 'a1:Q1': '', 'a1:Q2': '' });
    expect(t.rows[1]).toMatchObject({ a1: 'pass', 'a1:score': 'pass' });
  });

  it('gives each member the team’s points and their own final grade', () => {
    const t = marksTable(roster(), [marked('a2', TEAM, { questions: { Q1: 10 } })]);
    expect(t.rows.map((r) => [r.a2, r['a2:Q1']])).toEqual([['9', '7'], ['7', '7'], [undefined, undefined]]);
  });

  it('says a mark is returned while the sheet and the late rate are what the student was last told', () => {
    const flags = (told: string, over: Partial<MarkedAssignment> = {}) => marksTable(roster(), [marked('a1', SOLO, { questions: Q, told: readTold(told), ...over })]).rows.map((r) => r['a1:returned'] ?? '');
    expect(flags(`late_penalty_per_day: 10%\n${SOLO}`)).toEqual(['yes', 'yes', '']);
    expect(flags(`late_penalty_per_day: 10%\n${SOLO.replace('Q1: 5', 'Q1: 4')}`)).toEqual(['yes', 'no', '']);
    expect(flags(`late_penalty_per_day: 10%\n${SOLO}`, { rate: 0.2 })).toEqual(['no', 'yes', '']); // only the late one moves
  });

  it('keeps the columns of an assignment not handed out yet, blank', () => {
    const t = marksTable(roster(), [marked('a3', null, { questions: Q }), marked('exam', FLAT)]);
    expect(t.header[3]).toBe('a3');
    expect(t.rows[0].a3).toBeUndefined();
    expect(t.rows[0].exam).toBe('45');
  });
});

describe('a file of marks as edits to the grid', () => {
  const target = (text: string, questions: string[], extra = ''): ImportTarget => ({ slug: 'a1', questions, units: readSheet(text, new YamlText(text).toJS()).units, students: roster(extra), scoreOf: (u) => u.score });
  const plan = (csv: string, t = target(SOLO, ['Q1', 'Q2'])) => planImport(readTable(csv), t);
  const Q1 = (handle: string) => ['submissions', handle, 'score_individual', 'Q1'];

  it('matches by email whatever its case, before the handle', () => {
    expect(plan('github_handle,Hertie_Email,Q1\nada-l,BEN@X.ORG,6\n')).toMatchObject({ keyColumn: 'Hertie_Email', matched: 1, changed: 1, edits: [[Q1('ben-k'), 6]] });
    expect(plan('email,Q1\nada@x.org,6\n').edits).toEqual([[Q1('ada-l'), 6]]);
  });

  it('matches by handle where the file has no email', () => {
    expect(plan('github_handle,Q1\nBEN-K,6\nnobody,1\n')).toMatchObject({ matched: 1, edits: [[Q1('ben-k'), 6]], unmatched: [{ key: 'nobody', why: 'not on this mark sheet' }] });
  });

  it('matches the part of an email before the @, in the first column where none is named, and refuses one two students share', () => {
    expect(plan('student,Q1\nada,6\n')).toMatchObject({ keyColumn: 'student', edits: [[Q1('ada-l'), 6]] });
    expect(plan('student,Q1\nada,6\n', target(SOLO, ['Q1', 'Q2'], 'ada@y.org,Other Ada,enrolled\n'))).toMatchObject({ matched: 0, edits: [], unmatched: [{ key: 'ada', why: 'more than one student' }] });
  });

  it('reads an unnamed first column as a handle too, and refuses one that is another student’s email', () => {
    expect(plan('student,Q1\nada-l,6\n').edits).toEqual([[Q1('ada-l'), 6]]);
    const refused = { matched: 0, edits: [], unmatched: [{ key: 'ada-l', why: 'more than one student' }] };
    const sheet = `${SOLO}  cy-d:\n    score_individual:\n      Q1:\n      Q2:\n`;
    const t = target(sheet, ['Q1', 'Q2']);
    // cy-d's email is ada-l@…: on the sheet, then not joined yet.
    const cy = { ...t.students[0], email: 'ada-l@y.org', name: 'Cy', handle: 'cy-d' };
    expect(plan('student,Q1\nada-l,6\n', { ...t, students: [...t.students, cy] })).toMatchObject(refused);
    expect(plan('student,Q1\nada-l,6\n', { ...t, students: [...t.students, { ...cy, handle: '' }] })).toMatchObject(refused);
    // A named column keeps its one meaning.
    expect(plan('github_handle,Q1\nada-l,6\n', { ...t, students: [...t.students, cy] }).edits).toEqual([[Q1('ada-l'), 6]]);
    expect(plan('email,Q1\nada-l,6\n', { ...t, students: [...t.students, cy] }).edits).toEqual([[Q1('cy-d'), 6]]);
  });

  it('names every row it cannot place, a student given twice included', () => {
    const p = plan('email,Q1\naud@x.org,1\nzoe@x.org,1\nwho@x.org,1\n,1\nada@x.org,1\nada,2\n');
    expect(p.unmatched).toEqual([
      { key: 'aud@x.org', why: 'not an enrolled student' }, { key: 'zoe@x.org', why: 'has not joined yet' }, { key: 'who@x.org', why: 'not an enrolled student' },
      { key: 'line 5', why: 'blank' }, { key: 'ada@x.org', why: 'more than once in the file' }, { key: 'ada', why: 'more than once in the file' },
    ]);
    expect(p.edits).toEqual([]);
  });

  it('counts blanks filled and marks changed, and never clears a mark with a blank', () => {
    expect(plan('email,Q1,Q2\nada@x.org,,\nben@x.org,5.0,3\n')).toMatchObject({ matched: 2, filled: 1, changed: 0, edits: [[['submissions', 'ben-k', 'score_individual', 'Q2'], 3]] });
    expect(plan('email,Q1,Q2\nada@x.org,9,\n')).toMatchObject({ filled: 0, changed: 1, edits: [[Q1('ada-l'), 9]] });
  });

  it('reports columns the assignment does not declare, and leaves out what is not a number', () => {
    expect(plan('email,name,Q1,Q9,note\nada@x.org,Ada,x,3,hi\n')).toMatchObject({ ignored: ['Q9', 'note'], invalid: [{ key: 'ada@x.org', column: 'Q1', value: 'x' }], edits: [] });
    expect(plan('email,Q9\nada@x.org,3\n')).toMatchObject({ error: 'No column is named after a question of this assignment (Q1, Q2).', ignored: ['Q9'], edits: [] });
    expect(plan('email,Q1,Q1\nada@x.org,3,4\n').error).toBe('The file has more than one column named Q1.');
    expect(plan('Q1,Q2\n3,4\n').error).toMatch(/^No column says who each row is/);
  });

  it('reads one score by score or the assignment’s key, a word allowed as in the grid', () => {
    const flat = target(FLAT, []);
    expect(plan('email,score\nben@x.org,pass\n', flat).edits).toEqual([[['submissions', 'ben-k', 'score_individual'], 'pass']]);
    expect(plan('email,a1\nada@x.org,60\n', flat)).toMatchObject({ changed: 1, edits: [[['submissions', 'ada-l', 'score_individual'], 60]] });
    expect(plan('email,Q1\nada@x.org,60\n', flat).error).toContain('Set points per question');
  });

  it('counts a single score that points per question would replace as a change', () => {
    expect(plan('email,Q1,Q2\nada@x.org,6,7\n', target(FLAT, ['Q1', 'Q2']))).toMatchObject({ filled: 2, changed: 1 });
  });

  it('changes nothing when a download is imported back, a late student’s one score included', () => {
    const solo = writeTable(marksTable(roster(), [marked('a1', SOLO, { questions: Q })]));
    expect(plan(solo)).toMatchObject({ error: '', matched: 2, edits: [], invalid: [], ignored: [] });
    const flat = writeTable(marksTable(roster(), [marked('a1', FLAT)]));
    expect(plan(flat, target(FLAT, []))).toMatchObject({ error: '', matched: 2, edits: [], ignored: [] });
    // A single score under declared questions stays; another assignment's columns are named as ignored.
    const mixed = writeTable(marksTable(roster(), [marked('a1', FLAT, { questions: Q }), marked('b2', null)]));
    expect(plan(mixed, target(FLAT, ['Q1', 'Q2']))).toMatchObject({ error: '', matched: 2, edits: [], ignored: ['b2', 'b2:returned', 'b2:score', 'b2:days_late', 'b2:penalty'] });
  });
});

describe('Download marks', () => {
  let root: HTMLElement | null = null;
  const unmount = () => {
    if (root) render(null, root);
    root?.remove();
    root = null;
  };
  afterEach(() => {
    unmount();
    vi.restoreAllMocks();
  });
  const course: Course = { org: 'hertie-dsl-demo-course-e1234', name: 'Machine Learning', code: 'E1234', description: '', write: true, admins: [], cohorts: [], meta: {} };
  const base = (example as unknown as Status).assignments![0];
  const a: Assignment = { ...base, slug: 'a1', template: 'a1-f2026', settings: { late_penalty_per_day: { value: '10%', source: 'institution' } } };
  const status: Status = { ...(example as unknown as Status), assignments: [a] };

  /** Opens Assignments, presses Download marks, and gives the CSV saved and its file name. */
  async function download(gh: FakeGitHub) {
    const saved: { blob?: Blob; name?: string } = {};
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => { saved.blob = b as Blob; return 'blob:marks'; });
    vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
      if (this instanceof HTMLAnchorElement) saved.name = this.download;
      else this.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const client = new GitHubClient({ token: () => 't', fetch: gh.fetch });
    const files = new StaticFiles({ [`${ORG}/semester-config/schedule.yml`]: 'assignments:\n  a1:\n    template: a1-f2026\n' });
    const env: Env = { client, user: { login: 'a-example', id: 1, name: null, email: null, avatar_url: '' }, ops: new OpsSession(new DispatchAdapter(client, () => 'a-example')), statuses: new StatusStore(client), files, pollMs: 0 };
    root = document.createElement('div');
    document.body.appendChild(root);
    await act(() => render(<EnvCtx.Provider value={env}><AssignmentsScreen course={course} cohort={{ org: ORG, term: 'f2026', termLabel: 'Fall 2026' }} loaded={{ kind: 'ready', status, sha: 's', stale: [] }} files={files} now={Date.parse('2026-10-09T10:00:00+02:00')} /></EnvCtx.Provider>, root!));
    await act(() => [...root!.querySelectorAll('button')].find((b) => b.textContent === 'Download marks')!.click());
    for (let i = 0; i < 100 && !saved.name && !root.querySelector('.check-line.bad'); i++) await act(() => new Promise((r) => setTimeout(r, 0)));
    return saved;
  }
  const github = (config: string | null = 'questions:\n  Q1: 10\n  Q2: 5\n') => new FakeGitHub()
    .on('GET', /\/contents\/students\.csv/, fileBody(STUDENTS_FILE, STUDENTS))
    .on('GET', /\/contents\/\.system\/roster\.csv/, fileBody(ROSTER_PATH, SYSTEM))
    .on('GET', /\/contents\/grading_config\.yml/, () => (config === null ? { status: 404 } : { body: fileBody('grading_config.yml', config) }));

  it('saves the sheets as one file, writing nothing to GitHub', async () => {
    const gh = github().on('GET', /\/contents\/grading_sheets\/a1\.yml/, fileBody('a1.yml', SOLO)).on('GET', new RegExp(`/contents/${toldPath('a1')}`), fileBody('told', SOLO));
    const saved = await download(gh);
    expect(saved.name).toBe(`${ORG}-marks-2026-10-09.csv`);
    expect((await saved.blob!.text()).split('\n').slice(0, 2)).toEqual(['hertie_email,name,github_handle,a1,a1:returned,a1:score,a1:Q1,a1:Q2,a1:days_late,a1:penalty', 'ada@x.org,Ada,ada-l,9,yes,10,8,2,2,−20%']);
    expect(gh.seen.every((s) => s.method === 'GET')).toBe(true);
  });

  it('downloads nothing when a sheet cannot be read, and says so', async () => {
    const saved = await download(github().on('GET', /\/contents\/grading_sheets/, () => ({ status: 403, body: { message: 'Forbidden' } })));
    expect(saved.name).toBeUndefined();
    expect(root!.querySelector('.check-line.bad')!.textContent).toContain('Nothing was downloaded: ');
  });

  it('downloads nothing when the questions of a sheet marked per question are not known', async () => {
    const withSheet = (config: string | null, sheet: string) => download(github(config).on('GET', /\/contents\/grading_sheets/, fileBody('a1.yml', sheet)));
    const said = () => root!.querySelector('.check-line.bad')!.textContent;
    expect((await withSheet('questions: [', SOLO)).name).toBeUndefined();
    expect(said()).toBe('Nothing was downloaded: the grading_config.yml of Assignment 2: Regression does not parse');
    unmount();
    expect((await withSheet(null, SOLO)).name).toBeUndefined();
    expect(said()).toBe('Nothing was downloaded: Assignment 2: Regression is marked per question, but its grading_config.yml names no questions');
    unmount();
    // No grading_config.yml is one score per student.
    expect((await withSheet(null, FLAT)).name).toBe(`${ORG}-marks-2026-10-09.csv`);
  });
});
