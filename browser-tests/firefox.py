"""Real, temporary XPI in a disposable Firefox profile. No AO3 navigation."""
import json
import os
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

from selenium import webdriver
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
default_package = ROOT / "dist" / "firefox.xpi"
package = Path(sys.argv[1] if len(sys.argv) > 1 else os.getenv("SHIYE_XPI") or default_package).resolve()
with ZipFile(package) as z:
    manifest = json.loads(z.read("manifest.json"))
addon = manifest["browser_specific_settings"]["gecko"]["id"]

options = webdriver.FirefoxOptions()
options.add_argument("-headless")
if os.getenv("FIREFOX_BIN"):
    options.binary_location = os.environ["FIREFOX_BIN"]
with webdriver.Firefox(options=options, service=Service(os.getenv("GECKODRIVER"))) as driver:
    assert driver.install_addon(str(package), temporary=True) == addon
    print("installed",driver.capabilities["browserVersion"],flush=True)
    driver.uninstall_addon(addon)
    # WebDriver cannot navigate directly to moz-extension URLs. Only this disposable
    # test copy has an internal launcher. The shipped XPI never contains it.
    with tempfile.TemporaryDirectory() as tmp:
        test = Path(tmp)/"test.xpi"
        manifest["background"] = {"scripts":["launch.js"]}
        with ZipFile(package) as src, ZipFile(test,"w") as dst:
            for name in src.namelist():
                if name != "manifest.json":
                    dst.writestr(name,src.read(name))
            dst.writestr("manifest.json",json.dumps(manifest))
            dst.write(ROOT / "browser-tests" / "large-import.mjs", "large-import.js")
            dst.writestr("launch.js","browser.tabs.create({url:browser.runtime.getURL('check.html')})")
            dst.writestr("check.html",'<meta charset="utf-8"><body><script type="module" src="check.js"></script></body>')
            dst.write(ROOT / "browser-tests" / "dom.mjs", "dom-tests.js")
            dst.writestr(
                "check.js",
                "globalThis.fixture=" + (ROOT / "shared" / "example.json").read_text("utf8") + ";\n"
                + (ROOT / "browser-tests" / "firefox-check.js").read_text("utf8"),
            )

        initial_handles = set(driver.window_handles)
        assert driver.install_addon(str(test),temporary=True) == addon
        # Firefox can expose a new tab before navigation finishes. WebDriver
        # does not guarantee handle order. Only accept this run's result tab.
        def result_url(browser):
            for handle in set(browser.window_handles) - initial_handles:
                browser.switch_to.window(handle)
                url = browser.current_url
                if url.startswith("about:blank#"):
                    return url
            return False

        result = WebDriverWait(driver, 30).until(result_url, "No Firefox test result tab")
        assert result == "about:blank#PASS", result[:220]
        print("PASS popup, library, DOM, storage, languages, exports, deletion")
