import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { BookDocument, ViewMode } from '../types/book';

interface BookStageProps {
  book: BookDocument;
  currentPage: number;
  viewMode: ViewMode;
  zoom: number;
  flipDirection: 'next' | 'prev' | null;
  flipKey: number;
  prevSpread: { left: number | null; right: number | null } | null;
  onNext: () => void;
  onPrev: () => void;
  onFlipComplete: () => void;
}

interface PageSurfaceProps {
  book: BookDocument;
  pageNumber: number | null;
  targetWidth: number;
  side: 'left' | 'right' | 'single';
  onClick?: () => void;
  canTurn?: boolean;
}

const PageSurface: React.FC<PageSurfaceProps> = ({
  book,
  pageNumber,
  targetWidth,
  side,
  onClick,
  canTurn = false,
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
      onClick={canTurn ? onClick : undefined}
      className={`group relative flex h-full w-full select-none items-center justify-center overflow-hidden bg-[#0a0f1c] ${
        canTurn ? 'cursor-pointer' : ''
      }`}
    >
      {src ? (
        <img
          src={src}
          alt={`Page ${pageNumber}`}
          draggable={false}
          className="h-full w-full object-contain"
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

      {/* Subtle hover cue on outer edge for 1-click flipping */}
      {canTurn && side === 'left' && (
        <div className="pointer-events-none absolute inset-y-0 left-0 flex w-14 items-center justify-start bg-gradient-to-r from-sky-400/12 to-transparent pl-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
          <ChevronLeft className="h-5 w-5 text-sky-300" />
        </div>
      )}
      {canTurn && side === 'right' && (
        <div className="pointer-events-none absolute inset-y-0 right-0 flex w-14 items-center justify-end bg-gradient-to-l from-sky-400/12 to-transparent pr-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
          <ChevronRight className="h-5 w-5 text-sky-300" />
        </div>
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
  // Even pages on the left, odd pages on the right (standard book spread)
  const left = currentPage % 2 === 0 ? currentPage : currentPage - 1;
  const right = left + 1 <= pageCount ? left + 1 : null;
  return { left, right };
}

export const BookStage: React.FC<BookStageProps> = ({
  book,
  currentPage,
  viewMode,
  zoom,
  flipDirection,
  flipKey,
  prevSpread,
  onNext,
  onPrev,
  onFlipComplete,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 1100, height: 720 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const touchStartX = useRef<number | null>(null);

  // Reset pan when zoom returns to 1 or page changes
  useEffect(() => {
    if (zoom <= 1) {
      setPan({ x: 0, y: 0 });
    }
  }, [zoom, currentPage]);

  // Measure available viewport for crisp page sizing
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

  // Compute optimal page box dimensions preserving the document's aspect ratio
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

  // Background prefetch adjacent spreads so rapid 1-click flipping has zero wait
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

  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (zoom > 1) return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || zoom > 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 48) {
      if (delta < 0 && canGoNext) onNext();
      if (delta > 0 && canGoPrev) onPrev();
    }
  };

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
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
          transition: dragRef.current ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative flex items-center justify-center"
      >
        {viewMode === 'spread' ? (
          <div
            style={{ width: pageW * 2, height: pageH }}
            className="book-shell relative flex rounded-md bg-[#070b14]"
          >
            {/* Left Page */}
            <div
              style={{ width: pageW, height: pageH }}
              className={`relative overflow-hidden rounded-l-md border-r border-slate-900/80 ${
                spread.left ? 'page-stack-left' : ''
              }`}
            >
              <PageSurface
                book={book}
                pageNumber={spread.left}
                targetWidth={renderTargetWidth}
                side="left"
                canTurn={canGoPrev && zoom <= 1}
                onClick={onPrev}
              />
            </div>

            {/* Center Luminous Spine Line */}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-[2px] -translate-x-1/2 bg-gradient-to-b from-sky-400/20 via-sky-300/40 to-sky-400/20" />

            {/* Right Page */}
            <div
              style={{ width: pageW, height: pageH }}
              className={`relative overflow-hidden rounded-r-md ${
                spread.right ? 'page-stack-right' : ''
              }`}
            >
              <PageSurface
                book={book}
                pageNumber={spread.right}
                targetWidth={renderTargetWidth}
                side="right"
                canTurn={canGoNext && zoom <= 1}
                onClick={onNext}
              />
            </div>

            {/* 3D Animated Turning Leaf Overlay */}
            {flipDirection === 'next' && prevSpread && (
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
                    side="right"
                  />
                </div>
                <div className="flip-leaf-face flip-leaf-back absolute inset-0 overflow-hidden rounded-l-md border border-sky-400/25 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={spread.left}
                    targetWidth={renderTargetWidth}
                    side="left"
                  />
                </div>
              </div>
            )}

            {flipDirection === 'prev' && prevSpread && (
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
                    side="left"
                  />
                </div>
                <div className="flip-leaf-face flip-leaf-back absolute inset-0 overflow-hidden rounded-r-md border border-sky-400/25 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={spread.right}
                    targetWidth={renderTargetWidth}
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
              side="single"
            />

            {/* Single-page invisible left/right 1-click tap zones */}
            {zoom <= 1 && (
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
