import type {
  BookmarkItem,
  PageNote,
  PageStroke,
  ReaderDisplaySettings,
  ReadingTheme,
} from '../types/book';

const PROGRESS_PREFIX = 'aetherfolio:progress:';
const BOOKMARKS_PREFIX = 'aetherfolio:bookmarks:';
const NOTES_PREFIX = 'aetherfolio:notes:';
const STROKES_PREFIX = 'aetherfolio:strokes:';
const THEME_KEY = 'aetherfolio:reading-theme';
const ZOOM_KEY = 'aetherfolio:reading-zoom';
const DISPLAY_KEY = 'aetherfolio:display-settings';

export const DEFAULT_DISPLAY_SETTINGS: ReaderDisplaySettings = {
  contrast: 100,
  brightness: 100,
  trimMargins: false,
  readingRuler: false,
  textSelectMode: false,
};

export function loadDisplaySettings(): ReaderDisplaySettings {
  try {
    const raw = localStorage.getItem(DISPLAY_KEY);
    if (!raw) return { ...DEFAULT_DISPLAY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ReaderDisplaySettings>;
    return {
      contrast:
        typeof parsed.contrast === 'number' && parsed.contrast >= 70 && parsed.contrast <= 160
          ? parsed.contrast
          : 100,
      brightness:
        typeof parsed.brightness === 'number' &&
        parsed.brightness >= 60 &&
        parsed.brightness <= 140
          ? parsed.brightness
          : 100,
      trimMargins: Boolean(parsed.trimMargins),
      readingRuler: Boolean(parsed.readingRuler),
      textSelectMode: Boolean(parsed.textSelectMode),
    };
  } catch {
    return { ...DEFAULT_DISPLAY_SETTINGS };
  }
}

export function saveDisplaySettings(settings: ReaderDisplaySettings): void {
  try {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadReadingZoom(): number {
  try {
    const raw = localStorage.getItem(ZOOM_KEY);
    const parsed = raw ? Number.parseFloat(raw) : 1;
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 3.5) {
      return Number(parsed.toFixed(2));
    }
    return 1;
  } catch {
    return 1;
  }
}

export function saveReadingZoom(zoom: number): void {
  try {
    localStorage.setItem(ZOOM_KEY, String(Number(zoom.toFixed(2))));
  } catch {
    // ignore
  }
}

export function loadReadingProgress(docId: string): number {
  try {
    const raw = localStorage.getItem(`${PROGRESS_PREFIX}${docId}`);
    const parsed = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    return 1;
  }
}

export function saveReadingProgress(docId: string, page: number): void {
  try {
    localStorage.setItem(`${PROGRESS_PREFIX}${docId}`, String(page));
  } catch {
    // ignore quota errors
  }
}

export function loadBookmarks(docId: string): BookmarkItem[] {
  try {
    const raw = localStorage.getItem(`${BOOKMARKS_PREFIX}${docId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBookmarks(docId: string, bookmarks: BookmarkItem[]): void {
  try {
    localStorage.setItem(`${BOOKMARKS_PREFIX}${docId}`, JSON.stringify(bookmarks));
  } catch {
    // ignore quota errors
  }
}

export function loadNotes(docId: string): PageNote[] {
  try {
    const raw = localStorage.getItem(`${NOTES_PREFIX}${docId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveNotes(docId: string, notes: PageNote[]): void {
  try {
    localStorage.setItem(`${NOTES_PREFIX}${docId}`, JSON.stringify(notes));
  } catch {
    // ignore quota errors
  }
}

export function loadStrokes(docId: string): PageStroke[] {
  try {
    const raw = localStorage.getItem(`${STROKES_PREFIX}${docId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStrokes(docId: string, strokes: PageStroke[]): void {
  try {
    localStorage.setItem(`${STROKES_PREFIX}${docId}`, JSON.stringify(strokes));
  } catch {
    // ignore quota errors
  }
}

export function loadReadingTheme(): ReadingTheme {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === 'night' || raw === 'amber' || raw === 'original') return raw;
    return 'original';
  } catch {
    return 'original';
  }
}

export function saveReadingTheme(theme: ReadingTheme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function exportBookNotesMarkdown(
  title: string,
  pageCount: number,
  bookmarks: BookmarkItem[],
  notes: PageNote[],
  strokes: PageStroke[]
): void {
  const lines: string[] = [
    `# ${title} — Reading Notes`,
    '',
    `- **Total Pages:** ${pageCount.toLocaleString()}`,
    `- **Exported:** ${new Date().toLocaleString()}`,
    `- **Bookmarks:** ${bookmarks.length} | **Pinned Notes:** ${notes.length} | **Highlight Strokes:** ${strokes.length}`,
    '',
  ];

  if (bookmarks.length > 0) {
    lines.push('## Bookmarks', '');
    for (const bm of [...bookmarks].sort((a, b) => a.page - b.page)) {
      lines.push(`- **Page ${bm.page}** — ${bm.label}`);
    }
    lines.push('');
  }

  if (notes.length > 0) {
    lines.push('## Pinned Notes', '');
    const sortedNotes = [...notes].sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
    let lastPage = -1;
    for (const note of sortedNotes) {
      if (note.page !== lastPage) {
        lines.push(`### Page ${note.page}`, '');
        lastPage = note.page;
      }
      lines.push(`- ${note.text.trim() || '(Empty note)'}`);
    }
    lines.push('');
  }

  const highlightedPages = Array.from(new Set(strokes.map((s) => s.page))).sort((a, b) => a - b);
  if (highlightedPages.length > 0) {
    lines.push('## Highlighted Pages', '');
    lines.push(`Pages with visual highlights: ${highlightedPages.map((p) => `p. ${p}`).join(', ')}`);
    lines.push('');
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = title.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'book';
  a.href = url;
  a.download = `${safeName}-notes.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
