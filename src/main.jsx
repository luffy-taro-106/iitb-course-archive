import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BarChart3,
  Bookmark,
  BookOpen,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  Landmark,
  LibraryBig,
  Search,
  Sun,
} from "lucide-react";
import "./styles.css";

const gradeOrder = ["AA", "AB", "AP", "BB", "BC", "CC", "CD", "DD", "FR", "FF", "II", "DX", "NP", "PP", "AU"];

function uniq(values) {
  return [...new Set((values || []).filter(Boolean))];
}

function join(values, fallback = "-") {
  const clean = uniq(values);
  return clean.length ? clean.join(", ") : fallback;
}

function shortText(value, length = 34) {
  if (!value) return "-";
  return value.length > length ? `${value.slice(0, length - 1)}...` : value;
}

function gradeEntries(grades = {}) {
  return Object.keys(grades)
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
  return Math.max(2, Math.round((Number(count) / Number(total)) * 100));
}

function offeringKey(offering) {
  return `${offering.academic_year}-${offering.semester}-${offering.instructors_raw || ""}`;
}

function deptCode(row) {
  if (row.code) return row.code;
  const words = row.name.split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

function firstCurrentInstance(course) {
  return course?.current_instances?.[0] || {};
}

function currentInstructorLines(course) {
  const names = uniq(course?.current_instructors || []);
  return names.length ? names.slice(0, 3) : ["-"];
}

function currentSlotLines(course) {
  const instance = firstCurrentInstance(course);
  const meetings = instance.slot_meetings || course?.slot_meetings || [];
  if (meetings.length) return meetings.slice(0, 3);
  return course?.slot_labels?.length ? course.slot_labels.slice(0, 2) : ["-"];
}

function tableSlotLines(course) {
  return course?.slot_labels?.length ? course.slot_labels.slice(0, 2) : currentSlotLines(course).slice(0, 2);
}

function App() {
  const [data, setData] = useState(null);
  const [department, setDepartment] = useState("Aerospace Engineering");
  const [topSearch, setTopSearch] = useState("");
  const [courseSearch, setCourseSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All Types");
  const [slotFilter, setSlotFilter] = useState("All Slots");
  const [selectedCode, setSelectedCode] = useState("");
  const [selectedOfferingKey, setSelectedOfferingKey] = useState("");

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/ui-data.json`)
      .then((response) => response.json())
      .then((payload) => {
        const defaultDepartment = payload.courses.some((course) => course.department_names.includes("Aerospace Engineering"))
          ? "Aerospace Engineering"
          : "All departments";
        const firstCourse =
          payload.courses.find(
            (course) =>
              course.department_names.includes(defaultDepartment) &&
              course.historical_offerings.some(
                (offering) => offering.grading.status === "available" && (offering.grading.sections || []).length >= 2
              )
          ) ||
          payload.courses.find((course) => course.department_names.includes(defaultDepartment)) ||
          payload.courses[0];
        setData(payload);
        setDepartment(defaultDepartment);
        setSelectedCode(firstCourse?.course_code || "");
      });
  }, []);

  const departmentRows = useMemo(() => {
    if (!data) return [];
    const rows = new Map();
    data.courses.forEach((course) => {
      course.department_names.forEach((name, index) => {
        if (!rows.has(name)) {
          const prefix = course.department_prefixes?.[index] || course.department_prefixes?.[0] || "";
          rows.set(name, { name, code: prefix.split(",")[0] || "", count: 0 });
        }
        rows.get(name).count += 1;
      });
    });
    return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);

  const baseCourses = useMemo(() => {
    if (!data) return [];
    return data.courses
      .filter((course) => department === "All departments" || course.department_names.includes(department))
      .sort((a, b) => a.course_code.localeCompare(b.course_code, undefined, { numeric: true }));
  }, [data, department]);

  const typeOptions = useMemo(() => ["All Types", ...uniq(baseCourses.flatMap((course) => course.course_types || []))], [baseCourses]);
  const slotOptions = useMemo(() => ["All Slots", ...uniq(baseCourses.flatMap((course) => course.slot_labels || []))], [baseCourses]);

  const filteredCourses = useMemo(() => {
    const search = `${topSearch} ${courseSearch}`.trim().toLowerCase();
    return baseCourses
      .filter((course) => typeFilter === "All Types" || course.course_types.includes(typeFilter))
      .filter((course) => slotFilter === "All Slots" || course.slot_labels.includes(slotFilter))
      .filter((course) => {
        if (!search) return true;
        return [
          course.course_code,
          course.course_name,
          ...course.department_names,
          ...course.current_instructors,
          ...course.historical_offerings.flatMap((offering) => offering.instructors || []),
        ]
          .join(" ")
          .toLowerCase()
          .includes(search);
      });
  }, [baseCourses, topSearch, courseSearch, typeFilter, slotFilter]);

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
      const available = offerings.filter((item) => item.grading.status === "available");
      const richestOffering = available.sort((a, b) => {
        const sectionDelta = (b.grading.sections?.length || 0) - (a.grading.sections?.length || 0);
        if (sectionDelta) return sectionDelta;
        if (b.academic_year !== a.academic_year) return b.academic_year - a.academic_year;
        return b.semester - a.semester;
      })[0];
      setSelectedOfferingKey(offeringKey(richestOffering || offerings[0]));
    }
  }, [offerings, selectedOfferingKey]);

  const selectedOffering = offerings.find((item) => offeringKey(item) === selectedOfferingKey) || offerings[0] || null;

  if (!data) {
    return (
      <main className="loading">
        <LibraryBig size={24} />
        <span>Loading archive</span>
      </main>
    );
  }

  return (
    <main className="archive-shell">
      <TopBar data={data} search={topSearch} setSearch={setTopSearch} />
      <section className="archive-grid">
        <DepartmentPane
          rows={departmentRows}
          selected={department}
          setSelected={(value) => {
            setDepartment(value);
            setTypeFilter("All Types");
            setSlotFilter("All Slots");
            setCourseSearch("");
          }}
          total={data.courses.length}
        />
        <CoursePane
          department={department}
          courses={filteredCourses}
          allCount={baseCourses.length}
          selectedCode={selectedCourse?.course_code || ""}
          setSelectedCode={setSelectedCode}
          search={courseSearch}
          setSearch={setCourseSearch}
          typeFilter={typeFilter}
          setTypeFilter={setTypeFilter}
          slotFilter={slotFilter}
          setSlotFilter={setSlotFilter}
          typeOptions={typeOptions}
          slotOptions={slotOptions}
        />
        <DetailPane
          course={selectedCourse}
          offerings={offerings}
          selectedOffering={selectedOffering}
          setSelectedOfferingKey={setSelectedOfferingKey}
        />
      </section>
    </main>
  );
}

function TopBar({ data, search, setSearch }) {
  return (
    <header className="topbar">
      <div className="brand-block">
        <div className="crest">
          <LibraryBig size={25} />
        </div>
        <div>
          <h1>IITB Course Archive</h1>
          <p>ASC Academic Data Explorer</p>
        </div>
      </div>
      <label className="top-search">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search courses, code, instructor..."
        />
        <Search size={15} />
      </label>
      <div className="header-metrics">
        <HeaderMetric label="Departments" value={data.metadata.running_departments_count} />
        <HeaderMetric label="Running Courses" value={data.metadata.running_courses_count} />
        <HeaderMetric label="Course Offerings" value={data.metadata.unique_grading_queries_count} />
        <HeaderMetric label="Sections" value={data.metadata.exports?.grade_sections || 4426} />
      </div>
      <div className="header-icons">
        <button aria-label="Theme"><Sun size={16} /></button>
        <span>SK</span>
      </div>
    </header>
  );
}

function HeaderMetric({ label, value }) {
  return (
    <div className="header-metric">
      <span>{label}</span>
      <strong>{Number(value || 0).toLocaleString("en-IN")}</strong>
    </div>
  );
}

function DepartmentPane({ rows, selected, setSelected, total }) {
  return (
    <aside className="department-pane">
      <h2>Departments</h2>
      <label className="pane-search">
        <Search size={12} />
        <input placeholder="Search departments..." />
      </label>
      <div className="department-list">
        <DepartmentButton row={{ name: "All departments", code: "ALL", count: total }} active={selected === "All departments"} onClick={() => setSelected("All departments")} />
        {rows.map((row) => (
          <DepartmentButton key={row.name} row={row} active={selected === row.name} onClick={() => setSelected(row.name)} />
        ))}
      </div>
      <div className="sidebar-tools">
        <button aria-label="Previous"><ChevronLeft size={17} /></button>
        <button aria-label="Departments"><Landmark size={16} /></button>
        <button aria-label="Courses"><BookOpen size={16} /></button>
        <button aria-label="Statistics"><BarChart3 size={16} /></button>
      </div>
    </aside>
  );
}

function DepartmentButton({ row, active, onClick }) {
  return (
    <button className={`department-button ${active ? "active" : ""}`} onClick={onClick}>
      <span className="dept-code">{deptCode(row)}</span>
      <span className="dept-name">{row.name}</span>
      <strong>{row.count}</strong>
    </button>
  );
}

function CoursePane({
  department,
  courses,
  allCount,
  selectedCode,
  setSelectedCode,
  search,
  setSearch,
  typeFilter,
  setTypeFilter,
  slotFilter,
  setSlotFilter,
  typeOptions,
  slotOptions,
}) {
  const deptSuffix = department === "All departments" ? "" : ` (${deptCode({ name: department })})`;
  return (
    <section className="course-pane">
      <div className="course-pane-title">
        <h2>{department}{deptSuffix}</h2>
        <span>{allCount} running courses</span>
      </div>
      <div className="course-controls">
        <label>
          <Search size={12} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search courses in ${department.slice(0, 18)}...`} />
        </label>
        <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
          {typeOptions.map((option) => <option key={option}>{option}</option>)}
        </select>
        <select value={slotFilter} onChange={(event) => setSlotFilter(event.target.value)}>
          {slotOptions.map((option) => <option key={option}>{option}</option>)}
        </select>
      </div>
      <div className="running-table-wrap">
        <table className="running-table">
          <thead>
            <tr>
              <th>Course Code</th>
              <th>Course Title</th>
              <th>Instructors</th>
              <th>Slot</th>
              <th>Type</th>
              <th>Div.</th>
              <th>Cap</th>
            </tr>
          </thead>
          <tbody>
            {courses.map((course) => (
              <tr
                key={course.course_code}
                className={selectedCode === course.course_code ? "selected" : ""}
                onClick={() => setSelectedCode(course.course_code)}
              >
                <td className="table-code">{course.course_code}</td>
                <td>{shortText(course.course_name, 28)}</td>
                <td>{currentInstructorLines(course).map((name) => <span key={name}>{name}</span>)}</td>
                <td>{tableSlotLines(course).map((line) => <span key={line}>{shortText(line, 12)}</span>)}</td>
                <td>{course.course_types?.[0] || "-"}</td>
                <td>{course.current_instance_count || "-"}</td>
                <td>{course.registration_limits?.[0] || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="course-pagination">
        <span className="page active">1</span>
        <span>2</span>
        <span>3</span>
        <span>4</span>
        <span>...</span>
        <span>{Math.max(4, Math.ceil(courses.length / 12))}</span>
        <em>1-25 of {courses.length}</em>
        <ChevronLeft size={14} />
        <ChevronRight size={14} />
      </div>
    </section>
  );
}

function DetailPane({ course, offerings, selectedOffering, setSelectedOfferingKey }) {
  if (!course) {
    return (
      <section className="detail-pane empty-detail">
        <Building2 size={28} />
        <span>No course selected</span>
      </section>
    );
  }

  const current = firstCurrentInstance(course);
  const availableOfferings = offerings.filter((offering) => offering.grading.status === "available");
  const sections = selectedOffering?.grading?.sections || [];
  const currentYear = course.academic_year_label || "2026-2027";
  const currentSemester = course.semester || 1;

  return (
    <section className="detail-pane">
      <div className="breadcrumb">
        <span>{course.department_names?.[0] || "Department"}</span>
        <ChevronRight size={11} />
        <span>{course.course_code}</span>
      </div>

      <div className="course-card">
        <Bookmark className="bookmark" size={24} fill="currentColor" />
        <h2>{course.course_code} <span>{course.course_name}</span></h2>
        <div className="course-facts">
          <Fact label="Type" value={course.course_types?.[0] || "-"} />
          <Fact label="Credits" value={course.syllabus?.credit || "-"} />
          <Fact label="Running" value="Yes" />
          <Fact label="Division Limit" value={course.registration_limits?.[0] || "-"} />
          <Fact label="Current Sections" value={course.current_instance_count || 1} />
          <Fact label="Content Updated" value={course.syllabus?.content_last_modified_on || "-"} />
        </div>
      </div>

      <section className="current-offering">
        <h3>Current Offering <span>({currentYear}, Semester {currentSemester})</span></h3>
        <div className="current-offering-grid">
          <InfoCell label="Instructors" values={currentInstructorLines(course)} />
          <InfoCell label="Schedule (Slots)" values={currentSlotLines(course)} />
          <InfoCell label="Course Content Category" values={[course.content_categories?.[0] || "-", "Registration Limit", course.registration_limits?.[0] || "-"]} />
        </div>
      </section>

      <section className="historical-section">
        <div className="detail-heading">
          <h3>Historical Offerings</h3>
          <a href={`${import.meta.env.BASE_URL}data/historical_offerings_with_grade_aggregates.csv`} download>
            <Download size={11} /> Export CSV
          </a>
        </div>
        <div className="history-table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Year</th>
                <th>Semester</th>
                <th>Instructors (I / P)</th>
                <th>Sections</th>
                <th>Students</th>
                <th colSpan="10">Overall Grade Distribution</th>
              </tr>
              <tr className="grade-head">
                <th />
                <th />
                <th />
                <th />
                <th />
                {gradeOrder.slice(0, 10).map((grade) => <th key={grade}>{grade}</th>)}
              </tr>
            </thead>
            <tbody>
              {availableOfferings.slice(0, 6).map((offering) => (
                <tr
                  key={offeringKey(offering)}
                  className={selectedOffering && offeringKey(selectedOffering) === offeringKey(offering) ? "selected" : ""}
                  onClick={() => setSelectedOfferingKey(offeringKey(offering))}
                >
                  <td>{offering.academic_year_label}</td>
                  <td>{offering.semester}</td>
                  <td>{join(offering.instructors.slice(0, 2))}</td>
                  <td>{offering.grading.sections?.length || 1}</td>
                  <td>{offering.grading.aggregate?.total || 0}</td>
                  {gradeOrder.slice(0, 10).map((grade) => <td key={grade}>{offering.grading.aggregate?.grades?.[grade] || ""}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section-distribution">
        <h3>
          Section-wise Grade Distribution
          {selectedOffering ? <span> ({selectedOffering.academic_year_label}, Semester {selectedOffering.semester})</span> : null}
        </h3>
        <div className="section-cards">
          {(sections.length ? sections : [{ label: "Overall", total: selectedOffering?.grading?.aggregate?.total || 0, grades: selectedOffering?.grading?.aggregate?.grades || {} }])
            .slice(0, 4)
            .map((section) => <SectionCard key={`${section.label}-${section.total}`} section={section} />)}
        </div>
        <p className="note">Note: Percentages may not sum to 100 due to rounding.</p>
      </section>
    </section>
  );
}

function Fact({ label, value }) {
  return (
    <div className="fact">
      <span>{label}</span>
      <strong>{value || "-"}</strong>
    </div>
  );
}

function InfoCell({ label, values }) {
  return (
    <div className="info-cell">
      <strong>{label}</strong>
      {values.map((value, index) => <span key={`${value}-${index}`}>{value}</span>)}
    </div>
  );
}

function SectionCard({ section }) {
  const grades = gradeEntries(section.grades || {}).slice(0, 9);
  return (
    <article className="section-card">
      <h4>{section.label || "Overall"}</h4>
      <p>Students: {section.total || 0}</p>
      <div className="mini-bars">
        {grades.map(([grade, count]) => (
          <div className="mini-bar" key={grade}>
            <span>{grade}</span>
            <div><i style={{ width: `${pct(count, section.total)}%` }} /></div>
            <strong>{count}</strong>
          </div>
        ))}
      </div>
    </article>
  );
}

createRoot(document.getElementById("root")).render(<App />);
