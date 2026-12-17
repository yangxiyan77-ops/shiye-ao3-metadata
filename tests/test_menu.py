"""交互菜单与 Windows 启动器的合成测试；全部使用临时合成数据。"""

import json
import os
import shutil
import sys
import types
import uuid
from pathlib import Path

import pytest

from ao3meta import menu


@pytest.fixture(autouse=True)
def reset_menu_state():
    menu.LAST_OUTPUT = None
    yield
    menu.LAST_OUTPUT = None


@pytest.fixture
def workdir():
    path = Path.cwd() / f".menu-test-{uuid.uuid4().hex[:8]}"
    path.mkdir()
    try:
        yield path
    finally:
        shutil.rmtree(path, ignore_errors=True)


def make_report(records=39, coverage=None):
    return {
        "scanned_files": 3,
        "valid_inputs": 2,
        "raw_records": 40,
        "duplicates": 1,
        "records": records,
        "failed": 0,
        "warnings": 2,
        "coverage": coverage
        if coverage is not None
        else {
            "title": {"present": records, "missing": 0, "rate": 1.0},
            "kudos": {"present": max(records - 2, 0), "missing": 2, "rate": 0.5},
        },
    }


def feed_inputs(monkeypatch, values):
    iterator = iter(values)

    def fake_input(prompt=""):
        try:
            return next(iterator)
        except StopIteration as exc:
            raise EOFError from exc

    monkeypatch.setattr("builtins.input", fake_input)


def fake_bundle(workdir, reports=None, create_report=True, fail=None):
    calls = []
    created = []
    if isinstance(reports, dict):
        reports = [reports]

    def run(inputs, output_root):
        calls.append(([Path(item) for item in inputs], Path(output_root)))
        if fail is not None:
            raise fail
        folder = workdir / f"bundle-{uuid.uuid4().hex[:8]}-{len(calls)}"
        folder.mkdir(parents=True, exist_ok=True)
        created.append(folder)
        if create_report:
            report = reports[len(calls) - 1] if reports and len(calls) <= len(reports) else make_report()
            (folder / menu.REPORT_NAME).write_text(
                json.dumps(report, ensure_ascii=False), encoding="utf-8"
            )
        return folder

    run.created = created
    return run, calls


def test_parse_paths_supports_quotes_spaces_chinese_and_multiple():
    line = '"C:\\项目 目录\\作品 一.html" "D:\\数据 集\\列表 二.html"'
    paths = menu.parse_paths(line)
    assert [str(path) for path in paths] == [
        r"C:\项目 目录\作品 一.html",
        r"D:\数据 集\列表 二.html",
    ]
    assert menu.parse_paths("a.html b.epub") == [Path("a.html"), Path("b.epub")]
    assert menu.parse_paths("") == []
    assert menu.parse_paths("   \t  ") == []
    assert [str(p) for p in menu.parse_paths("'C:\\带 空格\\文件.epub'")] == [
        r"C:\带 空格\文件.epub"
    ]
    special = menu.parse_paths('"C:\\目录 (一) & [二]\\文件.html"')
    assert [str(p) for p in special] == [r"C:\目录 (一) & [二]\文件.html"]
    apostrophe = menu.parse_paths(r"C:\Example\O'Brien\file.html")
    assert [str(p) for p in apostrophe] == [r"C:\Example\O'Brien\file.html"]
    mixed = menu.parse_paths('"C:\\a b\\one.html" two.epub "C:\\三 四\\三.html"')
    assert [str(p) for p in mixed] == [
        r"C:\a b\one.html",
        "two.epub",
        r"C:\三 四\三.html",
    ]
    with pytest.raises(ValueError):
        menu.parse_paths('"C:\\未闭合 路径\\a.html')


def test_default_output_root_and_lazy_run_bundle_wrapper(monkeypatch):
    assert menu.default_output_root() == Path.cwd() / "output"
    calls = []
    fake_product = types.ModuleType("ao3meta.product")

    def fake_run_bundle(inputs, output_root):
        calls.append((inputs, output_root))
        return "C:/synthetic/result"

    fake_product.run_bundle = fake_run_bundle
    monkeypatch.setitem(sys.modules, "ao3meta.product", fake_product)
    result = menu.run_bundle([Path("a.html")], Path("out"))
    assert result == Path("C:/synthetic/result")
    assert calls == [([Path("a.html")], Path("out"))]


