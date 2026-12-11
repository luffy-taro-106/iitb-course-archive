#!/usr/bin/env python3

from __future__ import annotations

import json
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
OUTPUTS = ROOT / "outputs"
PUBLIC_DATA = ROOT / "public" / "data"


def running_tag() -> str:
    summary = json.loads((OUTPUTS / "extraction_summary.json").read_text(encoding="utf-8"))
    return f"{summary['running_year']}_{summary['running_semester']}"


def download_files(tag: str) -> list[str]:
    return [
        f"running_courses_{tag}.csv",
        f"running_course_instances_{tag}.csv",
        "historical_offerings_with_grade_aggregates.csv",
        "grade_sections.csv",
        "grade_counts_long.csv",
        "extraction_summary.json",
        f"asc_course_grades_{tag}.json",
        "syllabus_courses_by_code.json",
        "grading_by_key.json",
    ]


def trim_syllabus(syllabus: dict | None) -> dict:
    if not syllabus:
        return {}
    return {
        "credit": syllabus.get("credit", ""),
        "content_last_modified_on": syllabus.get("content_last_modified_on", ""),
        "course_detail_href": syllabus.get("course_detail_href", ""),
    }


def trim_instance(instance: dict) -> dict:
    return {
        "sr_no": instance.get("sr_no"),
        "source_type": instance.get("source_type"),
        "department_name": instance.get("department_name"),
        "course_type": instance.get("course_type"),
        "content_category": instance.get("content_category"),
        "instructors": [i.get("name", "") for i in instance.get("current_instructors", []) if i.get("name")],
        "venue": instance.get("venue"),
        "slot_label": instance.get("slot", {}).get("slot_label", ""),
        "slot_meetings": instance.get("slot", {}).get("meetings", []),
        "registration_limit": instance.get("registration_limit"),
        "restrictions": instance.get("restrictions"),
        "division": instance.get("division"),
    }


def trim_grading(grading: dict) -> dict:
    return {
        "status": grading.get("status", ""),
        "message": grading.get("message", ""),
        "aggregate": grading.get("aggregate", {"total": 0, "grades": {}}),
        "sections": grading.get("sections", []),
    }


def trim_offering(offering: dict) -> dict:
    return {
        "academic_year": offering.get("academic_year"),
        "academic_year_label": offering.get("academic_year_label"),
        "semester": offering.get("semester"),
        "semester_name": offering.get("semester_name"),
        "instructors": offering.get("instructors", []),
        "instructors_raw": offering.get("instructors_raw", ""),
        "grading": trim_grading(offering.get("grading", {})),
    }


def main() -> None:
    PUBLIC_DATA.mkdir(parents=True, exist_ok=True)
    tag = running_tag()
    data = json.loads((OUTPUTS / f"asc_course_grades_{tag}.json").read_text(encoding="utf-8"))

    courses = []
    for course in data["distinct_courses"]:
        courses.append(
            {
                "course_code": course.get("course_code"),
                "course_name": course.get("course_name"),
                "department_names": course.get("department_names", []),
                "department_prefixes": course.get("department_prefixes", []),
                "course_types": course.get("course_types", []),
                "content_categories": course.get("content_categories", []),
                "current_instance_count": course.get("current_instance_count", 0),
                "current_instructors": course.get("current_instructors", []),
                "slot_labels": course.get("slot_labels", []),
                "slot_meetings": course.get("slot_meetings", []),
                "venues": course.get("venues", []),
                "registration_limits": course.get("registration_limits", []),
                "syllabus_matched": course.get("syllabus_matched", False),
                "syllabus": trim_syllabus(course.get("syllabus")),
                "current_instances": [trim_instance(item) for item in course.get("current_instances", [])],
                "historical_offerings": [trim_offering(item) for item in course.get("historical_offerings", [])],
            }
        )

    ui_data = {
        "metadata": data["metadata"],
        "departments": data["departments"],
        "courses": courses,
    }
    (PUBLIC_DATA / "ui-data.json").write_text(json.dumps(ui_data, separators=(",", ":")), encoding="utf-8")

    names = download_files(tag)
    # Drop data files left over from earlier semesters so the public bundle stays current.
    for stale in PUBLIC_DATA.glob("*_[0-9][0-9][0-9][0-9]_[0-9].*"):
        if stale.name not in names:
            stale.unlink()
    for name in names:
        source = OUTPUTS / name
        if source.exists():
            shutil.copy2(source, PUBLIC_DATA / name)


if __name__ == "__main__":
    main()
