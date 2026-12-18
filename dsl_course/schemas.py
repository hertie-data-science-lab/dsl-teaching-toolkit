"""Export the console's contracts as JSON Schema: `python -m dsl_course.schemas --out DIR`.

Three wire shapes (`dsl.request/1`, `dsl.outcome/1`, `dsl.status/1`), the operations
registry (`ops.json`), the engine's names (`names.json`), the words for its values
(`labels.json`), the materials-repo withhold rules (`materials.json`) and the institution file
(`policy.json`), and one schema per instructor-owned file the console edits. Every
enum and every key set is READ off the constant the engine itself parses with, so a value
added to the engine reaches the console's forms with no second edit; the committed copies
under `console/schemas/` are held to a fresh export by `tests/test_schemas.py`.

The file schemas describe what the parsers ACCEPT, not everything they check: cross-field
and cross-file rules (a solution date after the handout, a handle on the roster) stay with
the engine's own check runs, which remain the verdict.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from . import (
    discovery,
    legacy,
    materials,
    opencourse,
    policy,
    records,
    releaseignore,
    selection,
    site_repo,
    status_json,
    student_status,
)
from .central import TIERS
from .course import (
    ASSIGNMENT_TYPES,
    CONFIG_REPO,
    COURSE_BLOCK,
    COURSE_CONFIG,
    DEFAULT_FORMATS,
    DEFAULTS_BLOCK,
    ENROLMENT_EMAIL_BLOCK,
    FORMATS,
    INSTRUCTOR_ROLES,
    JOIN_COURSE_MARKER,
    JOIN_REPO,
    JOIN_TEAM_MARKER,
    LABELS,
    OPEN_SITE_BLOCK,
    PEOPLE_BLOCK,
    SEMESTER_FILE,
    SEMESTER_TOPIC,
    SOLUTION_BEFORE_CUTOFF,
    SOLUTION_WARNING,
    STARTER_MODES,
    STARTER_STATES,
    STUDENT_SITE_BLOCK,
    SUBMIT_VIA,
    TEAM_FORMATIONS,
    TOOLKIT_REF_KEY,
    VISIBILITIES,
    submit_shape,
)
from .discovery import SEMESTERS_PATH
from .grading_spec import TEMPLATE_KEYS
from .log import CLIParser, log_ok
from .ops.outcome import CONCLUSIONS
from .ops.registry import (
    OUTCOME_SCHEMA,
    REGISTRY,
    STATUS_SCHEMA,
    public_view,
)
from .ops.request import REQUEST_JSON_SCHEMA
from .roster import FIELDS as ROSTER_FIELDS
from .roster import REQUIRED_FIELDS as ROSTER_REQUIRED
from .roster import ROLE_AUDITOR, ROLE_ENROLLED, SYSTEM_FIELDS, SYSTEM_PATH, TEAM_PREFIX
from .schedule import (
    BLOCKS,
    KNOWN_ARCHIVE,
    KNOWN_ASSIGNMENT,
    KNOWN_BREAK,
    KNOWN_ENTRY,
    KNOWN_FILE,
    KNOWN_READINGS,
    KNOWN_SEMESTER_DATE,
    KNOWN_SLOT,
    KNOWN_TOP_LEVEL,
    READING_LIST,
    READINGS_KIND,
    SEMESTER_BLOCK,
    SEMESTER_TYPES,
)
from .settings import (
    DEFAULT_FILE_KEYS,
    FILE_NAMES,
    MERGED_KEYS,
    RUN_KEYS,
    SOURCES,
)

DRAFT = "https://json-schema.org/draft/2020-12/schema"
DEFAULT_OUT = Path("console/schemas")

# The schema-level types of the keys whose parser accepts more than a string. Anything not
# named here is a string: the parsers read dates, paths and titles as text.
_FLAGS = {"tbc", "show_on_site", "public"}
# semester.yml `people:` entry keys (sync_faculty and the site read them by name; no
# constant holds them).
PEOPLE_ENTRY_KEYS = (
    "github_handle",
    "role",
    "email",
    "name",
    "title",
    "photo",
    "url",
    "start",
    "end",
    "show_email",
)
PEOPLE_REQUIRED = ("github_handle", "role", "email")
# A course admin: access, fault mail, and a card as a course lead on the open site.
COURSE_ADMIN_KEYS = (
    "github_handle",
    "name",
    "email",
    "title",
    "photo",
    "url",
    "start",
    "end",
)
# `course.yml`'s `course:` block. `student_console` sends this course's students to the
# student console (`course.advertises_console`): kept, undocumented (the parked console).
COURSE_KEYS = (
    "name",
    "code",
    "description",
    TOOLKIT_REF_KEY,
    "licence",
    "student_console",
)


def _obj(
    properties: dict, required: tuple[str, ...] | list[str] = (), *, closed: bool = True
) -> dict:
    out: dict = {"type": "object", "properties": properties}
    if required:
        out["required"] = list(required)
    if closed:
        out["additionalProperties"] = False
    return out


def _enum(values) -> dict:
    return {
        "type": "string",
        "enum": sorted(values)
        if isinstance(values, (set, frozenset))
        else list(values),
    }


def _str() -> dict:
    return {"type": "string"}


def _keys(keys, overrides: dict | None = None) -> dict:
    """Each key's schema: `overrides`, else a flag or text. A flag or text key may also be
    blank (YAML null): every parser reads a bare `details:` as absent, and the seeded files
    and the console's own edits write them."""
    overrides = overrides or {}
    return {
        k: overrides.get(k, {"type": ["boolean" if k in _FLAGS else "string", "null"]})
        for k in sorted(keys)
    }


