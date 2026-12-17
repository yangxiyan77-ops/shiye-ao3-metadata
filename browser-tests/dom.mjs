/* Browser-side DOM parser tests. Run after extension/dom.js is loaded. */

const FIELDS = [
  'work_id', 'source_url', 'title', 'authors', 'fandoms', 'rating',
  'archive_warnings', 'categories', 'relationships', 'characters',
  'additional_tags', 'language', 'published_date', 'updated_date',
  'completed_date', 'words', 'chapters_current', 'chapters_total',
  'completed', 'series', 'summary', 'kudos', 'hits', 'bookmarks',
  'comments', 'extracted_at', 'collections'
];
const LIST_FIELDS = new Set([
  'authors', 'fandoms', 'archive_warnings', 'categories',
  'relationships', 'characters', 'additional_tags', 'series', 'collections'
]);
const COUNT_FIELDS = new Set([
  'words', 'chapters_current', 'chapters_total', 'kudos', 'hits',
  'bookmarks', 'comments'
]);
const DATE_FIELDS = new Set(['published_date', 'updated_date', 'completed_date']);

const SHARED_LIST_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Synthetic</title></head><body>
<div id="main" class="works-index"><h2 class="heading">Works in <a href="/tags/A">A</a></h2>
<ol class="work index group"><li class="work blurb group" id="work_101">
<div class="header module"><h4 class="heading"><a href="/works/101">双星 • Δ</a> by <a rel="author" href="/users/A">A</a>, <a rel="author" href="/users/B">乙</a></h4>
<h5 class="fandoms heading"><a class="tag">宇宙</a><a class="tag">Space</a></h5>
<p class="datetime">01 Mar 2025</p></div>
<ul class="tags commas"><li class="freeforms"><a class="tag">A, B</a></li><li class="freeforms"><a class="tag">星</a></li></ul>
<dl class="stats"><dt>Language:</dt><dd class="language">中文</dd><dt>Words:</dt><dd class="words">1,234</dd><dt>Chapters:</dt><dd class="chapters">2/?</dd><dt>Hits:</dt><dd class="hits">0</dd></dl></li></ol></div></body></html>`;

function fail(message) {
  throw new Error(message);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function equal(actual, expected, label) {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) fail(label + ': expected ' + right + ' got ' + left);
}

function parseDocument(html) {
  const Parser = globalThis.DOMParser;
  assert(typeof Parser === 'function', 'DOMParser is required');
  return new Parser().parseFromString(html, 'text/html');
}

function parse(html, url, preview) {
  assert(typeof globalThis.ao3Parse === 'function', 'globalThis.ao3Parse is not loaded');
  return globalThis.ao3Parse(parseDocument(html), url, preview === true);
}

function expectedRecord(overrides) {
  const record = {};
  for (const field of FIELDS) record[field] = null;
  for (const key of Object.keys(overrides || {})) record[key] = overrides[key];
  return record;
}

function assertRecordShape(row, label) {
  assert(row !== null && typeof row === 'object' && !Array.isArray(row), label + ': plain record object');
  equal(FIELDS.length, 27, 'contract: 27 fields');
  equal(Object.keys(row), FIELDS, label + ': exact 27 field keys in order');
  assert(typeof row.extracted_at === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(row.extracted_at),
    label + ': extracted_at UTC ISO');
  for (const field of FIELDS) {
    if (field === 'extracted_at') continue;
    const value = row[field];
    if (field === 'completed') {
      assert(value === null || typeof value === 'boolean', label + ': completed type');
    } else if (LIST_FIELDS.has(field)) {
      assert(value === null || (Array.isArray(value) && value.every((item) => typeof item === 'string')),
        label + ': ' + field + ' list type');
    } else if (COUNT_FIELDS.has(field)) {
      assert(value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 0),
        label + ': ' + field + ' count type');
    } else if (DATE_FIELDS.has(field)) {
      assert(value === null || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)),
        label + ': ' + field + ' date type');
    } else {
      assert(value === null || typeof value === 'string', label + ': ' + field + ' text type');
    }
  }
}

function assertRecord(row, expected, label) {
  assertRecordShape(row, label);
  for (const field of FIELDS) {
    if (field === 'extracted_at') continue;
    const want = Object.prototype.hasOwnProperty.call(expected, field) ? expected[field] : null;
    equal(row[field], want, label + '.' + field);
  }
}

function assertNoText(row, secret, label) {
  assert(JSON.stringify(row).indexOf(secret) === -1, label + ': leaked ' + secret);
}

function assertNoSecrets(row, label) {
  for (const secret of ['NOTES_SECRET', 'BODY_SECRET', 'HIDDEN_SECRET', 'GIFT_SECRET']) {
    assertNoText(row, secret, label);
  }
}

function assertPreview(result, kind, count, label) {
  equal(result, { kind: kind, count: count, rows: [], failed: 0 }, label);
}

const SEARCH_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Search</title></head><body>
<div id="main" class="works-index filtered region">
<h2 class="heading">1 - 2 of 2 Works</h2>
<form id="work-filters" action="/works/search"></form>
<ol class="work index group">
<li class="work blurb group" id="work_12345">
  <div class="header module">
    <h4 class="heading"><a href="/works/12345">Synthetic Work</a> by
      <a rel="author" href="/users/a">Writer One</a> and
      <a rel="author" href="/users/b">Writer Two</a> for
      <a href="/users/gift">Gift Recipient</a></h4>
    <h5 class="fandoms heading"><a class="tag">Fandom One</a><a class="tag">Café 宇宙</a></h5>
    <ul class="required-tags">
      <li><span class="rating-teen rating"><span class="text">Teen And Up Audiences</span></span></li>
      <li><span class="warning-no warnings"><span class="text">No Archive Warnings Apply</span></span></li>
      <li><span class="category-multi category"><span class="text">F/F, Gen</span></span></li>
      <li><span class="complete-no iswip"><span class="text">Work in Progress</span></span></li>
    </ul>
    <p class="datetime">05 Feb 2024</p>
  </div>
  <ul class="tags commas">
    <li class="warnings"><strong><a class="tag">No Archive Warnings Apply</a></strong></li>
    <li class="relationships"><a class="tag">A/B</a></li>
    <li class="characters"><a class="tag">Alice</a>, <a class="tag">Bob</a></li>
    <li class="freeforms"><a class="tag">Fluff, Hurt/Comfort</a><a class="tag">星</a></li>
  </ul>
  <ul class="series">
    <li>Part <strong>1</strong> of <a href="/series/1">Series Alpha</a></li>
    <li>Part <strong>2</strong> of <a href="/series/2">Series Beta</a></li>
  </ul>
  <blockquote class="userstuff summary"><p>First <em>line</em>.</p><p>Second<br>line.</p></blockquote>
  <div class="notes">NOTES_SECRET</div><div hidden>HIDDEN_SECRET</div>
  <dl class="stats">
    <dt class="language">Language:</dt><dd class="language">English</dd>
    <dt class="words">Words:</dt><dd class="words">1,234</dd>
    <dt class="chapters">Chapters:</dt><dd class="chapters">2/?</dd>
    <dt class="comments">Comments:</dt><dd class="comments">4</dd>
    <dt class="kudos">Kudos:</dt><dd class="kudos">5</dd>
    <dt class="bookmarks">Bookmarks:</dt><dd class="bookmarks">6</dd>
    <dt class="hits">Hits:</dt><dd class="hits">7,890</dd>
  </dl>
</li>
<li class="anonymous work blurb group" id="work_701">
  <div class="header module"><h4 class="heading"><a href="/works/701">Anonymous Work</a> by Anonymous</h4></div>
</li>
</ol></div></body></html>`;

