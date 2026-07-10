import React from "react";
import { Plus, Check } from "lucide-react";
import { CourseBadges, GradeLine, SlotLine } from "./CourseBadges.jsx";
import { join, shortText } from "../utils/courseCode.js";

export function CourseRow({
  course,
  selected,
  onSelect,
  onAddTimetable,
  inTimetable,
  showAdd = true,
}) {
  if (!course) return null;

  return (
    <article
      className={`course-row ${selected ? "selected" : ""}`}
      onClick={() => onSelect?.(course.course_code)}
      onKeyDown={(e) => e.key === "Enter" && onSelect?.(course.course_code)}
      role="button"
      tabIndex={0}
    >
      <div className="course-row-main">
        <div className="course-row-head">
          <span className="course-code">{course.course_code}</span>
          <span className="course-name">{course.course_name}</span>
        </div>
        <CourseBadges course={course} compact />
        <div className="course-row-meta">
          <GradeLine stats={course.gradeStats} />
          <SlotLine course={course} />
          <span className="meta-item">Limit: {course.regLimit ?? "—"}</span>
          <span className="meta-item">{shortText(join(course.current_instructors), 28)}</span>
        </div>
      </div>
      {showAdd && (
        <button
          type="button"
          className={`tt-btn ${inTimetable ? "added" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onAddTimetable?.(course);
          }}
          title={inTimetable ? "In timetable" : "Add to timetable"}
        >
          {inTimetable ? <Check size={14} /> : <Plus size={14} />}
          {inTimetable ? "Added" : "Add"}
        </button>
      )}
    </article>
  );
}

export function CourseList({
  courses,
  selectedCode,
  onSelect,
  onAddTimetable,
  isInTimetable,
  emptyMessage = "No courses match your filters.",
}) {
  if (!courses.length) {
    return <p className="empty-list">{emptyMessage}</p>;
  }

  return (
    <div className="course-list">
      {courses.map((course) => (
        <CourseRow
          key={course.course_code}
          course={course}
          selected={selectedCode === course.course_code}
          onSelect={onSelect}
          onAddTimetable={onAddTimetable}
          inTimetable={isInTimetable?.(course.course_code)}
        />
      ))}
    </div>
  );
}
