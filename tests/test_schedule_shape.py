"""The 0.11.0 schedule shape (decision 0038) and its migration, proved on the three live
semesters: the demo, NLP and Maths `schedule.yml` as they stood on 14 Oct 2026 (comments
removed), migrated by `migrate.schedule_shape` and rendered by the site sync, give the rows
the 0.10 engine rendered (frozen in `<name>-rows-0.10.json`) - but for what 0038 and its
rulings change: no stub exams, the readings chip, a READINGS.md listed as a file (its
text is the entry's `reading_list:` now), a lab's second group a slot of its lab (with
its files), every row file named by its key, and a row's own files filed by its kind
rather than by the folder they land in."""

from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path

import pytest
import yaml

from dsl_course import migrate, schedule
from dsl_course.gh_contents import load_yaml_lines
from tests import test_site
from tests.test_site import _plan

FIX = Path(__file__).parent / "fixtures" / "schedule-shape"
NAMES = ("demo", "nlp", "maths")


def _overlay(path: str) -> str:
    """What every READINGS.md in these fixtures says (the goldens were rendered so)."""
    return f"## Readings\n\nThe list in `{path}`.\n"


def _tree(name: str) -> tuple[str, ...]:
    return tuple(p for p in (FIX / f"{name}-tree.txt").read_text().split("\n") if p)


def _migrated(name: str) -> tuple[str, list[str], list[str]]:
    tree = set(_tree(name))

    def reading_list(repo: str, path: str) -> list[tuple[str, str]]:
        overlay = f"{path.strip('/')}/READINGS.md"
        return [(overlay, _overlay(overlay))] if overlay in tree else []

    text, _instance, notes, stops = migrate.schedule_shape(
        (FIX / f"{name}-schedule-0.10.yml").read_text(), None, reading_list=reading_list
    )
    return text, notes, stops


def migrate_comments(n: int) -> str:
    return (
        f"{n} comment line(s) of schedule.yml are not carried into the new shape - "
        "the old file stays in its history"
    )


def _render(monkeypatch, tmp_path, sched) -> dict:
    monkeypatch.setattr(
        test_site.site, "load_grading_spec", lambda *a, **k: test_site._spec("")
    )
    monkeypatch.setattr(
        test_site.site,
        "host_selection",
        lambda org: test_site.Selection(kinds=(), include=()),
    )
    monkeypatch.setattr(test_site.site_repo, "acting_login", lambda: None)
    # The goldens predate dating a released TBC row by when its files landed: no history
    # to read, so such a row renders as it did then (no `date:`, no `announce:`).
    monkeypatch.setattr(test_site.release_record, "first_landed", lambda *a: None)
    # The goldens were rendered on 3 November 2026: read the clock as it stood, or the
    # archive row gains `announce:` in the fortnight before a fixture's freeze date.
    archive_entry = test_site.site._archive_entry
    monkeypatch.setattr(
        test_site.site,
        "_archive_entry",
        lambda archive, today: archive_entry(archive, date(2026, 11, 3)),
    )
    # The entry names its READINGS.md (decision 0044): the site reads the landed copy.
    plan = _plan(
        monkeypatch,
        tmp_path,
        sched,
        trees={"materials": _TREE},
        content=lambda org, repo, path, **k: (
            _overlay(path) if path.endswith("/READINGS.md") else ""
        ),
    )
    return {
        "lectures": plan.collections["_lectures"],
        "events": plan.collections["_events"],
        "assignments": sorted(plan.collections["_assignments"]),
    }


_TREE: tuple[str, ...] = ()


def _front(text: str) -> dict:
    return yaml.safe_load(text.split("---\n")[1])


_READINGS_LINK = re.compile(
    r'    - url: [^\n]*/READINGS\.md\n      name: "READINGS\.md"\n      section: "[a-z]+"\n'
)


def _decided(text: str) -> str:
    """A 0.11 row less what decision 0038 and its rulings add: the readings chip, and a
    READINGS.md listed as a file (its text is the entry's `reading_list:` now)."""
    text = text.replace("readings_chip: true\n", "")
    text = _READINGS_LINK.sub("", text)
    return text.replace("links:\n---", "links: []\n---")


