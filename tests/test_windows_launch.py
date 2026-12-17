"""用隔离的中文路径执行真实 cmd，测试环境借用当前 Python 依赖。"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest


@pytest.mark.skipif(sys.platform != "win32", reason="Windows cmd")
def test_windows_launch(tmp_path):
    project = Path(__file__).parents[1]
    dest = tmp_path / "元数据 工具"
    dest.mkdir()
    script = "启动元数据提取.cmd"
    shutil.copyfile(project / script, dest / script)
    shutil.copytree(project / "src/ao3meta", dest / "src/ao3meta")
    subprocess.run([sys.executable, "-m", "venv", "--without-pip", dest / ".venv"], check=True)
    packages = dest / ".venv/Lib/site-packages"
    (packages / "test.pth").write_text(str(Path(sys.prefix) / "Lib/site-packages")+"\n", encoding="utf-8")
    shutil.copyfile(project / "shared/list.html", dest / "合成 输入.html")
    result = subprocess.run(["cmd.exe", "/d", "/c", script], cwd=dest,
                            input='1\n"合成 输入.html"\n6\n0\n', encoding="utf8",
                            capture_output=True, timeout=30)
    assert result.returncode == 0, result.stderr
    report, = (dest/"output").glob("*/extraction_report.json")
    assert json.loads(report.read_text(encoding="utf8"))["records"] == 1
    assert "coverage" in result.stdout or "覆盖" in result.stdout
