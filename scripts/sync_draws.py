"""Autonomous SuperEnalotto draw synchronization agent (superenalotto.net + superenalotto.com)."""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import shutil
import sys
import urllib.error
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from build_archive_snapshot import CSV_PATH, SNAPSHOT_PATH, DrawRecord, build_snapshot, parse_csv_archive

ITALIAN_MONTHS = {
    "gennaio": 1,
    "febbraio": 2,
    "marzo": 3,
    "aprile": 4,
    "maggio": 5,
    "giugno": 6,
    "luglio": 7,
    "agosto": 8,
    "settembre": 9,
    "ottobre": 10,
    "novembre": 11,
    "dicembre": 12,
}


def fetch_text(url: str, timeout: int = 15) -> str:
    """Fetch HTML/text payload with browser-like headers."""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
            ),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "it-IT,it;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def extract_draws_from_superenalotto_net(html: str) -> list[DrawRecord]:
    """Parse draw table rows from superenalotto.net yearly archive HTML."""
    rows = re.findall(r"<tr\b[^>]*>([\s\S]*?)</tr>", html, flags=re.IGNORECASE)
    parsed: list[DrawRecord] = []

    for row in rows:
        date_match = re.search(r'/estrazioni/(\d{2})-(\d{2})-(\d{4})"', row)
        if not date_match:
            continue
        day, month, year = int(date_match.group(1)), int(date_match.group(2)), int(date_match.group(3))
        try:
            dt = date(year, month, day)
        except ValueError:
            continue

        main_raw = re.findall(r"<li>\s*(\d{1,2})\s*</li>", row)
        if len(main_raw) != 6:
            continue
        nums = sorted(int(x) for x in main_raw)
        if len(set(nums)) != 6 or any(not 1 <= n <= 90 for n in nums):
            continue

        conc_match = re.search(r'<span\s+class="drawNumber"[^>]*>\s*(\d+)/\d+\s*</span>', row)
        concorso = conc_match.group(1) if conc_match else None

        jolly_match = re.search(r'<li\s+class="jolly">\s*(\d{1,2})\s*</li>', row)
        ss_match = re.search(r'<li\s+class="superstar">\s*(\d{1,2})\s*</li>', row)
        jolly = int(jolly_match.group(1)) if jolly_match else None
        super_star = int(ss_match.group(1)) if ss_match else None
        if jolly is not None and not 1 <= jolly <= 90:
            jolly = None
        if super_star is not None and not 1 <= super_star <= 90:
            super_star = None

        parsed.append(
            DrawRecord(
                date_iso=dt.isoformat(),
                date_display=dt.strftime("%d/%m/%Y"),
                concorso=concorso,
                numbers=nums,
                jolly=jolly,
                super_star=super_star,
            )
        )
    return parsed


def extract_draws_from_superenalotto_com(html: str) -> list[DrawRecord]:
    """Parse draw blocks from superenalotto.com yearly archive HTML."""
    blocks = re.split(r'<div\s+class="boxArchiveNumbers">', html)
    parsed: list[DrawRecord] = []

    for block in blocks[1:]:
        date_match = re.search(
            r'<div\s+class="boxarchiveDate">\s*(\d{1,2})\s+([a-zA-Zàèéìòù]+)\s+(\d{4})\s*</div>',
            block,
        )
        if not date_match:
            continue
        day = int(date_match.group(1))
        month_name = date_match.group(2).strip().lower()
        year = int(date_match.group(3))
        month = ITALIAN_MONTHS.get(month_name)
        if not month:
            continue
        try:
            dt = date(year, month, day)
        except ValueError:
            continue

        main_raw = re.findall(r'<div\s+class="boxArchiveNumber">\s*(\d{1,2})\s*</div>', block)
        if len(main_raw) != 6:
            continue
        nums = sorted(int(x) for x in main_raw)
        if len(set(nums)) != 6 or any(not 1 <= n <= 90 for n in nums):
            continue

        jolly_match = re.search(r'<div\s+class="boxArchiveNumber\s+boxArchiveNumberRed">\s*(\d{1,2})', block)
        ss_match = re.search(r'<div\s+class="boxArchiveNumber\s+boxArchiveNumberstar">\s*(\d{1,2})', block)
        jolly = int(jolly_match.group(1)) if jolly_match else None
        super_star = int(ss_match.group(1)) if ss_match else None
        if jolly is not None and not 1 <= jolly <= 90:
            jolly = None
        if super_star is not None and not 1 <= super_star <= 90:
            super_star = None

        parsed.append(
            DrawRecord(
                date_iso=dt.isoformat(),
                date_display=dt.strftime("%d/%m/%Y"),
                concorso=None,
                numbers=nums,
                jolly=jolly,
                super_star=super_star,
            )
        )
    return parsed


