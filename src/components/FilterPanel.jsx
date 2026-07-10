import React, { useState } from "react";
import { Filter, X } from "lucide-react";
import { DEFAULT_FILTERS, SORT_OPTIONS } from "../utils/filters.js";

function Toggle({ active, onClick, children, title }) {
  return (
    <button
      type="button"
      className={`filter-chip ${active ? "active" : ""}`}
      onClick={onClick}
      title={title}
    >
      {children}
    </button>
  );
}

export function FilterPanel({
  filters,
  setFilters,
  sortBy,
  setSortBy,
  typeOptions,
  chips,
  onReset,
  view,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const set = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));

  const panel = (
    <div className="filter-panel-inner">
      <div className="filter-section">
        <span className="filter-label">Academic</span>
        <div className="filter-chips">
          <Toggle active={filters.category === "all"} onClick={() => set("category", "all")}>All</Toggle>
          <Toggle active={filters.category === "stem"} onClick={() => set("category", "stem")}>STEM</Toggle>
          <Toggle active={filters.category === "hasmed"} onClick={() => set("category", "hasmed")}>HASMED</Toggle>
          <Toggle active={filters.category === "advanced"} onClick={() => set("category", "advanced")}>Advanced</Toggle>
        </div>
      </div>

      <div className="filter-section">
        <span className="filter-label">Eligibility</span>
        <div className="filter-chips">
          <Toggle active={filters.dsMinor} onClick={() => set("dsMinor", !filters.dsMinor)}>DS Minor</Toggle>
          <Toggle active={filters.deptElective} onClick={() => set("deptElective", !filters.deptElective)}>Dept Elective</Toggle>
        </div>
      </div>

      <div className="filter-section">
        <span className="filter-label">Grades</span>
        <div className="filter-chips">
          <Toggle active={filters.gradeTier === "all"} onClick={() => set("gradeTier", "all")}>All</Toggle>
          <Toggle active={filters.gradeTier === "good"} onClick={() => set("gradeTier", "good")}>Good</Toggle>
          <Toggle active={filters.gradeTier === "average"} onClick={() => set("gradeTier", "average")}>Average</Toggle>
          <Toggle active={filters.gradeTier === "tough"} onClick={() => set("gradeTier", "tough")}>Tough</Toggle>
          <Toggle active={filters.gradeTier === "none"} onClick={() => set("gradeTier", "none")}>No data</Toggle>
        </div>
      </div>

      <div className="filter-section">
        <span className="filter-label">Time</span>
        <div className="filter-chips">
          <Toggle active={filters.timeBand === "all"} onClick={() => set("timeBand", "all")}>All</Toggle>
          <Toggle active={filters.timeBand === "morning"} onClick={() => set("timeBand", "morning")}>Morning</Toggle>
          <Toggle active={filters.timeBand === "afternoon"} onClick={() => set("timeBand", "afternoon")}>Afternoon</Toggle>
          <Toggle active={filters.timeBand === "evening"} onClick={() => set("timeBand", "evening")}>Evening</Toggle>
        </div>
      </div>

      <div className="filter-section filter-selects-row">
        <label>
          Type
          <select value={filters.courseType} onChange={(e) => set("courseType", e.target.value)}>
            {typeOptions.map((opt) => (
              <option key={opt} value={opt}>{opt === "all" ? "All types" : opt}</option>
            ))}
          </select>
        </label>
        <label>
          Sort
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            title="Recommended: AA–BB% weighted by log10(sample size) / log10(250)"
          >
            {Object.entries(SORT_OPTIONS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="filter-section">
        <span className="filter-label">More</span>
        <div className="filter-chips">
          <Toggle active={filters.hasSchedule} onClick={() => set("hasSchedule", !filters.hasSchedule)}>Has schedule</Toggle>
          <Toggle active={filters.hasGradeData} onClick={() => set("hasGradeData", !filters.hasGradeData)}>Has grades</Toggle>
          {(view === "dsMinor" || view === "deptElective") && (
            <Toggle
              active={filters.showAllEligible}
              onClick={() => set("showAllEligible", !filters.showAllEligible)}
            >
              Show not running
            </Toggle>
          )}
        </div>
      </div>

      {chips.length > 0 && (
        <div className="active-filters">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="active-filter-chip"
              onClick={() => {
                if (chip.key === "search") set("search", "");
                else if (chip.key === "department") set("department", "All departments");
                else if (chip.key === "category") set("category", "all");
                else if (chip.key === "dsMinor") set("dsMinor", false);
                else if (chip.key === "deptElective") set("deptElective", false);
                else if (chip.key === "gradeTier") set("gradeTier", "all");
                else if (chip.key === "timeBand") set("timeBand", "all");
                else if (chip.key === "courseType") set("courseType", "all");
                else if (chip.key === "hasSchedule") set("hasSchedule", false);
                else if (chip.key === "hasGradeData") set("hasGradeData", false);
                else if (chip.key === "showAllEligible") set("showAllEligible", false);
              }}
            >
              {chip.label} <X size={12} />
            </button>
          ))}
          <button type="button" className="reset-all-btn" onClick={onReset}>Reset all</button>
        </div>
      )}
    </div>
  );

  return (
    <section className="filter-panel">
      <button
        type="button"
        className="filter-drawer-toggle"
        onClick={() => setDrawerOpen((o) => !o)}
        aria-expanded={drawerOpen}
      >
        <Filter size={16} />
        Filters
        {chips.length > 0 && <span className="filter-count">{chips.length}</span>}
      </button>
      <div className={`filter-drawer ${drawerOpen ? "open" : ""}`}>{panel}</div>
      <div className="filter-desktop">{panel}</div>
    </section>
  );
}

export { DEFAULT_FILTERS };
