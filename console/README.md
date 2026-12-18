# DSL Teaching Console

A static web app (Vite + TypeScript + Preact) that shows an instructor their courses and
semesters as the lifecycle model describes them, and a student their semesters, reading GitHub
with the person's own token.
Deployed by `.github/workflows/console-pages.yml` to
https://hertie-data-science-lab.github.io/dsl-teaching-toolkit/ on every push to `main` that
touches `console/` (a preview loop adds its branch while it runs); the build reads
`orgs.yml` from the branch it was built from.

## Run it locally

Node 22 or newer (`.nvmrc` pins 26).

    cd console
    npm ci
    npm run dev        # http://localhost:5173/dsl-teaching-toolkit/
    npm test           # vitest, against a fake fetch; no network
    npm run typecheck
    npm run build      # into dist/

## Sign-in

Three paths, all behind the `Auth` interface in `src/auth/` (`ConsoleAuth` holds them).
Whichever is used, the console can read or change exactly what that account can on GitHub,
and the token stays in `sessionStorage`: it is gone when the tab closes. At reload a saved
token or App session is dropped only when GitHub (or the relay) refuses it (401 or 403). With
no answer either is kept and checked again (`untilAnswered`, one policy for both), the screen
saying it is retrying. Sign-out also
ends any run the console is following and forgets this session's runs and previews.