def _doc(title: str, body: dict) -> dict:
    return {"$schema": DRAFT, "title": title, **body}


# ------------------------------------------------------------------ wire shapes


def request_schema() -> dict:
    return _doc("dsl.request/1", REQUEST_JSON_SCHEMA)


def outcome_schema() -> dict:
    fix = _obj(
        {
            "repo": _str(),
            "path": _str(),
            "line": {"type": "integer"},
            "screen": _str(),
            "entry": _str(),
        }
    )
    reason = _obj(
        {
            "code": {"type": "string", "pattern": "^[A-Z][A-Z0-9_]*$"},
            "text": _str(),
            "fix": fix,
        },
        ("code", "text"),
    )
    return _doc(
        OUTCOME_SCHEMA,
        _obj(
            {
                "schema": {"type": "string", "enum": [OUTCOME_SCHEMA]},
                "op": _str(),
                "run_id": {"type": ["integer", "null"]},
                "actor": _str(),
                "preview": {"type": "boolean"},
                "conclusion": _enum(CONCLUSIONS),
                "summary": _str(),
                "counts": {
                    "type": "object",
                    "additionalProperties": {"type": "integer"},
                },
                "reasons": {"type": "array", "items": reason},
                "details": {"type": "array", "items": _str()},
                "block": _str(),
                "started": _str(),
                "finished": _str(),
            },
            ("schema", "op", "actor", "preview", "conclusion", "summary"),
        ),
    )


STAGE_STATES = ("done", "todo", "blocked", "problem")
# `course.submit_shape`'s words: every `submit_via` crossed with a per-unit repo's visibility.
SUBMIT_SHAPES = tuple(
    dict.fromkeys(submit_shape(via, vis) for via in SUBMIT_VIA for vis in VISIBILITIES)
)
ASSIGNMENT_STATES = (
    "declared",
    "teams_forming",
    "blocked",
    "open",
    "late_window",
    "marking",
    "returned",
)
RELEASE_STATES = ("planned", "will_be_skipped", "released", "late")
PROBLEM_SCOPES = ("course", "semester")
# Decision 0034, off the engine's own constants.
NEEDS = (status_json.NEEDED, status_json.SUGGESTED)
BITES = (status_json.NOW_, status_json.SOON, status_json.LATER)
VERDICTS = (status_json.FIXING, status_json.NOT_READY, status_json.READY)
TODO_KINDS = ("course", "materials", "template", "site", "schedule", "instructors")
# The check a to-do is for: a materials check's id, else the template's, course's or
# semester's own.
TODO_CHECKS = (
    # Read in a status an engine before 0.11.0 wrote (decision 0038 retired the check).
    *(row.old for row in legacy.rows(legacy.STATUS_TODO_CHECK)),
    "syllabus",
    "withheld",
    "brief",
    "starter",
    "description",
    "home",
    "archive_date",
    "email",
    # An assignment with no `due_datetime` (dates to be confirmed).
    "due",
    # Plan 0.11.0 9b ruling 5: an entry written with `files: []`.
    "files",
    # Decision 0043 rule 5: a released entry whose session date is still TBC.
    status_json.RELEASED_STILL_TBC,
    # A readings entry with reading files and no reading list.
    status_json.NO_READING_LIST,
)