def test_main_direct_paths_batch_execution_and_default_root(monkeypatch, workdir, capsys):
    fake, calls = fake_bundle(workdir)
    monkeypatch.setattr(menu, "run_bundle", fake)
    args = [r'"C:\测试 目录\作品 一.html"', r"D:\其他\第二 个.epub"]
    code = menu.main(args, output_root=workdir / "输出 目录")
    assert code == 0
    assert calls == [
        ([Path(r"C:\测试 目录\作品 一.html"), Path(r"D:\其他\第二 个.epub")],
         workdir / "输出 目录")
    ]
    out = capsys.readouterr().out
    assert "检测到 2 个输入路径" in out
    assert "处理完成" in out
    assert "records：39" in out
    assert "coverage" in out and "title" in out
    assert menu.LAST_OUTPUT == fake.created[0]

    calls.clear()
    code = menu.main(["one.html", "two.epub"])
    assert code == 0
    assert calls[0][1] == Path.cwd() / "output"


def test_batch_failures_are_clear_and_nonzero(monkeypatch, workdir, capsys):
    for exc, expected in (
        (ValueError("invalid input"), "invalid input"),
        (OSError("disk full"), "disk full"),
        (ImportError("No module named 'ao3meta.product'"), "product"),
    ):
        fake, _ = fake_bundle(workdir, fail=exc)
        monkeypatch.setattr(menu, "run_bundle", fake)
        code = menu.main(["bad.html"], output_root=workdir / "out")
        assert code == 1
        out = capsys.readouterr().out
        assert "错误" in out and expected in out
        assert "Traceback" not in out
        assert menu.LAST_OUTPUT is None


def test_zero_records_and_missing_report_status(monkeypatch, workdir, capsys):
    zero_report = make_report(records=0, coverage={})
    fake, calls = fake_bundle(workdir, reports=[zero_report])
    monkeypatch.setattr(menu, "run_bundle", fake)
    assert menu.main(["empty.html"], output_root=workdir / "out") == 0
    out = capsys.readouterr().out
    assert "records：0" in out
    assert "没有生成任何作品记录" in out
    assert "（无字段覆盖数据）" in out

    no_report_fake, _ = fake_bundle(workdir, create_report=False)
    monkeypatch.setattr(menu, "run_bundle", no_report_fake)
    assert menu.main(["one.html"], output_root=workdir / "out2") == 0
    out = capsys.readouterr().out
    assert "未找到 extraction_report.json" in out
    assert menu.LAST_OUTPUT is not None


def test_report_validation_loading_and_formatting(workdir):
    folder = workdir / "输出 目录"
    folder.mkdir()
    report = make_report()
    report_path = folder / menu.REPORT_NAME
    report_path.write_text(json.dumps(report, ensure_ascii=False), encoding="utf-8-sig")
    assert menu.load_report(folder) == report
    assert menu.load_report(report_path) == report
    text = menu.format_report(report)
    assert "scanned_files：3" in text
    assert "valid_inputs：2" in text
    assert "raw_records：40" in text
    assert "duplicates：1" in text
    assert "records：39" in text
    assert "failed：0" in text
    assert "warnings：2" in text
    assert "title：present=39，missing=0，rate=1.0" in text
    assert "没有生成任何作品记录" not in text

    bad_reports = [
        [],
        {**report, "records": "39"},
        {**report, "failed": True},
        {key: value for key, value in report.items() if key != "warnings"},
        {**report, "coverage": []},
        {**report, "coverage": {"title": {"present": 1, "missing": 0}}},
        {**report, "coverage": {"title": {"present": 1, "missing": 0, "rate": True}}},
    ]
    for bad in bad_reports:
        with pytest.raises(ValueError):
            menu.validate_report(bad)
    with pytest.raises(ValueError):
        menu.validate_report({**report, "coverage": {"title": {"present": 1, "missing": "0", "rate": 1.0}}})

    broken = workdir / "broken.json"
    broken.write_text("{not json", encoding="utf-8")
    with pytest.raises(ValueError):
        menu.load_report(broken)
    with pytest.raises(OSError):
        menu.load_report(workdir / "missing.json")


