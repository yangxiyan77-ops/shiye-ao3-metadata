"""Windows 离线交互菜单入口。只读取本地路径，不联网、不自动安装依赖。"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

REPORT_NAME = "extraction_report.json"
REPORT_INT_FIELDS = (
    "scanned_files",
    "valid_inputs",
    "raw_records",
    "duplicates",
    "records",
    "failed",
    "warnings",
)
MENU_TEXT = """AO3 元数据提取工具（离线）

请选择功能：
  1. 单个 HTML / EPUB
  2. 多个 fandom 列表页
  3. 文件夹
  4. JSON 导入
  5. 合并多个 JSON
  6. 查看 extraction_report.json
  7. 打开输出文件夹
  0. 退出

支持拖放路径和一次输入多个路径（含空格或中文的路径请保留双引号）。"""

LAST_OUTPUT: Path | None = None


def default_output_root() -> Path:
    """默认输出目录为当前工作目录下的 output。"""
    return Path.cwd() / "output"


def parse_paths(text: str) -> list[Path]:
    """解析拖放或粘贴的一行路径，支持双引号、单引号与多个输入。"""
    if text is None:
        return []
    value = str(text)
    tokens: list[str] = []
    buffer: list[str] = []
    started = False
    index = 0
    length = len(value)
    while index < length:
        char = value[index]
        if char == '"':
            if not started:
                quote = char
                started = True
                index += 1
                while index < length and value[index] != quote:
                    buffer.append(value[index])
                    index += 1
                if index >= length:
                    raise ValueError("路径引号未闭合")
                index += 1
                continue
            buffer.append(char)
            index += 1
            continue
        if char == "'":
            if not started and "'" in value[index + 1:]:
                quote = char
                started = True
                index += 1
                while index < length and value[index] != quote:
                    buffer.append(value[index])
                    index += 1
                if index >= length:
                    raise ValueError("路径引号未闭合")
                index += 1
                continue
            buffer.append(char)
            started = True
            index += 1
            continue
        if char.isspace():
            if started or buffer:
                token = "".join(buffer)
                if token:
                    tokens.append(token)
                buffer = []
                started = False
            index += 1
            continue
        buffer.append(char)
        started = True
        index += 1
    if started or buffer:
        token = "".join(buffer)
        if token:
            tokens.append(token)
    return [Path(token) for token in tokens]


def run_bundle(inputs: list[Path], output_root: Path) -> Path:
    """延迟导入产品模块，便于缺失时给出清晰错误，也便于测试替换。"""
    from .product import run_bundle as product_run_bundle

    return Path(product_run_bundle([Path(item) for item in inputs], Path(output_root)))


def validate_report(report: object) -> dict:
    """校验并返回 extraction_report.json 的结构。"""
    if not isinstance(report, dict):
        raise ValueError("extraction_report.json 顶层必须是 JSON 对象")
    for key in REPORT_INT_FIELDS:
        if key not in report:
            raise ValueError(f"extraction_report.json 缺少整数字段：{key}")
        if type(report[key]) is not int:
            raise ValueError(f"extraction_report.json 字段必须是整数：{key}")
    coverage = report.get("coverage")
    if not isinstance(coverage, dict):
        raise ValueError("extraction_report.json 缺少 coverage 对象")
    for field, item in coverage.items():
        if not isinstance(field, str) or not isinstance(item, dict):
            raise ValueError("extraction_report.json 的 coverage 格式无效")
        for key in ("present", "missing"):
            if key not in item or type(item[key]) is not int:
                raise ValueError(f"coverage 字段 {field} 缺少整数：{key}")
        if "rate" not in item or type(item["rate"]) not in (int, float) or isinstance(
            item["rate"], bool
        ):
            raise ValueError(f"coverage 字段 {field} 缺少数值：rate")
    return report


def load_report(path: Path | str) -> dict:
    """读取并校验本地报告；path 可以是文件或输出目录。"""
    target = Path(path)
    if target.is_dir():
        target = target / REPORT_NAME
    if not target.is_file():
        raise FileNotFoundError(f"找不到报告文件：{target.name}")
    data = json.loads(target.read_text(encoding="utf-8-sig"))
    return validate_report(data)


def format_report(report: dict) -> str:
    """生成仅含计数和字段覆盖的诊断摘要，不展示作品内容。"""
    validate_report(report)
    lines = [
        "extraction_report.json 摘要：",
        f"  扫描文件 scanned_files：{report['scanned_files']}",
        f"  有效输入 valid_inputs：{report['valid_inputs']}",
        f"  原始记录 raw_records：{report['raw_records']}",
        f"  重复合并 duplicates：{report['duplicates']}",
        f"  输出记录 records：{report['records']}",
        f"  失败 failed：{report['failed']}",
        f"  警告 warnings：{report['warnings']}",
        "  字段覆盖 coverage：",
    ]
    coverage = report["coverage"]
    if coverage:
        for field, item in coverage.items():
            lines.append(
                f"    {field}：present={item['present']}，missing={item['missing']}，"
                f"rate={item['rate']}"
            )
    else:
        lines.append("    （无字段覆盖数据）")
    if report["records"] == 0:
        lines.append("状态说明：本次处理没有生成任何作品记录（records=0）。")
        lines.append(
            "  可能原因：输入为空、没有可识别的 AO3 元数据、格式不受支持，"
            "或所有卡片解析失败；请检查 failed、warnings 与输入文件。"
        )
    return "\n".join(lines)


def _describe_error(exc: BaseException) -> str:
    if isinstance(exc, ImportError):
        return "无法加载 ao3meta.product 模块；请使用包含 src/ao3meta/product.py 的完整源码包。"
    message = str(exc).strip()
    return f"{type(exc).__name__}: {message}" if message else type(exc).__name__


def execute_bundle(inputs: list[Path], output_root: Path) -> bool:
    """调用产品入口并在终端显示中文状态。"""
    global LAST_OUTPUT
    paths = [Path(item) for item in inputs]
    if not paths:
        print("[错误] 未提供输入路径。")
        return False
    try:
        folder = run_bundle(paths, Path(output_root))
    except Exception as exc:
        print(f"[错误] 操作失败：{_describe_error(exc)}")
        return False
    if folder is None:
        print("[错误] 操作失败：未返回输出文件夹路径。")
        return False
    folder = Path(folder)
    LAST_OUTPUT = folder
    print(f"处理完成，输出文件夹：{folder}")
    report_path = folder / REPORT_NAME
    if report_path.is_file():
        try:
            report = load_report(report_path)
            print(format_report(report))
        except Exception as exc:
            print(f"[警告] 无法读取 {REPORT_NAME}：{_describe_error(exc)}")
    else:
        print(f"[提示] 输出文件夹中未找到 {REPORT_NAME}。")
    return True


def find_report(output_root: Path, last_output: Path | None = None) -> Path | None:
    """优先使用最近一次输出，否则在 output_root 下寻找最新报告。"""
    if last_output is not None:
        candidate = Path(last_output) / REPORT_NAME
        if candidate.is_file():
            return candidate
    root = Path(output_root)
    if not root.is_dir():
        return None
    candidates = []
    direct = root / REPORT_NAME
    if direct.is_file():
        candidates.append(direct)
    candidates.extend(path for path in root.rglob(REPORT_NAME) if path.is_file())
    if not candidates:
        return None
    return max(candidates, key=lambda path: (path.stat().st_mtime_ns, str(path)))


def find_output_folder(output_root: Path, last_output: Path | None = None) -> Path | None:
    if last_output is not None:
        return Path(last_output)
    root = Path(output_root)
    if not root.is_dir():
        return None
    reports = [path for path in root.rglob(REPORT_NAME) if path.is_file()]
    if reports:
        return max(
            reports, key=lambda path: (path.stat().st_mtime_ns, str(path))
        ).parent
    folders = [path for path in root.iterdir() if path.is_dir()]
    if folders:
        return max(folders, key=lambda path: path.stat().st_mtime_ns)
    return root


def open_folder(path: Path) -> None:
    """在系统文件管理器中打开本地文件夹。"""
    target = str(Path(path))
    if os.name == "nt":
        os.startfile(target)  # type: ignore[attr-defined]
    elif sys.platform == "darwin":
        subprocess.Popen(["open", target])
    else:
        subprocess.Popen(["xdg-open", target])


def _ask_paths(prompt: str) -> list[Path]:
    line = input(prompt)
    return parse_paths(line)


def view_report(output_root: Path, last_output: Path | None = None) -> bool:
    global LAST_OUTPUT
    effective_last = last_output if last_output is not None else LAST_OUTPUT
    report_path = find_report(output_root, effective_last)
    if report_path is None:
        print(f"[提示] 未找到最近的 {REPORT_NAME}（输出目录：{output_root}）。")
        try:
            paths = _ask_paths(
                f"请输入 {REPORT_NAME} 或输出文件夹路径（留空返回）："
            )
        except (EOFError, KeyboardInterrupt):
            return False
        except ValueError as exc:
            print(f"[错误] 路径格式错误：{exc}")
            return False
        if not paths:
            return False
        report_path = paths[0]
    try:
        report = load_report(report_path)
    except Exception as exc:
        print(f"[错误] 无法读取报告：{_describe_error(exc)}")
        return False
    print(format_report(report))
    return True


def open_output_folder(output_root: Path, last_output: Path | None = None) -> bool:
    effective_last = last_output if last_output is not None else LAST_OUTPUT
    target = find_output_folder(output_root, effective_last)
    if target is None:
        print(f"[提示] 尚未找到输出文件夹（默认输出目录：{output_root}）。")
        try:
            paths = _ask_paths("请输入要打开的文件夹路径（留空返回）：")
        except (EOFError, KeyboardInterrupt):
            return False
        except ValueError as exc:
            print(f"[错误] 路径格式错误：{exc}")
            return False
        if not paths:
            return False
        target = paths[0]
    try:
        open_folder(target)
    except Exception as exc:
        print(f"[错误] 无法打开输出文件夹：{_describe_error(exc)}")
        return False
    print(f"已打开输出文件夹：{target}")
    return True


def _looks_like_direct_launch() -> bool:
    name = Path(sys.argv[0]).name.casefold()
    return name in {"menu.py", "ao3meta.menu"} or name.endswith(".cmd")


def _paths_from_args(args: list[str]) -> list[Path]:
    paths: list[Path] = []
    for arg in args:
        text = str(arg)
        if '"' in text or (len(text) >= 2 and text.startswith("'") and text.endswith("'")):
            paths.extend(parse_paths(text))
        else:
            stripped = text.strip()
            if stripped:
                paths.append(Path(stripped))
    return paths


def interactive_loop(output_root: Path | None = None) -> int:
    root = Path(output_root) if output_root is not None else default_output_root()
    print(MENU_TEXT)
    while True:
        try:
            choice = input("\n请选择 [0-7]：").strip()
        except (EOFError, KeyboardInterrupt):
            print("\n已退出。")
            return 0
        if choice in {"0", "q", "Q", "quit", "exit"}:
            print("已退出。")
            return 0
        try:
            if choice == "1":
                paths = _ask_paths(
                    "请输入 HTML / EPUB 文件路径（可拖放多个，支持引号）："
                )
                if paths:
                    execute_bundle(paths, root)
                else:
                    print("[错误] 未输入任何路径。")
            elif choice == "2":
                paths = _ask_paths(
                    "请输入 fandom 列表页 HTML 路径（可一次拖放多个）："
                )
                if paths:
                    execute_bundle(paths, root)
                else:
                    print("[错误] 未输入任何路径。")
            elif choice == "3":
                paths = _ask_paths("请输入文件夹路径（可拖放，支持引号）：")
                if paths:
                    execute_bundle(paths, root)
                else:
                    print("[错误] 未输入任何路径。")
            elif choice == "4":
                paths = _ask_paths("请输入要导入的 JSON 文件路径（可拖放多个）：")
                if paths:
                    execute_bundle(paths, root)
                else:
                    print("[错误] 未输入任何路径。")
            elif choice == "5":
                paths = _ask_paths(
                    "请输入要合并的多个 JSON 文件路径（至少两个，可拖放）："
                )
                if len(paths) < 2:
                    print("[错误] 合并多个 JSON 至少需要两个文件路径。")
                else:
                    execute_bundle(paths, root)
            elif choice == "6":
                view_report(root)
            elif choice == "7":
                open_output_folder(root)
            else:
                print("无效选择，请输入 0-7 之间的数字。")
        except (EOFError, KeyboardInterrupt):
            print("\n已退出。")
            return 0
        except ValueError as exc:
            print(f"[错误] 输入无效：{exc}")


def main(
    argv: list[str] | None = None, *, output_root: Path | str | None = None
) -> int:
    """交互入口；若由启动器拖入路径参数，则直接按批处理运行。"""
    global LAST_OUTPUT
    LAST_OUTPUT = None
    root = Path(output_root) if output_root is not None else default_output_root()
    if argv is None:
        args = list(sys.argv[1:])
        if args and not _looks_like_direct_launch():
            args = []
    else:
        args = list(argv)
    if args:
        paths = _paths_from_args(args)
        if not paths:
            print("[错误] 未提供有效的输入路径。")
            return 1
        print(f"检测到 {len(paths)} 个输入路径，开始处理...")
        return 0 if execute_bundle(paths, root) else 1
    return interactive_loop(root)


if __name__ == "__main__":
    raise SystemExit(main())