def status_schema(*, closed: bool = True) -> dict:
    """Hand-written from contracts section 3; the status writer (WP2) keeps it honest:
    `tests/test_status_json.py` validates its render against this, closed. No automation
    heartbeat - it moves every tick, and the console reads it off the run list.

    The console's copy is exported OPEN (`closed=False`): one console serves every org,
    so it reads files an older engine wrote, and an unknown key is ignored, never
    refused. A field is removed or made required only with the Promote that ships it
    (maintainers.md, "The status contract"); `tests/fixtures/status-release/` holds what
    the last-promoted engine writes, and it must validate against the export."""

    def obj(properties: dict, required: tuple[str, ...] = ()) -> dict:
        return _obj(properties, required, closed=closed)

    stages = {"type": "object", "additionalProperties": _enum(STAGE_STATES)}
    # Decision 0034, per stage id: needed or suggested.
    stage_need = {"type": "object", "additionalProperties": _enum(NEEDS)}
    count = {"type": "integer"}
    # The container verdict the console words ("Needs fixing: n problems", "Not ready:
    # <missing>", "Ready", "· n suggestions", "· Coming up: n not ready yet").
    verdict = obj(
        {
            "state": _enum(VERDICTS),
            "problems": count,
            "missing": {"type": ["string", "null"]},
            "suggestions": count,
            "coming_up": count,
        },
        # `coming_up`: the semester's only (the course has no Coming up).
        ("state", "problems", "missing", "suggestions"),
    )
    # Why each stage that is not done is not: one sentence per stage id. Optional.
    stage_why = {"type": "object", "additionalProperties": _str()}
    flags = {"type": "object", "additionalProperties": {"type": "boolean"}}
    nullable = {"type": ["string", "null"]}
    unknown = {"type": ["boolean", "null"]}  # `staff.synced`: null when not known
    # A status problem's pointer: the line, screen and entry are what the fault knows,
    # and `ref` names the branch when it is not the default (a template's `solution`).
    # `url` is a fix that is a GitHub settings page rather than a file (its `path` is "").
    fix = obj(
        {
            "repo": _str(),
            "path": _str(),
            "line": {"type": ["integer", "null"]},
            "screen": nullable,
            "entry": nullable,
            "ref": _str(),
            "url": _str(),
        },
        ("repo", "path"),
    )
    # A template's C5 state, plus how its starter is written (decision 0028).
    template_state = obj(
        {
            "repo": _str(),
            "state": _str(),
            # `none`: no starter is handed out (`format: none` or `submit_via: external`).
            "starter": _enum(STARTER_STATES),
        },
        ("repo", "state"),
    )
    # A materials repo's checklist (decision 0022 rule 5); `why` is null once done.
    # `detail` (on `kind_folder`, 0024 rule 8): the top folders per content kind.
    kind_found = obj(
        {"kind": _str(), "folders": {"type": "array", "items": _str()}},
        ("kind", "folders"),
    )
    check = obj(
        {
            "id": _str(),
            "label": _str(),
            "done": {"type": "boolean"},
            "why": nullable,
            "need": _enum(NEEDS),
            "detail": {"type": "array", "items": kind_found},
        },
        ("id", "label", "done", "need"),
    )
    materials_state = obj(
        {
            "repo": _str(),
            "state": _str(),
            "checks": {"type": "array", "items": check},
        },
        ("repo", "state"),
    )
    # Work started and not finished (decision 0022 rule 3). `need` (decision 0034);
    # `set_aside`: a suggested one the course lists (decision 0032); `check`: what it is
    # the to-do of.
    # A needed template to-do a dated hand-out cites is a problem as well.
    todo = obj(
        {
            "id": _str(),
            "kind": _enum(TODO_KINDS),
            "check": _enum(TODO_CHECKS),
            "repo": _str(),
            "text": _str(),
            "screen": _str(),
            "entry": _str(),
            "need": _enum(NEEDS),
            "set_aside": {"type": "boolean"},
            # The moment it is about (an entry with no files yet: its date).
            "when": _str(),
            # Where it is fixed: a schedule to-do's entry (`#schedule-<key>`).
            "fix": fix,
        },
        ("id", "kind", "repo", "text", "need"),
    )
    # Every `defaults:` key's effective value and the layer that gave it (`settings`); a
    # merged list (`release_destinations`) is every layer's items, its source the nearest
    # layer adding any, and each item with the layer that added it.
    effective = obj(
        {
            "value": {
                "type": ["string", "integer", "boolean", "null", "array"],
                "items": {"type": "string"},
            },
            "source": _enum(SOURCES),
        },
        ("value", "source"),
    )
    merged = obj(
        {
            **effective["properties"],
            "items": {
                "type": "array",
                "items": obj(
                    {"value": _str(), "source": _enum(SOURCES)}, ("value", "source")
                ),
            },
        },
        # `items` optional: a status.json rendered before it was added still validates.
        ("value", "source"),
    )
    defaults = obj(
        {key: merged if key in MERGED_KEYS else effective for key in DEFAULT_FILE_KEYS}
    )
    course = obj(
        {
            "org": _str(),
            "name": _str(),
            "code": _str(),
            "defaults": defaults,
            "stages": stages,
            "stage_why": stage_why,
            "stage_need": stage_need,
            # Decision 0032, per stage id: is it set aside (a suggested one only).
            "stage_set_aside": flags,
            "verdict": verdict,
            "materials": {"type": "array", "items": materials_state},
            "templates": {"type": "array", "items": template_state},
            "semesters": {"type": "array", "items": _str()},
            "todo": {"type": "array", "items": todo},
        },
        ("org", "stages", "stage_need"),
    )
    semester = obj(
        {
            "org": _str(),
            "key": nullable,
            "label": nullable,
            "timezone": _str(),
            # `semester_start` / `semester_end` from schedule.yml; null while unset.
            "start": nullable,
            "end": nullable,
            "week": {"type": ["integer", "null"]},
            "weeks": {"type": ["integer", "null"]},
            "live": {"type": "boolean"},
            # Past `semester_end` and not archived yet.
            "ended": {"type": "boolean"},
            "stages": stages,
            "stage_why": stage_why,
            "stage_need": stage_need,
            "verdict": verdict,
            # Suggested to-dos: the site's home page, the archive date, emails.
            "todo": {"type": "array", "items": todo},
            "archive_date": nullable,
            "defaults": defaults,
            # Each cited template's first hand-out still to come (ISO, null: undated).
            "template_moments": {"type": "object", "additionalProperties": nullable},
        },
        ("org", "stages", "stage_need", "live"),
    )
    side = obj({"repo": _str(), "path": _str(), "branch": _str()}, ("repo", "path"))
    paths = {"type": "array", "items": _str()}
    diverged_copy = obj(
        {
            "source": side,
            "dest": side,
            "added": paths,
            "changed": paths,
            "deleted": paths,
            # Released-side only: manifest files gone from the released copy.
            "removed": paths,
        },
        ("source", "dest", "added", "changed", "deleted"),
    )
    problem = obj(
        {
            "id": _str(),
            "scope": _enum(PROBLEM_SCOPES),
            # A setup stage (C1-C6, K1-K6) or a running phase (`marking`); never null.
            "stage": _str(),
            # Decision 0034: its code (`SOURCE_MISSING`, `LATE`, `BRIEF`, ...), and the
            # schedule entry it holds back, when it holds one.
            "kind": _str(),
            "release": _str(),
            # The card's word where the engine names it (an empty week's "Missing lab"),
            # and `aside: true` on the kinds the course can set aside (decision 0032).
            "label": _str(),
            "aside": {"type": "boolean"},
            "text": _str(),
            "stops": _str(),
            "fix": fix,
            # When the fault bites (ISO); absent for a fault no date pins.
            "when": _str(),
            # Decision 0034: `now` (passed, or no moment), `soon` (inside `horizon`),
            # `later` (beyond it, or a deliberately undated entry).
            "bites": _enum(BITES),
            # Decision 0043 rule 6, a DIVERGED_* problem only (the semester file's): per
            # copy, where it is copied from and to, and its files relative to the copy.
            "diverged": {"type": "array", "items": diverged_copy},
        },
        ("id", "scope", "stage", "text", "bites"),
    )
    week_item = obj(
        {
            "when": _str(),
            "kind": _str(),
            "ref": _str(),
            "title": _str(),
            "state": _str(),
        },
        ("when", "kind", "ref", "state"),
    )
    # An entry with nothing to copy has no source or destination.
    place = {
        **obj({"repo": _str(), "path": _str()}, ("repo",)),
        "type": ["object", "null"],
    }
    release = obj(
        {
            "id": _str(),
            "when": nullable,
            "kind": _str(),
            "number": {"type": ["integer", "null"]},
            "title": _str(),
            "state": _enum(RELEASE_STATES),
            "source": place,
            "dest": place,
            "show_on_site": {"type": "boolean"},
            "tbc": {"type": "boolean"},
            # A readings entry's alone (decision 0044 point 5): the course file its
            # reading list is and where it lands in the semester, `{"inline": true}`
            # for legacy text, or null for none.
            "reading_list": {
                "oneOf": [
                    {"type": "null"},
                    obj(
                        {
                            "repo": _str(),
                            "path": _str(),
                            "released_repo": _str(),
                            "released_path": _str(),
                        },
                        ("repo", "path", "released_repo", "released_path"),
                    ),
                    obj({"inline": {"const": True}}, ("inline",)),
                ]
            },
        },
        # `when` always present (null while TBC): the console derives `late` from it.
        ("id", "state", "when"),
    )
    assignment = obj(
        {
            "slug": _str(),
            # The semester-side name, the per-unit repos' stem (`schedule.semester_name`).
            "semester_name": _str(),
            # The entry's own number (decision 0020); null: it has none.
            "number": {"type": ["integer", "null"]},
            "title": _str(),
            "template": _str(),
            "state": _enum(ASSIGNMENT_STATES),
            "handout": nullable,
            "due": nullable,
            "grading_cutoff_datetime": nullable,
            "solution_shown": nullable,
            "solution_held_until": nullable,
            "units": {"type": "integer"},
            "submissions": {"type": ["integer", "null"]},
            "teams": {"type": ["integer", "null"]},
            "marks": obj({"filled": {"type": "integer"}, "total": {"type": "integer"}}),
            "returned": {"type": "boolean"},
            "problem": {"type": "boolean"},
            # Where the work is handed in, in the site's one word (`course.submit_shape`).
            "submit_shape": _enum(SUBMIT_SHAPES),
            # Each run setting's effective value and the layer that gave it (`settings`).
            "settings": obj({FILE_NAMES.get(key, key): effective for key in RUN_KEYS}),
        },
        # The four moments are always present (null when unset), so the console can move
        # an assignment from open to late window to marking on its own clock.
        (
            "slug",
            "state",
            "handout",
            "due",
            "grading_cutoff_datetime",
            "solution_shown",
        ),
    )
    return _doc(
        STATUS_SCHEMA,
        obj(
            {
                "schema": {"type": "string", "enum": [STATUS_SCHEMA]},
                "inputs": {"type": "object", "additionalProperties": nullable},
                # Decision 0034: the rolling window's length in days; a problem dated
                # within it of the tick is `soon`. No tick time: the file has no moment.
                "horizon": obj({"days": {"type": "integer"}}, ("days",)),
                "course": course,
                "semester": semester,
                "problems": {"type": "array", "items": problem},
                "this_week": {"type": "array", "items": week_item},
                "releases": {"type": "array", "items": release},
                "assignments": {"type": "array", "items": assignment},
                "students": obj({"rows": count, "codes_sent": count, "joined": count}),
                "staff": obj({"instructors": count, "tas": count, "synced": unknown}),
                "site": obj(
                    {
                        "url": _str(),
                        "last_update": nullable,
                        "stale": {"type": "boolean"},
                    }
                ),
                "operations": {
                    "type": "array",
                    "items": obj(
                        {
                            "run_id": {"type": "integer"},
                            "op": _str(),
                            "conclusion": _enum(CONCLUSIONS),
                            "summary": _str(),
                            "finished": _str(),
                        },
                        ("run_id", "op", "conclusion"),
                    ),
                },
            },
            ("schema", "inputs", "course", "problems"),
        ),
    )