const DETAIL_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Detail</title>
<link rel="canonical" href="https://archiveofourown.org/works/12345">
<meta property="og:url" content="https://archiveofourown.org/works/12345">
</head><body><div id="main" class="works-show region"><div id="workskin">
<div class="preface group">
  <h2 class="title heading"><a href="/works/12345">星海之约 &amp; Beyond</a></h2>
  <h3 class="byline heading">
    <a rel="author" href="/users/alice">Alice 爱丽丝</a>
    <a rel="author" href="/users/bob">Bob O'Brien</a>
    for <a href="/users/gift">Gift Recipient</a>
  </h3>
  <dl class="work meta group">
    <dt class="rating tags"><h3 class="heading">Rating:</h3></dt>
    <dd class="rating tags"><a class="tag" href="/tags/1">Teen And Up Audiences</a></dd>
    <dt class="warning tags"><h3 class="heading">Archive Warning:</h3></dt>
    <dd class="warning tags"><a class="tag" href="/tags/2">Major Character Death</a></dd>
    <dt class="category tags"><h3 class="heading">Category:</h3></dt>
    <dd class="category tags"><a class="tag" href="/tags/3">F/M</a><a class="tag" href="/tags/4">Gen</a></dd>
    <dt class="fandom tags"><h3 class="heading">Fandom:</h3></dt>
    <dd class="fandom tags"><a class="tag" href="/tags/5">Original Work</a><a class="tag" href="/tags/6">Café 宇宙</a></dd>
    <dt class="relationship tags"><h3 class="heading">Relationship:</h3></dt>
    <dd class="relationship tags"><a class="tag" href="/tags/7">Alice/Bob</a></dd>
    <dt class="character tags"><h3 class="heading">Character:</h3></dt>
    <dd class="character tags"><a class="tag" href="/tags/8">Alice</a></dd>
    <dt class="freeform tags"><h3 class="heading">Additional Tags:</h3></dt>
    <dd class="freeform tags"><a class="tag" href="/tags/9">Fluff</a><a class="tag" href="/tags/10">中文标签</a></dd>
    <dt class="language"><h3 class="heading">Language:</h3></dt>
    <dd class="language">English</dd>
    <dt class="series"><h3 class="heading">Series:</h3></dt>
    <dd class="series"><span class="position">Part 1 of</span> <a href="/series/77">First Series</a>, <a href="/series/78">第二系列</a></dd>
    <dt class="stats"><h3 class="heading">Stats:</h3></dt>
    <dd class="stats"><dl class="stats">
      <dt class="published">Published:</dt><dd class="published">2024-01-02</dd>
      <dt class="status">Updated:</dt><dd class="status">2024-02-03</dd>
      <dt class="words">Words:</dt><dd class="words">1,234</dd>
      <dt class="chapters">Chapters:</dt><dd class="chapters">2/?</dd>
      <dt class="comments">Comments:</dt><dd class="comments">12</dd>
      <dt class="kudos">Kudos:</dt><dd class="kudos">345</dd>
      <dt class="bookmarks">Bookmarks:</dt><dd class="bookmarks">6</dd>
      <dt class="hits">Hits:</dt><dd class="hits">7,890</dd>
    </dl></dd>
  </dl>
  <div class="summary module">
    <h3 class="heading">Summary:</h3>
    <blockquote class="userstuff"><p>Summary 第一段 <em>—</em> second.</p><span hidden>HIDDEN_SECRET</span></blockquote>
  </div>
  <div class="notes module">
    <h3 class="heading">Notes:</h3>
    <blockquote class="userstuff"><p>NOTES_SECRET</p></blockquote>
  </div>
</div>
<div id="chapters" class="userstuff module"><h1>Chapter 1</h1><p>BODY_SECRET</p></div>
</div></div></body></html>`;

const DOWNLOAD_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Download</title></head><body>
<div id="preface">
  <p class="message">This is a download of <a href="https://archiveofourown.org/works/98765">Downloaded Work</a>.</p>
  <h1>下载作品 — 标题</h1>
  <h2 class="byline">by <a href="/users/a">作者甲</a> and <a href="/users/b">Author B</a></h2>
  <div class="meta"><dl class="tags">
    <dt>Rating:</dt><dd><a href="/tags/1">General Audiences</a></dd>
    <dt>Archive Warning:</dt><dd><a href="/tags/2">No Archive Warnings Apply</a></dd>
    <dt>Fandom:</dt><dd><a href="/tags/3">Fandom One</a>, <a href="/tags/4">Fandom Two</a></dd>
    <dt>Relationships:</dt><dd><a href="/tags/5">A &amp; B</a></dd>
    <dt>Character:</dt><dd>Char One, Char Two</dd>
    <dt>Additional Tags:</dt><dd><a href="/tags/6">Tag One</a>, <a href="/tags/7">Tag Two</a></dd>
    <dt>Categories:</dt><dd><a href="/tags/8">F/F</a></dd>
    <dt>Language:</dt><dd>English</dd>
    <dt>Series:</dt><dd><a href="/series/9">Series Alpha</a>, <a href="/series/10">Series Beta</a></dd>
    <dt>Stats:</dt><dd>Published: 2023-05-06 Updated: 2023-06-07 Words: 1,234 Chapters: 2/?</dd>
  </dl></div>
  <div class="summary"><h3>Summary:</h3><blockquote class="userstuff"><p>Summary 正文。</p></blockquote></div>
  <div class="notes"><h3>Notes:</h3><blockquote class="userstuff"><p>NOTES_SECRET</p></blockquote></div>
</div>
<div id="chapters"><p>BODY_SECRET</p></div>
</body></html>`;

const COLLECTIONS_DETAIL_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Detail collections</title>
<link rel="canonical" href="https://archiveofourown.org/works/20240">
</head><body>
<div id="header"><div id="login">
  <form id="new_user_session_small" action="/users/login"><input value="HEADER_SECRET"><input type="password"></form>
  <a href="/collections/header">Header Collection</a>
