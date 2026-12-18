// The live checks each wizard step verifies before it lets you continue: does the org exist,
// is the console app installed on it, can the lab's bot manage it, did the set-up run leave
// what it should, is the template there with both branches and a settings file that parses.
// Each check says ok, not yet
// (with what to do), or "could not tell" when GitHub would not answer.

import { useEffect, useRef, useState } from 'preact/hooks';
import { YamlText } from '../edit/yamlText';
import { GitHubError, type GitHubClient, type TreeEntry } from '../github/client';
import { poll } from '../github/poll';
import { CENTRAL } from '../model/central';
import { ORGS_PATH, parseOrgs } from '../model/catalogue';
import { COURSE_HUB_TOPIC, REGISTRY_PATH, parseRegistry, type TokenKind } from '../model/discovery';
import { APP_SLUG, BOT } from './model';
import { CONFIG_REPO, COURSE_FILE, COURSE_REPO, JOIN_REPO } from '../model/names';

export interface Check {
  text: string;
  ok: boolean | null; // null: could not tell
  hint?: string;
  /** "Could not tell" here does not hold the step back. */
  soft?: boolean;
}

export const allOk = (list: Check[] | null | undefined): boolean => !!list?.length && list.every((c) => c.ok === true || (c.ok === null && !!c.soft));

function why(e: unknown): string {
  return e instanceof GitHubError ? e.message : e instanceof Error ? e.message : String(e);
}

export interface OrgCheck {
  /** The org's id, for the app's install link; null until the org is read. */
  id: number | null;
  checks: Check[];
}

/**
 * The three things only a person can do on GitHub: the org exists, the console app is
 * installed on it (left out when the build names no app), and the bot is an active owner.
 * Whether the app is installed can only be told from an App token, and only once the org has
 * a repository (`checkApp`); otherwise the line says so and does not block.
 */
/**
 * What the bot line says while its invitation waits: a new course waits for the DSL team; a
 * semester first for Continue, which lists it with the course (the bot accepts nothing from an
 * unlisted org), then for the next automatic run.
 */
export const BOT_PENDING_COURSE = 'Invited. The DSL team registers new courses; the bot then joins by itself.';
export const BOT_UNLISTED_SEMESTER = 'Invited. Press Continue to list the semester with the course: the bot joins only after that.';
export const BOT_PENDING_SEMESTER = 'Invited. The bot joins within 15 minutes.';
/** A listed semester of a course its own tier does not register yet: no tick will accept it, so say who must act. */
export const botUnregisteredSemester = (course: string, ref: string) =>
  `Invited, but the bot joins only once the DSL team has registered ${course} on the ${ref} tier (orgs.yml${ref === 'release' ? ', then Promote to release' : ''}). Ask them; waiting here will not move it.`;

/**
 * Whether `courseOrg` is in the toolkit's `orgs.yml` on `ref`, the ref the course's own
 * workflows check out: only then does its scheduler tick accept the bot's invitation to a
 * semester it lists (`dsl_course/invitations.accept_pending`). Null when GitHub did not answer.
 */
export async function courseRegisteredOn(client: GitHubClient, courseOrg: string, ref: string): Promise<boolean | null> {
  try {
    const f = await client.getContents(CENTRAL.owner, CENTRAL.repo, ORGS_PATH, ref);
    return !!f && parseOrgs(f.text).some((o) => o.toLowerCase() === courseOrg.toLowerCase());
  } catch {
    return null;
  }
}

export async function checkOrg(client: GitHubClient, org: string, opts: { kind?: TokenKind; slug?: string; pending?: string } = {}): Promise<OrgCheck> {
  const slug = opts.slug ?? APP_SLUG;
  const appText = `The console app is installed on ${org}`;
  const botText = `${BOT} can manage it`;
  let id: number | null = null;
  let exists: boolean | null;
  let empty = false;
  try {
    const o = await client.getOrg(org);
    exists = o !== null;
    id = o?.id ?? null;
    empty = o?.public_repos === 0;
  } catch {
    exists = null;
  }
  const first: Check = { text: `The org ${org} exists`, ok: exists, hint: exists === null ? 'GitHub did not answer; checking again.' : undefined };
  const later = 'Checked once the org exists.';
  if (!exists) return { id, checks: [first, ...(slug ? [{ text: appText, ok: false, hint: later }] : []), { text: botText, ok: false, hint: later }] };
  const [app, bot] = await Promise.all([slug ? checkApp(client, org, appText, opts.kind, empty) : null, checkBot(client, org, botText, opts.pending ?? BOT_PENDING_COURSE)]);
  return { id, checks: [first, ...(app ? [app] : []), bot] };
}

/** What the app line says on an org with no repository yet, where GitHub cannot show the installation. */
export const APP_UNSEEN_EMPTY = 'Cannot tell yet: GitHub shows the app to you only once the org has a repository. If you have installed it, carry on.';