def ops_json() -> dict:
    return {"ops": [public_view(op) for op in REGISTRY.values()]}


# ------------------------------------------------------------------ instructor-owned files


def schedule_schema() -> dict:
    """`semester-config/schedule.yml` (decision 0038): the `semester:` block, one block
    per kind, each a map of entries, and `assignments:`; the run settings inline on an
    assignment entry."""
    whole = {"type": "integer", "minimum": 1}
    copy = _obj(
        _keys(KNOWN_FILE, {"from_course_repo": _str(), "from_path": _str()}),
        ("from_course_repo", "from_path"),
    )
    slot = _obj(_keys(KNOWN_SLOT))
    when = {
        "oneOf": [
            {"type": ["string", "null"]},
            {"type": "array", "items": {"oneOf": [_str(), slot]}},
        ]
    }
    shared = {
        "session": whole,
        "number": whole,
        "event_datetime": when,
        "files": {"type": "array", "items": copy},
    }
    entry = _obj(_keys(KNOWN_ENTRY, shared))
    # A reading list is markdown, or a course file named as a copy is.
    reading_list = {"oneOf": [{"type": ["string", "null"]}, copy]}
    readings = _obj(_keys(KNOWN_READINGS, {**shared, READING_LIST: reading_list}))
    marks_row = _obj({"event_datetime": _str(), "show_on_site": {"type": "boolean"}})
    run = {FILE_NAMES.get(k, k): v for k, v in _SPEC_TYPES.items() if k in RUN_KEYS}
    assignment = _obj(
        _keys(
            KNOWN_ASSIGNMENT,
            {
                **run,
                "number": whole,
                # This semester's override of the template's shape (0038 amendment 2).
                "type": _enum(ASSIGNMENT_TYPES),
                "submit_via": _enum(SUBMIT_VIA),
                "marks_return_datetime": {"oneOf": [_str(), marks_row]},
            },
        ),
        ("due_datetime", "template", "number"),
    )
    # The term's own dates (decision 0038 amendment 2): every entry names its `type`.
    semester_entry = _obj(
        _keys(
            KNOWN_ARCHIVE | KNOWN_BREAK | KNOWN_SEMESTER_DATE,
            {"type": _enum(SEMESTER_TYPES), "grace_days": {"type": "integer"}},
        ),
        ("type",),
    )
    top = _keys(
        KNOWN_TOP_LEVEL,
        {
            **{
                block: {
                    "type": "object",
                    "additionalProperties": readings
                    if kind == READINGS_KIND
                    else entry,
                }
                for block, kind in BLOCKS.items()
            },
            "assignments": {"type": "object", "additionalProperties": assignment},
            SEMESTER_BLOCK: {"type": "object", "additionalProperties": semester_entry},
        },
    )
    return _doc(f"{CONFIG_REPO}/schedule.yml", _obj(top))


