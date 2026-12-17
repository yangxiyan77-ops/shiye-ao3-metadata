// Synthetic AO3 Metadata Exchange 1.1 fixtures for isolated release checks and screenshots.
export const FIELDS = [
  'work_id', 'source_url', 'title', 'authors', 'fandoms', 'rating',
  'archive_warnings', 'categories', 'relationships', 'characters',
  'additional_tags', 'language', 'published_date', 'updated_date',
  'completed_date', 'words', 'chapters_current', 'chapters_total',
  'completed', 'series', 'summary', 'kudos', 'hits', 'bookmarks',
  'comments', 'extracted_at', 'collections',
];

export const LANGUAGES = ['zh-CN', 'en', 'fr', 'de', 'es', 'ru'];

function record(workId, overrides = {}) {
  const base = Object.fromEntries(FIELDS.map((field) => [field, null]));
  base.work_id = String(workId);
  base.source_url = `https://archiveofourown.org/works/${workId}`;
  return {...base, ...overrides};
}

export const snapshots = [
  {
    kind: 'detail',
    captured_at: '2025-03-02T08:00:00Z',
    record: record(202, {
      title: '星图 · 合成作品',
      authors: ['示例甲', 'Sample β'],
      fandoms: ['宇宙', 'Space'],
      rating: 'Teen And Up Audiences',
      archive_warnings: ['No Archive Warnings Apply'],
      categories: ['Gen'],
      relationships: ['甲 & 乙'],
      characters: ['甲', '乙'],
      additional_tags: ['Map, Charts', '友谊'],
      language: '中文',
      published_date: '2025-01-02',
      updated_date: '2025-01-05',
      completed_date: '2025-01-05',
      words: 52340,
      chapters_current: 12,
      chapters_total: 12,
      completed: true,
      series: ['虚构系列'],
      summary: '这是用于界面截图的合成作品摘要，不对应任何真实作品。',
      kudos: 345,
      hits: 7890,
      bookmarks: 67,
      comments: 89,
      extracted_at: '2025-03-02T08:00:00Z',
      collections: ['虚构合集 · 星', '示例合集'],
    }),
  },
  {
    kind: 'fandom',
    captured_at: '2025-03-03T00:00:00Z',
    record: record(101, {
      title: '双星 • Δ',
      authors: ['A', '乙'],
      fandoms: ['宇宙', 'Space'],
      additional_tags: ['A, B', '星'],
      language: '中文',
      updated_date: '2025-03-01',
      words: 1234,
      chapters_current: 2,
      chapters_total: null,
      completed: false,
      series: ['虚构系列'],
      summary: null,
      hits: 0,
      extracted_at: '2025-03-03T00:00:00Z',
      collections: null,
    }),
  },
  {
    kind: 'fandom',
    captured_at: '2025-03-03T00:00:01Z',
    record: record(303, {
      title: '未命名合集示例',
      authors: ['作者丙'],
      fandoms: ['Space'],
      language: 'English',
      updated_date: '2025-03-04',
      words: 800,
      chapters_current: 1,
      chapters_total: null,
      completed: false,
      kudos: 12,
      hits: 345,
      extracted_at: '2025-03-03T00:00:01Z',
      collections: null,
    }),
  },
  {
    kind: 'detail',
    captured_at: '2025-03-02T09:00:00Z',
    record: record(404, {
      title: '已完结短篇 · Synthetic',
      authors: ['Anonymous'],
      fandoms: ['宇宙'],
      rating: 'General Audiences',
      archive_warnings: ['No Archive Warnings Apply'],
      categories: ['F/M'],
      language: 'English',
      published_date: '2024-11-11',
      updated_date: '2024-11-11',
      completed_date: null,
      words: 900,
      chapters_current: 1,
      chapters_total: 1,
      completed: true,
      summary: '合成单章作品摘要。',
      kudos: 5,
      hits: 50,
      bookmarks: 1,
      comments: 2,
      extracted_at: '2025-03-02T09:00:00Z',
      collections: ['示例合集'],
    }),
  },
];

export const exchange = {schema_version: '1.1', snapshots};
