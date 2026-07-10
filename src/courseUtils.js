/** Backward-compatible re-exports */
export { uniq, normalizeCourseCode, codeKey, codesMatch, coursePrefix, shortText, join } from "./utils/courseCode.js";
export {
  deptFullName,
  categoryInfo,
  parseMeetingHour,
  parseSlotNumber,
  inferTimeBandFromSlot,
  courseTimeBands,
  formatTimeBand,
  gradeEntries,
  goodGradeRatio,
  gradeTierFromRatio,
  gradeTierLabel,
  courseGradeStats,
  registrationLimit,
  courseRestrictions,
  pct,
  offeringKey,
  formatPercent,
  enrichCourse,
} from "./utils/courseEnrichment.js";
export { getElectiveMeta, isDeptElective } from "./utils/legacyElectives.js";