_KIND = re.compile(r"^kind: ([a-z-]+)$", re.MULTILINE)
_SECTION = re.compile(r'      section: "(?!reading")[a-z-]+"')


def _by_kind(text: str) -> str:
    """A 0.10 row with its own files filed by its kind, as 0.11 files them (decision 0038:
    the block says what a file is; 0.10 used the folder it landed in). Attached readings
    stay `reading`."""
    kind = _KIND.search(text)
    if not kind:
        return text
    return _SECTION.sub(f'      section: "{kind.group(1)}"', text)


def _no_files(text: str) -> str:
    """A row less what says whether its files are out: how a 0.10 second lab group (a
    session with nothing to ship) and its 0.11 slot (the lab's own files) are compared."""
    text = re.sub(r"links:\n(    [^\n]*\n|      [^\n]*\n)*", "", text)
    text = re.sub(r"(no_materials|unreleased|repeat): true\n|links: \[\]\n", "", text)
    return text.split("---\n")[1]


@pytest.mark.parametrize("name", NAMES)
def test_a_live_semester_migrates_and_renders_the_rows_it_did(
    name, monkeypatch, tmp_path
):
    global _TREE
    text, notes, stops = _migrated(name)
    # Only the fixture's own two-line header is a comment to say is not carried over.
    assert (notes, stops) == ([migrate_comments(2)], [])
    # Any zone stays for the config layers step to move; read as that step leaves it.
    sched = schedule.parse(
        load_yaml_lines(migrate._without_block(text, "timezone") or text)
    )
    assert sched.dropped == [] and sched.faults == []
    _TREE = _tree(name)
    new = _render(monkeypatch, tmp_path, sched)
    old = json.loads((FIX / f"{name}-rows-0.10.json").read_text())

    # Every row file is named by its entry's key now; the rows themselves are the same.
    assert len(new["lectures"]) == len(old["lectures"])
    # 0.10 named a second group's row after its lab's (`lab-01-lab-01-group-2.md`).
    groups = {
        f: t
        for f, t in old["lectures"].items()
        if (m := re.fullmatch(r"([a-z]+-\d+)-.+\.md", f))
        and f"{m.group(1)}.md" in old["lectures"]
    }
    slots = {
        f: t
        for f, t in new["lectures"].items()
        if (m := re.fullmatch(r"(.+)-\d+\.md", f))
        and f"{m.group(1)}.md" in new["lectures"]
    }
    # A lab's second group: a slot of its lab - the same row, now with the lab's files.
    assert sorted(_no_files(t) for t in groups.values()) == sorted(
        _no_files(_decided(t)) for t in slots.values()
    )
    rest_old = sorted(
        _by_kind(t) for f, t in old["lectures"].items() if f not in groups
    )
    rest_new = sorted(_decided(t) for f, t in new["lectures"].items() if f not in slots)
    assert rest_new == rest_old

    # No exam made up for a semester that names none (9b ruling 3); the rest as before.
    stubs = {"midterm.md", "final.md"} if name == "nlp" else set()
    assert set(old["events"]) - set(new["events"]) == stubs
    assert {f: t for f, t in old["events"].items() if f not in stubs} == new["events"]
    assert new["assignments"] == old["assignments"]


