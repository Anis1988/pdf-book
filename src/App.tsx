import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookStage, getSpreadPages } from './components/BookStage';
import { ControlHud } from './components/ControlHud';
import { DisplaySettingsPopover } from './components/DisplaySettingsPopover';
import { DropPortal } from './components/DropPortal';
import { ReadAloudBar } from './components/ReadAloudBar';
import { SidebarDrawer } from './components/SidebarDrawer';
import { ThumbnailGridModal } from './components/ThumbnailGridModal';
import { createDemoBook, openBookFromFiles } from './lib/documentEngine';
import {
  connectGoogleDrive,
  consumeOAuthRedirectError,
  deleteDriveFile,
  downloadDriveBook,
  fetchAndSaveDriveUserEmail,
  getActiveAccessToken,
  getSavedDriveEmail,
  isDriveAutoConnectEnabled,
  isGoogleDriveConfigured,
  listDriveBooks,
  loadCachedDriveBooks,
  loadCloudSyncState,
  restoreSavedDriveSession,
  saveCloudSyncState,
  shouldAttemptSilentReconnect,
  signOutGoogleDrive,
  trySilentDriveReconnect,
  uploadBookToDrive,
} from './lib/googleDrive';
import {
  deleteLibraryEntry,
  listLibraryEntries,
  saveLibraryEntry,
  updateLibraryProgress,
  urlToCoverDataUrl,
} from './lib/libraryDb';
import { playFlipSound } from './lib/soundFx';
import {
  DEFAULT_DISPLAY_SETTINGS,
  exportBookNotesMarkdown,
  loadBookmarks,
  loadDisplaySettings,
  loadNotes,
  loadReadingProgress,
  loadReadingTheme,
  loadReadingZoom,
  loadStrokes,
  saveBookmarks,
  saveDisplaySettings,
  saveNotes,
  saveReadingProgress,
  saveReadingTheme,
  saveReadingZoom,
  saveStrokes,
} from './lib/storage';
import type {
  AnnotationTool,
  BookDocument,
  BookmarkItem,
  CloudSyncPayload,
  DriveBookFile,
  HighlightColor,
  LibraryEntry,
  PageNote,
  PageStroke,
  ReaderDisplaySettings,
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
  const [displaySettings, setDisplaySettings] = useState<ReaderDisplaySettings>(() =>
    loadDisplaySettings()
  );
  const [displaySettingsOpen, setDisplaySettingsOpen] = useState(false);
  const [pinnedPage, setPinnedPage] = useState<number | null>(null);
  const [readAloudOpen, setReadAloudOpen] = useState(false);
  const [zoom, setZoom] = useState<number>(() => loadReadingZoom());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [driveConnected, setDriveConnected] = useState(() => Boolean(restoreSavedDriveSession()));
  const [driveReconnecting, setDriveReconnecting] = useState(() => shouldAttemptSilentReconnect());
  const [driveEmail, setDriveEmail] = useState<string | null>(() => getSavedDriveEmail());
  const [error, setError] = useState<string | null>(() => consumeOAuthRedirectError());

  // Google Drive Cloud Sync state
  const driveConfigured = isGoogleDriveConfigured();
  const [driveBooks, setDriveBooks] = useState<DriveBookFile[]>(() =>
    isDriveAutoConnectEnabled() ? loadCachedDriveBooks() : []
  );
  const [driveBusyText, setDriveBusyText] = useState<string | null>(null);
  const [driveProgress, setDriveProgress] = useState<number | null>(null);
  const [driveSyncStatus, setDriveSyncStatus] = useState<'off' | 'syncing' | 'synced'>('off');
  const cloudSyncRef = useRef<CloudSyncPayload>({});
  const syncTimerRef = useRef<number | null>(null);

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [notes, setNotes] = useState<PageNote[]>([]);
  const [strokes, setStrokes] = useState<PageStroke[]>([]);
  const [annotationTool, setAnnotationTool] = useState<AnnotationTool>('none');
  const [activeColor, setActiveColor] = useState<HighlightColor>('cyan');

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'outline' | 'bookmarks' | 'notes' | 'search'>(
    'outline'
  );
  const [searchHighlightQuery, setSearchHighlightQuery] = useState('');
  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);

  // 3D page-flip animation state
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [flipKey, setFlipKey] = useState(0);
  const [prevSpread, setPrevSpread] = useState<{ left: number | null; right: number | null } | null>(
    null
  );

  // Persistent zoom handler — keeps zoom across all pages, books, and reloads
  const handleZoomChange = useCallback((nextZoom: number) => {
    const clamped = Math.max(1, Math.min(3.5, Number(nextZoom.toFixed(2))));
    setZoom(clamped);
    saveReadingZoom(clamped);
  }, []);

  const handleDisplaySettingsChange = useCallback((next: ReaderDisplaySettings) => {
    setDisplaySettings(next);
    saveDisplaySettings(next);
  }, []);

  const handleResetDisplaySettings = useCallback(() => {
    const fresh = { ...DEFAULT_DISPLAY_SETTINGS };
    setDisplaySettings(fresh);
    saveDisplaySettings(fresh);
  }, []);

  // Load IndexedDB local bookshelf on mount
  const refreshLibrary = useCallback(async () => {
    const entries = await listLibraryEntries();
    setLibrary(entries);
  }, []);

  useEffect(() => {
    refreshLibrary();
  }, [refreshLibrary]);

  // Refresh Google Drive library & cloud sync payload
  const refreshDrive = useCallback(async () => {
    if (!getActiveAccessToken()) {
      if (shouldAttemptSilentReconnect()) {
        setDriveReconnecting(true);
        const refreshed = await trySilentDriveReconnect();
        if (!refreshed) {
          setDriveReconnecting(false);
          setDriveConnected(false);
          return;
        }
      } else {
        setDriveReconnecting(false);
        setDriveConnected(false);
        return;
      }
    }
    try {
      const [booksList, syncData, email] = await Promise.all([
        listDriveBooks(),
        loadCloudSyncState(),
        fetchAndSaveDriveUserEmail(),
      ]);
      setDriveBooks(booksList);
      cloudSyncRef.current = syncData;
      if (email) setDriveEmail(email);
      setDriveConnected(true);
      setDriveReconnecting(false);
    } catch (err) {
      setDriveReconnecting(false);
      if (!getActiveAccessToken()) {
        setDriveConnected(false);
      }
      setError(err instanceof Error ? err.message : 'Unable to sync with Google Drive.');
    }
  }, []);

  // Persistent Google Drive auto-reconnect on mount when previously connected
  useEffect(() => {
    if (!driveConfigured) return;

    if (driveConnected) {
      refreshDrive();
      return;
    }

    if (shouldAttemptSilentReconnect()) {
      setDriveReconnecting(true);
      let cancelled = false;
      trySilentDriveReconnect().then((token) => {
        if (cancelled) return;
        setDriveReconnecting(false);
        if (token) {
          setDriveConnected(true);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [driveConfigured, driveConnected, refreshDrive]);

  // Silently refresh expired token whenever the user returns to the app tab/PWA
  useEffect(() => {
    if (!driveConfigured) return;

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (!isDriveAutoConnectEnabled()) return;
      if (getActiveAccessToken()) return;

      trySilentDriveReconnect().then((token) => {
        if (token) {
          setDriveConnected(true);
          refreshDrive();
        }
      });
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [driveConfigured, refreshDrive]);

  // Clean up previous book resources on unmount or replacement
  useEffect(() => {
    return () => {
      book?.destroy();
    };
  }, [book]);

  // Keep Zen fullscreen synced when user exits native browser fullscreen via Esc
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      } else {
        setIsFullscreen(true);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Debounced cross-device sync of page, bookmarks, notes, and highlights to Google Drive
  const scheduleCloudSync = useCallback(
    (
      docId: string,
      nextPage: number,
      nextBookmarks: BookmarkItem[],
      nextNotes: PageNote[],
      nextStrokes: PageStroke[]
    ) => {
      if (!getActiveAccessToken() && !isDriveAutoConnectEnabled()) {
        setDriveSyncStatus('off');
        return;
      }

      cloudSyncRef.current = {
        ...cloudSyncRef.current,
        [docId]: {
          page: nextPage,
          bookmarks: nextBookmarks,
          notes: nextNotes,
          strokes: nextStrokes,
          updatedAt: Date.now(),
        },
      };

      setDriveSyncStatus('syncing');
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        saveCloudSyncState(cloudSyncRef.current)
          .then(() => setDriveSyncStatus('synced'))
          .catch(() => setDriveSyncStatus('off'));
      }, 1400);
    },
    []
  );

  const persistProgress = useCallback(
    (docId: string, page: number) => {
      saveReadingProgress(docId, page);
      updateLibraryProgress(docId, page).catch(() => {});
      scheduleCloudSync(docId, page, bookmarks, notes, strokes);
    },
    [bookmarks, notes, strokes, scheduleCloudSync]
  );

  const activateBook = useCallback(
    (nextBook: BookDocument, sourceFiles?: File[], skipAutoUpload = false) => {
      setBook((prev) => {
        prev?.destroy();
        return nextBook;
      });

      const localPage = loadReadingProgress(nextBook.id);
      const localBookmarks = loadBookmarks(nextBook.id);
      const localNotes = loadNotes(nextBook.id);
      const localStrokes = loadStrokes(nextBook.id);

      const cloudState = cloudSyncRef.current[nextBook.id];
      const finalPage = Math.min(
        nextBook.pageCount,
        cloudState && cloudState.page >= 1 ? cloudState.page : localPage
      );
      const finalBookmarks =
        cloudState && cloudState.bookmarks.length > 0 ? cloudState.bookmarks : localBookmarks;
      const finalNotes =
        cloudState && cloudState.notes.length > 0 ? cloudState.notes : localNotes;
      const finalStrokes =
        cloudState && cloudState.strokes.length > 0 ? cloudState.strokes : localStrokes;

      setCurrentPage(finalPage);
      setBookmarks(finalBookmarks);
      setNotes(finalNotes);
      setStrokes(finalStrokes);
      saveReadingProgress(nextBook.id, finalPage);
      saveBookmarks(nextBook.id, finalBookmarks);
      saveNotes(nextBook.id, finalNotes);
      saveStrokes(nextBook.id, finalStrokes);

      setAnnotationTool('none');
      setSearchHighlightQuery('');
      setPinnedPage(null);
      setReadAloudOpen(false);
      setDisplaySettingsOpen(false);
      setFlipDirection(null);
      setPrevSpread(null);
      setSidebarOpen(false);
      setThumbnailsOpen(false);
      setError(null);
      setDriveSyncStatus(getActiveAccessToken() ? 'synced' : 'off');

      // Save to local IndexedDB shelf asynchronously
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
            lastPage: finalPage,
            coverDataUrl,
            updatedAt: Date.now(),
            files: sourceFiles,
          })
        )
        .then(() => refreshLibrary())
        .catch(() => {});

      if (
        !skipAutoUpload &&
        getActiveAccessToken() &&
        sourceFiles &&
        sourceFiles.length === 1 &&
        nextBook.sourceType !== 'images' &&
        nextBook.sourceType !== 'demo'
      ) {
        setDriveSyncStatus('syncing');
        uploadBookToDrive(sourceFiles[0])
          .then(() => refreshDrive())
          .then(() => setDriveSyncStatus('synced'))
          .catch(() => setDriveSyncStatus('off'));
      }
    },
    [refreshLibrary, refreshDrive]
  );

  const handleFilesSelected = useCallback(
    async (files: File[]) => {
      setIsLoading(true);
      setError(null);
      try {
        const opened = await openBookFromFiles(files);
        activateBook(opened, files, false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to open the selected file.');
      } finally {
        setIsLoading(false);
      }
    },
    [activateBook]
  );

  const handleConnectDrive = useCallback(async () => {
    setError(null);
    setIsLoading(true);
    setDriveBusyText('Redirecting to Google sign-in...');
    try {
      await connectGoogleDrive();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Google Drive.');
      setIsLoading(false);
      setDriveBusyText(null);
    }
  }, []);

  const handleDisconnectDrive = useCallback(() => {
    signOutGoogleDrive();
    setDriveConnected(false);
    setDriveReconnecting(false);
    setDriveEmail(null);
    setDriveBooks([]);
    setDriveSyncStatus('off');
    cloudSyncRef.current = {};
  }, []);

  const handleOpenDriveBook = useCallback(
    async (driveFile: DriveBookFile) => {
      setIsLoading(true);
      setError(null);
      setDriveBusyText(`Downloading ${driveFile.name}...`);
      setDriveProgress(0);
      try {
        const file = await downloadDriveBook(driveFile, (pct) => setDriveProgress(pct));
        setDriveBusyText('Opening book...');
        const opened = await openBookFromFiles([file]);
        activateBook(opened, [file], true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to download book from Google Drive.');
      } finally {
        setIsLoading(false);
        setDriveBusyText(null);
        setDriveProgress(null);
      }
    },
    [activateBook]
  );

  const handleDeleteDriveBook = useCallback(
    async (driveFile: DriveBookFile) => {
      try {
        await deleteDriveFile(driveFile.id);
        setDriveBooks((prev) => prev.filter((b) => b.id !== driveFile.id));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to delete file from Google Drive.');
      }
    },
    []
  );

  const handleUploadLocalEntryToDrive = useCallback(
    async (entry: LibraryEntry) => {
      if (!entry.files || entry.files.length !== 1) return;
      setIsLoading(true);
      setError(null);
      setDriveBusyText(`Uploading ${entry.title} to Google Drive...`);
      setDriveProgress(0);
      try {
        await uploadBookToDrive(entry.files[0], (pct) => setDriveProgress(pct));
        await refreshDrive();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload book to Google Drive.');
      } finally {
        setIsLoading(false);
        setDriveBusyText(null);
        setDriveProgress(null);
      }
    },
    [refreshDrive]
  );

  const handleLaunchDemo = useCallback(() => {
    setIsLoading(true);
    setError(null);
    try {
      const demo = createDemoBook(1200);
      activateBook(demo, undefined, true);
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
    if (pinnedPage !== null || viewMode === 'single') {
      if (currentPage >= book.pageCount) return;
      nextPage = currentPage + 1;
    } else {
      const rightmost = currentSpread.right ?? currentSpread.left ?? 1;
      if (rightmost >= book.pageCount) return;
      nextPage = rightmost + 1;
    }

    setPrevSpread(currentSpread);
    setFlipDirection(pinnedPage !== null ? null : 'next');
    setFlipKey((k) => k + 1);
    setCurrentPage(nextPage);
    persistProgress(book.id, nextPage);
    if (soundEnabled) playFlipSound('next');
  }, [book, currentPage, viewMode, pinnedPage, soundEnabled, persistProgress]);

  const handlePrev = useCallback(() => {
    if (!book || currentPage <= 1) return;
    const currentSpread = getSpreadPages(currentPage, book.pageCount, viewMode);
    let prevPage: number;
    if (pinnedPage !== null || viewMode === 'single') {
      prevPage = Math.max(1, currentPage - 1);
    } else {
      const leftmost = currentSpread.left ?? 1;
      prevPage = leftmost <= 2 ? 1 : Math.max(1, leftmost - 2);
    }

    setPrevSpread(currentSpread);
    setFlipDirection(pinnedPage !== null ? null : 'prev');
    setFlipKey((k) => k + 1);
    setCurrentPage(prevPage);
    persistProgress(book.id, prevPage);
    if (soundEnabled) playFlipSound('prev');
  }, [book, currentPage, viewMode, pinnedPage, soundEnabled, persistProgress]);

  const handleTogglePinPage = useCallback(() => {
    setPinnedPage((prev) => (prev !== null ? null : currentPage));
  }, [currentPage]);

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
      scheduleCloudSync(book.id, currentPage, updated, notes, strokes);
      return updated;
    });
  }, [book, currentPage, notes, strokes, scheduleCloudSync]);

  const handleRemoveBookmark = useCallback(
    (page: number) => {
      if (!book) return;
      setBookmarks((prev) => {
        const updated = prev.filter((b) => b.page !== page);
        saveBookmarks(book.id, updated);
        scheduleCloudSync(book.id, currentPage, updated, notes, strokes);
        return updated;
      });
    },
    [book, currentPage, notes, strokes, scheduleCloudSync]
  );

  const handleAddNote = useCallback(
    (page: number, x: number, y: number, color: HighlightColor): string => {
      const id = `note-${page}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (!book) return id;
      const newNote: PageNote = { id, page, x, y, text: '', color, createdAt: Date.now() };
      setNotes((prev) => {
        const updated = [...prev, newNote];
        saveNotes(book.id, updated);
        scheduleCloudSync(book.id, currentPage, bookmarks, updated, strokes);
        return updated;
      });
      return id;
    },
    [book, currentPage, bookmarks, strokes, scheduleCloudSync]
  );

  const handleUpdateNote = useCallback(
    (id: string, text: string) => {
      if (!book) return;
      setNotes((prev) => {
        const updated = prev.map((n) => (n.id === id ? { ...n, text } : n));
        saveNotes(book.id, updated);
        scheduleCloudSync(book.id, currentPage, bookmarks, updated, strokes);
        return updated;
      });
    },
    [book, currentPage, bookmarks, strokes, scheduleCloudSync]
  );

  const handleDeleteNote = useCallback(
    (id: string) => {
      if (!book) return;
      setNotes((prev) => {
        const updated = prev.filter((n) => n.id !== id);
        saveNotes(book.id, updated);
        scheduleCloudSync(book.id, currentPage, bookmarks, updated, strokes);
        return updated;
      });
    },
    [book, currentPage, bookmarks, strokes, scheduleCloudSync]
  );

  const handleAddStroke = useCallback(
    (stroke: PageStroke) => {
      if (!book) return;
      setStrokes((prev) => {
        const updated = [...prev, stroke];
        saveStrokes(book.id, updated);
        scheduleCloudSync(book.id, currentPage, bookmarks, notes, updated);
        return updated;
      });
    },
    [book, currentPage, bookmarks, notes, scheduleCloudSync]
  );

  const handleUndoStroke = useCallback(() => {
    if (!book) return;
    setStrokes((prev) => {
      if (prev.length === 0) return prev;
      const updated = prev.slice(0, -1);
      saveStrokes(book.id, updated);
      scheduleCloudSync(book.id, currentPage, bookmarks, notes, updated);
      return updated;
    });
  }, [book, currentPage, bookmarks, notes, scheduleCloudSync]);

  const handleExportNotes = useCallback(() => {
    if (!book) return;
    exportBookNotesMarkdown(book.title, book.pageCount, bookmarks, notes, strokes);
  }, [book, bookmarks, notes, strokes]);

  // Works on both desktop (Native Fullscreen API) and mobile/iOS Safari (Zen Fullscreen)
  const handleToggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      if (next) {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } else {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      }
      return next;
    });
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
        handleZoomChange(zoom + 0.25);
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomChange(zoom - 0.25);
      } else if (e.key === '0') {
        e.preventDefault();
        handleZoomChange(1);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (e.key === 'Escape') {
        setAnnotationTool('none');
        setSidebarOpen(false);
        setThumbnailsOpen(false);
        setDisplaySettingsOpen(false);
        if (searchHighlightQuery) {
          setSearchHighlightQuery('');
        }
        if (isFullscreen) {
          setIsFullscreen(false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    book,
    zoom,
    isFullscreen,
    searchHighlightQuery,
    handleNext,
    handlePrev,
    jumpToPage,
    handleZoomChange,
    handleToggleFullscreen,
  ]);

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
          driveConfigured={driveConfigured}
          driveConnected={driveConnected}
          driveReconnecting={driveReconnecting}
          driveEmail={driveEmail}
          driveBooks={driveBooks}
          driveBusyText={driveBusyText}
          driveProgress={driveProgress}
          onConnectDrive={handleConnectDrive}
          onDisconnectDrive={handleDisconnectDrive}
          onRefreshDrive={refreshDrive}
          onOpenDriveBook={handleOpenDriveBook}
          onDeleteDriveBook={handleDeleteDriveBook}
          onUploadLocalEntryToDrive={handleUploadLocalEntryToDrive}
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
        displaySettings={displaySettings}
        pinnedPage={pinnedPage}
        readAloudOpen={readAloudOpen}
        displaySettingsOpen={displaySettingsOpen}
        annotationTool={annotationTool}
        activeColor={activeColor}
        canUndoStroke={strokes.length > 0}
        zoom={zoom}
        soundEnabled={soundEnabled}
        isFullscreen={isFullscreen}
        isBookmarked={isBookmarked}
        notesCount={notes.length}
        driveSyncStatus={driveSyncStatus}
        onJumpToPage={jumpToPage}
        onNext={handleNext}
        onPrev={handlePrev}
        onToggleViewMode={setViewMode}
        onThemeChange={handleThemeChange}
        onToggleDisplaySettings={() => setDisplaySettingsOpen((v) => !v)}
        onTogglePinPage={handleTogglePinPage}
        onToggleReadAloud={() => setReadAloudOpen((v) => !v)}
        onAnnotationToolChange={setAnnotationTool}
        onActiveColorChange={setActiveColor}
        onUndoStroke={handleUndoStroke}
        onZoomChange={handleZoomChange}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onToggleFullscreen={handleToggleFullscreen}
        onToggleBookmark={handleToggleBookmark}
        onOpenSidebar={(tab) => {
          setSidebarTab(tab);
          setSidebarOpen(true);
        }}
        onOpenThumbnails={() => setThumbnailsOpen(true)}
        onCloseBook={() => {
          if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
          }
          setIsFullscreen(false);
          setSearchHighlightQuery('');
          setPinnedPage(null);
          setReadAloudOpen(false);
          setDisplaySettingsOpen(false);
          book.destroy();
          setBook(null);
          refreshLibrary();
          if (driveConnected) refreshDrive();
        }}
      />

      <main
        className={`relative z-10 flex-1 ${
          isFullscreen ? 'p-0' : 'pt-14 pb-18 sm:pt-16 sm:pb-20'
        }`}
      >
        <BookStage
          book={book}
          currentPage={currentPage}
          viewMode={viewMode}
          readingTheme={readingTheme}
          displaySettings={displaySettings}
          pinnedPage={pinnedPage}
          zoom={zoom}
          isFullscreen={isFullscreen}
          searchHighlightQuery={searchHighlightQuery}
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
          onZoomChange={handleZoomChange}
          onClearSearchHighlight={() => setSearchHighlightQuery('')}
          onDisableTextSelect={() =>
            handleDisplaySettingsChange({ ...displaySettings, textSelectMode: false })
          }
          onUnpinPage={() => setPinnedPage(null)}
          onAddNote={handleAddNote}
          onUpdateNote={handleUpdateNote}
          onDeleteNote={handleDeleteNote}
          onAddStroke={handleAddStroke}
        />
      </main>

      <DisplaySettingsPopover
        isOpen={displaySettingsOpen}
        settings={displaySettings}
        canTrimMargins={Boolean(book.getPageCropBounds)}
        canSelectText={Boolean(book.getPageTextSpans)}
        onChange={handleDisplaySettingsChange}
        onReset={handleResetDisplaySettings}
        onClose={() => setDisplaySettingsOpen(false)}
      />

      <ReadAloudBar
        isOpen={readAloudOpen}
        book={book}
        currentPage={currentPage}
        onNextPage={handleNext}
        onClose={() => setReadAloudOpen(false)}
      />

      <SidebarDrawer
        isOpen={sidebarOpen}
        activeTab={sidebarTab}
        book={book}
        currentPage={currentPage}
        bookmarks={bookmarks}
        notes={notes}
        strokes={strokes}
        searchHighlightQuery={searchHighlightQuery}
        onTabChange={setSidebarTab}
        onSelectPage={jumpToPage}
        onSelectSearchMatch={(page, q) => {
          setSearchHighlightQuery(q);
          jumpToPage(page);
        }}
        onClearSearchHighlight={() => setSearchHighlightQuery('')}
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
