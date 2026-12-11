import React, { useCallback, useEffect, useMemo, useState } from "react";
import { GraduationCap, LibraryBig, Search, X, ChevronLeft, ChevronRight } from "lucide-react";
import { PAGE_SIZE } from "./constants.js";
import { codeKey, uniq } from "./utils/courseCode.js";
import { enrichCourse } from "./utils/courseEnrichment.js";
import {
  VIEWS,
  DEFAULT_FILTERS,
  applyFilters,
  sortCourses,
  defaultSortForView,
  activeFilterChips,
  computeCounts,
} from "./utils/filters.js";
import { appendEligibleNotRunning } from "./utils/eligibleCourses.js";
import { findTimetableConflicts } from "./utils/schedule.js";
import { useTimetable } from "./hooks/useTimetable.js";
import { FilterPanel } from "./components/FilterPanel.jsx";
import { CourseList } from "./components/CourseList.jsx";
import { CourseDetail } from "./components/CourseDetail.jsx";
import { TimetableView } from "./components/TimetableView.jsx";
import { ConflictModal } from "./components/ConflictModal.jsx";

const NAV_ITEMS = [
  { id: VIEWS.browse, label: "Browse Courses" },
  { id: VIEWS.grading, label: "Good Grading" },
  { id: VIEWS.dsMinor, label: "DS Minor" },
  { id: VIEWS.deptElective, label: "Department Electives" },
  { id: VIEWS.timetable, label: "My Timetable" },
];