def test_the_migration_writes_session_number_only_where_it_differs_and_keeps_keys():
    text, _notes, _stops = _migrated("demo")
    data = yaml.safe_load(text)
    assert "releases" not in data
    # `events:` is the block of the `other` kind now: the special events alone.
    assert set(data["events"]) == {"guest-lecture", "reading-week"}
    assert data["lectures"]["lecture-01"]["session"] == 1
    assert "number" not in data["lectures"]["lecture-01"]
    # Readings the site joined to lecture 1 name its unit.
    assert data["readings"]["readings-01"]["session"] == 1
    # A drop-in numbered 1 is in no unit: its number stays its own.
    assert data["drop-ins"]["lecture-12"] == {
        "number": 1,
        "title": "Tutorial presentations",
        "details": "Students present their tutorial topic to the group.",
        "event_datetime": "2026-10-20T10:00",
    }
    # Supporting files (kind inferred once, today's way).
    assert set(data["assets"]) == {"course-intro"}
    copy = data["lectures"]["lecture-09"]["files"][0]
    assert copy == {
        "from_course_repo": "lecture-code-f2026",
        "from_path": "dldemo/uncertainty.py",
        "to_path": "code/dldemo/uncertainty.py",
    }
    # Assignments keep their keys, and the key still names their repos: no `repo_name`.
    project = data["assignments"]["assignment-3-project"]
    assert project["number"] == 8 and "repo_name" not in project
    assert "repo_name" not in data["assignments"]["assignment-1"]
    assert data["assignments"]["assignment-1"]["template"] == "assignment-1-f2026"


def test_a_second_lab_group_becomes_a_slot_and_keeps_the_labs_ship_time():
    text, _notes, _stops = _migrated("nlp")
    lab = yaml.safe_load(text)["labs"]["lab-01"]
    assert lab["event_datetime"] == [
        "2026-09-02T08:00",
        {
            "at": "2026-09-03T18:00",
            "details": "Lab group 2 - Thursday 18:00-20:00, room 2.32",
        },
    ]
    assert lab["details"] == "Lab group 1 - Wednesday 08:00-10:00, room 2.30"
    assert lab["files"][0]["release_datetime"] == "2026-09-01T20:00"


def test_the_assignments_yml_blocks_move_onto_their_entries():
    old = (FIX / "demo-schedule-0.10.yml").read_text()
    instance = (
        "defaults:\n  visibility: private\n\nassignments:\n"
        "  assignment-4:\n    visibility: public\n    late_window_days: 1\n"
        "    late_penalty_per_day: 10%\n"
    )
    text, after, _notes, stops = migrate.schedule_shape(old, instance)
    assert stops == []
    entry = yaml.safe_load(text)["assignments"]["assignment-4"]
    assert entry["assignment_repo_visibility"] == "public"
    assert (entry["late_window_days"], entry["late_penalty_per_day"]) == (1, "10%")
    assert after == "defaults:\n  visibility: private\n"
    sched = schedule.parse(load_yaml_lines(text))
    assert sched.assignments["assignment-4"].settings["visibility"] == "public"


def test_a_session_s_copy_into_a_readings_folder_becomes_its_readings_entry():
    # 0.10 filed a lecture's copy by the folder it landed in; 0.11 by the block. A
    # lecture copying a readings folder keeps its own files, and the readings move to a
    # readings entry of its session, shipping when they did.
    old = (
        "releases:\n"
        "  lecture-1:\n"
        "    kind: lecture\n"
        "    event_datetime: 2026-09-07T10:00\n"
        "    deploy:\n"
        "      - course_source_repo: cm\n"
        "        course_source_path: lectures/01\n"
        "      - course_source_repo: cm\n"
        "        course_source_path: readings/01\n"
    )
    text, _after, notes, stops = migrate.schedule_shape(
        old, reading_list=lambda repo, path: [(f"{path}/READINGS.md", "- A paper.\n")]
    )
    assert stops == []
    data = yaml.safe_load(text)
    assert data["lectures"]["lecture-1"]["files"] == [
        {"from_course_repo": "cm", "from_path": "lectures/01"}
    ]
    assert data["readings"]["lecture-1-readings"] == {
        "session": 1,
        "event_datetime": "2026-09-07T10:00",
        "files": [{"from_course_repo": "cm", "from_path": "readings/01"}],
        "reading_list": {
            "from_course_repo": "cm",
            "from_path": "readings/01/READINGS.md",
        },
    }
    assert any("lecture-1-readings" in n for n in notes)
    sched = schedule.parse(load_yaml_lines(text))
    assert sched.dropped == [] and sched.faults == []


