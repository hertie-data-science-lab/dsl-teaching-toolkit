// Marks as a CSV: Download marks (the whole semester, on Assignments) and Import marks (one
// assignment, over its Marks tab's grid). The file is made and read in the browser.

import { useEffect, useRef, useState } from 'preact/hooks';
import { readTable, writeTable, type Table } from '../edit/csv';
import type { SaveState } from '../edit/save';
import { YamlText, isObj } from '../edit/yamlText';
import { useEnv } from '../env';
import { penaltyOf } from '../model/assignment';
import { assignmentTitle, plural } from '../model/format';
import { readSheet, readTold, sheetUnits, toldPath } from '../model/marks';
import { EMAIL_COLUMN, leftOut, marksTable, type ImportPlan, type MarkedAssignment } from '../model/marksTable';
import { CONFIG_REPO, ROSTER_PATH, STUDENTS_FILE } from '../model/names';
import { parseRoster } from '../model/people';
import { scheduleFile } from '../model/settings';
import type { Assignment } from '../model/types';
import { CheckLine } from '../ui/bits';
import { SaveLine } from '../ui/edit';
import { Modal } from '../ui/Modal';
import { useObjectUrl } from '../ui/Viewer';
import { isExternal, sheetName } from './RunSettings';
import { parseConfig, todayOf, tzOf } from './common';
import type { ReadyProps } from './types';

/** Every assignment's marks in one CSV, from the sheets as saved now. A file that cannot be read stops it: a download is whole or not made. */
export function DownloadMarks({ p }: { p: ReadyProps }) {
  const env = useEnv();
  const org = p.cohort.org;
  const [state, setState] = useState<SaveState>({ kind: 'idle' });
  const [csv, setCsv] = useState<string | null>(null);
  const url = useObjectUrl(csv, 'text/csv');
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (url) link.current?.click();
  }, [url]);
  const schedule = scheduleFile(p.files, org);
  const list = p.status.assignments ?? [];
  const make = async () => {
    if (!env) return;
    setCsv(null);
    setState({ kind: 'busy', text: 'Reading the mark sheets…' });
    try {
      if (!schedule) throw new Error('schedule.yml could not be read');
      const read = async (path: string) => (await env.client.getContents(org, CONFIG_REPO, path))?.text ?? null;
      const one = async (a: Assignment): Promise<MarkedAssignment> => {
        const name = sheetName(p, a.slug);
        const [text, told, config] = await Promise.all([
          read(`grading_sheets/${name}.yml`), read(toldPath(name)),
          env.client.getContents(p.course.org, a.template, 'grading_config.yml', 'solution'),
        ]);
        const y = new YamlText(text ?? '');
        if (y.errors.length) throw new Error(`the mark sheet of ${assignmentTitle(a)} does not parse`);
        const doc = y.toJS(), cfg = parseConfig(config?.text ?? null);
        const sheet = text === null ? null : readSheet(text, doc), questions = isObj(cfg.questions) ? cfg.questions : null;
        // No grading_config.yml is one score per student, as on the Marks tab; one that does not parse, or a sheet that says otherwise, would lose the questions.
        if (sheet && new YamlText(config?.text ?? '').errors.length) throw new Error(`the grading_config.yml of ${assignmentTitle(a)} does not parse`);
        if (!questions && sheet?.units.some((u) => isObj(u.score))) throw new Error(`${assignmentTitle(a)} is marked per question, but its grading_config.yml names no questions`);
        return {
          slug: a.slug, sheet, blocks: sheetUnits(doc), told: readTold(told),
          questions, rate: penaltyOf(a), external: a.submit_shape === 'external' || isExternal(cfg),
        };
      };
      const [students, system, marked] = await Promise.all([read(STUDENTS_FILE), read(ROSTER_PATH), Promise.all(list.map(one))]);
      if (students === null) throw new Error(`there is no ${STUDENTS_FILE}`);
      const roster = parseRoster(students, system);
      if (roster.error) throw new Error(roster.error);
      setCsv(writeTable(marksTable(roster.rows, marked)));
      setState({ kind: 'idle' });
    } catch (e) {
      setState({ kind: 'bad', text: `Nothing was downloaded: ${e instanceof Error ? e.message : String(e)}` });
    }
  };
  return (
    <>
      <button class="btn quiet" type="button" disabled={!env || !list.length || schedule === 'loading' || state.kind === 'busy'} title="Every student’s marks for every assignment, returned or not, as one CSV" onClick={() => void make()}>Download marks</button>
      {url ? <a ref={link} hidden href={url} download={`${org}-marks-${todayOf(p.now, tzOf(p.status))}.csv`} /> : null}
      <SaveLine state={state} />
    </>
  );
}

/**
 * Import marks: choose a CSV, see what it would do to the grid, and fill the grid with it. It
 * writes nothing: the marks are unsaved edits, as typed ones are, until Save marks. `plan` is null
 * on a team assignment, which it does not take.
 */
export function ImportMarks({ plan, onFill, onClose }: { plan: ((t: Table) => ImportPlan) | null; onFill: (edits: ImportPlan['edits']) => void; onClose: () => void }) {
  const [file, setFile] = useState<{ name: string; table: Table } | null>(null);
  if (!plan)
    return <Modal title="Import marks" onClose={onClose}><p>Import is for individual assignments. Type a team’s marks into the grid.</p></Modal>;
  const onFile = async (f: File | undefined) => setFile(f ? { name: f.name, table: readTable(await f.text()) } : null);
  const r = file && plan(file.table);
  return (
    <Modal title="Import marks" onClose={onClose}>
      <div class="field">
        <label for="marks-file">CSV file, separated by commas, one row per student</label>
        <input type="file" id="marks-file" accept=".csv,text/csv" onChange={(e) => void onFile((e.target as HTMLInputElement).files?.[0])} />
      </div>
      <p class="footnote">Rows are matched by <code>{EMAIL_COLUMN}</code>, <code>email</code> or <code>github_handle</code>, else by the first column, read as an email or a handle; the part of an email before the @ is enough. A blank cell leaves the mark as it is. Nothing is saved until you press Save marks.</p>
      {r?.error ? <CheckLine cls="bad">{r.error}</CheckLine> : null}
      {file && r ? (
        <>
          <div class="diff">
            <b>{file.name} against the grid</b>
            {r.error ? null : (
              <>
                <span>{plural(r.matched, 'row')} matched on {r.keyColumn}</span>
                <span class="plus">+ {plural(r.filled, 'blank mark')} to fill in</span>
                <span class={r.changed ? 'chg' : ''}>~ {plural(r.changed, 'mark')} already in the grid would change</span>
              </>
            )}
            {leftOut(r).map((l) => <span class="chg">{l}</span>)}
          </div>
          <div class="actions">
            <button class="btn" type="button" disabled={!r.edits.length} onClick={() => onFill(r.edits)}>{r.changed ? `Fill the grid and change ${plural(r.changed, 'mark')}` : 'Fill the grid'}</button>
            <button class="btn quiet" type="button" onClick={onClose}>Cancel</button>
          </div>
        </>
      ) : null}
    </Modal>
  );
}
