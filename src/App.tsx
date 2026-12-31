import React, { useCallback, useEffect, useState } from 'react';
import { BookStage, getSpreadPages } from './components/BookStage';
import { ControlHud } from './components/ControlHud';
import { DropPortal } from './components/DropPortal';
import { SidebarDrawer } from './components/SidebarDrawer';
import { ThumbnailGridModal } from './components/ThumbnailGridModal';
import { createDemoBook, openBookFromFiles } from './lib/documentEngine';
import {
  deleteLibraryEntry,
  listLibraryEntries,
  saveLibraryEntry,
  updateLibraryProgress,
  urlToCoverDataUrl,
} from './lib/libraryDb';
import { playFlipSound } from './lib/soundFx';
import {
  exportBookNotesMarkdown,
  loadBookmarks,
  loadNotes,
  loadReadingProgress,
  loadReadingTheme,
  loadStrokes,
  saveBookmarks,
  saveNotes,
  saveReadingProgress,
  saveReadingTheme,
  saveStrokes,
} from './lib/storage';
import type {
  AnnotationTool,
  BookDocument,
  BookmarkItem,
  HighlightColor,
  LibraryEntry,
  PageNote,
  PageStroke,
  ReadingTheme,
  ViewMode,
} from './types/book';

export function App() {
  const [book, setBook] = useState<BookDocument | null>(null);
  const [library, setLibrary] = useState<LibraryEntry[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 860 ? 'single' : 'spread'
  );
  const [readingTheme, setReadingTheme] = useState<ReadingTheme>(() => loadReadingTheme());
  const [zoom, setZoom] = useState(1);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [notes, setNotes] = useState<PageNote[]>([]);
  const [strokes, setStrokes] = useState<PageStroke[]>([]);
  const [annotationTool, setAnnotationTool] = useState<AnnotationTool>('none');
  const [activeColor, setActiveColor] = useState<HighlightColor>('cyan');

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'outline' | 'bookmarks' | 'notes' | 'search'>(
    'outline'
  );
  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);

  // 3D page-flip animation state
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [flipKey, setFlipKey] = useState(0);
  const [prevSpread, setPrevSpread] = useState<{ left: number | null; right: number | null } | null>(
    null
  );

  // Load IndexedDB local bookshelf on mount
  const refreshLibrary = useCallback(async () => {
    const entries = await listLibraryEntries();
    setLibrary(entries);
  }, []);

  useEffect(() => {
    refreshLibrary();
  }, [refreshLibrary]);

  // Clean up previous book resources on unmount or replacement
  useEffect(() => {
    return () => {
      book?.destroy();
    };
  }, [book]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const persistProgress = useCallback((docId: string, page: number) => {
    saveReadingProgress(docId, page);
    updateLibraryProgress(docId, page).catch(() => {});
  }, []);

  const activateBook = useCallback(
    (nextBook: BookDocument, sourceFiles?: File[]) => {
      setBook((prev) => {
        prev?.destroy();
        return nextBook;
      });
      const savedPage = Math.min(nextBook.pageCount, loadReadingProgress(nextBook.id));
      setCurrentPage(savedPage);
      setBookmarks(loadBookmarks(nextBook.id));
      setNotes(loadNotes(nextBook.id));
      setStrokes(loadStrokes(nextBook.id));
      setAnnotationTool('none');
      setZoom(1);
      setFlipDirection(null);
      setPrevSpread(null);
      setSidebarOpen(false);
      setThumbnailsOpen(false);
      setError(null);

      // Save to IndexedDB local bookshelf asynchronously with cover thumbnail
      nextBook
        .renderPage(1, 240)
        .then((url) => urlToCoverDataUrl(url))
        .catch(() => null)
        .then((coverDataUrl) =>
          saveLibraryEntry({
            id: nextBook.id,
            title: nextBook.title,
            sourceType: nextBook.sourceType,
            pageCount: nextBook.pageCount,
            lastPage: savedPage,
            coverDataUrl,
            updatedAt: Date.now(),
            files: sourceFiles,
          })
        )
        .then(() => refreshLibrary())
        .catch(() => {});
    },
    [refreshLibrary]
  );

  const handleFilesSelected = useCallback(
    async (files: File[]) => {
      setIsLoading(true);
      setError(null);
      try {
        const opened = await openBookFromFiles(files);
        activateBook(opened, files);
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

  const handleOpenLibraryEntry = useCallback(
    async (entry: LibraryEntry) => {
      if (entry.sourceType === 'demo') {
        handleLaunchDemo();
        return;
      }
      if (entry.files && entry.files.length > 0) {
        await handleFilesSelected(entry.files);
      }
    },
    [handleFilesSelected, handleLaunchDemo]
  );

  const handleDeleteLibraryEntry = useCallback(
    async (id: string) => {
      await deleteLibraryEntry(id);
      refreshLibrary();
    },
    [refreshLibrary]
  );

  const handleThemeChange = useCallback((nextTheme: ReadingTheme) => {
    setReadingTheme(nextTheme);
    saveReadingTheme(nextTheme);
  }, []);

  const jumpToPage = useCallback(
    (target: number) => {
      if (!book) return;
      const clamped = Math.max(1, Math.min(book.pageCount, target));
      setFlipDirection(null);
      setPrevSpread(null);
      setCurrentPage(clamped);
      persistProgress(book.id, clamped);
    },
    [book, persistProgress]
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
    persistProgress(book.id, nextPage);
    if (soundEnabled) playFlipSound('next');
  }, [book, currentPage, viewMode, soundEnabled, persistProgress]);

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
    persistProgress(book.id, prevPage);
    if (soundEnabled) playFlipSound('prev');
  }, [book, currentPage, viewMode, soundEnabled, persistProgress]);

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

  // Annotation handlers
  const handleAddNote = useCallback(
    (page: number, x: number, y: number, color: HighlightColor): string => {
      const id = `note-${page}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (!book) return id;
      const newNote: PageNote = { id, page, x, y, text: '', color, createdAt: Date.now() };
      setNotes((prev) => {
        const updated = [...prev, newNote];
        saveNotes(book.id, updated);
        return updated;
      });
      return id;
    },
    [book]
  );

  const handleUpdateNote = useCallback(
    (id: string, text: string) => {
      if (!book) return;
      setNotes((prev) => {
        const updated = prev.map((n) => (n.id === id ? { ...n, text } : n));
        saveNotes(book.id, updated);
        return updated;
      });
    },
    [book]
  );

  const handleDeleteNote = useCallback(
    (id: string) => {
      if (!book) return;
      setNotes((prev) => {
        const updated = prev.filter((n) => n.id !== id);
        saveNotes(book.id, updated);
        return updated;
      });
    },
    [book]
  );

  const handleAddStroke = useCallback(
    (stroke: PageStroke) => {
      if (!book) return;
      setStrokes((prev) => {
        const updated = [...prev, stroke];
        saveStrokes(book.id, updated);
        return updated;
      });
    },
    [book]
  );

  const handleUndoStroke = useCallback(() => {
    if (!book) return;
    setStrokes((prev) => {
      if (prev.length === 0) return prev;
      const updated = prev.slice(0, -1);
      saveStrokes(book.id, updated);
      return updated;
    });
  }, [book]);

  const handleExportNotes = useCallback(() => {
    if (!book) return;
    exportBookNotesMarkdown(book.title, book.pageCount, bookmarks, notes, strokes);
  }, [book, bookmarks, notes, strokes]);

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
        setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
      } else if (e.key === 'Escape') {
        setAnnotationTool('none');
        setSidebarOpen(false);
        setThumbnailsOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [book, handleNext, handlePrev, jumpToPage]);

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
          library={library}
          onFilesSelected={handleFilesSelected}
          onOpenLibraryEntry={handleOpenLibraryEntry}
          onDeleteLibraryEntry={handleDeleteLibraryEntry}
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
        readingTheme={readingTheme}
        annotationTool={annotationTool}
        activeColor={activeColor}
        canUndoStroke={strokes.length > 0}
        zoom={zoom}
        soundEnabled={soundEnabled}
        isFullscreen={isFullscreen}
        isBookmarked={isBookmarked}
        notesCount={notes.length}
        onJumpToPage={jumpToPage}
        onNext={handleNext}
        onPrev={handlePrev}
        onToggleViewMode={setViewMode}
        onThemeChange={handleThemeChange}
        onAnnotationToolChange={setAnnotationTool}
        onActiveColorChange={setActiveColor}
        onUndoStroke={handleUndoStroke}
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
          refreshLibrary();
        }}
      />

      <main className="relative z-10 flex-1 pt-16 pb-20">
        <BookStage
          book={book}
          currentPage={currentPage}
          viewMode={viewMode}
          readingTheme={readingTheme}
          zoom={zoom}
          annotationTool={annotationTool}
          activeColor={activeColor}
          notes={notes}
          strokes={strokes}
          flipDirection={flipDirection}
          flipKey={flipKey}
          prevSpread={prevSpread}
          onNext={handleNext}
          onPrev={handlePrev}
          onFlipComplete={() => {
            setFlipDirection(null);
            setPrevSpread(null);
          }}
          onZoomChange={setZoom}
          onAddNote={handleAddNote}
          onUpdateNote={handleUpdateNote}
          onDeleteNote={handleDeleteNote}
          onAddStroke={handleAddStroke}
        />
      </main>

      <SidebarDrawer
        isOpen={sidebarOpen}
        activeTab={sidebarTab}
        book={book}
        currentPage={currentPage}
        bookmarks={bookmarks}
        notes={notes}
        strokes={strokes}
        onTabChange={setSidebarTab}
        onSelectPage={jumpToPage}
        onRemoveBookmark={handleRemoveBookmark}
        onDeleteNote={handleDeleteNote}
        onExportNotes={handleExportNotes}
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
