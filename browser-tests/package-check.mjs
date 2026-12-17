// Independent package check: node-only, inline synthetic data, extracted extension directory.
// No Python, project path, local server or network navigation is required by the extension.
import {start} from './browser.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {FIELDS, LANGUAGES, exchange} from './synthetic.mjs';

const [exe, extensionDir] = process.argv.slice(2);
if (!exe || !extensionDir) throw Error('usage: node package-check.mjs <browser> <unpacked-extension-dir>');
const manifest = JSON.parse(readFileSync(join(extensionDir, 'manifest.json'), 'utf8'));
assert.equal(manifest.manifest_version, 3);
assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'scripting']);
for (const key of ['host_permissions', 'background', 'content_scripts']) {
  assert.ok(!(key in manifest), `unexpected manifest key: ${key}`);
}
assert.ok(manifest.content_security_policy.extension_pages.includes("connect-src 'none'"));

let browser = await start(exe, undefined, extensionDir);
try {
  const {id} = await browser.load();
  const extensionUrl = (name) => `chrome-extension://${id}/${name}`;
  const open = async (name) => {
    const page = await browser.page(extensionUrl(name));
    await page('import("./api.js").then(api=>{globalThis.api=api})');
    return page;
  };
  const waitFor = async (page, expression, label) => {
    for (let n = 0; n < 80; n++) {
      if (await page(expression)) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail(label);
  };

  const manager = await open('manage.html');
  const popup = await open('popup.html');
  assert.ok(await popup('document.querySelectorAll("button").length >= 5'));
  assert.deepEqual(
    await popup('Array.from(document.querySelectorAll("#ui-language option"), o => o.value)'),
    LANGUAGES,
  );

  const put = (payload) => manager('api.importFile(new Blob([' + JSON.stringify(JSON.stringify(payload)) + ']))');
  const first = await put(exchange);
  assert.equal(first.added, exchange.snapshots.length);
  const second = await put(exchange);
  assert.equal(second.added, 0);
  assert.equal(second.duplicates, exchange.snapshots.length);
  assert.equal(await manager('api.listWorks().then(rows => rows.length)'), exchange.snapshots.length);

  const before = await manager('api.backup()');
  assert.equal(before.length, exchange.snapshots.length);
  for (const entry of before) assert.deepEqual(Object.keys(entry.row), FIELDS);

  for (const code of LANGUAGES) {
    await popup('(() => {const s=document.querySelector("#ui-language");s.value=' + JSON.stringify(code) +
      ';s.dispatchEvent(new Event("change"))})()');
    await waitFor(popup, 'document.documentElement.lang === ' + JSON.stringify(code), 'popup language ' + code);
    await waitFor(manager, 'document.documentElement.lang === ' + JSON.stringify(code), 'manager language ' + code);
    assert.equal(await manager('document.querySelector("#ui-language").value'), code);
  }
  assert.deepEqual(await manager('api.backup()'), before, 'language switches must not change stored data');

  await browser.close();
  browser = await start(exe, browser.profile, extensionDir);
  await browser.load();
  const reopened = await open('manage.html');
  assert.equal(await reopened('document.documentElement.lang'), LANGUAGES[LANGUAGES.length - 1]);
  assert.equal(await reopened('api.listWorks().then(rows => rows.length)'), exchange.snapshots.length);
  await reopened('document.querySelector("#refresh").click()');
  await waitFor(reopened, '!document.querySelector("#refresh").disabled && document.querySelectorAll("#works-body tr").length === 4', 'manager reload');

  const visibleRows = () => reopened('document.querySelectorAll("#works-body tr").length');
  await reopened('document.querySelector("[data-filter=pending]").click()');
  assert.equal(await visibleRows(), 2);
  await reopened('document.querySelector("[data-filter=collected]").click()');
  assert.equal(await visibleRows(), 2);
  await reopened('document.querySelector("[data-filter=all]").click()');
  assert.equal(await visibleRows(), 4);

  await reopened('URL.createObjectURL=b=>{globalThis.download=b;return "blob:test"}; HTMLAnchorElement.prototype.click=()=>{};void 0');
  const jsonText = await reopened('api.exportWorks("json", undefined).then(() => download.text())');
  const exported = JSON.parse(jsonText);
  assert.equal(exported.schema_version, '1.1');
  assert.equal(exported.snapshots.length, exchange.snapshots.length);
  for (const item of exported.snapshots) assert.deepEqual(Object.keys(item.record), FIELDS);
  const csvBytes = await reopened('api.exportWorks("csv", undefined).then(() => download.arrayBuffer()).then(b => Array.from(new Uint8Array(b)))');
  assert.deepEqual(csvBytes.slice(0, 3), [0xEF, 0xBB, 0xBF]);
  const csvText = Buffer.from(csvBytes).toString('utf8');
  assert.ok(csvText.startsWith('\uFEFF'));
  assert.equal(csvText.slice(1).split('\r\n')[0], FIELDS.join(','));
  assert.equal(csvText.trim().split('\r\n').length, exchange.snapshots.length + 1);

  await reopened('document.querySelector("#clear-all").click()');
  await reopened('document.querySelector("#clear-next").click()');
  await reopened('document.querySelector("[data-testid=clear-cancel]").click()');
  assert.equal(await reopened('api.listWorks().then(rows => rows.length)'), exchange.snapshots.length);
  await reopened('document.querySelector("#clear-all").click()');
  await reopened('document.querySelector("#clear-next").click()');
  await reopened('document.querySelector("#clear-confirm").click()');
  await waitFor(reopened, 'api.listWorks().then(rows => rows.length === 0)', 'clear confirm');
  console.log('package check ok', manifest.name, manifest.version, 'works', exchange.snapshots.length, 'languages', LANGUAGES.length);
} finally {
  await browser.close();
}
