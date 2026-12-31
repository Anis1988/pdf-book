import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type {
  AnnotationTool,
  BookDocument,
  HighlightColor,
  PageNote,
  PageStroke,
  ReadingTheme,
  ViewMode,
} from '../types/book';
import { PageAnnotationOverlay } from './PageAnnotationOverlay';

interface BookStageProps {
  book: BookDocument;
  currentPage: number;
  viewMode: ViewMode;
  readingTheme: ReadingTheme;
  zoom: number;
  annotationTool: AnnotationTool;
  activeColor: HighlightColor;
  notes: PageNote[];
  strokes: PageStroke[];
  flipDirection: 'next' | 'prev' | null;
  flipKey: number;
  prevSpread: { left: number | null; right: number | null } | null;
  onNext: () => void;
  onPrev: () => void;
  onFlipComplete: () => void;
  onAddNote: (page: number, x: number, y: number, color: HighlightColor) => string;
  onUpdateNote: (id: string, text: string) => void;
  onDeleteNote: (id: string) => void;
  onAddStroke: (stroke: PageStroke) => void;
}

interface PageSurfaceProps {
  book: BookDocument;
  pageNumber: number | null;
  targetWidth: number;
  readingTheme: ReadingTheme;
  side: 'left' | 'right' | 'single';
  canTurn?: boolean;
  annotationTool?: AnnotationTool;
  activeColor?: HighlightColor;
  notes?: PageNote[];
  strokes?: PageStroke[];
  onAddNote?: (page: number, x: number, y: number, color: HighlightColor) => string;
  onUpdateNote?: (id: string, text: string) => void;
  onDeleteNote?: (id: string) => void;
  onAddStroke?: (stroke: PageStroke) => void;
}

const THEME_FILTER_CLASS: Record<ReadingTheme, string> = {
  original: '',
  night: 'reading-theme-night',
  amber: 'reading-theme-amber',
};

