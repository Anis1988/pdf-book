export type BookSourceType = 'pdf' | 'images' | 'archive' | 'text' | 'demo';

export type ViewMode = 'spread' | 'single';

export type ReadingTheme = 'original' | 'night' | 'amber';

export type AnnotationTool = 'none' | 'note' | 'highlight';

export type HighlightColor = 'cyan' | 'amber' | 'rose';

export interface OutlineItem {
  title: string;
  page: number;
  level: number;
}

export interface BookmarkItem {
  page: number;
  label: string;
  createdAt: number;
}

export interface PageNote {
  id: string;
  page: number;
  /** Normalized 0..1 coordinates on the page */
  x: number;
  y: number;
  text: string;
  color: HighlightColor;
  createdAt: number;
}

export interface PageStroke {
  id: string;
  page: number;
  color: HighlightColor;
  /** Normalized 0..1 points */
  points: Array<{ x: number; y: number }>;
}

export interface SearchMatch {
  page: number;
  snippet: string;
}

export interface SearchHighlightRect {
  /** Normalized 0..1 coordinates relative to the page dimensions */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PageTextSpan {
  str: string;
  /** Normalized 0..1 coordinates relative to page dimensions */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PageCropBounds {
  /** Normalized 0..1 bounds of the visible content area */
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ReaderDisplaySettings {
  contrast: number;
  brightness: number;
  trimMargins: boolean;
  readingRuler: boolean;
  textSelectMode: boolean;
}

export interface LibraryEntry {
  id: string;
  title: string;
  sourceType: BookSourceType;
  pageCount: number;
  lastPage: number;
  coverDataUrl: string | null;
  updatedAt: number;
  /** Stored raw files for instant reopen (omitted for synthetic demo) */
  files?: File[];
}

export interface DriveBookFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime: string;
  thumbnailLink?: string;
}

export interface CloudSyncBookState {
  page: number;
  bookmarks: BookmarkItem[];
  notes: PageNote[];
  strokes: PageStroke[];
  updatedAt: number;
}

export type CloudSyncPayload = Record<string, CloudSyncBookState>;

export interface BookDocument {
  id: string;
  title: string;
  sourceType: BookSourceType;
  pageCount: number;
  aspectRatio: number;
  outline: OutlineItem[];
  renderPage: (pageNumber: number, targetWidth: number, signal?: AbortSignal) => Promise<string>;
  search?: (
    query: string,
    onProgress?: (checked: number, total: number) => void,
    signal?: AbortSignal
  ) => Promise<SearchMatch[]>;
  getSearchHighlights?: (
    pageNumber: number,
    query: string,
    signal?: AbortSignal
  ) => Promise<SearchHighlightRect[]>;
  getPageTextSpans?: (
    pageNumber: number,
    signal?: AbortSignal
  ) => Promise<PageTextSpan[]>;
  getPageText?: (
    pageNumber: number,
    signal?: AbortSignal
  ) => Promise<string>;
  getPageCropBounds?: (
    pageNumber: number,
    signal?: AbortSignal
  ) => Promise<PageCropBounds | null>;
  destroy: () => void;
}
