import React from "react";

export function ConflictModal({ conflict, newCourse, onKeep, onReplace, onCancel }) {
  if (!conflict) return null;

  const { course: existing, conflicts } = conflict;
  const first = conflicts[0];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <h3>Schedule conflict</h3>
        <p>
          <strong>{newCourse.course_code}</strong> overlaps with{" "}
          <strong>{existing.course_code}</strong>
        </p>
        {first && (
          <p className="conflict-detail">
            {first.day} · {first.time}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onKeep}>
            Keep existing
          </button>
          <button type="button" className="btn-primary" onClick={onReplace}>
            Replace existing
          </button>
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
