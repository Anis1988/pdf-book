import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Columns2,
  FolderOpen,
  Grid2x2,
  Highlighter,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  Search,
  Square,
  StickyNote,
  Sun,
  Sunset,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AnnotationTool,
  BookDocument,
  HighlightColor,
  ReadingTheme,
  ViewMode,
} from '../types/book';

interface ControlHudProps {
  book: BookDocument;
  currentPage: number;
  viewMode: ViewMode;
  readingTheme: ReadingTheme;
  annotationTool: AnnotationTool;
  activeColor: HighlightColor;
  canUndoStroke: boolean;
  zoom: number;
  soundEnabled: boolean;
  isFullscreen: boolean;
  isBookmarked: boolean;
  notesCount: number;
  driveSyncStatus: 'off' | 'syncing' | 'synced';
  onJumpToPage: (page: number) => void;
  onNext: () => void;
  onPrev: () => void;
  onToggleViewMode: (mode: ViewMode) => void;
  onThemeChange: (theme: ReadingTheme) => void;
  onAnnotationToolChange: (tool: AnnotationTool) => void;
  onActiveColorChange: (color: HighlightColor) => void;
  onUndoStroke: () => void;
  onZoomChange: (nextZoom: number) => void;
  onToggleSound: () => void;
  onToggleFullscreen: () => void;
  onToggleBookmark: () => void;
  onOpenSidebar: (tab: 'outline' | 'bookmarks' | 'notes' | 'search') => void;
  onOpenThumbnails: () => void;
  onCloseBook: () => void;
}

const COLOR_DOTS: Array<{ id: HighlightColor; bg: string; label: string }> = [
  { id: 'cyan', bg: 'bg-sky-400', label: 'Cyan' },
  { id: 'amber', bg: 'bg-amber-400', label: 'Amber' },
  { id: 'rose', bg: 'bg-rose-400', label: 'Rose' },
];

