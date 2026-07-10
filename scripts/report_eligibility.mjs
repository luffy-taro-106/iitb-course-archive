import fs from "fs";
import { DS_MINOR_COURSES, DEPT_ELECTIVE_COURSES } from "../src/data/eligibility.js";
import { codeKey } from "../src/utils/courseCode.js";
import { enrichCourse } from "../src/utils/courseEnrichment.js";
import { parseMeeting, unmappedSlotLabels } from "../src/utils/schedule.js";

const data = JSON.parse(fs.readFileSync("public/data/ui-data.json", "utf8"));
const runningKeys = new Set(data.courses.map((c) => codeKey(c.course_code)));

const dsUnmatched = DS_MINOR_COURSES.filter((c) => !runningKeys.has(codeKey(c.code))).map((c) => c.code);
const deptUnmatched = DEPT_ELECTIVE_COURSES.filter((c) => !runningKeys.has(codeKey(c.code))).map((c) => c.code);

for (const c of data.courses) {
  for (const m of c.slot_meetings || []) parseMeeting(m);
}

const enriched = data.courses.map(enrichCourse);

console.log(
  JSON.stringify(
    {
      runningCourses: data.courses.length,
      dsMinorList: DS_MINOR_COURSES.length,
      dsMinorRunning: enriched.filter((c) => c.isDSMinor).length,
      deptElectiveList: DEPT_ELECTIVE_COURSES.length,
      deptElectiveRunning: enriched.filter((c) => c.isDeptElective).length,
      dsUnmatchedCount: dsUnmatched.length,
      dsUnmatched,
      deptUnmatchedCount: deptUnmatched.length,
      deptUnmatched,
      unmappedSlotCount: unmappedSlotLabels.size,
      unmappedSlots: [...unmappedSlotLabels],
    },
    null,
    2
  )
);
