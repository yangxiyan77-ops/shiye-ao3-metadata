/* AO3 metadata DOM parser for extension injection. No network, no storage, no DOM mutation. */
(function () {
  'use strict';

  const FIELDS = [
    'work_id', 'source_url', 'title', 'authors', 'fandoms', 'rating',
    'archive_warnings', 'categories', 'relationships', 'characters',
    'additional_tags', 'language', 'published_date', 'updated_date',
    'completed_date', 'words', 'chapters_current', 'chapters_total',
    'completed', 'series', 'summary', 'kudos', 'hits', 'bookmarks',
    'comments', 'extracted_at', 'collections'
  ];

  const WORK_HREF_RE = /^(?:(?:https?:)?\/\/(?:www\.)?archiveofourown\.org)?\/works\/([1-9][0-9]*)(?:\/chapters\/[0-9]+)?\/?(?:[?#].*)?$/i;
  const TEXT_WORK_URL_RE = /https?:\/\/(?:www\.)?archiveofourown\.org\/works\/([1-9][0-9]*)(?:\/chapters\/[0-9]+)?\/?(?:[?#][^\s"'<>)]*)?(?=$|[\s"'<>),.;])/gi;
  const USER_HREF_RE = /^(?:(?:https?:)?\/\/(?:www\.)?archiveofourown\.org)?\/users\/[^/?#]+\/?$/i;
  const ISO_DATE_RE = /(?<![0-9])([0-9]{4}-[0-9]{2}-[0-9]{2})(?![0-9])/;
  const DMY_DATE_RE = /(?<![0-9])([0-9]{1,2})\s+([A-Za-z]{3,9})\.?,?\s+([0-9]{4})(?![0-9])/;
  const MDY_DATE_RE = /(?<![0-9])([A-Za-z]{3,9})\.?\s+([0-9]{1,2}),?\s+([0-9]{4})(?![0-9])/;
  const COUNT_FULL_RE = /^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/;
  const LISTING_CHAPTERS_RE = /^(?:(\d+|\?)\s*\/\s*(\d+|\?)|(\d+|\?))$/;
  const SUMMARY_LABEL_RE = /^summary\s*:?$/i;
  const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'dt', 'th', 'label']);
  const BLOCK_TAGS = new Set(['p', 'li', 'div', 'section', 'blockquote']);
  const SKIP_TAGS = new Set(['script', 'style', 'template', 'noscript']);

  const TAG_LABELS = {
    'rating': ['rating', false], 'ratings': ['rating', false],
    'archive warning': ['archive_warnings', true],
    'archive warnings': ['archive_warnings', true],
    'warning': ['archive_warnings', true], 'warnings': ['archive_warnings', true],
    'fandom': ['fandoms', true], 'fandoms': ['fandoms', true],
    'relationship': ['relationships', true], 'relationships': ['relationships', true],
    'character': ['characters', true], 'characters': ['characters', true],
    'additional tag': ['additional_tags', true],
    'additional tags': ['additional_tags', true],
    'tag': ['additional_tags', true], 'tags': ['additional_tags', true],
    'freeform': ['additional_tags', true], 'freeforms': ['additional_tags', true],
    'category': ['categories', true], 'categories': ['categories', true],
    'language': ['language', false], 'languages': ['language', false],
    'series': ['series', true],
    'collection': ['collections', true], 'collections': ['collections', true]
  };

  const WEB_CLASS_FIELDS = [
    ['rating', 'rating', false],
    ['warning', 'archive_warnings', true],
    ['warnings', 'archive_warnings', true],
    ['fandom', 'fandoms', true],
    ['fandoms', 'fandoms', true],
    ['category', 'categories', true],
    ['categories', 'categories', true],
    ['relationship', 'relationships', true],
    ['relationships', 'relationships', true],
    ['character', 'characters', true],
    ['characters', 'characters', true],
    ['freeform', 'additional_tags', true],
    ['freeforms', 'additional_tags', true],
    ['language', 'language', false],
    ['series', 'series', true],
    ['collection', 'collections', true],
    ['collections', 'collections', true]
  ];

  const LISTING_TAG_FIELDS = {
    warnings: 'archive_warnings', warning: 'archive_warnings',
    relationships: 'relationships', relationship: 'relationships',
    characters: 'characters', character: 'characters',
    freeforms: 'additional_tags', freeform: 'additional_tags',
    additional_tags: 'additional_tags', 'additional-tags': 'additional_tags',
    fandoms: 'fandoms', fandom: 'fandoms', series: 'series',
    collections: 'collections', collection: 'collections'
  };

  const RATING_CLASSES = {
    'rating-general-audience': 'General Audiences',
    'rating-teen': 'Teen And Up Audiences',
    'rating-mature': 'Mature',
    'rating-explicit': 'Explicit',
    'rating-notrated': 'Not Rated'
  };
  const CATEGORY_CLASSES = {
    'category-gen': 'Gen', 'category-fem': 'F/F', 'category-het': 'F/M',
    'category-slash': 'M/M', 'category-multi': 'Multi', 'category-other': 'Other'
  };
  const MONTHS = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
    apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
    aug: 8, august: 8, sep: 9, sept: 9, september: 9,
    oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
  };
  const STAT_KEYS = new Set([
    'published', 'updated', 'completed', 'words', 'chapters',
    'comments', 'kudos', 'bookmarks', 'hits'
  ]);
  const STAT_COUNT_KEYS = new Set(['words', 'comments', 'kudos', 'bookmarks', 'hits']);
  const DATE_FIELD_BY_STAT = {
    published: 'published_date', updated: 'updated_date', completed: 'completed_date'
  };

  // ---------- text and normalization ----------
  function norm(text) {
    return String(text == null ? '' : text).replace(/\u00a0/g, ' ').split(/\s+/).filter(Boolean).join(' ');
  }

  function cleanText(value) {
    if (typeof value !== 'string') return null;
    const text = value.normalize('NFC').replace(/\s+/gu, ' ').trim();
    return text || null;
  }

  function normalizeList(value) {
    if (value === null || value === undefined) return null;
    let items;
    if (typeof value === 'string') items = [value];
    else if (Array.isArray(value)) items = value;
    else return null;
    const out = [];
    for (const item of items) {
      const text = cleanText(item);
      if (text !== null && !out.includes(text)) out.push(text);
    }
    return out.length ? out : null;
  }

  function normalizeCount(value) {
    if (value === null || value === undefined || typeof value === 'boolean') return null;
    if (typeof value === 'number') {
      return Number.isInteger(value) && value >= 0 && Number.isSafeInteger(value) ? value : null;
    }
    if (typeof value === 'string') {
      const text = value.normalize('NFC').trim();
      if (!COUNT_FULL_RE.test(text)) return null;
      const number = Number(text.replace(/,/g, ''));
      return Number.isSafeInteger(number) ? number : null;
    }
    return null;
  }

  function validIsoDate(text) {
    const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(text);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day;
  }

  function normalizeDate(value) {
    if (typeof value !== 'string') return null;
    const text = value.normalize('NFC').trim();
    return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(text) && validIsoDate(text) ? text : null;
  }

  function normalizeIdentity(value) {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) value = String(value);
    return cleanText(value);
  }

  function computeCompleted(raw, current, total, completedDate) {
    if (typeof raw.completed === 'boolean') return raw.completed;
    if (completedDate !== null) return true;
    if (raw.completed === '?' || raw.chapters_current === '?' || raw.chapters_total === '?') return false;
    if (total !== null && current !== null && total > 0 && current <= total) return current === total;
    return null;
  }

  function normalizeRecord(raw, timestamp) {
    const current = normalizeCount(raw.chapters_current);
    const total = normalizeCount(raw.chapters_total);
    const completedDate = normalizeDate(raw.completed_date);
    return {
      work_id: normalizeIdentity(raw.work_id),
      source_url: normalizeIdentity(raw.source_url),
      title: cleanText(raw.title),
      authors: normalizeList(raw.authors),
      fandoms: normalizeList(raw.fandoms),
      rating: cleanText(raw.rating),
      archive_warnings: normalizeList(raw.archive_warnings),
      categories: normalizeList(raw.categories),
      relationships: normalizeList(raw.relationships),
      characters: normalizeList(raw.characters),
      additional_tags: normalizeList(raw.additional_tags),
      language: cleanText(raw.language),
      published_date: normalizeDate(raw.published_date),
      updated_date: normalizeDate(raw.updated_date),
      completed_date: completedDate,
      words: normalizeCount(raw.words),
      chapters_current: current,
      chapters_total: total,
      completed: computeCompleted(raw, current, total, completedDate),
      series: normalizeList(raw.series),
      summary: cleanText(raw.summary),
      kudos: normalizeCount(raw.kudos),
      hits: normalizeCount(raw.hits),
      bookmarks: normalizeCount(raw.bookmarks),
      comments: normalizeCount(raw.comments),
      extracted_at: timestamp,
      collections: normalizeList(raw.collections)
    };
  }

  // ---------- DOM helpers ----------
  function classListLower(el) {
    if (!el || el.nodeType !== 1) return [];
    const raw = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
    return raw.split(/\s+/).filter(Boolean).map(function (name) { return name.toLowerCase(); });
  }

  function relTokens(el) {
    const rel = el && el.nodeType === 1 ? (el.getAttribute('rel') || '') : '';
    return rel.split(/\s+/).filter(Boolean).map(function (token) { return token.toLowerCase(); });
  }

  function styleHidden(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.hasAttribute('hidden')) return true;
    if ((el.getAttribute('aria-hidden') || '').trim().toLowerCase() === 'true') return true;
    const style = (el.getAttribute('style') || '').replace(/\s+/g, '').toLowerCase();
    return style.indexOf('display:none') !== -1 || style.indexOf('visibility:hidden') !== -1;
  }

  function isHiddenTree(el, root) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const tag = cur.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag) || styleHidden(cur)) return true;
      if (root && cur === root) break;
      cur = cur.parentElement;
    }
    return false;
  }

  function collectText(node, parts) {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {
        parts.push(child.nodeValue || '');
      } else if (child.nodeType === 1) {
        const tag = child.tagName.toLowerCase();
        if (SKIP_TAGS.has(tag) || styleHidden(child)) continue;
        collectText(child, parts);
      }
    }
  }

  function nodeText(node) {
    if (!node) return '';
    if (node.nodeType === 1 && isHiddenTree(node, null)) return '';
    const parts = [];
    collectText(node, parts);
    return norm(parts.join(' '));
  }

  function inlineRawText(node) {
    const parts = [];
    (function walk(cur) {
      for (let child = cur.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 3) parts.push(child.nodeValue || '');
        else if (child.nodeType === 1) {
          const tag = child.tagName.toLowerCase();
          if (SKIP_TAGS.has(tag) || styleHidden(child)) continue;
          walk(child);
        }
      }
    })(node);
    return parts.join('');
  }

  function summaryText(block) {
    if (!block || isHiddenTree(block, null)) return null;
    const lines = [];
    let pending = '';
    function flush() {
      const text = norm(pending);
      if (text) lines.push(text);
      pending = '';
    }
    (function walk(cur) {
      for (let child = cur.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 8) continue;
        if (child.nodeType === 3) { pending += child.nodeValue || ''; continue; }
        if (child.nodeType !== 1) continue;
        const tag = child.tagName.toLowerCase();
        if (SKIP_TAGS.has(tag) || styleHidden(child)) continue;
        if (BLOCK_TAGS.has(tag)) { flush(); walk(child); flush(); }
        else if (tag === 'br') flush();
        else pending += inlineRawText(child);
      }
    })(block);
    flush();
    return lines.length ? lines.join('\n') : null;
  }

  function hasAncestorOrSelfTag(el, tagName, root) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (cur.tagName.toLowerCase() === tagName) return true;
      if (root && cur === root) break;
      cur = cur.parentElement;
    }
    return false;
  }

  function hasAncestorTag(el, tagName, root) {
    let cur = el ? el.parentElement : null;
    while (cur && cur.nodeType === 1) {
      if (cur.tagName.toLowerCase() === tagName) return true;
      if (root && cur === root) break;
      cur = cur.parentElement;
    }
    return false;
  }

  function insideUserContent(el, root) {
    let cur = el ? el.parentElement : null;
    while (cur && cur.nodeType === 1) {
      if (cur.tagName.toLowerCase() === 'blockquote') return true;
      const cls = classListLower(cur);
      if (cls.includes('summary') || cls.includes('notes') ||
          cls.includes('endnotes') || cls.includes('userstuff')) return true;
      if (root && cur === root) return false;
      cur = cur.parentElement;
    }
    return false;
  }

  function matchesRemovedSection(el) {
    const id = el.getAttribute('id') || '';
    if (id === 'chapters' || id === 'notes' || id === 'endnotes' || id.indexOf('chapter-') === 0) return true;
    const tag = el.tagName.toLowerCase();
    const cls = classListLower(el);
    if ((tag === 'div' || tag === 'section') && cls.includes('chapter')) return true;
    return cls.includes('notes') || cls.includes('endnotes');
  }

  function insideRemovedSection(el, root) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (matchesRemovedSection(cur)) return true;
      if (root && cur === root) break;
      cur = cur.parentElement;
    }
    return false;
  }

  function insideClassOrId(el, root, classes, ids) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cls = classListLower(cur);
      for (const name of classes) if (cls.includes(name)) return true;
      if (ids.includes(cur.getAttribute('id') || '')) return true;
      if (root && cur === root) break;
      cur = cur.parentElement;
    }
    return false;
  }

  function firstVisible(root, selector) {
    if (!root || typeof root.querySelectorAll !== 'function') return null;
    const nodes = root.querySelectorAll(selector);
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (insideUserContent(el, root) || insideRemovedSection(el, root) || isHiddenTree(el, root)) continue;
      return el;
    }
    return null;
  }

  function allStructural(root, selector) {
    const out = [];
    if (!root || typeof root.querySelectorAll !== 'function') return out;
    const nodes = root.querySelectorAll(selector);
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (insideUserContent(el, root) || insideRemovedSection(el, root) || isHiddenTree(el, root)) continue;
      out.push(el);
    }
    return out;
  }

  function firstTextVisible(root, selector) {
    for (const el of allStructural(root, selector)) {
      if (nodeText(el)) return el;
    }
    return null;
  }

  function textWithoutBlockquotes(node) {
    if (!node || node.nodeType !== 1) return '';
    if (node.tagName.toLowerCase() === 'blockquote' || isHiddenTree(node, null)) return '';
    const parts = [];
    (function walk(cur) {
      for (let child = cur.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 3) { parts.push(child.nodeValue || ''); continue; }
        if (child.nodeType !== 1) continue;
        const tag = child.tagName.toLowerCase();
        if (SKIP_TAGS.has(tag) || styleHidden(child) || tag === 'blockquote') continue;
        walk(child);
      }
    })(node);
    return norm(parts.join(' '));
  }

  function uniqueList(values) {
    const out = [];
    for (const value of values || []) {
      const text = norm(value);
      if (text && !out.includes(text)) out.push(text);
    }
    return out;
  }

  // ---------- collections ----------
  function insideUserText(el, root) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (cur.tagName.toLowerCase() === 'blockquote') return true;
      const cls = classListLower(cur);
      if (cls.includes('summary') || cls.includes('notes') ||
          cls.includes('endnotes') || cls.includes('userstuff')) return true;
      if (root && cur === root) break;
      cur = cur.parentElement;
    }
    return false;
  }

  function isCollectionHref(href) {
    if (typeof href !== 'string') return false;
    const raw = href.trim();
    if (!raw) return false;
    let path;
    if (/^(?:https?:)?\/\//i.test(raw)) {
      path = urlPath(raw);
      if (!path) return false;
    } else {
      if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return false;
      path = raw.split('?')[0].split('#')[0];
    }
    return /^\/collections\/[^/]+(?:\/works)?\/?$/i.test(path);
  }

  function stripCollectionLabel(text) {
    const value = norm(text);
    const match = /^(?:collections?|合集)\s*[:：]\s*(.*)$/i.exec(value);
    return match ? norm(match[1]) : value;
  }

  function isCollectionCountText(text) {
    const value = norm(text);
    if (!value) return true;
    return /^\(?[0-9][0-9,]*\)?(?:\s*(?:works?|items?|collections?|篇|个|条))?$/i.test(value);
  }

  function textExcludingCollectionLinks(node, boundary) {
    const parts = [];
    (function walk(cur) {
      for (let child = cur.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 3) { parts.push(child.nodeValue || ''); continue; }
        if (child.nodeType !== 1) continue;
        const tag = child.tagName.toLowerCase();
        if (SKIP_TAGS.has(tag) || styleHidden(child)) continue;
        if (tag === 'a') continue;
        if (insideRemovedSection(child, boundary) || insideUserText(child, boundary)) continue;
        walk(child);
      }
    })(node);
    return norm(parts.join(' '));
  }

  function collectionValuesFromContainer(container, boundary) {
    if (!container || container.nodeType !== 1) return [];
    const scope = boundary || container;
    if (isHiddenTree(container, scope) || insideRemovedSection(container, scope) ||
        insideUserText(container, scope)) return [];
    const tagName = container.tagName.toLowerCase();
    if (tagName === 'a') {
      const href = container.getAttribute('href');
      if (href && href.trim() && !isCollectionHref(href)) return [];
      const text = nodeText(container);
      return text && !isCollectionCountText(text) ? [text] : [];
    }
    const names = [];
    for (const anchor of Array.from(container.querySelectorAll('a'))) {
      if (isHiddenTree(anchor, container) || insideRemovedSection(anchor, scope) ||
          insideUserText(anchor, scope)) continue;
      const href = anchor.getAttribute('href');
      if (href && href.trim()) {
        if (!isCollectionHref(href)) continue;
        const text = nodeText(anchor);
        if (text && !isCollectionCountText(text)) names.push(text);
      } else {
        const text = nodeText(anchor);
        if (text && !isCollectionCountText(text)) names.push(text);
      }
    }
    if (names.length) return uniqueList(names);
    const items = [];
    for (const item of Array.from(container.querySelectorAll('li'))) {
      if (isHiddenTree(item, container) || insideRemovedSection(item, scope) ||
          insideUserText(item, scope)) continue;
      const text = stripCollectionLabel(textExcludingCollectionLinks(item, scope));
      if (text && !isCollectionCountText(text)) items.push(text);
    }
    if (items.length) return uniqueList(items);
    const text = stripCollectionLabel(textExcludingCollectionLinks(container, scope));
    if (text && !isCollectionCountText(text)) return [text];
    return [];
  }

  function extractCollectionsFromRoot(root, boundary) {
    const found = [];
    if (!root || typeof root.querySelectorAll !== 'function') return found;
    const scope = boundary || root;
    function add(values) {
      for (const value of values || []) {
        const text = norm(value);
        if (text && !isCollectionCountText(text) && !found.includes(text)) found.push(text);
      }
    }
    // 按 DOM 顺序只信任元数据区域内的 /collections/<name> 链接，忽略系列、标签、用户、计数等无关链接。
    const selector = 'a[href], .collections, .collection, #collections, dt, th, h1, h2, h3, h4, h5, h6, label';
    for (const node of Array.from(root.querySelectorAll(selector))) {
      if (isHiddenTree(node, root) || insideRemovedSection(node, scope) ||
          insideUserText(node, scope)) continue;
      const tag = node.tagName.toLowerCase();
      const cls = classListLower(node);
      const id = (node.getAttribute('id') || '').toLowerCase();
      const isContainer = cls.includes('collections') || cls.includes('collection') || id === 'collections';
      if (tag === 'a') {
        if (isCollectionHref(node.getAttribute('href'))) {
          const text = nodeText(node);
          if (text) add([text]);
          continue;
        }
        if (!isContainer) continue;
      }
      if (isContainer) {
        if (tag === 'dt' || tag === 'th') {
          const dd = nextElementTag(node, 'dd');
          if (dd) add(collectionValuesFromContainer(dd, scope));
        } else {
          add(collectionValuesFromContainer(node, scope));
        }
        continue;
      }
      // 显式 Collections 标签后的内容，支持纯文本或未带 href 的名称，绝不按逗号拆分。
      if (tag !== 'dt' && tag !== 'th' && !HEADING_TAGS.has(tag)) continue;
      const key = labelKey(nodeText(node));
      if (key !== 'collections' && key !== 'collection') continue;
      const target = (tag === 'dt' || tag === 'th') ? nextElementTag(node, 'dd') : node.nextElementSibling;
      if (!target) continue;
      const targetTag = target.tagName.toLowerCase();
      if (targetTag === 'dt' || targetTag === 'th' || HEADING_TAGS.has(targetTag)) continue;
      add(collectionValuesFromContainer(target, scope));
    }
    return found;
  }

  function nextElementTag(el, tagName) {
    const cur = el ? el.nextElementSibling : null;
    return cur && cur.tagName.toLowerCase() === tagName ? cur : null;
  }

  function labelKey(text) {
    return norm(text).replace(/[：:]+$/, '').trim().toLowerCase();
  }

  // ---------- URL / work identity ----------
  function parseAbsoluteUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return null;
    try { return new URL(url.trim()); } catch (_) { return null; }
  }

  function isAo3Host(parsed) {
    const host = parsed.hostname.toLowerCase();
    return host === 'archiveofourown.org' || host === 'www.archiveofourown.org';
  }

  function urlWorkId(pathname) {
    const match = /^\/works\/([1-9][0-9]*)(?:\/chapters\/[0-9]+)?\/?$/.exec(pathname || '');
    return match ? match[1] : null;
  }

  function canonicalUrl(workId) {
    return 'https://archiveofourown.org/works/' + workId;
  }

  function workIdFromHref(href) {
    if (typeof href !== 'string') return null;
    const match = WORK_HREF_RE.exec(href.trim());
    return match ? match[1] : null;
  }

  function trustedIdsFromAnchors(root) {
    const ids = [];
    if (!root || typeof root.querySelectorAll !== 'function') return ids;
    for (const anchor of root.querySelectorAll('a')) {
      if (isHiddenTree(anchor, root)) continue;
      const id = workIdFromHref(anchor.getAttribute('href'));
      if (id) ids.push(id);
    }
    return ids;
  }

  function headWorkIds(doc) {
    const head = doc.head || doc.querySelector('head');
    if (!head) return [];
    const ids = [];
    for (const link of head.querySelectorAll('link')) {
      if (!relTokens(link).includes('canonical')) continue;
      const id = workIdFromHref(link.getAttribute('href'));
      if (id) ids.push(id);
    }
    for (const meta of head.querySelectorAll('meta')) {
      const prop = (meta.getAttribute('property') || '').trim().toLowerCase();
      if (prop !== 'og:url') continue;
      const id = workIdFromHref(meta.getAttribute('content'));
      if (id) ids.push(id);
    }
    return ids;
  }

  function singleId(ids) {
    return new Set(ids).size === 1 ? ids[0] : null;
  }

  // ---------- stats parsing ----------
  function extractIntLoose(value) {
    const match = /[0-9][0-9,]*/.exec(value || '');
    if (!match) return null;
    const digits = match[0].replace(/,/g, '');
    return /^[0-9]+$/.test(digits) ? Number(digits) : null;
  }

  function extractDate(value) {
    const match = ISO_DATE_RE.exec(value || '');
    return match ? match[1] : null;
  }

  function parseChaptersSearch(value) {
    const match = /(\d+|\?)\s*\/\s*(\d+|\?)/.exec(value || '');
    if (!match) return [null, null, 'none'];
    const current = /^\d+$/.test(match[1]) ? Number(match[1]) : null;
    if (/^\d+$/.test(match[2])) {
      const total = Number(match[2]);
      if (current === null) return [null, total, 'none'];
      return [current, total, current === total ? 'complete' : 'incomplete'];
    }
    return [current, null, 'unknown_total'];
  }

  function parseChaptersListing(value) {
    const match = LISTING_CHAPTERS_RE.exec(norm(value));
    if (!match) return [null, null, 'none'];
    if (match[3] !== undefined) {
      return [/^\d+$/.test(match[3]) ? Number(match[3]) : null, null, 'none'];
    }
    const current = /^\d+$/.test(match[1]) ? Number(match[1]) : null;
    if (/^\d+$/.test(match[2])) {
      const total = Number(match[2]);
      if (current === null) return [null, total, 'none'];
      return [current, total, current === total ? 'complete' : 'incomplete'];
    }
    return [current, null, 'unknown_total'];
  }

  function applyStatPair(key, value, fields) {
    if (Object.prototype.hasOwnProperty.call(DATE_FIELD_BY_STAT, key)) {
      const date = extractDate(value);
      if (date && !(DATE_FIELD_BY_STAT[key] in fields)) fields[DATE_FIELD_BY_STAT[key]] = date;
      return 'none';
    }
    if (STAT_COUNT_KEYS.has(key)) {
      const count = extractIntLoose(value);
      if (count !== null && !(key in fields)) fields[key] = count;
      return 'none';
    }
    if (key === 'chapters') {
      const parts = parseChaptersSearch(value);
      if (parts[0] !== null && !('chapters_current' in fields)) fields.chapters_current = parts[0];
      if (parts[1] !== null && !('chapters_total' in fields)) fields.chapters_total = parts[1];
      return parts[2];
    }
    return 'none';
  }

  function parseStatsText(text) {
    const fields = {};
    let state = 'none';
    for (const pair of [['Published', 'published_date'], ['Updated', 'updated_date'], ['Completed', 'completed_date']]) {
      const re = new RegExp('\\b' + pair[0] + ':\\s*([0-9]{4}-[0-9]{2}-[0-9]{2})(?![0-9])', 'i');
      const match = re.exec(text);
      if (match && !(pair[1] in fields)) fields[pair[1]] = match[1];
    }
    for (const label of ['words', 'comments', 'kudos', 'bookmarks', 'hits']) {
      const re = new RegExp('\\b' + label + ':\\s*([0-9][0-9,]*)', 'i');
      const match = re.exec(text);
      if (match) {
        const count = extractIntLoose(match[1]);
        if (count !== null && !(label in fields)) fields[label] = count;
      }
    }
    const chapters = /\bChapters?:\s*([0-9?]+\s*(?:\/\s*[0-9?]+)?)/i.exec(text);
    if (chapters) {
      const parts = parseChaptersSearch(chapters[1]);
      if (parts[0] !== null && !('chapters_current' in fields)) fields.chapters_current = parts[0];
      if (parts[1] !== null && !('chapters_total' in fields)) fields.chapters_total = parts[1];
      state = parts[2];
    }
    return [fields, state];
  }

  function extractStatsContainer(container) {
    const fields = {};
    let state = 'none';
    for (const dt of Array.from(container.querySelectorAll('dt'))) {
      if (insideRemovedSection(dt, container) || isHiddenTree(dt, container)) continue;
      const key = labelKey(nodeText(dt));
      if (!STAT_KEYS.has(key)) continue;
      const dd = nextElementTag(dt, 'dd');
      if (!dd || insideRemovedSection(dd, container) || isHiddenTree(dd, container)) continue;
      const pairState = applyStatPair(key, textWithoutBlockquotes(dd), fields);
      if (pairState !== 'none') state = pairState;
    }
    const textResult = parseStatsText(textWithoutBlockquotes(container));
    for (const key of Object.keys(textResult[0])) {
      if (!(key in fields)) fields[key] = textResult[0][key];
    }
    if (state === 'none') state = textResult[1];
    return [fields, state];
  }

  function applyStats(result, fields, state) {
    for (const key of Object.keys(fields)) {
      if (fields[key] !== null && fields[key] !== undefined && !(key in result)) result[key] = fields[key];
    }
    if ('completed' in result) return;
    if (state === 'unknown_total') result.completed = false;
    else if (state === 'complete') result.completed = true;
    else if (state === 'incomplete') result.completed = false;
    else if (result.completed_date) result.completed = true;
  }

  // ---------- web detail parsing ----------
  function visibleIn(root, selector, rootBoundary) {
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    const out = [];
    const boundary = rootBoundary || root;
    for (const el of root.querySelectorAll(selector)) {
      if (insideRemovedSection(el, boundary) || isHiddenTree(el, boundary)) continue;
      out.push(el);
    }
    return out;
  }

  function tagValues(dd) {
    let anchors = Array.from(dd.querySelectorAll('a.tag')).filter(function (a) {
      return !isHiddenTree(a, dd);
    });
    if (!anchors.length) {
      anchors = Array.from(dd.querySelectorAll('a')).filter(function (a) {
        return !isHiddenTree(a, dd);
      });
    }
    const values = [];
    for (const anchor of anchors) {
      const text = nodeText(anchor);
      if (text) values.push(text);
    }
    if (values.length) return values;
    const raw = nodeText(dd);
    if (!raw) return [];
    return raw.split(',').map(function (part) { return part.trim(); }).filter(Boolean);
  }

  function singleText(dd) {
    for (const anchor of Array.from(dd.querySelectorAll('a'))) {
      if (isHiddenTree(anchor, dd)) continue;
      const text = nodeText(anchor);
      if (text) return text;
    }
    return nodeText(dd);
  }

  function applyTagField(result, field, isList, dd, boundary) {
    if (field === 'collections') {
      const values = collectionValuesFromContainer(dd, boundary || dd);
      if (values.length) {
        if (!Array.isArray(result[field])) result[field] = [];
        for (const value of values) {
          if (!result[field].includes(value)) result[field].push(value);
        }
      }
      return;
    }
    if (isList) {
      const values = tagValues(dd);
      if (values.length) {
        if (!Array.isArray(result[field])) result[field] = [];
        for (const value of values) {
          if (!result[field].includes(value)) result[field].push(value);
        }
      }
    } else if (!(field in result)) {
      const value = singleText(dd);
      if (value) result[field] = value;
    }
  }

  function extractMetaTags(meta, result) {
    for (const entry of WEB_CLASS_FIELDS) {
      const className = entry[0];
      for (const dd of visibleIn(meta, 'dd', meta)) {
        if (!classListLower(dd).includes(className)) continue;
        applyTagField(result, entry[1], entry[2], dd, meta);
      }
    }
    for (const dt of visibleIn(meta, 'dt', meta)) {
      if (hasAncestorTag(dt, 'dd', meta)) continue;
      const mapping = TAG_LABELS[labelKey(nodeText(dt))];
      if (!mapping) continue;
      const field = mapping[0];
      if (field in result) continue;
      const dd = nextElementTag(dt, 'dd');
      if (dd && !insideRemovedSection(dd, meta) && !isHiddenTree(dd, meta)) {
        applyTagField(result, field, mapping[1], dd, meta);
      }
    }
  }

  function extractTagPairs(dl, result) {
    for (const dt of visibleIn(dl, 'dt', dl)) {
      const mapping = TAG_LABELS[labelKey(nodeText(dt))];
      if (!mapping) continue;
      const dd = nextElementTag(dt, 'dd');
      if (!dd || insideRemovedSection(dd, dl) || isHiddenTree(dd, dl)) continue;
      applyTagField(result, mapping[0], mapping[1], dd, dl);
    }
  }

  function findWebStats(meta) {
    for (const dd of visibleIn(meta, 'dd', meta)) {
      if (classListLower(dd).includes('stats')) return dd;
    }
    const list = visibleIn(meta, 'dl.stats', meta);
    return list.length ? list[0] : null;
  }

  function validDownloadStatsNode(node, preface) {
    if (!node) return false;
    if (insideClassOrId(node, preface, ['summary', 'notes', 'endnotes', 'userstuff'], ['chapters'])) return false;
    if (insideRemovedSection(node, preface)) return false;
    if (hasAncestorOrSelfTag(node, 'blockquote', preface)) return false;
    return !isHiddenTree(node, preface);
  }

  function statsCandidateHasData(node) {
    const result = extractStatsContainer(node);
    return Object.keys(result[0]).length > 0 || result[1] !== 'none';
  }

  function findDownloadStats(preface) {
    for (const candidate of Array.from(preface.querySelectorAll('.stats, #stats'))) {
      if (!validDownloadStatsNode(candidate, preface)) continue;
      let node = candidate;
      if (node.tagName.toLowerCase() === 'dt') {
        node = nextElementTag(node, 'dd');
        if (!validDownloadStatsNode(node, preface)) continue;
      }
      if (statsCandidateHasData(node)) return node;
    }
    for (const dt of preface.querySelectorAll('dt')) {
      const key = labelKey(nodeText(dt));
      if (key !== 'stats' && key !== 'statistics') continue;
      if (!validDownloadStatsNode(dt, preface)) continue;
      const dd = nextElementTag(dt, 'dd');
      if (!dd || !validDownloadStatsNode(dd, preface)) continue;
      if (statsCandidateHasData(dd)) return dd;
    }
    for (const element of preface.querySelectorAll('p, div')) {
      if (!validDownloadStatsNode(element, preface)) continue;
      if (element.querySelector('div, p, dl, blockquote')) continue;
      if (/\b(?:Published|Updated|Completed|Words|Chapters):/i.test(textWithoutBlockquotes(element))) return element;
    }
    return null;
  }

  function findBlockAfter(label, stop) {
    let node = label;
    while (node && node !== stop) {
      for (let sibling = node.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
        if (insideRemovedSection(sibling, stop) || hasAncestorTag(sibling, 'blockquote', stop)) continue;
        if (sibling.tagName.toLowerCase() === 'blockquote') return sibling;
        if (sibling.tagName.toLowerCase() === 'p' && nodeText(sibling)) return null;
        if (HEADING_TAGS.has(sibling.tagName.toLowerCase()) ||
            classListLower(sibling).includes('heading')) return null;
        if (sibling.tagName.toLowerCase() === 'dd') {
          const inner = sibling.querySelector('blockquote');
          return inner || null;
        }
        const block = sibling.querySelector('blockquote');
        if (block) return block;
      }
      const parent = node.parentElement;
      if (!parent || parent === stop) return null;
      const ptag = parent.tagName.toLowerCase();
      if (ptag === 'body' || ptag === 'html') return null;
      node = parent;
    }
    return null;
  }

  function extractSummary(preface) {
    if (!preface) return null;
    for (const container of visibleIn(preface, '.summary', preface)) {
      if (hasAncestorTag(container, 'blockquote', preface)) continue;
      let block = null;
      if (container.tagName.toLowerCase() === 'blockquote') {
        block = container;
      } else {
        block = container.querySelector('blockquote');
        if (!block) block = container.querySelector('.userstuff');
      }
      if (block) {
        const text = summaryText(block);
        if (text) return text;
      }
    }
    const labels = preface.querySelectorAll('h1,h2,h3,h4,h5,h6,dt,label,strong,b,p,span');
    for (const element of labels) {
      if (hasAncestorTag(element, 'blockquote', preface)) continue;
      if (insideRemovedSection(element, preface) || isHiddenTree(element, preface)) continue;
      if (!SUMMARY_LABEL_RE.test(nodeText(element))) continue;
      const block = findBlockAfter(element, preface);
      if (!block) continue;
      if (insideRemovedSection(block, preface) || isHiddenTree(block, preface)) continue;
      const text = summaryText(block);
      if (text) return text;
    }
    return null;
  }

  function authorsFromByline(byline) {
    if (!byline) return [];
    const names = [];
    let authorAnchors = Array.from(byline.querySelectorAll('a')).filter(function (a) {
      return relTokens(a).includes('author');
    });
    if (!authorAnchors.length) authorAnchors = Array.from(byline.querySelectorAll('a'));
    for (const anchor of authorAnchors) {
      if (isHiddenTree(anchor, byline)) continue;
      const name = nodeText(anchor);
      if (name && !names.includes(name)) names.push(name);
    }
    if (names.length) return names;
    let raw = nodeText(byline);
    raw = raw.replace(/^(?:by|written\s+by)\s+/i, '');
    if (!raw) return [];
    for (const part of raw.split(/\s*(?:,|&|\band\b)\s*/i)) {
      const name = part.trim();
      if (name && !names.includes(name)) names.push(name);
    }
    return names;
  }

  function workIdFromMessages(preface) {
    const ids = [];
    for (const message of preface.querySelectorAll('.message')) {
      if (insideRemovedSection(message, preface) || isHiddenTree(message, preface)) continue;
      const anchorIds = trustedIdsFromAnchors(message);
      for (const id of anchorIds) ids.push(id);
      if (!anchorIds.length) {
        const text = nodeText(message);
        TEXT_WORK_URL_RE.lastIndex = 0;
        let match;
        while ((match = TEXT_WORK_URL_RE.exec(text)) !== null) ids.push(match[1]);
      }
    }
    return singleId(ids);
  }

  function extractWebDetail(doc, urlObj, parts) {
    const webMeta = parts.webMeta;
    const webPreface = parts.webPreface;
    const webTitleEl = parts.webTitleEl;
    const webBylineEl = parts.webBylineEl;
    const result = {};

    if (webMeta) {
      extractMetaTags(webMeta, result);
      const statsContainer = findWebStats(webMeta);
      if (statsContainer) {
        const stats = extractStatsContainer(statsContainer);
        applyStats(result, stats[0], stats[1]);
      }
    }
    if (webTitleEl) {
      const title = nodeText(webTitleEl);
      if (title) result.title = title;
    }
    const ids = [];
    if (webTitleEl) {
      for (const id of trustedIdsFromAnchors(webTitleEl)) ids.push(id);
    }
    for (const id of headWorkIds(doc)) ids.push(id);
    const urlId = urlWorkId(urlObj.pathname);
    if (urlId) ids.push(urlId);
    if (new Set(ids).size > 1) throw new Error('conflicting work identifiers');
    if (ids.length) {
      result.work_id = ids[0];
      result.source_url = canonicalUrl(ids[0]);
    }
    if (webBylineEl) {
      const authors = authorsFromByline(webBylineEl);
      if (authors.length) result.authors = authors;
    }
    const collectionValues = [];
    if (webMeta) collectionValues.push(...extractCollectionsFromRoot(webMeta, webMeta));
    if (webPreface) collectionValues.push(...extractCollectionsFromRoot(webPreface, webPreface));
    if (collectionValues.length) {
      result.collections = uniqueList((result.collections || []).concat(collectionValues));
    }
    const summary = extractSummary(webPreface);
    if (summary) result.summary = summary;
    if (!result.work_id && !result.title) throw new Error('no work metadata');
    return result;
  }

  function extractDownload(doc, parts) {
    const preface = parts.preface;
    const result = {};
    if (parts.h1El) {
      const title = nodeText(parts.h1El);
      if (title) result.title = title;
    }
    if (parts.bylineEl) {
      const authors = authorsFromByline(parts.bylineEl);
      if (authors.length) result.authors = authors;
    }
    const summary = extractSummary(preface);
    if (summary) result.summary = summary;
    if (parts.workId) {
      result.work_id = parts.workId;
      result.source_url = canonicalUrl(parts.workId);
    }
    if (parts.tagsDl) extractTagPairs(parts.tagsDl, result);
    const collectionValues = extractCollectionsFromRoot(preface, preface);
    if (collectionValues.length) {
      result.collections = uniqueList((result.collections || []).concat(collectionValues));
    }
    if (parts.statsEl) {
      const stats = extractStatsContainer(parts.statsEl);
      applyStats(result, stats[0], stats[1]);
    }
    if (!result.work_id && !result.title) throw new Error('no work metadata');
    return result;
  }

  // ---------- listing parsing ----------
  function urlPath(href) {
    if (typeof href !== 'string' || !href.trim()) return '';
    const raw = href.trim();
    try {
      if (/^(?:https?:)?\/\//i.test(raw)) {
        const parsed = new URL(raw.indexOf('//') === 0 ? 'https:' + raw : raw);
        if (!isAo3Host(parsed)) return '';
        return parsed.pathname;
      }
    } catch (_) { return ''; }
    return raw.split('?')[0].split('#')[0];
  }

  function isTagsHref(href) {
    const path = urlPath(href);
    const parts = path.split('/').filter(Boolean);
    return parts.length >= 2 && parts[0].toLowerCase() === 'tags';
  }

  function listingKind(doc, urlObj) {
    for (const heading of doc.querySelectorAll('#main h2.heading, #main h2, h2.heading')) {
      for (const anchor of heading.querySelectorAll('a[href]')) {
        if (isTagsHref(anchor.getAttribute('href'))) return 'fandom';
      }
      const text = nodeText(heading).toLowerCase();
      if (text.indexOf('works in') !== -1) return 'fandom';
      if (text.indexOf('search result') !== -1) return 'search';
    }
    for (const element of doc.querySelectorAll('link[rel~="canonical"], meta[property="og:url"]')) {
      const value = element.tagName.toLowerCase() === 'link' ? element.getAttribute('href') : element.getAttribute('content');
      const path = urlPath(value);
      if (path.toLowerCase().indexOf('/works/search') !== -1) return 'search';
      if (isTagsHref(value)) return 'fandom';
    }
    const form = doc.querySelector('form#work-filters');
    if (form) {
      const action = (form.getAttribute('action') || '').toLowerCase();
      if (action.indexOf('/works/search') !== -1) return 'search';
      const tagInput = form.querySelector('input[name="tag_id"]');
      if (tagInput && String(tagInput.getAttribute('value') || '').trim()) return 'fandom';
    }
    const pathLower = (urlObj ? urlObj.pathname : '').toLowerCase();
    if (pathLower.indexOf('/works/search') !== -1) return 'search';
    if (pathLower.indexOf('/tags/') === 0) return 'fandom';
    return doc.querySelector('#main.works-index') ? 'fandom' : 'search';
  }

  function findListingCards(doc) {
    if (allStructural(doc, '#preface, dl.work.meta, #workskin .preface').length) {
      return { isListing: false, cards: [] };
    }
    const index = firstVisible(doc, 'ol.work.index');
    if (index) {
      const cards = [];
      for (const child of Array.from(index.children)) {
        if (child.tagName.toLowerCase() !== 'li') continue;
        const cls = classListLower(child);
        if (!(cls.includes('work') || cls.includes('blurb'))) continue;
        if (isHiddenTree(child, index)) continue;
        cards.push(child);
      }
      return { isListing: true, cards };
    }
    const cards = allStructural(doc, 'li.work.blurb');
    return { isListing: cards.length > 0, cards };
  }

  function extractHeading(heading) {
    if (!heading) return [null, []];
    const anchors = Array.from(heading.querySelectorAll('a'));
    const authorAnchors = anchors.filter(function (a) { return relTokens(a).includes('author'); });
    let title = null;
    for (const anchor of anchors) {
      if (relTokens(anchor).includes('author')) continue;
      const text = nodeText(anchor);
      if (text) { title = text; break; }
    }
    if (title === null && !authorAnchors.length) {
      const text = nodeText(heading);
      if (text) {
        const match = /^(.*?)(?:\s+by\s+.*)?$/i.exec(text);
        title = ((match ? match[1] : text) || '').trim() || null;
      }
    }
    let authors = [];
    if (authorAnchors.length) {
      authors = uniqueList(authorAnchors.map(function (a) { return nodeText(a); }).filter(Boolean));
      if (authors.length) return [title, authors];
    }
    authors = [];
    let seenFor = false;
    for (const child of Array.from(heading.childNodes)) {
      if (child.nodeType === 1) {
        if (child.tagName.toLowerCase() !== 'a') continue;
        const href = child.getAttribute('href') || '';
        if (!seenFor && USER_HREF_RE.test(href.trim())) {
          const text = nodeText(child);
          if (text && !authors.includes(text)) authors.push(text);
        }
      } else if (child.nodeType === 3) {
        if (/\bfor\b/i.test(child.nodeValue || '')) seenFor = true;
      }
    }
    if (authors.length) return [title, authors];
    let text = nodeText(heading);
    if (title && text.indexOf(title) === 0) text = text.slice(title.length).trim();
    text = text.replace(/^(?:by|written\s+by)\s+/i, '');
    text = text.split(/\s+for\s+/i)[0].trim();
    if (!text) return [title, []];
    const parts = text.split(/\s*(?:,|&|\band\b)\s*/i).map(function (p) { return p.trim(); }).filter(Boolean);
    return [title, uniqueList(parts)];
  }

  function extractFandoms(card) {
    const values = [];
    for (const heading of allStructural(card, 'h5.fandoms, h5.fandom')) {
      let anchors = Array.from(heading.querySelectorAll('a.tag')).filter(function (a) { return !isHiddenTree(a, card); });
      if (!anchors.length) anchors = Array.from(heading.querySelectorAll('a')).filter(function (a) { return !isHiddenTree(a, card); });
      for (const anchor of anchors) {
        const text = nodeText(anchor);
        if (text) values.push(text);
      }
    }
    return uniqueList(values);
  }

  function extractSeries(card) {
    const values = [];
    for (const seriesList of allStructural(card, 'ul.series')) {
      const anchors = Array.from(seriesList.querySelectorAll('a')).filter(function (a) { return !isHiddenTree(a, card); });
      if (anchors.length) {
        for (const anchor of anchors) values.push(nodeText(anchor));
      } else {
        for (const item of seriesList.querySelectorAll('li')) values.push(nodeText(item));
      }
    }
    return uniqueList(values);
  }

  function parseListingTags(card) {
    const values = {};
    for (const tagList of allStructural(card, 'ul.tags')) {
      let items = Array.from(tagList.children).filter(function (el) { return el.tagName.toLowerCase() === 'li'; });
      if (!items.length) {
        items = Array.from(tagList.querySelectorAll('li')).filter(function (el) {
          return !insideUserContent(el, tagList) && !isHiddenTree(el, card);
        });
      }
      for (const item of items) {
        if (isHiddenTree(item, card)) continue;
        let field = null;
        for (const name of classListLower(item)) {
          if (LISTING_TAG_FIELDS[name]) { field = LISTING_TAG_FIELDS[name]; break; }
        }
        if (!field) continue;
        if (field === 'collections') {
          for (const text of collectionValuesFromContainer(item, card)) {
            if (!Array.isArray(values[field])) values[field] = [];
            if (!values[field].includes(text)) values[field].push(text);
          }
          continue;
        }
        let anchors = Array.from(item.querySelectorAll('a.tag')).filter(function (a) { return !isHiddenTree(a, card); });
        if (!anchors.length) anchors = Array.from(item.querySelectorAll('a')).filter(function (a) { return !isHiddenTree(a, card); });
        let itemValues = anchors.map(function (a) { return nodeText(a); }).filter(Boolean);
        if (!itemValues.length) {
          const text = nodeText(item);
          if (text) itemValues = [text];
        }
        for (const text of itemValues) {
          if (!Array.isArray(values[field])) values[field] = [];
          if (!values[field].includes(text)) values[field].push(text);
        }
      }
    }
    return values;
  }

  function extractRating(card) {
    for (const span of allStructural(card, 'ul.required-tags span.rating')) {
      const inner = span.querySelector('span.text') || span;
      const text = nodeText(inner) || norm(span.getAttribute('title') || '');
      if (text) return text;
      for (const cls of classListLower(span)) {
        if (RATING_CLASSES[cls]) return RATING_CLASSES[cls];
      }
    }
    return null;
  }

  function extractCategories(card) {
    const values = [];
    for (const span of allStructural(card, 'ul.required-tags span.category, ul.required-tags span.categories')) {
      const inner = span.querySelector('span.text') || span;
      const text = nodeText(inner) || norm(span.getAttribute('title') || '');
      let parts;
      if (text) {
        parts = text.split(',').map(function (part) { return part.trim(); }).filter(Boolean);
      } else {
        parts = classListLower(span).filter(function (cls) { return CATEGORY_CLASSES[cls]; }).map(function (cls) { return CATEGORY_CLASSES[cls]; });
      }
      for (const part of parts) {
        if (part && !values.includes(part)) values.push(part);
      }
    }
    return values;
  }

  function extractWarningFallback(card) {
    for (const span of allStructural(card, 'ul.required-tags span.warnings')) {
      const inner = span.querySelector('span.text') || span;
      const text = nodeText(inner) || norm(span.getAttribute('title') || '');
      if (text) return uniqueList(text.split(',').map(function (part) { return part.trim(); }).filter(Boolean));
      const cls = classListLower(span);
      if (cls.includes('warning-no')) return ['No Archive Warnings Apply'];
      if (cls.includes('warning-choosenotto')) return ['Creator Chose Not To Use Archive Warnings'];
    }
    return [];
  }

  function strictIntListing(text) {
    const value = norm(text);
    if (!COUNT_FULL_RE.test(value)) return null;
    const number = Number(value.replace(/,/g, ''));
    return Number.isSafeInteger(number) ? number : null;
  }

  function extractUpdatedDate(card) {
    const element = firstVisible(card, 'p.datetime');
    if (!element) return null;
    const text = nodeText(element);
    if (!text) return null;
    let match = ISO_DATE_RE.exec(text);
    if (match && validIsoDate(match[1])) return match[1];
    match = DMY_DATE_RE.exec(text);
    if (match) {
      const month = MONTHS[match[2].toLowerCase()];
      if (month) {
        const iso = String(Number(match[3])).padStart(4, '0') + '-' +
          String(month).padStart(2, '0') + '-' + String(Number(match[1])).padStart(2, '0');
        if (validIsoDate(iso)) return iso;
      }
    }
    match = MDY_DATE_RE.exec(text);
    if (match) {
      const month = MONTHS[match[1].toLowerCase()];
      if (month) {
        const iso = String(Number(match[3])).padStart(4, '0') + '-' +
          String(month).padStart(2, '0') + '-' + String(Number(match[2])).padStart(2, '0');
        if (validIsoDate(iso)) return iso;
      }
    }
    return null;
  }

  function extractListingStats(card) {
    const values = {};
    let chapterState = 'none';
    const stats = firstVisible(card, 'dl.stats');
    if (stats) {
      // Direct dt/dd pairs only, matching the Python listing parser.
      const fieldNames = new Set([
        'language', 'words', 'chapters', 'comments', 'kudos', 'bookmarks',
        'hits', 'published', 'updated', 'completed'
      ]);
      const dds = Array.from(stats.children).filter(function (el) { return el.tagName.toLowerCase() === 'dd'; });
      for (const dd of dds) {
        const labels = classListLower(dd).filter(function (name) { return fieldNames.has(name); });
        let key = null;
        if (labels.length === 1) {
          key = labels[0];
        } else {
          const dt = dd.previousElementSibling;
          if (dt && dt.tagName.toLowerCase() === 'dt') key = labelKey(nodeText(dt));
        }
        if (!key || !fieldNames.has(key)) continue;
        if (key === 'published' || key === 'updated' || key === 'completed') {
          const match = ISO_DATE_RE.exec(nodeText(dd));
          if (match) values[key + '_date'] = match[1];
          continue;
        }
        if (key === 'language') {
          const text = singleText(dd);
          if (text) values.language = text;
          continue;
        }
        if (key === 'chapters') {
          const parts = parseChaptersListing(nodeText(dd));
          if (parts[0] !== null) values.chapters_current = parts[0];
          if (parts[1] !== null) values.chapters_total = parts[1];
          if (parts[2] !== 'none') chapterState = parts[2];
          continue;
        }
        const number = strictIntListing(nodeText(dd));
        if (number !== null) values[key] = number;
      }
    }
    let indicator = null;
    const span = firstVisible(card, 'ul.required-tags span.iswip');
    if (span) {
      const cls = classListLower(span);
      if (cls.includes('complete-yes')) indicator = true;
      else if (cls.includes('complete-no')) indicator = false;
    }
    if (chapterState === 'complete') values.completed = true;
    else if (chapterState === 'incomplete' || chapterState === 'unknown_total') values.completed = false;
    else if (indicator !== null) values.completed = indicator;
    return values;
  }

  function extractListingSummary(card) {
    for (const node of allStructural(card, 'blockquote.summary, div.summary')) {
      const block = node.tagName.toLowerCase() === 'blockquote' ? node : node.querySelector('blockquote');
      if (block) {
        const text = summaryText(block);
        if (text) return text;
      }
    }
    return null;
  }

  function parseListingCard(card) {
    try {
      const heading = firstVisible(card, 'h4.heading');
      const headingResult = extractHeading(heading);
      const title = headingResult[0];
      const authors = headingResult[1];

      const trustedIds = [];
      let statsNode = firstVisible(card, 'dl.stats');
      if (heading) {
        for (const anchor of heading.querySelectorAll('a')) {
          if (isHiddenTree(anchor, card)) continue;
          const id = workIdFromHref(anchor.getAttribute('href'));
          if (id) trustedIds.push(id);
        }
      }
      if (statsNode) {
        for (const anchor of statsNode.querySelectorAll('a')) {
          if (isHiddenTree(anchor, card)) continue;
          const id = workIdFromHref(anchor.getAttribute('href'));
          if (id) trustedIds.push(id);
        }
      }
      if (new Set(trustedIds).size > 1) return null;
      const workId = trustedIds.length ? trustedIds[0] : null;
      const containerMatch = /^work_([1-9][0-9]*)$/.exec(card.getAttribute('id') || '');
      if (containerMatch && workId && containerMatch[1] !== workId) return null;
      if (!workId) return null;

      const tagValues = parseListingTags(card);
      const fandoms = uniqueList(extractFandoms(card).concat(tagValues.fandoms || []));
      const series = uniqueList(extractSeries(card).concat(tagValues.series || []));
      const collections = uniqueList(
        extractCollectionsFromRoot(card, card).concat(tagValues.collections || [])
      );
      const warnings = uniqueList((tagValues.archive_warnings || []).concat(extractWarningFallback(card)));
      const categories = uniqueList(extractCategories(card));
      const rating = extractRating(card);
      const summary = extractListingSummary(card);
      const updatedDate = extractUpdatedDate(card);
      const stats = extractListingStats(card);
      const raw = {
        work_id: workId,
        source_url: canonicalUrl(workId),
        title: title,
        authors: authors,
        fandoms: fandoms,
        rating: rating,
        archive_warnings: warnings,
        categories: categories,
        relationships: tagValues.relationships || null,
        characters: tagValues.characters || null,
        additional_tags: tagValues.additional_tags || null,
        language: null,
        published_date: null,
        updated_date: updatedDate,
        completed_date: null,
        words: null,
        chapters_current: null,
        chapters_total: null,
        completed: null,
        series: series,
        summary: summary,
        kudos: null,
        hits: null,
        bookmarks: null,
        comments: null,
        collections: collections.length ? collections : null
      };
      for (const key of Object.keys(stats)) raw[key] = stats[key];
      if (!raw.work_id && !raw.title) return null;
      return raw;
    } catch (_) {
      return null;
    }
  }

  function extractListing(doc, urlObj, cards, timestamp) {
    const kind = listingKind(doc, urlObj);
    const rows = [];
    let failed = 0;
    for (const card of cards) {
      const raw = parseListingCard(card);
      if (!raw || !raw.work_id) {
        failed += 1;
        continue;
      }
      try {
        rows.push(normalizeRecord(raw, timestamp));
      } catch (_) {
        failed += 1;
      }
    }
    return { kind: kind, count: cards.length, rows: rows, failed: failed };
  }

  // ---------- page classification ----------
  function documentTitle(doc) {
    const titleEl = doc.querySelector('title');
    return (titleEl ? nodeText(titleEl) : (doc.title || '')).trim().toLowerCase();
  }

  function isBlockedPage(doc, urlObj) {
    const path = (urlObj.pathname || '').toLowerCase();
    if (/^\/users\/(?:login|sign_in|register)(?:\/|$)/.test(path)) return true;
    if (doc.querySelector('#challenge-form, #challenge-running, #cf-challenge-running, #cf-wrapper, #challenge-stage, .cf-turnstile')) return true;
    if (doc.querySelector('iframe[src*="challenges.cloudflare.com"]')) return true;
    if (doc.querySelector('#restricted, .adult-warning')) return true;
    // AO3 游客页的站点页眉自带登录框。逐个核对，避免漏掉正文区另一个登录要求。
    const loginControls = '#login, #signin, #loginform, form#new_user, form[action*="/users/login"], input[type="password"]';
    for (const control of doc.querySelectorAll(loginControls)) {
      if (control.closest('#main') || !control.closest('#header #login')) return true;
    }
    const title = documentTitle(doc);
    if (/^(403|429)\b/.test(title)) return true;
    if (/(just a moment|attention required|checking your browser|access denied|captcha)/.test(title)) return true;
    for (const node of doc.querySelectorAll('#main h1, #main h2, #main h3, .notice, .alert, .flash, #intro, .error')) {
      const text = nodeText(node).toLowerCase();
      if (!text) continue;
      if (/(only available to (?:registered|logged[- ]?in) users|this work is restricted|restricted work|this work could have adult content|adult content warning|you must be logged in|please log in|sign in to continue|verify you are human|checking your browser)/.test(text)) return true;
    }
    const genuine = doc.querySelector('dl.work.meta, #workskin .preface, #preface, ol.work.index, li.work.blurb');
    if (!genuine) {
      if (/(just a moment|log\s*in|sign\s*in|challenge|login)/.test(title)) return true;
      for (const node of doc.querySelectorAll('h1, h2, h3')) {
        if (/^(?:log\s*in|sign\s*in)\b/i.test(nodeText(node))) return true;
      }
    }
    return false;
  }

  function detailParts(doc) {
    const webMeta = firstVisible(doc, 'dl.work.meta');
    let webPreface = firstVisible(doc, '#workskin .preface');
    if (!webPreface && webMeta) webPreface = firstVisible(doc, '.preface');
    const webTitleEl = webPreface ? firstTextVisible(webPreface, '.title') : null;
    const webBylineEl = webPreface ? firstTextVisible(webPreface, '.byline') : null;
    const isDetail = !!webMeta || !!(webPreface && (webTitleEl || webBylineEl));
    return { webMeta, webPreface, webTitleEl, webBylineEl, isDetail };
  }

  function downloadParts(doc) {
    const prefaces = Array.from(doc.querySelectorAll('#preface')).filter(function (el) {
      return !insideRemovedSection(el, doc) && !isHiddenTree(el, doc);
    });
    if (!prefaces.length) return null;
    const preface = prefaces[0];
    const h1El = firstTextVisible(preface, 'h1');
    const bylineEl = firstTextVisible(preface, '.byline');
    let tagsDl = firstVisible(preface, '.meta dl.tags');
    if (!tagsDl) tagsDl = firstVisible(preface, 'dl.tags');
    const statsEl = findDownloadStats(preface);
    const workId = workIdFromMessages(preface);
    const genuine = !!(workId || tagsDl || statsEl || bylineEl);
    return { preface, h1El, bylineEl, tagsDl, statsEl, workId, genuine };
  }

  function unsupportedResult() {
    return { kind: 'unsupported', count: 0, rows: [], failed: 0 };
  }

  globalThis.ao3Parse = function (doc, url, preview) {
    try {
      if (!doc || typeof doc.querySelectorAll !== 'function') return unsupportedResult();
      const parsed = parseAbsoluteUrl(url);
      if (!parsed) return unsupportedResult();
      const previewOnly = preview === true;
      const scheme = parsed.protocol.toLowerCase();
      const timestamp = new Date().toISOString();

      if (scheme === 'file:') {
        const parts = downloadParts(doc);
        if (!parts || !parts.genuine) return unsupportedResult();
        if (previewOnly) return { kind: 'download', count: 1, rows: [], failed: 0 };
        try {
          const raw = extractDownload(doc, parts);
          return { kind: 'download', count: 1, rows: [normalizeRecord(raw, timestamp)], failed: 0 };
        } catch (_) {
          return { kind: 'download', count: 1, rows: [], failed: 1 };
        }
      }

      if (scheme !== 'https:' || !isAo3Host(parsed)) return unsupportedResult();
      if (isBlockedPage(doc, parsed)) return unsupportedResult();

      const detail = detailParts(doc);
      if (detail.isDetail) {
        if (previewOnly) return { kind: 'detail', count: 1, rows: [], failed: 0 };
        try {
          const raw = extractWebDetail(doc, parsed, detail);
          return { kind: 'detail', count: 1, rows: [normalizeRecord(raw, timestamp)], failed: 0 };
        } catch (_) {
          return { kind: 'detail', count: 1, rows: [], failed: 1 };
        }
      }

      const listing = findListingCards(doc);
      if (!listing.isListing) return unsupportedResult();
      const kind = listingKind(doc, parsed);
      if (previewOnly) {
        return { kind: kind, count: listing.cards.length, rows: [], failed: 0 };
      }
      return extractListing(doc, parsed, listing.cards, timestamp);
    } catch (_) {
      return unsupportedResult();
    }
  };
})();
