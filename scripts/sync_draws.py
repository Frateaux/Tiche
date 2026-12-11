"""Synchronizes missing SuperEnalotto draws from GNTN/Sisal feed into CSV, JSON snapshot, and Firestore."""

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

GNTN_ENDPOINTS = (
    "https://www.gntn-pgd.it/gntn-info-web/rest/gioco/superenalotto/estrazioni/archivio",
    "https://www.gntn-pgd.it/gntn-info-web/rest/gioco/superenalotto/estrazioni/ultimoconcorso",
)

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


def fetch_json(url: str, timeout: int = 15) -> Any:
    """Fetch JSON payload with browser-like headers."""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; TicheSuperEnalottoBot/1.0)",
            "Accept": "application/json, text/plain, */*",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def parse_gntn_date(raw_date: Any) -> date | None:
    """Parse Unix epoch milliseconds, ISO date, or DD/MM/YYYY date from GNTN payloads."""
    if isinstance(raw_date, (int, float)):
        ts = raw_date / 1000.0 if raw_date > 1e11 else float(raw_date)
        return datetime.fromtimestamp(ts, tz=timezone.utc).date()
    if isinstance(raw_date, str):
        text = raw_date.strip()
        for fmt in ("%Y-%m-%d", "%d/%m/%Y"):
            try:
                return datetime.strptime(text[:10], fmt).date()
            except ValueError:
                continue
    return None


def extract_draws_from_gntn_payload(payload: Any) -> list[DrawRecord]:
    """Normalize diverse GNTN/Sisal REST structures into validated DrawRecord objects."""
    candidates: list[dict[str, Any]] = []
    if isinstance(payload, list):
        candidates = [item for item in payload if isinstance(item, dict)]
    elif isinstance(payload, dict):
        for key in ("concorsi", "estrazioni", "items", "data"):
            nested = payload.get(key)
            if isinstance(nested, list):
                candidates.extend(item for item in nested if isinstance(item, dict))
        if not candidates:
            candidates.append(payload)

    parsed: list[DrawRecord] = []
    for item in candidates:
        raw_date = item.get("dataEstrazione") or item.get("data") or item.get("date")
        dt = parse_gntn_date(raw_date)
        if dt is None:
            continue

        combo = item.get("combinazioneVincente") if isinstance(item.get("combinazioneVincente"), dict) else item
        raw_nums = combo.get("estratti") or combo.get("numeri") or combo.get("numbers")
        if not isinstance(raw_nums, list) or len(raw_nums) != 6:
            continue
        try:
            nums = sorted(int(x) for x in raw_nums)
        except (TypeError, ValueError):
            continue
        if len(set(nums)) != 6 or any(not 1 <= n <= 90 for n in nums):
            continue

        jolly_raw = combo.get("numeroJolly") or combo.get("jolly") or item.get("jolly")
        ss_raw = combo.get("superstar") or combo.get("superStar") or item.get("superstar")
        try:
            jolly = int(jolly_raw) if jolly_raw not in (None, "") else None
            super_star = int(ss_raw) if ss_raw not in (None, "") else None
        except (TypeError, ValueError):
            jolly, super_star = None, None

        if jolly is not None and not 1 <= jolly <= 90:
            jolly = None
        if super_star is not None and not 1 <= super_star <= 90:
            super_star = None

        concorso_obj = item.get("concorso")
        concorso = None
        if isinstance(concorso_obj, dict) and concorso_obj.get("numero") is not None:
            concorso = str(concorso_obj["numero"])
        elif concorso_obj not in (None, ""):
            concorso = str(concorso_obj)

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


def fetch_new_draws_from_superenalotto_com(latest_date_iso: str) -> list[DrawRecord]:
    """Query superenalotto.com yearly result pages for draws newer than latest_date_iso."""
    found: dict[str, DrawRecord] = {}
    today_dt = date.today()
    today_iso = today_dt.isoformat()
    start_year = max(2006, int(latest_date_iso[:4]))

    for year in range(start_year, today_dt.year + 1):
        url = f"https://www.superenalotto.com/risultati/{year}"
        try:
            html = fetch_text(url)
            for rec in extract_draws_from_superenalotto_com(html):
                if latest_date_iso < rec.date_iso <= today_iso:
                    found[rec.date_iso] = rec
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            print(f"[WARN] Could not read {url}: {exc}", file=sys.stderr)

    return sorted(found.values(), key=lambda r: r.date_iso, reverse=True)


def fetch_new_draws_from_gntn(latest_date_iso: str) -> list[DrawRecord]:
    """Query GNTN endpoints and return validated draws newer than latest_date_iso."""
    found: dict[str, DrawRecord] = {}
    today_iso = date.today().isoformat()

    for url in GNTN_ENDPOINTS:
        try:
            payload = fetch_json(url)
            for rec in extract_draws_from_gntn_payload(payload):
                if latest_date_iso < rec.date_iso <= today_iso:
                    found[rec.date_iso] = rec
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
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
                "source": "github_actions_gntn",
                "updatedAt": datetime.now(timezone.utc).isoformat(),
            },
            merge=True,
        )
    batch.commit()
    print(f"Synced {len(new_draws)} new draws to Cloud Firestore.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Tiche SuperEnalotto archive sync")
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

    new_draws = fetch_new_draws_from_superenalotto_com(latest_date_iso)
    if not new_draws:
        new_draws = fetch_new_draws_from_gntn(latest_date_iso)
    if not new_draws:
        print("Archive is already up to date (no newer draws returned by remote feed).")
        build_snapshot(CSV_PATH, SNAPSHOT_PATH)
        return 0

    print(f"Found {len(new_draws)} new draw(s):")
    for rec in new_draws:
        print(f"  - {rec.date_display} ({rec.date_iso}): {rec.numbers} J:{rec.jolly} SS:{rec.super_star}")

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