def _person() -> dict:
    return _obj(
        _keys(
            PEOPLE_ENTRY_KEYS,
            {
                "show_email": {"type": "boolean"},
                "role": {"type": "string", "enum": list(INSTRUCTOR_ROLES)},
            },
        ),
        PEOPLE_REQUIRED,
    )


def _csv_schema(title: str, fields, required, overrides: dict | None = None) -> dict:
    """A CSV as its header and one row: `columns` is the header the engine writes, and a
    row is an object of those columns."""
    row = _obj(_keys(fields, overrides), required)
    return _doc(title, {"type": "array", "items": row, "columns": list(fields)})


def students_schema() -> dict:
    """students.csv: its own columns, plus one `team:<number>` column per team
    assignment (a string cell: the team name, blank for none)."""
    schema = _csv_schema(
        f"{CONFIG_REPO}/students.csv",
        ROSTER_FIELDS,
        ROSTER_REQUIRED,
        {"role": _enum(("", ROLE_ENROLLED, ROLE_AUDITOR))},
    )
    schema["items"]["patternProperties"] = {f"^{TEAM_PREFIX}": {"type": "string"}}
    return schema


def roster_schema() -> dict:
    """`.system/roster.csv`: engine-written, every column the engine's."""
    return _csv_schema(f"{CONFIG_REPO}/{SYSTEM_PATH}", SYSTEM_FIELDS, ("email",))


_SPEC_TYPES = {
    "type": _enum(ASSIGNMENT_TYPES),
    "team_formation": _enum(TEAM_FORMATIONS),
    "max_team_size": {"type": "integer"},
    "submit_via": _enum(SUBMIT_VIA),
    "visibility": _enum(VISIBILITIES),
    # A list in grading_config.yml; the course's assignment_defaults may also give the
    # New assignment box's comma-separated string.
    "formats": {
        "oneOf": [
            {"type": "array", "items": _enum(FORMATS)},
            {"type": "string"},
        ]
    },
    # `Q1: 15`, or `Q1: {points: 15, file: report.tex}` for a question marked from a
    # file other than the runnable starter.
    "questions": {
        "type": "object",
        "additionalProperties": {
            "oneOf": [
                {"type": ["string", "number"]},
                _obj(
                    {
                        "points": {"type": ["string", "number"]},
                        "file": {"type": "string"},
                    }
                ),
            ]
        },
    },
    "late_window_days": {"type": "integer"},
    "late_penalty_per_day": {"type": ["string", "number"]},
    "marks_per_question": {"type": "boolean"},
    "autograde": {"type": "boolean"},
    "completion_check": {"type": "boolean"},
    "grader_pdf": {"type": "boolean"},
    # Decision 0028. No default here: a template without it reads by its markers.
    "starter": _enum(STARTER_MODES),
}