def fetch_new_draws_from_public_sources(latest_date_iso: str) -> list[DrawRecord]:
    """Fetch draws newer than latest_date_iso from superenalotto.net (primary) + superenalotto.com (backup)."""
    found: dict[str, DrawRecord] = {}
    today_dt = date.today()
    today_iso = today_dt.isoformat()
    start_year = max(2006, int(latest_date_iso[:4]))

    for year in range(start_year, today_dt.year + 1):
        # Backup source first, then primary source overwrites if it also has concorso number
        for url, parser_fn in (
            (f"https://www.superenalotto.com/risultati/{year}", extract_draws_from_superenalotto_com),
            (f"https://www.superenalotto.net/risultati/{year}", extract_draws_from_superenalotto_net),
        ):
            try:
                html = fetch_text(url)
                for rec in parser_fn(html):
                    if latest_date_iso < rec.date_iso <= today_iso:
                        existing = found.get(rec.date_iso)
                        if not existing or (rec.concorso and not existing.concorso):
                            found[rec.date_iso] = rec
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                print(f"[WARN] Could not read {url}: {exc}", file=sys.stderr)

    return sorted(found.values(), key=lambda r: r.date_iso, reverse=True)


def write_csv_archive(records: list[DrawRecord], csv_path: Path = CSV_PATH) -> None:
    """Safely rewrite CSV archive (newest first) using a backup copy."""
    backup_path = csv_path.with_suffix(".csv.bak")
    if csv_path.exists():
        shutil.copy2(csv_path, backup_path)

    sorted_records = sorted(records, key=lambda r: r.date_iso, reverse=True)
    with csv_path.open("w", encoding="utf-8", newline="\n") as handle:
        writer = csv.writer(handle, delimiter=";", lineterminator="\n")
        writer.writerow(["Data", "Concorso", "N1", "N2", "N3", "N4", "N5", "N6", "Jolly", "SuperStar"])
        for rec in sorted_records:
            writer.writerow(
                [
                    rec.date_display,
                    rec.concorso or "",
                    *rec.numbers,
                    rec.jolly if rec.jolly is not None else "",
                    rec.super_star if rec.super_star is not None else "",
                ]
            )
    if backup_path.exists():
        backup_path.unlink()


def push_new_draws_to_firestore(new_draws: list[DrawRecord]) -> None:
    """Optionally push newly discovered draws into Cloud Firestore if admin credentials exist."""
    sa_json = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if not sa_json or not new_draws:
        return
    try:
        import firebase_admin  # type: ignore
        from firebase_admin import credentials, firestore  # type: ignore
    except ImportError:
        print("[INFO] firebase-admin not installed; skipping Firestore sync.", file=sys.stderr)
        return

    cred = credentials.Certificate(json.loads(sa_json))
    if not firebase_admin._apps:
        firebase_admin.initialize_app(cred)
    db = firestore.client()
    batch = db.batch()
    for rec in new_draws:
        doc_ref = db.collection("draws").document(rec.date_iso)
        batch.set(
            doc_ref,
            {
                "dateIso": rec.date_iso,
                "dateDisplay": rec.date_display,
                "concorso": rec.concorso,
                "numbers": rec.numbers,
                "jolly": rec.jolly,
                "superStar": rec.super_star,
                "source": "github_actions_agent",
                "updatedAt": datetime.now(timezone.utc).isoformat(),
            },
            merge=True,
        )
    batch.commit()
    print(f"Synced {len(new_draws)} new draws to Cloud Firestore.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Tiche autonomous SuperEnalotto archive agent")
    parser.add_argument("--verify-only", action="store_true", help="Validate CSV and rebuild JSON snapshot without network calls")
    parser.add_argument("--dry-run", action="store_true", help="Check remote feeds without modifying CSV or Firestore")
    args = parser.parse_args()

    existing = parse_csv_archive(CSV_PATH)
    latest_date_iso = existing[0].date_iso if existing else "1997-01-01"
    print(f"Archive loaded: {len(existing)} draws, latest={latest_date_iso}")

    if args.verify_only:
        snapshot = build_snapshot(CSV_PATH, SNAPSHOT_PATH)
        print(f"Verify-only OK: {snapshot['count']} draws in {SNAPSHOT_PATH}")
        return 0

    new_draws = fetch_new_draws_from_public_sources(latest_date_iso)
    if not new_draws:
        print("Archive is already up to date (no newer draws returned by public sources).")
        build_snapshot(CSV_PATH, SNAPSHOT_PATH)
        return 0

    print(f"Found {len(new_draws)} new draw(s):")
    for rec in new_draws:
        print(f"  - {rec.date_display} ({rec.date_iso}) #{rec.concorso or '-'}: {rec.numbers} J:{rec.jolly} SS:{rec.super_star}")

    if args.dry_run:
        return 0

    merged_by_date = {r.date_iso: r for r in existing}
    for rec in new_draws:
        merged_by_date[rec.date_iso] = rec

    write_csv_archive(list(merged_by_date.values()), CSV_PATH)
    build_snapshot(CSV_PATH, SNAPSHOT_PATH)
    push_new_draws_to_firestore(new_draws)
    print("CSV, JSON snapshot, and Firestore sync completed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
