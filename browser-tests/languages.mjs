import assert from 'node:assert/strict';
import { languages } from '../extension/messages.js';
import { translate } from '../extension/i18n.js';

async function switchTo(ev, code) {
  await ev('(() => {const select = document.getElementById("ui-language");' +
    'select.value = ' + JSON.stringify(code) + ';select.dispatchEvent(new Event("change"))})()');
}

async function waitFor(ev, condition, message) {
  for (let n = 0; n < 40; n++) {
    if (await ev(condition)) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.fail(message);
}

async function synced(ev, code) {
  await waitFor(ev, 'document.documentElement.lang === ' + JSON.stringify(code), 'Language sync failed: ' + code);
}

export async function checkLanguages(manager, popup) {
  for (const ev of [manager, popup]) {
    assert.deepEqual(await ev('Array.from(document.querySelector("#ui-language").options, o=>o.text)'), [...languages.values()]);
    assert.equal(await ev('document.documentElement.lang'), 'zh-CN');
  }
  // Only the synthetic example is loaded in this profile.
  const before = await manager('api.backup()');
  await manager('document.getElementById("refresh").click()');
  await waitFor(manager, 'document.querySelector(".row-check") && !document.querySelector("#refresh").disabled', 'Library did not refresh');
  await manager(String.raw`(() => {
    const search = document.querySelector('#search-input');
    search.value = 'Δ';
    search.dispatchEvent(new Event('input'));
    const fandom = document.querySelector('#fandom-filter');
    fandom.selectedIndex = 1;
    fandom.dispatchEvent(new Event('change'));
    document.querySelector('.row-check').click();
    document.querySelector('.title-button').click();
  })()`);
  await waitFor(manager, '!document.querySelector("#detail-modal").hidden', 'Detail did not load');
  for (const code of languages.keys()) {
    const tr = key => translate(key, code);
    await switchTo(popup, code);
    await synced(manager, code);
    assert.equal(await popup('document.querySelector("#extract").innerText.trim()'), tr('采集当前页面'));
    assert.equal(await popup('document.querySelector("#page-kind").textContent'), tr('不支持当前页面'));
    assert.equal(await manager('document.querySelector("#search-input").placeholder'), tr('搜索标题或作者'));
    assert.equal(await manager('document.querySelector("#search-input").value'), 'Δ');
    assert.ok(await manager('document.querySelector("#fandom-filter").value'));
    assert.equal(await manager('document.querySelector(".row-check").checked'), true);
    assert.equal(await manager('document.querySelector("#detail-title").textContent'), before[0].row.title);
    const names = await manager('Array.from(document.querySelectorAll("#detail-body dt"), dt=>dt.firstChild.textContent)');
    assert.equal(names.length, 27);
    assert.ok(names.includes(tr('合集')));
    assert.ok((await manager('document.querySelector("[data-filter=pending]").textContent')).includes(tr('待采集详情')));
    assert.equal(await manager('document.querySelector(".coverage").scrollWidth <= document.querySelector(".coverage").clientWidth'),true);
    assert.ok(names.includes(tr('作品编号')));
    if (code !== 'zh-CN') assert.doesNotMatch(names.join(' '), /\p{Script=Han}/u);
    assert.equal(await manager('document.querySelector("#clear-title-two").textContent'), tr('确认永久清空全部记录？'));
    assert.equal(await manager('document.querySelector("#manager-status").textContent'), tr('作品列表已刷新。'));
    const overflow = await popup('Array.from(document.querySelectorAll(".popup-shell,.popup-header,button,.stat-card,.stat-label,.page-card,.action-grid")).filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.id||n.className)');
    assert.deepEqual(overflow, [], code + ' popup overflow: ' + overflow);
  }
  await manager('document.querySelector("#detail-close").click()');
  await switchTo(manager, 'de');
  await synced(popup, 'de');
  assert.deepEqual(await manager('api.backup()'), before);
  console.log('6 languages, two-way sync, selection, details, popup layout and unchanged backup ok');
}
