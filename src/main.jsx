import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  GraduationCap,
  LibraryBig,
  Search,
  Star,
  X,
} from "lucide-react";
import { GRADE_ORDER, MY_ELECTIVES, PAGE_SIZE } from "./constants.js";
import {
  categoryInfo,
  courseGradeStats,
  deptFullName,
  enrichCourse,
  formatPercent,
  formatTimeBand,
  getElectiveMeta,
  gradeEntries,
  join,
  offeringKey,
  pct,
  registrationLimit,
  shortText,
  uniq,
} from "./courseUtils.js";
import "./styles.css";

const DEFAULT_FILTERS = {
  gradeTier: "all",
  timeBand: "all",
  category: "all",
  courseType: "all",
  sortBy: "elective-index",
};

function App() {
  const [data, setData] = useState(null);
  const [viewMode, setViewMode] = useState("electives");
  const [department, setDepartment] = useState("All departments");
  const [deptSearch, setDeptSearch] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [selectedCode, setSelectedCode] = useState("");
  const [selectedOfferingKey, setSelectedOfferingKey] = useState("");
  const [page, setPage] = useState(1);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const dataUrl = `${import.meta.env.BASE_URL}data/ui-data.json`;

    fetch(dataUrl)
      .then((response) => {
        if (!response.ok) {
          throw new Error(
            `Failed to load course data: ${response.status} ${response.statusText}`
          );
        }

        return response.json();
      })
      .then((payload) => {
        if (!payload || !Array.isArray(payload.courses)) {
          throw new Error("Invalid course data format.");
        }

        setData(payload);

        const electives = payload.courses
          .map(enrichCourse)
          .filter((course) => course.isDeptElective);

        setSelectedCode(
          electives[0]?.course_code ||
            payload.courses[0]?.course_code ||
            ""
        );
      })
      .catch((error) => {
        console.error("Failed to load data:", error);
        setLoadError(error.message || "Failed to load course data.");
      });
  }, []);

  const enrichedCourses = useMemo(
    () => (data?.courses || []).map(enrichCourse),
    [data]
  );

  const runningElectives = useMemo(
    () => enrichedCourses.filter((course) => course.isDeptElective),
    [enrichedCourses]
  );

  const departmentRows = useMemo(() => {
    const source =
      viewMode === "electives" ? runningElectives : enrichedCourses;

    const rows = new Map();

    source.forEach((course) => {
      course.department_names.forEach((name, index) => {
        if (!rows.has(name)) {
          const prefix =
            course.department_prefixes?.[index] ||
            course.department_prefixes?.[0] ||
            "";

          rows.set(name, {
            name,
            code: prefix.split(",")[0] || "",
            count: 0,
          });
        }

        rows.get(name).count += 1;
      });
    });

    return [...rows.values()].sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [enrichedCourses, runningElectives, viewMode]);

  const filteredDepartments = useMemo(() => {
    const query = deptSearch.trim().toLowerCase();

    if (!query) {
      return departmentRows;
    }

    return departmentRows.filter(
      (row) =>
        row.name.toLowerCase().includes(query) ||
        row.code.toLowerCase().includes(query)
    );
  }, [departmentRows, deptSearch]);

  const baseCourses = useMemo(() => {
    let list =
      viewMode === "electives" ? runningElectives : enrichedCourses;

    if (department !== "All departments") {
      list = list.filter((course) =>
        course.department_names.includes(department)
      );
    }

    return list;
  }, [enrichedCourses, runningElectives, viewMode, department]);

  const typeOptions = useMemo(
    () => [
      "all",
      ...uniq(baseCourses.flatMap((course) => course.course_types || [])),
    ],
    [baseCourses]
  );

  const filteredCourses = useMemo(() => {
    const query = search.trim().toLowerCase();

    let list = baseCourses.filter((course) => {
      if (
        filters.gradeTier !== "all" &&
        course.gradeStats.tier !== filters.gradeTier
      ) {
        return false;
      }

      if (
        filters.timeBand !== "all" &&
        !course.timeBands.includes(filters.timeBand)
      ) {
        return false;
      }

      if (
        filters.category !== "all" &&
        course.category.tone !== filters.category
      ) {
        return false;
      }

      if (
        filters.courseType !== "all" &&
        !(course.course_types || []).includes(filters.courseType)
      ) {
        return false;
      }

      if (!query) {
        return true;
      }

      const searchableText = [
        course.course_code,
        course.course_name,
        course.deptPrefix,
        deptFullName(course.deptPrefix),
        ...course.department_names,
        ...course.current_instructors,
      ]
        .join(" ")
        .toLowerCase();

      return searchableText.includes(query);
    });

    list = [...list].sort((a, b) => {
      if (filters.sortBy === "elective-index") {
        const aIndex = a.electiveMeta?.index ?? 9999;
        const bIndex = b.electiveMeta?.index ?? 9999;

        if (aIndex !== bIndex) {
          return aIndex - bIndex;
        }
      }

      if (filters.sortBy === "grades") {
        return (
          (b.gradeStats.ratio ?? -1) -
          (a.gradeStats.ratio ?? -1)
        );
      }

      if (filters.sortBy === "name") {
        return a.course_name.localeCompare(b.course_name);
      }

      if (filters.sortBy === "limit") {
        return (b.regLimit ?? -1) - (a.regLimit ?? -1);
      }

      return a.course_code.localeCompare(
        b.course_code,
        undefined,
        { numeric: true }
      );
    });

    return list;
  }, [baseCourses, search, filters]);

  useEffect(() => {
    setPage(1);
  }, [viewMode, department, search, filters]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredCourses.length / PAGE_SIZE)
  );

  const safePage = Math.min(page, totalPages);

  const pagedCourses = filteredCourses.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  useEffect(() => {
    if (!filteredCourses.length) {
      setSelectedCode("");
      return;
    }

    if (
      !filteredCourses.some(
        (course) => course.course_code === selectedCode
      )
    ) {
      setSelectedCode(filteredCourses[0].course_code);
    }
  }, [filteredCourses, selectedCode]);

  const selectedCourse =
    filteredCourses.find(
      (course) => course.course_code === selectedCode
    ) || filteredCourses[0];

  const offerings = useMemo(() => {
    return [...(selectedCourse?.historical_offerings || [])].sort(
      (a, b) => {
        if (b.academic_year !== a.academic_year) {
          return b.academic_year - a.academic_year;
        }

        return b.semester - a.semester;
      }
    );
  }, [selectedCourse]);

  useEffect(() => {
    if (!offerings.length) {
      setSelectedOfferingKey("");
      return;
    }

    if (
      !offerings.some(
        (offering) =>
          offeringKey(offering) === selectedOfferingKey
      )
    ) {
      const preferredOffering =
        offerings.find(
          (offering) => offering.grading.status === "available"
        ) || offerings[0];

      setSelectedOfferingKey(offeringKey(preferredOffering));
    }
  }, [offerings, selectedOfferingKey]);

  const selectedOffering =
    offerings.find(
      (offering) =>
        offeringKey(offering) === selectedOfferingKey
    ) ||
    offerings[0] ||
    null;

  const setFilter = (key, value) => {
    setFilters((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  if (loadError) {
    return (
      <main className="loading">
        <LibraryBig size={28} />
        <div>
          <strong>Could not load the course archive.</strong>
          <p>{loadError}</p>
          <p>
            Check that{" "}
            <code>public/data/ui-data.json</code> exists in the
            repository.
          </p>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="loading">
        <LibraryBig size={28} />
        <span>Loading courses…</span>
      </main>
    );
  }

  return (
    <div className="app">
      <header className="header">
        <div className="header-left">
          <GraduationCap size={24} />

          <div>
            <h1>IITB Course Archive</h1>
            <p>Autumn 2026–27 · Wing: Aditya Singh</p>
          </div>
        </div>

        <div className="search-wrap">
          <Search size={16} />

          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search course, instructor, dept…"
          />

          {search && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="header-stat">
          <strong>{runningElectives.length}</strong>
          <span>
            of {MY_ELECTIVES.length} dept electives running
          </span>
        </div>
      </header>

      <nav className="view-tabs">
        <button
          type="button"
          className={`view-tab ${
            viewMode === "electives" ? "active" : ""
          }`}
          onClick={() => {
            setViewMode("electives");
            setDepartment("All departments");
          }}
        >
          <Star size={14} />
          My Dept Electives
          <span className="tab-count">
            {runningElectives.length}
          </span>
        </button>

        <button
          type="button"
          className={`view-tab ${
            viewMode === "all" ? "active" : ""
          }`}
          onClick={() => setViewMode("all")}
        >
          All Running Courses
          <span className="tab-count">
            {enrichedCourses.length}
          </span>
        </button>
      </nav>

      <section className="filters-section">
        <div className="filters-label">Filters</div>

        <div className="filters-row">
          <FilterGroup label="Grading">
            <FilterBtn
              active={filters.gradeTier === "all"}
              onClick={() => setFilter("gradeTier", "all")}
            >
              All
            </FilterBtn>

            <FilterBtn
              active={filters.gradeTier === "good"}
              onClick={() => setFilter("gradeTier", "good")}
            >
              Good (≥55%)
            </FilterBtn>

            <FilterBtn
              active={filters.gradeTier === "average"}
              onClick={() => setFilter("gradeTier", "average")}
            >
              Average
            </FilterBtn>

            <FilterBtn
              active={filters.gradeTier === "tough"}
              onClick={() => setFilter("gradeTier", "tough")}
            >
              Tough
            </FilterBtn>
          </FilterGroup>

          <FilterGroup label="Time slot">
            <FilterBtn
              active={filters.timeBand === "all"}
              onClick={() => setFilter("timeBand", "all")}
            >
              All
            </FilterBtn>

            <FilterBtn
              active={filters.timeBand === "morning"}
              onClick={() => setFilter("timeBand", "morning")}
            >
              <Clock size={12} />
              Morning
            </FilterBtn>

            <FilterBtn
              active={filters.timeBand === "afternoon"}
              onClick={() => setFilter("timeBand", "afternoon")}
            >
              <Clock size={12} />
              Afternoon
            </FilterBtn>

            <FilterBtn
              active={filters.timeBand === "evening"}
              onClick={() => setFilter("timeBand", "evening")}
            >
              <Clock size={12} />
              Evening
            </FilterBtn>
          </FilterGroup>

          <FilterGroup label="Category">
            <FilterBtn
              active={filters.category === "all"}
              onClick={() => setFilter("category", "all")}
            >
              All
            </FilterBtn>

            <FilterBtn
              active={filters.category === "stem"}
              onClick={() => setFilter("category", "stem")}
              title="Interdisciplinary STEM"
            >
              STEM
            </FilterBtn>

            <FilterBtn
              active={filters.category === "hasmed"}
              onClick={() => setFilter("category", "hasmed")}
              title="Humanities, Arts, Social, Management, Economics and Design"
            >
              HASMED
            </FilterBtn>

            <FilterBtn
              active={filters.category === "advanced"}
              onClick={() => setFilter("category", "advanced")}
            >
              Advanced
            </FilterBtn>
          </FilterGroup>

          <div className="filter-selects">
            <select
              value={filters.courseType}
              onChange={(event) =>
                setFilter("courseType", event.target.value)
              }
            >
              {typeOptions.map((option) => (
                <option key={option} value={option}>
                  {option === "all" ? "All types" : option}
                </option>
              ))}
            </select>

            <select
              value={filters.sortBy}
              onChange={(event) =>
                setFilter("sortBy", event.target.value)
              }
            >
              {viewMode === "electives" && (
                <option value="elective-index">
                  Sort: List order
                </option>
              )}

              <option value="code">Sort: Code</option>
              <option value="name">Sort: Name</option>
              <option value="grades">
                Sort: Best grades
              </option>
              <option value="limit">
                Sort: Reg. limit
              </option>
            </select>

            {(filters.gradeTier !== "all" ||
              filters.timeBand !== "all" ||
              filters.category !== "all" ||
              filters.courseType !== "all") && (
              <button
                type="button"
                className="reset-btn"
                onClick={() =>
                  setFilters(DEFAULT_FILTERS)
                }
              >
                Reset filters
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="main-grid">
        <aside className="sidebar">
          <h3>Departments</h3>

          <input
            className="sidebar-search"
            value={deptSearch}
            onChange={(event) =>
              setDeptSearch(event.target.value)
            }
            placeholder="Search dept…"
          />

          <div className="sidebar-list">
            <button
              type="button"
              className={`sidebar-item ${
                department === "All departments"
                  ? "active"
                  : ""
              }`}
              onClick={() =>
                setDepartment("All departments")
              }
            >
              All <span>{baseCourses.length}</span>
            </button>

            {filteredDepartments.map((row) => (
              <button
                key={row.name}
                type="button"
                className={`sidebar-item ${
                  department === row.name ? "active" : ""
                }`}
                onClick={() => setDepartment(row.name)}
                title={row.name}
              >
                {row.name} <span>{row.count}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className="list-panel">
          <div className="list-header">
            <h2>
              {viewMode === "electives"
                ? "Department Electives (Running)"
                : department}
            </h2>

            <p>{filteredCourses.length} courses shown</p>
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {viewMode === "electives" && <th>#</th>}
                  <th>Code</th>
                  <th>Course Name</th>
                  <th>Dept</th>
                  <th>Grades</th>
                  <th>Slot</th>
                  <th>Limit</th>
                  <th>Instructor</th>
                </tr>
              </thead>

              <tbody>
                {pagedCourses.map((course) => (
                  <tr
                    key={course.course_code}
                    className={`${
                      selectedCode === course.course_code
                        ? "selected"
                        : ""
                    } ${
                      course.isDeptElective
                        ? "elective-row"
                        : ""
                    }`}
                    onClick={() =>
                      setSelectedCode(course.course_code)
                    }
                  >
                    {viewMode === "electives" && (
                      <td className="idx">
                        {course.electiveMeta?.index ?? "—"}
                      </td>
                    )}

                    <td className="code">
                      {course.isDeptElective && (
                        <Star
                          size={10}
                          className="star-icon"
                        />
                      )}
                      {course.course_code}
                    </td>

                    <td>{course.course_name}</td>

                    <td>
                      <span
                        className="badge dept"
                        title={deptFullName(
                          course.deptPrefix
                        )}
                      >
                        {course.deptPrefix}
                      </span>
                    </td>

                    <td>
                      <GradeBadge
                        stats={course.gradeStats}
                      />
                    </td>

                    <td>
                      {course.timeBands
                        .map(formatTimeBand)
                        .join(", ") || "—"}
                    </td>

                    <td>{course.regLimit ?? "—"}</td>

                    <td>
                      {shortText(
                        join(course.current_instructors),
                        20
                      )}
                    </td>
                  </tr>
                ))}

                {!pagedCourses.length && (
                  <tr>
                    <td
                      colSpan={
                        viewMode === "electives" ? 8 : 7
                      }
                      className="empty"
                    >
                      No courses match. Try resetting
                      filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="pager">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage(safePage - 1)}
            >
              <ChevronLeft size={16} />
              Prev
            </button>

            <span>
              Page {safePage} / {totalPages} (
              {filteredCourses.length} total)
            </span>

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(safePage + 1)}
            >
              Next
              <ChevronRight size={16} />
            </button>
          </div>
        </section>

        <DetailPane
          course={selectedCourse}
          offerings={offerings}
          selectedOffering={selectedOffering}
          setSelectedOfferingKey={
            setSelectedOfferingKey
          }
        />
      </div>

      {viewMode === "electives" && (
        <footer className="elective-footer">
          <strong>
            Full elective list ({MY_ELECTIVES.length}{" "}
            courses):
          </strong>

          {MY_ELECTIVES.map((item) => {
            const running = runningElectives.some(
              (course) =>
                course.electiveMeta?.index === item.index
            );

            return (
              <button
                key={item.code}
                type="button"
                className={`elective-tag ${
                  running ? "running" : "off"
                }`}
                title={
                  running
                    ? "Click to view course"
                    : "Not running this semester"
                }
                disabled={!running}
                onClick={() => {
                  const match = runningElectives.find(
                    (course) =>
                      course.electiveMeta?.index ===
                      item.index
                  );

                  if (match) {
                    setSelectedCode(match.course_code);
                  }
                }}
              >
                {item.code}
              </button>
            );
          })}
        </footer>
      )}

      <footer className="site-footer">
        <span>IITB Course Archive</span>
        <span className="site-footer-owner">
          Wing: Aditya Singh
        </span>
      </footer>
    </div>
  );
}

function FilterGroup({ label, children }) {
  return (
    <div className="filter-group">
      <span className="filter-group-label">
        {label}
      </span>

      <div className="filter-group-btns">
        {children}
      </div>
    </div>
  );
}

function FilterBtn({
  active,
  onClick,
  children,
  title,
}) {
  return (
    <button
      type="button"
      className={`filter-btn ${
        active ? "active" : ""
      }`}
      onClick={onClick}
      title={title}
    >
      {children}
    </button>
  );
}

function GradeBadge({ stats }) {
  if (stats.tier === "unknown") {
    return (
      <span className="grade unknown">—</span>
    );
  }

  return (
    <span
      className={`grade ${stats.tier}`}
      title={`${stats.sampleYear}: ${formatPercent(
        stats.ratio
      )} AA–BB`}
    >
      {formatPercent(stats.ratio)}
    </span>
  );
}

function DetailPane({
  course,
  offerings,
  selectedOffering,
  setSelectedOfferingKey,
}) {
  if (!course) {
    return (
      <aside className="detail-panel">
        <p className="detail-empty">
          Select a course
        </p>
      </aside>
    );
  }

  const stats =
    course.gradeStats || courseGradeStats(course);

  const category =
    course.category || categoryInfo(course);

  const regLimit =
    course.regLimit ?? registrationLimit(course);

  const electiveMeta =
    course.electiveMeta || getElectiveMeta(course);

  const available = offerings.filter(
    (offering) =>
      offering.grading.status === "available"
  );

  const sections =
    selectedOffering?.grading?.sections || [];

  const instances = course.current_instances || [];

  const slotText =
    instances
      .flatMap(
        (instance) => instance.slot_meetings || []
      )
      .join("; ") ||
    course.slot_meetings?.join("; ") ||
    course.slot_labels?.join(", ") ||
    "—";

  return (
    <aside className="detail-panel">
      {electiveMeta && (
        <div className="elective-banner">
          <Star size={14} />
          Dept Elective #{electiveMeta.index} from
          your list
        </div>
      )}

      <h2 className="detail-code">
        {course.course_code}
      </h2>

      <p className="detail-title">
        {course.course_name}
      </p>

      <p className="detail-sub">
        {deptFullName(course.deptPrefix)} (
        {course.deptPrefix}) · {category.full}
      </p>

      <div className="detail-stats">
        <div>
          <label>Credits</label>
          <strong>
            {course.syllabus?.credit || "—"}
          </strong>
        </div>

        <div className="highlight">
          <label>Reg. Limit</label>
          <strong>{regLimit ?? "—"}</strong>
        </div>

        <div>
          <label>Grade (AA–BB)</label>
          <strong
            className={`grade ${stats.tier}`}
          >
            {formatPercent(stats.ratio)}
          </strong>
        </div>

        <div>
          <label>Time</label>
          <strong>
            {course.timeBands
              .map(formatTimeBand)
              .join(", ") || "—"}
          </strong>
        </div>
      </div>

      <div className="detail-info">
        <h4>Current Offering</h4>

        <p>
          <b>Instructors:</b>{" "}
          {join(course.current_instructors)}
        </p>

        <p>
          <b>Schedule:</b> {slotText}
        </p>

        <p>
          <b>Type:</b> {join(course.course_types)}
        </p>

        <p>
          <b>Prerequisites:</b>{" "}
          {course.restrictions?.length
            ? join(course.restrictions)
            : "Not listed on ASC"}
        </p>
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

                {GRADE_ORDER.slice(0, 5).map(
                  (grade) => (
                    <th key={grade}>{grade}</th>
                  )
                )}
              </tr>
            </thead>

            <tbody>
              {available.slice(0, 6).map(
                (offering) => {
                  const total =
                    offering.grading.aggregate?.total ||
                    0;

                  const grades =
                    offering.grading.aggregate?.grades ||
                    {};

                  const ratio =
                    ["AA", "AB", "AP", "BB"].reduce(
                      (sum, grade) =>
                        sum +
                        Number(grades[grade] || 0),
                      0
                    ) / (total || 1);

                  return (
                    <tr
                      key={offeringKey(offering)}
                      className={
                        selectedOffering &&
                        offeringKey(
                          selectedOffering
                        ) === offeringKey(offering)
                          ? "selected"
                          : ""
                      }
                      onClick={() =>
                        setSelectedOfferingKey(
                          offeringKey(offering)
                        )
                      }
                    >
                      <td>
                        {offering.academic_year_label}
                      </td>

                      <td>{offering.semester}</td>
                      <td>{total}</td>
                      <td>
                        {Math.round(ratio * 100)}%
                      </td>

                      {GRADE_ORDER.slice(0, 5).map(
                        (grade) => (
                          <td key={grade}>
                            {grades[grade] || ""}
                          </td>
                        )
                      )}
                    </tr>
                  );
                }
              )}
            </tbody>
          </table>
        </div>
      </div>

      {sections.length > 0 && (
        <div className="detail-info">
          <h4>
            Section Grades{" "}
            {selectedOffering
              ? `(${selectedOffering.academic_year_label})`
              : ""}
          </h4>

          <div className="section-grid">
            {sections.slice(0, 4).map((section) => (
              <div
                key={section.label}
                className="section-card"
              >
                <strong>{section.label}</strong>
                <span>
                  {section.total} students
                </span>

                {gradeEntries(section.grades)
                  .slice(0, 5)
                  .map(([grade, number]) => (
                    <div
                      key={grade}
                      className="bar-line"
                    >
                      <span>{grade}</span>

                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${pct(
                              number,
                              section.total
                            )}%`,
                          }}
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

const rootElement =
  document.getElementById("root");

if (!rootElement) {
  throw new Error(
    'Root element not found. Ensure index.html contains <div id="root"></div>.'
  );
}

createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
