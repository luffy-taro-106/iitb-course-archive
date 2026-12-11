#!/usr/bin/env python3
"""
Extract IITB ASC running courses, syllabus offering history, and grading stats.

The script intentionally uses only Python standard-library modules because this
machine does not currently have requests/bs4/lxml/pandas installed.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from html.parser import HTMLParser
from http.cookiejar import Cookie, CookieJar
from pathlib import Path
from typing import Any


BASE_ACADMENU = "https://asc.iitb.ac.in/acadmenu"
BASE_ACADEMIC = "https://asc.iitb.ac.in/academic"

DEFAULT_YEAR = 2026
DEFAULT_SEMESTER = 1


def normalize_space(value: str) -> str:
    value = html.unescape(value or "")
    value = value.replace("\xa0", " ")
    value = re.sub(r"[ \t\r\f\v]+", " ", value)
    value = re.sub(r" *\n *", "\n", value)
    value = re.sub(r"\n{2,}", "\n", value)
    return value.strip()


def compact_space(value: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(value or "").replace("\xa0", " ")).strip()


def safe_slug(value: str, limit: int = 90) -> str:
    slug = re.sub(r"[^A-Za-z0-9_.-]+", "_", value).strip("_")
    if len(slug) <= limit:
        return slug
    digest = hashlib.sha1(value.encode("utf-8")).hexdigest()[:10]
    return f"{slug[:limit-11]}_{digest}"


def parse_int(value: str | None) -> int | None:
    if value is None:
        return None
    match = re.search(r"-?\d+", str(value).replace(",", ""))
    if not match:
        return None
    return int(match.group(0))


def academic_year_label(year: int) -> str:
    return f"{year}-{year + 1}"


def semester_name(semester: int | str | None) -> str:
    mapping = {
        1: "Autumn",
        2: "Spring",
        3: "Summer",
        4: "Winter",
        5: "Project",
    }
    try:
        sem_int = int(semester) if semester is not None else None
    except ValueError:
        return str(semester)
    return mapping.get(sem_int, str(semester))


@dataclass
class Cell:
    text_parts: list[str] = field(default_factory=list)
    links: list[dict[str, str]] = field(default_factory=list)

    @property
    def text(self) -> str:
        return normalize_space("".join(self.text_parts))


@dataclass
class Table:
    rows: list[list[Cell]] = field(default_factory=list)
    current_row: list[Cell] | None = None
    current_cell: Cell | None = None


class TableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.tables: list[Table] = []
        self.stack: list[Table] = []
        self.link_stack: list[dict[str, str] | None] = []

    def handle_starttag(self, tag: str, attrs_list: list[tuple[str, str | None]]) -> None:
        attrs = {k.lower(): v or "" for k, v in attrs_list}
        tag = tag.lower()
        if tag == "table":
            table = Table()
            self.tables.append(table)
            self.stack.append(table)
        elif tag == "tr" and self.stack:
            table = self.stack[-1]
            self._close_current_cell(table)
            self._close_current_row(table)
            table.current_row = []
        elif tag in ("td", "th") and self.stack:
            table = self.stack[-1]
            self._close_current_cell(table)
            table.current_cell = Cell()
        elif tag == "a":
            self.link_stack.append({"href": attrs.get("href", ""), "text": ""})
        elif tag == "br" and self.stack and self.stack[-1].current_cell:
            self.stack[-1].current_cell.text_parts.append("\n")
        elif tag == "hr" and self.stack and self.stack[-1].current_cell:
            self.stack[-1].current_cell.text_parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in ("td", "th") and self.stack:
            self._close_current_cell(self.stack[-1])
        elif tag == "tr" and self.stack:
            table = self.stack[-1]
            self._close_current_cell(table)
            self._close_current_row(table)
        elif tag == "table" and self.stack:
            table = self.stack[-1]
            self._close_current_cell(table)
            self._close_current_row(table)
            self.stack.pop()
        elif tag == "a" and self.link_stack:
            link = self.link_stack.pop()
            if link and self.stack and self.stack[-1].current_cell:
                self.stack[-1].current_cell.links.append(link)

    def handle_data(self, data: str) -> None:
        if not data:
            return
        if self.link_stack:
            self.link_stack[-1]["text"] += data
        if self.stack and self.stack[-1].current_cell is not None:
            self.stack[-1].current_cell.text_parts.append(data)

    def handle_entityref(self, name: str) -> None:
        self.handle_data(f"&{name};")

    def handle_charref(self, name: str) -> None:
        self.handle_data(f"&#{name};")

    @staticmethod
    def _close_current_cell(table: Table) -> None:
        if table.current_cell is not None:
            if table.current_row is None:
                table.current_row = []
            table.current_row.append(table.current_cell)
            table.current_cell = None

    @staticmethod
    def _close_current_row(table: Table) -> None:
        if table.current_row:
            table.rows.append(table.current_row)
        table.current_row = None


def parse_tables(source: str) -> list[Table]:
    parser = TableParser()
    parser.feed(source)
    parser.close()
    return parser.tables


def row_texts(row: list[Cell]) -> list[str]:
    return [cell.text for cell in row]


def make_cookie(name: str, value: str, path: str = "/") -> Cookie:
    return Cookie(
        version=0,
        name=name,
        value=value,
        port=None,
        port_specified=False,
        domain="asc.iitb.ac.in",
        domain_specified=False,
        domain_initial_dot=False,
        path=path,
        path_specified=True,
        secure=True,
        expires=None,
        discard=True,
        comment=None,
        comment_url=None,
        rest={"HttpOnly": None},
        rfc2109=False,
    )


BRIDGE_JS = r"""
// Paste into the devtools console of a logged-in https://asc.iitb.ac.in tab.
(async () => {
  const BRIDGE = "http://127.0.0.1:__PORT__";
  const WORKERS = __WORKERS__;
  window.__ascBridgeStop = false;
  async function worker() {
    while (!window.__ascBridgeStop) {
      let job;
      try {
        const r = await fetch(BRIDGE + "/next");
        if (r.status === 204) continue;
        if (r.status === 410) { window.__ascBridgeStop = true; break; }
        job = await r.json();
      } catch (e) { await new Promise(s => setTimeout(s, 1000)); continue; }
      let status = 0, buf = new ArrayBuffer(0);
      try {
        const init = { method: job.method, credentials: "include" };
        if (job.referer) init.referrer = job.referer;
        if (job.body != null) {
          init.body = job.body;
          init.headers = { "Content-Type": "application/x-www-form-urlencoded" };
        }
        const resp = await fetch(job.url, init);
        status = resp.status;
        buf = await resp.arrayBuffer();
      } catch (e) { status = -1; buf = new TextEncoder().encode(String(e)).buffer; }
      await fetch(BRIDGE + "/result?id=" + job.id + "&status=" + status, { method: "POST", body: buf });
    }
  }
  for (let i = 0; i < WORKERS; i++) worker();
  return "ASC bridge started";
})();
"""


class BrowserBridge:
    """Serve fetch jobs to a logged-in browser tab and collect raw responses.

    ASC marks JSESSIONID HttpOnly, so it cannot be copied out of the browser.
    Instead the browser pulls jobs from this local server, performs them with
    its own session, and posts the raw response bytes back.
    """

    def __init__(self, port: int) -> None:
        import queue
        import threading
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

        self.jobs: "queue.Queue[dict[str, Any]]" = queue.Queue()
        self.results: dict[int, tuple[int, bytes]] = {}
        self.cond = threading.Condition()
        self.next_id = 0
        self.closed = False
        bridge = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args: Any) -> None:  # keep stdout readable
                return

            def _cors(self) -> None:
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "*")
                self.send_header("Access-Control-Allow-Private-Network", "true")

            def do_OPTIONS(self) -> None:
                self.send_response(204)
                self._cors()
                self.end_headers()

            def do_GET(self) -> None:
                if not self.path.startswith("/next"):
                    self.send_response(404)
                    self._cors()
                    self.end_headers()
                    return
                if bridge.closed:
                    self.send_response(410)
                    self._cors()
                    self.end_headers()
                    return
                try:
                    job = bridge.jobs.get(timeout=20)
                except queue.Empty:
                    self.send_response(204)
                    self._cors()
                    self.end_headers()
                    return
                payload = json.dumps(job).encode("utf-8")
                self.send_response(200)
                self._cors()
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            def do_POST(self) -> None:
                query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                length = int(self.headers.get("Content-Length") or 0)
                body = self.rfile.read(length) if length else b""
                self.send_response(204)
                self._cors()
                self.end_headers()
                try:
                    job_id = int(query["id"][0])
                    status = int(query.get("status", ["0"])[0])
                except (KeyError, ValueError):
                    return
                with bridge.cond:
                    bridge.results[job_id] = (status, body)
                    bridge.cond.notify_all()

        self.server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
        self.server.daemon_threads = True
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def request(self, url: str, method: str, body: str | None, referer: str | None, timeout: int) -> tuple[int, bytes]:
        with self.cond:
            job_id = self.next_id
            self.next_id += 1
        self.jobs.put({"id": job_id, "url": url, "method": method, "body": body, "referer": referer})
        deadline = time.time() + max(timeout, 30) * 4
        with self.cond:
            while job_id not in self.results:
                remaining = deadline - time.time()
                if remaining <= 0:
                    raise RuntimeError(f"Browser bridge timed out fetching {url}; is the bridge script running?")
                self.cond.wait(timeout=min(remaining, 5))
            return self.results.pop(job_id)

    def close(self) -> None:
        self.closed = True


class AscClient:
    def __init__(
        self,
        session_cookie: str,
        cache_dir: Path,
        sleep_seconds: float = 0.08,
        bridge: BrowserBridge | None = None,
    ) -> None:
        self.bridge = bridge
        self.cache_dir = cache_dir
        self.sleep_seconds = sleep_seconds
        self.jar = CookieJar()
        # Browser sessions may scope JSESSIONID differently. Seed both common paths.
        self.jar.set_cookie(make_cookie("JSESSIONID", session_cookie, "/"))
        self.jar.set_cookie(make_cookie("JSESSIONID", session_cookie, "/acadmenu"))
        self.jar.set_cookie(make_cookie("JSESSIONID", session_cookie, "/academic"))
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.last_request_at = 0.0

    def _sleep_if_needed(self) -> None:
        elapsed = time.time() - self.last_request_at
        if elapsed < self.sleep_seconds:
            time.sleep(self.sleep_seconds - elapsed)

    def fetch(
        self,
        url: str,
        *,
        method: str = "GET",
        data: dict[str, Any] | None = None,
        referer: str | None = None,
        cache_name: str | None = None,
        use_cache: bool = True,
        timeout: int = 45,
    ) -> str:
        if cache_name:
            cache_path = self.cache_dir / cache_name
            if use_cache and cache_path.exists():
                cached = cache_path.read_text(encoding="utf-8", errors="replace")
                if looks_like_session_redirect(cached) or "Attempt Logged! Invalid Access" in cached:
                    cache_path.unlink(missing_ok=True)
                else:
                    return cached
        else:
            cache_path = None

        body: bytes | None = None
        full_url = url
        if data is not None:
            encoded = urllib.parse.urlencode(data).encode("utf-8")
            if method.upper() == "GET":
                sep = "&" if "?" in full_url else "?"
                full_url = full_url + sep + encoded.decode("utf-8")
            else:
                body = encoded

        if self.bridge is not None:
            raw = b""
            for attempt in range(3):
                status, raw = self.bridge.request(
                    full_url,
                    method.upper(),
                    body.decode("utf-8") if body is not None else ("" if method.upper() == "POST" else None),
                    referer,
                    timeout,
                )
                if status == 200:
                    break
                time.sleep(2 * (attempt + 1))
            else:
                raise RuntimeError(f"HTTP {status} fetching {url} via browser: {raw[:200]!r}")
            return self._finish(url, raw, cache_path)

        self._sleep_if_needed()

        headers = {
            "User-Agent": "Mozilla/5.0 ASC data extraction script",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        }
        if referer:
            headers["Referer"] = referer

        req = urllib.request.Request(full_url, data=body, headers=headers, method=method.upper())
        try:
            with self.opener.open(req, timeout=timeout) as response:
                raw = response.read()
        except urllib.error.HTTPError as exc:
            raw = exc.read()
            raise RuntimeError(f"HTTP {exc.code} fetching {url}: {raw[:200]!r}") from exc
        finally:
            self.last_request_at = time.time()
        return self._finish(url, raw, cache_path)

    def _finish(self, url: str, raw: bytes, cache_path: Path | None) -> str:
        text = raw.decode("iso-8859-1", errors="replace")
        if looks_like_session_redirect(text):
            raise RuntimeError(f"ASC returned session redirect while fetching {url}. Refresh the session and retry.")
        if cache_path:
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(text, encoding="utf-8")
        return text

    def bootstrap(self) -> str:
        self.fetch(f"{BASE_ACADMENU}/index.jsp", cache_name=None, use_cache=False)
        menu = self.fetch(
            f"{BASE_ACADMENU}/menu.jsp",
            method="POST",
            referer=f"{BASE_ACADMENU}/redirect.jsp",
            cache_name=None,
            use_cache=False,
        )
        if "Running Courses" not in menu or "Grading Statistics" not in menu:
            if "Login" in menu or "UserName" in menu:
                raise RuntimeError("ASC session is not logged in. Provide a fresh JSESSIONID.")
            raise RuntimeError("Could not load ASC menu; session may be expired or blocked.")
        return menu

    def warm_academic_session(self, token: str, year: int, semester: int) -> None:
        token_qs = f"?{token}" if token else ""
        self.fetch(
            f"{BASE_ACADEMIC}/utility/allDept.jsp{token_qs}",
            method="POST",
            data={"year": year, "semester": semester, "submit": "GO"},
            referer=f"{BASE_ACADMENU}/menu.jsp",
            cache_name=None,
            use_cache=False,
        )
        self.fetch(
            f"{BASE_ACADEMIC}/Grading/statistics/gradstatistics.jsp{token_qs}",
            referer=f"{BASE_ACADMENU}/menu.jsp",
            cache_name=None,
            use_cache=False,
        )


def find_security_token(menu_html: str) -> str:
    # ASC appends an opaque token to every menu link, e.g. allDept.jsp?<token>.
    # Older sessions used tokens starting with "TF"; newer ones are base64-like.
    match = re.search(r"allDept\.jsp\?([^'\"<>\s]+)", menu_html)
    if match:
        return match.group(1)
    match = re.search(r"(TF[^'\"<>\s]+)", menu_html)
    return match.group(1) if match else ""


def looks_like_session_redirect(source: str) -> bool:
    compact = source.lower()
    return (
        'http-equiv="refresh"' in compact
        and "url=https://asc.iitb.ac.in/acadmenu" in compact
        and len(source) < 1000
    )


def assert_not_invalid_access(source: str, context: str) -> None:
    if "Attempt Logged! Invalid Access" in source or "Invalid Access" in source:
        raise RuntimeError(f"Invalid Access while fetching {context}; session bootstrap failed.")


def parse_running_departments(source: str) -> list[dict[str, Any]]:
    tables = parse_tables(source)
    departments: list[dict[str, Any]] = []
    for table in tables:
        for row in table.rows:
            texts = row_texts(row)
            if len(texts) < 3:
                continue
            first = texts[0]
            if first == "Course Prefix" or first.lower().startswith("year"):
                continue
            if row[0].links and "RunningCourses.jsp" in row[0].links[0].get("href", ""):
                href = row[0].links[0]["href"]
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(href).query)
                departments.append(
                    {
                        "prefixes": first,
                        "name": texts[1],
                        "course_count": parse_int(texts[2]),
                        "href": urllib.parse.urljoin(BASE_ACADEMIC + "/", href),
                        "deptcd": (qs.get("deptcd") or [""])[0],
                    }
                )
    return departments


def parse_instructors(raw: str) -> list[dict[str, str]]:
    instructors: list[dict[str, str]] = []
    for part in re.split(r"\n+", normalize_space(raw)):
        part = compact_space(part)
        if not part:
            continue
        match = re.match(r"^([A-Z]{1,3})\s*-\s*(.+)$", part)
        if match:
            instructors.append({"status": match.group(1), "name": match.group(2).strip()})
        else:
            instructors.append({"status": "", "name": part})
    return instructors


def parse_slot(raw: str) -> dict[str, Any]:
    lines = [compact_space(line) for line in normalize_space(raw).splitlines() if compact_space(line)]
    slot_label = lines[0] if lines else ""
    meetings = lines[1:] if len(lines) > 1 else []
    return {"slot_label": slot_label, "meetings": meetings}


def parse_running_courses(source: str, dept: dict[str, Any], year: int, semester: int) -> list[dict[str, Any]]:
    tables = parse_tables(source)
    header_index = -1
    main_rows: list[list[Cell]] = []
    for table in tables:
        for idx, row in enumerate(table.rows):
            texts = row_texts(row)
            if "Sr no." in texts and "Course Code" in " ".join(texts):
                header_index = idx
                main_rows = table.rows
                break
        if header_index >= 0:
            break

    courses: list[dict[str, Any]] = []
    if header_index < 0:
        return courses

    for row in main_rows[header_index + 1 :]:
        texts = row_texts(row)
        if len(texts) < 12:
            continue
        sr_no = parse_int(texts[0])
        if sr_no is None:
            continue
        code = compact_space(texts[2])
        if not re.match(r"^[A-Z]{1,4}\s*\d", code):
            continue

        # Current observed column layout has 14 columns. Keep defensive indexes.
        course = {
            "academic_year": year,
            "academic_year_label": academic_year_label(year),
            "semester": semester,
            "semester_name": semester_name(semester),
            "department_prefixes": dept.get("prefixes", ""),
            "department_name": dept.get("name", ""),
            "department_deptcd": dept.get("deptcd", ""),
            "sr_no": sr_no,
            "source_type": texts[1] if len(texts) > 1 else "",
            "course_code": code,
            "course_name": texts[3] if len(texts) > 3 else "",
            "course_type": texts[4] if len(texts) > 4 else "",
            "content_category": texts[5] if len(texts) > 5 else "",
            "current_instructors_raw": texts[6] if len(texts) > 6 else "",
            "current_instructors": parse_instructors(texts[6] if len(texts) > 6 else ""),
            "venue": texts[7] if len(texts) > 7 else "",
            "slot_raw": texts[8] if len(texts) > 8 else "",
            "slot": parse_slot(texts[8] if len(texts) > 8 else ""),
            "division": texts[9] if len(texts) > 9 else "",
            "biometric_attendance_enabled": texts[10] if len(texts) > 10 else "",
            "registration_limit": texts[11] if len(texts) > 11 else "",
            "restrictions": texts[12] if len(texts) > 12 else "",
            "division_definition": texts[13] if len(texts) > 13 else "",
        }
        if len(row) > 2 and row[2].links:
            course["course_detail_href"] = urllib.parse.urljoin(
                BASE_ACADEMIC + "/utility/", row[2].links[0].get("href", "")
            )
        courses.append(course)
    return courses


def parse_syllabus_departments(source: str) -> list[dict[str, str]]:
    departments: list[dict[str, str]] = []
    pattern = re.compile(
        r"openIt\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*\).*?>(.*?)</a>",
        re.IGNORECASE | re.DOTALL,
    )
    seen: set[tuple[str, str]] = set()
    for match in pattern.finditer(source):
        view, deptcd, deptname, label = match.groups()
        deptcd = html.unescape(deptcd)
        deptname = html.unescape(deptname)
        key = (deptcd, deptname)
        if key in seen:
            continue
        seen.add(key)
        departments.append(
            {
                "view": view,
                "deptcd": deptcd,
                "name": deptname,
                "label": compact_space(re.sub(r"<[^>]+>", "", label)),
            }
        )
    return departments


def parse_offering_history(raw: str) -> list[dict[str, Any]]:
    offerings: list[dict[str, Any]] = []
    for line in normalize_space(raw).splitlines():
        line = compact_space(line).rstrip(",")
        if not line:
            continue
        match = re.match(r"^(\d{4})-(\d+)-(.+)$", line)
        if not match:
            offerings.append({"parse_status": "unparsed", "raw": line})
            continue
        year = int(match.group(1))
        semester = int(match.group(2))
        instructors_raw = match.group(3).strip().rstrip(",")
        instructors = [name.strip() for name in instructors_raw.split(",") if name.strip()]
        offerings.append(
            {
                "parse_status": "ok",
                "academic_year": year,
                "academic_year_label": academic_year_label(year),
                "semester": semester,
                "semester_name": semester_name(semester),
                "instructors_raw": instructors_raw,
                "instructors": instructors,
                "raw": line,
            }
        )
    return offerings


def parse_syllabus_courses(source: str, dept: dict[str, str]) -> list[dict[str, Any]]:
    courses: list[dict[str, Any]] = []
    for table in parse_tables(source):
        for row in table.rows:
            texts = row_texts(row)
            if len(texts) < 5:
                continue
            if not row[0].links or "crsedetail.jsp" not in row[0].links[0].get("href", ""):
                continue
            code = compact_space(texts[0])
            if not re.match(r"^[A-Z]{1,4}\s*\d", code):
                continue
            courses.append(
                {
                    "course_code": code,
                    "course_name": texts[1],
                    "credit": texts[2],
                    "last_offered_raw": texts[3],
                    "content_last_modified_on": texts[4],
                    "syllabus_department_name": dept.get("name", ""),
                    "syllabus_department_deptcd": dept.get("deptcd", ""),
                    "course_detail_href": urllib.parse.urljoin(
                        BASE_ACADEMIC + "/CourseRegistration/Common/",
                        row[0].links[0].get("href", ""),
                    ),
                    "offerings": parse_offering_history(texts[3]),
                }
            )
    return courses


def merge_syllabus_by_code(records: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    merged: dict[str, dict[str, Any]] = {}
    for record in records:
        code = record["course_code"]
        target = merged.setdefault(
            code,
            {
                "course_code": code,
                "course_name": record.get("course_name", ""),
                "credit": record.get("credit", ""),
                "content_last_modified_on": record.get("content_last_modified_on", ""),
                "course_detail_href": record.get("course_detail_href", ""),
                "syllabus_departments": [],
                "last_offered_raw_values": [],
                "offerings": [],
            },
        )
        dept_entry = {
            "name": record.get("syllabus_department_name", ""),
            "deptcd": record.get("syllabus_department_deptcd", ""),
        }
        if dept_entry not in target["syllabus_departments"]:
            target["syllabus_departments"].append(dept_entry)
        raw = record.get("last_offered_raw", "")
        if raw and raw not in target["last_offered_raw_values"]:
            target["last_offered_raw_values"].append(raw)
        seen_offers = {
            (o.get("academic_year"), o.get("semester"), o.get("instructors_raw"), o.get("raw"))
            for o in target["offerings"]
        }
        for offering in record.get("offerings", []):
            key = (
                offering.get("academic_year"),
                offering.get("semester"),
                offering.get("instructors_raw"),
                offering.get("raw"),
            )
            if key not in seen_offers:
                target["offerings"].append(offering)
                seen_offers.add(key)
    for value in merged.values():
        value["offerings"].sort(key=lambda item: (item.get("academic_year") or 0, item.get("semester") or 0))
    return merged


def parse_grading_stats(source: str, expected_code: str, year: int, semester: int) -> dict[str, Any]:
    text = compact_space(re.sub(r"<[^>]*>", " ", source))
    result: dict[str, Any] = {
        "academic_year": year,
        "academic_year_label": academic_year_label(year),
        "semester": semester,
        "semester_name": semester_name(semester),
        "course_code": expected_code,
        "course_name": "",
        "status": "unknown",
        "message": "",
        "sections": [],
        "aggregate": {"total": 0, "grades": {}},
    }

    if "Invalid Access" in source:
        result["status"] = "invalid_access"
        result["message"] = "Invalid Access"
        return result

    not_offered_match = re.search(r"([A-Z]{1,4}\s*\d{3,4})\s+is\s+NOT offered in this semester", text, re.I)
    if not_offered_match:
        result["status"] = "not_offered"
        result["message"] = f"{not_offered_match.group(1)} is NOT offered in this semester"

    tables = parse_tables(source)
    for table in tables:
        for row in table.rows:
            cells = row_texts(row)
            if len(cells) >= 2 and cells[0].lower() == "course name":
                result["course_name"] = cells[1]

    sections: list[dict[str, Any]] = []
    for table in tables:
        if not table.rows:
            continue
        first = row_texts(table.rows[0])
        if len(first) < 2 or "Total Grades Given" not in first[0]:
            continue
        header = compact_space(first[0])
        total = parse_int(first[1]) or 0
        section_match = re.search(r"section\s+(.+?)\s+are", header, re.I)
        section_name = compact_space(section_match.group(1)) if section_match else ""
        grades: dict[str, int] = {}
        explicit_total = total
        for grade_row in table.rows[1:]:
            cells = row_texts(grade_row)
            if len(cells) < 2:
                continue
            label = compact_space(cells[0])
            count = parse_int(cells[1])
            if not label or count is None:
                continue
            if label.lower() == "total":
                explicit_total = count
            else:
                grades[label] = count
        sections.append(
            {
                "section": section_name,
                "label": section_name or "overall",
                "total": explicit_total,
                "grades": grades,
            }
        )

    if sections:
        aggregate: dict[str, int] = {}
        total = 0
        for section in sections:
            total += section.get("total") or 0
            for grade, count in section.get("grades", {}).items():
                aggregate[grade] = aggregate.get(grade, 0) + int(count)
        result["sections"] = sections
        result["aggregate"] = {"total": total, "grades": dict(sorted(aggregate.items()))}
        result["status"] = "available"
        result["message"] = ""
    elif result["status"] == "unknown":
        result["status"] = "no_grade_table"
        result["message"] = "No grade table found in response"
    return result


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def write_csv(path: Path, rows: list[dict[str, Any]], fieldnames: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def instance_summary(course: dict[str, Any]) -> dict[str, Any]:
    return {
        key: value
        for key, value in course.items()
        if key not in {"syllabus", "historical_offerings"}
    }


def build_distinct_courses(courses: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grouped: dict[str, list[dict[str, Any]]] = {}
    for course in courses:
        grouped.setdefault(course.get("course_code", ""), []).append(course)

    distinct_courses: list[dict[str, Any]] = []
    for code in sorted(grouped):
        items = grouped[code]
        first = items[0]
        departments: list[dict[str, str]] = []
        course_types: list[str] = []
        content_categories: list[str] = []
        instructor_names: list[str] = []
        instructor_raw_values: list[str] = []
        slot_labels: list[str] = []
        slot_meetings: list[str] = []
        venues: list[str] = []
        registration_limits: list[str] = []

        for item in items:
            dept = {
                "name": item.get("department_name", ""),
                "prefixes": item.get("department_prefixes", ""),
                "deptcd": item.get("department_deptcd", ""),
            }
            if dept not in departments:
                departments.append(dept)
            for target, value in (
                (course_types, item.get("course_type", "")),
                (content_categories, item.get("content_category", "")),
                (instructor_raw_values, item.get("current_instructors_raw", "")),
                (slot_labels, item.get("slot", {}).get("slot_label", "")),
                (venues, item.get("venue", "")),
                (registration_limits, item.get("registration_limit", "")),
            ):
                if value and value not in target:
                    target.append(value)
            for instructor in item.get("current_instructors", []):
                name = instructor.get("name", "")
                if name and name not in instructor_names:
                    instructor_names.append(name)
            for meeting in item.get("slot", {}).get("meetings", []):
                if meeting and meeting not in slot_meetings:
                    slot_meetings.append(meeting)

        syllabus = next((item.get("syllabus", {}) for item in items if item.get("syllabus")), {})
        offerings: list[dict[str, Any]] = []
        seen_offerings: set[tuple[Any, ...]] = set()
        for item in items:
            for offering in item.get("historical_offerings", []):
                key = (
                    offering.get("parse_status"),
                    offering.get("academic_year"),
                    offering.get("semester"),
                    offering.get("instructors_raw"),
                    offering.get("raw"),
                )
                if key in seen_offerings:
                    continue
                offerings.append(offering)
                seen_offerings.add(key)
        offerings.sort(key=lambda item: (item.get("academic_year") or 0, item.get("semester") or 0, item.get("raw", "")))

        distinct_courses.append(
            {
                "course_code": code,
                "course_name": first.get("course_name", ""),
                "academic_year": first.get("academic_year", ""),
                "academic_year_label": first.get("academic_year_label", ""),
                "semester": first.get("semester", ""),
                "semester_name": first.get("semester_name", ""),
                "departments": departments,
                "department_names": [dept["name"] for dept in departments if dept.get("name")],
                "department_prefixes": [dept["prefixes"] for dept in departments if dept.get("prefixes")],
                "course_types": course_types,
                "content_categories": content_categories,
                "current_instance_count": len(items),
                "current_instances": [instance_summary(item) for item in items],
                "current_instructors": instructor_names,
                "current_instructors_raw_values": instructor_raw_values,
                "slot_labels": slot_labels,
                "slot_meetings": slot_meetings,
                "venues": venues,
                "registration_limits": registration_limits,
                "syllabus_matched": any(item.get("syllabus_matched") for item in items),
                "syllabus": syllabus,
                "historical_offerings": offerings,
            }
        )
    return distinct_courses


def build_exports(dataset: dict[str, Any], output_dir: Path, tag: str) -> dict[str, int]:
    instance_rows: list[dict[str, Any]] = []
    distinct_rows: list[dict[str, Any]] = []
    offering_rows: list[dict[str, Any]] = []
    section_rows: list[dict[str, Any]] = []
    grade_long_rows: list[dict[str, Any]] = []
    all_grades: set[str] = set()

    for course in dataset["courses"]:
        instance_rows.append(
            {
                "course_code": course.get("course_code", ""),
                "course_name": course.get("course_name", ""),
                "department_name": course.get("department_name", ""),
                "department_prefixes": course.get("department_prefixes", ""),
                "course_type": course.get("course_type", ""),
                "content_category": course.get("content_category", ""),
                "current_instructors": "; ".join(i.get("name", "") for i in course.get("current_instructors", [])),
                "current_instructors_raw": course.get("current_instructors_raw", ""),
                "slot_label": course.get("slot", {}).get("slot_label", ""),
                "slot_meetings": "; ".join(course.get("slot", {}).get("meetings", [])),
                "slot_raw": course.get("slot_raw", ""),
                "venue": course.get("venue", ""),
                "registration_limit": course.get("registration_limit", ""),
                "restrictions": course.get("restrictions", ""),
                "syllabus_matched": course.get("syllabus_matched", False),
                "historical_offering_count": len(course.get("historical_offerings", [])),
            }
        )

    for course in dataset.get("distinct_courses", []):
        distinct_rows.append(
            {
                "course_code": course.get("course_code", ""),
                "course_name": course.get("course_name", ""),
                "department_names": "; ".join(course.get("department_names", [])),
                "department_prefixes": "; ".join(course.get("department_prefixes", [])),
                "course_types": "; ".join(course.get("course_types", [])),
                "content_categories": "; ".join(course.get("content_categories", [])),
                "current_instance_count": course.get("current_instance_count", 0),
                "current_instructors": "; ".join(course.get("current_instructors", [])),
                "current_instructors_raw": " | ".join(course.get("current_instructors_raw_values", [])),
                "slot_labels": "; ".join(course.get("slot_labels", [])),
                "slot_meetings": "; ".join(course.get("slot_meetings", [])),
                "venues": "; ".join(course.get("venues", [])),
                "registration_limits": "; ".join(course.get("registration_limits", [])),
                "syllabus_matched": course.get("syllabus_matched", False),
                "historical_offering_count": len(course.get("historical_offerings", [])),
            }
        )

    for course in dataset.get("distinct_courses", []):
        for offering in course.get("historical_offerings", []):
            grading = offering.get("grading", {})
            aggregate = grading.get("aggregate", {}) if isinstance(grading, dict) else {}
            grades = aggregate.get("grades", {}) if isinstance(aggregate, dict) else {}
            all_grades.update(grades.keys())
            offering_row = {
                "course_code": course.get("course_code", ""),
                "course_name": course.get("course_name", ""),
                "department_name": course.get("department_name", ""),
                "academic_year": offering.get("academic_year", ""),
                "academic_year_label": offering.get("academic_year_label", ""),
                "semester": offering.get("semester", ""),
                "semester_name": offering.get("semester_name", ""),
                "history_instructors": "; ".join(offering.get("instructors", [])),
                "history_instructors_raw": offering.get("instructors_raw", ""),
                "grading_status": grading.get("status", "") if isinstance(grading, dict) else "",
                "grading_message": grading.get("message", "") if isinstance(grading, dict) else "",
                "section_count": len(grading.get("sections", [])) if isinstance(grading, dict) else 0,
                "aggregate_total": aggregate.get("total", "") if isinstance(aggregate, dict) else "",
            }
            for grade, count in grades.items():
                offering_row[f"grade_{grade}"] = count
            offering_rows.append(offering_row)

            for section in grading.get("sections", []) if isinstance(grading, dict) else []:
                section_grades = section.get("grades", {})
                all_grades.update(section_grades.keys())
                section_row = {
                    "course_code": course.get("course_code", ""),
                    "course_name": course.get("course_name", ""),
                    "academic_year": offering.get("academic_year", ""),
                    "semester": offering.get("semester", ""),
                    "section": section.get("section", ""),
                    "section_label": section.get("label", ""),
                    "section_total": section.get("total", ""),
                }
                for grade, count in section_grades.items():
                    section_row[f"grade_{grade}"] = count
                    grade_long_rows.append(
                        {
                            "course_code": course.get("course_code", ""),
                            "course_name": course.get("course_name", ""),
                            "academic_year": offering.get("academic_year", ""),
                            "semester": offering.get("semester", ""),
                            "section": section.get("section", ""),
                            "grade": grade,
                            "count": count,
                        }
                    )
                section_rows.append(section_row)

    grade_fields = [f"grade_{grade}" for grade in sorted(all_grades)]
    write_csv(
        output_dir / f"running_courses_{tag}.csv",
        distinct_rows,
        [
            "course_code",
            "course_name",
            "department_names",
            "department_prefixes",
            "course_types",
            "content_categories",
            "current_instance_count",
            "current_instructors",
            "current_instructors_raw",
            "slot_labels",
            "slot_meetings",
            "venues",
            "registration_limits",
            "syllabus_matched",
            "historical_offering_count",
        ],
    )
    write_csv(
        output_dir / f"running_course_instances_{tag}.csv",
        instance_rows,
        [
            "course_code",
            "course_name",
            "department_name",
            "department_prefixes",
            "course_type",
            "content_category",
            "current_instructors",
            "current_instructors_raw",
            "slot_label",
            "slot_meetings",
            "slot_raw",
            "venue",
            "registration_limit",
            "restrictions",
            "syllabus_matched",
            "historical_offering_count",
        ],
    )
    write_csv(
        output_dir / "historical_offerings_with_grade_aggregates.csv",
        offering_rows,
        [
            "course_code",
            "course_name",
            "department_name",
            "academic_year",
            "academic_year_label",
            "semester",
            "semester_name",
            "history_instructors",
            "history_instructors_raw",
            "grading_status",
            "grading_message",
            "section_count",
            "aggregate_total",
            *grade_fields,
        ],
    )
    write_csv(
        output_dir / "grade_sections.csv",
        section_rows,
        [
            "course_code",
            "course_name",
            "academic_year",
            "semester",
            "section",
            "section_label",
            "section_total",
            *grade_fields,
        ],
    )
    write_csv(
        output_dir / "grade_counts_long.csv",
        grade_long_rows,
        ["course_code", "course_name", "academic_year", "semester", "section", "grade", "count"],
    )
    return {
        "running_courses": len(distinct_rows),
        "running_course_instances": len(instance_rows),
        "historical_offerings": len(offering_rows),
        "grade_sections": len(section_rows),
        "grade_count_rows": len(grade_long_rows),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--session-cookie", default=os.environ.get("ASC_JSESSIONID", ""))
    parser.add_argument("--base-dir", default=str(Path(__file__).resolve().parents[1]))
    parser.add_argument("--year", type=int, default=DEFAULT_YEAR)
    parser.add_argument("--semester", type=int, default=DEFAULT_SEMESTER)
    parser.add_argument("--sleep", type=float, default=0.08)
    parser.add_argument("--no-cache", action="store_true")
    parser.add_argument("--max-grade-queries", type=int, default=0, help="Debug cap; 0 means no cap.")
    parser.add_argument(
        "--browser-bridge-port",
        type=int,
        default=0,
        help="Fetch through a logged-in browser tab instead of a JSESSIONID (see BRIDGE_JS).",
    )
    parser.add_argument("--workers", type=int, default=1, help="Parallel grading fetches (bridge mode).")
    parser.add_argument(
        "--reuse-grading",
        default="",
        help="Previous grading_by_key.json; entries older than --reuse-before are reused instead of refetched.",
    )
    parser.add_argument(
        "--reuse-before",
        default="",
        help="YEAR-SEM cutoff for --reuse-grading, e.g. 2026-1 reuses only semesters before Autumn 2026.",
    )
    parser.add_argument(
        "--extra-grade-semester",
        default="",
        help="YEAR-SEM to query for every running course even if its syllabus history omits it (e.g. 2026-1).",
    )
    args = parser.parse_args()

    bridge: BrowserBridge | None = None
    if args.browser_bridge_port:
        bridge = BrowserBridge(args.browser_bridge_port)
        print(f"Browser bridge listening on 127.0.0.1:{args.browser_bridge_port}. Run this in the ASC tab:")
        print(BRIDGE_JS.replace("__PORT__", str(args.browser_bridge_port)).replace("__WORKERS__", str(max(1, args.workers))))
        sys.stdout.flush()
    elif not args.session_cookie:
        print("ASC_JSESSIONID is required. Export it or pass --session-cookie.", file=sys.stderr)
        return 2
    tag = f"{args.year}_{args.semester}"

    base_dir = Path(args.base_dir)
    cache_dir = base_dir / "cache" / "html"
    output_dir = base_dir / "outputs"
    cache_dir.mkdir(parents=True, exist_ok=True)
    output_dir.mkdir(parents=True, exist_ok=True)

    client = AscClient(args.session_cookie, cache_dir, sleep_seconds=args.sleep, bridge=bridge)
    print("Bootstrapping ASC session...")
    menu_html = client.bootstrap()
    token = find_security_token(menu_html)
    token_qs = f"?{token}" if token else ""
    client.warm_academic_session(token, args.year, args.semester)

    print(f"Fetching running department list for {args.year}-{args.year + 1} semester {args.semester}...")
    running_depts_html = client.fetch(
        f"{BASE_ACADEMIC}/utility/allDept.jsp{token_qs}",
        method="POST",
        data={"year": args.year, "semester": args.semester, "submit": "GO"},
        referer=f"{BASE_ACADMENU}/menu.jsp",
        cache_name=f"running_departments_{args.year}_{args.semester}.html",
        use_cache=not args.no_cache,
    )
    assert_not_invalid_access(running_depts_html, "running departments")
    running_departments = parse_running_departments(running_depts_html)
    if not running_departments:
        raise RuntimeError("No running departments parsed.")
    write_json(output_dir / f"running_departments_{tag}.json", running_departments)
    print(f"Parsed {len(running_departments)} running departments.")

    running_courses: list[dict[str, Any]] = []
    for idx, dept in enumerate(running_departments, start=1):
        href = dept["href"]
        cache_name = f"running_courses_{args.year}_{args.semester}_{safe_slug(dept['deptcd'])}.html"
        source = client.fetch(
            href,
            referer=f"{BASE_ACADEMIC}/utility/allDept.jsp",
            cache_name=cache_name,
            use_cache=not args.no_cache,
        )
        assert_not_invalid_access(source, f"running courses {dept['deptcd']}")
        courses = parse_running_courses(source, dept, args.year, args.semester)
        running_courses.extend(courses)
        print(f"[running {idx:02d}/{len(running_departments)}] {dept['name']}: {len(courses)} courses")

    print("Fetching syllabus department list...")
    syllabus_home = client.fetch(
        f"{BASE_ACADEMIC}/CourseRegistration/Common/newallCourse.jsp{token_qs}",
        referer=f"{BASE_ACADMENU}/menu.jsp",
        cache_name="syllabus_departments.html",
        use_cache=not args.no_cache,
    )
    assert_not_invalid_access(syllabus_home, "syllabus departments")
    syllabus_departments = parse_syllabus_departments(syllabus_home)
    write_json(output_dir / "syllabus_departments.json", syllabus_departments)
    print(f"Parsed {len(syllabus_departments)} syllabus departments.")

    syllabus_records: list[dict[str, Any]] = []
    for idx, dept in enumerate(syllabus_departments, start=1):
        cache_name = f"syllabus_{safe_slug(dept['deptcd'] + '_' + dept['name'])}.html"
        source = client.fetch(
            f"{BASE_ACADEMIC}/CourseRegistration/Common/allCourse.jsp",
            method="POST",
            data={"view": dept.get("view", ""), "deptcd": dept["deptcd"], "deptname": dept["name"]},
            referer=f"{BASE_ACADEMIC}/CourseRegistration/Common/newallCourse.jsp",
            cache_name=cache_name,
            use_cache=not args.no_cache,
            timeout=90,
        )
        assert_not_invalid_access(source, f"syllabus {dept['name']}")
        records = parse_syllabus_courses(source, dept)
        syllabus_records.extend(records)
        print(f"[syllabus {idx:02d}/{len(syllabus_departments)}] {dept['name']}: {len(records)} courses")

    syllabus_by_code = merge_syllabus_by_code(syllabus_records)
    write_json(output_dir / "syllabus_courses_by_code.json", syllabus_by_code)

    unique_grade_keys: dict[tuple[str, int, int], dict[str, Any]] = {}
    matched = 0
    for course in running_courses:
        code = course["course_code"]
        syllabus = syllabus_by_code.get(code)
        course["syllabus_matched"] = bool(syllabus)
        course["syllabus"] = syllabus or {}
        course["historical_offerings"] = []
        if not syllabus:
            continue
        matched += 1
        for offering in syllabus.get("offerings", []):
            if offering.get("parse_status") != "ok":
                continue
            enriched = dict(offering)
            course["historical_offerings"].append(enriched)
            unique_grade_keys[(code, int(enriched["academic_year"]), int(enriched["semester"]))] = {
                "course_code": code,
                "academic_year": int(enriched["academic_year"]),
                "semester": int(enriched["semester"]),
            }

    extra_sem: tuple[int, int] | None = None
    if args.extra_grade_semester:
        extra_year, extra_semester = (int(part) for part in args.extra_grade_semester.split("-"))
        extra_sem = (extra_year, extra_semester)
        for course in running_courses:
            code = course["course_code"]
            unique_grade_keys.setdefault(
                (code, extra_year, extra_semester),
                {"course_code": code, "academic_year": extra_year, "semester": extra_semester},
            )

    print(
        f"Matched {matched}/{len(running_courses)} running courses to syllabus. "
        f"Unique grading queries: {len(unique_grade_keys)}"
    )

    grading_by_key: dict[str, dict[str, Any]] = {}
    if args.reuse_grading:
        cutoff = tuple(int(part) for part in args.reuse_before.split("-")) if args.reuse_before else (9999, 9)
        previous = json.loads(Path(args.reuse_grading).read_text(encoding="utf-8"))
        for key, value in previous.items():
            _code, year_s, sem_s = key.split("|")
            if (int(year_s), int(sem_s)) >= cutoff:
                continue
            if value.get("status") not in ("available", "not_offered"):
                continue
            wanted = (_code, int(year_s), int(sem_s))
            if wanted in unique_grade_keys:
                grading_by_key[key] = value
        print(f"Reusing {len(grading_by_key)} grading results from {args.reuse_grading} (before {args.reuse_before}).")

    grade_items = [
        item
        for item in unique_grade_keys.values()
        if f"{item['course_code']}|{item['academic_year']}|{item['semester']}" not in grading_by_key
    ]
    if args.max_grade_queries:
        grade_items = grade_items[: args.max_grade_queries]

    def fetch_grading(item: dict[str, Any]) -> tuple[str, dict[str, Any]]:
        code = item["course_code"]
        year = item["academic_year"]
        semester = item["semester"]
        cache_name = f"grading_{year}_{semester}_{safe_slug(code)}.html"
        params = {
            "year": year,
            "semester": semester,
            "txtcrsecode": code,
            "submit": "SUBMIT",
        }
        source = client.fetch(
            f"{BASE_ACADEMIC}/Grading/statistics/gradstatforcrse.jsp",
            method="GET",
            data=params,
            referer=f"{BASE_ACADEMIC}/Grading/statistics/gradstatistics.jsp",
            cache_name=cache_name,
            use_cache=not args.no_cache,
            timeout=60,
        )
        return f"{code}|{year}|{semester}", parse_grading_stats(source, code, year, semester)

    from concurrent.futures import ThreadPoolExecutor

    workers = max(1, args.workers) if bridge is not None else 1
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for idx, (key, stats) in enumerate(pool.map(fetch_grading, grade_items), start=1):
            grading_by_key[key] = stats
            if idx == 1 or idx % 100 == 0 or idx == len(grade_items):
                available = sum(1 for value in grading_by_key.values() if value.get("status") == "available")
                print(f"[grading {idx}/{len(grade_items)}] available={available} last={key} {stats['status']}")
                sys.stdout.flush()

    if extra_sem is not None:
        # Attach the forced semester as a history row when ASC has grades for it
        # but the syllabus offering list has not caught up yet.
        for course in running_courses:
            code = course["course_code"]
            has_row = any(
                (int(o.get("academic_year", 0)), int(o.get("semester", 0))) == extra_sem
                for o in course["historical_offerings"]
            )
            stats = grading_by_key.get(f"{code}|{extra_sem[0]}|{extra_sem[1]}", {})
            if not has_row and stats.get("status") == "available":
                course["historical_offerings"].insert(
                    0,
                    {
                        "parse_status": "ok",
                        "academic_year": extra_sem[0],
                        "academic_year_label": academic_year_label(extra_sem[0]),
                        "semester": extra_sem[1],
                        "semester_name": semester_name(extra_sem[1]),
                        "instructors_raw": "",
                        "instructors": [],
                        "raw": "added from grading statistics",
                    },
                )

    for course in running_courses:
        for offering in course.get("historical_offerings", []):
            key = f"{course['course_code']}|{offering.get('academic_year')}|{offering.get('semester')}"
            offering["grading"] = grading_by_key.get(
                key,
                {
                    "status": "not_queried",
                    "message": "Not queried in this run",
                    "sections": [],
                    "aggregate": {"total": 0, "grades": {}},
                },
            )

    dataset = {
        "metadata": {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "source": "IITB ASC",
            "running_year": args.year,
            "running_year_label": academic_year_label(args.year),
            "running_semester": args.semester,
            "running_semester_name": semester_name(args.semester),
            "running_departments_count": len(running_departments),
            "running_course_instances_count": len(running_courses),
            "running_courses_count": 0,
            "syllabus_departments_count": len(syllabus_departments),
            "syllabus_course_records_count": len(syllabus_records),
            "unique_syllabus_courses_count": len(syllabus_by_code),
            "matched_running_course_instances_count": matched,
            "matched_running_courses_count": 0,
            "unique_grading_queries_count": len(unique_grade_keys),
            "queried_grading_count": len(grading_by_key),
        },
        "departments": running_departments,
        "courses": running_courses,
        "grading_by_key": grading_by_key,
    }
    dataset["distinct_courses"] = build_distinct_courses(running_courses)
    dataset["metadata"]["running_courses_count"] = len(dataset["distinct_courses"])
    dataset["metadata"]["matched_running_courses_count"] = sum(
        1 for course in dataset["distinct_courses"] if course.get("syllabus_matched")
    )

    write_json(output_dir / f"asc_course_grades_{tag}.json", dataset)
    write_json(output_dir / "grading_by_key.json", grading_by_key)
    export_counts = build_exports(dataset, output_dir, tag)

    status_counts: dict[str, int] = {}
    for value in grading_by_key.values():
        status_counts[value.get("status", "unknown")] = status_counts.get(value.get("status", "unknown"), 0) + 1

    summary = {
        **dataset["metadata"],
        "grading_status_counts": status_counts,
        "exports": export_counts,
        "output_files": [
            f"asc_course_grades_{tag}.json",
            f"running_courses_{tag}.csv",
            f"running_course_instances_{tag}.csv",
            "historical_offerings_with_grade_aggregates.csv",
            "grade_sections.csv",
            "grade_counts_long.csv",
            f"running_departments_{tag}.json",
            "syllabus_courses_by_code.json",
            "grading_by_key.json",
        ],
    }
    write_json(output_dir / "extraction_summary.json", summary)
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
