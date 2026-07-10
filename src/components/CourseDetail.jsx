import React, { useEffect, useMemo, useState } from "react";
import { Download, Plus, Check } from "lucide-react";
import { GRADE_ORDER } from "../constants.js";
import { CourseBadges } from "./CourseBadges.jsx";
import { join } from "../utils/courseCode.js";
import {
  categoryInfo,
  courseGradeStats,
  deptFullName,
  formatPercent,
  formatTimeBand,
  formatGradeSummary,
  gradeEntries,
  offeringKey,
  pct,
  registrationLimit,
} from "../utils/courseEnrichment.js";

export function CourseDetail({
  course,
  onAddTimetable,
  inTimetable,
}) {
  const [selectedOfferingKey, setSelectedOfferingKey] = useState("");

  const offerings = useMemo(() => {
    return [...(course?.historical_offerings || [])].sort((a, b) => {
      if (b.academic_year !== a.academic_year) return b.academic_year - a.academic_year;
      return b.semester - a.semester;
    });
  }, [course]);

  useEffect(() => {
    if (!offerings.length) {
      setSelectedOfferingKey("");
      return;
    }
    if (!offerings.some((o) => offeringKey(o) === selectedOfferingKey)) {
      const preferred = offerings.find((o) => o.grading?.status === "available") || offerings[0];
      setSelectedOfferingKey(offeringKey(preferred));
    }
  }, [offerings, selectedOfferingKey]);

  if (!course) {
    return (
      <aside className="detail-panel">
        <p className="detail-empty">Select a course to view details</p>
      </aside>
    );
  }

  const stats = course.gradeStats || courseGradeStats(course);
  const category = course.category || categoryInfo(course);
  const regLimit = course.regLimit ?? registrationLimit(course);
  const available = offerings.filter((o) => o.grading?.status === "available");
  const selectedOffering = offerings.find((o) => offeringKey(o) === selectedOfferingKey) || offerings[0] || null;
  const sections = selectedOffering?.grading?.sections || [];
  const instances = course.current_instances || [];
  const slotText =
    instances.flatMap((i) => i.slot_meetings || []).join("; ") ||
    course.slot_meetings?.join("; ") ||
    course.slot_labels?.join(", ") ||
    "Schedule unavailable";

  return (
    <aside className="detail-panel">
      <div className="detail-actions">
        <button
          type="button"
          className={`tt-btn detail-tt ${inTimetable ? "added" : ""}`}
          onClick={() => onAddTimetable?.(course)}
        >
          {inTimetable ? <Check size={14} /> : <Plus size={14} />}
          {inTimetable ? "In timetable" : "Add to timetable"}
        </button>
      </div>

      <h2 className="detail-code">{course.course_code}</h2>
      <p className="detail-title">{course.course_name}</p>
      <p className="detail-sub">
        {deptFullName(course.deptPrefix)} ({course.deptPrefix}) · {category.full}
      </p>

      <CourseBadges course={course} />

      <p className="detail-grade-summary">{formatGradeSummary(stats)}</p>

      <div className="detail-stats">
        <div>
          <label>Credits</label>
          <strong>{course.syllabus?.credit || "—"}</strong>
        </div>
        <div className="highlight">
          <label>Reg. Limit</label>
          <strong>{regLimit ?? "—"}</strong>
        </div>
        <div>
          <label>Grade (AA–BB)</label>
          <strong className={`grade ${stats.tier}`}>{formatPercent(stats.ratio)}</strong>
        </div>
        <div>
          <label>Time</label>
          <strong>{course.timeBands?.map(formatTimeBand).join(", ") || "—"}</strong>
        </div>
      </div>

      <div className="detail-info">
        <h4>Current Offering</h4>
        <p><b>Instructors:</b> {join(course.current_instructors)}</p>
        <p><b>Schedule:</b> {slotText}</p>
        <p><b>Type:</b> {join(course.course_types)}</p>
        <p>
          <b>Prerequisites:</b>{" "}
          {course.restrictions?.length ? join(course.restrictions) : "Not listed on ASC"}
        </p>
        {course.deptElectiveGroup && (
          <p><b>Dept elective group:</b> {course.deptElectiveGroup}</p>
        )}
      </div>

      <div className="detail-info">
        <div className="detail-info-head">
          <h4>Grade History</h4>
          <a
            href={`${import.meta.env.BASE_URL}data/historical_offerings_with_grade_aggregates.csv`}
            download
          >
            <Download size={12} />
            CSV
          </a>
        </div>
        <div className="history-scroll">
          <table className="history-table">
            <thead>
              <tr>
                <th>Year</th>
                <th>Sem</th>
                <th>Students</th>
                <th>AA–BB%</th>
                {GRADE_ORDER.slice(0, 5).map((g) => (
                  <th key={g}>{g}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {available.slice(0, 6).map((offering) => {
                const total = offering.grading?.aggregate?.total || 0;
                const grades = offering.grading?.aggregate?.grades || {};
                const ratio =
                  ["AA", "AB", "AP", "BB"].reduce((s, g) => s + Number(grades[g] || 0), 0) / (total || 1);
                return (
                  <tr
                    key={offeringKey(offering)}
                    className={
                      selectedOffering && offeringKey(selectedOffering) === offeringKey(offering)
                        ? "selected"
                        : ""
                    }
                    onClick={() => setSelectedOfferingKey(offeringKey(offering))}
                  >
                    <td>{offering.academic_year_label}</td>
                    <td>{offering.semester}</td>
                    <td>{total}</td>
                    <td>{Math.round(ratio * 100)}%</td>
                    {GRADE_ORDER.slice(0, 5).map((g) => (
                      <td key={g}>{grades[g] || ""}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {sections.length > 0 && (
        <div className="detail-info">
          <h4>
            Section Grades{" "}
            {selectedOffering ? `(${selectedOffering.academic_year_label})` : ""}
          </h4>
          <div className="section-grid">
            {sections.slice(0, 4).map((section) => (
              <div key={section.label} className="section-card">
                <strong>{section.label}</strong>
                <span>{section.total} students</span>
                {gradeEntries(section.grades)
                  .slice(0, 5)
                  .map(([grade, number]) => (
                    <div key={grade} className="bar-line">
                      <span>{grade}</span>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{ width: `${pct(number, section.total)}%` }}
                        />
                      </div>
                      <span>{number}</span>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
