import type { BookmarkItem } from '../types/book';

const PROGRESS_PREFIX = 'aetherfolio:progress:';
const BOOKMARKS_PREFIX = 'aetherfolio:bookmarks:';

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