@pytest.mark.parametrize(
    ("choice", "line", "expected"),
    [
        ("1", r'"C:\用户 目录\作品 一.html"', [Path(r"C:\用户 目录\作品 一.html")]),
        ("2", r'"C:\列表 一.html" "C:\列表 二.html"',
         [Path(r"C:\列表 一.html"), Path(r"C:\列表 二.html")]),
        ("3", r'"C:\数据 文件夹"', [Path(r"C:\数据 文件夹")]),
        ("4", r'"C:\导出 一.json" "C:\导出 二.json"',
         [Path(r"C:\导出 一.json"), Path(r"C:\导出 二.json")]),
        ("5", r'"C:\合并 一.json" "C:\合并 二.json"',
         [Path(r"C:\合并 一.json"), Path(r"C:\合并 二.json")]),
    ],
)
def test_interactive_choices_route_inputs_to_bundle(
    monkeypatch, workdir, capsys, choice, line, expected
):
    fake, calls = fake_bundle(workdir)
    monkeypatch.setattr(menu, "run_bundle", fake)
    feed_inputs(monkeypatch, [choice, line, "0"])
    assert menu.main([], output_root=workdir / "out") == 0
    assert calls == [(expected, workdir / "out")]
    out = capsys.readouterr().out
    assert "AO3 元数据提取工具" in out
    assert "1. 单个 HTML / EPUB" in out
    assert "2. 多个 fandom 列表页" in out
    assert "3. 文件夹" in out
    assert "4. JSON 导入" in out
    assert "5. 合并多个 JSON" in out
    assert "6. 查看 extraction_report.json" in out
    assert "7. 打开输出文件夹" in out
    assert "0. 退出" in out


def test_interactive_validation_invalid_choice_and_merge_needs_two(
    monkeypatch, workdir, capsys
):
    fake, calls = fake_bundle(workdir)
    monkeypatch.setattr(menu, "run_bundle", fake)
    feed_inputs(monkeypatch, ["9", "1", "", "5", '"only.json"', "0"])
    assert menu.main([], output_root=workdir / "out") == 0
    assert calls == []
    out = capsys.readouterr().out
    assert "无效选择" in out
    assert "未输入任何路径" in out
    assert "至少需要两个文件路径" in out


def test_interactive_view_latest_report_and_prompted_path(
    monkeypatch, workdir, capsys
):
    output_root = workdir / "out"
    old_dir = output_root / "run-001"
    new_dir = output_root / "run-002"
    old_dir.mkdir(parents=True)
    new_dir.mkdir(parents=True)
    old_file = old_dir / menu.REPORT_NAME
    new_file = new_dir / menu.REPORT_NAME
    old_file.write_text(json.dumps(make_report(records=11)), encoding="utf-8")
    new_file.write_text(json.dumps(make_report(records=12)), encoding="utf-8")
    os.utime(old_file, (1_000_000_000, 1_000_000_000))
    os.utime(new_file, (2_000_000_000, 2_000_000_000))

    feed_inputs(monkeypatch, ["6", "0"])
    assert menu.main([], output_root=output_root) == 0
    out = capsys.readouterr().out
    assert "records：12" in out and "records：11" not in out
    assert "title：present=12" in out

    empty_root = workdir / "empty-out"
    empty_root.mkdir()
    custom = workdir / "中文 报告目录" / menu.REPORT_NAME
    custom.parent.mkdir(parents=True)
    custom.write_text(json.dumps(make_report(records=7)), encoding="utf-8")
    feed_inputs(monkeypatch, ["6", f'"{custom}"', "0"])
    assert menu.main([], output_root=empty_root) == 0
    out = capsys.readouterr().out
    assert "records：7" in out
    assert "未找到最近的 extraction_report.json" in out

    feed_inputs(monkeypatch, ["6", "", "0"])
    assert menu.main([], output_root=empty_root) == 0
    out = capsys.readouterr().out
    assert "未找到最近的 extraction_report.json" in out

    feed_inputs(monkeypatch, ["6", str(workdir / "missing.json"), "0"])
    assert menu.main([], output_root=empty_root) == 0
    out = capsys.readouterr().out
    assert "无法读取报告" in out

    broken_root = workdir / "broken-out"
    broken_root.mkdir()
    (broken_root / menu.REPORT_NAME).write_text("[]", encoding="utf-8")
    feed_inputs(monkeypatch, ["6", "0"])
    assert menu.main([], output_root=broken_root) == 0
    out = capsys.readouterr().out
    assert "无法读取报告" in out


