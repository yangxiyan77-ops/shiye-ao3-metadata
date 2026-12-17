"""离线一键导出。仅解析一次，所有格式共用同一批记录。"""
import json
import time
from collections import Counter
from datetime import datetime, timezone
from importlib.metadata import version
from pathlib import Path
from tempfile import mkdtemp

from .exchange import envelope
from .export import write_csv, write_json
from .pipeline import process
from .schema import FIELDS


def run_bundle(inputs: list[Path], output_root: Path) -> Path:
    if not inputs:
        raise ValueError("请选择输入")
    started = datetime.now(timezone.utc)
    timer = time.monotonic()
    batch = process(inputs, allow_json=True)
    rows = [row.to_dict() for row in batch.rows]
    count = len(rows)
    coverage = {}
    for key in FIELDS:
        n = sum(row[key] is not None for row in rows)
        coverage[key] = dict(present=n, missing=count-n, rate=n/count if count else 0.0)
    package = envelope(batch.snapshots)
    output_root.mkdir(parents=True, exist_ok=True)
    dest = Path(mkdtemp(prefix=started.strftime("AO3-%Y%m%d-%H%M%S-"), dir=output_root))
    write_json(rows, dest/"library.json")
    write_csv(rows, dest/"library.csv")

    def save(name, data):
        (dest/name).write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf8")

    save("library.sources.json", dict(records=batch.provenance, errors=batch.errors))
    save("exchange.json", package)
    report = dict(
        version=version("ao3-metadata-extractor"), started_at=started.isoformat(),
        elapsed_seconds=round(time.monotonic()-timer, 4), scanned_files=batch.files,
        valid_inputs=len({s.file for s in batch.snapshots}), skipped_resources=batch.skipped_resources,
        raw_records=len(batch.snapshots), duplicates=batch.duplicates, records=count,
        failed=batch.failed, errors=batch.errors, warnings=batch.warnings, coverage=coverage,
        missing_fields={k:v["missing"] for k,v in coverage.items() if v["missing"]},
        conflicts=[dict(work_id=a["work_id"], fields=a["conflicts"])
                   for a in batch.provenance if a["conflicts"]],
        sources=dict(Counter(s.kind for s in batch.snapshots)),
        excluded_from_exchange=len(batch.snapshots)-len(package["snapshots"]),
    )
    save("extraction_report.json", report)
    return dest
