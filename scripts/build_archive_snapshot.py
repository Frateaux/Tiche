"""Builds a compact, validated JSON archive snapshot from the historical CSV."""

from __future__ import annotations

import csv
import json
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT_DIR / "archivio_superenalotto_completo.csv"
SNAPSHOT_PATH = ROOT_DIR / "public" / "data" / "historical_draws.json"


@dataclass(frozen=True)
class DrawRecord:
    """Validated SuperEnalotto draw record."""

    date_iso: str
    date_display: str
    concorso: str | None
    numbers: list[int]
    jolly: int | None
    super_star: int | None

    def to_dict(self) -> dict[str, Any]:
        """Serialize draw record for JSON snapshot output."""
        return {
            "dateIso": self.date_iso,
            "dateDisplay": self.date_display,
            "concorso": self.concorso,
            "numbers": self.numbers,
            "jolly": self.jolly,
            "superStar": self.super_star,
        }


def parse_optional_ball(raw_value: str | None, field_name: str, line_no: int) -> int | None:
    """Parse an optional ball number in range 1..90."""
    if raw_value is None:
        return None
    cleaned = raw_value.strip()
    if not cleaned:
        return None
    val = int(cleaned)
    if not 1 <= val <= 90:
        raise ValueError(f"Line {line_no}: {field_name} out of range 1..90: {val}")
    return val


def parse_csv_archive(csv_path: Path = CSV_PATH) -> list[DrawRecord]:
    """Read, validate, deduplicate, and sort all historical draws descending by date."""
    if not csv_path.exists():
        raise FileNotFoundError(f"CSV archive not found: {csv_path}")

    seen_dates: set[str] = set()
    records: list[DrawRecord] = []

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle, delimiter=";")
        required_cols = {"Data", "Concorso", "N1", "N2", "N3", "N4", "N5", "N6", "Jolly", "SuperStar"}
        if not reader.fieldnames or not required_cols.issubset(set(reader.fieldnames)):
            raise ValueError(f"Invalid CSV header: {reader.fieldnames}")

        for line_no, row in enumerate(reader, start=2):
            date_display = (row.get("Data") or "").strip()
            if not date_display:
                continue
            parsed_date = datetime.strptime(date_display, "%d/%m/%Y").date()
            date_iso = parsed_date.isoformat()

            if date_iso in seen_dates:
                raise ValueError(f"Line {line_no}: duplicate draw date {date_iso}")
            seen_dates.add(date_iso)

            nums = [int((row[f"N{i}"] or "").strip()) for i in range(1, 7)]
            if len(set(nums)) != 6 or any(not 1 <= n <= 90 for n in nums):
                raise ValueError(f"Line {line_no}: invalid six numbers {nums}")
            nums.sort()

            concorso_raw = (row.get("Concorso") or "").strip()
            concorso = concorso_raw if concorso_raw else None
            jolly = parse_optional_ball(row.get("Jolly"), "Jolly", line_no)
            super_star = parse_optional_ball(row.get("SuperStar"), "SuperStar", line_no)

            records.append(
                DrawRecord(
                    date_iso=date_iso,
                    date_display=date_display,
                    concorso=concorso,
                    numbers=nums,
                    jolly=jolly,
                    super_star=super_star,
                )
            )

    records.sort(key=lambda r: r.date_iso, reverse=True)
    return records


def build_snapshot(csv_path: Path = CSV_PATH, output_path: Path = SNAPSHOT_PATH) -> dict[str, Any]:
    """Generate compact JSON snapshot from validated CSV archive."""
    records = parse_csv_archive(csv_path)
    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "count": len(records),
        "latestDateIso": records[0].date_iso if records else None,
        "latestDateDisplay": records[0].date_display if records else None,
        "draws": [r.to_dict() for r in records],
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return payload


if __name__ == "__main__":
    result = build_snapshot()
    print(
        f"Snapshot built: {result['count']} draws, latest={result['latestDateIso']} -> {SNAPSHOT_PATH}"
    )