export default function App() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [view, setView] = useState(VIEWS.browse);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [sortBy, setSortBy] = useState("recommended");
  const [selectedCode, setSelectedCode] = useState("");
  const [page, setPage] = useState(1);
  const [deptSearch, setDeptSearch] = useState("");
  const [ttSearch, setTtSearch] = useState("");
  const [pendingAdd, setPendingAdd] = useState(null);
  const [conflict, setConflict] = useState(null);

  useEffect(() => {
    const dataUrl = `${import.meta.env.BASE_URL}data/ui-data.json`;
    fetch(dataUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to load course data: ${r.status}`);
        return r.json();
      })
      .then((payload) => {
        if (!payload?.courses?.length) throw new Error("Invalid course data format.");
        setData(payload);
        const first = payload.courses[0]?.course_code || "";
        setSelectedCode(first);
      })
      .catch((err) => {
        console.error(err);
        setLoadError(err.message || "Failed to load course data.");
      });
  }, []);

  const enrichedCourses = useMemo(
    () => (data?.courses || []).map(enrichCourse),
    [data]
  );

  const courseLookup = useMemo(() => {
    const map = new Map();
    for (const c of enrichedCourses) map.set(codeKey(c.course_code), c);
    return map;
  }, [enrichedCourses]);

  const { courses: ttCourses, isInTimetable, add, remove, replace } = useTimetable(courseLookup);

  const mergedFilters = useMemo(
    () => ({ ...filters, search: filters.search }),
    [filters]
  );

  const baseForView = useMemo(() => {
    let list = enrichedCourses;
    if (mergedFilters.showAllEligible && (view === VIEWS.dsMinor || view === VIEWS.deptElective)) {
      list = appendEligibleNotRunning(enrichedCourses, view);
    }
    return list;
  }, [enrichedCourses, mergedFilters.showAllEligible, view]);

  const filteredCourses = useMemo(() => {
    const filtered = applyFilters(baseForView, mergedFilters, view);
    return sortCourses(filtered, sortBy);
  }, [baseForView, mergedFilters, view, sortBy]);

  const counts = useMemo(
    () => computeCounts(enrichedCourses, filteredCourses),
    [enrichedCourses, filteredCourses]
  );

  const typeOptions = useMemo(
    () => ["all", ...uniq(enrichedCourses.flatMap((c) => c.course_types || []))],
    [enrichedCourses]
  );

  const departmentRows = useMemo(() => {
    const rows = new Map();
    enrichedCourses.forEach((course) => {
      course.department_names.forEach((name, i) => {
        if (!rows.has(name)) {
          rows.set(name, {
            name,
            code: course.department_prefixes?.[i]?.split(",")[0] || "",
            count: 0,
          });
        }
        rows.get(name).count += 1;
      });
    });
    return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [enrichedCourses]);

  const filteredDepartments = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    if (!q) return departmentRows;
    return departmentRows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q)
    );
  }, [departmentRows, deptSearch]);

  const chips = useMemo(() => activeFilterChips(mergedFilters), [mergedFilters]);

  const totalPages = Math.max(1, Math.ceil(filteredCourses.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedCourses = filteredCourses.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const selectedCourse =
    filteredCourses.find((c) => c.course_code === selectedCode) ||
    courseLookup.get(codeKey(selectedCode)) ||
    filteredCourses[0];

  const ttSearchResults = useMemo(() => {
    const q = ttSearch.trim().toLowerCase();
    if (!q) return [];
    return enrichedCourses.filter((c) =>
      [c.course_code, c.course_name].join(" ").toLowerCase().includes(q)
    );
  }, [enrichedCourses, ttSearch]);

  useEffect(() => setPage(1), [view, filters, sortBy]);

  useEffect(() => {
    setSortBy(defaultSortForView(view));
  }, [view]);

  useEffect(() => {
    if (!filteredCourses.length) return;
    if (!filteredCourses.some((c) => c.course_code === selectedCode)) {
      setSelectedCode(filteredCourses[0].course_code);
    }
  }, [filteredCourses, selectedCode]);

  const handleAddTimetable = useCallback(
    (course) => {
      if (!course) return;
      if (isInTimetable(course.course_code)) {
        remove(course.course_code);
        return;
      }
      const conflicts = findTimetableConflicts(course, ttCourses);
      if (conflicts.length) {
        setPendingAdd(course);
        setConflict(conflicts[0]);
        return;
      }
      add(course.course_code);
    },
    [add, isInTimetable, remove, ttCourses]
  );

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  const viewTitle = {
    [VIEWS.browse]: "Browse Courses",
    [VIEWS.grading]: "Good Grading",
    [VIEWS.dsMinor]: "DS Minor",
    [VIEWS.deptElective]: "Department Electives",
    [VIEWS.timetable]: "My Timetable",
  }[view];

  if (loadError) {
    return (
      <main className="loading">
        <LibraryBig size={28} />
        <div>
          <strong>Could not load the course archive.</strong>
          <p>{loadError}</p>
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
            <p>
              {data?.metadata?.running_semester_name || "Spring"}{" "}
              {(data?.metadata?.running_year_label || "2026-2027").replace(/-(\d{2})(\d{2})$/, "–$2")} · Wing: Aditya Singh
            </p>
          </div>
        </div>
        <div className="search-wrap">
          <Search size={16} />
          <input
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            placeholder="Search course, instructor, dept…"
          />
          {filters.search && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => setFilters((f) => ({ ...f, search: "" }))}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <div className="header-summary">
          <span>{counts.running} running</span>
          {view !== VIEWS.timetable && (
            <span className="header-summary-muted">{counts.filtered} shown</span>
          )}
        </div>
      </header>

      <nav className="view-tabs">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`view-tab ${view === item.id ? "active" : ""}`}
            onClick={() => setView(item.id)}
          >
            {item.label}
            {item.id === VIEWS.timetable && ttCourses.length > 0 && (
              <span className="tab-count">{ttCourses.length}</span>
            )}
          </button>
        ))}
      </nav>

      {view !== VIEWS.timetable && (
        <>
          <FilterPanel
            filters={mergedFilters}
            setFilters={setFilters}
            sortBy={sortBy}
            setSortBy={setSortBy}
            typeOptions={typeOptions}
            chips={chips}
            onReset={resetFilters}
            view={view}
          />

          <p className="summary-bar">
            {counts.running} running courses · {counts.dsMinorRunning} DS Minor ·{" "}
            {counts.deptElectiveRunning} dept electives · {counts.filtered} match filters
          </p>
        </>
      )}

      {view === VIEWS.timetable ? (
        <TimetableView
          courses={ttCourses}
          onRemove={remove}
          search={ttSearch}
          onSearch={setTtSearch}
          searchResults={ttSearchResults}
          onAddFromSearch={handleAddTimetable}
        />
      ) : (
        <div className="main-grid">
          <aside className="sidebar">
            <h3>Departments</h3>
            <input
              className="sidebar-search"
              value={deptSearch}
              onChange={(e) => setDeptSearch(e.target.value)}
              placeholder="Search dept…"
            />
            <div className="sidebar-list">
              <button
                type="button"
                className={`sidebar-item ${filters.department === "All departments" ? "active" : ""}`}
                onClick={() => setFilters((f) => ({ ...f, department: "All departments" }))}
              >
                All <span>{enrichedCourses.length}</span>
              </button>
              {filteredDepartments.map((row) => (
                <button
                  key={row.name}
                  type="button"
                  className={`sidebar-item ${filters.department === row.name ? "active" : ""}`}
                  onClick={() => setFilters((f) => ({ ...f, department: row.name }))}
                  title={row.name}
                >
                  {row.name} <span>{row.count}</span>
                </button>
              ))}
            </div>
          </aside>

          <section className="list-panel">
            <div className="list-header">
              <h2>{viewTitle}</h2>
              <p>{filteredCourses.length} courses</p>
            </div>
            <CourseList
              courses={pagedCourses}
              selectedCode={selectedCode}
              onSelect={setSelectedCode}
              onAddTimetable={handleAddTimetable}
              isInTimetable={isInTimetable}
            />
            <div className="pager">
              <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
                <ChevronLeft size={16} /> Prev
              </button>
              <span>
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(safePage + 1)}
              >
                Next <ChevronRight size={16} />
              </button>
            </div>
          </section>

          <CourseDetail
            course={selectedCourse}
            onAddTimetable={handleAddTimetable}
            inTimetable={selectedCourse ? isInTimetable(selectedCourse.course_code) : false}
          />
        </div>
      )}

      <footer className="site-footer">
        <span>IITB Course Archive</span>
        <span className="site-footer-owner">Wing: Aditya Singh</span>
      </footer>

      <ConflictModal
        conflict={conflict}
        newCourse={pendingAdd}
        onKeep={() => {
          setConflict(null);
          setPendingAdd(null);
        }}
        onReplace={() => {
          if (pendingAdd && conflict) {
            replace(conflict.course.course_code, pendingAdd.course_code);
          }
          setConflict(null);
          setPendingAdd(null);
        }}
        onCancel={() => {
          setConflict(null);
          setPendingAdd(null);
        }}
      />
    </div>
  );
}
