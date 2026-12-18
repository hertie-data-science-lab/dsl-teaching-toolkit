# Manually release materials to a semester

Deploy any path - a session folder, a dataset, a syllabus file, a code subpackage - from the staging course-org repo into a student-facing semester repo.

> NB: this is the manual ad hoc alternative to [pre-scheduling & automating](07-schedule-releases.md) the semester's releases.

## Prerequisites

- A bootstrapped [course org](01-new-course-org.md).
- A course [materials repo](02-add-materials-to-course.md) with the sessions you want to release.
- A bootstrapped [semester org](04-new-cohort-org.md).

## The schedule automatically handles releases in advance (recommended)

A `files:` item of a `schedule.yml` entry releases exactly what the ops below do, at the time you give it: [Schedule releases](07-schedule-releases.md). One setup cost, and the entry appears on the deployed `<course>.github.io` site so students see the plan in advance.

## Release by hand

### From the console

In the semester nav, **Materials** opens **Released materials this semester** (each semester
repo as students have it, every file opening in the viewer), **Released materials that differ
from their source files** ([below](#released-materials-that-differ-from-their-source-files)) when a released folder differs from the course copy, and
**Release by hand** (folded; click its title to open it):

1. **From**: pick a course repo. Its tree is on the left.
2. Tick files or folders (a click anywhere on a file's row ticks it). Each row's chip says where
   it stands against the semester:
   - **released** (the name greyed): the semester already has this version; nothing to release.
   - **behind**: the course copy changed since its release; a release updates the semester.
   - **ahead**: edited in the semester since its release; a release merges onto that edit. Its
     **PR into source** carries the edit back to the course ([below](#carrying-cohort-edits-back)).
   - **diverged**: changed in both; a release opens a pull request ([below](#fixing-something-you-have-already-released)).
   - **removed in semester**: released, then deleted in the semester; a plain release changes
     nothing; **Overwrite** in the panel below, or ticked in the release's Options, restores the course version.
   - **not released**: not in the semester yet.
   - **withheld**: a `.releaseignore` line keeps it from students ("withheld by `drafts/`"), or the
     institution's default for solutions and tests ("withheld by default"); a `!` line that
     releases one says so ("released by `!solutions/`") ([below](#withholding-files-with-releaseignore)).
   - **never released**: secrets, git metadata and grading files; no release carries one.
3. On the right, the manifest lists every file the release copies and where it lands, grouped
   by folder. **To** over it is the semester repo (the semester's Default destination to start
   with). A group's **Edit destination** sends it to another repo or path; a group going to a
   different repo is marked `(!)`.
4. **Release** opens the run's panel; run it there. A path with a comma in it cannot be ticked
   (rename it), and a release of several hundred individual files is too long for one run: tick
   their folders instead, or release in two goes.

Picks from several course repos (switch **From**; earlier picks stay in the manifest) into
several semester repos go out as one run. **Want to automate these releases? Schedule on the calendar**, under the panel's title,
opens a new Schedule entry with the same files (or an empty one, with nothing ticked) instead, to
release them at a time ([07](07-schedule-releases.md)).

The same view is on each course repo's settings page (**Course materials** → the repo →
**Files** → **Release**), with **Release into** choosing the semester
([02](02-add-materials-to-course.md)). Its **Browse** view marks whatever does not reach
students with one plain **withheld** chip; **Withhold** says why.

### Released materials that differ from their source files

A folded panel listing every released folder whose files differ between the course copy and
the semester's (scheduled releases and releases by hand alike), its count the differing files: **ahead** (edited in the semester, a file added there included), **behind** (changed in the course since the
release, a file added there included; a released file deleted there reads **removed from the course**) or **diverged** (both). A filter narrows it to one kind.
**PR into source (all)** opens one pull request per course repo carrying every semester edit back
([below](#carrying-cohort-edits-back)). Under each folder, each differing file has
**Re-release** (that file's course version, merged onto the semester's edit; a conflict opens a
pull request; its Options can **Overwrite the semester's copy** instead, discarding its edit),
**PR into source** (that file's semester edit only), **Open**, and **Diff**, which shows what changed under the row (text files), with
**Compare on GitHub** for an edited one. A file removed from the course has **Remove** instead:
it takes that one file out of the semester's copy and releases nothing else. A file released by
hand, or by a release of that file alone, has no Remove; delete it in the semester repo. While a re-release waits in its pull request, the
file says **Release pending in a pull request**, with **Open PR** to resolve it on GitHub and
**Overwrite** to take the course version. Nothing changes until you choose.

On a course repo's **Files** → **Release**, a notice says when the chosen semester has edited
released files from that repo, with **PR into source** and **See which**.

### The ops

Two ops, in the console or on the CLI:

- **`release.entry`** (`python -m dsl_course release.entry`) - ships one schedule entry's files now, ahead of their time.
- **`release.adhoc`** (`python -m dsl_course release.adhoc`) - copies a path no entry names. Its arguments are a `files:` item's under their op names: `course_source_repo` (`from_course_repo`), `course_source_path` (`from_path`, comma-separated for several), `semester_dest_repo` (`to_semester_repo`, default: the semester's `materials_repo`; created if missing, private, `students` + `auditors` read) and `semester_dest_path` (`to_path`, default: the source path). Either repo may also be a comma-separated list, paired in order with the paths (one item applies to all), so one run can draw on several course repos and land in several semester repos.

No release lands in a repo the semester uses for something else: `semester-config`, `.github`, `join`, the `*.github.io` website, a `grades-*` gradebook or a student's `<assignment>-<handle>` repo. `release.adhoc` refuses one, `--validate` drops a `files:` copy naming one, and a `materials_repo` or `release_destinations` default naming one is ignored.

### How to specify release paths

- **One folder or file**: `lectures/02_intro` → lands at `materials/lectures/02_intro`.
- Root files are just paths too: `SYLLABUS.md`.
- **The whole repo**: `/` (or `.`), minus `.git`, `.github` and `.system/` (your operating notes `MAINTAINING.md` and the syllabus example - never released).

Re-releasing is safe - copies are additive and idempotent. A release made here is recorded like a scheduled one, so the scheduler does not copy it again - even a copy whose planned time is still to come: releasing it by hand is its release, and its `release_datetime` becomes the time it went out.

### Phased code release

The same copy releases **code**, because code is just another path. Keep a growing package in a course-org repo (e.g. `lecture-code-f2026`) and disclose it topic by topic as you teach: 
- `from_path` = `mlpkg/simulation` (a subpackage folder) or `mlpkg/train/warmup.py` (a single module). 
- Copies are additive, so each release extends what students already have 
- release the package base early (e.g. `mlpkg/core`) so partial releases still import. The [example schedule](../example-course/semester-org/schedule.yml) shows the scheduled version of the same pattern (weeks 1, 3 and 5 each unlock an `mlpkg` subpackage).

## Fixing something you have already released

Two routes, and both stick.

**In the course org**, then release again - the right one for anything next year's semester
should also get. A release overwrites the file at that path, so the correction lands; a copy
is only additive in that it never *deletes* anything. The scheduler ships each copy once, so
the correction waits for that release again unless the semester sets
`autosync_released_edits: true`.

**In the semester's copy**, straight into the released repo - the right one when a lab is
broken during class. Instructors have push there, and the edit survives: a release lands on
the repo's `upstream` branch and is **merged** into the branch students read, so the two
changes are combined rather than one overwriting the other. Carry it back to the course org
afterwards, or next year starts from the uncorrected version (below).

If the same lines changed on both sides, the merge cannot be made automatically. The release
then leaves the branch students read exactly as it was and opens **one pull request**,
`upstream` into that branch, with the `instructors` team asked to review. Nothing is lost -
the released version is on `upstream` - and nothing has moved for students until somebody
decides. Resolve it and **merge**, keeping the semester's version, the released one, or a mix.
Further releases keep adding to `upstream` and re-use that same pull request; closing it
unresolved does not settle anything, because the conflict is still there and the next
release opens the question again.

**To overwrite instead of merge**, release with `replace` (`release.entry` or
`release.adhoc`). The release still lands on `upstream`, but the branch students read then
takes the course version of exactly the released paths, in one commit, so the semester's edits
to them are discarded and no conflict can arise. Files the semester added under those paths
stay, and nothing outside them changes; with `remove_deleted` the files the course copy no
longer has go too. A conflict pull request already open for other paths stays open. Carry any
semester edit you want to keep back first (below).

**The first release after upgrading is the exception.** A semester released before this
version of the toolkit has no `upstream` yet, so that first release cuts it from the branch
students read as it stands and lands on top of it - which overwrites an edit typed into the
semester's copy between the upgrade and that release, with no pull request to review. From
the second release on, edits are kept.

`upstream` is the toolkit's branch. Do not work on it and do not make it the default: the
default branch is what students read, what the website reads, and what a release merges
into.

<a id="carrying-cohort-edits-back"></a>

## Carrying semester edits back

A fix typed into the semester's copy is not in the course org, so it is not in next semester's.
The `release.propagate_back` op (console, or `python -m dsl_course release.propagate_back`) copies each released path back from the
semester repo over its source in the course org, on a branch named for the semester, and opens
one pull request per source repo for faculty to merge, cherry-pick or close. Run it with
`preview` first to see the pairs.

What it does and does not carry:

- only paths that have actually been released - it walks the `files:` of the semester's entries;
- **deletions are not propagated**: a file you removed from the semester's copy stays in the
  course org, and the pull request says so;
- a semester repo that is **behind its latest release** - one with the conflict pull request
  above still open - is skipped until that pull request is merged, because its copy is
  missing what the course org has already released; the pull request names what was left;
- a full run regenerates the branch, so re-running after more edits refreshes the same
  pull request rather than stacking on it.

To carry back only some files, give `paths`: a comma-separated list of semester-side paths,
each `<dest repo>/<path>` or, in the semester's materials repo, just `<path>` (for example
`lectures/01/lab.md, extras/week01`). Each must lie inside something already released -
on schedule, early, or by hand; one that does not refuses the run and is named. Each is
mapped back through the release record to the course path it came from. Per-path runs add
up: while their pull request is open, the next one adds its paths as further commits, so
proposing two files in turn proposes both. A full run starts the branch again, and so does a
per-path run after a full one, or after the pull request was merged or closed.

Archiving a semester runs it first, so the semester's corrections are offered back before the repos
are frozen.

## Students propose fixes by pull request

Students read the materials repo and cannot push to it. They can fork it and open a pull
request - which is how they report a typo in a lab, and how both of the courses this toolkit
grew out of have always worked. A pull request lands on the branch students read like any
other, so a merged one is live immediately and survives the next release.

The invitation is in the semester's home page and in `join`. It reaches only semesters
bootstrapped after it shipped: both files are instructor-owned and seeded once, so an
existing semester needs the paragraph pasted in by hand.

## Withholding files with `.releaseignore`

Materials repos are scaffolded with a `.releaseignore` whose lines are all commented out -
uncomment or add to it.

Its syntax is **exactly `.gitignore`'s** - patterns, `**`, character classes, `!` to
re-include, `/` to anchor or to mean a directory, `#` comments.

It applies to every copy out of the repo it sits in: the semester release, the public
website and the assignment handout. The institution withholds two groups by default, at
any depth, whatever the case:

- **Never released**: `.git`, `.system`, `.env`, `.env.*`, `grading_config.yml`,
  `grading.yml`. No copy carries one, no `!` line re-includes one, and a release that names
  one outright is refused with a warning on the run summary.
- **Content**: `solution`, `solutions`, `tests`. A folder release leaves them behind unless a
  `!` line in this repo's `.releaseignore` re-includes them (`!solutions/`; the last matching
  line wins and anchoring works as for any other line, so `!/solutions/` means the root one
  only). A path named outright ships exactly what it names (`from_path:
  solutions/labs/02_lab`). `--validate` warns when a folder leaves one behind. The public
  website never takes a `!` line's word for these: its copy leaves them behind whatever
  `.releaseignore` says, the open internet being a different audience from enrolled students.

Clutter such as `.DS_Store` is never copied either. A `.gitkeep` is copied (it is how an empty
folder ships) but never listed on a site. The sites then choose what they show on
top (`student_site.host`, `open_course_site.publish`:
[11](11-configure-cohort-site.md#what-the-public-sites-show)); the semester site never hosts
either group, even once released.

An assignment is not a materials copy: its template copy and its solution push carry exactly the
template's files, `tests/` and grading files included. The denylist and the sites' selections
do not apply; only the template's own `.releaseignore` withholds (and the toolkit's own Release assignment button stays out).

What that means in practice:

- **Nested.** A `.releaseignore` in a subfolder applies to that subfolder, and overrides the
  one above it. Patterns anchor to the file's own directory.
- **Silent.** Withheld files simply do not appear. The run stays green and says nothing.
- **Reviewed once.** Until the file says it has been reviewed, the Dashboard's materials
  checklist asks you to; **Confirm** (the `materials.confirm_withheld` op) marks it reviewed
  without changing a pattern, for a course that withholds nothing.
- **Not retroactive.** Adding a pattern stops *future* copies; it does not delete a file you
  already released. Remove that from the semester repo by hand.
- **Naming a withheld path is refused.** Asking to release a path a `.releaseignore` covers
  copies nothing and warns on the run summary - the same way `git add` refuses an ignored
  file. `--validate` on `schedule.yml` flags it too, so a scheduled release says so when you
  commit it rather than months later when it fires.

Two things differ from `.gitignore`, both deliberate:

- **The file itself is never released.**
- **It covers each repo it lives in, not the whole course.** A pattern in
  `course-materials-f2026` does nothing for `assignment-linear-regression`; put one in each repo you
  want filtered. For an assignment, patterns on the default branch filter the starter
  students receive, and patterns on the `solution` branch filter the model answer.

## The unwritten root stubs are withheld until you write them

Two root files are withheld while they are still the scaffold's placeholder: `README.md` and
`SYLLABUS.md`. Releasing the repo root (`/`), or naming either outright, would otherwise
publish faculty instructions as the students' course overview, and an empty table as their
syllabus - which the site then pins on the semester home page.

So while the file is untouched the release **skips it and says so**. Everything else in the
release still ships and the run stays green; the withheld file appears as a warning on the
run summary. Rewrite it for students and release again.

Only the ROOT file is ever withheld - a `README.md` inside a session folder is your own
writing about that session and always ships.

## Live updates to the deployed `<course>.github.io` site

Released materials appear on the site automatically, on the row of the schedule entry that
names them (a path no entry names is in the semester site's All Materials only): a release triggers **Sync site**, as
does a push to `semester-config/schedule.yml` or `semester.yml`, and there is a daily sync
besides. Run [Sync site](https://github.com/hertie-dsl-demo-course-e1234/.github/actions/workflows/sync-site.yml)
by hand only when you don't want to wait - e.g. after editing a file inside an already-released repo.

> What the site shows, what redeploys it, and which files it overwrites:
> [11 Configure the semester website](11-configure-cohort-site.md).

## Next

- [Add an assignment](03-add-assignment-to-course.md), then [release it](09-release-assignment-to-cohort.md).
- [Schedule releases](07-schedule-releases.md) - the same fields, fired automatically.

---
**Demo:** released into [`hertie-dsl-demo-f2026`](https://github.com/hertie-dsl-demo-f2026); site at
`hertie-dsl-demo-f2026.github.io`.