def grading_config_schema() -> dict:
    return _doc("grading_config.yml", _obj(_keys(TEMPLATE_KEYS, _SPEC_TYPES)))


def _defaults(keys) -> dict:
    """A `defaults:` block (decision 0039 rule 2). The seeded block holds only comments, so
    YAML reads it as null (`settings` reads {})."""
    types = {
        **_SPEC_TYPES,
        "assignment_repo_visibility": _enum(VISIBILITIES),
        "timezone": _str(),
        "archive_grace_days": {"type": "integer"},
        "materials_repo": {"type": "string", "pattern": r"^[\w.-]+$"},
        "release_destinations": {
            "type": "array",
            "items": {"type": "string", "pattern": r"^[\w.-]+$"},
        },
        "autosync_released_edits": {"type": "boolean"},
    }
    out = _obj(_keys(keys, types))
    out["type"] = ["object", "null"]
    return out


def course_schema() -> dict:
    """The course org's `.github/course.yml` (decision 0039)."""
    admin = _obj(_keys(COURSE_ADMIN_KEYS), ("github_handle",))
    toolkit_ref = {
        "type": "string",
        "pattern": f"^(?:{'|'.join(TIERS)}|[0-9a-f]{{40}})$",
    }
    course = _obj(
        _keys(
            COURSE_KEYS,
            {TOOLKIT_REF_KEY: toolkit_ref, "student_console": {"type": "boolean"}},
        )
    )
    site = json.loads(json.dumps(opencourse.SCHEMA))
    site["properties"]["publish"] = _selection_schema(
        {opencourse.READING_LISTS: {"type": "boolean"}}
    )
    top = {
        COURSE_BLOCK: course,
        PEOPLE_BLOCK: _obj({"course_admins": {"type": "array", "items": admin}}),
        DEFAULTS_BLOCK: _defaults(DEFAULT_FILE_KEYS),
        OPEN_SITE_BLOCK: site,
        # The course's own paragraph in every enrolment-code email (`course.enrolment_intro`).
        ENROLMENT_EMAIL_BLOCK: _obj({"intro": _str()}),
        # Optional setup steps and to-dos set aside (decision 0032): ids, unknown ones ignored.
        "set_aside": {"type": "array", "items": _str()},
    }
    return _doc(f".github/{COURSE_CONFIG}", _obj(top))


def semester_schema() -> dict:
    """The semester org's `semester-config/semester.yml` (decision 0039)."""
    site = _obj({"syllabus": _str(), "host": _selection_schema()})
    top = {
        PEOPLE_BLOCK: {"type": "array", "items": _person()},
        DEFAULTS_BLOCK: _defaults(DEFAULT_FILE_KEYS),
        STUDENT_SITE_BLOCK: site,
    }
    return _doc(f"{CONFIG_REPO}/{SEMESTER_FILE}", _obj(top))


def institution_schema() -> dict:
    """The toolkit's `institution.yml` (`policy.SCHEMA`)."""
    return _doc("institution.yml", dict(policy.SCHEMA))


def names_json() -> dict:
    """The repo names and paths the console must spell exactly as the engine does, so it
    holds no literal of its own: the config and join repos, the `.system/` folder and every
    record in it (`records.path`), the instructor files and their `defaults:` keys, the
    semester topic, and a semester site's `_config.yml` keys; and the old names the
    engine still recognises (`legacy.ROWS`)."""
    return {
        "config_repo": CONFIG_REPO,
        "join_repo": JOIN_REPO,
        "semester_topic": SEMESTER_TOPIC,
        "system_dir": records.SYSTEM_DIR,
        "course_file": COURSE_CONFIG,
        # The starters New assignment offers when nobody chose (`course.DEFAULT_FORMATS`).
        "default_formats": list(DEFAULT_FORMATS),
        "semester_file": SEMESTER_FILE,
        # The `defaults:` keys in the order the seeded skeleton writes them (decision 0039).
        "default_keys": list(DEFAULT_FILE_KEYS),
        # The syllabus `semester.yml student_site.syllabus` names when it names none.
        "default_syllabus": materials.DEFAULT_SYLLABUS,
        "registry_file": SEMESTERS_PATH,
        "records": {kind: records.path(kind) for kind in records.RECORDS},
        # The hidden first line that routes a Join issue opened through the API.
        "join_markers": {
            "join_course": JOIN_COURSE_MARKER,
            "join_team": JOIN_TEAM_MARKER,
        },
        # A semester site's `_config.yml`: the keys every sync rewrites, and the
        # institution keys it leaves to the site.
        "site_config": {
            "synced": list(site_repo.SYNCED_CONFIG_KEYS),
            "institution": list(site_repo.INSTITUTION_CONFIG_KEYS),
        },
        "legacy": legacy.as_json(),
    }


