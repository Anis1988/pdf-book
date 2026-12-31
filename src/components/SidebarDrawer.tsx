import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, Download, ListTree, Search, StickyNote, Trash2, X } from 'lucide-react';
import type {
  BookDocument,
  BookmarkItem,
  PageNote,
  PageStroke,
  SearchMatch,
} from '../types/book';

interface SidebarDrawerProps {
  isOpen: boolean;
  activeTab: 'outline' | 'bookmarks' | 'notes' | 'search';
  book: BookDocument;
  currentPage: number;
  bookmarks: BookmarkItem[];
  notes: PageNote[];
  strokes: PageStroke[];
  searchHighlightQuery: string;
  onTabChange: (tab: 'outline' | 'bookmarks' | 'notes' | 'search') => void;
  onSelectPage: (page: number) => void;
  onSelectSearchMatch: (page: number, query: string) => void;
  onClearSearchHighlight: () => void;
  onRemoveBookmark: (page: number) => void;
  onDeleteNote: (id: string) => void;
  onExportNotes: () => void;
  onClose: () => void;
}

function renderHighlightedSnippet(snippet: string, query: string) {
  const trimmed = query.trim();
  if (!trimmed) return snippet;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = snippet.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark
        key={i}
        className="rounded-xs bg-amber-400/30 px-0.5 font-medium text-amber-200"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

export const SidebarDrawer: React.FC<SidebarDrawerProps> = ({
  isOpen,
  activeTab,
  book,
  currentPage,
  bookmarks,
  notes,
  strokes,
  searchHighlightQuery,
  onTabChange,
  onSelectPage,
  onSelectSearchMatch,
  onClearSearchHighlight,
  onRemoveBookmark,
  onDeleteNote,
  onExportNotes,
  onClose,
}) => {
  const [query, setQuery] = useState(searchHighlightQuery);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [results, setResults] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [progress, setProgress] = useState<{ checked: number; total: number } | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  // Reset search results when switching to a different book
  useEffect(() => {
    setQuery('');
    setLastSearchedQuery('');
    setResults([]);
    setSearching(false);
    setProgress(null);
  }, [book.id]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  if (!isOpen) return null;

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!book.search || !trimmed) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    setLastSearchedQuery(trimmed);
    setResults([]);
    setProgress({ checked: 0, total: book.pageCount });

    try {
      const matches = await book.search(
        trimmed,
        (checked, total) => {
          if (!controller.signal.aborted) {
            setProgress({ checked, total });
          }
        },
        controller.signal
      );
      if (!controller.signal.aborted) {
        setResults(matches);
      }
    } finally {
      if (!controller.signal.aborted) {
        setSearching(false);
        setProgress(null);
      }
    }
  };

  const sortedNotes = [...notes].sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
  const hasExportableContent = bookmarks.length > 0 || notes.length > 0 || strokes.length > 0;

  return (
    <div className="fixed inset-0 z-40 flex">
      {/* Backdrop */}
      <div onClick={onClose} className="absolute inset-0 bg-black/55 backdrop-blur-xs" />

      {/* Drawer Panel */}
      <aside className="glass-hud relative z-10 flex h-full w-full max-w-sm flex-col border-r border-sky-400/20 bg-[#080d18]/95">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-3">
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-900/90 p-1">
            <button
              type="button"
              onClick={() => onTabChange('outline')}
              className={`flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors duration-150 ${
                activeTab === 'outline'
                  ? 'bg-sky-400/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ListTree className="h-3.5 w-3.5" />
              Index
            </button>
            <button
              type="button"
              onClick={() => onTabChange('bookmarks')}
              className={`flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors duration-150 ${
                activeTab === 'bookmarks'
                  ? 'bg-sky-400/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              {bookmarks.length}
            </button>
            <button
              type="button"
              onClick={() => onTabChange('notes')}
              className={`flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors duration-150 ${
                activeTab === 'notes'
                  ? 'bg-sky-400/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <StickyNote className="h-3.5 w-3.5" />
              Notes
            </button>
            {book.search && (
              <button
                type="button"
                onClick={() => onTabChange('search')}
                className={`flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  activeTab === 'search'
                    ? 'bg-sky-400/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/8 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="aether-scroll flex-1 overflow-y-auto p-3">
          {activeTab === 'outline' && (
            <div className="space-y-1">
              {book.outline.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-slate-400">
                  This document has no embedded table of contents. Use the timeline scrubber or
                  page grid to jump anywhere.
                </p>
              ) : (
                book.outline.map((item, idx) => (
                  <button
                    key={`${item.page}-${idx}`}
                    type="button"
                    onClick={() => {
                      onSelectPage(item.page);
                      onClose();
                    }}
                    style={{ paddingLeft: `${12 + item.level * 14}px` }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg py-2 pr-3 text-left text-sm transition-colors duration-150 ${
                      currentPage === item.page
                        ? 'bg-sky-400/15 text-sky-200'
                        : 'text-slate-300 hover:bg-white/6 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{item.title}</span>
                    <span className="tabular-nums shrink-0 text-xs text-slate-500">
                      {item.page}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {activeTab === 'bookmarks' && (
            <div className="space-y-1.5">
              {bookmarks.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-slate-400">
                  No bookmarks yet. Click the bookmark icon in the top bar to save any page.
                </p>
              ) : (
                bookmarks.map((bm) => (
                  <div
                    key={bm.page}
                    className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectPage(bm.page);
                        onClose();
                      }}
                      className="flex flex-1 cursor-pointer items-center justify-between pr-2 text-left text-sm text-slate-200 hover:text-sky-300"
                    >
                      <span>{bm.label}</span>
                      <span className="tabular-nums text-xs text-slate-400">p. {bm.page}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(bm.page)}
                      aria-label={`Remove bookmark for page ${bm.page}`}
                      className="cursor-pointer rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'notes' && (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={onExportNotes}
                disabled={!hasExportableContent}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-sky-400/35 bg-sky-400/15 px-3 py-2 text-sm font-medium text-sky-200 transition-colors duration-150 hover:bg-sky-400/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-4 w-4" />
                Export study guide (.md)
              </button>

              {sortedNotes.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-slate-400">
                  No pinned notes yet. Select the note icon in the top bar and click any page to
                  drop a glowing note pin.
                </p>
              ) : (
                <div className="space-y-2">
                  {sortedNotes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded-lg border border-slate-800/80 bg-slate-900/60 p-3"
                    >
                      <div className="mb-1.5 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPage(note.page);
                            onClose();
                          }}
                          className="tabular-nums cursor-pointer text-xs font-medium text-sky-300 hover:underline"
                        >
                          Page {note.page}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteNote(note.id)}
                          aria-label="Delete note"
                          className="cursor-pointer rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-300">
                        {note.text.trim() || '(Empty note)'}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {strokes.length > 0 && (
                <p className="tabular-nums px-1 text-xs text-slate-400">
                  {strokes.length} highlight {strokes.length === 1 ? 'stroke' : 'strokes'} saved
                  across this book.
                </p>
              )}
            </div>
          )}

          {activeTab === 'search' && (
            <div className="flex flex-col gap-3">
              <form onSubmit={runSearch} className="flex gap-2">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (!e.target.value.trim()) {
                      onClearSearchHighlight();
                    }
                  }}
                  placeholder="Find text across pages..."
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searching || !query.trim()}
                  className="cursor-pointer rounded-lg bg-sky-500 px-3.5 py-2 text-sm font-medium text-slate-950 transition-colors duration-150 hover:bg-sky-400 disabled:opacity-50"
                >
                  Find
                </button>
              </form>

              {searchHighlightQuery && (
                <div className="flex items-center justify-between rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-200">
                  <span className="truncate">
                    Highlighting &ldquo;{searchHighlightQuery}&rdquo;
                  </span>
                  <button
                    type="button"
                    onClick={onClearSearchHighlight}
                    className="ml-2 shrink-0 cursor-pointer text-amber-300 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              )}

              {searching && progress && (
                <div className="space-y-1.5 px-1">
                  <div className="tabular-nums flex justify-between text-xs text-slate-400">
                    <span>Scanning pages...</span>
                    <span>
                      {progress.checked.toLocaleString()} / {progress.total.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      style={{
                        width: `${(progress.checked / Math.max(1, progress.total)) * 100}%`,
                      }}
                      className="h-full bg-sky-400 transition-[width] duration-150"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                {results.map((match, idx) => (
                  <button
                    key={`${match.page}-${idx}`}
                    type="button"
                    onClick={() => {
                      onSelectSearchMatch(match.page, lastSearchedQuery || query.trim());
                      onClose();
                    }}
                    className={`flex w-full cursor-pointer flex-col gap-1 rounded-lg border px-3 py-2 text-left transition-colors duration-150 ${
                      currentPage === match.page && searchHighlightQuery
                        ? 'border-amber-400/50 bg-amber-400/10'
                        : 'border-slate-800/80 bg-slate-900/50 hover:border-sky-400/40 hover:bg-sky-950/30'
                    }`}
                  >
                    <span className="tabular-nums text-xs font-medium text-sky-300">
                      Page {match.page}
                    </span>
                    <span className="line-clamp-2 text-xs text-slate-300">
                      {renderHighlightedSnippet(match.snippet, lastSearchedQuery || query)}
                    </span>
                  </button>
                ))}
                {!searching && lastSearchedQuery && results.length === 0 && (
                  <p className="py-6 text-center text-sm text-slate-400">
                    No matches found for &ldquo;{lastSearchedQuery}&rdquo;.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
