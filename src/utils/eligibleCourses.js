import { DS_MINOR_COURSES, DEPT_ELECTIVE_COURSES } from "../data/eligibility.js";
import { codeKey } from "./courseCode.js";
import { enrichCourse } from "./courseEnrichment.js";

export function buildPhantomCourse(entry, flags) {
  const base = {
    course_code: entry.code,
    course_name: entry.name || "—",
    department_names: [],
    department_prefixes: [],
    course_types: [],
    content_categories: [],
    current_instance_count: 0,
    current_instructors: [],
    slot_labels: [],
    slot_meetings: [],
    venues: [],
    registration_limits: [],
    syllabus_matched: false,
    syllabus: {},
    current_instances: [],
    historical_offerings: [],
    isRunning: false,
    ...flags,
  };
  return enrichCourse(base);
}

export function appendEligibleNotRunning(runningCourses, view) {
  const runningKeys = new Set(runningCourses.map((c) => codeKey(c.course_code)));
  const extras = [];

  const source =
    view === "dsMinor"
      ? DS_MINOR_COURSES
      : view === "deptElective"
        ? DEPT_ELECTIVE_COURSES
        : [];

  for (const entry of source) {
    const key = codeKey(entry.code);
    if (runningKeys.has(key)) continue;
    extras.push(
      buildPhantomCourse(entry, {
        isDSMinor: view === "dsMinor",
        isDeptElective: view === "deptElective",
        deptElectiveGroup: entry.group ?? null,
      })
    );
  }

  return [...runningCourses, ...extras];
}
