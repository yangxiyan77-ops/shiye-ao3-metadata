import { languages, messages } from './messages.js';

const preference = 'shiye.uiLanguage';
const locales = [...languages.keys()];
export let locale = locales[0];

export function translate(key, lang, ...values) {
  const index = locales.indexOf(lang);
  const template = index > 0 && Object.hasOwn(messages, key) ? messages[key][index - 1] : key;
  return template.replace(/\{(\d+)\}/g, (token, n) => values[n] ?? token);
}

export const t = (key, ...values) => translate(key, locale, ...values);

export function errorText(error) {
  const message = error && typeof error.message === 'string'
    ? error.message.trim()
    : typeof error === 'string' ? error.trim() : '';
  return t(Object.hasOwn(messages, message) ? message : '未知错误');
}

export function setupLanguage(render) {
  const select = document.querySelector('#ui-language');
  // 仅绑定启动时模板内的文字，后续插入的作品、文件名与输入值不参与翻译。
  const bindings = [];
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const original = node.data;
    const key = original.trim();
    if (Object.hasOwn(messages, key)) {
      bindings.push(() => { node.data = original.replace(key, () => t(key)); });
    }
  }
  for (const node of document.querySelectorAll('[aria-label], [placeholder]')) {
    for (const attr of ['aria-label', 'placeholder']) {
      const key = node.getAttribute(attr);
      if (key) bindings.push(() => node.setAttribute(attr, t(key)));
    }
  }
  for (const [code, name] of languages) {
    const option = new Option(name, code);
    option.lang = code;
    select.add(option);
  }
  function apply(code, initial = false) {
    locale = languages.has(code) ? code : locales[0];
    document.documentElement.lang = select.value = locale;
    bindings.forEach(update => update());
    select.title = t('界面语言');
    if (!initial) render();
  }
  let saved;
  try { saved = localStorage.getItem(preference); } catch { /* 本地偏好不可用时仍可切换。 */ }
  apply(saved, true);
  select.addEventListener('change', () => {
    apply(select.value);
    try { localStorage.setItem(preference, locale); } catch { /* 仅本页生效。 */ }
  });
  window.addEventListener('storage', event => {
    if (event.key === preference || event.key === null) apply(event.newValue);
  });
}
