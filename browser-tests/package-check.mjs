// Independent package check: node-only, inline synthetic data, extracted extension directory.
// No Python, project path, local server or network navigation is required by the extension.
import {start} from './browser.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {FIELDS, LANGUAGES, exchange} from './synthetic.mjs';
import { translate } from '../extension/i18n.js';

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
  assert.equal(
    await popup(`import("./api.js").then(api=>api.importFile(new Blob(['{"secret":']))).then(()=>null,error=>error.message)`),
    '文件不是有效的 JSON',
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
  const equivalent = {
    schema_version: '1.1',
    snapshots: exchange.snapshots.map((s) => ({
      ...s,
      captured_at: s.captured_at.replace(/Z$/, '.000+00:00'),
      record: Object.fromEntries(Object.entries({
        ...s.record,
        extracted_at: s.record.extracted_at.replace(/Z$/, '.000+00:00'),
      }).reverse()),
    })),
  };
  const equivalentResult = await put(equivalent);
  assert.equal(equivalentResult.added, 0);
  assert.equal(equivalentResult.duplicates, exchange.snapshots.length);
  assert.deepEqual(await manager('api.backup()'), before);
  const rawEntry = await manager(`(async () => {
    const db = await new Promise((ok, fail) => {
      const req = indexedDB.open('ao3-metadata', 1);
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    try {
      return await new Promise((ok, fail) => {
        const tx = db.transaction('works', 'readonly');
        tx.objectStore('works').get('202').onsuccess = e => ok(e.target.result);
        tx.onerror = () => fail(tx.error);
      });
    } finally { db.close(); }
  })()`);
  assert.equal(rawEntry.format, 2);
  assert.equal(rawEntry.snapshots, undefined);
  assert.equal(rawEntry.observations.length, 1);

  for (const code of LANGUAGES) {
    await popup('(() => {const s=document.querySelector("#ui-language");s.value=' + JSON.stringify(code) +
      ';s.dispatchEvent(new Event("change"))})()');
    await waitFor(popup, 'document.documentElement.lang === ' + JSON.stringify(code), 'popup language ' + code);
    await waitFor(manager, 'document.documentElement.lang === ' + JSON.stringify(code), 'manager language ' + code);
    assert.equal(await manager('document.querySelector("#ui-language").value'), code);
  }
  assert.deepEqual(await manager('api.backup()'), before, 'language switches must not change stored data');

  // D5: narrow popup and manager at 380px with 100/125/150% zoom stay inside the viewport.
  const measure = (page) => page(`(() => {
    const doc = document.documentElement, width = innerWidth;
    const wide = [...document.querySelectorAll('body *')].filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (r.left < -0.5 || r.right > width + 0.5);
    }).map(el => el.id || String(el.className || el.tagName));
    const clipped = [...document.querySelectorAll('button')]
      .filter(b => b.offsetWidth && b.scrollWidth > b.clientWidth + 1).map(b => b.id);
    return {docOverflow: doc.scrollWidth - doc.clientWidth,
      bodyOverflow: document.body.scrollWidth - document.body.clientWidth, wide, clipped};
  })()`);
  const switchPage = async (page, code) => {
    await page('(() => {const s=document.querySelector("#ui-language");s.value=' + JSON.stringify(code) +
      ';s.dispatchEvent(new Event("change"))})()');
    await waitFor(page, 'document.documentElement.lang === ' + JSON.stringify(code), 'D5 language ' + code);
  };
  for (const [name, page] of [['popup', popup], ['manager', manager]]) {
    await browser.call('Emulation.setDeviceMetricsOverride',
      {width: 380, height: 800, deviceScaleFactor: 1, mobile: false}, page.sessionId);
    for (const code of LANGUAGES) {
      await switchPage(page, code);
      for (const z of [1, 1.25, 1.5]) {
        await page(`document.body.style.zoom=${z};window.scrollTo(0,0);void 0`);
        const m = await measure(page);
        assert.deepEqual([m.docOverflow, m.bodyOverflow, m.wide, m.clipped], [0, 0, [], []],
          `${name} ${code} ${z}: ${JSON.stringify(m)}`);
      }
      const hits = await page(`(() => {
        const bad = [];
        for (const b of document.querySelectorAll('button')) {
          if (!b.offsetWidth) continue;
          b.scrollIntoView({block: 'center', inline: 'center'});
          const r = b.getBoundingClientRect();
          const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
          const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
          const hit = document.elementFromPoint(x, y);
          if (!(hit === b || b.contains(hit))) bad.push(b.id || b.textContent.trim());
        }
        return bad;
      })()`);
      assert.deepEqual(hits, [], `${name} ${code} clickability: ${JSON.stringify(hits)}`);
    }
    await page('document.body.style.zoom=1;window.scrollTo(0,0);void 0');
    await browser.call('Emulation.clearDeviceMetricsOverride', {}, page.sessionId);
  }
  await switchPage(popup, 'zh-CN');
  await browser.call('Emulation.setDeviceMetricsOverride',
    {width: 600, height: 800, deviceScaleFactor: 1, mobile: false}, popup.sessionId);
  assert.deepEqual(
    await popup('({body:document.body.getBoundingClientRect().width,shell:document.querySelector(".popup-shell").getBoundingClientRect().width,overflow:document.documentElement.scrollWidth===document.documentElement.clientWidth})'),
    {body: 375, shell: 375, overflow: true},
  );
  await browser.call('Emulation.clearDeviceMetricsOverride', {}, popup.sessionId);
  await switchPage(manager, LANGUAGES[LANGUAGES.length - 1]);

  await browser.close();
  browser = await start(exe, browser.profile, extensionDir);
  await browser.load();
  const reopened = await open('manage.html');
  assert.equal(await reopened('document.documentElement.lang'), LANGUAGES[LANGUAGES.length - 1]);
  assert.equal(await reopened('api.listWorks().then(rows => rows.length)'), exchange.snapshots.length);
  await reopened('document.querySelector("#refresh").click()');
  await waitFor(reopened, '!document.querySelector("#refresh").disabled && document.querySelectorAll("#works-body tr").length === 4', 'manager reload');

  const visibleRows = () => reopened('document.querySelectorAll("#works-body tr").length');
  assert.equal(await reopened('document.querySelector("#pagination").hidden'), false);
  assert.equal(await reopened('document.querySelector("#page-summary").textContent'),
    translate('第 {0} 页，共 {1} 页', 'ru', '1', '1'));
  assert.equal(await reopened('document.querySelector("#page-prev").disabled'), true);
  assert.equal(await reopened('document.querySelector("#page-next").disabled'), true);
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
