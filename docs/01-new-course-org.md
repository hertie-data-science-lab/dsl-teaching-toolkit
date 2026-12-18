# New course org (one-time setup)

Create the persistent org for a course: 
- Its control panel (`.github`, holding every action
workflow), 
- Its teams,
- Later teaching materials and assignment templates are added here

Set up once per course; it serves every future semester. Per-semester setup of the student-facing org is [New semester org](04-new-cohort-org.md).

## Prerequisites

- You are in the `faculty`, `instructors` or `admin` team of
  [`hertie-data-science-lab`](https://github.com/orgs/hertie-data-science-lab/teams) - this gates
  running the *Bootstrap Course Org* workflow.

## Steps

1. **Create the org**: 
   - select the free plan **[here](https://github.com/account/organizations/new?plan=free&ref_cta=Create%2520a%2520free%2520organization&ref_loc=cards&ref_page=%2Forganizations%2Fplan)** → *Create a new organization*. 
   - Name it **`hertie-<course-slug>-<code>`** - lowercase-kebab, no year (e.g. `hertie-dsl-demo-course-e1234`).
   - Select a business/institutional account, and enter `hertie-data-science-lab` into the text box.
   - Install the console app on it: https://github.com/apps/dsl-console/installations/new, choose the org, All repositories, Install.

2. **Invite `hertie-dsl-bot` as Owner**: 
   - `https://github.com/orgs/<your-org>/people` → *Invite member* → `hertie-dsl-bot` 
   - Select role: **Owner**.

   > **The DSL team registers new courses; the bot then joins by itself.** Until it has, the *Bootstrap Course Org* run fails; run it again once the bot shows as an Owner.

3. **Run [Bootstrap Course Org](https://github.com/hertie-data-science-lab/dsl-teaching-toolkit/actions/workflows/bootstrap-org.yml)**
   - from the central DSL's [`dsl-teaching-toolkit` repo](https://github.com/hertie-data-science-lab/dsl-teaching-toolkit/actions) 
   - Go to the `Actions` tab → select `Bootstrap Course Org` 
   - *Run workflow* with the following:

   | Input | Value | Notes |
   |-------|-------|-------|
   | `org` | the org you just made | e.g. `hertie-dsl-demo-course-e1234` |
   | `course_name` | the course's name | e.g. `Deep Learning` - `course.name` in `course.yml`, the title of every site |
   | `course_code` | short code | e.g. `E1234` |
   | `set_secret` | `true` (default) | propagates `DSL_BOT_TOKEN` and the mail secrets (`GRAPH_*`) - **don't set them by hand** |
   | `admin` | *your handle* | adds you to `course-admin` so you can run the course workflows |
   | `central_ref` | `release` (default) | which toolkit tier this course runs (`course.toolkit_version_ref`) - leave it unless you are setting up the demo course |

   > Safe to re-run.
   
   This seeds the `.github` repo with every workflow you'll need ([actions reference](reference/actions-reference.md)), the `course-admin` team, and `course.yml` at that repo's root: the course's one settings file (below).

4. **Add any other admins.** 
   - Edit `people.course_admins` in course org → `.github` → `course.yml` and commit to `main` 
   - **Sync membership** runs on the push automatically (no need for additional input).

   > Each admin handle gets an org invite that stays `pending` until they accept, so check *People → Pending invitations* if someone looks missing.

   NB: TAs and co-instructors are **not** granted access here; each semester declares its own in `semester-config/semester.yml` when you [bootstrap that semester](04-new-cohort-org.md).

   > **If an edit here breaks the file**, nothing goes quiet. `course.yml` and `semesters.yml` (the semester registry, written for you by **Bootstrap semester**) are the two files that decide whether this course is synced at all, so a line the toolkit cannot use - a handle that is not a GitHub username, a `toolkit_version_ref:` that is neither `main`, `release`, `preview` nor a full 40-character commit SHA, a registry that is not a list of org names - opens **one** issue in this repo, *course.yml / semester registry has entries the sync cannot use*, listing every such line with a link to it, and emails the admins. Fix the line and the issue closes itself. Nothing here reds a run.

## `course.yml`

One file for the course, in course org → `.github`. Worked example: [`example-course/course-org/course.yml`](../example-course/course-org/course.yml).

| Block | Holds |
|---|---|
| `course:` | `name`, `code`, `description` (the blurb on every site), `toolkit_version_ref` (absent = `release`), `licence` (one of the institution's; absent = its first) |
| `people:` | `course_admins`: the course's owners - admin on the course and every semester, mailed about faults here, shown as the course leads on the open course site |
| `defaults:` | the defaults every semester inherits: `timezone`, `late_window_days`, `late_penalty_per_day`, `max_team_size`, `assignment_repo_visibility`, `archive_grace_days`, `materials_repo`, `release_destinations` (more semester repos a hand release may land in, kept by the console; a semester's list adds to the course's), `autosync_released_edits` (`true`: an edit to an already-released course folder reaches students on the next scheduled run; default `false`: a release is one copy, Release again after a fix), `marks_per_question`, `team_formation`. Seeded with every key commented, showing the value it inherits and from where; uncomment to override |
| `open_course_site:` | the public website: `enabled`, `source_repo`, `publish` ([11](11-configure-cohort-site.md#what-the-public-sites-show)), `contact` |
| `enrolment_email:` | optional: `intro`, a paragraph of your own after the greeting of every enrolment-code email ([06](06-enrol-students-to-cohort.md)) |

A default resolves nearest first, per key: the assignment's `schedule.yml` entry, the semester's `semester.yml`, this file, then the institution's `institution.yml`. The console shows each effective value and where it came from.

The console's **Course details** (under Advanced) has a **Releases** section:

- **Release from**: the course repos a release may copy from. Adding one gives it the `dsl-materials` topic; removing one takes the topic off.
- **Release into**: the semester repos a release may write into (`release_destinations`); `materials` is always allowed.
- **Default destination** (`materials_repo`): where a release lands when neither its schedule entry nor a hand release names a repo.

## Next

- [Add materials](02-add-materials-to-course.md) and [Add assignment](03-add-assignment-to-course.md) to the course org.
- When the year starts: [New semester org](04-new-cohort-org.md).

---
**Demo:** course org [`hertie-dsl-demo-course-e1234`](https://github.com/hertie-dsl-demo-course-e1234) ·
control panel [`.github` Actions](https://github.com/hertie-dsl-demo-course-e1234/.github/actions).
