# Maintainer guide

For whoever maintains **this repo**. Everything here is a constraint the code depends on and
only its comments record. If you run a course rather than the toolkit, you want
[the runbooks](../README.md) instead.

## A merge to main is a deploy - to the demo org

Every seeded workflow, in every bootstrapped org, checks this repo out at the ref **that org**
runs - `course.toolkit_version_ref:` in its course org's `.github/course.yml`, defaulting to
`central.CENTRAL_REF` (`release`).

Two tiers along one linear history, and a third off to the side. PRs squash-merge to `main`,
which is what the demo course org runs: **Deploy main** fans the refresh out to every org on
`main` as the merge lands, so a change is live there within minutes. Real orgs run `release`,
which moves only when someone presses **Promote to release** - a fast-forward along main's
history, with no approval environment, because the gate is an INSPECTION. Press it only once a
manual end-to-end look at the demo course org has passed: its issues, comments, the mails that
went out, the run logs and the semester site, read by a person. A green test suite is not that
inspection.

Engine changes are live on the next press in each org; workflow *shapes* (inputs, jobs, crons)
are re-rendered by the same fan-out, and by each org's nightly **Refresh actions**. Rollback is
a `git revert` on `main`, promoted forward - never a force-push. `toolkit_version_ref:` may be `main`,
`release`, `preview`, or a full 40-character SHA on main's history.

**`preview` is the third tier: a PR looked at in a real org before it merges.** Force-push the
PR's head to it - `git push --force origin <pr-tip>:preview` - set the demo course org's
`toolkit_version_ref: preview`, and **Deploy preview** re-renders that org out of the tip; then inspect
it as you would before a promotion. Only the demo course may pin it, never a real org. The
branch is rewritten by every push, which is the point and is why nothing is ever promoted from
it: the `tiers` ruleset protects `release` alone, and must stay that way. Once the PR merges,
put the demo course back on `toolkit_version_ref: main` and run its **Refresh actions** - an org left
on `preview` keeps running the old tip, because the merge moves `main`, not this branch.

An org's seeded workflows check the toolkit out at **the ref they were rendered with**, so
moving an org between refs is always: edit `toolkit_version_ref:`, run that org's **Refresh actions**,
*then* retire the old ref. Deleting a ref an org is still rendered against takes down its
whole Actions tab, Refresh included. That is the order the `staging` retirement followed.
Tiers, the pre-promotion checklist and the full rollback procedure:
[central-admin.md](../../docs-admin-arch/central-admin.md#deploying-the-toolkit).

## Doc filenames are a public API

These paths are linked by **absolute URL** from inside every bootstrapped org, so renaming one
breaks a live link that faculty click:

| Doc | Linked from |
|---|---|
| `docs/01-new-course-org.md` | `config_digest.COURSE` |
| `docs/03-add-assignment-to-course.md` | `config_digest.GRADING_CONFIG` |
| `docs/assignment-starter.md` | the console's Template settings and New assignment `?` (`Course.tsx` `STARTER_DOC`) |
| `docs/05-manage-teaching-team.md` | `templates/semester-config/semester.yml`, `config_digest.PEOPLE` |
| `docs/06-enrol-students-to-cohort.md` | `config_digest.ROSTER` |
| `docs/07-schedule-releases.md` | `source_digest.py`, `profile_readme.py`, `templates/semester-config/schedule.yml`, `templates/semester-config/semester.yml` |
| `docs/08-release-materials-to-cohort.md` | `scaffold._RELEASEIGNORE_STUB` (seeded into every materials repo) |
| `docs/09-release-assignment-to-cohort.md` | `config_digest.ASSIGNMENTS` |
| `docs/10-grade-and-return-assignments.md` | `config_digest.GRADING_SHEETS` |
| `docs/README.md` | `profile_readme.py` |
| `docs/10-grade-and-return-assignments.md` | `scheduler._ARCHIVE_DOC` (the archive notice) |
| `docs/01`-`04`, `07`-`11` and `docs/reference/actions-reference.md` | the console's **Learn more** links (`Hint doc=` / `OrgWhy doc=` in `console/src/screens/`, a field's `hint.doc` in `console/src/tiers/`, under `ui/bits.tsx` `DOCS`) |

Every `Digest.doc` is one of these: each digest issue ends with a `Field reference:` link built
from it, so the eight of them are the widest surface in this table.

`grep -rnE 'docs/|doc="' dsl_course/ templates/ console/src/` before any rename.

## Frozen public contracts

Things whose *literal spelling* is depended on from outside Python:

- **CLI module names.** Seeded workflows and templates invoke `python3 -m dsl_course.<x>`:
  `assign`, `bootstrap_course`, `collect`, `deploy`, `derive`, `enrol_codes`, `grades`,
  `list_orgs`, `notify`, `propagate`, `scaffold`, `schedule`, `scheduler`, `seed`, `site`,
  `source_digest`, `status`, `syllabus`, `sync_faculty`, `sync_membership`, `sync_roster`,
  `sync_teams`, `team_formation`, `teardown`, `archive` (the documented name of `teardown`),
  `console`, `schemas` (the last two:
  [The Instructor Console](#the-instructor-console)), `migrate` (a maintainer's
  laptop only, never a workflow: [Migration](#migration)), and the package itself,
  `python -m dsl_course` (`cli`, the laptop's Console: [The Instructor Console](#the-instructor-console)).
  A rename strands every org until it refreshes. `assign` carries TWO modes on one flat
  parser rather than a subcommand, for the same reason: `--patch-path` switches it from
  handing an assignment out to patching one that is already out, and every org's Release
  assignment workflow spells the bare form.
- **`roster.FIELDS` / `roster.SYSTEM_FIELDS` / `roster.TEAM_PREFIX` / `roster.normalise_role`**
  are re-implemented in the shipped JavaScript (`templates/join/onboard.yml`,
  `team-formation.yml`), which cites them by name. Change a column and change both sides.
  `students.csv` is faculty's; `.system/roster.csv` (handle, id, code, `code_sent_at`) is the
  engine's, joined on `email` by `roster.parse`, the one reader of both.
- **`team_formation.team_lock_text`'s LAYOUT.** `semester-config/.system/assignments.lock.yml` is parsed by
  line scanners - one in `templates/join/team-formation.yml` (github-script has no YAML
  library), one in `team_formation.parse_team_lock` - which match a two-space assignment key
  and four-space `team_formation:` / `max_team_size:` / `team_formation_window:` /
  `team_formation_closes:` / `team_formation_page:` under it. Re-indenting the writer, or
  nesting the entries any deeper, makes every Join-team request in every semester read as
  "not an assignment here" - and the form is the only place a student would find out.
  `team_formation_closes:` and `team_formation_page:` are written even when empty: the
  shape the scanners see is constant, and a line that comes and goes is a second shape. A
  MISSING `team_formation_window:` reads as open, never as closed, so a semester whose lock
  predates the window keeps forming teams.
  `tests/test_join_templates.py` runs the SHIPPED scanner over the writer's real output;
  keep that pairing.
- **`release_record`'s SHAPE** (decision 0043). `semester-config/.system/releases.json` is
  `{"copies": [...]}`, one entry per copy, keyed by `source.repo` + `source.path` +
  `dest.repo` + `dest.path` (root = `""`): `entry` (the schedule key), `source.commit`,
  `first_shipped_at` / `last_shipped_at` (UTC `Z`; `null` on a copy SEEDED from its
  destination), and `files` - each copied file's path relative to the copy (a single-file
  copy by its own name) and its blob sha, after `.releaseignore`, the denylist and a
  withheld stub. A copy is recorded when its dest's merge moved the branch students read
  or found it already there; never when it is held at a conflict pull request. The
  scheduler ships a recorded copy again only under `autosync_released_edits: true`, and
  seeds (does not ship) a due copy with no entry whose destination is present and is its
  alone - no other due or recorded copy lands at, inside or above it
  (`release_record.overlaps`); an overlapping one ships, a no-op merge where nothing
  changed. That is the one upgrade path, no migration. Release materials records every
  copy of `--entry` (Release again refreshes `files` and `last_shipped_at`) and each
  schedule copy a release of paths made (`schedule_plan.covered_copies`), whatever its
  planned moment - a hand release ahead of schedule is that copy's release, and its ship
  time is written back like Release early's. `status_json._shipped` reads it first, the
  destination tree second; the site still reads the destination for links. Readers of
  `first_shipped_at`: the site and `student_status` date a released row by it
  (`release_record.released_at`: the earliest over the row's own landed copies, its readings'
  only when none landed); a copy it does not date falls back to its destination's first
  commit (`release_record.landed_at`) on a TBC row only - a dated row then has no
  `released_at`. Repo, path and sha only.
  A copy only adds, so a re-copy KEEPS in `files` each earlier file it did not carry (it is
  still at the destination) unless it removed it: `deploy_many(remove={key: [paths]})`
  (paths relative to the copy; `deploy --entry X --remove-deleted`, the console's
  `release.entry` `remove_deleted`) deletes, before the merge, only a path the copy's fresh
  manifest lacks - never one the course still releases, nor one under another plan copy's destination, and never a symlink's target - and the record drops it
  (`Copied.removed`). Remove-only (`deploy --entry X --remove <repo>/<path>`, repeatable; the
  console's Remove, `release.entry` `remove_paths`) copies nothing: `removals_of` refuses a path
  that is not a file the record lists for a folder copy of X or sits under a nested landing,
  `remove_released` refuses the run if the course still has one, then deletes exactly those on
  `upstream` and merges as a release does; the record drops them (`Record.drop`), its commit
  and ship times kept. A copy released by hand off the plan is not in the record, so has no Remove.
- **The engine's writes to `schedule.yml`** (faculty-owned; line surgery, never a re-dump, at
  the sha a fresh read gave). Two writers, both in `schedule.py`: `record_handout` fills a
  blank `handout_datetime` and moves one only to an EARLIER actual hand-out (once: a later
  run is never earlier); `record_release_times` writes `release_datetime` on a `files:` item
  when Release materials released the copy for the first time before its effective plan
  (explicit, else the parse default) or with no plan (`tbc`) - one commit per run, since each
  push to the file fans out a scoped tick, Validate schedule and a status rewrite. A flow
  mapping is declined and logged with the line to add by hand. No `solution_datetime`
  write-back (it would precede the late cutoff; `.system/solutions/` is the record). The
  scheduler never writes back: a due copy is on time or late by construction. Cadence's late
  delivery skips a copy whose record says it first shipped by its moment + `GAP_SLO`.
- **`distribute.returned_record`'s SHAPE.** `semester-config/.system/returned/<sheet>.yml` is
  each unit's block, under the sheet's own `submissions:` / `teams:`, exactly as the sheet
  held it when the last real Return marks left every person in the unit told
  (`_told_units`: their `distributed.csv` email row matches their marks digest, and no mark
  of theirs on that sheet is held), beside the top-level `late_penalty_per_day` they went
  out under (a changed rate re-emails every late unit whose block did not move). A scoped
  run rewrites only its own sheet's record, so a unit told through another sheet's run
  keeps counting here until this sheet's next run: a deliberate, safe over-count, since a
  scoped run cannot know what the other sheets' current marks were sent. The console
  compares it with the sheet to count who a further Return marks would email, so it
  keeps the sheet's own dump (`grading_sheet._sheet_yaml`).
  Which keys count is the console's `TOLD_KEYS` (`model/marks.ts`), the sheet-side
  mirror of `distribute._GRADER_KEYS`: change one, change the other.
- **An assignment page's URL** - `schedule.AssignmentPage` (`<nn>-<semester name>`, or the
  name alone for an entry with no number; the number from `schedule.assignment_pages`) names the site's `_assignments/` file, and
  `AssignmentPage.url` is every link to the assignment's teams: its page on the semester site
  (`/assignments/<stem>.html`), or, for a course with `student_console: true`
  (`course.advertises_console`, off by default), its page in the student console
  (`?semester=<org>#assignment-<key>`). Used by the team-formation mail and the lock's
  `team_formation_page:` (which the Join-team form's header and refusals link). That page is the one list of a window's
  teams - names and counts only. Never build the URL anywhere else. A sentence around a
  stored link names the console only when the link is one (`policy.is_console_link`); the
  static templates use wording true of both. The site banner (`_data/console.yml`) follows the
  same key, and so does the console itself: `student-status.json` carries it as
  `student_console`, and where it is false a student gets the site's link, not the student
  screens (absent counts as on).
- **`gh_contents.STUB_MARKS` and `SUPERSEDED_DESCRIPTIONS` / `SUPERSEDED_SEMESTER_*` / `SUPERSEDED_COURSE_*`**
  are convergence chains matched against *live* state. Rewording a stub or a repo description
  means **adding a link to the chain**, never editing one. For the descriptions, an org on the
  oldest string must still reach the newest in one pass; for `STUB_MARKS`, a repo seeded with an
  older wording must still be recognised as unwritten, or its placeholder syllabus ships. The
  description tables (and the `RETIRED_*` file lists) are emptied once one Refresh has run on
  every live org (decision 0042); `STUB_MARKS` is never emptied.
- **`course.RECEIPTS_ISSUE_TITLE` / `RECEIPTS_ISSUE_LABELS` / `RECEIPTS_ISSUE_MARKS`** identify
  the one issue in each submission repo, *Submission receipts*. It carries **submission receipts
  only** - `assign` opens it, `collect` posts the receipts and `assign` the patch notes; no mark
  or feedback line is ever posted into a repo, they go to `grades-<handle>` alone. The lookup
  (label -> body mark -> exact title) is what stops a second one appearing over a thread a
  student is already reading. A new issue is opened with the first label (`dsl-receipts`) and
  the first mark; `RECEIPTS_ISSUE_LABELS` and `RECEIPTS_ISSUE_MARKS` are chains like
  `STUB_MARKS`, matched against live issues: add a spelling, never edit or drop one
  (`dsl-feedback` and the `feedback` mark stay for every issue opened before the rename), or
  every issue opened under the old one becomes invisible. This chain is the one place an old
  spelling is still recognised. The hidden
  `<!-- dsl-receipt:{sha}:{event} -->` on each receipt comment is what makes the quarter-hourly
  refresh post once rather than four times an hour.
- **A template's starter (decision 0028).** `grading_config.yml` `starter: derived |
  handwritten` (`course.STARTER_MODES`). Derive reads a missing key from the markers
  (`derive.starter_mode`); the status, which reads no source file, reads it as `derived`
  when `solution/` holds a derivable file; the migration's *template starter* step writes
  it. Derive refuses a hand-written one with the reason code `STARTER_HANDWRITTEN`,
  appended to its codes. Every real Derive writes `derive.STARTER_RECORD`
  (`.system/starter.json` on `main`: `solution_tree`, the sha of the `solution/` folder it
  derived from, `""` after a run that refused a file; `files`, `{main path: blob sha}`).
  `status_json.starter_check` compares it with the solution and `main` trees the gather
  already reads, plus that one file: a recorded blob that differs on `main` is the problem
  `template:<_slugify(repo)>:MAIN_EDITED`; no record is the to-do "Derive has not been run
  yet"; another `solution_tree` is "The solution changed since the last Derive". Its two
  keys are read by the status: add a key, never rename one. Faculty page:
  `docs/assignment-starter.md`.
- **Repo topics** are machinery markers: `dsl-course-hub`, `dsl-semester`, `submission`, `gradebook`,
  `assignment-template`, `dsl-materials` (a course materials repo; `materials.MATERIALS_TOPIC`),
  `dsl-assignment` (a course assignment template; `discovery.TEMPLATE_TOPIC`).
  Discovery reads them; renaming one is a discovery outage.
- **An ARCHIVED `semester-config`** is a semester's "finished" marker. `archive` (`teardown`) archives it
  last, after everything else it archives; `discovery.semester_is_live` is what every
  course-side sweep that WRITES asks (the scheduler, the faculty and membership syncs, the
  enrolment codes, the site build), and `seed.refresh` and `team_formation.sync_team_lock` read the
  same flag for themselves off listings they already hold. So archiving one closes a semester whether the person doing it meant
  that or not, and anything that archives a semester must do it in that order - the archived
  repo is read-only, and a marker set early strands whatever had not happened yet.
- **`.github/semesters.yml`** is the semester registry every dropdown reads, and
  **`.github/.system/last-refresh`** is the heartbeat that keeps an org's crons from GitHub's
  60-day inactivity disable.
- **The repo names `semester-config` and `join`** (`course.CONFIG_REPO`, `course.JOIN_REPO`)
  and **everything under `.system/`** (`records.path`, exported to
  `console/schemas/names.json`). `join` is in every enrolment mail; the old names are live
  redirects, which a repo created at one ends. The shipped JavaScript reads the config repo
  and the lock path substituted, never spelt.
- **`releaseignore.RELEASEIGNORE`** (`.releaseignore`) is a filename faculty type into their
  own content repos. A rename silently stops withholding whatever the old name held back -
  worse than an outage, because the release still goes green. Nothing re-spells it: the
  matcher withholds the file itself, so no other module needs to name it.
  Seeded CREATE-ONLY, in the scaffold's materials skeleton, and deliberately NOT a
  `dsl-stub:` file: `is_untouched_stub` asks whether the mark is anywhere in the text, and
  the natural edit to a withhold list is to APPEND a pattern under the seeded comments. A
  marked file would still read as untouched and be rewritten by the nightly refresh -
  faculty's patterns gone, and whatever they withheld shipping again on a green run. The
  price is that its wording cannot be improved in a repo that already has it.
- **`course.yml` `open_course_site:`** (`opencourse.block`, in the course `.github`) is the
  public website's one declaration (decision 0016): `enabled`, `source_repo`, `publish`
  (a Selection plus `reading_lists`) and `contact`. The Publish website operation and the
  daily cron read it; `enabled: false` stops both. Seeded CREATE-ONLY and
  INSTRUCTOR-OWNED by Bootstrap Course Org (off). Its 0.10 keys (`readings_mode`,
  `include_lectures`, `withhold`) and a materials repo's `publish.yml` are `legacy` rows the
  0.11.0 migration folds (`migrate.fold_open_site`, `migrate.publish_host`).
- **`selection`** is the one rule for every outbound copy (decision 0040): the institution
  denylist (`DENYLIST`, `CLUTTER`, one name's group by `group_of`; `UNLISTED` `.gitkeep` is
  copied but never listed, `listable` / `publishable`; on a release it judges
  only what lies BELOW the named path, so `from_path: solutions/labs/02` ships while a lab
  folder's `solutions/` stays behind), then `.releaseignore`, then the use's Selection
  (`semester.yml student_site.host`, `open_course_site.publish`; a release has none but
  the root `.github/` and unwritten stubs), then `institution.yml selection_floor`. `select`
  answers a path list, `deny` a `copytree` walk. A file's kind is the schedule block of the
  entry that landed it (`site._landings`); a kindless file is shown only by `include`. The
  console mirrors `select` in `console/src/model/selection.ts`, held to the golden vectors
  in `console/schemas/selection.json` and to the demo fixture's hosting
  (`console/test/fixtures/demo-hosting.json`, both checked by `tests/test_selection.py`).
  `propagate` keeps its own plumbing filter: it carries edits IN, so the denylist is not its.
  The whole denylist is every copy's floor unless the caller passes `reincludable=RELEASE`:
  only a semester release (`deploy`, and `divergence`/`schedule` judging as it does through
  `releaseignore.Tree.carries`) lets a `!solutions/` line re-include the content names; the
  public website never does. `discovery.reserved_destination` names the semester repos no
  release lands in (`deploy`, the schedule parse, the `materials_repo` /
  `release_destinations` readers; exported to `selection.json` as `reserved`).
  An assignment's copies are outside it too (decision 0040 amendment): the template copy
  (`assign.withhold_from_template`) and the solution push (`assign.push_solution`) carry exactly
  the template's files, `tests/` and grading files included, less only what the template's own
  `.releaseignore` names and the toolkit's release buttons (`workflows_place.NEVER_IN_STUDENT_REPOS`) - no denylist, no use-site selection, no floor.
- **`course.UPSTREAM_BRANCH`** (`upstream`) is the toolkit's branch in every release dest,
  and the dest's DEFAULT branch is what students, the website and `propagate` read. The
  release commits onto `upstream` and merges it into the default one; a conflict aborts the
  merge, pushes `upstream` and leaves one pull request open. Two things follow. Making
  `upstream` the default branch would collapse both ends of that merge into one branch, so
  the release refuses such a dest outright rather than release nothing to it for ever. And
  nothing in the package may start listing branches to find released
  content: every reader resolves `repos.default_branch`, which is exactly what keeps
  `upstream` invisible to the site, discovery and status.
  `deploy_many(replace=True)` (`deploy --replace`, the console's `replace`) is the one
  overwrite: before the merge it checks out `upstream`'s version of exactly the copied paths
  onto the default branch as ONE ordinary commit, then merges as usual. Never a `-s ours`
  merge: that would mark every other path `upstream` holds - a standing conflict - as merged.

## A student who switched GitHub account

Faculty edit the student's `github_handle` in `.system/roster.csv` and nothing else (the one
hand edit that engine file takes); `relink.sync`, first in each
semester's Sync membership pass, moves every handle-keyed thing - repos, grants,
sheet keys (team cells are keyed by email and need no move), `distributed.csv` email rows, `.system/autograde/` files, the
`join` throttle issues -
and writes `github_id` LAST: it is the pending marker, so a run that stops anywhere is
finished by the next. Nothing is deleted: an untouched new-name repo is renamed
`relink-aside-<n>` and archived, and anything a person wrote on both sides holds the relink
until faculty settle it. The config commit is compare-and-set (`put_files(base=...)`): a
write that landed after the read fails it, and the next sync retries. The old account then
leaves the org only if it is a plain `member` in no faculty team - the access floor never
demotes staff. A handle whose stored id onboard itself linked (`roster: link
@<handle> (id <id>)`) is a rename taken over by a stranger and is never relinked. A renamed
account - the handle is gone, its id lives on under a new login, and the toolkit itself
linked that pair - is relinked the same way with the `github_handle` cell as the marker,
written last; do not hand-edit a renamed row, the next sync heals it. Onboard never
rewrites one either: a renamed student who opens Join course again is told they are already
enrolled, because a cell that already holds the new login hides the rename from relink for
good. Onboard
records every "bound elsewhere" refusal in `.system/enrolment/refusals/<issue>.json`; the
relink records itself in `.system/enrolment/relinks/<old id>.json`.

## The two modules that keep one record open

`issues` and `pulls` each own an idempotency rule that their callers - unattended crons,
re-deriving the world every quarter of an hour - cannot be trusted to re-implement:

- an ISSUE is found by its **exact title**, because `--search` is full text and a human
  quoting the title would otherwise have their issue rewritten;
- a PULL REQUEST is found by its **head branch**, because a title is prose somebody may
  edit and the branch is the thing the caller controls.

In both, a listing that could not be READ raises rather than answering "there is none" -
inventing that answer opens a duplicate on every tick, for as long as the outage lasts.
`propagate` is the second consumer of `pulls`, with `refresh_body=True` (its body is a
running summary of what its branch now holds); the release's conflict PR is written once
and left alone. A per-path propagate also reads `find_pr`: it adds to the existing branch
only while that branch's PR is open onto the base and every commit on it carries the
`Propagate-Path:` trailer (`propagate.PATH_TRAILER`, which the body's path list is rebuilt
from); otherwise, and on every full run, the branch is cut fresh.

## The grading sandbox's two outward contracts

`collect` runs student code, so what it promises the outside world is short and load-bearing:

- **`tests/run.sh`** (`collect.RUN_SCRIPT`) on a template's `solution` branch replaces pytest.
  It is run with `sh`, from the runspace, under `RUN_TIMEOUT` and the same rlimits, and is
  handed `DSL_JUNIT_OUT` (an absolute path it must write a JUnit XML to - that XML *is* the
  score) and `DSL_SUBMISSION_DIR` (the checkout). **Its exit code is ignored**; no XML is the
  failure. Faculty write these by hand, in R and whatever comes next, so the three names are
  frozen the way a CLI module name is - renaming one silently stops scoring an entire course
  and the run still goes green. `score_from_junit` counts every `<testsuite>` in the file
  because testthat writes one per test file.
- **The completion check** executes the pinned notebook with `nbconvert --execute
  --allow-errors` and records `ran-clean` / `errors:N` / `not-attempted` / `no-notebook` /
  `timed-out` / `did-not-run` into `info.completion`, archiving the executed copy at
  `.system/autograde/<slug>/<key>.ipynb` under a 5 MiB cap. It needs **`ipykernel`** as well as
  `nbconvert` (nbconvert converts without a kernel and cannot execute without one) - both
  pinned in `requirements-autograde.txt`, which every grading job installs; a runner without them
  records the decision once and stays green rather than reporting a semester of failures.
  `not-attempted` is byte identity (`gh_contents.blob_sha`) against the notebooks still on
  the template's default branch, and needs EVERY notebook in the checkout to match one; the
  notebook executed is the first that does not. The baseline is the course template's `main`
  as it stands NOW, not the frozen semester-side hand-out, so **rewriting a template's `main`
  after handout makes every submission look attempted** - which is the safe way round. It
  runs OFFLINE (the proxy variables point at a dead port - best-effort, not a jail), which
  docs/10 tells faculty to write the assignment for.

  It is independent of `autograde`: `collect` reaches its target loop for a hand-marked
  assignment, and only "no tests AND no completion check" is the exit that records a skip.

### What the sandbox actually promises

Every graded subprocess - the hidden tests, `run.sh`, the notebook execution, the grader's
reading copy - goes through `collect._run_limited`, which is the only place any of them is
spawned. What it guarantees, and what it does not:

- **A separate uid.** Graded code runs as `dsl-sandbox` (`course.SANDBOX_USER`), created
  once per job by the rendered preamble of every job that grades, via
  `sudo -n -u dsl-sandbox env -i <sanitised env> <argv>`. This is the load-bearing one. A
  UID is the boundary, not an environment: on Linux a process reads `/proc/<pid>/environ`
  of anything running as its own user (Yama's `ptrace_scope` gates ATTACH, not that read),
  and the grading process holds `GH_TOKEN` - the org-owner PAT - for the whole leg. Without
  the separate uid, `grep -l GH_TOKEN= /proc/*/environ` from a notebook cell reads it
  straight out, past the sanitised environment and past the "no secret-bearing step after
  the graded one" rule alike.
- **FAIL CLOSED under Actions.** No account, or no passwordless `sudo`, and `collect`
  records a skip for the assignment before it clones anything. Student code is never run by
  the process holding the token. Off a runner (`GITHUB_ACTIONS` unset - a maintainer's
  laptop, where there is no such account and no bot token in the environment) it degrades
  to the in-process sandbox and says so loudly, once per run.
- **Nothing outlives a submission.** `sudo -n pkill -9 -u dsl-sandbox` runs after every
  graded command, however it ended. A `fork(); setsid(); fork()` daemon escapes the process
  GROUP by definition, and the leg walks submissions serially in one process - so a
  survivor of one student's run would be alive while the next student's clone sits in a
  predictable temp path. `killpg` cannot reach it at all once it runs as another uid.
- **The graded trees are handed over and taken back.** The checkout and the runspace are
  `chown`ed to the sandbox user before the run and back afterwards (widened to their
  `mkdtemp` roots - a 0700 root would otherwise leave the checkout unreachable), and
  `HOME`/`TMPDIR` are re-pointed into them. What the grader reads back out of them - the
  JUnit report, the executed notebook, the rendered copy - has to be a REGULAR file, read
  under a size cap with `O_NOFOLLOW`/`O_NONBLOCK` (`collect._result_bytes`); anything else
  counts as "the run produced no result", because a FIFO at the report path would otherwise
  block that read until the six-hour job ceiling and a symlink would score whatever it
  pointed at. A chown-back that fails costs a log line and a temp tree left behind for the
  length of the job, not a traceback out of the parent's own cleanup.
- **Best-effort, and only that: the network.** The proxy variables point at a dead port, so
  every well-behaved client fails - but there is no network namespace here, and a
  determined socket still opens. docs/10 tells faculty to commit the data rather than rely
  on this.
- Also: `RUN_TIMEOUT` per subprocess, the `_apply_rlimits` caps,
  output to `DEVNULL`, `.git` and the student's own rigging files removed before anything
  starts, and no token of any kind in the child's environment.

## Secrets an org carries

Six values are published onto an org by the toolkit itself, all through
`bootstrap_course.set_org_secret` - which scopes the org secret to the infra repos that
exist and then mirrors it as a repo secret onto the private ones, because on GitHub Free a
`selected` org secret is never delivered to a private repo:

| Value | Held centrally as | Reaches an org via |
|---|---|---|
| `DSL_BOT_TOKEN` | a secret on this repo | Bootstrap with `set_secret: true`; `seed refresh` also mirrors it onto each content repo and assignment template |
| `DSL_MAINTAINER_EMAIL` | a repository **variable** on this repo | Bootstrap with `set_secret: true`, and the Console's New semester (`semester.bootstrap`) forwards it to a semester |
| the four `GRAPH_*` mail secrets | `hertie-data-science-lab` org secrets shared with this repo | Bootstrap with `set_secret: true`, course org only |

`DSL_MAINTAINER_EMAIL` is where fault mail goes. A variable centrally and a secret on the
org: an address is not a credential (and a masked secret cannot be read back to check it),
but a seeded workflow can only read it from `secrets.`. `mailer.maintainer_address` falls
back to `GRAPH_SENDER` when it is absent, so an org without it mails the shared send mailbox
rather than nobody, and the Console's Check (`semester.check`) reports which of the two an org is on.

Nothing converges it. "Refresh actions" runs INSIDE the course org and cannot read this
repo's variables, so an org bootstrapped before the variable existed gets it once, by hand:

    gh secret set DSL_MAINTAINER_EMAIL --org <course-org> \
      --visibility selected --repos .github --body '<address>'

A fault in a course org's OWN config (`course.yml`, `semesters.yml`; one digest issue in
its `.github`) is mailed to the course admins' optional `email:` in `course.yml`
(`mailer.course_admin_addresses`). That file is public; an admin who keeps an address out of it
is reached by the digest issue's `cc @<course>/course-admin` alone, and the run log says how many
admins went unmailed.

`.github` is the only infra repo a COURSE org has, and it is public, so no mirror is needed
there. (Re-running Bootstrap on the org with `set_secret: true` does the same thing and is
the documented idempotent-repair path.) Semester orgs need nothing, and that is a constraint,
not an omission: every fault mail is sent from the course org's `.github`, so **no workflow
seeded into a semester may wire the mail env** - a semester carries `DSL_BOT_TOKEN` and nothing
else, and a step reading `GRAPH_*` there resolves to empty and sends to nobody while
reading as a channel that works. `Validate schedule` therefore asks for the maintainer in
its annotation instead of emailing them
(`tests/test_validate_schedule_template.py` enforces it).

Nothing converges a semester's addresses either. `email:` is required on every instructor and
TA entry in a semester's `semester-config/semester.yml` `people:`, and that file is INSTRUCTOR-OWNED, so
no refresh can fill it in: until somebody edits it by hand the whole feature is inert on
that semester - every fault still opens its digest issue and still @mentions the instructors
team, and no email goes anywhere. the Check's C7 row counts the entries without
one, and the run log names the handles.

The four `GRAPH_*` transport secrets are `hertie-data-science-lab` org secrets shared with the
toolkit repo. Bootstrap (`--propagate-secret`) copies them onto a course org, never a
semester; nothing else propagates them, so an older org gets them by re-running Bootstrap:
[central-admin.md](../../docs-admin-arch/central-admin.md#email).

## The bot's notifications

The bot's GitHub address reaches the maintainer, and GitHub mails it for every issue in a repo
it watches - it auto-watches each repo it creates - and every thread it has commented on or
closed. So the bot is muted (`PUT repos/{o}/{r}/subscription`, `ignored: true`, which blocks
participating notifications too; the classic PAT's `repo` scope covers it):
`repos.create_repo` and `repos.generate_from_template` mute each new repo, and a failed mute
only warns. The nightly refresh (`seed._mute_bot`) converges the infra repos (`.github`,
`join`, `semester-config`) of the course org and every live semester: one GET each, a PUT only
where the repo is not already ignored. Student repos are not swept (a read per student per
night); one created before the mute existed still notifies. Both mute only when the token
is `hertie-dsl-bot` (`ghcli.BOT_LOGIN`): a maintainer's own token would mute the maintainer.

## File ownership

Seeded files carry their owner on the first line, and the write site enforces it:

- **SYSTEM-OWNED** - written unconditionally on every bootstrap and refresh, so fixes reach
  running courses. Workflows, generated docs, everything under `.system/`. One is written by
  an op rather than a refresh: `.system/starter.json` on a derived template's `main`, by
  every real Derive (JSON, so it carries no stamp; it reaches students with the rest of
  `main`, and says only which blobs Derive wrote).
- **INSTRUCTOR-OWNED** - `gh_contents.seed_if_absent` only. Rewriting one destroys live state (roster
  rows, the semester's schedule). The code comments call this "USER-owned"; the shipped
  stamp says INSTRUCTOR-OWNED. Same thing.
- **`dsl-stub:`** is the third state: an instructor-owned file we seeded and they have not yet
  written. `gh_contents.STUB_MARKS` recognises it, and `gh_contents.is_withheld_stub` reads that to
  keep an unwritten SYLLABUS.md out of a release - shipping the placeholder would give students
  faculty instructions and empty tables as their syllabus.
  It does NOT license a rewrite. Nothing refreshes a seeded stub any more: the marker cannot
  tell "still ours" from "edited in place", because a file filled in UNDER the marker still
  carries it, and rewriting that destroys the writing. Every instructor-owned file is
  create-only, and improving one in a repo that already has it is a deliberate hand-write.

The full rule is the ownership note at the top of `bootstrap_course.py`.

### The one SYSTEM-OWNED file that is not a template

`semester-config/.system/assignments.lock.yml` is SYSTEM-OWNED like the dispatchers, but it is
DERIVED - rendered per semester from that semester's `schedule.yml` and each named template's
`grading_config.yml` - so it cannot join `welcome.CONFIG_SYSTEM_FILES`, which maps a
repo path to a file under `templates/`. Adding a file like this is four places:

1. the renderer and the writer, beside what owns the subject (`team_formation.team_lock_text` /
   `team_formation.sync_team_lock`), with the SYSTEM-OWNED stamp emitted by the writer itself;
2. `seed.refresh`'s per-semester loop - which is BOTH how it is seeded (a Bootstrap semester
   run ends in `seed refresh`) and how it converges nightly. An archived semester is skipped
   there, which is what keeps a finished semester frozen;
3. every path that can move one of its inputs, so it does not wait for the night:
   `sync_membership.sync` (its dispatcher fires on a `schedule.yml` push) and
   `assign.provision_all`. `put_file` blob-compares, so the extra call sites cost a read
   apiece and no commit;
4. a test that the nightly loop reaches every live semester, beside the pointer's
   (`tests/test_bootstrap_seeding.py`).

It is absent from `example-course/semester-org/`: nobody edits it, so there is nothing in it
for a person to copy.

`.system/status.json` (`dsl.status/1`, built by `status_json`, written by `status.write`) is the
same kind of file, twice: in each semester's private `semester-config`, and in the course org's
public `.github` (counts only, never a handle or an email). `seed.refresh` rewrites every live
semester's and the course's; the single-semester run of each of the four semester-config dispatch
targets (scheduler, Sync membership, Send enrolment codes, Sync site) rewrites that semester's;
every Console run rewrites its semester's, and the course's after a course op or one of
`status.COURSE_TOUCHING_OPS` (`status.write_after_op`). A push to a materials repo rewrites
nothing, so the console starts Refresh (`semester.check`, in the bar) after each save on a
materials repo's settings (`CourseEdit.refreshAfterSave`); with no semester, or a Refresh it
could not start, the course's catches up at the next one. It records
the git shas of its inputs, never a timestamp, so an unchanged render makes no commit. Its
problems are the teaching team's to fix: students still without a team at an OPEN formation
window are left out (`status_json.faculty_window_faults`; the schedule digest still lists them),
and a shut window's are kept.

Decision 0034 (need, time, verdict), all computed by the engine so the console holds no copy:
- **Need.** Every stage (`stage_need`), materials check and to-do (`need`) is `needed`
  (without it automation cannot act, or a student gets something wrong) or `suggested`. C1-C3
  and K1-K6 are needed; C4-C6 suggested (there is no K7: the archive date is a to-do only).
  A materials repo needs nothing once it exists (decision 0038: folders carry no kind); the
  syllabus and its weekly plan are ONE suggested check, `syllabus`, and the reviewed
  `.releaseignore` (`withheld`, confirmed by `materials.confirm_withheld`) another; each
  `readings/<name>/` folder with files and no `READINGS.md` is a suggested
  `reading_list:<folder>` (decision 0046; its to-do's `check` is `reading_list`). An entry
  written with `files: []` is the suggested to-do `schedule:files:<key>` (`check` `files`),
  dated by the entry. A template's brief and starter are
  needed. The semester's suggested to-dos (`semester.todo[]`) are `site:home`,
  `schedule:archive_date`, `instructors:email` (a count, never a handle) and
  `schedule:released_tbc:<key>` (a shown `tbc` entry whose copies have all gone out; its
  screen is the release's, which offers the session date - decision 0043 rule 5); the course
  description is the course to-do `course:description`. Every to-do names its `check`
  (`files`, `syllabus`, `withheld`, `brief`, `starter`, `description`, `home`,
  `archive_date`, `email`, `released_tbc`). K5 is done once the roster has a row (codes sent is the Students
  tab's meter), K6 once the site repo exists.
- **Time.** `horizon` (both files) is `{days}`, the rolling window's length, off the one
  constant `status_json.PROBLEM_HORIZON` (7 days); no tick time, so an unchanged state
  still makes no commit. Each problem carries `bites`: `now` (moment passed, or none),
  `soon` (at most 7 days off), `later`, set in ONE place (`status_json._tier`; builders set
  only `when`). Only `now`/`soon` mark a stage or a verdict. Each problem also carries
  `kind` (its code: `SOURCE_MISSING`, `LATE`, `BRIEF`, ...) and, when it holds a schedule
  entry back, `release` (that entry's id): readers join on these, never on `id`. An
  undated source fault or stub is `later`; a course template's problems (stage C5) take
  the first citing hand-out still to come (`semester.template_moments`: this semester's in
  a semester file; in the course file, every running semester's, none -> `later`). A
  hand-out that has happened (its semester template exists, or its date has passed) never
  dates one: the copies it made are fixed one by one. A needed template to-do a future
  dated hand-out cites is ALSO a problem, on the semester and the course file:
  `template:<repo>:brief` / `:starter`, kind `BRIEF` / `STARTER`, `when` the hand-out
  (`release` its assignment, in the semester file); the to-do stays in `course.todo[]`.
  semester run-setting values bite at their assignment's hand-out; visibility drift and a late
  release with no other problem (`schedule:<entry>:LATE`) stand now; a cited root stub
  still the placeholder is `schedule:<entry>:SOURCE_UNWRITTEN` at the release's moment;
  an assignment set to hand out by hand and still `declared` is
  `assignment:<key>:NOT_HANDED_OUT` at its due date (fix: the assignment's page; it
  leaves the row's `problem` flag alone, since the row's state already says it);
  `open_course_site:` that does not parse is a `now` problem while the website is on.
  Decision 0043 rule 6, the divergence check (`divergence.compare`, `status_json.divergence_problems`):
  per recorded copy the plan makes, against its `files`, `schedule:<entry>:DIVERGED_COURSE`
  (a course blob differs or a course file was added; not raised under
  `autosync_released_edits`), `:DIVERGED_DELETED` (a file the course no longer carries,
  still at the destination) and `:DIVERGED_RELEASED` (a destination blob differs, a file
  was added there, or a manifest file still in the course is gone from it: `removed`), each with `:<fp8>` = 8 hex of sha1 over the changed side's sorted
  `(path, blob)` pairs so a set-aside id (0032) returns when that side changes again.
  `later`, undated, `aside: true`, `fix.screen: release`, and `diverged[]` (per copy:
  source, dest, `added` / `changed` / `deleted` / `removed`) in the private semester file only. The
  course side is filtered as a copy is; another copy's destination inside it is left out;
  a copy sharing its destination gets no released-side kind; a root destination's own `.github/`, denylisted paths and uncarried root stubs are not released files; a copy whose source path has gone is its source problem; an orphan record (no plan
  copy) is logged once and not checked. The trees are the ones the status reads anyway
  (`schedule._repo_shas`, shared with the source check; each destination's
  `repo_path_shas`): no read of its own. The digest's mail ladder is a separate clock and
  unchanged.
- **Verdict.** `course.verdict` / `semester.verdict`: `fixing` (a `now`/`soon` problem;
  `problems` counts them), else `not_ready` (a needed stage open; `missing` is its
  sentence), else `ready`; `suggestions` counts open suggested items not set aside. The
  semester's `coming_up` counts its `later` problems, every scope; the course has none. `status.py`'s checklist prints the semester's
  words ("Needs fixing: n problems in the next 7 days" / "On track: nothing to fix in the
  next 7 days").
- **Call budget.** The course tick dates its template problems off each registered
  semester's own `status.json` (`semester.template_moments`, each cited template's first
  hand-out still to come): ONE read per semester in `semesters.yml` (which lists names only, so an
  archived one costs its read too; its frozen file is passed over by its end date), never
  a schedule or an archived-repo probe (`gather_moments`). It is one tick behind a
  schedule edit: the course sees it once that semester's tick has rewritten its file. The
  semester tick adds at most the root stubs its releases cite (SYLLABUS.md, README.md),
  usually already read by the course gather. `tests/test_status_budget.py` holds both
  counts.

Decision 0032: the course block carries `stage_set_aside` (per stage id) and each `todo[]`
entry `set_aside`. `set_aside` comes from `course.yml`'s `set_aside:` list
(`status_json.set_aside_ids`), read at the edge: any other shape or an unknown id sets nothing
aside and is never a fault; a needed or done item's id is ignored. Setting aside changes no
stage, no problem; a set-aside item is no suggestion. Forward-only: no migration, an absent
key means nothing is set aside.

`.system/student-status.json` (`dsl.student-status/2`, `student_status`) is written by the same
`status.write`, for a live semester, into the SEMESTER org's public `.github`: what the student
console reads instead of the site. It is public, so its shape is an allow-list, closed at every
level (`console/schemas/student-status.schema.json`, `tests/test_student_status.py`; the console
reads the file loosely and validates nothing against it): no roster,
marks, handles, enrol codes or team membership (a team is its name, headcount and cap), an
email only where `show_email: true`, a brief and shape note only once handed out, and no
assignment with `show_on_site: false`. A key added to it is added to the allow-list first
(`rows[].released_at`, decision 0043: when a released row first reached students, the same
moment the site writes as `released_at:`, null when nothing can say).
Unlike `status.json` it carries one moment, `generated_at`, for the student's "Updated <age>":
`student_status.settle` keeps the published file's moment when nothing else changed, so an
unchanged semester still makes no commit. The console reads `/1` files too (no dates, no age).

The join workflows route a Join issue on its form's label OR on a hidden first line
(`course.JOIN_COURSE_MARKER`, `JOIN_TEAM_MARKER`, exported in `names.json`): the console opens
the issue through the API, where GitHub drops the label for an author without push. Both
spellings are frozen - the workflows, the forms' notes and the console carry them.

A course website is wholly the toolkit's: `scaffold_site` creates `<org>.github.io` EMPTY and
seeds only its Pages build, then every sync writes `templates/site/` (SYSTEM-OWNED) and seeds
`templates/site-seed/` into any path the site lacks (INSTRUCTOR-OWNED). There is no
`course-website-template` repo any more.

## Module layers

`dsl_course` is layered, and the import graph is acyclic (`tests/test_architecture.py`
enforces both that and the absence of function-local imports). A module imports only
layers above its own:

| Layer | Modules |
|---|---|
| 0, nothing | `log`, `run` (the per-run context: `run.per_run` memos and the scheduler tick's listing), `course` (the course vocabulary: config repo, semester key, session-folder rule, syllabus filenames, org topics), `readings`, `fs`, `releaseignore` (the `.releaseignore` rule) |
| 1, the shell | `ghcli` (`gh`/`git`, timeouts, the 404 test) |
| 2 | `central` (which ref an org runs), `repos` (existence, creation, topics, descriptions), `gh_teams` (an org's settings and its teams), `issues` (one self-updating issue, found by its EXACT title), `pulls` (one pull request per HEAD BRANCH, created or adopted), `invitations` (the bot accepts its own org invitations, from registered course orgs only) |
| 3 | `gh_contents` (file reads and writes, seeded stubs), `workflows_render` |
| 4 | `selection` (the one Selection rule, above `releaseignore` and `policy`), `config` (one reader per hand-edited config file: `read_course`, `read_semester`), `discovery`, `roster`/`teams`/`schedule`, `workflows_place` |
| 5 and up | `access` (team permissions and the faculty floor), `materials` (the semester's `student_site.syllabus`, a folder's kind in the institution's kinds; the old aliases only for `migrate`), `opencourse` (the public website's `open_course_site:` block), `schedule_plan` (the rows a plan declares: one per slot of each entry, readings attached to their session's first row), `release_record` (the semester's record of every copy released), `cadence` (the scheduler's driver-health and late-delivery alarms, read off its own run history), `join`, `profile_readme`, `scaffold`, `site_repo` (the Jekyll site repo both websites publish into), `site`, then the CLIs |
| grading, each above the one before | `grading_sheet` (the sheet file: shape, load and dump, merge, mark arithmetic, what holds a mark), `grading_spec` (`grading_config.yml`, its faults, the `SheetSpec` it gives), `gradebook` (the `grades-<handle>` repos, what a student is shown, the semester grades file, `distributed.csv`), `receipts` (the Submission receipts issue), `distribute` (sending marks); `team_formation` (and its lock file) sits above `grading_spec` and `gradebook`, and `grades` is only the CLI over `distribute` |

`legacy` is the one module that knows old names: every parser and `migrate` reads them from
its rows, and `tests/test_legacy.py` fails on a row nothing reads (decision 0042).

Two placements are not where they read: `access` sits above `discovery`, because the
faculty floor is computed from what discovery finds, and `site_repo` above `scaffold` and
`join`, whose seeding it reuses.

A write that can follow a create or a visibility flip goes through `repos.gh_settled`,
which retries for ~60 s while GitHub answers that the repo is still busy or locked, and
retries nothing else.

`releaseignore` is the only module at layer 0 with a third-party dependency (`pathspec`).
Keep it out of widely imported modules - an import in `repos` or `gh_contents` gives every
CLI in the package that dependency.

Add a name to the layer that owns the subject, not to whichever module already imports it.

## The Instructor Console

`console/` is the static Instructor Console (Vite + TypeScript + Preact; `console/README.md`),
built and deployed to `https://hertie-data-science-lab.github.io/dsl-teaching-toolkit/` by
`.github/workflows/console-pages.yml`. It runs operations through each course org's Console
workflow, whose only engine step is `python -m dsl_course.console`: one request per run, the
op's CLI run in-process. A `main` that returns a `log.Summary` (an `int` exit code carrying
one public sentence, counts, reasons, and optionally `details` - one line per file touched -
and a verbatim `block` of generated text) is what the outcome says; nothing is parsed out of
stdout.

**Console and CLI parity (decision 0041).** Every op in `ops/registry.py` is a Console button
and `python -m dsl_course <op>` (`dsl_course.cli`) with the same inputs: `--course-org`,
`--semester-org` for a semester op, `--arg key=value` per argument by its Console name, and
`--preview` / `--no-preview` (preview by default, like every CLI). The CLI builds the same
`dsl.request/1` and hands it to `console.handle`, so both surfaces are validated by
`ops/request.py`, authorised by `check_access` and report one outcome sentence. An op is added
to the registry only, never to one surface: `tests/test_ops.py` holds the registry, the
console's `ops.json` and `cli.listing()` to one list. The course `.github` therefore carries
no per-op button - only `console.yml`, the crons and the two grading workflows an op
dispatches (`via: workflow:`) - and a content repo or template carries none
(`workflows_place.RETIRED_WORKFLOWS`).

`console/schemas/` is generated by `python -m dsl_course.schemas`; never edit it by hand.
`tests/test_schemas.py` holds the committed copy to a fresh export.

**The status contract.** One console, built from `main` on every merge, serves every org, and
a real org's `status.json` was written by the `release` engine. So the console's
`status.schema.json` is exported OPEN (an unknown key is ignored), while the engine's tests
validate their own render against the closed `schemas.status_schema()`. A field is removed,
renamed or made required, or an enum value dropped, only in the PR whose Promote ships it,
and that Promote ships the console too; anything else bumps `dsl.status/2`. A field `main`
adds is optional on the read side until then. `tests/fixtures/status-release/` holds what the
last-promoted engine writes (synthetic facts, never a real org's file), and
`test_schemas.test_the_console_reads_the_release_engines_status` (and the console's
`status.test.ts`) must read it, so a breaking change fails before merge. At each Promote,
regenerate it in a checkout of the promoted SHA (`python -m tests.test_status_json`) and
commit the two files to `main` by PR; never edit them to make a check pass. Ops and their args are not tolerated the same way: an older engine refuses an unknown
op or argument (`UNKNOWN_OP` / `BAD_ARGS`) and the console shows the refusal until the
Promote.

A semester is archived when its `semester-config` is (`status.loadStatus` reads the repo's
flag): the engine writes no status once it is, so the last file still says `live: true`. Beside the schemas it
writes `names.json` (repo and path names, the `defaults:` keys in skeleton order, and the
`_config.yml` keys a site sync rewrites or leaves to the site), `policy.json` (the loaded
policy, below), so the console holds no default of its own, and `selection.json` (the
Selection rule's lists, defaults and golden vectors, decision 0040). The console edits only
the 0.11.0 files (`course.yml`, `semester.yml`, `schedule.yml`, `students.csv`); no schema of
a 0.10 file is exported.

## The course org registry

`orgs.yml` at this repo's root is the list of course orgs the toolkit serves
(`course_orgs: [<org>, ...]`, `org_registry`). Maintainers edit it by pull request, and it is
read like `institution.yml`: from the checkout of the ref the run is on. A `dsl-course-hub` topic
is anyone's to set, and the tier fan-out writes `DSL_BOT_TOKEN` into every org it refreshes,
so the topic alone is never enough: the fan-out (`list_orgs`, behind Deploy main, Deploy
preview and Promote) walks the registry and each listed org's `course.yml`, never a topic
search, and the bot accepts an invitation only from a registered org, and only under its own
token (`invitations.BOT`), never a maintainer's break-glass one. The topic search is left to
the inventory's semester listing and the awaiting-registration report, both best effort.
Semester orgs are not listed; each course's `semesters.yml` registers its own, and a
registered course's admins vouch for them. The New semester wizard lists the new org there
(a plain entry, the registry's only shape) when the org's owner presses Continue on its first
step, so the course's own scheduler pass accepts the bot's invitation to it. Until Bootstrap semester has run - it finds
the entry and carries on - the org has no `semester-config` and no `dsl-semester` topic, and
every sweep skips it as being set up (`discovery.being_set_up`) rather than failing on it.
A registry that is missing or does not parse raises.

To add a course: check who asked, add its org, merge. The bot accepts its waiting invitation
soon after the merge to `main`: the demo course's tick runs on `main` and reads `main`'s
`orgs.yml`, and there is one bot account, so it accepts for every registered org. Only the
token seeding by the tier fan-out waits for the next Promote - and so does the bot joining
the new course's SEMESTER orgs: only the course's own tick accepts those, and it runs on
`release`, whose `orgs.yml` does not name the course until that Promote. New semester's bot
line says so instead of promising 15 minutes. *Bot Token Canary* keeps one issue in this repo, *Course orgs awaiting
registration*, listing every org that has invited the bot or carries the topic without being
registered; it closes itself when the list is empty.

<a id="policy-and-the-cascade"></a>

## The institution file and the cascade

`dsl_course/institution.default.yml` is the institution file the toolkit ships (Hertie's
values); an optional `institution.yml` at this repo's root overrides it (`institution` and
`defaults` merge key by key, the other blocks replace). `policy.load()` validates it and
raises on anything wrong, including a checkout that still carries the retired `policy.yml`.
The module keeps the name `policy` (frozen). The engine reads the file at the org's
`toolkit_version_ref`, like the code. Blocks: `institution` (the site block, and `contacts`:
fault addresses in escalation order, the first also the open site's contact; `policy.contact`),
`defaults` (below), `kinds` (ordered row kinds with label, label
colour and row colour, `plural` (the block and tab name: `/lectures/`, Lectures), `numbered`
and `shown` (default true); the engine and the console read every kind word from here
(`policy.plural_of`, `kind_for_plural`, `numbered_kinds`, `shown_kinds`); `assignment`,
`semester`, `archive` are `system: true` and `other` is required; each non-system kind is a
`schedule.yml` block named by its `plural` (`other`'s is `events`; decision 0038), and each one a
semester has rows of gets a tab on its site; every schedule row renders through the one
`_includes/schedule_row.html`, labelled and coloured from the site's `_data/kinds.yml`;
`assets`, "Supporting files" (`shown: false`), is released but never a row or a tab on either site: `schedule_plan.site_rows` and `public_site.shown_sections`
drop it; the public website neither hosts nor links its files, since it hosts by section),
`selection_floor` (reserved, `{}`), `licences` (the open site's choices, default first).

One hand-edited file per level (decision 0039), each with the same fixed `defaults:` key set:
`timezone`, `late_window_days`, `late_penalty_per_day`, `max_team_size`,
`assignment_repo_visibility`, `archive_grace_days`, `materials_repo`, `release_destinations`,
`autosync_released_edits`, `marks_per_question`, and `team_formation` from the course level down
(none at the institution: absent everywhere is `none`, no team forms,
`settings.TEAM_FORMATION_FALLBACK`). `formats` is not a default: New assignment asks. A key
resolves nearest first, per key never per block, and `settings.resolve` returns `(value, source)`;
`release_destinations` (`settings.MERGED_KEYS`, the console's "Release into" list; the engine only
reports it in status.json) is instead every layer's names together, the source the nearest layer
adding any, and status.json's `items` each name with the layer that added it (`settings.merged_items`):

| Source | File | Key |
|---|---|---|
| `entry` | `semester-config/schedule.yml` | `assignments.<key>.<setting>` (`settings.inline_settings`) |
| `semester` | `semester-config/semester.yml` | `defaults.<key>` |
| `course` | course `.github/course.yml` | `defaults.<key>` |
| `institution` | `institution.yml` | `defaults.<key>` |

The semester-wide keys (`settings.SEMESTER_KEYS`: timezone, archive grace, default materials
repo) have no entry layer - the zone a semester's schedule is read in (`Schedule.timezone`)
is its effective `timezone`, and `schedule.yml` states none - and neither has `autosync_released_edits` (decision 0043;
institution `false`): whether an edit to an already-released course folder re-ships on the
next scheduler tick. Its reader takes only what YAML loads as a boolean, and the release engine
reads it with `settings.effective(semester_org, "autosync_released_edits", course_org=...)`. The late window and penalty resolve each on its own, like every key
(`late_window_days: 0` is no late work); the 0.11.0 migration writes a 0.10 layer that named
one half with the other as none, `0` / `0%` (`migrate.old_late_pair`), since 0.10 read them as
one pair. A penalty's bare number is always a percentage, never a fraction:
`10` is 10%, `0.5` is 0.5% (`setting_readers.read_penalty`, the one reader of
`late_penalty_per_day` and of a unit's `late_penalty`; the console's `penaltyRate` mirrors it).
A console penalty field saves a typed plain number with its `%` (`policy.typedPenalty`). Seeds write every key, commented, with the inherited value and its source
(`settings.defaults_skeleton`). A template's `grading_config.yml` states no run setting: one
written there refuses the whole file as `RUN_SETTING_IN_TEMPLATE` (`grading_spec.TEMPLATE_KEYS`
is what it reads). `settings.parse_instance` is the one parser of `semester.yml` `defaults:`;
its faults file on their own digest (`config_digest.ASSIGNMENTS`). The late cutoff has one
resolver, `schedule.grading_cutoff_datetime`: due + the effective `late_window_days`, or the due
date itself for `submit_via: external` (no commits, so no late window). It takes the
assignment's `submit_via` as a required argument, since `schedule` cannot read the template. A read of
`course.yml` or `semester.yml` that fails other than with a 404 raises and is not cached (a
`semester.yml` that is not YAML raises `Unusable`); a value a reader refuses states nothing, and
the next layer answers. A `semester.yml` that is not YAML holds the `schedule.yml` digest as it
stands for that tick, since its window, number and marks faults need the settings.
`grading_spec.load_grading_spec(course, template, semester_org=, slug=)` hands every reader the
effective values, with `GradingSpec.sources`. status.json carries every effective value with its
`source` (per assignment `settings`, per level `defaults`, `settings.effective_defaults`); the
console reads `source` there and never recomputes the cascade. Every config file is read through
`config` (`read_course`, `read_semester`), and `settings` is the only module that reads a
`defaults:` block (`tests/test_settings.py`).

## Adding a workflow

A manual operation is a registry op, not a workflow (decision 0041): see the parity
contract under [The Instructor Console](#the-instructor-console). A workflow is for a cron,
a `repository_dispatch` target, or a job shape the Console job cannot give (grading).

Four places, in order - miss the last and every org keeps two buttons for one job:

1. a renderer in `workflows_render.py`;
2. its path in `seed.github_workflow_files`'s `rendered` dict (or `workflows_place.RELEASE_WORKFLOWS`
   and `workflows_place._RENDER` for a run-from-repo one, plus `TEMPLATE_WORKFLOWS` if an assignment template hosts it
   too - and `workflows_place.NEVER_IN_STUDENT_REPOS`, which `assign.withhold_from_template`
   strips off a semester template and `patch_released` refuses to push, is derived from both);
3. `tests/test_renderers.py`'s `ALL_RENDERED` - a completeness test fails otherwise;
4. when *retiring* a path, add it to `seed.RETIRED_GITHUB_WORKFLOWS` (or
   `workflows_place.RETIRED_WORKFLOWS`, or `welcome.RETIRED_CONFIG_FILES` for a
   semester-config file), so orgs seeded before the change drop the old file.
   `RETIRED_WORKFLOWS` is in `NEVER_IN_STUDENT_REPOS` too, so a button retired today is
   still stripped off a template whose refresh has not reached it yet.

## The clean break in `schedule.yml`

(History. Since decision 0009, `team_formation` and `max_team_size` are each semester's
(since 0039 on its `schedule.yml` entry), not the template's - see [Migration](#migration).
Since decision 0038 amendment 2 an entry may again override the template's `type` and
`submit_via`; the paragraphs below are the 0.10 break.)

`type:` and `max_team_size:` were accepted on an assignment entry and BEAT the template's
own `grading_config.yml`. They are gone from `KNOWN_ASSIGNMENT` and from `AssignmentEntry`:
`schedule.yml` says WHEN, `grading_config.yml` says WHAT, and the two no longer overlap.
Written in a schedule now they are unknown keys - `Validate schedule` names the file they
moved to and the entry still runs.

No fallback, and deliberately none: a fallback is how the two files came to disagree, with
repos of one kind graded as the other. **The migration is by hand, per org** - the toolkit
never rewrites an instructor's file - and step 1 goes BEFORE the release ships:

1. **Before the promote**, add `type:` to each template's `grading_config.yml`, on its
   `solution` branch (and `team_formation:` / `max_team_size:`, where the assignment is a
   group one, to the semester's run settings, then `assignments.yml` - a template refuses run settings). On
   the shipping release the schedule still wins, so this changes nothing; leave
   it until afterwards and every semester that declared `group` only in `schedule.yml` hands
   out one repo per STUDENT and its Join-team form refuses every request, so the teams
   cannot even be formed to recover;
2. after the promote, delete the two lines from every live semester's `schedule.yml`;
3. run **Sync membership** (or wait for 06:13) so `assignments.lock.yml` is rewritten from
   the templates.

Between (2) and (3) the Join-team form answers off the previous lock file, which is the
reason the file exists rather than the form reading the schedule. A schedule assignment
whose template does not exist yet locks to `none` and refuses every team - the case Maths
a2-a4 were in, and the reason the button that creates a template writes its
`grading_config.yml` for you.

## Reading lists

A readings entry's `reading_list:` is markdown or a course file, ONE field
(`Release.reading_list`: the text, or the file's source `Deploy`; `schedule._parse_reading_list`).
The file is one of the entry's `deploy` unless a `files:` folder carries it, so releases,
source checks, divergence and PR into source cover it unchanged (`source_faults` checks a
carried file by name); where it lands is derived, never stored (`schedule_plan.list_dest`).
Students see the released copy only: the semester site (`site._shown_list`) and the student
file (`student_status._shown_list`) read the file's landed copy in the semester; inline text
shows once a copy of the entry has landed, or, with no copies, at `Release.opens` (when its
copies would ship; an undated attached entry takes its host row's); both apply
`schedule_plan.shown_list`. `site_repo.landed_links` never links a reading-list file
(`schedule_plan.landings`, every row's, built once per build), never `READINGS.md` by name,
and a copy that landed only such files has landed for the row whose list it is only (a list
kept in a lecture folder does not release the lecture). The open course site has no schedule, so
it keeps inlining a readings folder's `READINGS.md` by name (`readings.readings_block`). The
syllabus reads the course file (it is written before anything ships).
`status.json` readings rows say where the list is (`reading_list`: the course file plus
`released_repo` / `released_path`, where the engine ships it, landed or not; `{inline: true}`;
or null), so the console never re-derives the placement; `no_reading_list_todo` is the
Suggested to-do (none for a list written but unusable: `Release.reading_list_written`, its
fault is the problem). The migration names a folder's one overlay as the file; several
overlays are a stop naming them (`migrate._list_of`).

The console edits the course file only (decision 0044): `ui/ReadingList.tsx` is ONE component,
mounted in the schedule entry sheet (`Schedule.tsx` `ListField`) and in the course Materials file
view (`CourseFile`, saved alone). Keep one set of words (`LIST_TEXT`) for both. In the sheet the
list is a `ListDraft` (`scheduleEdit.ts`) holding only the instructor's edit (`text`, null when
untouched): the file's saved text and sha are the files cache's (`listFile`), read at render and
at save, and `doSave` writes each changed file (`listWrites`) before `schedule.yml`. A list is
offered, never adopted (decision 0046): a null list renders the none state (Use it on a
`READINGS.md` at the default path, else Generate one; Choose a file… either way), and only a click
sets one. A null list writes no `reading_list:` key, so Detach (`onDetach`) drops it; a new file
with nothing typed writes neither the file nor the key (`listValue`).
Both mounts take the entry's reading files from `readingFilesOf` (in Materials: the files of the
entry that names the list, else the PDFs beside it). The Schedule row's *no reading list* chip
reads the Suggested to-do (`check: reading_list`), never the schedule. A path a status
readings row names (`reading_list.path`) is marked in the repo page's Files › Browse, and its released copy
(`released_repo` / `released_path`) links to the entry.

The course side knows no schedule (decision 0046 rules 5-8): a `readings/<name>/` folder with
files and no `READINGS.md` gets a *no reading list* chip in the repo page's Files › Browse
(course mode only; `readings/` closed carries the roll-up *N folders without a reading list*)
(`model/readingFolders.ts` `readingFolderState`, the same rule as `status_json.reading_folders`:
change both together) and the suggested check `reading_list:<folder>`; both link to the course
file view on `<folder>/READINGS.md`, where `CourseFile` opens a list not in the tree straight in
the editor as a New file. The Course materials index tree (`MaterialsTree`) is a pure browser and
carries none of these chips (amendment 1); its repo row's *N suggestions* chip links to the repo page.

Generate draft (0044 point 6) sits under the editor in both mounts: `ui/ReadingDraft.tsx` fetches
the entry's PDF bytes four at a time through `client.fetchBytes` (uncached, so the viewer's kept
files stay; contents API, blob API over 1 MB: tree paths carry `size`), parses them in order in
`model/pdfText.ts` (pdf.js takes the bytes without a copy and empties them), and drafts the lines in `model/readingDraft.ts`
(pure, tested on fixture text; heuristics from the 5 Nov trial). A part that leaves a free-standing `?` in the line
gets a `?` note where the part is decided (0046 rule 14; `authorsNote` for initials), and `byLevel` sorts
the notes `?`, guess, check, found (rule 15). `pdfText.ts` is the only module
that imports `pdfjs-dist`, and only by dynamic `import()`, so pdf.js stays out of the main chunk
and its worker is a same-origin asset (the CSP allows no other script source). Keep it lazy.

## Config faults

Every file faculty edit by hand can be wrong in a way the toolkit detects and only a human
can fix. One type carries all of them (`faults.ConfigFault`), one engine keeps their issues
(`config_digest`), one notifier addresses them (`notify`).

**Eight digest issues**, one per file, each found by its EXACT title - a title that varied
with the faults would never match and every run would open a new issue, so these are frozen.
A reworded title is appended to the digest's chain (`Digest.older_titles`): an issue open
under an older one is still found, updated and closed.

| issue title | file | where it lives |
| --- | --- | --- |
| `schedule.yml: planned releases cite sources not staged in the course org` | `schedule.yml` | semester `semester-config` |
| `semester.yml people has entries the sync cannot use` (was `instructors.yml ...`, `people.yml ...`) | `semester.yml` `people:` | semester `semester-config` |
| `students.csv has rows the toolkit cannot use` | `students.csv` | semester `semester-config` |
| `teams.csv has rows the toolkit cannot use` (retired 0.11.0: team cells are students.csv's) | - | - |
| `grading sheets have entries the grader cannot read` | `grading_sheets/` | semester `semester-config` |
| `assignment grading_config.yml has values that will not grade as written` | template `solution` branch | semester `semester-config` |
| `semester.yml defaults have values that will not run as written` (was `assignments.yml ...`) | `semester.yml` `defaults:` (and what is checked against the handed-out repos) | semester `semester-config` |
| `course.yml / semester registry has entries the sync cannot use` (was `dsl-course.yml / ...`, `... / cohort registry ...`) | both course files | course `.github` |

The body is rewritten every tick (GitHub does not email about that); a comment - which it
does - is posted only on appearance, escalation and clearing. An empty fault list CLOSES the
issue, which is why a file that could not be READ drops out of the tick instead of syncing
empty. `schedule.yml` absorbed the old *entries the scheduler cannot read* issue, closing it
once (`source_digest.ABSORBED`); the grading sheets share one issue because a semester marks
half a dozen assignments in one afternoon.

**Two ladders**, and `ConfigFault.fires` is which:

- A **moment** - a source the plan cites, a `grading_config.yml` value used to grade -
  climbs as its moment approaches: WARNING at 24h, URGENT at 12h, CRITICAL at 6h, MISSED
  once it has passed, maintainer copied from CRITICAL. Held 23:00-07:00 in the semester's own
  zone, then sent once at the loudest rung crossed overnight.
- **No moment** - a line nobody can read - sits flat at WARNING from the moment it exists:
  waiting changes nothing about it. Mailed on appearance, again at 2 days and at 7 days with
  the maintainer copied, then silence. Never held: the value of saying it inside the minute
  is that whoever pushed it is still at the keyboard.

**Recipients** are the committer of the faulty line, by blame of the file at that line (for a
CSV, the actor who pushed it, skipping the bot). Any addressee who is a TA puts the
instructors on Cc; nobody identifiable falls back to every instructor, and a semester whose
`semester.yml` holds no address at all falls further - to the course admins' `email:`, then to the
maintainer, with the run log naming which fallback it used and never an address. The
course-level digest goes to the course admins' `email:` in `course.yml` (see
[Secrets an org carries](#secrets-an-org-carries)) with the maintainer copied from the first
mail, and falls back to `cc @<course>/course-admin`.
A CSV or sheet fault carries the row or line and the column - never a cell value, never a
handle - in the mail, the issue and the log alike.

**What still reds an unattended run.** Nothing above does, and there is no exception. A
content fault is delivered by its digest issue and the mail beside it, never by an exit
code: Sync membership skips the semester it cannot read (`sync_membership._CONTENT_FAULT` -
`faults.Unusable` plus a YAML error), skips a semester with no `semester.yml` and no
`students.csv`; a course
file it cannot read reconciles nothing at all and still exits 0; a `schedule.yml` that does
not parse is one fault on the file, not a red scheduler tick (Sync site alone goes red on it,
as on an unreadable `student_site.host`: built from the empty plan it deleted every page, so
`sync_site` raises and the last published site stands); a due copy whose source path is not
in its repo is a `::warning::` on the tick (`deploy_many(missing_ok=True)`), not an error;
Send enrolment codes is green
for a roster nobody can parse and for one with nothing in it yet (`enrol_codes._GREEN`). A
red X means the RUN broke - a `gh` read or write refused, a token that lost its scope, an
unset mail transport - and the maintainer is emailed its log tail. `faults.Unusable` is the
whole distinction: it IS a RuntimeError, so every consumer still stops for it, but a `gh`
read that failed is not one. `gh_contents.get_file_content` draws the same line at the API -
None only for a 404, raise otherwise - which is why an absent file is faculty's to fix and a
rate limit is not. GitHub sends spurious 404s, so a reader that acts on an absence a person
would see passes `confirm_absent=True`: the 404 is asked again after 1, 2 and 4 s, and only
four 404s mean absent. A file that is there costs nothing extra. Confirmed: every
hand-edited file `config.read` reads (`course.yml`, `semester.yml`, the semester's course
pointer), `students.csv`, `schedule.yml` (read, and before a handout is recorded into it),
`semesters.yml`, every `.releaseignore` (and the one Confirm withheld rewrites), a profile
README before it is reseeded, and the teardown record. A file that is absent on every tick
until something happens is confirmed only when that thing is about to: the fire-once
records (solution released, marks returned) and a snapshot just before each fires,
`grading_config.yml` just before a hand-out creates a repo, since its absence picks the
repo shape, and `.system/roster.csv` just before a prune or a first code write acts on
nobody being onboarded. `seed_if_absent` writes with no sha, so GitHub refuses the write
if the file was there after all.

`Validate schedule` keeps its red X, its annotations and its commit comment on a push: those
reach a person who is at the keyboard. the Console's Check shows which digests are standing
(rows C8 and C9).

## Crons and gates

Five seeded crons: **Scheduled release** at :07/:22/:37/:52 every hour; **Refresh actions**
05:27, **Publish course website** 05:58, **Sync membership** 06:13, **Sync site** 06:41 daily.
Each reports its own failures, because GitHub emails a scheduled-run failure only to whoever
last committed the file - the bot. Scheduled release and Sync membership, the frequent ones,
report only the second failure in a row (`_strike_gate`), judged by the same job (the same
grading semester) in the previous unattended run; the release job passes over scoped runs.
**Send enrolment codes** and the **Console** carry the same three steps (`_CRON_NOTICE` +
`_CRON_MAIL` + `_CRON_CLOSE`) without being crons: a roster push fires the first, so it has no actor, and the second's caller reads the outcome, not the
log, so only a run that breaks after its gate files *Console is failing*. A cancelled
Console run files nothing: Stop is a cancel, and GitHub ends a `timeout-minutes` expiry the
same way, so a timed-out Console run goes unreported. Seven workflows report their own
failures; only five declare a `schedule:`, which is what `CRONS` in `tests/test_renderers.py`
means. Each reported step `exec`s its Python with output teed to `$RUNNER_TEMP/run.log`
(`_TEE_RUN_LOG`), so a cancel signals Python itself and stops it at once.

No cron may sit on minute 0/15/30/45 and no two daily ones may share a slot - GitHub drops the
most contended minutes first (on `0 * * * *` the scheduler was delivered 6 ticks a day, not 24),
and membership must write the teams that Sync site then reads. Both rules are enforced by
`tests/test_renderers.py`; the reasoning sits above the cron literals in `workflows_render`.

A red X on any of the seven means the run itself broke, never that a file faculty own is wrong
- see [Config faults](#config-faults) for the line between the two, and for where each of
these checks runs. The COURSE org's own two files are checked once per scheduler tick
(`scheduler._preflight_course`) and again on a push to either, from Sync membership
(`--check-course-config`). Neither pass changes an exit code, and neither does the semester
listing that follows: a registry nobody can parse lists no semesters and releases nothing.
That is why the check runs BEFORE the listing - reported there, or not at all.

## The scheduler's two drivers

Even off a contended minute GitHub delivers only 2-7% of the fires it promises, with observed
gaps of 13 hours, so its cron is the **backstop** and not the clock. The primary driver is a
systemd timer on the lab server ds01 - `dsl-scheduled-release.timer` running
`scripts/maintenance/dsl-scheduled-release.sh`, both in `hertie-data-science-lab/ds01-infra` - which
POSTs `repository_dispatch: scheduled-release` to the `.github` repo of every `dsl-course-hub`
org at :00/:15/:30/:45. A push to a semester's `schedule.yml`, `semester.yml`, `students.csv` or
`.system/roster.csv` dispatches the same event with `driver: semester-config`, and that run releases
into **that semester only** (checked against the registry) and asks Sync site for any render
instead of pushing the site itself. Each driver guards the other; the cron and ds01 runs
always walk every semester. All of them share the one `scheduled-release` group, which holds a
single pending run, so a scoped arrival can displace a pending full one: the other semesters
then wait for the next full arrival (15 min or less with ds01, longer on GitHub's cron
alone). Nothing is lost - every action is marker-gated. A scoped run neither files nor
closes the *Scheduled release is failing* issue.

Those four minutes are not a breach of the rule above: that rule is about **GitHub's** cron
scheduler dropping the contended ones. A REST POST is served like any other API call, and the
offsets deliberately interleave GitHub's :07/:22/:37/:52, so a lost fire costs at most 8 minutes.

`cadence.py` reads the workflow's own run history on every real all-semesters run (never on a
preview) and files two self-closing issues. A due moment that shipped more than **60 min** late
opens *Scheduled release: late delivery* in that semester's private `semester-config`, which
closes once the last **8** qualifying gaps are all 20 min or less. A dispatch-driven run more
than **2h** old means ds01 is down and opens *Scheduled release: driver health* in the course
org's `.github`; the last GitHub cron fire is printed there as information and never alarms.

The check only runs inside a run, so driver health is decided at the first run more than 2h after
the last dispatch-driven one - with ds01 down, the next GitHub-delivered cron run, which can take
hours. Everything either alarm says is bounded by the **100** runs the check fetches, and both are
armed only while a dispatch-driven run sits inside that window: a freshly bootstrapped or newly
promoted org never alarms on its way in, and an org whose dispatcher died long enough ago to
scroll out of the window re-disarms unless its driver-health issue is already open.

Every real all-semesters release pass also accepts the bot's pending org invitations
(`invitations.accept_pending`) from the course orgs `orgs.yml` names, before the semester
listing so a course with no semester yet still does it. The bot is one account, so whichever
course org ticks first accepts for every org being set up. Any other invitation is left
pending and logged by org name, never declined. A failure there is logged and never reds the
run: it is not that course's release failing, and every course org would file its failure
issue at once.

**Break-glass.** If both drivers are down, or Actions itself is out, drive a course org from a
laptop with a `repo`-scoped token: `GH_TOKEN=<token> python3 -m dsl_course.scheduler
--course-org <org> --all-semesters`. Bare, it PREVIEWS - like every CLI, it acts only with
`--no-preview` - and a preview prints what would fire, writes nothing, and then prints one `Decision: <ref> not released: <CODE> <sentence>` line per due
item it would hold back (`SOURCE_MISSING`, `SOURCE_UNWRITTEN`, `WITHHELD`, `SEMESTER_ARCHIVED`,
`TEAMS_INCOMPLETE`, `ALREADY_DONE`) - the reasons a Console preview shows. It is the code path
the workflow runs, and the one-shot markers are what make repeating it safe.

Every `workflow_dispatch` job sits behind the `check-team` gate (`workflows_render._CHECK_TEAM`),
which asks for write on the repo the button lives in. The Console workflow runs the same check
as the first step of its one job (`_CHECK_TEAM_STEP`), so the run the Console follows has a
single job. The scheduler, refresh and Send enrolment codes are **ungated**: neither a cron nor
a `repository_dispatch` has an actor to check, and each only re-calls idempotent work. Send
enrolment codes has no `workflow_dispatch` at all: a push to a semester's `students.csv` is its
only trigger. The one other way codes go out is the Console's *send new codes*
(`enrol_codes --resend-unjoined`, which previews unless given `--no-preview`), which replaces every unjoined row's code.

`seed refresh` is serialised against itself (`concurrency: seed-refresh`) and **deliberately not
shared** with the Console runs that end in a refresh. Actions concurrency has no queue - a group
holds one pending run, so a third arrival cancels the second, and an operator's click would
silently do nothing.

## Tests

`python3 -m pytest -q` (CI runs the same). `pytest` and `jekyll-contract`, `ci.yml`'s two
jobs, are both required checks on `main`. Python 3.10 is the floor (ruff's `target-version`);
CI and every seeded workflow run 3.12. Conventions:

- `conftest._no_live_gh` refuses any live `gh` from a test, guarding the **binary** rather than
  `ghcli.gh`, so the retry ladder stays testable and `git` against a tmp repo still runs.
- Never mock the subject under test - stub what it reads.
- No `inspect.getsource` assertions: test behaviour, not text.

## End-to-end harness

`tests/e2e` drives the REAL seeded workflows against the demo tier: New assignment ->
schedule block -> Scheduled release (handout) -> a genuine student push -> Scheduled release
(due-date sheet refresh) -> Scheduled release (snapshot + autograde) -> Distribute grades,
then puts both orgs back. It proves the wiring unit tests cannot - a click, a cron, a token
and a repo - and it runs against the demo org between **merging to main and Promote to
release**, alongside the manual inspection that is the actual gate. Three scheduler passes,
not two - handout, due, cutoff - for the reason given with the cleanup notes at the end of
this section.

ONE ASSIGNMENT PER SUBMISSION SHAPE (`tests/e2e/shapes.py`): github/private,
github/public, github/student_choice, external and shared, handed out under
`<namespace>-<shape>` and driven serially through the same ticks. The shapes differ in what
the handout creates, where the student pushes, whether there is a Submission receipts issue and what
the site page says, so a run that drove one of them proved the wiring for one of them. The
student really publishes their `student_choice` repo - once before the grading cutoff,
which the next tick undoes, and once after it, which stands.

The timeline moves only `due_datetime`. The late window is whole days, so the run states
its own late rule (1 day, 10%) and, after the student's one on-time push, moves the due date
back a day so the computed cutoff lands minutes ahead (refresh) and then just behind
(freeze). The push is therefore one day late by the engine's rule, and the assertions say
so. Preflight refuses without the student's handle and token, and within two hours of
local midnight or a clock change (`days_late` counts calendar days); each due-date move
re-checks that the push will still read one day late.

    DSL_E2E=1 \
    DSL_ORG_ALLOWLIST=hertie-dsl-demo-course-e1234,hertie-dsl-demo-f2026 \
    GH_TOKEN=<maintainer classic PAT, incl. delete_repo> \
    DSL_E2E_STUDENT=<handle> DSL_E2E_STUDENT_TOKEN=<fine-grained PAT> \
    python3 -m pytest tests/e2e -q

Without `DSL_E2E=1` the whole directory is skipped (it still shows as a skip, so a broken
gate is visible); the pure parts are covered by `tests/test_e2e_harness.py` in the ordinary
suite. The student token is fine-grained, on the demo semester org only: Contents R/W for the
push, Administration R/W because the `student_choice` shape is the student publishing their
own repo. The maintainer token holds `delete_repo`, which the bot never does - that is why
cleanup is a command and never a workflow. Environment variables only; no dotfile.

Three fences, and all three must hold. `DSL_ORG_ALLOWLIST` refuses any WRITE (`gh` or `git
push`) outside the orgs it names - opt-in, unset everywhere else, and it raises rather than
returning a failure pair, which `repo_exists` would read as absence. `tests/e2e/allowlist.py`
names the two demo orgs as a literal; `DSL_E2E_ORGS` may only NARROW that. Preflight refuses
to start unless the course org declares `toolkit_version_ref: main`, `main` is this checkout's
HEAD, every workflow the org holds is byte-for-byte what this checkout renders for it, the
test student has a roster row, every onboarded enrolled student already has a gradebook,
and the run's namespace is empty.

That workflow check is a blob-sha comparison, not a timestamp: the preflight renders the
org's whole `.github/workflows` set with `seed.github_workflow_files` (the same call
Refresh actions makes, at the tier the org declares) and compares each blob sha with the
org's tree. Every input to that render is discovered from the org, so nothing is hardcoded
and no file is excused. A named file means run **Refresh actions** and start again. The
`.system/last-refresh` heartbeat is only checked for existence - its content is the date, so it
moves at most once a day and could never show a promotion made an hour ago.

Everything a run creates is namespaced `assignment-90-<run id>`, each shape under a
`-<shape>` suffix of it. If it dies halfway:

    python -m tests.e2e.cleanup --run-id <run id> [--dry-run]

which deletes only repos matching `assignment-90-<run id>(-.+)?`, removes only its own
`# dsl-e2e:<run id>` fenced block from schedule.yml, and drops only its own snapshot /
autograde / grading-sheet artefacts. Anything else that drifted is REPORTED, never deleted.
Budget 60-75 minutes of wall clock, ~25 runs, all in public repos and therefore free - run
it under `nohup`. Most of that is New assignment, which is pressed once per shape and
serially, because it re-renders the org's own workflows as its last step.
Three Scheduled-release dispatches are needed, not two: the pass that hands out cannot
also collect, and the DUE date and the CUTOFF drive different passes (refresh, then
freeze). Each schedule edit the run makes drives a tick of its own as well (the semester's
`dispatch.yml` fires on the push), which the harness waits out before
dispatching. One-off setup:
`python3 -c "from dsl_course import gradebook; gradebook.ensure_gradebooks('<demo semester>')"`
once, so every student in the demo semester already has their `grades-<handle>` repo - a repo
the run created in a student's namespace is drift the teardown cannot take back, and the
handout provisions them now (gradebooks exist from onboarding, so the brief can point at
one from day one).

## Migration

Decision 0012 gave each concept one name. The engine writes and reads ONLY the new
spelling. Since decision 0042 (14 Oct 2026, every live org migrated) an old spelling is no
longer recognised by any parser, except the rows of `legacy.py` a parser reads: the
schedule's moved `type` / `max_team_size` (a note naming where each lives) and ds01's
`all_cohorts` payload (an alias until ds01-infra sends `all_semesters`). The table below is the 0.10.0 migration's input, kept until the tool is
retired; `migrate` reads its old names from `legacy.py`. The append-only recognition chains
for things already open in a live org are not legacy: the Submission receipts labels and
marks (`course.py`), the archive notice prefixes (`teardown.py`) and the digest titles
(`config_digest.Digest.older_titles`).

| Old | New | Where |
|---|---|---|
| topic `dsl-cohort` | `dsl-semester` | a semester org's `.github` |
| `.github/cohort-courses-pages.yml`, key `cohorts:` | `.github/semesters.yml`, key `semesters:` | course org |
| `cohort_dest_repo:`, `cohort_dest_path:` | `semester_dest_repo:`, `semester_dest_path:` | `schedule.yml` assignment and `deploy:` entries |
| `org:`, `org_name:` | removed: the org is the repo owner, the display name is `course_name` | course org `dsl-course.yml`; stripped by the tool |
| `cohort_defaults:`, `semester_defaults:` | removed: a semester's `timezone` and `archive.grace_days` are its own `schedule.yml` facts, defaulting to `policy.yml` | course org `dsl-course.yml`; stripped by the tool |
| CLI `bootstrap_course --org-name`; Bootstrap Course Org input `org_name` | `--course-name`; input `course_name` | the toolkit's own workflow and the console's New course wizard |
| `course.DEFAULT_MAX_TEAM_SIZE`, `DEFAULT_LATE_*`, `grades.course_assignment_defaults`, `parse_assignment_defaults` | `policy.defaults()`; `settings.course_defaults`, `settings.parse_assignment_defaults` | this repo only |
| `classroom-config/people.yml` (`people:` -> `instructors:` / `teaching_assistants:`) | `semester-config/instructors.yml` (one `instructors:` list, `role: instructor \| teaching_assistant` on every entry) | semester org |
| `format:` (one word) | `formats:` (a list; the first is the runnable one) | `grading_config.yml` on a template's `solution` branch; `assignment_defaults:` in `dsl-course.yml` |
| `submit_via: github` | `submit_via: assignment_repo` | the same two files; rewritten by the tool |
| `team_formation:`, `max_team_size:`, `late_window_days:`, `late_penalty_per_day:`, `visibility:`, `submit_url:` in a template | `semester-config/assignments.yml` (`defaults:` or `assignments.<key>`) | `grading_config.yml`; the course step strips them into `.github/.system/migration-run-keys.json`, each semester's keys step writes the value the old engine ran with (the template's, else the policy default; the course's only for `max_team_size`) wherever the layers below would give another |
| `schedule.yml` `assignments.<k>.title` | the template's `title:`, else its README heading | stripped by the tool; the keys plan names each one that differs |
| `schedule.yml` `assignments.<k>.grading_datetime` | none: the late cutoff is due + `late_window_days`; where they differed the tool writes the whole days as `late_window_days` (and the penalty beside it) | stripped by the tool |
| `schedule.yml` `assignments.<k>.semester_dest_repo` (and `cohort_dest_repo`) | `assignments.yml` `assignments.<k>.semester_dest_repo` | moved by the tool |
| `schedule.yml` `releases.<l>.assignment`, top-level `enrolment:` | none (a hand out is `handout_datetime`; codes go out on a push to students.csv) | stripped by the tool |
| New assignment inputs `team_formation`, `visibility`; CLI `scaffold --team-formation`, `--visibility` | none: each semester's `assignments.yml` | the workflow and the console op |
| CLI `collect --group`, `--deadline`, `--slug`; `assign --slug`; Collect / Patch input `slug`; op arg `slug` | none: the schedule names the entry, and `--assignment KEY` picks one when two entries share a template (a shared template without it is refused, naming them) | every caller; argparse refuses one as unrecognised, a request by the op's args schema |
| dispatch payload `cohort_org` | `semester_org` | the semester dispatchers (re-rendered by Refresh actions) |
| dispatch payload `all_cohorts` | `all_semesters` | **ds01-infra's membership timer must switch at Promote.** Until then Sync membership reads `all_cohorts` as a deprecated alias (a log line, no fault) - the one dispatch exception |
| request field `cohort_org`; op args `cohort_dest_repo`, `cohort_dest_path`, `tag`, `format`, `include_solution` | `semester_org`; `semester_dest_repo`, `semester_dest_path`, `semester`, `formats`, `solution_datetime: now` | `dsl.request/1` (the console) |
| CLI `--cohort-org`, `--all-cohorts`, `--list-cohorts`, `--cohort-dest-repo`, `--cohort-dest-path`, `--cohort`, `--tag`, `--format`, `--solution` | `--semester-org`, `--all-semesters`, `--list-semesters`, `--semester-dest-repo`, `--semester-dest-path`, `--semester`, `--semester`, `--formats`, `--solution-datetime now` | every CLI; rendered workflows use the new ones |
| workflow inputs `cohort_org`, `cohort_dest_repo`, `cohort_dest_path`, `tag`, `semester_tag`, `format`, `include_solution` | `semester_org`, `semester_dest_repo`, `semester_dest_path`, `semester`, `semester`, `formats`, `solution_datetime` | rendered workflows (Refresh actions re-renders them) |
| workflow names Archive cohort, Bootstrap cohort, Check cohort setup, Propagate cohort edits | Archive semester, Bootstrap semester, Check semester setup, Propagate semester edits | display names |
| workflow files `archive-cohort.yml`, `bootstrap-cohort.yml`, `check-cohort-setup.yml`, `propagate-cohort.yml` | `archive-semester.yml`, `bootstrap-semester.yml`, `check-semester-setup.yml`, `propagate-semester.yml` | course `.github`; Refresh actions writes the new file and deletes the old one (`seed.RETIRED_GITHUB_WORKFLOWS`) |
| `status.json` `cohort`, `cohorts`, `cohort.term`, `cohort.term_label`, assignment `late_until` | `semester`, `semesters`, `semester.key`, `semester.label`, `grading_cutoff_datetime` | `dsl.status/1` (rewritten by the engine; the console follows) |
| config repo description "...configure for this cohort ... term schedule..." | "...configure for this semester ... schedule..." | converged by the existing `SUPERSEDED_SEMESTER_DESCRIPTIONS` chain |
| copy "cohort", "term", "tag"; "staff", "teaching team"; "grading cutoff", "the cutoff" | "semester"; "instructors"; "late cutoff" | logs, mails, forms, docs |
| workflow inputs `dry_run` (mixed defaults), `write` (Generate syllabus) | `preview`, default `true` on every button; only an explicit `false` acts | rendered workflows |
| workflow input `silent` (Distribute grades) | `notify`, default `true` | rendered workflow |
| CLI `--dry-run` / `--no-dry-run`, `syllabus --write`, `status --write` | `--preview` / `--no-preview`, preview ON by default on every CLI | every CLI; rendered workflows and console ops spell one explicitly |
| log copy `DRY-RUN`, `[dry-run]`, "dry run" | `PREVIEW`, `[preview]`, "preview" | logs, the Distribute preview issue |
| receipts issue label `dsl-feedback`, mark `<!-- dsl-course: feedback -->` | `dsl-receipts`, `<!-- dsl-course: receipts -->` on new issues; the old label and mark stay RECOGNISED (append-only chain) - nothing to migrate | submission repos |
| copy "receipts issue", "receipts thread" | "Submission receipts" issue | logs, forms, docs |
| `schedule.yml` `type:` on a `releases:` entry or an `events:` entry | `kind:` (the template's `type:` individual/group is unchanged) | semester `schedule.yml` |
| `schedule.yml` `releases:` / `events:` entries and their `kind:` (0.11.0) | one block per kind (`lectures:`, `labs:`, ..., `events:` for `other`); a second group's event a slot of its entry (decision 0038) | rewritten by the schedule shape step |
| `deploy:` `course_source_repo`, `course_source_path`, `semester_dest_repo`, `semester_dest_path`, `deploy_datetime` (0.11.0) | `files:` `from_course_repo`, `from_path`, `to_semester_repo`, `to_path`, `release_datetime` | the same |
| assignment `course_source_repo`; `assignments.yml` `assignments.<k>` blocks and `semester_dest_repo` (0.11.0) | `template`; the run settings on the entry, `repo_name` | the same |
| a readings folder's `READINGS.md`; `materials.yml` `kinds:` (0.11.0) | the entry's `reading_list:`; the block | the same names the file in `reading_list:` (several overlays are a stop naming them); `kinds:` is ignored |
| `schedule.yml` top-level `semester_start`, `semester_end`, `archive:` (0.11.0); a readings entry's `reading_guide` (0.11.1, the 0.11.0 name) | `semester:` entries of `type: start`, `end`, `archive`; `reading_list` | the same; a file already one block per kind takes only these renames |
| site front matter `type:` | `kind:`, written beside `type:` until the pinned theme's next release reads `kind` | the semester and course websites (rewritten on every sync) |
| `status.json` release and this-week rows `type` | `kind` | `dsl.status/1` |
| CLI `--master-org` (assign, collect), `--source-org` (deploy); env `MASTER_ORG`, `SRC_ORG` | `--course-org`; `COURSE_ORG` | every CLI; rendered workflows |
| CLI entry `python3 -m dsl_course.teardown` | `python3 -m dsl_course.archive` (the documented entry point; `teardown` stays as the frozen module name) | the Archive semester workflow and the console op |
| copy "teardown", "close out", "freeze" (a semester) | "archive" | logs, the archive record and notices, forms, docs |
| archive notice title `Cohort archives on <date>` | `Semester archives on <date>` | semester `semester-config` issues. The prefix is an append-only chain (`teardown.ARCHIVE_NOTICE_PREFIXES`): an open notice under the old prefix is still found and edited, never duplicated - nothing to migrate |
| console schema `people.schema.json` | `instructors.schema.json` | `console/schemas/` (the console follows in WP-A3) |
| workflow env `COHORT_ORG` | `SEMESTER_ORG` | rendered workflows |
| semester template description `<slug> - cohort assignment template` | `<slug> - semester assignment template` | converged by `repos.SUPERSEDED_DESCRIPTION_ENDINGS` |
| doc anchors `#closing-the-cohort-out`, `#peopleyml`, `#write-your-terms-plan`, `#carrying-cohort-edits-back`, `#cohort-setup-per-year`, `#only-staff-in-these-teams`, `#what-instructors-tag-reaches`, `#end-of-term` | `#archiving-the-semester`, `#instructorsyml`, `#write-your-semesters-plan`, `#carrying-semester-edits-back`, `#semester-setup-per-year`, `#only-instructors-in-these-teams`, `#what-instructors-semester-reaches`, `#end-of-semester` | docs; each old anchor is kept as an HTML alias above its heading, so a link already posted still lands |
| repo `classroom-config` | `semester-config` (`course.CONFIG_REPO`) | semester org; renamed by the tool, the old name redirects |
| repo `welcome` | `join` (`course.JOIN_REPO`); `join/README.md` is now a pointer to the org profile (new semesters; live ones keep theirs) | semester org; renamed by the tool - every sent enrolment mail links the old URL, which redirects |
| `.dsl/` | `.system/` | `semester-config` and the course `.github` |
| `semester-config/assignments.lock.yml`, `snapshots/`, `autograde/` (with the `_graded.json` / `_skipped.json` markers), `solutions/`, `gradebook/` (with `distributed.csv`), `team-formation/` | the same under `semester-config/.system/` (`records.path`) | MOVED by the tool, by blob sha, in one commit: each fire-once marker exists exactly once |
| `semester-config/cohort-gradebook.csv`, `semester-config/archive/teardown.md` | `semester-config/.system/semester-grades.csv`, `semester-config/.system/archive.md` | semester org (the archive record is only ever written into a live semester) |
| `semester-config/.system/semester-gradebook.csv` (0.11.0), "registrar export" | `semester-config/.system/semester-grades.csv`, "the semester grades file" (`records.RETIRED_SEMESTER_GRADES`) | Return marks reads the old name until its first real run writes the new one and deletes the old in the same commit; the migration's layout step moves it too |
| semester `.github/dsl-course.yml` (the course pointer) | `semester-config/.system/dsl-course.yml` | semester org; the four dispatchers read it there |
| `semester-config/*.sample`, `grading_sheets/*.yml.sample` | none - the scaffolds and docs link `example-course/semester-org/` | deleted by the tool |
| course `.github/.github/.last-refresh`, `.github/.github/.missing-cohorts` | `.github/.system/last-refresh`, `.github/.system/missing-semesters` | course org |
| materials `MAINTAINING.md`, `SYLLABUS.md.sample`, `SYLLABUS.sessions.md` | `.system/MAINTAINING.md`, `.system/SYLLABUS.md.sample`, `.system/SYLLABUS.sessions.md` (no longer written: the weekly plan now goes between markers in the syllabus itself, decision 0031); a whole-repo release skips `.system/` | every `course-materials-*` repo |
| a `course-materials-*` name as the mark of a materials repo | the `dsl-materials` topic (the name stays the scaffold's default) | course org; the course step "materials topic" adds it |
| an `assignment-*` name on a GitHub template as the mark of an assignment template; `assignment-<n>-<semester>`, CLI `scaffold assignment --number`, `--semester`, `--copy-from` | the `dsl-assignment` topic; `assignment-<name>`, `--name` (decision 0014: the number is the schedule entry's, access follows the schedule's citations) | course org; the course step "assignment topic" adds the topic (live templates keep their names) |
| the public site repo's `_publish-config.yml` | the course's `.github/opencourse.yml` (decision 0016) | the course step "public website" seeds `opencourse.yml` from `_publish-config.yml` (else off); the next publish deletes `_publish-config.yml`. A materials repo's `publish.yml` stays: it is the semester site's hosted-copy opt-in (decision 0035) |
| semester site Assignments, All Materials and Your Profile tabs, assignment pages, hosted copies under `files/`, team lists and member digests (removed under decision 0011 rule 5) | restored as at 0.9.0 (decision 0035 rule 1), beside the kind tabs and the console banner; hosted copies follow a materials repo's `publish.yml`. Team members are published pseudonymously, as at 0.9.0: `site.member_digest` is SHA-256 of `<semester org>:<handle, lower-cased>` - salted with the org name, which is public, so a digest only resists casual reading; never a handle. `opencourse.yml`'s `withhold` is matched against both the semester copy's path and the source path each deploy landed it from (`site._deploy_sources`), so a renaming deploy cannot carry a withheld file past it; a broken `opencourse.yml` stops the copying on that sync (no copy linked), never the sync itself nor the removal of unpublished copies | every semester site, on its next sync |
| semester site rows keyed by the `NN_` folder ordinal; the `readings` section | one row per shown `releases:` entry, of its kind, numbered by `number:`, else the label (never a position, decision 0020); numbered readings joined to the lecture of that number, others their own row (`schedule_plan.site_rows`, decision 0013); unplanned kind folders as undated tab rows; tabs per kind; the pinned syllabus by `materials.yml` declaration, else the old root-file rule | every semester site, on its next sync |
| semester topic `dsl-cohort` on an ARCHIVED semester | kept for ever: archived semesters are never migrated. None is registered in a live course (checked 14 Oct 2026); the engine no longer recognises the topic, so registering one would have the nightly refresh write into it | - |
| console op ids `cohort.check`, `cohort.preview_automation`, `cohort.archive`, `cohort.bootstrap`; op scope `cohort` | `semester.*`; scope `semester` | `console/schemas/ops.json` |
| status `fix.screen: staff` | `instructors` | `dsl.status/1` |
| status `inputs` key `assignments.lock.yml` | `.system/assignments.lock.yml` | `dsl.status/1` |
| toolkit `templates/classroom-config/`, `templates/welcome/`, `templates/cohort/` | `templates/semester-config/`, `templates/join/`, `templates/semester/` | this repo only |
| course `.github/dsl-course.yml` + `.github/opencourse.yml` (0.11.0) | `.github/course.yml`: `course:` (`course_name` -> `name`, `course_code` -> `code`, `course_description` -> `description`, `central_ref` -> `toolkit_version_ref`, `licence`, `student_console`), `people.course_admins`, `assignment_defaults` -> `defaults` (`visibility` -> `assignment_repo_visibility`; `formats` dropped), opencourse.yml -> `open_course_site:` (+ `contact`), `set_aside` kept; course-level `instructors` / `teaching_assistants` and `site_link_extensions` dropped (decision 0039) | course org; folded by the config layers step |
| `semester-config/instructors.yml` + `assignments.yml` `defaults:` (0.11.0) | `semester-config/semester.yml` `people:` + `defaults:` | semester org; folded by the config layers step |
| `students.csv` `hertie_email`, `github_handle`, `github_id`, `enrol_code`, `code_sent_at`; `teams.csv` (0.11.0) | `students.csv` `email` + one `team:<number>` column per team assignment; the engine's columns in `.system/roster.csv` | semester org; split by the config layers step (`roster.split_legacy`) |
| `semester-config/.system/dsl-course.yml` (0.11.0) | `semester-config/.system/course.yml` | semester org; moved by the config layers step |
| toolkit `policy.yml`, `dsl_course/policy.default.yml` (0.11.0) | `institution.yml`, `dsl_course/institution.default.yml` (`contact` -> `contacts:` list) | this repo; `policy.read` refuses a checkout still carrying `policy.yml` |
| a materials repo's `materials.yml` (0.11.0) | `syllabus:` -> each semester's `semester.yml` `student_site.syllabus`; `kinds:` -> the institution's kinds | not read; folded by the config layers step, the file left in place |
| course `defaults:` `submit_via` (0.11.0) | none: New assignment asks | not read; the config layers step stops on it |
| the institution's `team_formation: self_select` default (0.11.0) | none (no team forms); the config layers step writes `team_formation: self_select` into a semester's `defaults:` when neither it nor its course states one | semester org |

Not renamed here, deliberately: the frozen doc filenames, the site's `_data/people.yml` the pinned theme reads, the
`SCOPED_RUN_TITLE` run-name the cadence check reads back, the `dsl_course.welcome` module
name (not a CLI), and the site's `files/materials/` dest.

**The cut-off.** Real orgs stay on the OLD engine until the Promote to `release` that
carries this change; the old engine must never see a migrated org, and the new one never an
unmigrated one (a hard `NOT_MIGRATED` everywhere). So: migrate the demo course and its live
semester on `main`, run the e2e there, then - on the user's go-ahead, outside teaching
hours - migrate every live real org and Promote in the same window (with ds01's switch to
`all_semesters`). `.project/build/migration-runbook.md` holds the order.

**Hold (real orgs).** A Promote refreshes every org on `release`, so the tier moves once, while
every real course is held:

1. `python -m dsl_course.migrate --hold <course> --no-preview` for EVERY real course (the
   course and each live semester, one record per org marked `hold`: quiet across all first,
   then every record, then the switch; a semester migration in flight is taken over).
2. One Promote, with the ds01-infra switch in the same window. Unmigrated orgs are refused
   `NOT_MIGRATED` until their turn.
3. Per course: `migrate <course> --no-preview`, then each live semester; `--status <course>`
   must read `migrated` for every org.
4. `--release <course>` - preview first: no "NOT migrated inside the hold" - then
   `--no-preview` (semesters first, then one catch-up for every semester). Refused while an
   org is not migrated; `--abandon` releases anyway, naming them.
5. Refresh per semester, one preview of the next automatic run, the catch-up runs green.

One course at a time instead: pin its `toolkit_version_ref` to the new ref rather than Promote.
Under a hold a migration never pauses and never unpauses: its bracket steps only mark the
org `migrated` in its record; a stop restores nothing. `--status` and `--release` also find
a semester archived or unregistered during the hold (the course's record names every held
semester). Avoid 05:20-06:45 UTC: the daily Refresh, Publish, Sync membership and Sync site
fire then (the switch waits past each cron tick, but a run's jobs outlast it).

**The tool.** `python -m dsl_course.migrate <org>` previews (the default: the plan, with
every move, delete and re-rendered file per step, nothing written); `--no-preview` runs it. Course org first, then each of its live semesters. Per
step: do, verify, stop on the first failure naming the rollback. What a step's do or verify
would refuse (a `people.yml` it cannot convert, a move onto a file that differs, a rewrite
that would lose an entry or leave a `NOT_MIGRATED`, an entry to number by hand) is asked
in the plan too: "will stop here: <reason>", and the preview fails; a run stops there
before its pause, with nothing written. A step already done says
"already migrated"; a second run writes nothing, not even status.json. A missing repo or
file reads as "not migrated yet", never as an error.

The pause is GitHub's own switch: `PUT repos/{org}/{repo}/actions/permissions enabled=false`
on every repo that carries a workflow - for a semester its config and join repos, its site
and the COURSE's workflow repos (whose scheduler acts on it); for a course `.github` and
every content repo and template with a release workflow. Before anything is switched, each
repo's own setting (`enabled`, `allowed_actions`) is recorded in
`<org>/.github/.system/migration-pause.json`; the unpause restores exactly that (a repo that
was off stays off), reads it back and deletes the record. The order is: wait until no run is
unfinished (queued, in progress, waiting, requested, pending) in those repos or as a central
Deploy / Promote - polled for up to 4 minutes, and never ending within 60 s of a tick (ds01
on the quarter hour, and every rendered cron: `migrate.TICK_CRONS`): it waits past the
tick - THEN record, THEN check the tick again right before the switch, THEN switch off; a run switched off mid-flight loses its unstarted jobs. The verify reads the setting
back and waits the same way for a run that slipped in during the switch. A preview never
waits. An org with no workflow repo counts as paused. From the pause to the verified
unpause, any way out - a failed step, an error, a Ctrl-C - names the recorded repos and the
record; a semester's stop first puts the COURSE's repos back on (every semester shares
them; its own stay off until the rerun). A semester waits until its course's migration is complete (no course
record left, its Actions on) - or resumes its own stopped run (its record is there) - and
while any OTHER semester of the course has an unfinished (non-hold) record: a stopped run
puts the course back on, so only the record says it is unfinished. So no run re-enables a
course mid-migration and two semesters of one course never overlap.

Preflight names, by file, where the checkout differs from the ref the course pins (`git
diff --name-only origin/<ref> -- dsl_course templates`, as of the last fetch): the
re-render writes what the checkout says, and the org's next Refresh writes what its ref
says.

Semester steps: preflight (topic, not archived, course complete),
pause, rename repos (each old name must redirect), layout (records into `.system/`, `people.yml` -> `instructors.yml`
checked against the old file before anything is committed, the seeded skeleton replaced by
the new one, the pointer moved in, samples deleted - one `migrate: layout` commit), keys
(`schedule.yml` loses the keys that left it and `assignments.yml` gains what they and the
templates said, in one commit, both re-read with this engine: zero `NOT_MIGRATED`), schedule
shape (decision 0038, `migrate.schedule_shape`: one block per kind, keys unchanged, `session:`
from the number each lecture and lab showed, `number:` only where it differs, a second
group's event a slot of its entry, `deploy:` fields renamed into `files:`, a READINGS.md
named by `reading_list:` (decision 0044), the term's dates into the `semester:` block, `template:` / `repo_name:` and `assignments.yml`'s blocks onto each
assignment; comments are not carried, and the preview prints only the new lines - one
`migrate: schedule shape` commit), config layers (decision 0039: `instructors.yml` and
`assignments.yml` `defaults:` folded into `semester.yml` - faculty's `people:` lines kept as
written, every other default commented with what it inherits; `schedule.yml`'s top-level
`timezone:` (an old name since 0.11.0, kept by the schedule shape step) moved into
`semester.yml` `defaults: timezone`, also on a semester already folded - a zone that is not one
or that differs from the one `semester.yml` states stops the step; `students.csv` + `teams.csv`
split into `students.csv` with `team:` columns and `.system/roster.csv`; the pointer moved to
`.system/course.yml`; the old files deleted - one `migrate: config layers` commit; a key with
no new home, a value a reader refuses or a value the fold would lose stops the step; the old
files' comments are counted, not carried; roster lines are counts, never values), topic, re-render (the lock synced first, so the Join team form reads it; drift
checked over the dispatchers, README, pointer, lock, join files and org READMEs), status,
unpause (status.json first, so re-enabled workflows never race it). A move never overwrites:
a target holding other bytes refuses the whole commit, naming both paths. Course steps: preflight (not archived; no `cohort_defaults` / `semester_defaults`
`timezone` or `archive.grace_days` other than the policy's - each is named, to carry by
hand into every live semester's `schedule.yml`), pause, registry (also a `semesters.yml`
still keyed `cohorts:`), `.system/` in `.github`, `dsl-course.yml` keys, template keys
(`grading_config.yml` `format:` -> `formats:` and `submit_via: github` -> `assignment_repo` on each template's `solution` branch,
and the run settings out, recorded first in `.github/.system/migration-run-keys.json` for
the semesters, re-read with `parse_grading_spec` - course-owned, so here rather than per
semester), template starter (`starter:` written into each live template's
`grading_config.yml` from its answer markers, decision 0028),
materials files, public website (`.github/opencourse.yml`
seeded, create-only, from the site repo's `_publish-config.yml` when there is one - on, with its
settings - else off), config layers (`dsl-course.yml` and `opencourse.yml` folded into
`course.yml`, both deleted, one `migrate: config layers` commit; the plan names what decision
0039 drops), re-render (Refresh
actions from the checkout, the course's own repos only -
no semester; with no `DSL_BOT_TOKEN` on the laptop the repo secret is left, with a note, to
the org's next Refresh actions; drift checked in `.github`, every content repo and every
live template), status, unpause. The `dsl-course.yml` keys
step strips `org`, `org_name`, `cohort_defaults` and `semester_defaults` (each with its
block) and rewrites `assignment_defaults` `format:` and `submit_via: github`; its verify re-reads the file with the
retired keys (`legacy.COURSE_CONFIG`) and expects none left. The 0.10 steps write the 0.10
files the config layers step then folds, off seeds frozen in `templates/legacy-0.10/`
(`migrate.old_template`), removed with the tool.
Tested only against a stubbed GitHub
(`tests/test_migrate.py`), and the fold against copies of the demo, NLP and Maths files
(`tests/test_migrate_layers.py`, no roster: three made-up rows).

What the demo rehearsal (2026-09-25) changed, one line each:

- **No lost tick.** GitHub drops what fires into a disabled repo, so after the unpause the
  tool dispatches one Scheduled release, one Sync membership and one Sync site into the course's `.github`
  (a semester's: scoped to it, like its `semester-config` push; a course's: every
  semester, as the ds01 timers do), each marked `driver: migrate` so the run history tells
  a catch-up from a real push, prints where each run shows up, and waits (up to 10
  minutes) for those runs to finish, so the next org's migration finds the course quiet.
- **The pause verify** counts only unfinished runs, whenever they started (the separate
  "started after the pause" count, and the GitHub clock it read, are gone).
- **A step's done is its verify.** The re-render's verify and its done read the same
  things; and while a pause record says a run stopped inside the window, the re-render is
  never "already migrated" (it also writes what no file shows, such as repo secrets);
  the plan says "runs after the steps above" whenever a step above has work.
- **Seeded text.** The semester layout step rewrites the old repo names and paths - the
  org's own repos only, as whole names (`migrate.text_renames`) - in `join/README.md`,
  `.github/profile/README.md`, `schedule.yml` and `instructors.yml`, and replaces each line still exactly as the old template
  seeded it with the new template's (`migrate.seeded_wording`); a course's own "seeded
  text" step does the same for `dsl-course.yml` and each template's `grading_config.yml`.
  Any other line that says "cohort" is the instructor's: listed by line number in the plan
  under "wording for the instructor to review", never rewritten. The course profile README
  is wholly generated, so its re-render already writes the new names.
- **Op ids** `cohort.check`, `cohort.preview_automation`, `cohort.archive`,
  `cohort.bootstrap` are `semester.*`; the layout step rewrites each `.system/outcomes/`
  record of an old id under the new one (its `op` too), and the status step's
  `operations` follow.
- **Workflow files** `*-cohort*.yml` are `*-semester*.yml`; Refresh actions deletes the old
  file as it writes the new (`seed.RETIRED_GITHUB_WORKFLOWS`), and the course re-render's
  plan and verify name any still there.
- **The plan names every deletion** (samples, the old pointer, retired workflows and join
  forms), and the rename step sets each renamed repo's description to the current wording
  in the same PATCH (`repos.current_description`).

## Working conventions

Feature branches (`feature/*`, `fix/*`, `refactor/*`, `docs/*`), squash-merged via PR. Subjects
`type(scope): imperative`. Never add AI attribution anywhere - the `commit-msg` hook rejects it.
Coding agents work only in worktrees under the scratchpad, never the live checkout.

## Actions minutes

Every org is on GitHub Free. A **public** `.github` repo gets unlimited minutes, which is why the
control panel is public; private repos draw on the free allowance. Usage per org:
`gh api organizations/{org}/settings/billing/usage`.

## API budget

`DSL_BOT_TOKEN` is one user account shared by every course org, so every workflow in the
estate draws on one budget of 5,000 REST calls an hour. Every CLI that imports `ghcli` prints,
on stderr, `[budget] GitHub API as <login>: <remaining> of <limit> left this hour, resets
<HH:MM>Z` when it starts and `[budget] this run used <n> calls; ...` when it ends
(`ghcli.budget_at_start`, run from `CLIParser.parse_args`). That includes offline ones
(`schemas`, `derive`, `syllabus`, `source_digest --title` in validate-schedule.yml). `<n>`
counts every call on the account meanwhile, other runs' included. Below 1,000 left the start
line is `[warn]`; below 100 the run stops before its first call with `[err] GitHub API budget
exhausted` and exits non-zero - except `notify`, whose parser says `budget_stop=False`: its
mail needs no GitHub budget and reports the failure. The numbers are the `X-RateLimit-*`
headers of `GET /user`; `GET /rate_limit` is not truthful for this (it reported `used=0`
against a live window). No token, no line.

A real whole-course Scheduled release tick that starts under a quarter of the limit opens (or
rewrites) *GitHub API budget is running low* in the course org's `.github`, naming what was
left and the reset time; a later tick that starts over half closes it
(`cadence.report_budget`). The title is frozen like the digest titles: a rewording is
appended as a recognised older title, never edited.

**Read once per process.** Inside a CLI run, `gh_contents` answers each file, tree and blob
read from GitHub once, `discovery.list_org_repos` lists each org once, and `issues` lists
each repo's OPEN issues once for every title the run asks about (a closed issue is searched
by title, only when a digest needs its body). Every write tells them what it may have
changed (`ghcli.written`, `ghcli.on_write`):

- a contents write (`contents/<path>`) forgets that path, the directories above it and the
  repo's trees and commit listings - not its other files;
- a Git Data write (`git/*`), a PR merge or a `git push` forgets that repo's files (a push
  whose remote cannot be read forgets everything);
- making, renaming or deleting a repo (`orgs/X/repos`, `generate`, a `PATCH` with `name=`,
  a `DELETE`, `gh repo create/delete/rename`) forgets the org's files and listing and every
  repo's metadata - except a create GitHub refused because the name is taken, which made
  nothing and forgets that name only;
- a repo's settings or topics (`PATCH` without `name=`, `topics`, `gh repo edit/archive`)
  forget that repo's metadata and its org's listing, and no file - except a new
  `default_branch`, which forgets that repo's files and metadata;
- an issue write forgets that repo's issue listing only, and an issue CREATE lists the
  repo afresh first (another run may have opened the same title since);
- every other write (teams, collaborators, invitations, secrets, Actions settings,
  dispatches) forgets nothing.

A file read that a write forgot is asked again with `If-None-Match: "<blob sha>"` (a file's
Contents-API ETag is its blob sha), unfiltered and with `--include`: gh runs `--jq` over a
304's empty body and fails, so the answer is projected in Python. An unchanged file comes
back as a 304, which GitHub does not count. The ETags live for the run only. Per-repo
questions a sync asks hourly are answered from one read each: one GraphQL query per
semester lists every repo's direct collaborators with their permission (GraphQL has its own
budget), one listing gives the org's members, and a release dest's or an
`instructors-<tag>` team's grants are read once. A faculty grant held at or above its level
is left alone (the floor never demotes); a student or role-team grant is skipped only when
it is exactly read, so an over-grant is still put back.

**Held once per run.** Above the raw reads, what a run derives from them - a file's text, a
repo's tree, the parsed schedule, a course's defaults, the course facts every semester's
`status.json` renders, the token's login - is a `run.per_run` answer on the one `Run`
(`run.current()`). Each names what it was read from (a file, a repo, an org); a write this
process makes there forgets it, by the rules above. Every caller gets its own copy of a
parsed plan or course. The scheduler's one listing of a semester is held in `Run.listings`
for its tick. Add a memo with `run.per_run`, never `functools.cache`: tests reset the run
(`run.reset`), not each memo. Every hand-edited config file is read through `config`
(`read_course`, `read_semester`), so absent, empty and malformed mean one thing everywhere.

Keys are case-insensitive, as GitHub's owner and repo names are. Blobs are never forgotten.
The memos are off outside a CLI run (the e2e harness reads what remote runs write), and off
for a CLI whose parser says `CLIParser(read_once=False)`: `migrate`, and any future CLI
that waits on other runs and then acts on what they wrote. `migrate.settle` also forgets
everything when it returns (`ghcli.forget_all`). The Console runs its op and the closing
status refresh in one process, so the refresh reads through the op's memo; the op's own
writes are what keeps it current.

`tests/test_api_cost.py` drives every operation a workflow or the Console runs against a
fake `gh`, a term into its run, at two and at four students, and fails when one costs more
than 25% over what was measured. Its unit is one `gh` invocation: a listing is one request
per hundred rows, so one call may be several pages.

**Cost model** (the input to decision 0014). Measured on the demo on 2026-09-26, idle. `S`
live semesters; in semester `s`, `A` assignments and `R` repos (about `(A + 1) x students`).

- A Scheduled release tick: `10 + sum_s (17 + 7 A + r + ceil(R / 100))`. The 10 is the
  listing step and the release step's own course reads. Per semester: the release step's
  preview reads (`11 + 5.5 A`), the grading leg (`4 + 1.4 A`) and its report leg (2). `r`
  is what a real release adds to its preview per semester (the dest, its grants, digests,
  re-reads after writes): 40 measured before WP-H5 (an isolated tick, 149 for a preview of
  66); the fake puts it at 5 after, an extrapolation not yet measured live. Each student who
  pushed to an assignment whose sheet is still open adds 2. A semester with due copies
  reads its release record once (decision 0043); a copy not in it costs one tree read of
  its destination repo, and a tick that ships or seeds writes the record once. A tick
  whose due copies are all recorded clones nothing.
- A Sync membership run: `12 + sum_s (20 + stale + 2 ceil(R / 100))`, `stale` being the
  repos of students who left the roster (their invitations are read per repo).
- A status write (a config push, a Console run, the nightly refresh): 48.
- Daily: Sync site 55 a semester, Refresh 100 to 170 a course.

A course costs `t x tick + membership + 48 w + (55 S + 170) / 24` calls an hour, `t` ticks
and `w` status writes an hour. Typically `t = 4` (the ds01 timer; GitHub's cron delivers
2-7% of its fires) and `w = 0`. The worst case has both drivers delivering every slot,
`t = 8`, plus a push-scoped tick and a status write per semester-config push. With `r = 40`,
one live semester with six assignments and 60 students is about 500 calls in a typical hour
and 1,000 in the worst: one shared account holds five such courses with 2x headroom
typically, and in the worst case five use the whole budget and two keep 2x headroom. At
`r = 5` the figures are about 370 and 730. Archived semesters cost nothing. A step's
`[budget] used` counts the whole account: the ds01 timer fires every course in the same
minute, so a tick it delivered reads higher than one GitHub's cron delivered alone.