/**
 * `GET /user/installations` lists an installation only to a person with access to one of its
 * repositories, so on a new org with none it is missing even right after the install. Not
 * listed on an org with no public repository (the set-up has not made `.github` yet) is
 * therefore "cannot tell", which does not hold the step back; once the org has a repository
 * the listing is the answer.
 */
async function checkApp(client: GitHubClient, org: string, text: string, kind: TokenKind | undefined, empty: boolean): Promise<Check> {
  if (kind !== 'app') return { text: `Cannot tell from this token; the console app must be installed on ${org}.`, ok: null, soft: true };
  try {
    const on = (await client.listInstallationAccounts()).some((a) => a.login.toLowerCase() === org.toLowerCase());
    return on ? { text, ok: true } : empty ? { text: APP_UNSEEN_EMPTY, ok: null, soft: true } : { text, ok: false, hint: 'Install it; GitHub brings you back here.' };
  } catch {
    return { text, ok: null, hint: 'GitHub did not answer; checking again.' };
  }
}

async function checkBot(client: GitHubClient, org: string, text: string, pending: string): Promise<Check> {
  let m: { state: string; role: string } | null | undefined;
  try {
    m = await client.getOrgMembership(org, BOT);
  } catch (e) {
    m = e instanceof GitHubError && e.status === 404 ? null : undefined;
  }
  return m === undefined ? { text, ok: null, hint: `Only an owner of ${org} can see its members’ roles. Sign in as an owner.` }
    : m === null ? { text, ok: false }
    : m.state !== 'active' ? { text, ok: false, hint: pending }
    : m.role !== 'admin' ? { text, ok: false, hint: `${BOT} is a member, not an Owner. Make it an Owner on the People page.` }
    : { text, ok: true };
}

/** Bootstrap Course Org left a course hub with its Console workflow. */
export async function checkCourseSetUp(client: GitHubClient, org: string): Promise<Check[]> {
  try {
    const repo = await client.getRepo(org, COURSE_REPO);
    const topics = repo ? repo.topics ?? (await client.getRepoTopics(org, COURSE_REPO)) : [];
    const hub = !!repo && topics.includes(COURSE_HUB_TOPIC);
    const [meta, consoleWf] = hub
      ? await Promise.all([client.getContents(org, COURSE_REPO, COURSE_FILE), client.getContents(org, COURSE_REPO, '.github/workflows/console.yml')])
      : [null, null];
    return [
      { text: `Course settings are in place (${COURSE_FILE})`, ok: hub && !!meta, hint: hub ? undefined : 'Set up the course; it takes a few minutes.' },
      { text: 'The Console workflow is in place', ok: !!consoleWf, hint: consoleWf ? undefined : 'Added by the set-up run.' },
    ];
  } catch (e) {
    return [{ text: 'Course settings are in place', ok: null, hint: `GitHub did not answer (${why(e)}); check again.` }];
  }
}

/** Bootstrap semester left the config repo and registered the semester with its course. */
export async function checkCohortSetUp(client: GitHubClient, courseOrg: string, cohortOrg: string): Promise<Check[]> {
  try {
    const [cfg, join, reg] = await Promise.all([
      client.getRepo(cohortOrg, CONFIG_REPO),
      client.getRepo(cohortOrg, JOIN_REPO),
      client.getContents(courseOrg, COURSE_REPO, REGISTRY_PATH),
    ]);
    return [
      { text: `The semester’s settings repo is in place (${CONFIG_REPO})`, ok: !!cfg },
      { text: `The join form is in place (${JOIN_REPO})`, ok: !!join },
      { text: 'The course lists the semester', ok: parseRegistry(reg?.text).includes(cohortOrg) },
    ];
  } catch (e) {
    return [{ text: 'The semester is set up', ok: null, hint: `GitHub did not answer (${why(e)}); check again.` }];
  }
}

/** `repo` is not taken in `org`. Absence is only claimed on a 404; any other failure is "could not tell". */
export async function checkFree(client: GitHubClient, org: string, repo: string, what: string): Promise<Check> {
  try {
    const r = await client.getRepo(org, repo);
    return r ? { text: `${what} is free in the course`, ok: false, hint: `${org}/${repo} already exists. Choose another name.` } : { text: `${what} is free in the course`, ok: true };
  } catch (e) {
    return { text: `${what} is free in the course`, ok: null, hint: `GitHub did not answer (${why(e)}).` };
  }
}

export async function checkRepoExists(client: GitHubClient, org: string, repo: string, text: string): Promise<Check> {
  try {
    return { text, ok: (await client.getRepo(org, repo)) !== null };
  } catch (e) {
    return { text, ok: null, hint: `GitHub did not answer (${why(e)}).` };
  }
}

export interface TemplateCheck {
  checks: Check[];
  config: { text: string; sha: string } | null;
}

