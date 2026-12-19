"""Build two offline extension packages from the same audited source files."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "extension"
DIST = ROOT / "dist"
FILES = "api.js dom.js import-worker.js i18n.js manage.html manage.js manifest.json messages.js model.js popup.html popup.js store.js ui.css".split()
GECKO_ID = "{40c84167-6199-4970-8334-d717823b5271}"


def build(target):
    files = {name: (SRC/name).read_bytes() for name in FILES}
    files["LICENSE"] = (ROOT/"LICENSE").read_bytes()
    manifest = json.loads(files["manifest.json"])
    if (manifest["manifest_version"] != 3 or sorted(manifest["permissions"]) != ["activeTab", "scripting"]
            or any(k in manifest for k in ("host_permissions", "background", "content_scripts"))
            or manifest["action"]["default_popup"] != "popup.html" or manifest["options_page"] != "manage.html"
            or "connect-src 'none'" not in manifest["content_security_policy"]["extension_pages"]):
        raise ValueError("unexpected manifest")
    if target == "firefox":
        manifest["options_ui"] = {"page": manifest.pop("options_page"), "open_in_tab": True}
        manifest["browser_specific_settings"] = {"gecko": {
            "id": GECKO_ID, "strict_min_version": "140.0",
            "data_collection_permissions": {"required": ["none"]}}}
        files["manifest.json"] = json.dumps(manifest, ensure_ascii=False, indent=2).encode()
    out = DIST/target
    out.mkdir(parents=True, exist_ok=True)
    package = DIST/("firefox.xpi" if target == "firefox" else "chromium.zip")
    with ZipFile(package, "w") as z:
        for name, data in files.items():
            (out/name).write_bytes(data)
            z.writestr(name, data, compress_type=ZIP_DEFLATED)
    with ZipFile(package) as z:
        if z.testzip() or sorted(z.namelist()) != sorted(files) or any(z.read(k)!=v for k,v in files.items()):
            raise ValueError("package integrity failure")
    print(target, manifest["version"], "verified")


if __name__ == "__main__":
    for browser in ("chromium", "firefox"):
        build(browser)
