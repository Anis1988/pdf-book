import React, { useCallback, useEffect, useState } from 'react';
import { BookStage, getSpreadPages } from './components/BookStage';
import { ControlHud } from './components/ControlHud';
import { DropPortal } from './components/DropPortal';
import { SidebarDrawer } from './components/SidebarDrawer';
import { ThumbnailGridModal } from './components/ThumbnailGridModal';
import { createDemoBook, openBookFromFiles } from './lib/documentEngine';
import { playFlipSound } from './lib/soundFx';
import {
  loadBookmarks,
  loadReadingProgress,
  saveBookmarks,
  saveReadingProgress,
} from './lib/storage';
import type { BookDocument, BookmarkItem, ViewMode } from './types/book';

export function App() {
  const [book, setBook] = useState<BookDocument | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 860 ? 'single' : 'spread'
  );
  const [zoom, setZoom] = useState(1);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'outline' | 'bookmarks' | 'search'>('outline');
  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);

  // 3D page-flip animation state
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [flipKey, setFlipKey] = useState(0);
  const [prevSpread, setPrevSpread] = useState<{ left: number | null; right: number | null } | null>(
    null
  );

  // Clean up previous book resources on unmount or replacement
  useEffect(() => {
    return () => {
      book?.destroy();
    };
  }, [book]);

  // Keep fullscreen state in sync with browser API
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const activateBook = useCallback((nextBook: BookDocument) => {
    setBook((prev) => {
      prev?.destroy();
      return nextBook;
    });
    const savedPage = Math.min(nextBook.pageCount, loadReadingProgress(nextBook.id));
    setCurrentPage(savedPage);
    setBookmarks(loadBookmarks(nextBook.id));
    setZoom(1);
    setFlipDirection(null);
    setPrevSpread(null);
    setSidebarOpen(false);
    setThumbnailsOpen(false);
    setError(null);
  }, []);

  const handleFilesSelected = useCallback(
    async (files: File[]) => {
      setIsLoading(true);
      setError(null);
      try {
        const opened = await openBookFromFiles(files);
        activateBook(opened);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to open the selected file.');
      } finally {
        setIsLoading(false);
      }
    },
    [activateBook]
  );

  const handleLaunchDemo = useCallback(() => {
    setIsLoading(true);
    setError(null);
    try {
      const demo = createDemoBook(1200);
      activateBook(demo);
    } finally {
      setIsLoading(false);
    }
  }, [activateBook]);

  const jumpToPage = useCallback(
    (target: number) => {
      if (!book) return;
      const clamped = Math.max(1, Math.min(book.pageCount, target));
      setFlipDirection(null);
      setPrevSpread(null);
      setCurrentPage(clamped);
      saveReadingProgress(book.id, clamped);
    },
    [book]
  );

  const handleNext = useCallback(() => {
    if (!book) return;
    const currentSpread = getSpreadPages(currentPage, book.pageCount, viewMode);
    let nextPage: number;
    if (viewMode === 'single') {
      if (currentPage >= book.pageCount) return;
      nextPage = currentPage + 1;
    } else {
      const rightmost = currentSpread.right ?? currentSpread.left ?? 1;
      if (rightmost >= book.pageCount) return;
      nextPage = rightmost + 1;
    }

    setPrevSpread(currentSpread);
    setFlipDirection('next');
    setFlipKey((k) => k + 1);
    setCurrentPage(nextPage);
    saveReadingProgress(book.id, nextPage);
    if (soundEnabled) playFlipSound('next');
  }, [book, currentPage, viewMode, soundEnabled]);

  const handlePrev = useCallback(() => {
    if (!book || currentPage <= 1) return;
    const currentSpread = getSpreadPages(currentPage, book.pageCount, viewMode);
    let prevPage: number;
    if (viewMode === 'single') {
      prevPage = Math.max(1, currentPage - 1);
    } else {
      const leftmost = currentSpread.left ?? 1;
      prevPage = leftmost <= 2 ? 1 : Math.max(1, leftmost - 2);
    }

    setPrevSpread(currentSpread);
    setFlipDirection('prev');
    setFlipKey((k) => k + 1);
    setCurrentPage(prevPage);
    saveReadingProgress(book.id, prevPage);
    if (soundEnabled) playFlipSound('prev');
  }, [book, currentPage, viewMode, soundEnabled]);

  const handleToggleBookmark = useCallback(() => {
    if (!book) return;
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.page === currentPage);
      const updated = exists
        ? prev.filter((b) => b.page !== currentPage)
        : [...prev, { page: currentPage, label: `Page ${currentPage}`, createdAt: Date.now() }].sort(
            (a, b) => a.page - b.page
          );
      saveBookmarks(book.id, updated);
      return updated;
    });
  }, [book, currentPage]);

  const handleRemoveBookmark = useCallback(
    (page: number) => {
      if (!book) return;
      setBookmarks((prev) => {
        const updated = prev.filter((b) => b.page !== page);
        saveBookmarks(book.id, updated);
        return updated;
      });
    },
    [book]
  );

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // Global keyboard shortcuts when a book is open
  useEffect(() => {
    if (!book) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'Home') {
        e.preventDefault();
        jumpToPage(1);
      } else if (e.key === 'End') {
        e.preventDefault();
        jumpToPage(book.pageCount);
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
      } else if (e.key === 'Escape') {
        setSidebarOpen(false);
        setThumbnailsOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [book, handleNext, handlePrev, jumpToPage]);

  // Allow dropping a new file directly onto an open book
  const handleReaderDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      handleFilesSelected(files);
    }
  };

  if (!book) {
    return (
      <div className="aether-bg h-full w-full">
        <DropPortal
          onFilesSelected={handleFilesSelected}
          onLaunchDemo={handleLaunchDemo}
          isLoading={isLoading}
          error={error}
        />
      </div>
    );
  }

  const isBookmarked = bookmarks.some((b) => b.page === currentPage);

  return (
    <div
      className="aether-bg relative flex h-full w-full flex-col overflow-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleReaderDrop}
    >
      <div className="aether-grid pointer-events-none absolute inset-0 opacity-60" />

      <ControlHud
        book={book}
        currentPage={currentPage}
        viewMode={viewMode}
        zoom={zoom}
        soundEnabled={soundEnabled}
        isFullscreen={isFullscreen}
        isBookmarked={isBookmarked}
        onJumpToPage={jumpToPage}
        onNext={handleNext}
        onPrev={handlePrev}
        onToggleViewMode={setViewMode}
        onZoomChange={setZoom}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onToggleFullscreen={handleToggleFullscreen}
        onToggleBookmark={handleToggleBookmark}
        onOpenSidebar={(tab) => {
          setSidebarTab(tab);
          setSidebarOpen(true);
        }}
        onOpenThumbnails={() => setThumbnailsOpen(true)}
        onCloseBook={() => {
          book.destroy();
          setBook(null);
        }}
      />

      <main className="relative z-10 flex-1 pt-16 pb-20">
        <BookStage
          book={book}
          currentPage={currentPage}
          viewMode={viewMode}
          zoom={zoom}
          flipDirection={flipDirection}
          flipKey={flipKey}
          prevSpread={prevSpread}
          onNext={handleNext}
          onPrev={handlePrev}
          onFlipComplete={() => {
            setFlipDirection(null);
            setPrevSpread(null);
          }}
        />
      </main>

      <SidebarDrawer
        isOpen={sidebarOpen}
        activeTab={sidebarTab}
        book={book}
        currentPage={currentPage}
        bookmarks={bookmarks}
        onTabChange={setSidebarTab}
        onSelectPage={jumpToPage}
        onRemoveBookmark={handleRemoveBookmark}
        onClose={() => setSidebarOpen(false)}
      />

      <ThumbnailGridModal
        isOpen={thumbnailsOpen}
        book={book}
        currentPage={currentPage}
        onSelectPage={jumpToPage}
        onClose={() => setThumbnailsOpen(false)}
      />
    </div>
  );
}

export default App;