</div></div>
<div id="main" class="works-show region"><div id="workskin">
<div class="preface group">
  <h2 class="title heading"><a href="/works/20240">合集测试 &amp; Unicode</a></h2>
  <h3 class="byline heading"><a rel="author" href="/users/alice">Alice</a></h3>
  <dl class="work meta group">
    <dt class="series"><h3 class="heading">Series:</h3></dt>
    <dd class="series"><span class="position">Part 1 of</span> <a href="/series/77">First Series</a>, <a href="/series/78">第二系列</a></dd>
    <dt class="collections"><h3 class="heading">Collections:</h3></dt>
    <dd class="collections">
      <a href="/collections/alpha">Alpha</a>,
      <a href="/collections/beta">Bêta, 星</a>,
      <a href="/collections/beta">Bêta, 星</a>,
      <a href="/collections/cafe">Cafe\u0301</a>,
      <a href="/users/someone">Unrelated User</a>,
      <a href="/series/99">Unrelated Series</a>,
      <a href="/works/999">Unrelated Work</a>
      <span>2</span>
    </dd>
    <dt class="stats"><h3 class="heading">Stats:</h3></dt>
    <dd class="stats"><dl class="stats">
      <dt class="published">Published:</dt><dd class="published">2024-01-02</dd>
      <dt class="status">Updated:</dt><dd class="status">2024-02-03</dd>
      <dt class="words">Words:</dt><dd class="words">1,234</dd>
      <dt class="chapters">Chapters:</dt><dd class="chapters">2/2</dd>
    </dl></dd>
  </dl>
  <div class="summary module"><h3 class="heading">Summary:</h3>
    <blockquote class="userstuff"><p>Summary with <a href="/collections/summary">Summary Collection</a>.</p></blockquote>
  </div>
  <div class="notes module"><h3 class="heading">Notes:</h3>
    <blockquote class="userstuff"><p>NOTES_SECRET <a href="/collections/notes">Notes Collection</a></p></blockquote>
  </div>
  <div class="collections" hidden><a href="/collections/hidden">Hidden Collection</a></div>
  <div id="collections"><a href="/collections/idcontainer">ID Container Collection</a></div>
</div>
<div id="chapters" class="userstuff module"><h1>Chapter 1</h1><p>BODY_SECRET <a href="/collections/body">Body Collection</a></p></div>
</div></div></body></html>`;

const COLLECTIONS_DOWNLOAD_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Download collections</title></head><body>
<div id="preface">
  <p class="message">This is a download of <a href="https://archiveofourown.org/works/20241">Downloaded Collections</a>.</p>
  <h1>下载合集测试</h1>
  <h2 class="byline">by <a href="/users/a">作者甲</a></h2>
  <div class="meta"><dl class="tags">
    <dt>Rating:</dt><dd>General Audiences</dd>
    <dt>Series:</dt><dd><a href="/series/9">Dl Series</a>, <a href="/series/10">第二系列</a></dd>
    <dt>Collections:</dt><dd>
      <a href="/collections/one">One</a>,
      <a href="/collections/two">Two, 星</a>,
      <a href="/users/x">User Link</a>,
      <a href="/series/11">Series Link</a>,
      <a href="/works/999">Work Link</a>
      <span>4</span>
    </dd>
    <dt>Stats:</dt><dd>Published: 2023-05-06 Updated: 2023-06-07 Words: 1,234 Chapters: 2/5</dd>
  </dl></div>
  <div class="collections"><a href="/collections/three">Three</a></div>
  <div class="summary"><h3>Summary:</h3><blockquote class="userstuff"><p>Summary <a href="/collections/summary">Summary Collection</a>.</p></blockquote></div>
  <div class="notes"><h3>Notes:</h3><blockquote class="userstuff"><p>NOTES_SECRET <a href="/collections/notes">Notes Collection</a></p></blockquote></div>
  <div class="collections" hidden><a href="/collections/hidden">Hidden Collection</a></div>
</div>
<div id="chapters"><p>BODY_SECRET <a href="/collections/body">Body Collection</a></p></div>
</body></html>`;

const COLLECTIONS_SEARCH_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Search collections</title></head><body>
<div id="header"><div id="login">
  <form id="new_user_session_small" action="/users/login"><input value="HEADER_SECRET"><input type="password"></form>
  <a href="/collections/header">Header Collection</a>
</div></div>
<div id="main" class="works-index filtered region">
<h2 class="heading">1 - 3 of 3 Works</h2>
<form id="work-filters" action="/works/search"></form>
<ol class="work index group">
<li class="work blurb group" id="work_30301">
  <div class="header module">
    <h4 class="heading"><a href="/works/30301">Listing Collections</a> by <a rel="author" href="/users/a">A</a></h4>
    <h5 class="fandoms heading"><a class="tag">Fandom</a></h5>
    <ul class="required-tags">
      <li><span class="rating-teen rating"><span class="text">Teen And Up Audiences</span></span></li>
      <li><span class="warning-no warnings"><span class="text">No Archive Warnings Apply</span></span></li>
      <li><span class="complete-no iswip"><span class="text">Work in Progress</span></span></li>
    </ul>
    <p class="datetime">Updated: 2024-02-05</p>
  </div>
  <ul class="tags commas">
    <li class="freeforms"><a class="tag">Fluff</a></li>
    <li class="collections"><a class="tag" href="/collections/li-collection">Li Collection</a></li>
  </ul>
  <ul class="series"><li>Part <strong>1</strong> of <a href="/series/1">Series Alpha</a></li></ul>
  <ul class="collections">
    <li><a href="/collections/listing-one">Listing One</a></li>
    <li><a href="/collections/listing-two">Listing Two, 星</a></li>
    <li><a href="/collections/listing-one">Listing One</a></li>
    <li><a href="/series/99">Unrelated Series</a></li>
    <li><a href="/works/999">Unrelated Work</a></li>
    <li><span>3 works</span></li>
  </ul>
  <blockquote class="userstuff summary"><p>Summary with <a href="/collections/summary">Summary Collection</a>.</p></blockquote>
  <div class="notes">NOTES_SECRET <a href="/collections/notes">Notes Collection</a></div>
  <dl class="stats">
    <dt class="language">Language:</dt><dd class="language">English</dd>
    <dt class="words">Words:</dt><dd class="words">1,234</dd>
    <dt class="chapters">Chapters:</dt><dd class="chapters">2/?</dd>
    <dt class="hits">Hits:</dt><dd class="hits">0</dd>
  </dl>
</li>
<li class="work blurb group" id="work_30302">
  <div class="header module"><h4 class="heading"><a href="/works/30302">Absent Collections</a> by Anonymous</h4>
  <p class="datetime">2024-03-01</p></div>
  <div class="collections">2</div>
</li>
<li class="work blurb group" id="work_30303">
  <div class="header module"><h4 class="heading"><a href="/works/30303">Single Collection</a> by Anonymous</h4></div>
  <div class="collections"><a href="/collections/single">Single, With Comma</a></div>