def test_the_term_s_dates_become_the_semester_block():
    old = (
        "timezone: Europe/Berlin\n"
        "semester_start: 2026-09-07\n"
        "semester_end: 2026-12-18\n"
        "archive:\n  event_datetime: 2027-02-16\n  show_on_site: false\n"
    )
    text, _after, _notes, stops = migrate.schedule_shape(old)
    assert stops == []
    data = yaml.safe_load(text)
    assert data["semester"] == {
        "start": {"type": "start", "event_datetime": date(2026, 9, 7)},
        "end": {"type": "end", "event_datetime": date(2026, 12, 18)},
        "archive": {
            "type": "archive",
            "event_datetime": date(2027, 2, 16),
            "show_on_site": False,
        },
    }
    assert {"semester_start", "semester_end", "archive"}.isdisjoint(data)
    assert data["timezone"] == "Europe/Berlin"  # the config layers step moves it
    sched = schedule.parse(
        load_yaml_lines(migrate._without_block(text, "timezone") or text)
    )
    assert sched.dropped == [] and sched.archive.when.isoformat() == "2027-02-16"


def _readings_shaped(
    overlays: dict[str, list[tuple[str, str]]], stopped: list[str] | None = None
) -> dict:
    old = (
        "releases:\n"
        "  readings-1:\n"
        "    kind: readings\n"
        "    event_datetime: 2026-09-07T10:00\n"
        "    deploy:\n"
        "      - course_source_repo: cm\n"
        "        course_source_path: readings/01\n"
        "      - course_source_repo: cm\n"
        "        course_source_path: extra/01\n"
    )
    text, _after, _notes, stops = migrate.schedule_shape(
        old, reading_list=lambda repo, path: overlays.get(path, [])
    )
    assert stops == (stopped or [])
    sched = schedule.parse(load_yaml_lines(text))
    assert sched.dropped == [] and sched.faults == []
    return yaml.safe_load(text)["readings"]["readings-1"]


def test_the_migration_names_a_readings_folder_s_overlay_as_the_reading_list():
    # Decision 0044 point 1: the file stays where it is and the entry names it.
    entry = _readings_shaped({"readings/01": [("readings/01/READINGS.md", "- A.")]})
    assert entry["reading_list"] == {
        "from_course_repo": "cm",
        "from_path": "readings/01/READINGS.md",
    }
    # No overlay, or an empty one: no reading list (the entry is the to-do).
    assert "reading_list" not in _readings_shaped({})
    empty = {"readings/01": [("readings/01/READINGS.md", "  \n")]}
    assert "reading_list" not in _readings_shaped(empty)


def test_several_overlays_stop_the_migration_naming_them():
    # One entry names one file: overlays in two copied folders, or two in one folder,
    # are for a person to settle; the entry is written without a list.
    stop = (
        "readings-1: its files hold 2 reading lists (cm/{}, cm/{}) - an entry names "
        "one: keep one and migrate again"
    )
    two = ("readings/01/READINGS.md", "extra/01/READINGS.md")
    entry = _readings_shaped(
        {
            "readings/01": [(two[0], "- A.\n")],
            "extra/01": [(two[1], "- B.")],
        },
        [stop.format(*two)],
    )
    assert "reading_list" not in entry
    one = ("readings/01/READINGS.bib", "readings/01/READINGS.md")
    entry = _readings_shaped(
        {"readings/01": [(one[0], "@book{a}"), (one[1], "- A.")]},
        [stop.format(*one)],
    )
    assert "reading_list" not in entry


def test_a_shaped_file_renames_its_reading_guides_in_place():
    # Its term dates already a `semester:` block: only the two `reading_guide:` lines
    # change; faculty's comments, order and blank lines stay byte for byte.
    old = (
        "# Our plan - Jan's notes below.\n"
        "semester:\n  start: {type: start, event_datetime: 2026-09-07}\n"
        "\n"
        "readings:\n"
        "  r1:  # week one\n    session: 1\n    event_datetime: 2026-09-01\n"
        "    reading_guide: '- A.'  # short\n"
        "  r2:\n    event_datetime: 2026-09-08\n"
        "    reading_guide: |\n      # Week 2\n      - B.\n"
        "# lectures follow\n"
        "lectures:\n  l1:\n    session: 1\n    event_datetime: 2026-09-01\n"
    )
    text, after, notes, stops = migrate.schedule_shape(old)
    assert (after, notes, stops) == (None, [], [])
    changed = [
        (a, b) for a, b in zip(old.split("\n"), text.split("\n"), strict=True) if a != b
    ]
    assert changed == [
        ("    reading_guide: '- A.'  # short", "    reading_list: '- A.'  # short"),
        ("    reading_guide: |", "    reading_list: |"),
    ]
    sched = schedule.parse(load_yaml_lines(text))
    assert sched.dropped == [] and sched.faults == []


