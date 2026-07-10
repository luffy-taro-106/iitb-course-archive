import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { DAY_ORDER, groupMeetingsByDay, parseCourseMeetings } from "../utils/schedule.js";

const HOURS = Array.from({ length: 12 }, (_, i) => 8 + i);

function formatTime(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function DesktopGrid({ courses, onRemove }) {
  const allMeetings = courses.flatMap((c) =>
    parseCourseMeetings(c).map((m) => ({ ...m, course: c }))
  );

  return (
    <div className="tt-grid-wrap">
      <div className="tt-grid">
        <div className="tt-grid-corner" />
        {DAY_ORDER.slice(0, 5).map((day) => (
          <div key={day} className="tt-grid-day-head">{day}</div>
        ))}
        {HOURS.map((hour) => (
          <React.Fragment key={hour}>
            <div className="tt-grid-hour">{hour}:00</div>
            {DAY_ORDER.slice(0, 5).map((day) => {
              const cellMeetings = allMeetings.filter(
                (m) => m.day === day && m.startMinutes >= hour * 60 && m.startMinutes < (hour + 1) * 60
              );
              return (
                <div key={`${day}-${hour}`} className="tt-grid-cell">
                  {cellMeetings.map((m) => (
                    <div key={m.raw} className="tt-block" title={m.course.course_name}>
                      <strong>{m.course.course_code}</strong>
                      <span>{formatTime(m.startMinutes)}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <ul className="tt-course-list">
        {courses.map((c) => (
          <li key={c.course_code}>
            <span>{c.course_code} — {c.course_name}</span>
            <button type="button" onClick={() => onRemove(c.course_code)} aria-label="Remove">
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MobileAgenda({ courses, onRemove }) {
  const [activeDay, setActiveDay] = useState("Mon");

  return (
    <div className="tt-mobile">
      <div className="tt-day-tabs">
        {DAY_ORDER.slice(0, 5).map((day) => (
          <button
            key={day}
            type="button"
            className={activeDay === day ? "active" : ""}
            onClick={() => setActiveDay(day)}
          >
            {day}
          </button>
        ))}
      </div>
      <div className="tt-agenda">
        {courses.length === 0 && <p className="empty-list">No courses in your timetable yet.</p>}
        {courses.map((course) => {
          const byDay = groupMeetingsByDay(parseCourseMeetings(course));
          const meetings = byDay.get(activeDay) || [];
          if (!meetings.length) return null;
          return (
            <div key={course.course_code} className="tt-agenda-item">
              <div className="tt-agenda-head">
                <strong>{course.course_code}</strong>
                <button type="button" onClick={() => onRemove(course.course_code)}>
                  <Trash2 size={14} />
                </button>
              </div>
              <p>{course.course_name}</p>
              {meetings.map((m) => (
                <p key={m.raw} className="tt-agenda-time">
                  {formatTime(m.startMinutes)} – {formatTime(m.endMinutes)} · {m.venue}
                </p>
              ))}
            </div>
          );
        })}
        {courses.some((c) => !parseCourseMeetings(c).length) && (
          <div className="tt-unscheduled">
            <h4>Schedule unavailable</h4>
            <ul>
              {courses
                .filter((c) => !parseCourseMeetings(c).length)
                .map((c) => (
                  <li key={c.course_code}>
                    {c.course_code}
                    <button type="button" onClick={() => onRemove(c.course_code)}>
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export function TimetableView({ courses, onRemove, search, onSearch, searchResults, onAddFromSearch }) {
  return (
    <div className="timetable-view">
      <div className="tt-search">
        <input
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search courses to add…"
        />
        {searchResults?.length > 0 && (
          <ul className="tt-search-results">
            {searchResults.slice(0, 8).map((c) => (
              <li key={c.course_code}>
                <button type="button" onClick={() => onAddFromSearch(c)}>
                  {c.course_code} — {c.course_name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="tt-desktop-only">
        <DesktopGrid courses={courses} onRemove={onRemove} />
      </div>
      <div className="tt-mobile-only">
        <MobileAgenda courses={courses} onRemove={onRemove} />
      </div>
    </div>
  );
}
