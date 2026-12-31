import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { BookDocument } from '../types/book';

interface ThumbnailGridModalProps {
  isOpen: boolean;
  book: BookDocument;
  currentPage: number;
  onSelectPage: (page: number) => void;
  onClose: () => void;
}

const ThumbnailTile: React.FC<{
  book: BookDocument;
  page: number;
  isCurrent: boolean;
  onSelect: () => void;
}> = ({ book, page, isCurrent, onSelect }) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    book
      .renderPage(page, 220, controller.signal)
      .then((url) => {
        if (!controller.signal.aborted) setSrc(url);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [book, page]);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group flex cursor-pointer flex-col items-center gap-2 rounded-xl border p-2 transition-colors duration-150 ${
        isCurrent
          ? 'border-sky-400 bg-sky-400/12 shadow-[0_0_24px_rgba(56,189,248,0.2)]'
          : 'border-slate-800/90 bg-slate-900/50 hover:border-sky-400/45 hover:bg-slate-800/70'
      }`}
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-md bg-[#070b14]">
        {src ? (
          <img
            src={src}
            alt={`Page ${page}`}
            loading="lazy"
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-slate-600">
            {page}
          </div>
        )}
      </div>
      <span
        className={`tabular-nums text-xs font-medium ${
          isCurrent ? 'text-sky-300' : 'text-slate-400 group-hover:text-slate-200'
        }`}
      >
        Page {page.toLocaleString()}
      </span>
    </button>
  );
};

/**
 * Virtualized thumbnail browser engineered for 1,000+ page books.
 * Only mounts the rows currently visible in the scroll viewport + a small overscan buffer.
 */
export const ThumbnailGridModal: React.FC<ThumbnailGridModalProps> = ({
  isOpen,
  book,
  currentPage,
  onSelectPage,
  onClose,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState({ width: 1000, height: 640 });

  useEffect(() => {
    if (!isOpen) return;
    const el = scrollRef.current;
    if (!el) return;

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setViewport({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen]);

  const cols = useMemo(() => {
    if (viewport.width >= 1100) return 6;
    if (viewport.width >= 820) return 5;
    if (viewport.width >= 600) return 4;
    if (viewport.width >= 420) return 3;
    return 2;
  }, [viewport.width]);

  const rowHeight = 250;
  const totalRows = Math.ceil(book.pageCount / cols);
  const totalHeight = totalRows * rowHeight;

  // Scroll to current page row when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const el = scrollRef.current;
    if (!el) return;
    const currentRow = Math.floor((currentPage - 1) / cols);
    const targetTop = Math.max(0, currentRow * rowHeight - viewport.height / 3);
    el.scrollTop = targetTop;
    setScrollTop(targetTop);
  }, [isOpen, currentPage, cols, viewport.height]);

  if (!isOpen) return null;

  const overscan = 2;
  const startRow = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const endRow = Math.min(
    totalRows - 1,
    Math.ceil((scrollTop + viewport.height) / rowHeight) + overscan
  );

  const visibleRows: number[] = [];
  for (let r = startRow; r <= endRow; r++) {
    visibleRows.push(r);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8">
      <div onClick={onClose} className="absolute inset-0 bg-black/75 backdrop-blur-md" />

      <div className="glass-hud relative z-10 flex h-full max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-sky-400/25 bg-[#080d18]/95">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-100">All pages</h2>
            <p className="tabular-nums text-xs text-slate-400">
              {book.pageCount.toLocaleString()} pages — click any thumbnail to jump immediately
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close page grid"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/8 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          ref={scrollRef}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          className="aether-scroll relative flex-1 overflow-y-auto px-5 py-4"
        >
          <div style={{ height: totalHeight, position: 'relative' }}>
            {visibleRows.map((rowIdx) => {
              const firstPage = rowIdx * cols + 1;
              const pagesInRow: number[] = [];
              for (let c = 0; c < cols; c++) {
                const p = firstPage + c;
                if (p <= book.pageCount) pagesInRow.push(p);
              }

              return (
                <div
                  key={rowIdx}
                  style={{
                    position: 'absolute',
                    top: rowIdx * rowHeight,
                    left: 0,
                    right: 0,
                    height: rowHeight - 12,
                    gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                  }}
                  className="grid gap-3"
                >
                  {pagesInRow.map((p) => (
                    <ThumbnailTile
                      key={p}
                      book={book}
                      page={p}
                      isCurrent={p === currentPage}
                      onSelect={() => {
                        onSelectPage(p);
                        onClose();
                      }}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
