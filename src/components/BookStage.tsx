import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Move, Pin, Search, X } from 'lucide-react';
import type {
  AnnotationTool,
  BookDocument,
  HighlightColor,
  PageCropBounds,
  PageNote,
  PageStroke,
  PageTextSpan,
  ReaderDisplaySettings,
  ReadingTheme,
  SearchHighlightRect,
  ViewMode,
} from '../types/book';
import { PageAnnotationOverlay } from './PageAnnotationOverlay';

interface BookStageProps {
  book: BookDocument;
  currentPage: number;
  viewMode: ViewMode;
  readingTheme: ReadingTheme;
  displaySettings: ReaderDisplaySettings;
  pinnedPage: number | null;
  zoom: number;
  isFullscreen: boolean;
  searchHighlightQuery: string;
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
  onZoomChange: (nextZoom: number) => void;
  onClearSearchHighlight: () => void;
  onUnpinPage: () => void;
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
  displaySettings: ReaderDisplaySettings;
  side: 'left' | 'right' | 'single';
  canTurn?: boolean;
  searchHighlightQuery?: string;
  annotationTool?: AnnotationTool;
  activeColor?: HighlightColor;
  notes?: PageNote[];
  strokes?: PageStroke[];
  onAddNote?: (page: number, x: number, y: number, color: HighlightColor) => string;
  onUpdateNote?: (id: string, text: string) => void;
  onDeleteNote?: (id: string) => void;
  onAddStroke?: (stroke: PageStroke) => void;
}

function buildPageFilter(theme: ReadingTheme, settings: ReaderDisplaySettings): string {
  const b = settings.brightness / 100;
  const c = settings.contrast / 100;

  if (theme === 'night') {
    return `invert(0.91) hue-rotate(180deg) brightness(${(0.95 * b).toFixed(2)}) contrast(${(
      1.04 * c
    ).toFixed(2)})`;
  }
  if (theme === 'amber') {
    return `sepia(0.32) brightness(${(0.95 * b).toFixed(2)}) contrast(${(1.02 * c).toFixed(2)})`;
  }
  if (settings.brightness === 100 && settings.contrast === 100) {
    return 'none';
  }
  return `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)})`;
}

