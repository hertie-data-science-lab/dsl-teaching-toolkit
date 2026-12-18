# New semester org (once per year)

Stand up the per-year, student-facing org: 
- onboarding, 
- the student roster, 
- released materials, 
- the semester website, 
- and the schedule that runs the semester.

Once each year; the [course org](01-new-course-org.md) it hangs off is permanent.

## Prerequisites

- **(Recommended)**: You're in the course org's `course-admin` team.
- Being in a prior semester's `instructors-<semester>` team also works. 

## Steps

Live example of every file below: [`example-course/semester-org/`](../example-course/semester-org).

1. **Create the semester org** in the [web UI](https://github.com/account/organizations/new?plan=free&ref_cta=Create%2520a%2520free%2520organization&ref_loc=cards&ref_page=%2Forganizations%2Fplan), 
    - Named **`hertie-<course-slug>-<termtag>`**, termtag `fYYYY`/`sYYYY` - lowercase-kebab (e.g. `hertie-dsl-demo-f2026`). 
      - The `fYYYY`/`sYYYY` semester is necessary; it drives the semester label ("Fall 2026") and the course org's `instructors-<semester>` team.
    - Select a business/institutional account, and enter `hertie-data-science-lab` into the text box.
    - Install the console app on the new semester org: https://github.com/apps/dsl-console/installations/new, choose the org, All repositories, Install.

2. **Invite `hertie-dsl-bot` as Owner** (Org → People → Invite → role *Owner*).
    - List the org in the course org's `.github/semesters.yml` (the console's New semester does this for you when you press Continue on its first step). The bot then joins by itself within 15 minutes - for a course the DSL team has only just registered, not before their next Promote to release; setting the semester up fails until it has.

3. **Set the semester up** (op `semester.bootstrap`, course admins only)
    - In the Instructor Console: the new semester's **Set up**.
    - Or from a laptop: `python -m dsl_course semester.bootstrap --course-org <course-org> --semester-org hertie-<course-slug>-<termtag> --no-preview`.
    - This seeds: 
      - **`join`** repo (**public** - it is the front door students reach before they are org members) - for student onboarding via `join course` issue tickets.
      - its **`README.md`**, telling them how to join - public like the rest of the repo, yours to reword, and never overwritten
      - **`semester-config`** repo (hidden-from-students) - containing empty templates for `students.csv`, `schedule.yml` and `semester.yml`
      - **`students` + `auditors` teams** (empty) - do not edit directly these, these will be populated by the workflow, 
      - **`course-admin` team** for this semester
      - **`hertie-dsl-demo-f2026.github.io`** auto-deployed website - what it shows, and what you must not hand-edit: [11](11-configure-cohort-site.md)
    - It also **registers the semester** in the course org's `.github/semesters.yml`. That file is the registry every semester dropdown reads, so an unregistered semester is invisible to every workflow; a registered org that is later deleted is pruned from it automatically by the nightly refresh.

---

4. **Fill in `semester-config/schedule.yml` for the whole semester** (edit locally or in the web UI → commit to `main`).
    - Full guide for doing so covered in [07-schedule-releases.md](07-schedule-releases.md)
    - Full schema for the schedule [here](DEPLOYMENT-CHECKLIST.md#scheduleyml)


5. *(optional)* **Declare this semester's instructors/TAs** under `people:` in `semester-config/semester.yml`.
    - This grants them push on this semester and on this year's course content repos, and supplies the semester site's cards.

   ```yaml
   people:
     - github_handle: "janedoe"
       role: instructor
       email: "jane@example.org"
     - github_handle: "anOther-user"
       role: teaching_assistant
       email: "another@example.org"
       start: "2026-09-01"     # optional - omit for "active immediately"
       end: "2027-01-31"       # optional - omit for "indefinite"
   ```

    - `github_handle` grants access; a named entry with no `github_handle` is display-only (a site card, no access granted). 
    - The optional `start`/`end` dates **bound when the access is live** - this is how you hand a guest lecturer or a fixed-term TA push access for one semester. 
      - Course-wide admins are declared at the **course** level instead (course org → `.github` → `course.yml` → `course_admins`), not here. 
      - Full guide, including removing people and how quickly changes land: [05 Manage the instructors](05-manage-teaching-team.md).
    - The same file's `defaults:` overrides the course's defaults for this semester (each key seeded commented, with the value it inherits and from where). The console edits it on the semester's **Semester defaults** page (in the semester nav). Its **Releases** fold adds this semester's own repos to the course's **Release into** list and can set a different **Default destination**.

6. **Load the student roster.** 
  - Fill `semester-config/students.csv` (seeded header-only) with registrar data (`email, name`)
  - Onboarding writes each student's handle and enrolment code to `.system/roster.csv`; you never edit that file. 
  - Add `role: auditor` for anyone who should get the released materials but no assignments and no grades. 
  - The [worked example](../example-course/semester-org/students.csv) shows a filled row of each kind, and that repo's `README.md` documents every column.
  - Full details found in [06-enrol-students-to-cohort.md](06-enrol-students-to-cohort.md)

7. *(only for `visibility: student_choice` assignments)* **Set the org's member privileges.**
    - Semester org → Settings → Member privileges: **Allow members to change repository
      visibilities** ON, **Allow members to delete or transfer repositories** OFF.
    - That shape makes each student an admin of their own repo so they can publish their
      work after it is marked; these two switches are what stops admin meaning more than
      that. Neither can be set through the API, so this is by hand, once.
    - The semester's *grading_config.yml* digest issue reports it while either is wrong.

## Next

- [Manage the instructors](05-manage-teaching-team.md) - the full version of step 5, incl.
  fixed-term access and how to revoke it.
- [Enrol students](06-enrol-students-to-cohort.md).
- [Schedule releases](07-schedule-releases.md) - the full guide to the plan you started in step 4.
- [Release ad hoc](08-release-materials-to-cohort.md), if you want something out before the
  schedule says so.
- [Configure the semester website](11-configure-cohort-site.md) - the site step 3 just seeded.

---
**Demo:** semester [`hertie-dsl-demo-f2026`](https://github.com/hertie-dsl-demo-f2026), bootstrapped from
[`hertie-dsl-demo-course-e1234`](https://github.com/hertie-dsl-demo-course-e1234).
