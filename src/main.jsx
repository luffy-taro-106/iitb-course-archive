import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  ChevronRight,
  Clock3,
  Download,
  GraduationCap,
  Landmark,
  Layers3,
  LibraryBig,
  Search,
  UserRound,
} from "lucide-react";
import "./styles.css";

const gradeOrder = [
  "AA",
  "AB",
  "AP",
  "BB",
  "BC",
  "CC",
  "CD",
  "DD",
  "FR",
  "FF",
  "II",
  "DX",
  "NP",
  "PP",
  "AU",
];

const downloads = [
  ["running_courses_2026_1.csv", "Running courses"],
  ["historical_offerings_with_grade_aggregates.csv", "History + grades"],
  ["grade_sections.csv", "Section grades"],
  ["asc_course_grades_2026_1.json", "Full JSON"],
];

function uniq(values) {
  return [...new Set((values || []).filter(Boolean))];
}

function join(values, fallback = "Not listed") {
  const clean = uniq(values);
  return clean.length ? clean.join("; ") : fallback;
}

function gradeEntries(grades = {}) {
  const keys = Object.keys(grades);
  return keys
    .sort((a, b) => {
      const ia = gradeOrder.indexOf(a);
      const ib = gradeOrder.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    })
    .map((grade) => [grade, grades[grade]]);
}

function pct(count, total) {
  if (!total) return 0;
  return Math.max(1, Math.round((Number(count) / Number(total)) * 100));
}

function offeringKey(offering) {
  return `${offering.academic_year}-${offering.semester}-${offering.instructors_raw || ""}`;
}

