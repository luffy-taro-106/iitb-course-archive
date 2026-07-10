export function uniq(values) {
  return [...new Set((values || []).filter(Boolean))];
}

export function normalizeCourseCode(code) {
  if (!code) return "";
  const trimmed = code.trim().split("/")[0].trim().replace(/-/g, " ");
  const match = trimmed.match(/^([A-Za-z]+)\s*(\d+.*)$/);
  if (match) return `${match[1].toUpperCase()} ${match[2]}`;
  return trimmed.toUpperCase();
}

export function codeKey(code) {
  return normalizeCourseCode(code).replace(/\s/g, "");
}

export function codesMatch(a, b) {
  return codeKey(a) === codeKey(b);
}

export function coursePrefix(code) {
  const match = (code || "").match(/^([A-Za-z]+)/);
  return match ? match[1].toUpperCase() : "";
}

export function shortText(value, length = 36) {
  if (!value) return "—";
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

export function join(values, fallback = "—") {
  const clean = uniq(values);
  return clean.length ? clean.join(", ") : fallback;
}
