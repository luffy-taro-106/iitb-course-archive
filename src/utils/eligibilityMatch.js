import {
  DEPT_ELECTIVE_COURSES,
  DEPT_ELECTIVE_LABEL,
  DS_MINOR_COURSES,
  DS_MINOR_LABEL,
} from "../data/eligibility.js";
import { codeKey } from "./courseCode.js";

function buildLookup(items) {
  const map = new Map();
  for (const item of items) {
    map.set(codeKey(item.code), item);
  }
  return map;
}

const DS_MINOR_LOOKUP = buildLookup(DS_MINOR_COURSES);
const DEPT_ELECTIVE_LOOKUP = buildLookup(DEPT_ELECTIVE_COURSES);

export function getDSMinorMeta(code) {
  return DS_MINOR_LOOKUP.get(codeKey(code)) || null;
}

export function getDeptElectiveMeta(code) {
  return DEPT_ELECTIVE_LOOKUP.get(codeKey(code)) || null;
}

export function isDSMinorEligible(code) {
  return DS_MINOR_LOOKUP.has(codeKey(code));
}

export function isDeptElectiveEligible(code) {
  return DEPT_ELECTIVE_LOOKUP.has(codeKey(code));
}

export function allDSMinorCodes() {
  return DS_MINOR_COURSES.map((c) => normalizeDisplayCode(c.code));
}

export function allDeptElectiveCodes() {
  return DEPT_ELECTIVE_COURSES.map((c) => normalizeDisplayCode(c.code));
}

function normalizeDisplayCode(code) {
  const key = codeKey(code);
  const item = DS_MINOR_LOOKUP.get(key) || DEPT_ELECTIVE_LOOKUP.get(key);
  return item?.code || code;
}

export { DS_MINOR_LABEL, DEPT_ELECTIVE_LABEL };
