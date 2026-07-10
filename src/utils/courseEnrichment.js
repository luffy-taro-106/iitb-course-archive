import { CATEGORY_LABELS, DEPT_PREFIX_NAMES, GRADE_ORDER, GRADE_TIERS } from "../constants.js";
import { uniq } from "./courseCode.js";
import {
  DEPT_ELECTIVE_LABEL,
  DS_MINOR_LABEL,
  getDeptElectiveMeta,
  getDSMinorMeta,
} from "./eligibilityMatch.js";
import { normalizeCourseCode, coursePrefix } from "./courseCode.js";

export function deptFullName(prefix) {
  return DEPT_PREFIX_NAMES[prefix] || prefix;
}

export function categoryInfo(course) {
  const raw = course?.content_categories?.[0] || "";
  return CATEGORY_LABELS[raw] || { short: "Other", full: raw || "Uncategorized", tone: "other" };
}

export function parseMeetingHour(meeting) {
  const match = (meeting || "").match(/-(\d{2}):(\d{2}):/);
  return match ? Number(match[1]) : null;
}

export function parseSlotNumber(label) {
  const match = (label || "").match(/^(\d+)/);
  return match ? Number(match[1]) : null;
}

export function inferTimeBandFromSlot(slotLabel) {
  const slot = parseSlotNumber(slotLabel);
  if (!slot) return null;
  if (slot <= 7) return "morning";
  if (slot === 8) return "afternoon";
  return "evening";
}

export function courseTimeBands(course) {
  const bands = new Set();
  for (const meeting of course?.slot_meetings || []) {
    const hour = parseMeetingHour(meeting);
    if (hour === null) continue;
    if (hour < 12) bands.add("morning");
    else if (hour < 15) bands.add("afternoon");
    else bands.add("evening");
  }
  if (bands.size) return [...bands];
  for (const label of course?.slot_labels || []) {
    const band = inferTimeBandFromSlot(label);
    if (band) bands.add(band);
  }
  return [...bands];
}

export function formatTimeBand(band) {
  if (band === "morning") return "Morning";
  if (band === "afternoon") return "Afternoon";
  if (band === "evening") return "Evening";
  return band;
}

export function gradeEntries(grades = {}) {
  return Object.keys(grades)
    .sort((a, b) => {
      const ia = GRADE_ORDER.indexOf(a);
      const ib = GRADE_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    })
    .map((grade) => [grade, grades[grade]]);
}

export function goodGradeRatio(grades = {}, total = 0) {
  if (!total) return null;
  const good = ["AA", "AB", "AP", "BB"].reduce((sum, grade) => sum + Number(grades[grade] || 0), 0);
  return good / total;
}

export function gradeTierFromRatio(ratio) {
  if (ratio === null || ratio === undefined) return "unknown";
  if (ratio >= GRADE_TIERS.good.min) return "good";
  if (ratio >= GRADE_TIERS.average.min) return "average";
  return "tough";
}

export function gradeTierLabel(tier) {
  if (tier === "good") return "Good";
  if (tier === "average") return "Average";
  if (tier === "tough") return "Tough";
  return "No data";
}

export function courseGradeStats(course) {
  const available = (course?.historical_offerings || [])
    .filter((offering) => offering.grading?.status === "available")
    .sort((a, b) => {
      if (b.academic_year !== a.academic_year) return b.academic_year - a.academic_year;
      return b.semester - a.semester;
    });

  if (!available.length) {
    return { ratio: null, tier: "unknown", sampleYear: null, total: 0, grades: {} };
  }

  const recent = available.slice(0, 3);
  const ratios = recent
    .map((offering) => {
      const total = offering.grading?.aggregate?.total || 0;
      const grades = offering.grading?.aggregate?.grades || {};
      return { offering, ratio: goodGradeRatio(grades, total), total, grades };
    })
    .filter((item) => item.ratio !== null);

  if (!ratios.length) {
    return { ratio: null, tier: "unknown", sampleYear: null, total: 0, grades: {} };
  }

  const latest = ratios[0];
  return {
    ratio: latest.ratio,
    tier: gradeTierFromRatio(latest.ratio),
    sampleYear: latest.offering.academic_year_label,
    semester: latest.offering.semester,
    total: latest.total,
    grades: latest.grades,
  };
}

/**
 * Confidence-aware recommended sort score.
 * Formula: ratio * min(1, log10(sampleSize + 1) / log10(250))
 * — rewards higher AA–BB% but dampens tiny samples.
 * Display always shows raw ratio + sample size, not this score.
 */
export function recommendedGradeScore(ratio, sampleSize) {
  if (ratio === null || ratio === undefined) return -1;
  const n = Math.max(0, Number(sampleSize) || 0);
  const confidence = Math.min(1, Math.log10(n + 1) / Math.log10(250));
  return ratio * confidence;
}

export function registrationLimit(course) {
  const limits = (course?.registration_limits || [])
    .map((value) => Number(String(value).replace(/[^\d]/g, "")))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (!limits.length) {
    const fromInstances = (course?.current_instances || [])
      .map((item) => Number(item.registration_limit))
      .filter((value) => Number.isFinite(value) && value > 0);
    if (fromInstances.length) return Math.max(...fromInstances);
    return null;
  }
  return Math.max(...limits);
}

export function courseRestrictions(course) {
  return uniq(
    (course?.current_instances || [])
      .map((item) => (item.restrictions || "").trim())
      .filter((value) => value && value !== "View" && value !== "-")
  );
}

export function pct(count, total) {
  if (!total) return 0;
  return Math.max(2, Math.round((Number(count) / Number(total)) * 100));
}

export function offeringKey(offering) {
  return `${offering.academic_year}-${offering.semester}-${offering.instructors_raw || ""}`;
}

export function formatPercent(ratio) {
  if (ratio === null || ratio === undefined) return "—";
  return `${Math.round(ratio * 100)}%`;
}

export function formatGradeSummary(gradeStats) {
  if (!gradeStats?.ratio && gradeStats?.ratio !== 0) return "No grade data";
  const pct = formatPercent(gradeStats.ratio);
  const students = gradeStats.total ? `${gradeStats.total} students` : "sample unknown";
  return `${pct} AA–BB · ${students}`;
}

export function hasSchedule(course) {
  return Boolean(
    (course?.slot_meetings?.length || 0) > 0 ||
      (course?.slot_labels?.length || 0) > 0
  );
}

export function enrichCourse(course) {
  const dsMeta = getDSMinorMeta(course.course_code);
  const deptMeta = getDeptElectiveMeta(course.course_code);
  const gradeStats = courseGradeStats(course);
  const category = categoryInfo(course);

  return {
    ...course,
    normalizedCode: normalizeCourseCode(course.course_code),
    category,
    categoryTone: category.tone,
    isDSMinor: Boolean(dsMeta),
    dsMinorLabel: dsMeta ? DS_MINOR_LABEL : null,
    isDeptElective: Boolean(deptMeta),
    deptElectiveGroup: deptMeta?.group ?? null,
    deptElectiveLabel: deptMeta ? DEPT_ELECTIVE_LABEL : null,
    deptElectiveMeta: deptMeta,
    dsMinorMeta: dsMeta,
    timeBands: courseTimeBands(course),
    gradeStats,
    recommendedScore: recommendedGradeScore(gradeStats.ratio, gradeStats.total),
    regLimit: registrationLimit(course),
    restrictions: courseRestrictions(course),
    deptPrefix: coursePrefix(course.course_code),
    hasSchedule: hasSchedule(course),
    hasGradeData: gradeStats.ratio !== null,
    isRunning: course.isRunning !== false,
  };
}
