import { MY_ELECTIVES } from "../constants.js";
import { codeKey } from "./courseCode.js";
import { getDeptElectiveMeta } from "./eligibilityMatch.js";

const LEGACY_LOOKUP = new Map(MY_ELECTIVES.map((item) => [codeKey(item.code), item]));

export function getElectiveMeta(courseOrCode) {
  const code = typeof courseOrCode === "string" ? courseOrCode : courseOrCode?.course_code;
  const key = codeKey(code);
  return getDeptElectiveMeta(code) || LEGACY_LOOKUP.get(key) || null;
}

export function isDeptElective(course) {
  return Boolean(getElectiveMeta(course));
}