</li>
</ol></div></body></html>`;

function makeDetailHtml(metaInner, extra) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Detail Variant</title>
  <link rel="canonical" href="https://archiveofourown.org/works/9090"></head><body>
  <div id="main" class="works-show region"><div id="workskin"><div class="preface group">
    <h2 class="title heading"><a href="/works/9090">Variant</a></h2>
    <h3 class="byline heading"><a rel="author" href="/users/u">U</a></h3>
    <dl class="work meta group">${metaInner || ''}</dl>
    ${extra || ''}
  </div></div></div></body></html>`;
}

function makeDownloadHtml(metaInner, extra) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Download Variant</title></head><body>
  <div id="preface">
    <p class="message">This is a download of <a href="https://archiveofourown.org/works/9091">Download Variant</a>.</p>
    <h1>下载变体</h1>
    <h2 class="byline">by <a href="/users/a">A</a></h2>
    <div class="meta"><dl class="tags">${metaInner || ''}</dl></div>
    ${extra || ''}
  </div>
  <div id="chapters"><p>BODY_SECRET</p></div>
</body></html>`;
}

function testSharedFixture() {
  const result = parse(SHARED_LIST_HTML, 'https://archiveofourown.org/tags/A');
  equal({ kind: result.kind, count: result.count, failed: result.failed, rows: result.rows.length },
    { kind: 'fandom', count: 1, failed: 0, rows: 1 }, 'shared.kind');
  assertRecordShape(result.rows[0], 'shared.row');
  assertRecord(result.rows[0], expectedRecord({
    work_id: '101',
    source_url: 'https://archiveofourown.org/works/101',
    title: '双星 • Δ',
    authors: ['A', '乙'],
    fandoms: ['宇宙', 'Space'],
    additional_tags: ['A, B', '星'],
    language: '中文',
    updated_date: '2025-03-01',
    words: 1234,
    chapters_current: 2,
    completed: false,
    hits: 0
  }), 'shared.row');
}

function testSearchListing() {
  const result = parse(SEARCH_HTML, 'https://archiveofourown.org/works/search?work_search%5Bquery%5D=test');
  equal({ kind: result.kind, count: result.count, failed: result.failed, rows: result.rows.length },
    { kind: 'search', count: 2, failed: 0, rows: 2 }, 'search.count');
  const first = result.rows[0];
  assertRecord(first, expectedRecord({
    work_id: '12345',
    source_url: 'https://archiveofourown.org/works/12345',
    title: 'Synthetic Work',
    authors: ['Writer One', 'Writer Two'],
    fandoms: ['Fandom One', 'Café 宇宙'],
    rating: 'Teen And Up Audiences',
    archive_warnings: ['No Archive Warnings Apply'],
    categories: ['F/F', 'Gen'],
    relationships: ['A/B'],
    characters: ['Alice', 'Bob'],
    additional_tags: ['Fluff, Hurt/Comfort', '星'],
    language: 'English',
    updated_date: '2024-02-05',
    words: 1234,
    chapters_current: 2,
    completed: false,
    series: ['Series Alpha', 'Series Beta'],
    summary: 'First line. Second line.',
    kudos: 5,
    hits: 7890,
    bookmarks: 6,
    comments: 4
  }), 'search.first');
  assertNoSecrets(first, 'search.first');
  const second = result.rows[1];
  assertRecord(second, expectedRecord({
    work_id: '701',
    source_url: 'https://archiveofourown.org/works/701',
    title: 'Anonymous Work',
    authors: ['Anonymous']
  }), 'search.second');

  assertPreview(parse(SEARCH_HTML, 'https://archiveofourown.org/works/search', true), 'search', 2, 'search.preview');
}

function testListingPartialFailures() {
  const html = `<!doctype html><html><head><title>Fandom</title></head><body>
  <div id="main" class="works-index"><h2 class="heading">Works in <a href="/tags/1">F</a></h2>
  <ol class="work index group">
    <li class="work blurb group" id="work_10"><div class="header module">
      <h4 class="heading"><a href="/works/10">Good One</a> by <a rel="author" href="/users/a">A</a></h4>
      <p class="datetime">2024-03-01</p>
    </div></li>
    <li class="work blurb group" id="work_1"><div class="header module">
      <h4 class="heading"><a href="/works/1">Conflict</a> by <a rel="author" href="/users/a">A</a></h4>
      <dl class="stats"><dt>Kudos:</dt><dd class="kudos"><a href="/works/2#kudos">5</a></dd></dl>
    </div></li>
    <li class="work blurb group">bad card</li>
    <li class="work blurb group" id="work_9"><div class="header module">
      <h4 class="heading"><a href="https://example.invalid/works/42">Untrusted</a> by A</h4>
    </div></li>
    <li class="work blurb group" id="work_20"><div class="header module">
      <h4 class="heading"><a href="/works/20">Good Two</a> by Anonymous</h4>
    </div></li>
  </ol></div></body></html>`;
  const result = parse(html, 'https://archiveofourown.org/tags/1');
  equal({ kind: result.kind, count: result.count, failed: result.failed, rows: result.rows.length },
    { kind: 'fandom', count: 5, failed: 3, rows: 2 }, 'partial.count');
  equal(result.rows.map((row) => row.work_id), ['10', '20'], 'partial.ids');
  assertRecord(result.rows[0], expectedRecord({
    work_id: '10',
    source_url: 'https://archiveofourown.org/works/10',
    title: 'Good One',
    authors: ['A'],
    updated_date: '2024-03-01'
  }), 'partial.first');
  assertPreview(parse(html, 'https://archiveofourown.org/tags/1', true), 'fandom', 5, 'partial.preview');
}

function testDetail() {
  const result = parse(DETAIL_HTML, 'https://archiveofourown.org/works/12345');
  equal({ kind: result.kind, count: result.count, failed: result.failed, rows: result.rows.length },
    { kind: 'detail', count: 1, failed: 0, rows: 1 }, 'detail.kind');
  const row = result.rows[0];
  assertRecord(row, expectedRecord({
    work_id: '12345',
    source_url: 'https://archiveofourown.org/works/12345',
    title: '星海之约 & Beyond',
    authors: ['Alice 爱丽丝', "Bob O'Brien"],
    fandoms: ['Original Work', 'Café 宇宙'],
    rating: 'Teen And Up Audiences',
    archive_warnings: ['Major Character Death'],
    categories: ['F/M', 'Gen'],
    relationships: ['Alice/Bob'],
    characters: ['Alice'],
    additional_tags: ['Fluff', '中文标签'],
    language: 'English',
    published_date: '2024-01-02',
    updated_date: '2024-02-03',
    words: 1234,
    chapters_current: 2,
    completed: false,
    series: ['First Series', '第二系列'],
    summary: 'Summary 第一段 — second.',
    kudos: 345,
    hits: 7890,
    bookmarks: 6,
    comments: 12
  }), 'detail.row');
  assertNoSecrets(row, 'detail.row');
  assertPreview(parse(DETAIL_HTML, 'https://archiveofourown.org/works/12345', true), 'detail', 1, 'detail.preview');
}

function testShortAndAnonymousDetail() {
  const canonicalOnly = `<!doctype html><html><head>
    <link rel="canonical" href="https://archiveofourown.org/works/4242">
  </head><body><div id="workskin"><div class="preface">
    <h2 class="title">Short Work</h2>
    <h3 class="byline"><a rel="author" href="/users/solo">Solo</a></h3>
  </div></div></body></html>`;
  const result = parse(canonicalOnly, 'https://archiveofourown.org/works/4242');
  equal({ kind: result.kind, count: result.count, failed: result.failed, rows: result.rows.length },
    { kind: 'detail', count: 1, failed: 0, rows: 1 }, 'short.kind');
  assertRecord(result.rows[0], expectedRecord({
    work_id: '4242',
    source_url: 'https://archiveofourown.org/works/4242',
    title: 'Short Work',
    authors: ['Solo']
  }), 'short.row');

  const ogOnly = `<!doctype html><html><head>
    <meta property="og:url" content="https://archiveofourown.org/works/4343">
  </head><body><div id="workskin"><div class="preface">
    <h2 class="title"><a href="https://example.invalid/works/1">OG Work</a></h2>
    <h3 class="byline">by Anonymous</h3>
  </div></div></body></html>`;
  const ogResult = parse(ogOnly, 'https://archiveofourown.org/works/4343');
  assertRecord(ogResult.rows[0], expectedRecord({
    work_id: '4343',
    source_url: 'https://archiveofourown.org/works/4343',
    title: 'OG Work',
    authors: ['Anonymous']
  }), 'og.row');

  const conflict = `<!doctype html><html><head>
    <link rel="canonical" href="https://archiveofourown.org/works/111">
  </head><body><div id="workskin"><div class="preface">
    <h2 class="title">Conflict Work</h2>
    <h3 class="byline">by <a rel="author" href="/users/a">A</a></h3>
  </div></div></body></html>`;
  const conflictResult = parse(conflict, 'https://archiveofourown.org/works/222');
  equal(conflictResult, { kind: 'detail', count: 1, rows: [], failed: 1 }, 'detail.conflict');
  assertPreview(parse(conflict, 'https://archiveofourown.org/works/222', true), 'detail', 1, 'conflict.preview');
}

function testDownloadPreface() {
  const url = 'file:///C:/tmp/ao3-download.html';
  const result = parse(DOWNLOAD_HTML, url);
  equal({ kind: result.kind, count: result.count, failed: result.failed, rows: result.rows.length },
    { kind: 'download', count: 1, failed: 0, rows: 1 }, 'download.kind');
  const row = result.rows[0];
  assertRecord(row, expectedRecord({
    work_id: '98765',
    source_url: 'https://archiveofourown.org/works/98765',
    title: '下载作品 — 标题',
    authors: ['作者甲', 'Author B'],
    fandoms: ['Fandom One', 'Fandom Two'],
    rating: 'General Audiences',
    archive_warnings: ['No Archive Warnings Apply'],
    categories: ['F/F'],
    relationships: ['A & B'],
    characters: ['Char One', 'Char Two'],
    additional_tags: ['Tag One', 'Tag Two'],
    language: 'English',
    published_date: '2023-05-06',
    updated_date: '2023-06-07',
    words: 1234,
    chapters_current: 2,
    completed: false,
    series: ['Series Alpha', 'Series Beta'],
    summary: 'Summary 正文。'
  }), 'download.row');
  assertNoSecrets(row, 'download.row');
  assertPreview(parse(DOWNLOAD_HTML, url, true), 'download', 1, 'download.preview');

  const siblingSummary = `<!doctype html><html><body>
  <div id="preface">
    <p class="message">This is a download of <a href="https://archiveofourown.org/works/555">Sibling Work</a>.</p>
    <h1>Sibling Summary Work</h1>
    <h3>Summary:</h3>
    <blockquote class="userstuff"><p>Sibling summary text.</p></blockquote>
    <div class="notes"><blockquote class="userstuff"><p>NOTES_SECRET</p></blockquote></div>
  </div></body></html>`;
  const sibling = parse(siblingSummary, url);
  equal({ kind: sibling.kind, count: sibling.count, failed: sibling.failed, rows: sibling.rows.length },
    { kind: 'download', count: 1, failed: 0, rows: 1 }, 'download.sibling-kind');
  assertRecord(sibling.rows[0], expectedRecord({
    work_id: '555',
    source_url: 'https://archiveofourown.org/works/555',
    title: 'Sibling Summary Work',
    summary: 'Sibling summary text.'
  }), 'download.sibling-row');
  assertNoText(sibling.rows[0], 'NOTES_SECRET', 'download.sibling-row');

  equal(parse(SHARED_LIST_HTML, url), { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'download.file-listing');
}

function testCollectionsDetail() {
  const result = parse(COLLECTIONS_DETAIL_HTML, 'https://archiveofourown.org/works/20240');
  equal({ kind: result.kind, count: result.count, failed: result.failed, rows: result.rows.length },
    { kind: 'detail', count: 1, failed: 0, rows: 1 }, 'collections.detail.kind');
  const row = result.rows[0];
  assertRecord(row, expectedRecord({
    work_id: '20240',
    source_url: 'https://archiveofourown.org/works/20240',
    title: '合集测试 & Unicode',
    authors: ['Alice'],
    series: ['First Series', '第二系列'],
    collections: ['Alpha', 'Bêta, 星', 'Café', 'ID Container Collection'],
    published_date: '2024-01-02',
    updated_date: '2024-02-03',
    words: 1234,
    chapters_current: 2,
    chapters_total: 2,
    completed: true,
    summary: 'Summary with Summary Collection.'
  }), 'collections.detail.row');
  assertNoSecrets(row, 'collections.detail.row');
  for (const text of ['Header Collection', 'Notes Collection', 'Body Collection', 'Hidden Collection', 'Unrelated User', 'Unrelated Series', 'Unrelated Work']) {
    assertNoText(row, text, 'collections.detail.row.' + text);
  }
  assertPreview(parse(COLLECTIONS_DETAIL_HTML, 'https://archiveofourown.org/works/20240', true), 'detail', 1, 'collections.detail.preview');
}

function testCollectionsDownload() {
  const url = 'file:///C:/tmp/collections-download.html';
  const result = parse(COLLECTIONS_DOWNLOAD_HTML, url);
  equal({ kind: result.kind, count: result.count, failed: result.failed, rows: result.rows.length },
    { kind: 'download', count: 1, failed: 0, rows: 1 }, 'collections.download.kind');
  const row = result.rows[0];
  assertRecord(row, expectedRecord({
    work_id: '20241',
    source_url: 'https://archiveofourown.org/works/20241',
    title: '下载合集测试',
    authors: ['作者甲'],
    rating: 'General Audiences',
    series: ['Dl Series', '第二系列'],
    collections: ['One', 'Two, 星', 'Three'],
    published_date: '2023-05-06',
    updated_date: '2023-06-07',
    words: 1234,
    chapters_current: 2,
    chapters_total: 5,
    completed: false,
    summary: 'Summary Summary Collection.'
  }), 'collections.download.row');
  assertNoSecrets(row, 'collections.download.row');
  for (const text of ['Notes Collection', 'Body Collection', 'Hidden Collection', 'User Link', 'Series Link', 'Work Link']) {
    assertNoText(row, text, 'collections.download.row.' + text);
  }
  assertPreview(parse(COLLECTIONS_DOWNLOAD_HTML, url, true), 'download', 1, 'collections.download.preview');

  const absent = parse(makeDownloadHtml('<dt>Fandom:</dt><dd>F</dd>'), url);
  assertRecord(absent.rows[0], expectedRecord({
    work_id: '9091',
    source_url: 'https://archiveofourown.org/works/9091',
    title: '下载变体',
    authors: ['A'],
    fandoms: ['F']
  }), 'collections.download.absent');

  const counts = parse(makeDownloadHtml('<dt>Collections:</dt><dd>2 works</dd><dt>Fandom:</dt><dd>F</dd>'), url);
  equal(counts.rows[0].collections, null, 'collections.download.counts');
  const unrelated = parse(makeDownloadHtml(
    '<dt>Collections:</dt><dd><a href="/series/2">Series Only</a><a href="/works/2">Work Only</a><a href="/users/x">User Only</a></dd><dt>Fandom:</dt><dd>F</dd>'
  ), url);
  equal(unrelated.rows[0].collections, null, 'collections.download.unrelated');
  const single = parse(makeDownloadHtml('<dt>Collections:</dt><dd><a href="/collections/only">Only, One</a></dd>'), url);
  equal(single.rows[0].collections, ['Only, One'], 'collections.download.single');
}

function testCollectionsListing() {
  const result = parse(COLLECTIONS_SEARCH_HTML, 'https://archiveofourown.org/works/search?q=test');
  equal({ kind: result.kind, count: result.count, failed: result.failed, rows: result.rows.length },
    { kind: 'search', count: 3, failed: 0, rows: 3 }, 'collections.listing.kind');
  const first = result.rows[0];
  assertRecord(first, expectedRecord({
    work_id: '30301',
    source_url: 'https://archiveofourown.org/works/30301',
    title: 'Listing Collections',
    authors: ['A'],
    fandoms: ['Fandom'],
    rating: 'Teen And Up Audiences',
    archive_warnings: ['No Archive Warnings Apply'],
    additional_tags: ['Fluff'],
    language: 'English',
    series: ['Series Alpha'],
    collections: ['Li Collection', 'Listing One', 'Listing Two, 星'],
    updated_date: '2024-02-05',
    words: 1234,
    chapters_current: 2,
    completed: false,
    summary: 'Summary with Summary Collection.',
    hits: 0
  }), 'collections.listing.first');
  assertNoSecrets(first, 'collections.listing.first');
  for (const text of ['Header Collection', 'Notes Collection', 'Unrelated Series', 'Unrelated Work']) {
    assertNoText(first, text, 'collections.listing.first.' + text);
  }
  assertRecord(result.rows[1], expectedRecord({
    work_id: '30302',
    source_url: 'https://archiveofourown.org/works/30302',
    title: 'Absent Collections',
    authors: ['Anonymous'],
    updated_date: '2024-03-01'
  }), 'collections.listing.absent');
  assertRecord(result.rows[2], expectedRecord({
    work_id: '30303',
    source_url: 'https://archiveofourown.org/works/30303',
    title: 'Single Collection',
    authors: ['Anonymous'],
    collections: ['Single, With Comma']
  }), 'collections.listing.single');
  assertPreview(parse(COLLECTIONS_SEARCH_HTML, 'https://archiveofourown.org/works/search', true), 'search', 3, 'collections.listing.preview');
}

function testCollectionContainerVariants() {
  const url = 'https://archiveofourown.org/works/9090';
  const plain = parse(makeDetailHtml('<dt>Collections:</dt><dd>Alpha, Beta</dd>'), url);
  equal(plain.rows[0].collections, ['Alpha, Beta'], 'collections.plain.no-comma-split');

  const list = parse(makeDetailHtml('', '<div class="collections"><ul><li>Gamma, Delta</li><li>Epsilon</li></ul></div>'), url);
  equal(list.rows[0].collections, ['Gamma, Delta', 'Epsilon'], 'collections.list.items');

  const nestedList = parse(makeDetailHtml('<dt>Collections:</dt><dd><ul><li>Zeta, Eta</li><li>Theta</li></ul></dd>'), url);
  equal(nestedList.rows[0].collections, ['Zeta, Eta', 'Theta'], 'collections.dd.nested-list');

  const noHref = parse(makeDetailHtml('<dt>Collections:</dt><dd><a>No Href Name</a></dd>'), url);
  equal(noHref.rows[0].collections, ['No Href Name'], 'collections.href-less-anchor');

  const single = parse(makeDetailHtml('<dt class="collections">Collections:</dt><dd class="collections"><a href="/collections/only">Only One</a></dd>'), url);
  equal(single.rows[0].collections, ['Only One'], 'collections.single');
  const mixed = parse(makeDetailHtml('<dt>Collections:</dt><dd><a>First, 星</a><a href="/collections/team/works">Collection: Δ</a></dd>'), url);
  equal(mixed.rows[0].collections, ['First, 星', 'Collection: Δ'], 'collections.order-and-prefix');

  const absent = parse(makeDetailHtml('<dt>Fandom:</dt><dd>Fandom Only</dd>'), url);
  equal(absent.rows[0].collections, null, 'collections.absent');

  const counts = parse(makeDetailHtml('<dt class="collections">Collections:</dt><dd class="collections">2</dd>'), url);
  equal(counts.rows[0].collections, null, 'collections.count-only');

  const unrelated = parse(makeDetailHtml(
    '<dt class="collections">Collections:</dt><dd class="collections"><a href="/series/1">Series Only</a><a href="/works/1">Work Only</a><a href="/users/x">User Only</a></dd>'
  ), url);
  equal(unrelated.rows[0].collections, null, 'collections.unrelated-links');

  const hidden = parse(makeDetailHtml(
    '<dt class="collections">Collections:</dt><dd class="collections" hidden><a href="/collections/hidden">Hidden Collection</a></dd>'
  ), url);
  equal(hidden.rows[0].collections, null, 'collections.hidden');

  const summaryOnly = parse(makeDetailHtml('',
    '<div class="summary module"><h3>Summary:</h3><blockquote class="userstuff"><p>Only <a href="/collections/summary-only">Summary Collection</a></p></blockquote></div>'
  ), url);
  equal(summaryOnly.rows[0].collections, null, 'collections.summary-only');
  equal(summaryOnly.rows[0].summary, 'Only Summary Collection', 'collections.summary-only.summary');
}

function testExplicitDatesAndNoGuessedCompletion() {
  const url = 'https://archiveofourown.org/works/9090';
  const base = { work_id: '9090', source_url: 'https://archiveofourown.org/works/9090', title: 'Variant', authors: ['U'] };
  const full = parse(makeDetailHtml(
    '<dt class="stats"><h3 class="heading">Stats:</h3></dt><dd class="stats"><dl class="stats">' +
    '<dt class="published">Published:</dt><dd class="published">2024-01-02</dd>' +
    '<dt class="status">Updated:</dt><dd class="status">2024-02-03</dd>' +
    '<dt class="status">Completed:</dt><dd class="status">2024-03-04</dd>' +
    '<dt class="chapters">Chapters:</dt><dd class="chapters">2/2</dd></dl></dd>'
  ), url);
  assertRecord(full.rows[0], expectedRecord({
    ...base,
    published_date: '2024-01-02',
    updated_date: '2024-02-03',
    completed_date: '2024-03-04',
    chapters_current: 2,
    chapters_total: 2,
    completed: true
  }), 'dates.detail.full');

  const noCompletedDate = parse(makeDetailHtml(
    '<dt class="stats"><h3 class="heading">Stats:</h3></dt><dd class="stats"><dl class="stats">' +
    '<dt class="published">Published:</dt><dd class="published">2024-01-02</dd>' +
    '<dt class="status">Updated:</dt><dd class="status">2024-02-03</dd>' +
    '<dt class="chapters">Chapters:</dt><dd class="chapters">2/2</dd></dl></dd>'
  ), url);
  assertRecord(noCompletedDate.rows[0], expectedRecord({
    ...base,
    published_date: '2024-01-02',
    updated_date: '2024-02-03',
    chapters_current: 2,
    chapters_total: 2,
    completed: true
  }), 'dates.detail.no-completed-date');

  const openEnded = parse(makeDetailHtml(
    '<dt class="stats"><h3 class="heading">Stats:</h3></dt><dd class="stats"><dl class="stats">' +
    '<dt class="chapters">Chapters:</dt><dd class="chapters">2/?</dd></dl></dd>'
  ), url);
  assertRecord(openEnded.rows[0], expectedRecord({
    ...base,
    chapters_current: 2,
    completed: false
  }), 'dates.detail.open-ended');

  const invalid = parse(makeDetailHtml(
    '<dt class="stats"><h3 class="heading">Stats:</h3></dt><dd class="stats"><dl class="stats">' +
    '<dt class="published">Published:</dt><dd class="published">2024-02-30</dd>' +
    '<dt class="status">Updated:</dt><dd class="status">2024-13-01</dd>' +
    '<dt class="chapters">Chapters:</dt><dd class="chapters">1/1</dd></dl></dd>'
  ), url);
  assertRecord(invalid.rows[0], expectedRecord({
    ...base,
    chapters_current: 1,
    chapters_total: 1,
    completed: true
  }), 'dates.detail.invalid');

  const fileUrl = 'file:///C:/tmp/date-download.html';
  const dlBase = { work_id: '9091', source_url: 'https://archiveofourown.org/works/9091', title: '下载变体', authors: ['A'] };
  const dlFull = parse(makeDownloadHtml(
    '<dt>Stats:</dt><dd>Published: 2023-05-06 Updated: 2023-06-07 Completed: 2023-07-08 Words: 1,234 Chapters: 2/2</dd>'
  ), fileUrl);
  assertRecord(dlFull.rows[0], expectedRecord({
    ...dlBase,
    published_date: '2023-05-06',
    updated_date: '2023-06-07',
    completed_date: '2023-07-08',
    words: 1234,
    chapters_current: 2,
    chapters_total: 2,
    completed: true
  }), 'dates.download.full');
  const dlNoCompletedDate = parse(makeDownloadHtml(
    '<dt>Stats:</dt><dd>Published: 2023-05-06 Updated: 2023-06-07 Words: 1,234 Chapters: 2/2</dd>'
  ), fileUrl);
  assertRecord(dlNoCompletedDate.rows[0], expectedRecord({
    ...dlBase,
    published_date: '2023-05-06',
    updated_date: '2023-06-07',
    words: 1234,
    chapters_current: 2,
    chapters_total: 2,
    completed: true
  }), 'dates.download.no-completed-date');

  const listing = `<!doctype html><html><head><title>Search Dates</title></head><body>
  <div id="main" class="works-index"><h2 class="heading">Search Results</h2>
  <ol class="work index group">
    <li class="work blurb group" id="work_501"><div class="header module">
      <h4 class="heading"><a href="/works/501">Published Label</a> by Anonymous</h4>
      <p class="datetime">Published: 2024-03-01</p></div>
      <dl class="stats"><dt>Words:</dt><dd class="words">10</dd><dt>Chapters:</dt><dd class="chapters">2/2</dd></dl></li>
    <li class="work blurb group" id="work_502"><div class="header module">
      <h4 class="heading"><a href="/works/502">Completed Label</a> by Anonymous</h4>
      <p class="datetime">Completed: 5 February 2024</p></div>
      <ul class="required-tags"><li><span class="complete-no iswip"><span class="text">Work in Progress</span></span></li></ul>
      <dl class="stats"><dt>Words:</dt><dd class="words">10</dd><dt>Chapters:</dt><dd class="chapters">2/4</dd></dl></li>
    <li class="work blurb group" id="work_503"><div class="header module">
      <h4 class="heading"><a href="/works/503">Stats Dates</a> by Anonymous</h4></div>
      <dl class="stats"><dt>Published:</dt><dd class="published">2024-01-01</dd><dt>Completed:</dt><dd class="completed">2024-02-02</dd><dt>Chapters:</dt><dd class="chapters">1/1</dd></dl></li>
  </ol></div></body></html>`;
  const listed = parse(listing, 'https://archiveofourown.org/works/search');
  equal([listed.kind, listed.rows.length, listed.failed], ['search', 3, 0], 'dates.listing.kind');
  assertRecord(listed.rows[0], expectedRecord({
    work_id: '501',
    source_url: 'https://archiveofourown.org/works/501',
    title: 'Published Label',
    authors: ['Anonymous'],
    updated_date: '2024-03-01',
    words: 10,
    chapters_current: 2,
    chapters_total: 2,
    completed: true
  }), 'dates.listing.published-label');
  assertRecord(listed.rows[1], expectedRecord({
    work_id: '502',
    source_url: 'https://archiveofourown.org/works/502',
    title: 'Completed Label',
    authors: ['Anonymous'],
    updated_date: '2024-02-05',
    words: 10,
    chapters_current: 2,
    chapters_total: 4,
    completed: false
  }), 'dates.listing.completed-label');
  assertRecord(listed.rows[2], expectedRecord({
    work_id: '503',
    source_url: 'https://archiveofourown.org/works/503',
    title: 'Stats Dates',
    authors: ['Anonymous'],
    published_date: '2024-01-01',
    completed_date: '2024-02-02',
    chapters_current: 1,
    chapters_total: 1,
    completed: true
  }), 'dates.listing.stats-dates');
}

function testSignedOutCollections() {
  const header = `<div id="header"><div id="login">
    <form action="/users/login"><input type="password"></form>
    <a href="/collections/header">Header Collection</a>
  </div></div>`;
  const html = makeDetailHtml(
    '<dt class="collections">Collections:</dt><dd class="collections"><a href="/collections/guest">Guest Collection</a></dd>'
  ).replace('<body>', '<body>' + header);
  const result = parse(html, 'https://archiveofourown.org/works/9090');
  equal([result.kind, result.count, result.failed, result.rows.length], ['detail', 1, 0, 1], 'guest.collections.detail');
  equal(result.rows[0].collections, ['Guest Collection'], 'guest.collections.detail.names');
  assertNoText(result.rows[0], 'Header Collection', 'guest.collections.detail.header');
  assertPreview(parse(html, 'https://archiveofourown.org/works/9090', true), 'detail', 1, 'guest.collections.preview');

  const listing = parse(COLLECTIONS_SEARCH_HTML, 'https://archiveofourown.org/works/search');
  equal([listing.kind, listing.count, listing.failed, listing.rows.length], ['search', 3, 0, 3], 'guest.collections.search');
  for (const row of listing.rows) {
    assertNoText(row, 'Header Collection', 'guest.collections.search.header');
  }
}

function testGuestPages() {
  const header = `<div id="header"><div id="login">
    <form id="new_user_session_small" action="/users/login">
      <input value="HEADER_SECRET"><input type="password">
    </form></div></div>`;
  const guest = html => html.replace('<body>', '<body>' + header);
  const origin = 'https://archiveofourown.org';
  for (const [html, path, kind, count] of [
    [SHARED_LIST_HTML, '/tags/A/works', 'fandom', 1],
    [SEARCH_HTML, '/works/search?q=test', 'search', 2],
    [DETAIL_HTML, '/works/12345', 'detail', 1]
  ]) {
    const url = origin + path;
    assertPreview(parse(guest(html), url, true), kind, count, kind + '.guest.preview');
    const result = parse(guest(html), url);
    equal([result.kind, result.rows.length, result.failed], [kind, count, 0], kind + '.guest');
    result.rows.forEach(row => assertNoText(row, 'HEADER_SECRET', kind + '.guest'));
  }

  // Public navigation must never mask an access gate, even with cards present.
  const list = guest(SHARED_LIST_HTML);
  const url = origin + '/tags/A/works';
  const blocked = [
    '<form action="/users/login"></form>', '<input type="password">',
    '<div id="login"></div>', '<form id="loginform"></form>',
    '<div id="restricted"></div>', '<div class="adult-warning"></div>',
    '<div id="challenge-form"></div>', '<div class="notice">Please log in</div>'
  ].map(gate => list.replace('<ol', gate + '<ol'));
  for (const code of [403, 429]) blocked.push(list.replace('<title>', '<title>' + code + ' '));
  for (const [i, html] of blocked.entries()) {
    for (const preview of [true, false]) {
      assertPreview(parse(html, url, preview), 'unsupported', 0, 'guest.gate.' + i);
    }
  }
}

function testUnsupportedAndBlockedPages() {
  const ordinary = '<!doctype html><html><head><title>Just a page</title></head><body><h1>Not a work</h1></body></html>';
  equal(parse(ordinary, 'https://archiveofourown.org/works/123'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.ordinary');
  assertPreview(parse(ordinary, 'https://archiveofourown.org/works/123', true), 'unsupported', 0, 'unsupported.preview');

  const headingOnly = '<!doctype html><html><body><h1>Title</h1><p class="byline">By A</p></body></html>';
  equal(parse(headingOnly, 'https://archiveofourown.org/works/123'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.heading-only');

  const emptyDetail = '<!doctype html><html><body><div id="workskin"><div class="preface"><h2 class="title"></h2><h3 class="byline"></h3></div></div></body></html>';
  equal(parse(emptyDetail, 'https://archiveofourown.org/works/123'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.empty-detail');

  const emptyDownload = '<!doctype html><html><body><div id="preface"><h1></h1><div class="byline"></div></div></body></html>';
  equal(parse(emptyDownload, 'file:///C:/tmp/empty.html'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.empty-download');

  const canonicalOnly = '<!doctype html><html><head><link rel="canonical" href="https://archiveofourown.org/works/1"></head><body><h1>Title</h1></body></html>';
  equal(parse(canonicalOnly, 'https://archiveofourown.org/works/1'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.canonical-only');

  const login = `<!doctype html><html><head><title>Log in</title></head><body>
    <div id="signin"><h2>Log in</h2><form id="new_user" action="/users/login"><input type="password"></form></div>
  </body></html>`;
  equal(parse(login, 'https://archiveofourown.org/users/login'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.login');

  const challenge = '<!doctype html><html><head><title>Just a moment...</title></head><body><div id="challenge-form"></div></body></html>';
  equal(parse(challenge, 'https://archiveofourown.org/works/123'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.challenge');

  const restricted = `<!doctype html><html><body><div id="main">
    <h2 class="heading">This work is only available to registered users of the Archive.</h2>
    <div id="workskin"><div class="preface"><h2 class="title">Hidden</h2></div></div>
  </div></body></html>`;
  equal(parse(restricted, 'https://archiveofourown.org/works/123'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.restricted');

  equal(parse(DETAIL_HTML, '/works/12345'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.relative-url');
  equal(parse(DETAIL_HTML, 'https://example.invalid/works/12345'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.host');
  equal(parse(DETAIL_HTML, 'file:///C:/tmp/detail.html'),
    { kind: 'unsupported', count: 0, rows: [], failed: 0 }, 'unsupported.file-detail');
}

export function runDomTests() {
  const tests = [
    ['shared fixture', testSharedFixture],
    ['search listing', testSearchListing],
    ['listing partial failures', testListingPartialFailures],
    ['detail', testDetail],
    ['short and anonymous detail', testShortAndAnonymousDetail],
    ['download preface', testDownloadPreface],
    ['collections detail', testCollectionsDetail],
    ['collections download', testCollectionsDownload],
    ['collections listing', testCollectionsListing],
    ['collections container variants', testCollectionContainerVariants],
    ['explicit dates and no guessed completion', testExplicitDatesAndNoGuessedCompletion],
    ['signed-out collections', testSignedOutCollections],
    ['guest public pages and access gates', testGuestPages],
    ['unsupported and blocked pages', testUnsupportedAndBlockedPages]
  ];
  for (const [name, run] of tests) {
    try {
      run();
    } catch (error) {
      throw new Error(name + ': ' + (error && error.message ? error.message : String(error)));
    }
  }
  return { passed: tests.length };
}