export const ControlHud: React.FC<ControlHudProps> = ({
  book,
  currentPage,
  viewMode,
  readingTheme,
  annotationTool,
  activeColor,
  canUndoStroke,
  zoom,
  soundEnabled,
  isFullscreen,
  isBookmarked,
  notesCount,
  driveSyncStatus,
  onJumpToPage,
  onNext,
  onPrev,
  onToggleViewMode,
  onThemeChange,
  onAnnotationToolChange,
  onActiveColorChange,
  onUndoStroke,
  onZoomChange,
  onToggleSound,
  onToggleFullscreen,
  onToggleBookmark,
  onOpenSidebar,
  onOpenThumbnails,
  onCloseBook,
}) => {
  const [scrubValue, setScrubValue] = useState(currentPage);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isEditingPage, setIsEditingPage] = useState(false);
  const [pageInput, setPageInput] = useState(String(currentPage));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isScrubbing) {
      setScrubValue(currentPage);
    }
    if (!isEditingPage) {
      setPageInput(String(currentPage));
    }
  }, [currentPage, isScrubbing, isEditingPage]);

  useEffect(() => {
    if (isEditingPage) {
      inputRef.current?.select();
    }
  }, [isEditingPage]);

  const progressPct =
    book.pageCount > 1 ? ((scrubValue - 1) / (book.pageCount - 1)) * 100 : 100;

  const commitPageInput = () => {
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(1, Math.min(book.pageCount, parsed));
      onJumpToPage(clamped);
    }
    setIsEditingPage(false);
  };

  return (
    <>
      {/* Top Floating Bar */}
      <header className="pointer-events-none fixed top-0 left-0 right-0 z-30 flex flex-col gap-2 px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="glass-hud pointer-events-auto flex min-w-0 items-center gap-2 rounded-xl px-2.5 py-1.5">
            <button
              type="button"
              onClick={onCloseBook}
              title="Back to local shelf"
              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-slate-200 transition-colors duration-150 hover:bg-white/5 hover:text-sky-300"
            >
              <BookOpen className="h-4 w-4 shrink-0 text-sky-400" />
              <span className="font-display hidden font-bold tracking-tight sm:inline">
                AetherFolio
              </span>
            </button>

            <div className="h-4 w-px bg-slate-700/80" />

            <h1 className="truncate px-1 text-sm font-medium text-slate-200" title={book.title}>
              {book.title}
            </h1>

            {driveSyncStatus !== 'off' && (
              <span
                title={
                  driveSyncStatus === 'syncing'
                    ? 'Syncing reading progress & notes to Google Drive...'
                    : 'Synced with Google Drive across devices'
                }
                className={`ml-1 flex shrink-0 items-center ${
                  driveSyncStatus === 'syncing'
                    ? 'animate-pulse text-sky-400'
                    : 'text-emerald-400'
                }`}
              >
                <Cloud className="h-3.5 w-3.5" />
              </span>
            )}
          </div>

          <div className="glass-hud pointer-events-auto flex items-center gap-1 rounded-xl px-2 py-1.5">
            <button
              type="button"
              onClick={() => onOpenSidebar('outline')}
              title="Chapters, bookmarks & notes"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300"
            >
              <PanelLeft className="h-4 w-4" />
            </button>

            {book.search && (
              <button
                type="button"
                onClick={() => onOpenSidebar('search')}
                title="Search in book"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300"
              >
                <Search className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenThumbnails}
              title="All pages grid"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300"
            >
              <Grid2x2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onToggleBookmark}
              title={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
              className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 hover:bg-white/8 ${
                isBookmarked ? 'text-sky-400' : 'text-slate-300 hover:text-sky-300'
              }`}
            >
              <Bookmark className="h-4 w-4" fill={isBookmarked ? 'currentColor' : 'none'} />
            </button>

            <div className="mx-1 h-4 w-px bg-slate-700/80" />

            {/* Annotation Mode Toggles */}
            <button
              type="button"
              onClick={() =>
                onAnnotationToolChange(annotationTool === 'note' ? 'none' : 'note')
              }
              title="Pin sticky note on page"
              className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 ${
                annotationTool === 'note'
                  ? 'bg-sky-400/25 text-sky-300'
                  : 'text-slate-300 hover:bg-white/8 hover:text-sky-300'
              }`}
            >
              <StickyNote className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                onAnnotationToolChange(annotationTool === 'highlight' ? 'none' : 'highlight')
              }
              title="Highlight on page"
              className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 ${
                annotationTool === 'highlight'
                  ? 'bg-sky-400/25 text-sky-300'
                  : 'text-slate-300 hover:bg-white/8 hover:text-sky-300'
              }`}
            >
              <Highlighter className="h-4 w-4" />
            </button>

            <div className="mx-1 hidden h-4 w-px bg-slate-700/80 md:block" />

            {/* Smart Night-Paper Theme Segmented Control */}
            <div
              role="group"
              aria-label="Reading theme"
              className="hidden items-center rounded-lg bg-slate-900/80 p-0.5 md:flex"
            >
              <button
                type="button"
                onClick={() => onThemeChange('original')}
                title="Original page colors"
                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 ${
                  readingTheme === 'original'
                    ? 'bg-sky-400/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onThemeChange('night')}
                title="Smart Night-Paper (OLED dark ink)"
                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 ${
                  readingTheme === 'night'
                    ? 'bg-sky-400/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onThemeChange('amber')}
                title="Warm Amber eye-saver"
                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 ${
                  readingTheme === 'amber'
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sunset className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Segmented Spread / Single Mode Toggle */}
            <div
              role="group"
              aria-label="Page layout"
              className="hidden items-center rounded-lg bg-slate-900/80 p-0.5 sm:flex"
            >
              <button
                type="button"
                onClick={() => onToggleViewMode('spread')}
                title="Double-page book spread"
                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 ${
                  viewMode === 'spread'
                    ? 'bg-sky-400/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onToggleViewMode('single')}
                title="Single-page view"
                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 ${
                  viewMode === 'single'
                    ? 'bg-sky-400/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Square className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleSound}
              title={soundEnabled ? 'Mute page-flip audio' : 'Enable page-flip audio'}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen reading'}
              className="hidden h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 sm:flex"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onCloseBook}
              title="Open shelf / new file"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300"
            >
              <FolderOpen className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Active Annotation Sub-Bar */}
        {annotationTool !== 'none' && (
          <div className="flex justify-center">
            <div className="glass-hud pointer-events-auto flex items-center gap-3 rounded-xl border border-sky-400/35 px-3.5 py-1.5 text-xs text-slate-200">
              <span className="font-medium text-sky-300">
                {annotationTool === 'note'
                  ? 'Click anywhere on a page to pin a note'
                  : 'Drag across a page to highlight'}
              </span>

              <div className="h-3.5 w-px bg-slate-700" />

              <div className="flex items-center gap-1.5">
                {COLOR_DOTS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`${c.label} color`}
                    onClick={() => onActiveColorChange(c.id)}
                    className={`h-4 w-4 cursor-pointer rounded-full ${c.bg} transition-transform duration-150 ${
                      activeColor === c.id ? 'scale-125 ring-2 ring-white' : 'opacity-65 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>

              {annotationTool === 'highlight' && (
                <button
                  type="button"
                  onClick={onUndoStroke}
                  disabled={!canUndoStroke}
                  className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-slate-300 hover:bg-white/10 disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenSidebar('notes')}
                className="cursor-pointer rounded-md px-2 py-0.5 text-sky-300 hover:bg-sky-400/15"
              >
                All notes ({notesCount})
              </button>

              <button
                type="button"
                onClick={() => onAnnotationToolChange('none')}
                className="cursor-pointer rounded-md bg-slate-800 px-2 py-0.5 text-slate-200 hover:bg-slate-700"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Bottom Floating Quantum Scrubber Dock */}
      <footer className="pointer-events-none fixed bottom-0 left-0 right-0 z-30 flex justify-center px-4 pb-4">
        <div className="glass-hud pointer-events-auto flex w-full max-w-3xl items-center gap-3 rounded-2xl px-4 py-2.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              disabled={currentPage <= 1}
              aria-label="Previous page"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={currentPage >= book.pageCount}
              aria-label="Next page"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 text-sm">
            {isEditingPage ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitPageInput();
                }}
              >
                <input
                  ref={inputRef}
                  type="number"
                  min={1}
                  max={book.pageCount}
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  onBlur={commitPageInput}
                  className="tabular-nums w-16 rounded-md border border-sky-400/60 bg-slate-900 px-2 py-0.5 text-center text-sm text-white focus:outline-none"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingPage(true)}
                title="Click to jump to any page"
                className="tabular-nums cursor-pointer rounded-md px-2 py-0.5 font-medium text-sky-300 transition-colors duration-150 hover:bg-sky-400/15"
              >
                {scrubValue.toLocaleString()}
              </button>
            )}
            <span className="tabular-nums text-slate-400">
              / {book.pageCount.toLocaleString()}
            </span>
          </div>

          <div className="relative flex flex-1 items-center">
            {isScrubbing && (
              <div
                style={{ left: `${Math.min(94, Math.max(6, progressPct))}%` }}
                className="glass-hud tabular-nums pointer-events-none absolute -top-11 -translate-x-1/2 rounded-lg border border-sky-400/40 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-sky-200"
              >
                Page {scrubValue.toLocaleString()}
              </div>
            )}

            <div className="relative flex w-full items-center">
              <div
                style={{ width: `${progressPct}%` }}
                className="pointer-events-none absolute left-0 h-1 rounded-full bg-gradient-to-r from-sky-500 to-cyan-300"
              />
              <input
                type="range"
                aria-label="Scrub pages"
                min={1}
                max={Math.max(1, book.pageCount)}
                value={scrubValue}
                onChange={(e) => {
                  const val = Number.parseInt(e.target.value, 10);
                  setScrubValue(val);
                  setIsScrubbing(true);
                }}
                onMouseUp={() => {
                  setIsScrubbing(false);
                  onJumpToPage(scrubValue);
                }}
                onTouchEnd={() => {
                  setIsScrubbing(false);
                  onJumpToPage(scrubValue);
                }}
                onKeyUp={() => {
                  setIsScrubbing(false);
                  onJumpToPage(scrubValue);
                }}
                className="quantum-scrubber relative z-10 w-full"
              />
            </div>
          </div>

          <div className="hidden items-center gap-1 border-l border-slate-700/70 pl-3 sm:flex">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(1, Number((zoom - 0.25).toFixed(2))))}
              disabled={zoom <= 1}
              title="Zoom out"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 disabled:opacity-30"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onZoomChange(1)}
              title="Reset zoom"
              className="tabular-nums w-11 cursor-pointer rounded-md py-0.5 text-center text-xs font-medium text-slate-300 hover:bg-white/8"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(3.5, Number((zoom + 0.25).toFixed(2))))}
              disabled={zoom >= 3.5}
              title="Zoom in"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 disabled:opacity-30"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </footer>
    </>
  );
};