- **Sign in with GitHub** (`AppAuth`, decisions 0002 and 0011): the default where an
  institution runs the relay. The web flow goes to GitHub with a `state` and a PKCE
  challenge, comes back to the console's own URL, and the relay (`relay/`) exchanges the code;
  the console refreshes the 8-hour token five minutes before it runs out. Shown only when the
  build sets both `VITE_GH_APP_CLIENT_ID` and `VITE_AUTH_RELAY_URL`; the App's callback URL
  must be the console's URL (for Hertie
  `https://hertie-data-science-lab.github.io/dsl-teaching-toolkit/`), the App must be
  installed on each course and semester organisation, and its permissions must include the
  organisation permission Members: read (discovery reads the person's memberships).
- **Fine-grained token** (`PatAuth`): the no-server fallback, for an institution that runs no
  relay or when the App sign-in is blocked. It is owned by one organisation and reaches only
  that one; the sign-in probes the organisations it can check and names those the token
  cannot see. It needs the organisation permission Members: read, since both the probe and
  discovery read `GET /user/memberships/orgs/{org}`. The organisation must not require approval of fine-grained tokens (decision 0011
  has the semester set-up turn that off). Discovery finds its organisations another way (below).
- **Classic token** (`PatAuth`): `repo` and `workflow` scopes, checked from the
  `X-OAuth-Scopes` header. Works everywhere the account does; the widest grant of the three.

Build-time settings, for `npm run build` or `npm run dev`:

    VITE_GH_APP_CLIENT_ID=Iv23...    # the GitHub App's client id; empty hides the App button
    VITE_AUTH_RELAY_URL=https://dsl-console-auth.<subdomain>.workers.dev
    VITE_GH_APP_SLUG=dsl-teaching-toolkit  # the App's URL name; empty drops the install step

The deployed console gets them in `.github/workflows/console-pages.yml`, as an `env:` on the
`npm run build` step, from the repository variables `GH_APP_CLIENT_ID`, `AUTH_RELAY_URL` and
`GH_APP_SLUG` (any may be empty).

## Setting up an org

The first step of New course and New semester lists the three things only a person can do on
GitHub, each with a tick that appears by itself (the step re-checks every 10 seconds and when
the window regains focus, never while the tab is hidden, until all pass): create the org, install the console app on it,
and invite `hertie-dsl-bot` as an Owner. The bot accepts the invitation itself, on the
scheduler's next quarter-hourly run in any course org, once the maintainers have added the org
to `orgs.yml` (`dsl_course/invitations.py`; maintainers.md, "The course org registry"). New
semester lists the semester's org in the course's `semesters.yml` when its owner presses
Continue on that step (never on a poll), and the course's own run accepts the bot's invitation
to it - but only once the course is in `orgs.yml` on the toolkit ref it runs (`release` unless
`course.yml` pins another), so a brand-new course's semesters wait for the Promote that carries
its entry. Until the org is listed the bot line says to press Continue; while the course is not
registered on its ref (`courseRegisteredOn`) it says the DSL team must act. Whether
the app is installed can only be seen from an App sign-in, and only once the org has a
repository: `GET /user/installations` lists an installation only to someone with access to one
of its repositories, so on a new, empty org it is missing even right after the install. With a
token, or on an org with no public repository yet, the line says it cannot tell and does not
hold the step back.

The install link goes to the App's install page for that org in the same tab, and GitHub
sends the person back to the App's **Setup URL** with `installation_id` and `setup_action`;
the console drops them and reopens the wizard step the link was pressed on. In the App's
settings (General, Post installation):

- **Setup URL**: the console's URL, `https://hertie-data-science-lab.github.io/dsl-teaching-toolkit/`;
- **Redirect on update**: on, so changing an existing installation comes back too;
- **Request user authorization (OAuth) during installation**: off (GitHub then ignores the
  Setup URL).

The build writes a Content-Security-Policy meta into `index.html` (`src/csp.ts`): scripts from
the console's own origin, calls to `api.github.com`, `github.com` and the relay's origin,
images from GitHub's avatars, fonts from Google Fonts, frames from blob: URLs only (the
viewer's PDF frame), and no `'unsafe-eval'`: the
schema validators are compiled at build time (`virtual:validators` in `vite.config.ts`, Ajv
standalone, from every schema under `schemas/` and each op's `args_schema`), so a schema the
console validates against must live there. The relay URL must be https. `npm run dev` leaves
the policy out.

## Roles and modes

Role is per organisation, from the signed-in account (decision 0011 rule 2), and one person
may hold both across organisations:

- **instructor** of an org: push on its `.github` repo, or the org is a semester registered by a
  course the person can write to;
- **student** of a semester org: an active member with no push on its `.github`;
- anything else is not shown (a course the person can read but not change still shows read only,
  unless they only study in it: then they reach it through their semesters, decision 0031). A
  student cannot read a semester's pointer, so its course is the known course whose registry
  lists it.

An instructor always lands on **All courses** (decision 0030): every course the lab runs, read
from the toolkit's public `orgs.yml`, in three sections, **DSL courses**, **This semester**
(running semesters) and **Past semesters** (archived or past their end, newest first, ten at a
time with Show more; always shown, saying so when the person has none). A semester whose end
cannot be read ends on a last day its key implies (a fall semester on 31 January, spring 31 July,
summer 30 September, winter 31 March), over once the next day starts in its timezone. The person's own rows are in colour and ordered by what needs
them, each card with the course code on a quiet line under its title and naming their role
(course admin from `course.yml`, else instructor or teaching assistant from the newest
running semester's `semester.yml` `people:`, else "you teach on this course"); the others are greyed,
not links, and say "Not one of your courses" ("You are a student" for a course the person
studies in). Each section has its own **My courses** checkbox (the first one in the page head,
left of New course), on by default and kept in this browser per account and section; while it is
on, the head says how many rows it hides ("+2 others"). Then **Your semesters** (one card per
semester the person is a student of, past ones greyed; such a semester shows only here, never
also as a row above, decision 0031). For a student-only account it is its own page, laid out as
the instructor's (decision 0029): **This semester** (the live ones, each card with its week and
"Next: ...") and **Past semesters** (archived, or past their last day; with no dates read yet,
by the date their key implies), which a **Current only** checkbox in the page head hides (kept
in this browser, per account). A student-only account with exactly one live semester (neither
archived nor ended, judged by its key) lands on its Home instead; the side nav and the
banner call an ended semester ended by the same rule. The top bar's Guide explains the
instructor console, so only a person with an instructor role sees it.

The mode picks the shell. `?semester=<org>` opens that semester's student screens, the
semester site's tabs (decision 0035 rule 3): Home, This week, Schedule, one tab per kind that
has rows (Lectures, Labs, Readings, ...: the kinds whose policy entry has a tab, in policy
order, labelled as the site labels them), Assignments, All materials, Instructors. For a
semester the person teaches, that is the **Student view** (the Student view pill in the
course banner): the same screens with the instructor's own identity and a note, never a
student's repos or marks (rule 7). Its top bar reads "Student view (preview)", a link back to
the semester's Dashboard, as is "Back to instructor view" in its banner. Anywhere else the
console is in instructor mode for anyone who teaches somewhere, and in student mode otherwise.

The **side nav** is one tree in both consoles (decision 0031 rule 11), with the chevron before
what it expands. An instructor's is anchored on the open course: "All courses" above it, the
course name (a link to its Dashboard), the course's pages (Dashboard first, where the name
goes, as a semester's Dashboard is where its name goes; a read-only course shows only Dashboard),
then its semesters as nodes: being set up
first, every live one (a green dot), then past ones ("ended" or "archived") newest first to
three rows, the rest under "Older semesters (n)". A semester node carries its problem count
(now or soon only, `problemCount`); its Dashboard leaf does not repeat it. The open semester is expanded to its nine
pages, else on a course page the newest live one; one at a time. Other courses are reached
through All courses, and so are the person's own student semesters. A student's tree is
inverted, since a student takes each course once: the open semester's term is the anchor, its
courses the nodes (each a link to its Home, the open one expanded to its tabs, each with the
site's Font Awesome glyph drawn inline; its kind tabs once its `student-status.json` is read),
another live term under them, and Past semesters below, each expanding to its courses as
links. A Student view's tree is that one semester's. A slim handle on the nav's edge hides it in both consoles
(materials-release decision 9): the content then spans the page, the top bar's Menu shows it again
in place (`menuPress`; below 860px Menu is the drawer), and the choice is kept in this browser (`console-nav` in local storage).

The top bar carries the Hertie mark before the console's name in both consoles (decision 0035
rule 2), drawn as inline SVG in the bar's text colour. Every course and semester page, in either console, opens with the **course banner**: crumbs
that follow the tree ("All courses › Course › Semester"; a student's "Your semesters ›
Semester › Course", led by All courses for a person who also teaches), the course name as the page's one h1, and on a semester page the
semester's line under it (its name, state, week and dates) with the Student view pill (or
"Back to instructor view") and the semester on GitHub on the right. The course Dashboard's banner
carries New semester; each page's own title is an h2 under the banner, with its `?`. A
student's banner takes the week and the dates from `student-status.json`, and This week says
how old that file's facts are ("Updated 3 h ago"). The footer names the course and the
semester. On a phone the preview's top-bar link reads "Preview".

Both **Dashboards**, the course's and each semester's, share one model of readiness (decision
0034, `model/readiness.ts`). The engine writes every field (`bites`, `need`, `stage_need`,
`horizon`, `verdict`), and every helper and screen trusts them. Every item has a need (needed or suggested), a
state (done, open, has a problem, waiting) and, for a problem, a time: `now` (passed or
undated), `soon` (within `horizon.days`, 7 by default) or `later`. A screen tiers the problems
once per render (`tier`, memoised on the status) and hands the list to every
consumer: the strip's counts, the panel's rows, the Problems and Coming up tabs and the release
marks. Only now and soon are red and counted (`problemCount`): the nav, Home's cards, the
course's Semesters rows and the Dashboards all show that one number. Screens join problems on
their structured fields, never on `id`: `kind` (the code) and `release` (the schedule entry a
problem holds back). A released folder that differs from its course copy (`DIVERGED_*`, decision
0043) is a `later` suggestion: it shows in Coming up and, on the release's page, as the
"Differs from the course copy" panel (`screens/Divergence.tsx`, `model/divergence.ts`) with its
files, links to both copies, Release again (with "Also remove the N files deleted from the
course copy", unticked) and Keep for future semesters. Rows mark their state: a tick, a red `!` with Fix, a hollow circle
(needed), a dotted circle and "optional" (a suggestion), a dash and the engine's "Waiting for
<step>". No colour bar and no legend. The words (verdicts, chips, time words) live in
`model/format.ts`.

Each Dashboard opens with its **verdict line**: the engine's `verdict` (state, problem count,
the first missing needed item, coming up), worded by the console, with the suggestions tag
counted from the rows and the set-aside list as last read. A status with no `verdict` (the
previous engine's, one tick at most) shows no verdict line. The course's: "Needs fixing: n problems", "Not ready: <the first needed setup step open>" or "Ready
for a new semester", tagged "· n suggestions". The semester's is the term's health over the
horizon: "Needs fixing: n problems in the next 7 days", "Not set up: <the first needed step
open>" or "On track: nothing to fix in the next 7 days", tagged "· n coming up". Its words are
a button to the Problems tab; there is no separate problem badge in the page head.

Under it (on a semester, under the week strip) sits one **tabbed panel** (`ui/DashboardTabs`,
`id="dash-problems"`; only the current tab's body renders, and what the open tab is for sits in a `?` after its label, so the body starts with the rows), Problems first and selected: Problems (a red count, or a green tick when
none), on a semester Coming up, then Suggestions, Set aside, and Setup at the right (a green
tick once every needed step is done, else "n of m"). On the course, Problems lists the course's
own problems now or soon (a settings file that does not parse, a template's problem); a
semester's problems are on its own Dashboard, counted on its Semesters row. On a semester,
Problems groups the problems now or soon as Overdue, Next 7 days and Any time, whatever weeks
the strip picks; Coming up lists the later ones by week (a template's brief or starter a later
hand-out cites among them, as the engine writes it), with the day each becomes a problem.
Suggestions lists the suggested setup steps and to-dos; the syllabus and its weekly plan are one
engine check, "Syllabus". For a viewer with write access the circle before a suggestion is a
button (decisions 0032 and 0034, `useSetAside`): it asks, then writes the id into the course's
`course.yml` `set_aside:` through the Course details save path, and the line moves to Set aside, with Bring back. A needed item has no circle. A
needed to-do is never listed in the panel: it shows once, at its point of need, the repo's row
("Not ready" and the first missing needed item) and its settings checklist, split into Needed
and Suggested.

Under the course's tabbed panel, the other panels, Course materials followed by Assignment
templates (one block, heading the left), Semesters (heading the right; each with its next
automatic event and its count), Course details (with the public website's indicator and Publish
button) and Recent activity (the last five operations across the course and its live
semesters; who ran each comes from its outcome file), go wherever the two columns come out
closest in height (`splitColumns`, from each panel's estimated height). Until the course's and
every semester's status has loaded the columns keep a fixed layout (`SETTLING_COLUMNS`), so
panels do not move as each arrives. The semester Dashboard's line under its title says only
what the banner does not: the start, while the semester has no end date (the exams and the
archive date are on the Schedule and the agenda). It has no Assignments panel: each
assignment's state and progress are on the Assignments tab, which also lists the course's
templates the semester's schedule does not use, each with Add to the schedule. Its Students panel is the roster
meter plus every state, each line opening the Students tab: on the roster with no code sent
yet, codes sent but not joined yet, and joined (`status.json` does not say who has an org
invitation still to accept, so that step is not counted); it is hidden once every row has joined.
**Released materials** (`?cohort=<org>#materials`, nav label Materials, after Schedule) is the
course materials index's mirror for the semester's copies, what students have received: one row
per materials repo (`materials`, then any other repo a released entry of `status.json`
`releases` wrote to), with its count of releases, last change, Open, and the index's tree
(`RepoFiles`, `MaterialsTree` with `at="cohort"`), each file opening in the viewer beside it
(`?file=`, `?folder=` as on the index), in a fold titled Released materials this semester. Then,
collapsed and drawn only when there is one, Released materials that differ from their source
files (its chip counts the differing files): each released folder
(`status.json` `releases`, the last release per destination, and every file the semester repo's
`upstream` branch holds, so a release by hand counts too: its folder is the file's own, its source
the same path in the newest course materials repo that has it) whose files differ, worked out
three-way in the page (`outOfStep`, worked out once per status and set of reads: every file on
`upstream` mapped to its source through the deepest release covering it, and what a release's
folder copy takes (`groupPicks`) that `upstream` lacks, then `fileStates`; a file the default branch adds counts ahead, "added in the semester"; a released file
the course has since deleted, still on the default branch, is `deleted` ("removed from the course", behind); `folderStep` ahead / behind / diverged), its files filtered by step (`.seg`, counts of
files; a file the course added is behind), beside one PR into source (all) (`keepFuture`, the
full run, greyed when nothing is ahead or diverged). Each folder is a fold, open at first, headed by its path alone;
under it each differing file is a row: its name, chip, a muted "+A −D" once its diff is read
(`useDiff`; "binary" for a document or image), Re-release (`reRelease`: `releasePicked` of that one file onto
its released copy, Options the advanced Overwrite, `replace`; greyed for ahead and for a file only the semester has),
Overwrite beside it for a file removed, ahead or diverged (Re-release with `replace` set, and a confirm line),
for a `deleted` file Remove in place of Re-release (`removeReleased`: `release.entry` with `remove_paths`
`<repo>/<path>`, that one file out and nothing released; a file released by hand, or by a release of that
file alone, gets a note instead),
PR into source (`keepFuturePaths`: `release.propagate_back` with `paths`, always `<repo>/<path>`,
as the engine reads a leading repo name as the repo; greyed for behind), the Open split button
(`ui/OpenSplit.tsx`: the semester copy on GitHub, its arrow `useMenu` with GitHub, github.dev and
the editor from Profile) and a Diff toggle drawing `ui/FileDiff.tsx` under the row (the course
blob against the semester's default-branch blob as a unified diff, the `diff` package imported on
first open, text only, capped at 2000 lines; headed by the path, what it compares, and Compare on
GitHub `compare/upstream...<default>#diff-<sha256 of the path>` for ahead and diverged). A release that conflicted waits in an open pull request from the semester
repo's `upstream` branch (`listPulls`, read once per repo listed, and `listPullFiles`, the files it
changes, once per pull request): each ahead or diverged file that pull request changes then has, in place of Re-release, an amber "Release
pending in a pull request" with Open PR and Overwrite (Re-release with `replace` set, and a confirm
line). The engine's `DIVERGED_RELEASED` lines stay on the Dashboard. Below it, for those who can change the course, the Release by hand fold: the Files
panel's Release view (`ui/FilesPanel.tsx`) from the course's materials repos and Other repos
(Add a course repo sets the `dsl-materials` topic, as Treat as course materials does); its
lede, "Want to automate these releases? Schedule on the calendar →" with its `?`
(`SCHEDULE_LINK_HINT`, or the `scheduleHint` prop; always shown; the course page's Files panel shows it in Release
only), opens the Schedule's new supporting-files entry with the picks
(`?from=&paths=&to=&at=`, `scheduleNewHref`). `?cohort=` with
`#materials` is this page (`screenOf`); `?course=` with `#materials`, and `#materials-<repo>`
under either, are the course's, so the course nav's Course materials link names the course.

A course materials repo's **settings page** (`?course=<org>#materials-<repo>`) keeps its
checklist and Syllabus panels; its **Files** panel (`ui/FilesPanel.tsx`, materials-release
decisions 1-8) replaces the Withheld panel. One tree, one right column, a `Browse | Withhold |
Release` control, Browse first. Browse: a name opens the viewer in the right column. Withhold:
ticked reaches students, an untick writes a `.releaseignore` line, the pattern box on the right,
the Save bar below. Release: ticks pick what to copy now, `Release into [semester]` (the
course's live semesters, newest first) over the tree, the manifest (`ui/ReleaseManifest.tsx`) on
the right. In Withhold and Release a click on a file row toggles its tick; folder names open and
close in every view; a splitter (`ui/Splitter.tsx`, on the viewer's `Split`; its drag, keys and
double-click are `ui/dragHandle.ts`, which the marks grid's column grips share) sizes the columns,
25-75%, double-click resets. Each row's chip, tick and folder roll-up come from one standing
(`edit/badges.ts` `standing`, `.releaseignore` compiled with the institution's content names as
implied first lines, `compileAll(lines, { defaults: true })`), worked out once per render in one
post-order pass (`treeModel`); the Withhold summary counts the same standings (`tally`). Chips
(`ui/StateChip.tsx`): Browse chips one muted `withheld` on every row that does not reach
students (no strike-through, no note why, `PatternTree` `plain`); Withhold chips what a release
leaves behind; Release shows each file's state against the run's destination, three-way
(`model/releaseState.ts` `fileStates`: the course blob against the semester repo's `upstream`
branch and its default branch; two-way with no `upstream`): released (up to date: the name
greyed, a muted chip), behind, ahead, diverged, removed in semester (`upstream` has the course blob, the default branch lacks it: a plain release keeps the deletion, so the differing-files panel offers Overwrite in place of Re-release), not released, plus withheld. Behind, ahead and
diverged open a popover with one action (tick the row; PR into source, `release.propagate_back`;
the open pull request). A folder rolls its rows up in the same words, up to date left out (a
folder all released has no chip). On the course page, when the chosen semester edited released
files of the repo (ahead, diverged or removed, and the semester-only files under its released folders: `editedFiles`, the count the index chip shares), a notice over the tree counts them, with PR into source and
See which (the tree narrowed to them; Show all). The Course materials index chips each repo with
the files the newest live semester edited (`editedIn`). The manifest groups picks by immediate parent folder in
tree order (`groupPicks`); each group's Edit destination sets its To repo (the run's, the
semester's `release_destinations`, the repos its releases wrote to, or Choose a repo…,
`ui/RepoPickerModal.tsx`, which refuses the engine's reserved names (`schemas/selection.json`
`reserved`) and any `<assignment stem>-` name inline, `eligibleDestination`) and To path (blank:
the group's own path); a group to another repo than the run's is amber with `(!)`. Picks
may span course repos and destinations: one `release.adhoc` run (`releasePicked`,
`requestOf`'s four paired lists; its one Option the advanced Overwrite, `replace`, and while it is
off the intro counts the picked files the semester removed, which a plain release leaves out), after which the destination trees are re-read (after
`release.entry`, the entry's destination from `status.json`). The lists are comma-joined, so a
path with a comma has no tick, and each list is capped at `LIST_MAX` (8192, the registry's
`PATH_LIST_PATTERN`): past it the footer disables Release with a note (`releaseBlocked`). The run's
default repo is the semester's effective `materials_repo` from `status.json`, never the
constant. The semester's panel is drawn only for those who can change the course; on the repo
settings page a read-only viewer gets Browse alone (no view control, no ticks). Decision B's
words: a row a `.releaseignore` line or the institution's content default keeps off is
`withheld`, a muted chip on its line naming why ("withheld by `solutions/`", "withheld by
default", `.rule-chip`, in the manifest too); a `!` line's row reads as released, chipped
"released by `!solutions/`"; the never-released names
have their own `never released` chip. Above the pattern box a folded Withheld by default lists
the institution's names from the export (the content names as chips that write their `!name/`
line); a tick on a file inside a default-withheld folder writes that folder's `!` line (inside a
folder a `.releaseignore` line withholds, git's rule still refuses). The Withhold summary counts never released · withheld ·
released. A folder release's manifest ships a content name a `!` line re-includes and lists a
never-released one as left behind (`groupPicks`).

**Course details**' Advanced fold has a **Releases** section: Release from (the course's
materials repos; a chip's × unsets the `dsl-materials` topic and Add a repo… sets it, both
written at once, outside the page's Save), Release into (`release_destinations` chips, the
institution's greyed) and Default destination (`materials_repo`, a select over that list,
relabelled from "Repo a release lands in").

**Semester defaults** (decision 0043; `#defaults`, "Defaults" in the semester nav between Site and
Operations) edits the semester's settings: three open folds, each heading
carrying its line with the effective value and source from `status.json`: Assignments
(semester.yml `defaults:`, the run defaults as `defaultsLine` words them), Releases
(`autosync_released_edits`, "Send fixes to released files automatically"; the Release into
chips, `release_destinations`, the course's greyed; and the Default destination,
`materials_repo`, moved here from Assignments) and Semester dates
(schedule.yml's `semester:` block). The heading's `?` explains the cascade; the late window and
late penalty each carry a `?` saying they are defaults a marker can waive or override per late
unit on the Marks tab (a per-key `hint` added to the tiers). Each inherits on its own: a window
set without a penalty keeps the inherited penalty. Every penalty field reads a plain number as a
percentage and saves it with `%` (`policy.typedPenalty`). The timezone is asked once, the
`defaults:` one in Assignments; schedule.yml's own `timezone` stays on the Schedule screen. A
save is at most one commit per file (`saveSteps`). `#defaults-<fold>` focuses that fold on
arrival: New semester's card and the old `#settings` route (rewritten to it) open
`#defaults-assignments`. The same form also opens in a modal (`useDefaultsModal`), at the fold
that fits where it is opened, the other two folded, with an Open the full page link: the
Assignments page's Semester defaults button at Assignments, the Schedule page's at Releases (the
Schedule edits the dates itself), the Site page's dates line at Semester dates. The opener holds
the draft, so an unsaved edit survives closing and reopening the modal, but not leaving the page. A released `event_datetime: tbc` entry's Release page offers "Session date: TBC ->
[date] [time]" (Set date writes the entry; Leave as TBC hides it), as does the result panel of
a console Release early, now or again of such an entry; the Dashboard's suggested to-do
`schedule:released_tbc:<entry>` opens that page.

The semester Dashboard's week strip filters its agenda only: This week on load, any set of
weeks picked, none picked for all of them; the agenda panel's heading names the selection
("Planned this week", "Planned in weeks 3 and 5", "Planned, all weeks"). Each agenda row is one line: type chip, label, state, then the
details, cut with an ellipsis (the row's title holds the whole text), and its actions. A red number on a week
counts its problems now or soon; a hollow one its later problems (a week with both shows the red
one), and the legend shows both. A release row, on the expanded strip, in the agenda and on the
Schedule page alike, marks the problem that holds it (`problemForRelease`, `releaseMark`): now, a
red `!`, "was skipped" and Fix; soon, the same with "will be skipped"; later, a dotted "not ready
yet", the same Fix and a muted stripe, with no red; late with no other problem (`LATE`), a red
`!`, "late" and its Details. Fix goes where the problem card's does.

## Student screens and their sources

The semester's `status.json` is private (in `semester-config`), so a student cannot read it.
Each screen reads with the student's own account:

| Screen | Shared facts (`StudentData`) | The student's own (GitHub, directly) |
|---|---|---|
| Home (the site's landing page; its head is "<course> / <semester>") | the Updates box as the site picks it (sessions whose files shipped, at their date as the site places them; a released TBC session, which has none, at the moment it reached students - the row's `released_at`; assignments handed out, the archive row's text in the fortnight before it, announcements; newest first, seven); the syllabus pinned; the course description; the instructors' home text; previous offerings; instructors and teaching assistants in two columns | none |
| This week (in the semester's timezone; "Updated <age>" from the file's `generated_at`) | rows due, handed out, released or on in the next 7 days; releases and announcements of the last 7; open team formation | gradebook's last change (marks returned); whether they have a team; a patch note on their Submission receipts newer than their last visit |
| Schedule | rows by semester week (week 1 from `semester_start`, as the Dashboard counts; one group each for before and after the semester), coloured by kind; TBC dates; row details; file chips that open each file; readings (files, reading list, "to come") | their state on hand-out and due rows; rows for their repos marked |
| A kind tab (`#kind-<kind>`) | the rows the kind's tab names (the engine's `tabs`, so a lecture whose readings shipped is on Readings too, with only its reading files), dated by date then undated, off-schedule ones included; heading, details, reading list, files, "not released yet", the pending readings note; the kind's own event (an exam) last; a file opens in the tab, the list beside it as All materials keeps its tree, the open file marked | none |
| Assignments (`#assignments`: "Your marks" first, then a card per assignment in due order, open while the student can hand it in; each card's first line, Open the page, links the assignment's own page `#assignment-<slug>`, the 0.9.0 site's page; the card's body is the page's) | the 0.9.0 page's blocks in its order and wording: released or hands-out day, due, points; the team steps while formation is open (1 Form your team: the sentence, "Teams so far" as Team, Members, Places left, never who; 2 Open your submission repo); the hand-in callout with the shape sentence, the cutoff sentence and "Late work: <rule> (until <cutoff>)."; the brief (folded on a card); the shape note; before the hand-out, the pending sentence | `<slug>-<handle>`, a team repo they can push to, the drop box, with the Open button; their team (from the repo, else from `GET /user/teams` by the `<slug>-` prefix, so a drop-box or external group finds it too) and its members; "Join or create a team" unfolds the Join team form for that assignment, with their requests under it; the Submission receipts issue (label `dsl-receipts`, or `dsl-feedback` on older repos): its body, the newest receipt, a patch note as "pull before you continue", every comment in a fold; the CONTRIBUTIONS.md ask on a team repo; for a student-choice repo after the cutoff, the Settings link to make it public; `grades-<handle>/grades.yml`: the state chip reads the mark ("returned 18 / 20"), "Your marks" (mark, penalty, semester total, gradebook link), and on the page the mark with submitted, days late, penalty, feedback overall and per question, team and team feedback |
| All materials | the materials repos; each session's readings | each repo's recursive tree (supporting folders such as `data/` and `img/` last, folded, under "Supporting files"), each file row with its menu; each file read when opened, the tree staying beside it (a 280px column, above the file below 860px) with the open file marked (decision 0035 rule 11) |
| Profile: Your repos in <course>, <semester> (one section per live semester they study, the first open; a folded one reads nothing until opened) | the materials repos | whether they forked each (`GET /repos/{login}/{repo}`: `fork` and `parent`; asked again on focus and every 10 s, every 30 s after the first minute, for up to 5 minutes of the tab being shown, while a read says one is not forked); the Open button for each fork and each of their assignment repos, both in the semester's folder from Profile (decisions 0027, 0035 rule 9) |

Marks, Join and Set up are no longer in the nav (decision 0035 rules 7-9): marks and team
joining live in Assignments, Set up in Profile.
| Instructors | the cards, with an email only where the instructor chose to show it | none (a picture hosted on the semester site is read through the API and shown as `data:`) |

Every screen also reads the person's role: `GET /orgs/{org}/teams/auditors/memberships/{login}`
(the team is secret, but a member may read their own membership). An **auditor** sees the
materials and the schedule and a note saying what auditing means; nothing offers them a repo,
a team or marks. At the top of Home and of the student screens, every course or semester that
has **invited** the person (`GET /user/memberships/orgs?state=pending`, classic and App
sign-in; a fine-grained token cannot list invitations) shows with Accept. A classic token
accepts in the console (`PATCH /user/memberships/orgs/{org}`); the App cannot, as that needs
Members: write (decision 0002), so it, and a refused accept, link to GitHub's accept page and
read the list again when the tab regains focus. If the role cannot be read, the screens say so and
promise no repo, team or marks; an auditor's nav omits Marks and Join.

The visit time behind "new since your last visit" is stored only after that semester's
receipts were read. Signing out forgets every visit time of that login in this browser, the
rendered markdown, the team list and the semester facts. It keeps Profile, one for both
roles: the root folder, each course's own folder where one is set, the editor, and the folder
picked for the folder check (in IndexedDB).

The shared facts come through one interface, `StudentData` (`src/model/student.ts`), read by
`StatusFileSource` from the engine's public `<semester>/.github/.system/student-status.json`
(`dsl_course/student_status.py`, rewritten with every status refresh; its allow-list schema is
`schemas/student-status.schema.json`). It carries the cutoff, the timezone, the policy's
kinds and the semester's dates, so the console derives none of them, and `generated_at`, when
its facts last changed. A file of the first schema (`dsl.student-status/1`) is still read, its
dates and age unknown. A semester whose engine has not written the file
yet is read from its site repo instead (`SiteSource`: the generated collections, `index.md`,
`_data/*.yml`), which also serves site-hosted instructor pictures. In a Student view nothing
of the student's own is read.

The file also carries the course's `student_console` opt-in. Only `true` opens the student
screens; otherwise a student gets one notice with the semester site's link
(`CourseWebsiteScreen`), read off that same file and nothing else. A file without the key
(written before the engine carried it, or the site fallback) and a read that fails count as
off, as the engine reads an unset key. An instructor's Student view is never gated.

An **archived semester** is history: the student's own repos (read-only) and their marks from
the gradebook, from the same reads as a live one. No operation runs against it.

**Every file link** on the student screens (schedule rows, kind tabs, All materials, the
assignment page's files and CONTRIBUTIONS.md, the Home syllabus and Updates box, the latter
with the name in brackets and nothing after it) is the file's name, opening it in
the console when it lives in a materials repo (in All materials; in the tab itself on a kind
tab), else on GitHub, then one chevron, "More ways to open", the Open split button's menu
(`ui/OpenSplit.tsx`, decision 0035 rule 10). **In the browser**: `In the console` (in a new
tab, for a file the name opens there and the viewer draws: markdown, notebook, html, pdf,
image), `On GitHub` (the blob) and `On github.dev` (in the student's fork when they forked the
repo, else the org's). **On your computer**: the editor from Profile by name (`In VS Code`, or
another editor its link's scheme names, such as `In Cursor`; else `In your editor`), at
`<semester folder>/<repo>/<path>`, only once Profile has a folder and VS Code or an editor link
with `{path}` (GitHub Desktop opens repos, not files), and until then "Set up your editor in
Profile". A file no editor opens (pdf, pptx, docx, xlsx, zip) has "Not an editable format"
greyed in place of github.dev and the editor. Last, "Change your profile" (but after the set-up line). The menu's
behaviour is `useMenu` (`ui/OpenSplit.tsx`), the repo Open button's too: it closes on a click outside, on Escape, and on Tab, so one is
open at a time. The row is `ui/FileRow.tsx`, the one the course materials tree draws too
(decision 0040 rule 6). Whether the student forked a repo is
read once per session, when a row first needs it, and Profile's fork check refreshes it.

**Materials** open inside the console (`ui/Viewer.tsx`, both consoles; no selection or hosted
copy gates it, decision 0040 rule 6) from the private copy, the header carrying the file's
GitHub link and a **Full screen** toggle (the panel covers the window and, where the browser
allows, the screen; Escape or the button leaves): markdown and notebooks through
GitHub's markdown endpoint (one call; its HTML is sanitised by GitHub), notebook outputs as
text and images; an HTML page with its `<stem>_files/` bundle inlined (stylesheets as
`<style>`, images and fonts as data: URLs) in a frame sandboxed with no permissions. The
page's policy (no inline scripts, no `'unsafe-eval'`, no frames other than srcdoc and blob:) is inherited by every
document made from the console page, so a deck that needs its scripts (reveal.js, Quarto) opens in
the **deck viewer** instead: `deck.html`, a second document in the build with its own policy
(`default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src
data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'`). The
console opens it with `noopener` and hands it the inlined deck over a `BroadcastChannel` named
by a random id in its URL fragment (`src/model/deckTab.ts`); the viewer clears its session
storage, drops the fragment and shows the deck in a frame sandboxed to `allow-scripts` only (an
opaque origin: no storage, no cookies, `top.opener` null). The deck also downloads as one
self-contained file. A PDF draws inline (materials-release decision 10) in an unsandboxed
frame over a blob: URL whose type the console forces to `application/pdf`, whatever the file's
own type, so only the browser's PDF viewer loads there (Chrome refuses it in a sandboxed frame);
"Open in a new tab" and Download sit under it (iOS draws only the first page). Anything else
downloads. Files over 1 MB come from the blob API; the
API serves nothing over 100 MB.

**Join** opens the issue itself, as the student, through the API: the seeded form's body
under a hidden first line (`names.json` `join_markers`). GitHub drops the form's label on an
issue an account without push creates that way, so the `join` workflows route on that line
as well as on the label. When the API refuses, the console offers GitHub's own form,
prefilled (text inputs by field id). The answer is polled from the student's issues every
15 s for up to 5 minutes (not while the tab is hidden; comments are re-read only for an issue
whose comment count moved) while one still waits. `?join=<org>`
(and Home's "Have an enrolment code?") opens Join course for a semester the person is not a
member of yet.

**Rate limit** (5,000 requests an hour per person; every read is ETag-cached, and an
unchanged 304 costs nothing). Opening a semester reads its `student-status.json` once (a
semester without one: its site, 9 fixed reads plus one per generated file).
Then the repo list, the gradebook and its last commit, the auditors membership, and one call
per team; `/user/teams` is read once per session, not per semester. This week and Assignments
add two calls per private repo (receipts issue, comments). These student reads are reused for
a minute (`MINE_FRESH_MS`), so moving between screens does not repeat them. A brief or the home text is
rendered once per page load (one `/markdown` call, a brief only when its fold opens); a
site-hosted card picture is one call. Each Your repos section in Profile adds one call per materials repo, a fork answer the file buttons then reuse for the session. A file costs
one call, a markdown file or notebook two (its rendering is kept by blob sha for the session), an HTML page one per bundle file it uses (at most
80); file bytes are kept by blob sha (up to 64 MB), so reopening costs nothing. **Home's This
week costs all of that again for each semester shown**: its site read, the repo list,
gradebook, role and teams, and the receipts reads (about 50 calls per semester on the demo on
a first visit, mostly free 304s after).

## What it reads

- Organisations (`src/model/discovery.ts`), by token kind, merged without duplicates:
  - classic token: `GET /user/orgs` and `GET /user/memberships/orgs?state=active`;
  - GitHub App: those two, plus the organisation accounts of `GET /user/installations`;
  - fine-grained token: GitHub answers neither organisation listing for it (`/user/orgs` is an
    empty list, `/user/memberships/orgs` is closed to it), so the owners of `GET /user/repos`
    and the public memberships (`GET /users/{login}/orgs`) are the candidates.

  A candidate not already known as a membership is kept only if
  `GET /user/memberships/orgs/{org}` says active. A fine-grained token that reaches none says
  so on Home: add the organisations under Resource owner and grant Members: read when creating
  it. When every listing fails (GitHub not answering), Home says the courses could not be
  listed rather than showing an empty list.
- Courses: organisations whose `.github` repo carries the `dsl-course-hub` topic; semesters from
  `.github/semesters.yml`; write access = push on `.github`.
- Semesters: organisations whose `.github` carries `dsl-semester`; the course
  from the pointer `semester-config/.system/course.yml` (`course:`), its name from the course's public `.github`;
  archived when that `.github` repo is archived. A semester known only from a course's
  registry has its `.github` read when its student screens open. Org names compare
  case-insensitively.
- Status: `semester-config/.system/status.json` (semester) and `.github/.system/status.json`
  (course), validated against `schemas/status.schema.json`. Staleness compares the file's
  `inputs` with one recursive tree read (made beside the status read, and only for the open
  semester, the one place it shows), by full path (`.system/assignments.lock.yml`
  included); an input recorded `null` is unchanged while the file is still absent. An absent
  status file shows "Status not computed yet".
- Automation's heartbeat: the course's Scheduled release run list.
- Screens that show a file read it directly: `schedule.yml` (Details, events),
  `semester.yml`, `students.csv`, a template's `grading_config.yml`, the site's `index.md`.
- Course materials: the course org's repo list (`GET /orgs/{org}/repos`) for Other repos and
  last changes; a materials repo's recursive tree with each blob's sha, badged from its
  `.releaseignore` in the settings page's Files panel. The Release view also reads each
  destination repo's tree on `upstream` and on its default branch. The index lists each materials repo's files under its row as a read-only folder
  tree (`ui/MaterialsTree.tsx`): every folder collapsed, "N files" beside it while it is, a
  GitHub link to its tree page; each file is the student screens' file row (`ui/FileRow.tsx`),
  its name opening the file in the console's viewer, `?file=<repo>/<path>#materials`, its repo's
  tree beside it with the file marked. The folders a viewer opens are kept per repo in
  sessionStorage; `?folder=<repo>/<path>#materials` opens that folder.

## What it changes

- Files, as the signed-in user, with a sha-conditional write (a file that moved on since it
  was read is refused, never overwritten): `schedule.yml`, `semester.yml`, `students.csv`,
  `grading_sheets/<slug>.yml`, `.github/course.yml` (its `open_course_site:` is the public
  website), a template's `grading_config.yml` (on `solution`), a materials repo's `.releaseignore`,
  the site's `index.md`, `_announcements/` and the institution keys of its `_config.yml`. "Treat as course materials" on an Other repos
  row adds the `dsl-materials` topic to that repo (`PUT /repos/{o}/{r}/topics`), as do Add a
  course repo… and Course details' Release from, whose × removes it. YAML is edited in place (`src/edit/yamlText.ts`):
  only the changed values' bytes move, so comments and their columns survive. After a write the
  console follows the commit's checks and says what they found.
- Operations, through the course org's Console workflow (`.github/.github/workflows/console.yml`,
  ref `main`, one `request` input; contracts section 1). `src/ops/adapter.ts` dispatches with
  `return_run_details`, polls the run's job listing alone (`src/github/poll.ts`, the one poll loop: every 3 s, every
  10 s after 30 s, nothing while the tab is hidden), and reads the public `dsl-outcome` annotation and the
  private outcome file. A page shows only an op's verb (materials-release decision 11,
  `OpOpen`, the verb or its own label): it opens the panel, where the op runs; the panel offers a preview beside its
  own verb where the op has one, never required, behind the op's confirmation box where it has
  one (return marks, archive, update every copy, send new codes); publishing the public website, which has no
  engine preview, asks for a confirmation. Other previews are offered only where they
  show something you act on (`PREVIEW_NOT_OFFERED` in `src/ops/registry.ts` lists the ones
  that are not). Hand out now is one button whose panel verb confirms; its panel offers the
  preview only for a hand out with the solution, which the engine refuses without one. The run popup lists each job step once (GitHub's "Post ..." steps are left
  out), resizes by its bottom-left grip, and its Stop cancels the workflow run
  (`POST .../actions/runs/{id}/cancel`), saying "Stopping…" until GitHub ends it and then
  "Stopped". Once a run ends, "See on GitHub" opens the op's `target` (`src/ops/defs.ts`):
  the repo, branch or folder it changed.
- Wizards: New course, New semester, New assignment, New course materials. Each step checks live state
  before it lets you continue (the org exists, `hertie-dsl-bot` is an owner, the set-up left
  its repos, the template has both branches and a settings file that parses), and unfinished
  answers stay in this browser so leaving loses nothing. Setting up a course is the one
  operation outside the instructor's orgs: the wizard dispatches the central
  `bootstrap-org.yml` in `hertie-data-science-lab/dsl-teaching-toolkit` and follows its run.
  New assignment writes the marking values `assignment.create` does not take (points per
  question among them) into the new template's `grading_config.yml`. Starting from another
  repo is the console's (decision 0014): the engine makes the template fresh, then the
  console copies the ticked files onto `main` and `solution` with the signed-in user's
  token, one commit per branch through the git data API.

## Names and migration

Every repo and path name comes from `src/model/names.ts`, which reads the engine's
`schemas/names.json` (decisions 0010 and 0012). A semester's course comes from its pointer,
`.system/course.yml` in `semester-config`. The console reads the new names only and
spells no old one (`names.json` carries the engine's `legacy` rows, decision 0042).

## Schemas

`schemas/` holds the JSON Schemas the engine exports with `python -m dsl_course.schemas`;
a Python test fails when they drift. Never edit them by hand. `names.json` is every repo name
and path the console must spell as the engine does (the config and join repos, `.system/` and
each record in it); read it rather than writing a literal.

## Routes

Hash tokens as in the design mockup: `#dashboard`, `#schedule-s5`, `#assignment-<slug>`,
`#release-<id>`, `#template-<slug>`, `#materials-<repo>`; an assignment's tabs ride after a
slash (`#assignment-<slug>/teams`, `/marks`); the schedule editor also opens `#schedule-new`,
`#schedule-semester` and `#schedule-archive`. Old hashes no longer redirect (decision 0042).
Wizards: `#new-course-1..4`, `#new-semester-1..3`, `#new-assignment-1..4`, `#new-materials`; a
step past the first unfinished one opens that one instead. `?template=<repo>#schedule-new`
opens a new assignment entry for that template; `?cohort=<org>&from=&paths=&to=&at=#schedule-new`
(comma lists paired by index, a list of one for every path; `scheduleNewHref` writes each row's
repo and path, and the entry leaves blank a destination that is the default; both arrive as
`prefill`, `{ kind: 'template' }` or `{ kind: 'files', rows }`) a new supporting-files entry with those files, from Schedule on the calendar; `?cohort=<org>#new-assignment-1` offers that
semester first at the wizard's end; `?folder=<repo>/<path>#materials` the materials
index with that folder open; `?wizard=new-semester-3` adds a link back.
A problem's `fix {screen, entry}` is `#<screen>-<entry>`.
The course or semester rides in the query string: `?cohort=<org>` or `?course=<org>`
(`?semester=` opens the student screens).
Student screens: `?semester=<org>#home` (and `#week`, `#schedule`, `#kind-<kind>`,
`#kind-<kind>/<repo>/<path>` for a file open in that tab (a slash, as a kind and a repo may
both hold `-`), `#assignments`, `#assignment-<slug>` for one assignment's page, `#materials`,
`#materials-<repo>/<path>` for an open file, `#instructors`);
`?join=<org>` for Join course.
