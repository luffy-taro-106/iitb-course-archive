import { recommendedGradeScore } from "./courseEnrichment.js";

export const VIEWS = {
  browse: "browse",
  grading: "grading",
  dsMinor: "dsMinor",
  deptElective: "deptElective",
  timetable: "timetable",
};

export const DEFAULT_FILTERS = {
  search: "",
  department: "All departments",
  category: "all",
  dsMinor: false,
  deptElective: false,
  gradeTier: "all",
  timeBand: "all",
  courseType: "all",
  hasSchedule: false,
  hasGradeData: false,
  runningOnly: true,
  showAllEligible: false,
};

export const SORT_OPTIONS = {
  recommended: "Recommended",
  grade: "AA–BB %",
  sample: "Sample size",
  code: "Course code",
  name: "Course name",
  department: "Department",
  regLimit: "Registration limit",
  morning: "Morning first",
};

function matchesSearch(course, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  const haystack = [
    course.course_code,
    course.course_name,
    ...(course.department_names || []),
    ...(course.current_instructors || []),
    course.deptPrefix,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

function matchesDepartment(course, department) {
  if (department === "All departments") return true;
  return (course.department_names || []).includes(department);
}

function matchesCategory(course, category) {
  if (category === "all") return true;
  return course.category?.tone === category;
}

function matchesGradeTier(course, tier) {
  if (tier === "all") return true;
  if (tier === "none") return !course.hasGradeData;
  return course.gradeStats?.tier === tier;
}

function matchesTimeBand(course, band) {
  if (band === "all") return true;
  return (course.timeBands || []).includes(band);
}

function matchesCourseType(course, type) {
  if (type === "all") return true;
  return (course.course_types || []).some((t) =>
    t.toLowerCase().includes(type.toLowerCase())
  );
}

export function applyFilters(courses, filters, view = VIEWS.browse) {
  let list = [...courses];

  if (view === VIEWS.grading) {
    list = list.filter((c) => c.hasGradeData);
  } else if (view === VIEWS.dsMinor) {
    list = list.filter((c) => c.isDSMinor);
    if (!filters.showAllEligible) {
      list = list.filter((c) => c.isRunning);
    }
  } else if (view === VIEWS.deptElective) {
    list = list.filter((c) => c.isDeptElective);
    if (!filters.showAllEligible) {
      list = list.filter((c) => c.isRunning);
    }
  } else if (view === VIEWS.browse) {
    if (filters.runningOnly) {
      list = list.filter((c) => c.isRunning);
    }
  }

  if (filters.dsMinor) list = list.filter((c) => c.isDSMinor);
  if (filters.deptElective) list = list.filter((c) => c.isDeptElective);
  if (filters.hasSchedule) list = list.filter((c) => c.hasSchedule);
  if (filters.hasGradeData) list = list.filter((c) => c.hasGradeData);

  list = list.filter(
    (c) =>
      matchesSearch(c, filters.search) &&
      matchesDepartment(c, filters.department) &&
      matchesCategory(c, filters.category) &&
      matchesGradeTier(c, filters.gradeTier) &&
      matchesTimeBand(c, filters.timeBand) &&
      matchesCourseType(c, filters.courseType)
  );

  return list;
}

function morningScore(course) {
  const bands = course.timeBands || [];
  if (bands.includes("morning")) return 0;
  if (bands.includes("afternoon")) return 1;
  if (bands.includes("evening")) return 2;
  return 3;
}

export function sortCourses(courses, sortBy) {
  const list = [...courses];

  const gradeFirst = (a, b) => {
    if (a.hasGradeData !== b.hasGradeData) return a.hasGradeData ? -1 : 1;
    return 0;
  };

  list.sort((a, b) => {
    switch (sortBy) {
      case "recommended": {
        const gf = gradeFirst(a, b);
        if (gf) return gf;
        const sa = recommendedGradeScore(a.gradeStats?.ratio, a.gradeStats?.total);
        const sb = recommendedGradeScore(b.gradeStats?.ratio, b.gradeStats?.total);
        if (sb !== sa) return sb - sa;
        if ((b.gradeStats?.total || 0) !== (a.gradeStats?.total || 0)) {
          return (b.gradeStats?.total || 0) - (a.gradeStats?.total || 0);
        }
        return a.normalizedCode.localeCompare(b.normalizedCode);
      }
      case "grade": {
        const gf = gradeFirst(a, b);
        if (gf) return gf;
        const diff = (b.gradeStats?.ratio || 0) - (a.gradeStats?.ratio || 0);
        if (diff !== 0) return diff;
        return (b.gradeStats?.total || 0) - (a.gradeStats?.total || 0);
      }
      case "sample": {
        const gf = gradeFirst(a, b);
        if (gf) return gf;
        const diff = (b.gradeStats?.total || 0) - (a.gradeStats?.total || 0);
        if (diff !== 0) return diff;
        return (b.gradeStats?.ratio || 0) - (a.gradeStats?.ratio || 0);
      }
      case "name":
        return (a.course_name || "").localeCompare(b.course_name || "");
      case "department":
        return (a.department_names?.[0] || "").localeCompare(b.department_names?.[0] || "");
      case "regLimit":
        return (b.regLimit || 0) - (a.regLimit || 0);
      case "morning": {
        const diff = morningScore(a) - morningScore(b);
        if (diff !== 0) return diff;
        return a.normalizedCode.localeCompare(b.normalizedCode);
      }
      case "code":
      default:
        return a.normalizedCode.localeCompare(b.normalizedCode);
    }
  });

  return list;
}

export function defaultSortForView(view) {
  if (view === VIEWS.grading || view === VIEWS.browse) return "recommended";
  return "code";
}

export function activeFilterChips(filters) {
  const chips = [];
  if (filters.search) chips.push({ key: "search", label: `Search: ${filters.search}` });
  if (filters.department !== "All departments") {
    chips.push({ key: "department", label: filters.department });
  }
  if (filters.category !== "all") {
    chips.push({ key: "category", label: filters.category.toUpperCase() });
  }
  if (filters.dsMinor) chips.push({ key: "dsMinor", label: "DS Minor" });
  if (filters.deptElective) chips.push({ key: "deptElective", label: "Dept Elective" });
  if (filters.gradeTier !== "all") {
    const labels = { good: "Good", average: "Average", tough: "Tough", none: "No grade data" };
    chips.push({ key: "gradeTier", label: labels[filters.gradeTier] || filters.gradeTier });
  }
  if (filters.timeBand !== "all") chips.push({ key: "timeBand", label: filters.timeBand });
  if (filters.courseType !== "all") chips.push({ key: "courseType", label: filters.courseType });
  if (filters.hasSchedule) chips.push({ key: "hasSchedule", label: "Has schedule" });
  if (filters.hasGradeData) chips.push({ key: "hasGradeData", label: "Has grades" });
  if (!filters.runningOnly && filters.showAllEligible) {
    chips.push({ key: "showAllEligible", label: "Including not running" });
  }
  return chips;
}

export function computeCounts(allCourses, filteredCourses) {
  const running = allCourses.filter((c) => c.isRunning);
  return {
    running: running.length,
    dsMinorRunning: running.filter((c) => c.isDSMinor).length,
    deptElectiveRunning: running.filter((c) => c.isDeptElective).length,
    gradingRunning: running.filter((c) => c.hasGradeData).length,
    filtered: filteredCourses.length,
  };
}