def test_interactive_open_output_folder_after_run_and_prompt(
    monkeypatch, workdir, capsys
):
    fake, calls = fake_bundle(workdir)
    monkeypatch.setattr(menu, "run_bundle", fake)
    opened = []
    monkeypatch.setattr(menu, "open_folder", lambda path: opened.append(Path(path)))
    feed_inputs(monkeypatch, ["1", "one.html", "7", "0"])
    assert menu.main([], output_root=workdir / "out") == 0
    assert opened == [fake.created[0]]
    out = capsys.readouterr().out
    assert "已打开输出文件夹" in out

    opened.clear()
    empty_root = workdir / "empty"
    custom_folder = workdir / "中文 文件夹"
    custom_folder.mkdir()
    feed_inputs(monkeypatch, ["7", f'"{custom_folder}"', "0"])
    assert menu.main([], output_root=empty_root) == 0
    assert opened == [custom_folder]
    out = capsys.readouterr().out
    assert "尚未找到输出文件夹" in out

    def fail_open(path):
        raise OSError("cannot open")

    monkeypatch.setattr(menu, "open_folder", fail_open)
    feed_inputs(monkeypatch, ["1", "one.html", "7", "0"])
    assert menu.main([], output_root=workdir / "out") == 0
    out = capsys.readouterr().out
    assert "无法打开输出文件夹" in out


def test_main_distinguishes_direct_launch_from_test_argv(monkeypatch, workdir):
    fake, calls = fake_bundle(workdir)
    monkeypatch.setattr(menu, "run_bundle", fake)
    monkeypatch.setattr(sys, "argv", ["pytest", "ignored-path"])
    feed_inputs(monkeypatch, ["0"])
    assert menu.main() == 0
    assert calls == []

    monkeypatch.setattr(sys, "argv", ["menu.py", "one.html", "two.epub"])
    assert menu.main(output_root=workdir / "out") == 0
    assert len(calls) == 1
    assert calls[0][0] == [Path("one.html"), Path("two.epub")]


def test_launcher_static_windows_contract():
    launcher = Path(__file__).resolve().parents[1] / "启动元数据提取.cmd"
    assert launcher.is_file()
    raw = launcher.read_bytes()
    assert not raw.startswith(b"\xef\xbb\xbf")
    text = raw.decode("utf-8")
    assert text.startswith("@echo off")
    assert "chcp 65001" in text
    assert "PYTHONUTF8=1" in text and "PYTHONIOENCODING=utf-8" in text
    assert 'cd /d "%~dp0"' in text
    assert "PYTHONPATH=%~dp0src" in text
    assert r".venv\Scripts\python.exe" in text
    assert "if not exist" in text
    assert "beautifulsoup4" in text and "defusedxml" in text and "protego" in text
    assert "3, 11" in text
    assert "-m ao3meta.menu" in text
    assert "%*" in text
    assert "endlocal & exit /b" in text
    lowered = text.casefold()
    for forbidden in ("pip install", "uv sync", "ensurepip", "setup.py"):
        assert forbidden not in lowered
    assert text.index("chcp 65001") < text.index("-m ao3meta.menu")
    assert text.index('cd /d "%~dp0"') < text.index("-m ao3meta.menu")