# The cases `materials_json` answers with the engine's own withhold rule
# (`releaseignore`): the console's pattern tree is tested against them, so the two cannot
# disagree unnoticed.
_TREE = (
    "SYLLABUS.md",
    "lectures/01_intro/slides.html",
    "lectures/01_intro/slides_files/libs/reveal.js",
    "lectures/01_intro/media/fig.png",
    "lectures/01_intro/notes.pdf",
    "lectures/01_intro/solutions/answers.pdf",
    "lectures/01_intro/.DS_Store",
    "lectures/02_trees/deck.HTML",
    "lectures/02_trees/images/tree.svg",
    "lectures/02_trees/lab.ipynb",
    "lectures/09_exam/review.html",
    "labs/01_intro/lab.pdf",
    "labs/01_intro/Tests/test_lab.py",
    "labs/01_intro/data/a.csv",
    "readings/01_intro/READINGS.md",
    "readings/01_intro/paper.pdf",
    "grading_config.yml",
    ".env.local",
    "a[b]/notes.pdf",
)
WITHHOLD_CASES = (
    ("nothing declared", ()),
    ("a folder", ("labs/",)),
    ("a folder, anchored", ("/labs/",)),
    ("a folder's contents", ("lectures/**",)),
    ("a file type anywhere", ("*.pdf",)),
    (
        "a folder re-included, its files still matched",
        ("lectures/**", "!lectures/09_*/"),
    ),
    ("a file re-included", ("*.pdf", "!labs/01_intro/lab.pdf")),
    (
        "a file inside a withheld folder stays withheld",
        ("labs/", "!labs/01_intro/lab.pdf"),
    ),
    ("anchored at the root", ("/SYLLABUS.md", "/lab.pdf")),
    ("one character and a class", ("labs/0?_intro/*.pdf", "lectures/0[12]_*/*.pdf")),
    ("comments and blanks", ("# a note", "", "readings/**/*.md")),
    ("a folder, unanchored", ("data/",)),
    ("an escaped bracket", ("a\\[b]/*",)),
    # Decision B: the content names re-included by a `!` line, the never-released not.
    ("a default re-included", ("!solutions/",)),
    ("a default re-included, case as written", ("!tests/",)),
    ("a never-released name stays", ("!.env.local", "!grading_config.yml")),
)


def withheld_paths(paths: tuple[str, ...], lines: tuple[str, ...]) -> list[str]:
    """Which of `paths` a root `.releaseignore` of `lines` withholds, by the engine's own
    rule (`releaseignore.listed`: git's, pruning included)."""
    tree = _listed_tree(paths, lines)
    return sorted(p for p in paths if not tree.carries(p, p))


def _listed_tree(
    paths: tuple[str, ...], lines: tuple[str, ...], default=None
) -> releaseignore.Tree:
    """`paths` under a root `.releaseignore` of `lines` (`releaseignore.listed`)."""
    dirs = releaseignore.ancestors(paths)
    return releaseignore.Tree(
        releaseignore.listed(lines, default), lambda rel: rel in dirs
    )


def copied_paths(paths: tuple[str, ...], lines: tuple[str, ...]) -> list[str]:
    """Which of `paths` a release's folder copy of the repo root carries under a root
    `.releaseignore` of `lines`, by the engine's own rule (`selection.deny`): never the
    never-released names or clutter, the content names only where a `!` line says so."""
    tree = _listed_tree(paths, lines, selection.defaulted(selection.RELEASE))
    return sorted(
        p
        for p in paths
        if selection.kept(
            p,
            withheld=lambda rel: not tree.carries("", rel),
            reincludable=selection.RELEASE,
        )
    )


def materials_json() -> dict:
    """The materials-repo rules the console applies itself: the topic that marks one, the
    line a reviewed list carries, and the withhold rule as cases answered by the engine."""
    return {
        "topic": materials.MATERIALS_TOPIC,
        "reviewed_mark": releaseignore.REVIEWED_MARK,
        "cases": [
            {
                "name": name,
                "paths": list(_TREE),
                "patterns": list(lines),
                "withheld": withheld_paths(_TREE, lines),
                "copied": copied_paths(_TREE, lines),
            }
            for name, lines in WITHHOLD_CASES
        ],
    }


def _selection_schema(extra: dict | None = None) -> dict:
    """One Selection (`selection.parse`), plus a use's own keys."""
    lists = {"type": "array", "items": _str()}
    return _obj(
        {
            "kinds": {"type": "array", "items": _enum(selection.kind_names())},
            "types": lists,
            "include": lists,
            "exclude": lists,
            **(extra or {}),
        }
    )


