import React from "react";
import { deptFullName } from "../utils/courseEnrichment.js";
import { formatPercent, gradeTierLabel } from "../utils/courseEnrichment.js";

export function CourseBadges({ course, compact = false }) {
  if (!course) return null;

  return (
    <div className={`course-badges ${compact ? "compact" : ""}`}>
      {course.category?.short && course.category.short !== "Other" && (
        <span className={`badge cat-${course.category.tone}`}>{course.category.short}</span>
      )}
      {course.isDSMinor && <span className="badge elig-ds">DS Minor</span>}
      {course.isDeptElective && <span className="badge elig-dept">Dept Elective</span>}
      {course.gradeStats?.tier && course.gradeStats.tier !== "unknown" && (
        <span className={`badge grade-${course.gradeStats.tier}`} title="Grade tier">
          {gradeTierLabel(course.gradeStats.tier)}
        </span>
      )}
      {!compact && course.timeBands?.map((band) => (
        <span key={band} className="badge time">
          {band === "morning" ? "Morning" : band === "afternoon" ? "Afternoon" : "Evening"}
        </span>
      ))}
      {course.deptPrefix && (
        <span className="badge dept" title={deptFullName(course.deptPrefix)}>
          {course.deptPrefix}
        </span>
      )}
    </div>
  );
}

export function GradeLine({ stats }) {
  if (!stats?.ratio && stats?.ratio !== 0) {
    return <span className="grade-line muted">No grade data</span>;
  }
  return (
    <span className={`grade-line ${stats.tier}`} title={stats.sampleYear ? `From ${stats.sampleYear}` : ""}>
      {formatPercent(stats.ratio)} AA–BB
      {stats.total ? ` · ${stats.total} students` : ""}
    </span>
  );
}

export function SlotLine({ course }) {
  const labels = course?.slot_labels || [];
  if (!labels.length) return <span className="slot-line muted">Schedule unavailable</span>;
  return <span className="slot-line">Slot: {labels.join(", ")}</span>;
}
