"""命令行入口。写临时文件后原子发布，避免失败时留下半份结果。"""

import argparse
import json
import logging
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from .export import write_csv, write_json
from .pipeline import Batch, process

LOG = logging.getLogger(__name__)


def publish(batch: Batch, target: Path, force: bool = False, *, audit: bool = False) -> None:
    writer = {".csv": write_csv, ".json": write_json}[target.suffix.lower()]
    target.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=target.parent, delete=False) as handle:
        tmp = Path(handle.name)
    try:
        if audit:
            report = {"files": batch.files, "cards": batch.cards,
                      "skipped_resources": batch.skipped_resources,
                      "duplicates": batch.duplicates, "errors": batch.errors,
                      "records": batch.provenance}
            tmp.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n",
                           encoding="utf-8")
        else:
            writer([row.to_dict() for row in batch.rows], tmp)
        if force:
            os.replace(tmp, target)
        else:
            os.link(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="ao3meta", description="AO3 metadata / 元数据提取")
    parser.add_argument("inputs", nargs="+", help="Work, listing, EPUB or directory / 单篇、列表、EPUB 或目录")
    parser.add_argument("--provenance", type=Path, help="Offline field sources and conflicts / 离线来源与冲突 JSON")
    output = parser.add_mutually_exclusive_group(required=True)
    output.add_argument("-o", "--output", type=Path, help="output.json or output.csv")
    output.add_argument("--bundle", type=Path, help="Offline output folder / 一次生成数据、来源及报告")
    parser.add_argument("--force", action="store_true", help="replace output / 覆盖已有导出")
    parser.add_argument("--online", action="store_true", help="one public AO3 work URL / 单个公开链接")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    if args.bundle:
        if args.online or args.force or args.provenance or any("://" in p for p in args.inputs):
            parser.error("--bundle requires local paths without --online, --force or --provenance")
        from .product import run_bundle
        try:
            dest = run_bundle([Path(p) for p in args.inputs], args.bundle)
            report = json.loads((dest/"extraction_report.json").read_text(encoding="utf8"))
            print(dest)
            return 1 if report["failed"] or not report["records"] else 0
        except (OSError, ValueError) as exc:
            LOG.error("bundle failed: %s", type(exc).__name__)
            return 1
    target = args.output
    if target.suffix.lower() not in {".json", ".csv"}:
        parser.error("output must end in .json or .csv")
    outputs = [target]
    if args.provenance is not None:
        if args.online or args.provenance.suffix.lower() != ".json":
            parser.error("--provenance requires offline input and a .json path")
        if args.provenance.resolve() == target.resolve():
            parser.error("use distinct output and provenance paths")
        outputs.append(args.provenance)
    for path in outputs:
        if path.is_symlink() or (path.exists() and (not args.force or not path.is_file())):
            parser.error("output exists or is unsafe; use --force only for a regular file")
    if args.online and len(args.inputs) != 1:
        parser.error("--online accepts exactly one public URL")
    if not args.online and any("://" in value for value in args.inputs):
        parser.error("URLs require --online")
    if not args.online and any(Path(value).resolve() == path.resolve()
                               for value in args.inputs for path in outputs):
        parser.error("output cannot overwrite an input")
    try:
        if args.online:
            from .online import OnlineError, fetch

            batch = Batch()
            try:
                batch.add(fetch(args.inputs[0]), 1)
            except OnlineError as exc:
                LOG.error("%s", exc)
                return 1
        else:
            batch = process([Path(value) for value in args.inputs])
            LOG.info("files=%d cards=%d skipped_resources=%d",
                     batch.files, batch.cards, batch.skipped_resources)
        LOG.info("records=%d duplicates=%d warnings=%d failed=%d",
                 len(batch.rows), batch.duplicates, batch.warnings, batch.failed)
        if not batch.rows:
            LOG.error("no usable records; output unchanged")
            return 1
        publish(batch, target, args.force)
        if args.provenance is not None:
            publish(batch, args.provenance, args.force, audit=True)
        return 1 if batch.failed else 0
    except (OSError, ValueError) as exc:
        LOG.error("operation failed: %s", type(exc).__name__)
        return 1
