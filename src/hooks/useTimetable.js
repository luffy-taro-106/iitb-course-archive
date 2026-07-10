import { useCallback, useEffect, useState } from "react";
import { codeKey } from "../utils/courseCode.js";

export const TIMETABLE_STORAGE_KEY = "iitb-course-archive:timetable:v1";

function readStorage() {
  try {
    const raw = localStorage.getItem(TIMETABLE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((code) => typeof code === "string");
  } catch {
    return [];
  }
}

function writeStorage(codes) {
  try {
    localStorage.setItem(TIMETABLE_STORAGE_KEY, JSON.stringify(codes));
  } catch (error) {
    console.warn("Failed to persist timetable:", error);
  }
}

export function useTimetable(courseLookup) {
  const [codes, setCodes] = useState(() => readStorage());

  useEffect(() => {
    writeStorage(codes);
  }, [codes]);

  const courses = codes
    .map((code) => courseLookup.get(codeKey(code)))
    .filter(Boolean);

  const isInTimetable = useCallback(
    (code) => codes.some((c) => codeKey(c) === codeKey(code)),
    [codes]
  );

  const add = useCallback((code) => {
    const key = codeKey(code);
    setCodes((prev) => (prev.some((c) => codeKey(c) === key) ? prev : [...prev, code]));
  }, []);

  const remove = useCallback((code) => {
    const key = codeKey(code);
    setCodes((prev) => prev.filter((c) => codeKey(c) !== key));
  }, []);

  const replace = useCallback((oldCode, newCode) => {
    const oldKey = codeKey(oldCode);
    const newKey = codeKey(newCode);
    setCodes((prev) => {
      const without = prev.filter((c) => codeKey(c) !== oldKey && codeKey(c) !== newKey);
      return [...without, newCode];
    });
  }, []);

  const clear = useCallback(() => setCodes([]), []);

  return { codes, courses, isInTimetable, add, remove, replace, clear };
}