/** The template exists with its main and solution branches, and grading_config.yml parses. */
export async function checkTemplate(client: GitHubClient, org: string, repo: string): Promise<TemplateCheck> {
  try {
    const r = await client.getRepo(org, repo);
    if (!r) return { checks: [{ text: `Assignment template ${repo} created`, ok: false, hint: 'Not there yet; creating takes about a minute.' }], config: null };
    const [main, sol, cfg] = await Promise.all([client.getBranch(org, repo, 'main'), client.getBranch(org, repo, 'solution'), client.getContents(org, repo, 'grading_config.yml', 'solution')]);
    const parses = cfg ? !new YamlText(cfg.text).errors.length : false;
    return {
      checks: [
        { text: `Assignment template ${repo} created`, ok: true },
        { text: 'Brief and solution branches present', ok: !!main && !!sol },
        { text: 'Settings check out (grading_config.yml parses)', ok: parses, hint: cfg && !parses ? 'grading_config.yml does not parse; fix it on the assignment template’s settings.' : undefined },
      ],
      config: cfg ? { text: cfg.text, sha: cfg.sha } : null,
    };
  } catch (e) {
    return { checks: [{ text: `Assignment template ${repo} created`, ok: null, hint: `GitHub did not answer (${why(e)}).` }], config: null };
  }
}

/** One branch of an import source, as listed. */
export interface SourceBranch {
  branch: string;
  entries: TreeEntry[];
  /** GitHub listed only part of it. */
  truncated: boolean;
}

export interface SourceRead {
  check: Check;
  main: SourceBranch | null;
  solution: SourceBranch | null;
}

/** What an import source that is not there, or not visible to the console, says. */
export const SOURCE_NOT_FOUND = 'Not found, or the console cannot read it. It reads public repos and repos in organisations where the DSL console app is installed.';
/** A source's org refused the read (the app not installed there, or SSO not authorised). */
export const SOURCE_REFUSED = 'GitHub refused the read. The organisation may require the app to be installed or SSO to be authorised.';

/**
 * An import source read with the signed-in user's token: its default branch's files and, when
 * it has one, its `solution` branch's. A repo the console cannot see reads as not found, which
 * is also what a private repo of someone else looks like; a 403 is an org that refuses the read.
 */
export async function readSource(client: GitHubClient, owner: string, repo: string): Promise<SourceRead> {
  const text = `${owner}/${repo} can be read`;
  const none = { main: null, solution: null };
  try {
    const r = await client.getRepo(owner, repo);
    if (!r) return { check: { text, ok: false, hint: SOURCE_NOT_FOUND }, ...none };
    const list = async (branch: string): Promise<SourceBranch | null> => {
      const t = await client.listTree(owner, repo, branch, true);
      // Submodules are listed too, so the picker can show them as not copied.
      return t ? { branch, entries: t.tree.filter((e) => e.type === 'blob' || e.type === 'commit'), truncated: t.truncated } : null;
    };
    const main = await list(r.default_branch);
    if (!main) return { check: { text, ok: false, hint: 'It has no files yet.' }, ...none };
    const solution = r.default_branch !== 'solution' && (await client.getBranch(owner, repo, 'solution')) ? await list('solution') : null;
    return { check: { text, ok: true }, main, solution };
  } catch (e) {
    if (e instanceof GitHubError && e.status === 403) return { check: { text, ok: false, hint: SOURCE_REFUSED }, ...none };
    return { check: { text, ok: null, hint: `GitHub did not answer (${why(e)}).` }, ...none };
  }
}

export interface Live<T> {
  value: T | null;
  busy: boolean;
  run: () => void;
}

/** Run `fn` now and whenever `deps` change or `run` is pressed; nothing runs without a client. */
export function useLive<T>(fn: (() => Promise<T>) | null, deps: unknown[]): Live<T> {
  const [value, setValue] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!fn) return;
    let live = true;
    setBusy(true);
    // The answer and the end of busy in one render, so a poll never sees one without the other.
    const done = (v?: T) => {
      if (!live) return;
      if (v !== undefined) setValue(v);
      setBusy(false);
    };
    fn().then(done, () => done());
    return () => {
      live = false;
    };
  }, [...deps, tick, !!fn]);
  return { value, busy, run: () => setTick((t) => t + 1) };
}

/** How often an open step re-checks by itself. */
export const POLL_MS = 10_000;

/**
 * While `on`, run `live` again every `ms` and when the window regains focus or becomes
 * visible (`poll`), skipping a tick while a check is still in flight; nothing runs while the
 * page is hidden. Stops when `on` turns false (all checks passed, or the step was left) or
 * the component goes.
 */
export function usePoll(live: Live<unknown>, on: boolean, ms = POLL_MS): void {
  const cur = useRef(live);
  cur.current = live;
  useEffect(() => {
    if (!on) return;
    const stop = new AbortController();
    void poll(async () => {
      if (!cur.current.busy) cur.current.run();
      return false;
    }, { every: ms, later: true, signal: stop.signal });
    return () => stop.abort();
  }, [on, ms]);
}