const PageSurface: React.FC<PageSurfaceProps> = ({
  book,
  pageNumber,
  targetWidth,
  readingTheme,
  side,
  canTurn = false,
  annotationTool = 'none',
  activeColor = 'cyan',
  notes = [],
  strokes = [],
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onAddStroke,
}) => {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!pageNumber || pageNumber < 1 || pageNumber > book.pageCount) {
      setSrc(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    book
      .renderPage(pageNumber, targetWidth, controller.signal)
      .then((url) => {
        if (!controller.signal.aborted) {
          setSrc(url);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [book, pageNumber, targetWidth]);

  if (!pageNumber || pageNumber < 1 || pageNumber > book.pageCount) {
    return (
      <div className="relative flex h-full w-full items-center justify-center bg-[#070b14]">
        <div className="h-24 w-24 rounded-full border border-sky-400/10 bg-sky-400/[0.02]" />
      </div>
    );
  }

  return (
    <div
      className={`group relative flex h-full w-full select-none items-center justify-center overflow-hidden bg-[#0a0f1c] ${
        canTurn && annotationTool === 'none' ? 'cursor-pointer' : ''
      }`}
    >
      {src ? (
        <img
          src={src}
          alt={`Page ${pageNumber}`}
          draggable={false}
          className={`h-full w-full object-contain transition-[filter] duration-200 ${THEME_FILTER_CLASS[readingTheme]}`}
        />
      ) : (
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-sky-400/20 border-t-sky-400" />
          <span className="tabular-nums text-xs">Rendering page {pageNumber}</span>
        </div>
      )}

      {loading && src && (
        <div className="pointer-events-none absolute top-3 right-3 h-2 w-2 animate-pulse rounded-full bg-sky-400" />
      )}

      {/* Spine crease shadow */}
      {side === 'left' && (
        <div className="spine-shadow-left pointer-events-none absolute inset-y-0 right-0 w-16" />
      )}
      {side === 'right' && (
        <div className="spine-shadow-right pointer-events-none absolute inset-y-0 left-0 w-16" />
      )}

      {/* Subtle corner-curl affordance on outer bottom corners */}
      {canTurn && annotationTool === 'none' && side === 'right' && (
        <div className="corner-curl-hint-right pointer-events-none absolute right-0 bottom-0 h-14 w-14 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
      )}
      {canTurn && annotationTool === 'none' && side === 'left' && (
        <div className="corner-curl-hint-left pointer-events-none absolute bottom-0 left-0 h-14 w-14 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
      )}

      {/* Interactive Annotations Overlay */}
      {onAddNote && onUpdateNote && onDeleteNote && onAddStroke && (
        <PageAnnotationOverlay
          pageNumber={pageNumber}
          tool={annotationTool}
          activeColor={activeColor}
          notes={notes}
          strokes={strokes}
          onAddNote={onAddNote}
          onUpdateNote={onUpdateNote}
          onDeleteNote={onDeleteNote}
          onAddStroke={onAddStroke}
        />
      )}
    </div>
  );
};

export function getSpreadPages(
  currentPage: number,
  pageCount: number,
  viewMode: ViewMode
): { left: number | null; right: number | null } {
  if (viewMode === 'single') {
    return { left: currentPage, right: null };
  }
  if (currentPage <= 1) {
    return { left: null, right: 1 };
  }
  const left = currentPage % 2 === 0 ? currentPage : currentPage - 1;
  const right = left + 1 <= pageCount ? left + 1 : null;
  return { left, right };
}

interface CornerCurlState {
  direction: 'next' | 'prev';
  /** 0 = flat, 1 = fully turned 180deg */
  progress: number;
  startX: number;
  moved: boolean;
}

export const BookStage: React.FC<BookStageProps> = ({
  book,
  currentPage,
  viewMode,
  readingTheme,
  zoom,
  annotationTool,
  activeColor,
  notes,
  strokes,
  flipDirection,
  flipKey,
  prevSpread,
  onNext,
  onPrev,
  onFlipComplete,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onAddStroke,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 1100, height: 720 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [curl, setCurl] = useState<CornerCurlState | null>(null);

  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (zoom <= 1) {
      setPan({ x: 0, y: 0 });
    }
  }, [zoom, currentPage]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const spread = getSpreadPages(currentPage, book.pageCount, viewMode);

  const padX = viewMode === 'spread' ? 96 : 32;
  const padY = 24;
  const availW = Math.max(240, stageSize.width - padX);
  const availH = Math.max(280, stageSize.height - padY);
  const aspect = Math.max(0.45, Math.min(1.6, book.aspectRatio || 0.72));

  let pageW: number;
  let pageH: number;

  if (viewMode === 'spread') {
    const maxWPerPage = availW / 2;
    if (maxWPerPage / aspect <= availH) {
      pageW = Math.floor(maxWPerPage);
      pageH = Math.floor(maxWPerPage / aspect);
    } else {
      pageH = Math.floor(availH);
      pageW = Math.floor(availH * aspect);
    }
  } else {
    if (availW / aspect <= availH) {
      pageW = Math.floor(availW);
      pageH = Math.floor(availW / aspect);
    } else {
      pageH = Math.floor(availH);
      pageW = Math.floor(availH * aspect);
    }
  }

  const renderTargetWidth = Math.round(pageW * Math.min(zoom, 2));

  useEffect(() => {
    const pagesToPrefetch: number[] = [];
    const step = viewMode === 'spread' ? 2 : 1;
    for (let offset = 1; offset <= 3; offset++) {
      const fwd = currentPage + offset * step;
      const bwd = currentPage - offset * step;
      if (fwd <= book.pageCount) pagesToPrefetch.push(fwd);
      if (fwd + 1 <= book.pageCount && viewMode === 'spread') pagesToPrefetch.push(fwd + 1);
      if (bwd >= 1) pagesToPrefetch.push(bwd);
      if (bwd - 1 >= 1 && viewMode === 'spread') pagesToPrefetch.push(bwd - 1);
    }

    const timer = window.setTimeout(() => {
      pagesToPrefetch.slice(0, 6).forEach((p) => {
        book.renderPage(p, pageW).catch(() => {});
      });
    }, 120);

    return () => window.clearTimeout(timer);
  }, [book, currentPage, pageW, viewMode]);

  const canGoPrev = currentPage > 1;
  const canGoNext =
    viewMode === 'single'
      ? currentPage < book.pageCount
      : (spread.right ?? spread.left ?? 1) < book.pageCount;

  // Next / Prev spread targets for live corner-curl preview
  const nextSpreadTarget = canGoNext
    ? getSpreadPages(
        viewMode === 'single' ? currentPage + 1 : (spread.right ?? spread.left ?? 1) + 1,
        book.pageCount,
        viewMode
      )
    : null;

  const prevSpreadTarget = canGoPrev
    ? getSpreadPages(
        viewMode === 'single'
          ? Math.max(1, currentPage - 1)
          : (spread.left ?? 1) <= 2
          ? 1
          : Math.max(1, (spread.left ?? 1) - 2),
        book.pageCount,
        viewMode
      )
    : null;

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1) return;
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    if (panDragRef.current) {
      setPan({
        x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
        y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY),
      });
      return;
    }

    if (curl) {
      const dx = e.clientX - curl.startX;
      const dist = curl.direction === 'next' ? -dx : dx;
      const moved = curl.moved || Math.abs(dx) > 8;
      const rawProgress = Math.max(0, Math.min(1, dist / Math.max(180, pageW * 1.45)));
      setCurl({ ...curl, progress: rawProgress, moved });
    }
  };

  const finishCurl = () => {
    if (!curl) return;
    const { direction, progress, moved } = curl;
    setCurl(null);

    if (!moved) {
      // Crisp 1-click flip
      if (direction === 'next' && canGoNext) onNext();
      if (direction === 'prev' && canGoPrev) onPrev();
      return;
    }

    // Complete flip if dragged past 24% threshold
    if (progress >= 0.24) {
      if (direction === 'next' && canGoNext) onNext();
      if (direction === 'prev' && canGoPrev) onPrev();
    }
  };

  const handleStagePointerUp = () => {
    panDragRef.current = null;
    finishCurl();
  };

  const startPageCurl = (direction: 'next' | 'prev', e: React.PointerEvent) => {
    if (zoom > 1 || annotationTool !== 'none') return;
    if (direction === 'next' && !canGoNext) return;
    if (direction === 'prev' && !canGoPrev) return;
    e.stopPropagation();
    setCurl({ direction, progress: 0, startX: e.clientX, moved: false });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (zoom > 1 || annotationTool !== 'none') return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || zoom > 1 || annotationTool !== 'none') return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 48) {
      if (delta < 0 && canGoNext) onNext();
      if (delta > 0 && canGoPrev) onPrev();
    }
  };

  const notesFor = (p: number | null) => (p ? notes.filter((n) => n.page === p) : []);
  const strokesFor = (p: number | null) => (p ? strokes.filter((s) => s.page === p) : []);

  const curlAngle = curl
    ? curl.direction === 'next'
      ? -curl.progress * 180
      : curl.progress * 180
    : 0;

  return (
    <div
      ref={stageRef}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`book-perspective relative flex h-full w-full items-center justify-center overflow-hidden ${
        zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      {/* Side Quick-Flip Buttons (Desktop) */}
      <button
        type="button"
        aria-label="Previous page"
        disabled={!canGoPrev}
        onClick={onPrev}
        className="glass-hud absolute left-4 z-20 hidden h-12 w-12 cursor-pointer items-center justify-center rounded-full text-slate-200 transition-colors duration-150 hover:border-sky-400/50 hover:text-sky-300 disabled:pointer-events-none disabled:opacity-20 md:flex"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <button
        type="button"
        aria-label="Next page"
        disabled={!canGoNext}
        onClick={onNext}
        className="glass-hud absolute right-4 z-20 hidden h-12 w-12 cursor-pointer items-center justify-center rounded-full text-slate-200 transition-colors duration-150 hover:border-sky-400/50 hover:text-sky-300 disabled:pointer-events-none disabled:opacity-20 md:flex"
      >
        <ChevronRight className="h-5 w-5" />
      </button>

      {/* Scaled & Panned 3D Book Container */}
      <div
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transition: panDragRef.current
            ? 'none'
            : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative flex items-center justify-center"
      >
        {viewMode === 'spread' ? (
          <div
            style={{ width: pageW * 2, height: pageH }}
            className="book-shell relative flex rounded-md bg-[#070b14]"
          >
            {/* Left Page (reveals previous left page underneath while dragging prev) */}
            <div
              onPointerDown={(e) => startPageCurl('prev', e)}
              style={{ width: pageW, height: pageH }}
              className={`relative overflow-hidden rounded-l-md border-r border-slate-900/80 ${
                spread.left ? 'page-stack-left' : ''
              }`}
            >
              <PageSurface
                book={book}
                pageNumber={
                  curl?.direction === 'prev' && curl.moved && prevSpreadTarget
                    ? prevSpreadTarget.left
                    : spread.left
                }
                targetWidth={renderTargetWidth}
                readingTheme={readingTheme}
                side="left"
                canTurn={canGoPrev && zoom <= 1}
                annotationTool={annotationTool}
                activeColor={activeColor}
                notes={notesFor(spread.left)}
                strokes={strokesFor(spread.left)}
                onAddNote={onAddNote}
                onUpdateNote={onUpdateNote}
                onDeleteNote={onDeleteNote}
                onAddStroke={onAddStroke}
              />
            </div>

            {/* Center Luminous Spine Line */}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-[2px] -translate-x-1/2 bg-gradient-to-b from-sky-400/20 via-sky-300/40 to-sky-400/20" />

            {/* Right Page (reveals next right page underneath while dragging next) */}
            <div
              onPointerDown={(e) => startPageCurl('next', e)}
              style={{ width: pageW, height: pageH }}
              className={`relative overflow-hidden rounded-r-md ${
                spread.right ? 'page-stack-right' : ''
              }`}
            >
              <PageSurface
                book={book}
                pageNumber={
                  curl?.direction === 'next' && curl.moved && nextSpreadTarget
                    ? nextSpreadTarget.right
                    : spread.right
                }
                targetWidth={renderTargetWidth}
                readingTheme={readingTheme}
                side="right"
                canTurn={canGoNext && zoom <= 1}
                annotationTool={annotationTool}
                activeColor={activeColor}
                notes={notesFor(spread.right)}
                strokes={strokesFor(spread.right)}
                onAddNote={onAddNote}
                onUpdateNote={onUpdateNote}
                onDeleteNote={onDeleteNote}
                onAddStroke={onAddStroke}
              />
            </div>

            {/* Live Interactive Corner-Curl Leaf (real-time pointer drag) */}
            {curl && curl.moved && curl.direction === 'next' && nextSpreadTarget && (
              <div
                style={{
                  width: pageW,
                  height: pageH,
                  left: pageW,
                  transformOrigin: 'left center',
                  transform: `rotateY(${curlAngle.toFixed(2)}deg)`,
                }}
                className="flip-leaf pointer-events-none absolute top-0 z-30"
              >
                <div className="flip-leaf-face absolute inset-0 overflow-hidden rounded-r-md border border-sky-400/35 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={spread.right}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    side="right"
                  />
                  <div
                    style={{ opacity: Math.min(0.45, curl.progress * 0.7) }}
                    className="pointer-events-none absolute inset-0 bg-gradient-to-l from-black/60 via-transparent to-sky-400/10"
                  />
                </div>
                <div className="flip-leaf-face flip-leaf-back absolute inset-0 overflow-hidden rounded-l-md border border-sky-400/35 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={nextSpreadTarget.left}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    side="left"
                  />
                  <div
                    style={{ opacity: Math.min(0.45, (1 - curl.progress) * 0.7) }}
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/60 via-transparent to-sky-400/10"
                  />
                </div>
              </div>
            )}

            {curl && curl.moved && curl.direction === 'prev' && prevSpreadTarget && (
              <div
                style={{
                  width: pageW,
                  height: pageH,
                  left: 0,
                  transformOrigin: 'right center',
                  transform: `rotateY(${curlAngle.toFixed(2)}deg)`,
                }}
                className="flip-leaf pointer-events-none absolute top-0 z-30"
              >
                <div className="flip-leaf-face absolute inset-0 overflow-hidden rounded-l-md border border-sky-400/35 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={spread.left}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    side="left"
                  />
                  <div
                    style={{ opacity: Math.min(0.45, curl.progress * 0.7) }}
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/60 via-transparent to-sky-400/10"
                  />
                </div>
                <div className="flip-leaf-face flip-leaf-back absolute inset-0 overflow-hidden rounded-r-md border border-sky-400/35 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={prevSpreadTarget.right}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    side="right"
                  />
                  <div
                    style={{ opacity: Math.min(0.45, (1 - curl.progress) * 0.7) }}
                    className="pointer-events-none absolute inset-0 bg-gradient-to-l from-black/60 via-transparent to-sky-400/10"
                  />
                </div>
              </div>
            )}

            {/* Automated 3D Turning Leaf (1-Click Flip) */}
            {!curl && flipDirection === 'next' && prevSpread && (
              <div
                key={`next-${flipKey}`}
                onAnimationEnd={onFlipComplete}
                style={{ width: pageW, height: pageH, left: pageW }}
                className="flip-leaf animate-flip-next pointer-events-none absolute top-0 z-30"
              >
                <div className="flip-leaf-face absolute inset-0 overflow-hidden rounded-r-md border border-sky-400/25 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={prevSpread.right}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    side="right"
                  />
                </div>
                <div className="flip-leaf-face flip-leaf-back absolute inset-0 overflow-hidden rounded-l-md border border-sky-400/25 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={spread.left}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    side="left"
                  />
                </div>
              </div>
            )}

            {!curl && flipDirection === 'prev' && prevSpread && (
              <div
                key={`prev-${flipKey}`}
                onAnimationEnd={onFlipComplete}
                style={{ width: pageW, height: pageH, left: 0 }}
                className="flip-leaf animate-flip-prev pointer-events-none absolute top-0 z-30"
              >
                <div className="flip-leaf-face absolute inset-0 overflow-hidden rounded-l-md border border-sky-400/25 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={prevSpread.left}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    side="left"
                  />
                </div>
                <div className="flip-leaf-face flip-leaf-back absolute inset-0 overflow-hidden rounded-r-md border border-sky-400/25 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={spread.right}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    side="right"
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Single-page mode */
          <div
            style={{ width: pageW, height: pageH }}
            className="book-shell page-stack-right relative overflow-hidden rounded-md bg-[#0a0f1c]"
          >
            <PageSurface
              book={book}
              pageNumber={currentPage}
              targetWidth={renderTargetWidth}
              readingTheme={readingTheme}
              side="single"
              annotationTool={annotationTool}
              activeColor={activeColor}
              notes={notesFor(currentPage)}
              strokes={strokesFor(currentPage)}
              onAddNote={onAddNote}
              onUpdateNote={onUpdateNote}
              onDeleteNote={onDeleteNote}
              onAddStroke={onAddStroke}
            />

            {zoom <= 1 && annotationTool === 'none' && (
              <>
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={!canGoPrev}
                  onClick={onPrev}
                  className="absolute inset-y-0 left-0 z-10 w-1/3 cursor-pointer bg-transparent focus:outline-none disabled:pointer-events-none"
                />
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={!canGoNext}
                  onClick={onNext}
                  className="absolute inset-y-0 right-0 z-10 w-2/3 cursor-pointer bg-transparent focus:outline-none disabled:pointer-events-none"
                />
              </>
            )}

            {flipDirection && prevSpread && (
              <div
                key={`single-${flipKey}`}
                onAnimationEnd={onFlipComplete}
                className={`pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-md border border-sky-400/25 bg-[#0a0f1c] ${
                  flipDirection === 'next' ? 'animate-flip-single-next' : 'animate-flip-single-prev'
                }`}
              >
                <PageSurface
                  book={book}
                  pageNumber={prevSpread.left}
                  targetWidth={renderTargetWidth}
                  readingTheme={readingTheme}
                  side="single"
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