_INLINED = (
    "# Our plan.\n"
    "semester:\n  start: {type: start, event_datetime: 2026-09-07}\n"
    "readings:\n"
    "  same:  # week one\n"
    "    event_datetime: 2026-09-01\n"
    "    files:\n      - {from_course_repo: cm, from_path: readings/01}\n"
    "    reading_list: |\n      # Week 1\n\n      - A.\n"
    "    # kept\n"
    "\n"
    "  differs:\n"
    "    event_datetime: 2026-09-08\n"
    "    files: [{from_course_repo: cm, from_path: readings/02}]\n"
    "    reading_list: '- B, edited.'\n"
    "  none:\n"
    "    event_datetime: 2026-09-15\n"
    "    files: [{from_course_repo: cm, from_path: readings/03}]\n"
    "    reading_list: '- C.'\n"
)


def test_an_inline_list_its_folders_readings_md_says_is_named_as_that_file():
    # A 0.11.0 migration inlined each folder's READINGS.md; unnamed, the file is listed
    # as a reading beside the list. Identical text (stripped) is named in place;
    # different text, or no file, stays inline with a note naming the entry.
    overlays = {
        "readings/01": [("readings/01/READINGS.md", "# Week 1\n\n- A.\n\n")],
        "readings/02": [("readings/02/READINGS.md", "- B.")],
    }
    text, after, notes, stops = migrate.schedule_shape(
        _INLINED, reading_list=lambda repo, path: overlays.get(path, [])
    )
    assert (after, stops) == (None, [])
    assert text == _INLINED.replace(
        "    reading_list: |\n      # Week 1\n\n      - A.\n",
        "    reading_list:\n      from_course_repo: cm\n"
        "      from_path: readings/01/READINGS.md\n",
    )
    assert [n.split(":")[0] for n in notes] == ["differs", "none"]
    entries = yaml.safe_load(text)["readings"]
    assert entries["same"]["reading_list"] == {
        "from_course_repo": "cm",
        "from_path": "readings/01/READINGS.md",
    }
    assert entries["differs"]["reading_list"] == "- B, edited."
    assert entries["none"]["reading_list"] == "- C."


def test_a_file_already_one_block_per_kind_takes_only_the_amendment_s_renames():
    # Shaped before amendment 2: the blocks stay as they are, the term's dates move into
    # `semester:` and 0.11.0's `reading_guide` becomes `reading_list`.
    old = (
        "semester_start: 2026-09-07\n"
        "readings:\n  r1:\n    session: 1\n    event_datetime: 2026-09-01\n"
        "    reading_guide: '- A.'\n"
        "lectures:\n  l1:\n    session: 1\n    event_datetime: 2026-09-01\n"
        "assignments:\n  a1:\n    number: 1\n    template: t\n"
        "    due_datetime: 2026-10-13\n"
    )
    text, after, _notes, stops = migrate.schedule_shape(old)
    assert (stops, after) == ([], None)
    data = yaml.safe_load(text)
    assert data["readings"]["r1"]["reading_list"] == "- A."
    assert "reading_guide" not in data["readings"]["r1"]
    assert data["lectures"]["l1"] == {
        "session": 1,
        "event_datetime": date(2026, 9, 1),
    }
    assert data["assignments"]["a1"]["template"] == "t"
    assert data["semester"]["start"]["type"] == "start"
    sched = schedule.parse(load_yaml_lines(text))
    assert sched.dropped == [] and sched.faults == []