function App() {
  const [data, setData] = useState(null);
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("All departments");
  const [selectedCode, setSelectedCode] = useState("");
  const [selectedOfferingKey, setSelectedOfferingKey] = useState("");

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/ui-data.json`)
      .then((response) => response.json())
      .then((payload) => {
        setData(payload);
        setSelectedCode(payload.courses?.[0]?.course_code || "");
      });
  }, []);

  const departmentRows = useMemo(() => {
    if (!data) return [];
    const map = new Map();
    data.courses.forEach((course) => {
      course.department_names.forEach((name) => {
        if (!map.has(name)) {
          map.set(name, { name, count: 0, graded: 0 });
        }
        const row = map.get(name);
        row.count += 1;
        if (course.historical_offerings.some((o) => o.grading.status === "available")) row.graded += 1;
      });
    });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);

  const filteredCourses = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    return data.courses
      .filter((course) => department === "All departments" || course.department_names.includes(department))
      .filter((course) => {
        if (!needle) return true;
        const haystack = [
          course.course_code,
          course.course_name,
          ...course.department_names,
          ...course.current_instructors,
          ...course.historical_offerings.flatMap((offering) => offering.instructors || []),
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(needle);
      })
      .sort((a, b) => a.course_code.localeCompare(b.course_code, undefined, { numeric: true }));
  }, [data, department, query]);

  useEffect(() => {
    if (!filteredCourses.length) {
      setSelectedCode("");
      return;
    }
    if (!filteredCourses.some((course) => course.course_code === selectedCode)) {
      setSelectedCode(filteredCourses[0].course_code);
    }
  }, [filteredCourses, selectedCode]);

  const selectedCourse = filteredCourses.find((course) => course.course_code === selectedCode) || filteredCourses[0];

  const offerings = useMemo(() => {
    return [...(selectedCourse?.historical_offerings || [])].sort((a, b) => {
      if (b.academic_year !== a.academic_year) return b.academic_year - a.academic_year;
      return b.semester - a.semester;
    });
  }, [selectedCourse]);

  useEffect(() => {
    if (!offerings.length) {
      setSelectedOfferingKey("");
      return;
    }
    if (!offerings.some((item) => offeringKey(item) === selectedOfferingKey)) {
      setSelectedOfferingKey(offeringKey(offerings.find((item) => item.grading.status === "available") || offerings[0]));
    }
  }, [offerings, selectedOfferingKey]);

  const selectedOffering =
    offerings.find((item) => offeringKey(item) === selectedOfferingKey) || offerings[0] || null;

  if (!data) {
    return (
      <main className="loading">
        <Landmark size={30} />
        <span>Loading archive</span>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <TopBar data={data} query={query} setQuery={setQuery} />
      <section className="workspace">
        <DepartmentRail
          rows={departmentRows}
          selected={department}
          setSelected={setDepartment}
          total={data.courses.length}
        />
        <CourseList
          courses={filteredCourses}
          selectedCode={selectedCourse?.course_code || ""}
          setSelectedCode={setSelectedCode}
          department={department}
        />
        <CourseDetail course={selectedCourse} offerings={offerings} selectedOffering={selectedOffering} setSelectedOfferingKey={setSelectedOfferingKey} />
      </section>
    </main>
  );
}

function TopBar({ data, query, setQuery }) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark">
          <LibraryBig size={23} />
        </div>
        <div>
          <h1>IITB Course Archive</h1>
          <p>{data.metadata.running_year_label} {data.metadata.running_semester_name}</p>
        </div>
      </div>
      <label className="searchbox">
        <Search size={18} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search course, professor, department"
        />
      </label>
      <div className="top-metrics" aria-label="archive summary">
        <Metric value={data.metadata.running_courses_count} label="courses" />
        <Metric value={data.metadata.queried_grading_count} label="grade queries" />
        <Metric value={data.metadata.matched_running_courses_count} label="matched" />
      </div>
      <div className="download-menu">
        {downloads.map(([file, label]) => (
          <a key={file} href={`${import.meta.env.BASE_URL}data/${file}`} download>
            <Download size={15} />
            <span>{label}</span>
          </a>
        ))}
      </div>
    </header>
  );
}

function Metric({ value, label }) {
  return (
    <div className="metric">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function DepartmentRail({ rows, selected, setSelected, total }) {
  return (
    <aside className="department-rail">
      <div className="rail-heading">
        <Landmark size={18} />
        <span>Departments</span>
      </div>
      <button
        className={`department-row ${selected === "All departments" ? "active" : ""}`}
        onClick={() => setSelected("All departments")}
      >
        <span>All departments</span>
        <strong>{total}</strong>
      </button>
      <div className="department-list">
        {rows.map((row) => (
          <button
            key={row.name}
            className={`department-row ${selected === row.name ? "active" : ""}`}
            onClick={() => setSelected(row.name)}
          >
            <span>{row.name}</span>
            <strong>{row.count}</strong>
          </button>
        ))}
      </div>
    </aside>
  );
}

function CourseList({ courses, selectedCode, setSelectedCode, department }) {
  return (
    <section className="course-list-panel">
      <div className="panel-title">
        <div>
          <h2>{department}</h2>
          <p>{courses.length} running courses</p>
        </div>
        <BookOpen size={20} />
      </div>
      <div className="course-table" role="list">
        {courses.map((course) => (
          <button
            key={course.course_code}
            className={`course-row ${selectedCode === course.course_code ? "active" : ""}`}
            onClick={() => setSelectedCode(course.course_code)}
            role="listitem"
          >
            <span className="course-code">{course.course_code}</span>
            <span className="course-copy">
              <strong>{course.course_name}</strong>
              <small>{join(course.current_instructors.slice(0, 3))}</small>
            </span>
            <span className="course-meta">
              <em>{course.historical_offerings.length}</em>
              <ChevronRight size={16} />
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function CourseDetail({ course, offerings, selectedOffering, setSelectedOfferingKey }) {
  if (!course) {
    return (
      <section className="detail-panel empty-panel">
        <GraduationCap size={28} />
        <span>No courses found</span>
      </section>
    );
  }

  return (
    <section className="detail-panel">
      <div className="course-head">
        <div>
          <span className="code-kicker">{course.course_code}</span>
          <h2>{course.course_name}</h2>
          <p>{join(course.department_names)}</p>
        </div>
        <span className={`match-pill ${course.syllabus_matched ? "matched" : ""}`}>
          {course.syllabus_matched ? "history matched" : "history missing"}
        </span>
      </div>

      <div className="current-grid">
        <InfoBlock icon={<UserRound size={16} />} label="Current instructors" value={join(course.current_instructors)} />
        <InfoBlock icon={<Clock3 size={16} />} label="Slot" value={join(course.slot_labels, "Slot not listed")} />
        <InfoBlock icon={<Layers3 size={16} />} label="Instances" value={`${course.current_instance_count} current row${course.current_instance_count === 1 ? "" : "s"}`} />
      </div>

      <div className="history-layout">
        <div className="offerings">
          <div className="section-title">
            <h3>Historical Runs</h3>
            <span>{offerings.length}</span>
          </div>
          {offerings.map((offering) => (
            <button
              key={offeringKey(offering)}
              className={`offering-row ${selectedOffering && offeringKey(offering) === offeringKey(selectedOffering) ? "active" : ""}`}
              onClick={() => setSelectedOfferingKey(offeringKey(offering))}
            >
              <span>
                <strong>{offering.academic_year_label}</strong>
                <small>{offering.semester_name}</small>
              </span>
              <em className={offering.grading.status}>{offering.grading.status.replace("_", " ")}</em>
            </button>
          ))}
        </div>
        <OfferingDetail offering={selectedOffering} />
      </div>
    </section>
  );
}

function InfoBlock({ icon, label, value }) {
  return (
    <div className="info-block">
      <span className="info-icon">{icon}</span>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

function OfferingDetail({ offering }) {
  if (!offering) {
    return (
      <div className="offering-detail">
        <span className="blank-state">No historical data</span>
      </div>
    );
  }

  const grading = offering.grading || {};
  const aggregate = grading.aggregate || { total: 0, grades: {} };
  const sections = grading.sections || [];

  return (
    <div className="offering-detail">
      <div className="offering-head">
        <div>
          <h3>{offering.academic_year_label} · {offering.semester_name}</h3>
          <p>{join(offering.instructors, "Professor not listed")}</p>
        </div>
        <strong>{aggregate.total || 0}</strong>
      </div>

      {grading.status === "available" ? (
        <>
          <GradeBars grades={aggregate.grades} total={aggregate.total} />
          <div className="section-title compact">
            <h3>Sections</h3>
            <span>{sections.length || 1}</span>
          </div>
          <div className="section-grid">
            {sections.map((section) => (
              <SectionCard key={`${section.label}-${section.total}`} section={section} />
            ))}
          </div>
        </>
      ) : (
        <div className="status-note">
          <strong>{grading.status?.replace("_", " ") || "unavailable"}</strong>
          <span>{grading.message || "No grading table was returned by ASC."}</span>
        </div>
      )}
    </div>
  );
}

function GradeBars({ grades, total }) {
  return (
    <div className="grade-bars">
      {gradeEntries(grades).map(([grade, count]) => (
        <div className="grade-line" key={grade}>
          <span>{grade}</span>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${pct(count, total)}%` }} />
          </div>
          <strong>{count}</strong>
        </div>
      ))}
    </div>
  );
}

function SectionCard({ section }) {
  return (
    <article className="section-card">
      <header>
        <strong>{section.label || "Overall"}</strong>
        <span>{section.total}</span>
      </header>
      <GradeBars grades={section.grades} total={section.total} />
    </article>
  );
}

createRoot(document.getElementById("root")).render(<App />);
