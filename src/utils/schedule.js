const DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const MEETING_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)-(.+)-(\d{2}:\d{2}:\d{2})-(\d{2}:\d{2}:\d{2})-(.*)$/;

/** @type {Set<string>} */
export const unmappedSlotLabels = new Set();

/**
 * Parse IITB slot meeting string, e.g. Fri-11B-15:30:00-16:55:00-IC 1
 */
export function parseMeeting(meeting) {
  if (!meeting || typeof meeting !== "string") return null;
  const match = meeting.match(MEETING_RE);
  if (!match) {
    unmappedSlotLabels.add(meeting);
    return null;
  }
  const [, day, slotLabel, start, end, venue] = match;
  return {
    day,
    slotLabel,
    start,
    end,
    venue: venue.trim(),
    startMinutes: timeToMinutes(start),
    endMinutes: timeToMinutes(end),
    raw: meeting,
  };
}

function timeToMinutes(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function parseCourseMeetings(course) {
  const meetings = [];
  for (const raw of course?.slot_meetings || []) {
    const parsed = parseMeeting(raw);
    if (parsed) meetings.push(parsed);
  }
  return meetings;
}

export function meetingsOverlap(a, b) {
  if (a.day !== b.day) return false;
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

export function findConflicts(courseA, courseB) {
  const meetingsA = parseCourseMeetings(courseA);
  const meetingsB = parseCourseMeetings(courseB);
  const conflicts = [];

  for (const ma of meetingsA) {
    for (const mb of meetingsB) {
      if (meetingsOverlap(ma, mb)) {
        conflicts.push({
          day: ma.day,
          time: `${ma.start.slice(0, 5)}–${ma.end.slice(0, 5)}`,
          meetingA: ma,
          meetingB: mb,
        });
      }
    }
  }
  return conflicts;
}

export function findTimetableConflicts(newCourse, existingCourses) {
  const all = [];
  for (const existing of existingCourses) {
    const conflicts = findConflicts(newCourse, existing);
    if (conflicts.length) {
      all.push({ course: existing, conflicts });
    }
  }
  return all;
}

export function formatSlotLabels(course) {
  const labels = course?.slot_labels || [];
  if (!labels.length) return "Schedule unavailable";
  return labels.map((l) => `Slot ${l}`).join(", ");
}

export function groupMeetingsByDay(meetings) {
  const map = new Map(DAY_ORDER.map((d) => [d, []]));
  for (const m of meetings) {
    if (map.has(m.day)) map.get(m.day).push(m);
  }
  for (const [, list] of map) {
    list.sort((a, b) => a.startMinutes - b.startMinutes);
  }
  return map;
}

export { DAY_ORDER };
