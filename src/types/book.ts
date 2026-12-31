export type BookSourceType = 'pdf' | 'images' | 'archive' | 'text' | 'demo';

export type ViewMode = 'spread' | 'single';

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

export interface SearchMatch {
  page: number;
  snippet: string;
}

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
  destroy: () => void;
}