# The golden vectors of `selection_json`: (name, use, `.releaseignore` lines, floor). Run
# over `_TREE`, each path's kind its top folder's (`_KIND_OF`), by the engine's own
# `selection.select`; the console's mirror (`console/src/model/selection.ts`) is tested
# against the answers.
_KIND_OF = {"lectures": "lectures", "labs": "labs", "readings": "readings"}
_HTML = selection.exact_pattern("a[b]/notes.pdf")
SELECTION_CASES: tuple[tuple[str, dict | None, tuple[str, ...], dict | None], ...] = (
    ("a release: the denylist only", None, (), None),
    ("a release with a .releaseignore", None, ("lectures/**", "!lectures/09_*/"), None),
    ("the host default", "host", (), None),
    ("the publish default", "publish", (), None),
    ("kinds and types", {"kinds": ["lectures"], "types": ["html"]}, (), None),
    ("include beats kinds", {"kinds": [], "include": ["readings/**/*.pdf"]}, (), None),
    (
        "exclude beats include",
        {"kinds": ["lectures", "labs"], "include": ["*.pdf"], "exclude": ["labs/"]},
        (),
        None,
    ),
    ("a kindless path by include only", {"kinds": [], "include": [_HTML]}, (), None),
    (
        "include with a negation",
        {"kinds": [], "include": ["*.pdf", "!labs/**"]},
        (),
        None,
    ),
    ("no kinds key keeps every kind", {"types": ["pdf"]}, (), None),
    ("the .releaseignore before the use", "host", ("*.html",), None),
    (
        "a floor",
        {"kinds": ["lectures", "readings"]},
        (),
        {"never": ["readings"], "exclude": ["*.svg"]},
    ),
)


def _selected(
    use: dict | str | None, lines: tuple[str, ...], limit: dict | None
) -> list[str]:
    tree = _listed_tree(_TREE, lines)
    if use == "host":
        sel = selection.host_default()
    elif use == "publish":
        sel = selection.publish_default()
    else:
        sel = None if use is None else selection.parse(use, "case")
    return list(
        selection.select(
            _TREE,
            lambda p: _KIND_OF.get(p.split("/")[0]),
            use=sel,
            withheld=lambda p: not tree.carries(p, p),
            limit=selection.Floor(**{k: tuple(v) for k, v in limit.items()})
            if limit
            else None,
        )
    )


def selection_json() -> dict:
    """The one Selection rule (decision 0040) for the console's mirror: the institution
    denylist and clutter names, the kinds, each use's defaults, the institution's floors,
    and golden vectors answered by `selection.select`."""
    return {
        # Decision B: never released by any route / withheld by default, a `!` aside.
        "denylist": {
            "hard": list(selection.DENYLIST_HARD),
            "content": list(selection.DENYLIST_CONTENT),
        },
        "clutter": sorted(selection.CLUTTER),
        # The semester repo names no release lands in (`discovery.reserved_destination`;
        # a student's `<stem>-<handle>` repo the console knows from the semester's own).
        "reserved": {
            "names": list(discovery.RESERVED_NAMES),
            "patterns": list(discovery.RESERVED_PATTERNS),
        },
        "kinds": list(selection.kind_names()),
        "readings": selection.READINGS,
        "type_aliases": {"htm": "html"},
        "defaults": {
            "host": selection.host_default().as_data(),
            "publish": selection.publish_default().as_data(),
        },
        "floor": {
            use: {
                "never": list(selection.floor(use).never),
                "exclude": list(selection.floor(use).exclude),
            }
            for use in selection.FLOOR_USES
        },
        "cases": [
            {
                "name": name,
                "paths": list(_TREE),
                "kinds_by_folder": _KIND_OF,
                "use": use,
                "releaseignore": list(lines),
                "floor": limit,
                "kept": _selected(use, lines, limit),
            }
            for name, use, lines, limit in SELECTION_CASES
        ],
    }


def labels_json() -> dict:
    """The words the console shows for the engine's values (`course.LABELS`) and the
    solution warning every surface offering `solution_datetime: now` carries, and the
    refusal of a solution date before the late cutoff."""
    return {
        "solution_warning": SOLUTION_WARNING,
        "solution_before_cutoff": SOLUTION_BEFORE_CUTOFF,
        **LABELS,
    }


def all_schemas() -> dict[str, dict]:
    """Every exported file, by its name under the output directory."""
    return {
        "request.schema.json": request_schema(),
        "outcome.schema.json": outcome_schema(),
        "status.schema.json": status_schema(closed=False),
        "ops.json": ops_json(),
        "names.json": names_json(),
        "labels.json": labels_json(),
        "materials.json": materials_json(),
        "selection.json": selection_json(),
        # The institution file the engine runs on (`policy.load`): the site block and its
        # contacts, the defaults, kinds, selection floor and licences, so the console holds
        # no literal of its own.
        "policy.json": policy.load(),
        "schedule.schema.json": schedule_schema(),
        "course.schema.json": course_schema(),
        "semester.schema.json": semester_schema(),
        "institution.schema.json": institution_schema(),
        "students.schema.json": students_schema(),
        "roster.schema.json": roster_schema(),
        "grading_config.schema.json": grading_config_schema(),
        # The semester's PUBLIC student file, closed at every level (its allow-list).
        "student-status.schema.json": _doc(
            "student-status.json", student_status.json_schema()
        ),
    }


def render(schema: dict) -> str:
    return json.dumps(schema, indent=2, sort_keys=True) + "\n"


def write(out: Path) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    written = []
    for name, schema in all_schemas().items():
        path = out / name
        path.write_text(render(schema))
        written.append(path)
    return written


def main() -> int:
    parser = CLIParser(description=__doc__)
    parser.add_argument(
        "--out", type=Path, default=DEFAULT_OUT, help="Output directory"
    )
    args = parser.parse_args()
    written = write(args.out)
    log_ok(f"Done - wrote {len(written)} schema files to {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