function buildCropTransform(bounds: PageCropBounds | null): string | undefined {
  if (!bounds) return undefined;
  const cropW = Math.max(0.25, bounds.right - bounds.left);
  const cropH = Math.max(0.25, bounds.bottom - bounds.top);
  const scale = Math.min(1.65, 1 / Math.max(cropW, cropH));
  if (scale <= 1.03) return undefined;
  const centerX = (bounds.left + bounds.right) / 2;
  const centerY = (bounds.top + bounds.bottom) / 2;
  const shiftX = (0.5 - centerX) * 100;
  const shiftY = (0.5 - centerY) * 100;
  return `scale(${scale.toFixed(3)}) translate(${shiftX.toFixed(2)}%, ${shiftY.toFixed(2)}%)`;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function computeSpanScaleX(str: string, fontSizePx: number, targetWidthPx: number): number {
  if (!str || targetWidthPx <= 0 || fontSizePx <= 0 || typeof document === 'undefined') return 1;
  if (!measureCtx) {
    measureCtx = document.createElement('canvas').getContext('2d');
  }
  if (!measureCtx) return 1;
  measureCtx.font = `${fontSizePx}px sans-serif`;
  const measured = measureCtx.measureText(str).width;
  if (!measured || measured <= 0) return 1;
  return Math.max(0.5, Math.min(2.2, targetWidthPx / measured));
}

const PageSurface: React.FC<PageSurfaceProps> = ({
  book,
  pageNumber,
  targetWidth,
  readingTheme,
  displaySettings,
  side,
  canTurn = false,
  searchHighlightQuery = '',
  annotationTool = 'none',
  activeColor = 'cyan',
  notes = [],
  strokes = [],
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onAddStroke,
}) => {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [surfaceSize, setSurfaceSize] = useState({ width: 520, height: 720 });
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [highlightRects, setHighlightRects] = useState<SearchHighlightRect[]>([]);
  const [textSpans, setTextSpans] = useState<PageTextSpan[]>([]);
  const [cropBounds, setCropBounds] = useState<PageCropBounds | null>(null);

  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSurfaceSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  // Search highlight coordinates
  useEffect(() => {
    const q = searchHighlightQuery.trim();
    if (!q || !pageNumber || !book.getSearchHighlights) {
      setHighlightRects([]);
      return;
    }

    const controller = new AbortController();
    book
      .getSearchHighlights(pageNumber, q, controller.signal)
      .then((rects) => {
        if (!controller.signal.aborted) {
          setHighlightRects(rects);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setHighlightRects([]);
        }
      });

    return () => {
      controller.abort();
    };
  }, [book, pageNumber, searchHighlightQuery]);

  // Always-on selectable PDF text layer spans (active whenever not drawing annotations)
  useEffect(() => {
    if (annotationTool !== 'none' || !pageNumber || !book.getPageTextSpans) {
      setTextSpans([]);
      return;
    }

    const controller = new AbortController();
    book
      .getPageTextSpans(pageNumber, controller.signal)
      .then((spans) => {
        if (!controller.signal.aborted) {
          setTextSpans(spans);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTextSpans([]);
        }
      });

    return () => {
      controller.abort();
    };
  }, [book, pageNumber, annotationTool]);

  // Smart Margin Auto-Crop bounds
  useEffect(() => {
    if (!displaySettings.trimMargins || !pageNumber || !book.getPageCropBounds) {
      setCropBounds(null);
      return;
    }

    const controller = new AbortController();
    book
      .getPageCropBounds(pageNumber, controller.signal)
      .then((bounds) => {
        if (!controller.signal.aborted) {
          setCropBounds(bounds);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCropBounds(null);
        }
      });

    return () => {
      controller.abort();
    };
  }, [book, pageNumber, displaySettings.trimMargins]);

  if (!pageNumber || pageNumber < 1 || pageNumber > book.pageCount) {
    return (
      <div className="relative flex h-full w-full items-center justify-center bg-[#070b14]">
        <div className="h-24 w-24 rounded-full border border-sky-400/10 bg-sky-400/[0.02]" />
      </div>
    );
  }

  const pageFilter = buildPageFilter(readingTheme, displaySettings);
  const cropTransform = displaySettings.trimMargins ? buildCropTransform(cropBounds) : undefined;
  const hasTextLayer = annotationTool === 'none' && textSpans.length > 0;

  return (
    <div
      ref={surfaceRef}
      className={`group relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0a0f1c] ${
        hasTextLayer ? 'select-text' : 'select-none'
      } ${canTurn && annotationTool === 'none' ? 'cursor-pointer' : ''}`}
    >
      {/* Inner wrapper applies Smart Margin Auto-Crop uniformly to image, highlights & text layer */}
      <div
        style={{
          transform: cropTransform,
          transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative flex h-full w-full items-center justify-center"
      >
        {src ? (
          <img
            src={src}
            alt={`Page ${pageNumber}`}
            draggable={false}
            style={{ filter: pageFilter }}
            className="h-full w-full object-contain transition-[filter] duration-200"
          />
        ) : (
          <div className="flex flex-col items-center gap-3 text-slate-500">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-sky-400/20 border-t-sky-400" />
            <span className="tabular-nums text-xs">Rendering page {pageNumber}</span>
          </div>
        )}

        {/* Active Search Match Highlights */}
        {highlightRects.length > 0 && (
          <div className="pointer-events-none absolute inset-0 z-10">
            {highlightRects.map((rect, idx) => (
              <div
                key={idx}
                style={{
                  left: `${rect.x * 100}%`,
                  top: `${rect.y * 100}%`,
                  width: `${rect.w * 100}%`,
                  height: `${rect.h * 100}%`,
                }}
                className="absolute rounded-[2px] bg-amber-300/45 ring-1 ring-amber-300/90 shadow-[0_0_12px_rgba(251,191,36,0.55)]"
              />
            ))}
          </div>
        )}

        {/* Always-On Transparent Selectable PDF Text Layer (hold left-click & drag naturally) */}
        {hasTextLayer && (
          <div className="pdf-text-layer pointer-events-none absolute inset-0 z-20 overflow-hidden">
            {textSpans.map((span, idx) => {
              const fontSizePx = Math.max(6, span.h * surfaceSize.height * 0.88);
              const targetWidthPx = span.w * surfaceSize.width;
              const scaleX = computeSpanScaleX(span.str, fontSizePx, targetWidthPx);
              return (
                <span
                  key={idx}
                  onPointerDown={(e) => {
                    if (e.pointerType !== 'touch') e.stopPropagation();
                  }}
                  style={{
                    left: `${span.x * 100}%`,
                    top: `${span.y * 100}%`,
                    height: `${span.h * 100}%`,
                    fontSize: `${fontSizePx.toFixed(2)}px`,
                    lineHeight: 1,
                    transformOrigin: 'left top',
                    transform: `scaleX(${scaleX.toFixed(3)})`,
                  }}
                  className="pointer-events-auto absolute cursor-text whitespace-pre"
                >
                  {span.str}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {loading && src && (
        <div className="pointer-events-none absolute top-3 right-3 z-20 h-2 w-2 animate-pulse rounded-full bg-sky-400" />
      )}

      {/* Spine crease shadow */}
      {side === 'left' && (
        <div className="spine-shadow-left pointer-events-none absolute inset-y-0 right-0 z-10 w-16" />
      )}
      {side === 'right' && (
        <div className="spine-shadow-right pointer-events-none absolute inset-y-0 left-0 z-10 w-16" />
      )}

      {/* Subtle corner-curl affordance on outer bottom corners */}
      {canTurn && annotationTool === 'none' && side === 'right' && (
        <div className="corner-curl-hint-right pointer-events-none absolute right-0 bottom-0 z-10 h-14 w-14 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
      )}
      {canTurn && annotationTool === 'none' && side === 'left' && (
        <div className="corner-curl-hint-left pointer-events-none absolute bottom-0 left-0 z-10 h-14 w-14 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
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
  displaySettings,
  pinnedPage,
  zoom,
  isFullscreen,
  searchHighlightQuery,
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
  onZoomChange,
  onClearSearchHighlight,
  onUnpinPage,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onAddStroke,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 1100, height: 720 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [curl, setCurl] = useState<CornerCurlState | null>(null);
  const [debouncedZoom, setDebouncedZoom] = useState(zoom);
  const [rulerY, setRulerY] = useState(0.45);

  const panRef = useRef(pan);
  panRef.current = pan;

  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const touchStateRef = useRef<{
    mode: 'none' | 'pinch' | 'pan' | 'swipe';
    startDist: number;
    startZoom: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  }>({
    mode: 'none',
    startDist: 0,
    startZoom: 1,
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
    moved: false,
  });

  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const isSplitPinned = pinnedPage !== null;
  const effectiveTwoPane = isSplitPinned || viewMode === 'spread';

  // Debounce high-res re-rendering slightly while zooming so pinch/wheel zoom stays fluid
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedZoom(zoom), 120);
    return () => window.clearTimeout(t);
  }, [zoom]);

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

  // Maximize page dimensions in single-page view and fullscreen mode for large, crisp text
  const padX = !effectiveTwoPane
    ? isFullscreen
      ? 0
      : 8
    : isFullscreen
    ? 8
    : 96;
  const padY = !effectiveTwoPane
    ? isFullscreen
      ? 0
      : 8
    : isFullscreen
    ? 8
    : 24;

  const availW = Math.max(200, stageSize.width - padX);
  const availH = Math.max(240, stageSize.height - padY);
  const aspect = Math.max(0.45, Math.min(1.6, book.aspectRatio || 0.72));

  let pageW: number;
  let pageH: number;

  if (effectiveTwoPane) {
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

  const totalBookW = effectiveTwoPane ? pageW * 2 : pageW;

  const clampPan = useCallback(
    (x: number, y: number, currentZoom: number) => {
      if (currentZoom <= 1) return { x: 0, y: 0 };
      const scaledW = totalBookW * currentZoom;
      const scaledH = pageH * currentZoom;
      const maxPanX = Math.max(0, (scaledW - stageSize.width) / 2 + 80);
      const maxPanY = Math.max(0, (scaledH - stageSize.height) / 2 + 80);
      return {
        x: Math.max(-maxPanX, Math.min(maxPanX, x)),
        y: Math.max(-maxPanY, Math.min(maxPanY, y)),
      };
    },
    [totalBookW, pageH, stageSize.width, stageSize.height]
  );

  useEffect(() => {
    if (zoom <= 1) {
      setPan({ x: 0, y: 0 });
    } else {
      setPan((prev) => clampPan(prev.x, prev.y, zoom));
    }
  }, [zoom, clampPan]);

  // Keep persistent zoom across pages, and snap vertical pan to the TOP of each newly turned page
  useEffect(() => {
    if (zoom <= 1) {
      setPan({ x: 0, y: 0 });
    } else {
      const topY = Math.max(0, (pageH * zoom - stageSize.height) / 2);
      setPan(clampPan(0, topY, zoom));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage]);

  const renderTargetWidth = Math.round(Math.max(900, pageW) * Math.max(1, debouncedZoom));

  // Background prefetch adjacent spreads
  useEffect(() => {
    const pagesToPrefetch: number[] = [];
    const step = viewMode === 'spread' && !isSplitPinned ? 2 : 1;
    for (let offset = 1; offset <= 2; offset++) {
      const fwd = currentPage + offset * step;
      const bwd = currentPage - offset * step;
      if (fwd <= book.pageCount) pagesToPrefetch.push(fwd);
      if (fwd + 1 <= book.pageCount && step === 2) pagesToPrefetch.push(fwd + 1);
      if (bwd >= 1) pagesToPrefetch.push(bwd);
      if (bwd - 1 >= 1 && step === 2) pagesToPrefetch.push(bwd - 1);
    }

    const timer = window.setTimeout(() => {
      pagesToPrefetch.slice(0, 4).forEach((p) => {
        book.renderPage(p, Math.max(900, pageW)).catch(() => {});
      });
    }, 160);

    return () => window.clearTimeout(timer);
  }, [book, currentPage, pageW, viewMode, isSplitPinned]);

  const canGoPrev = currentPage > 1;
  const canGoNext =
    isSplitPinned || viewMode === 'single'
      ? currentPage < book.pageCount
      : (spread.right ?? spread.left ?? 1) < book.pageCount;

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

  // Track mouse/pointer Y for the Reading Focus Ruler
  const updateRulerFromClientY = useCallback((clientY: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = (clientY - rect.top) / rect.height;
    setRulerY(Math.max(0.08, Math.min(0.92, ratio)));
  }, []);

  // Native non-passive wheel listener for smooth trackpad pan & pinch/Ctrl+wheel zoom
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = -e.deltaY * 0.004;
        const nextZoom = Math.max(1, Math.min(3.5, Number((zoom + delta).toFixed(2))));
        onZoomChange(nextZoom);
        return;
      }

      if (zoom > 1) {
        e.preventDefault();
        setPan((prev) => clampPan(prev.x - e.deltaX, prev.y - e.deltaY, zoom));
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [zoom, clampPan, onZoomChange]);

  // Native non-passive multi-touch handler for mobile pinch-to-zoom, 1-finger pan, swipe, and double-tap
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (annotationTool !== 'none') return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, textarea, input')) return;

      if (displaySettings.readingRuler && e.touches.length === 1) {
        updateRulerFromClientY(e.touches[0].clientY);
      }

      if (e.touches.length === 2) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        touchStateRef.current = {
          mode: 'pinch',
          startDist: Math.max(10, dist),
          startZoom: zoom,
          startX: 0,
          startY: 0,
          origPanX: panRef.current.x,
          origPanY: panRef.current.y,
          moved: true,
        };
        setIsPanning(true);
        lastTapRef.current = null;
        return;
      }

      if (e.touches.length === 1) {
        const t = e.touches[0];
        if (zoom > 1) {
          touchStateRef.current = {
            mode: 'pan',
            startDist: 0,
            startZoom: zoom,
            startX: t.clientX,
            startY: t.clientY,
            origPanX: panRef.current.x,
            origPanY: panRef.current.y,
            moved: false,
          };
          setIsPanning(true);
        } else {
          touchStateRef.current = {
            mode: 'swipe',
            startDist: 0,
            startZoom: zoom,
            startX: t.clientX,
            startY: t.clientY,
            origPanX: 0,
            origPanY: 0,
            moved: false,
          };
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const ts = touchStateRef.current;
      if (ts.mode === 'none') return;

      if (displaySettings.readingRuler && e.touches.length === 1) {
        updateRulerFromClientY(e.touches[0].clientY);
      }

      if (ts.mode === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const scaleFactor = dist / ts.startDist;
        const nextZoom = Math.max(1, Math.min(3.5, Number((ts.startZoom * scaleFactor).toFixed(2))));
        onZoomChange(nextZoom);
        return;
      }

      if (ts.mode === 'pan' && e.touches.length === 1) {
        e.preventDefault();
        const t = e.touches[0];
        const dx = t.clientX - ts.startX;
        const dy = t.clientY - ts.startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          ts.moved = true;
        }
        setPan(clampPan(ts.origPanX + dx, ts.origPanY + dy, zoom));
        return;
      }

      if (ts.mode === 'swipe' && e.touches.length === 1) {
        const t = e.touches[0];
        const dx = t.clientX - ts.startX;
        const dy = t.clientY - ts.startY;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
          ts.moved = true;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const ts = touchStateRef.current;

      if (ts.mode === 'pinch') {
        if (e.touches.length < 2) {
          ts.mode = 'none';
          setIsPanning(false);
        }
        return;
      }

      if (e.touches.length > 0) return;

      const changed = e.changedTouches[0];
      setIsPanning(false);

      if (ts.mode === 'swipe' && changed) {
        const dx = changed.clientX - ts.startX;
        const dy = changed.clientY - ts.startY;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx < 0 && canGoNext) onNext();
          if (dx > 0 && canGoPrev) onPrev();
          ts.mode = 'none';
          lastTapRef.current = null;
          return;
        }
      }

      if (!ts.moved && changed && (ts.mode === 'pan' || ts.mode === 'swipe')) {
        const now = Date.now();
        const prevTap = lastTapRef.current;
        if (
          prevTap &&
          now - prevTap.time < 280 &&
          Math.hypot(changed.clientX - prevTap.x, changed.clientY - prevTap.y) < 36
        ) {
          lastTapRef.current = null;
          onZoomChange(zoom > 1 ? 1 : 2);
        } else {
          lastTapRef.current = { time: now, x: changed.clientX, y: changed.clientY };
        }
      }

      ts.mode = 'none';
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: false });
    el.addEventListener('touchcancel', onTouchEnd, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [
    zoom,
    annotationTool,
    displaySettings.readingRuler,
    canGoNext,
    canGoPrev,
    clampPan,
    updateRulerFromClientY,
    onNext,
    onPrev,
    onZoomChange,
  ]);

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (zoom <= 1 || annotationTool !== 'none') return;
    if ((e.target as HTMLElement).closest('button, textarea, input')) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    panDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    if (displaySettings.readingRuler) {
      updateRulerFromClientY(e.clientY);
    }

    if (e.pointerType === 'touch') return;

    if (panDragRef.current) {
      const nextX = panDragRef.current.origX + (e.clientX - panDragRef.current.startX);
      const nextY = panDragRef.current.origY + (e.clientY - panDragRef.current.startY);
      setPan(clampPan(nextX, nextY, zoom));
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
      if (direction === 'next' && canGoNext) onNext();
      if (direction === 'prev' && canGoPrev) onPrev();
      return;
    }

    if (progress >= 0.24) {
      if (direction === 'next' && canGoNext) onNext();
      if (direction === 'prev' && canGoPrev) onPrev();
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;

    if (panDragRef.current) {
      try {
        e.currentTarget.releasePointerCapture(panDragRef.current.pointerId);
      } catch {
        // ignore
      }
      panDragRef.current = null;
      setIsPanning(false);
    }
    finishCurl();
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (annotationTool !== 'none') return;
    if ((e.target as HTMLElement).closest('button, textarea, input, .pdf-text-layer')) return;
    onZoomChange(zoom > 1 ? 1 : 2);
  };

  const startPageCurl = (direction: 'next' | 'prev', e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (zoom > 1 || annotationTool !== 'none' || isSplitPinned) return;
    if (direction === 'next' && !canGoNext) return;
    if (direction === 'prev' && !canGoPrev) return;
    e.stopPropagation();
    setCurl({ direction, progress: 0, startX: e.clientX, moved: false });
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
      onDoubleClick={handleDoubleClick}
      className={`book-perspective relative flex h-full w-full items-center justify-center overflow-hidden touch-none ${
        zoom > 1 && annotationTool === 'none'
          ? isPanning
            ? 'cursor-grabbing'
            : 'cursor-grab'
          : ''
      }`}
    >
      {/* Active Search Highlight Pill */}
      {searchHighlightQuery && (
        <div className="glass-hud absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/40 bg-slate-950/85 px-3 py-1 text-xs text-amber-200">
          <Search className="h-3.5 w-3.5 text-amber-300" />
          <span className="max-w-44 truncate">
            Highlighting &ldquo;{searchHighlightQuery}&rdquo;
          </span>
          <button
            type="button"
            onClick={onClearSearchHighlight}
            aria-label="Clear search highlight"
            className="flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-amber-300 hover:bg-amber-400/20"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Subtle Pan Hint Pill when zoomed in */}
      {!isFullscreen &&
        !searchHighlightQuery &&
        zoom > 1 &&
        annotationTool === 'none' && (
          <div className="glass-hud pointer-events-none absolute top-3 left-1/2 z-30 hidden -translate-x-1/2 items-center gap-2 rounded-full border border-sky-400/30 px-3 py-1 text-xs text-sky-200 sm:flex">
            <Move className="h-3.5 w-3.5 text-sky-300" />
            <span>Drag or scroll to move around · Double-click to reset</span>
          </div>
        )}

      {/* Side Quick-Flip Buttons (Desktop only; hidden in fullscreen) */}
      {!isFullscreen && (
        <>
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
        </>
      )}

      {/* Reading Focus Ruler Overlay */}
      {displaySettings.readingRuler && (
        <div className="pointer-events-none absolute inset-0 z-25">
          <div
            style={{ height: `max(0px, calc(${rulerY * 100}% - 44px))` }}
            className="absolute top-0 left-0 right-0 bg-slate-950/55 transition-[height] duration-75"
          />
          <div
            style={{ top: `calc(${rulerY * 100}% - 44px)`, height: '88px' }}
            className="absolute left-0 right-0 border-y border-sky-400/45 bg-transparent shadow-[0_0_24px_rgba(56,189,248,0.12)] transition-[top] duration-75"
          />
          <div
            style={{ top: `calc(${rulerY * 100}% + 44px)` }}
            className="absolute right-0 bottom-0 left-0 bg-slate-950/55 transition-[top] duration-75"
          />
        </div>
      )}

      {/* Scaled & Panned 3D Book Container */}
      <div
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transition: isPanning
            ? 'none'
            : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative flex items-center justify-center"
      >
        {isSplitPinned ? (
          /* Pinned Reference Split-View: Left = Pinned Page, Right = Active Reading Page */
          <div
            style={{ width: pageW * 2, height: pageH }}
            className="book-shell relative flex rounded-md bg-[#070b14]"
          >
            <div
              style={{ width: pageW, height: pageH }}
              className="relative overflow-hidden rounded-l-md border-r border-sky-400/35"
            >
              <PageSurface
                book={book}
                pageNumber={pinnedPage}
                targetWidth={renderTargetWidth}
                readingTheme={readingTheme}
                displaySettings={displaySettings}
                side="left"
                searchHighlightQuery={searchHighlightQuery}
                annotationTool={annotationTool}
                activeColor={activeColor}
                notes={notesFor(pinnedPage)}
                strokes={strokesFor(pinnedPage)}
                onAddNote={onAddNote}
                onUpdateNote={onUpdateNote}
                onDeleteNote={onDeleteNote}
                onAddStroke={onAddStroke}
              />
              <div className="glass-hud absolute top-2.5 left-2.5 z-30 flex items-center gap-1.5 rounded-full border border-sky-400/45 bg-slate-950/85 px-2.5 py-1 text-[11px] font-medium text-sky-200">
                <Pin className="h-3 w-3 text-sky-400" />
                <span className="tabular-nums">Pinned · p. {pinnedPage}</span>
                <button
                  type="button"
                  onClick={onUnpinPage}
                  aria-label="Unpin reference page"
                  className="ml-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-sky-300 hover:bg-sky-400/20"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div
              style={{ width: pageW, height: pageH }}
              className="relative overflow-hidden rounded-r-md"
            >
              <PageSurface
                book={book}
                pageNumber={currentPage}
                targetWidth={renderTargetWidth}
                readingTheme={readingTheme}
                displaySettings={displaySettings}
                side="right"
                searchHighlightQuery={searchHighlightQuery}
                annotationTool={annotationTool}
                activeColor={activeColor}
                notes={notesFor(currentPage)}
                strokes={strokesFor(currentPage)}
                onAddNote={onAddNote}
                onUpdateNote={onUpdateNote}
                onDeleteNote={onDeleteNote}
                onAddStroke={onAddStroke}
              />
              <div className="glass-hud tabular-nums pointer-events-none absolute top-2.5 right-2.5 z-30 rounded-full border border-slate-700/80 bg-slate-950/75 px-2.5 py-1 text-[11px] text-slate-300">
                Reading · p. {currentPage}
              </div>
            </div>
          </div>
        ) : viewMode === 'spread' ? (
          <div
            style={{ width: pageW * 2, height: pageH }}
            className="book-shell relative flex rounded-md bg-[#070b14]"
          >
            {/* Left Page */}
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
                displaySettings={displaySettings}
                side="left"
                canTurn={canGoPrev && zoom <= 1}
                searchHighlightQuery={searchHighlightQuery}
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

            {/* Right Page */}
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
                displaySettings={displaySettings}
                side="right"
                canTurn={canGoNext && zoom <= 1}
                searchHighlightQuery={searchHighlightQuery}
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
                    displaySettings={displaySettings}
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
                    displaySettings={displaySettings}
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
                    displaySettings={displaySettings}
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
                    displaySettings={displaySettings}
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
                    displaySettings={displaySettings}
                    side="right"
                  />
                </div>
                <div className="flip-leaf-face flip-leaf-back absolute inset-0 overflow-hidden rounded-l-md border border-sky-400/25 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={spread.left}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    displaySettings={displaySettings}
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
                    displaySettings={displaySettings}
                    side="left"
                  />
                </div>
                <div className="flip-leaf-face flip-leaf-back absolute inset-0 overflow-hidden rounded-r-md border border-sky-400/25 bg-[#0a0f1c] shadow-2xl">
                  <PageSurface
                    book={book}
                    pageNumber={spread.right}
                    targetWidth={renderTargetWidth}
                    readingTheme={readingTheme}
                    displaySettings={displaySettings}
                    side="right"
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Single-page mode: edge-to-edge maximum readability */
          <div
            style={{ width: pageW, height: pageH }}
            className={`book-shell relative overflow-hidden bg-[#0a0f1c] ${
              isFullscreen ? 'rounded-none' : 'page-stack-right rounded-md'
            }`}
          >
            <PageSurface
              book={book}
              pageNumber={currentPage}
              targetWidth={renderTargetWidth}
              readingTheme={readingTheme}
              displaySettings={displaySettings}
              side="single"
              searchHighlightQuery={searchHighlightQuery}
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
                className={`pointer-events-none absolute inset-0 z-20 overflow-hidden border border-sky-400/25 bg-[#0a0f1c] ${
                  isFullscreen ? 'rounded-none' : 'rounded-md'
                } ${
                  flipDirection === 'next' ? 'animate-flip-single-next' : 'animate-flip-single-prev'
                }`}
              >
                <PageSurface
                  book={book}
                  pageNumber={prevSpread.left}
                  targetWidth={renderTargetWidth}
                  readingTheme={readingTheme}
                  displaySettings={displaySettings}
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
