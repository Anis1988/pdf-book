import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  FolderOpen,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DriveBookFile, LibraryEntry } from '../types/book';

interface DropPortalProps {
  library: LibraryEntry[];
  driveConfigured: boolean;
  driveConnected: boolean;
  driveReconnecting: boolean;
  driveEmail: string | null;
  driveBooks: DriveBookFile[];
  driveBusyText: string | null;
  driveProgress: number | null;
  onConnectDrive: () => void;
  onDisconnectDrive: () => void;
  onRefreshDrive: () => void;
  onOpenDriveBook: (file: DriveBookFile) => void;
  onDeleteDriveBook: (file: DriveBookFile) => void;
  onUploadLocalEntryToDrive: (entry: LibraryEntry) => void;
  onFilesSelected: (files: File[]) => void;
  onOpenLibraryEntry: (entry: LibraryEntry) => void;
  onDeleteLibraryEntry: (id: string) => void;
  onLaunchDemo: () => void;
  isLoading: boolean;
  error: string | null;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DropPortal: React.FC<DropPortalProps> = ({
  library,
  driveConfigured,
  driveConnected,
  driveReconnecting,
  driveEmail,
  driveBooks,
  driveBusyText,
  driveProgress,
  onConnectDrive,
  onDisconnectDrive,
  onRefreshDrive,
  onOpenDriveBook,
  onDeleteDriveBook,
  onUploadLocalEntryToDrive,
  onFilesSelected,
  onOpenLibraryEntry,
  onDeleteLibraryEntry,
  onLaunchDemo,
  isLoading,
  error,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onFilesSelected(files);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0) {
      onFilesSelected(files);
    }
    e.target.value = '';
  };

  return (
    <div
      className="aether-scroll relative flex h-full w-full flex-col overflow-y-auto px-6 py-24 sm:px-10"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Subtle geometric grid backdrop */}
      <div className="aether-grid pointer-events-none fixed inset-0" />

      {/* Minimal top wordmark & cloud controls */}
      <header className="fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-3 bg-[#05070b]/80 px-6 py-4 backdrop-blur-md sm:px-10">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-400/30 bg-sky-400/10 text-sky-300">
            <BookOpen className="h-4 w-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-100">
            AetherFolio
          </span>
        </div>

        <div className="flex items-center gap-2">
          {driveConnected ? (
            <button
              type="button"
              onClick={onDisconnectDrive}
              title={
                driveEmail
                  ? `Synced as ${driveEmail} — click to disconnect`
                  : 'Disconnect Google Drive'
              }
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-400/10 px-3 py-2 text-sm font-medium text-emerald-200 transition-colors duration-150 hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-200"
            >
              <Cloud className="h-4 w-4" />
              <span className="hidden sm:inline">Drive synced</span>
            </button>
          ) : driveReconnecting ? (
            <div className="flex items-center gap-2 rounded-lg border border-sky-400/35 bg-sky-400/10 px-3 py-2 text-sm font-medium text-sky-200">
              <RefreshCw className="h-4 w-4 animate-spin text-sky-300" />
              <span className="hidden sm:inline">Reconnecting Drive...</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onConnectDrive}
              disabled={isLoading}
              title={
                driveConfigured
                  ? driveEmail
                    ? `Reconnect ${driveEmail} to Google Drive`
                    : 'Sign in with Google to sync books across devices'
                  : 'Add GOOGLE_CLIENT_ID in Vercel to enable Google Drive sync'
              }
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm font-medium text-slate-200 transition-colors duration-150 hover:border-sky-400/50 hover:text-sky-200 disabled:opacity-50"
            >
              <Cloud className="h-4 w-4 text-sky-300" />
              <span className="hidden sm:inline">
                {driveEmail ? 'Reconnect Drive' : 'Connect Google Drive'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onLaunchDemo}
            disabled={isLoading}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-sky-400/30 bg-sky-400/10 px-3.5 py-2 text-sm font-medium text-sky-200 transition-colors duration-150 hover:border-sky-400/60 hover:bg-sky-400/20 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-sky-300" />
            <span className="hidden sm:inline">Try 1,200-page demo</span>
            <span className="sm:hidden">Demo</span>
          </button>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center">
        <div className="flex w-full max-w-2xl flex-col items-center text-center">
          <h1 className="font-display text-4xl font-bold tracking-tight text-slate-50 sm:text-6xl">
            Read massive books at light speed
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-slate-400">
            Drop a 1,000+ page PDF, an image sequence, a CBZ/ZIP archive, or a Markdown file to turn
            it into a 3D page-flipping book — locally or synced through your Google Drive.
          </p>

          {/* Interactive Local Drop Portal (always available) */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => !isLoading && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !isLoading) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`glass-hud group relative mt-8 flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-8 py-12 transition-transform duration-200 ${
              isDragging
                ? 'scale-[1.01] border-sky-400 bg-sky-950/35 shadow-[0_0_50px_rgba(56,189,248,0.25)]'
                : 'border-slate-700/80 hover:border-sky-400/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.avif,.bmp,.svg,.zip,.cbz,.txt,.md,.markdown"
              onChange={handleInputChange}
              className="hidden"
            />

            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-400/10 text-sky-300 shadow-[0_0_30px_rgba(56,189,248,0.18)] transition-transform duration-200 group-hover:scale-105">
              {isLoading ? (
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-sky-400/30 border-t-sky-300" />
              ) : (
                <Upload className="h-6 w-6" />
              )}
            </div>

            <p className="font-display mt-4 text-xl font-semibold text-slate-100">
              {driveBusyText || (isLoading ? 'Indexing book pages...' : 'Drop files here or click to open')}
            </p>
            <p className="mt-1.5 text-sm text-slate-400">
              {driveConnected
                ? 'Dropped PDFs, CBZs, and Markdown files open locally and sync to your AetherFolio Library in Google Drive'
                : 'PDF, PNG, JPG, WebP, CBZ, ZIP, TXT, or Markdown — works 100% locally right in your browser'}
            </p>

            {driveProgress !== null && (
              <div className="mt-4 w-full max-w-xs">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    style={{ width: `${driveProgress}%` }}
                    className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-[width] duration-150"
                  />
                </div>
                <p className="tabular-nums mt-1 text-xs text-sky-300">{driveProgress}%</p>
              </div>
            )}

            <div className="mt-5 flex items-center gap-2.5 text-sm font-medium text-sky-300">
              <FolderOpen className="h-4 w-4" />
              <span>Select one PDF or multiple image pages</span>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 w-full rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
            >
              {error}
            </div>
          )}
        </div>

        {/* Google Drive Cloud Shelf */}
        {driveConnected && (
          <section className="mt-14 w-full">
            <div className="mb-5 flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div className="flex items-center gap-2.5">
                <Cloud className="h-5 w-5 text-sky-400" />
                <h2 className="font-display text-xl font-semibold text-slate-100">
                  Google Drive cloud shelf
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <span className="tabular-nums text-sm text-slate-400">
                  {driveBooks.length} {driveBooks.length === 1 ? 'book' : 'books'} in AetherFolio
                  Library
                </span>
                <button
                  type="button"
                  onClick={onRefreshDrive}
                  disabled={isLoading}
                  title="Refresh Google Drive shelf"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 disabled:opacity-40"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            </div>

            {driveBooks.length === 0 ? (
              <div className="glass-hud flex flex-col items-center justify-center rounded-2xl border border-slate-800/90 px-6 py-10 text-center">
                <CloudOff className="h-8 w-8 text-slate-500" />
                <p className="mt-3 text-sm text-slate-300">
                  Your <span className="text-sky-300">AetherFolio Library</span> folder in Google
                  Drive is empty.
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Drop a PDF above or add books directly into that folder in Google Drive to read
                  them on any device.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {driveBooks.map((file) => (
                  <div key={file.id} className="group relative flex flex-col">
                    <button
                      type="button"
                      onClick={() => onOpenDriveBook(file)}
                      disabled={isLoading}
                      className="shelf-book-card relative aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-r-lg rounded-l-xs border border-sky-400/25 bg-[#0b1222] text-left disabled:opacity-60"
                    >
                      {file.thumbnailLink ? (
                        <img
                          src={file.thumbnailLink}
                          alt={file.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-900 to-sky-950/70 p-4 text-center">
                          <CloudDownload className="h-9 w-9 text-sky-400/60" />
                          <span className="line-clamp-3 text-xs font-medium text-slate-300">
                            {file.name.replace(/\.(pdf|cbz|zip|txt|md)$/i, '')}
                          </span>
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/55 via-white/10 to-transparent" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteDriveBook(file);
                      }}
                      aria-label={`Remove ${file.name} from Google Drive`}
                      className="glass-hud absolute top-2 right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-300 opacity-0 transition-opacity duration-150 group-hover:opacity-100 hover:border-rose-400/50 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>

                    <div className="mt-2.5 px-0.5">
                      <p
                        className="truncate text-sm font-medium text-slate-200"
                        title={file.name}
                      >
                        {file.name.replace(/\.(pdf|cbz|zip|txt|md|markdown)$/i, '')}
                      </p>
                      <p className="tabular-nums mt-0.5 text-xs text-slate-400">
                        {formatBytes(file.size) || 'Cloud book'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 3D Local Bookshelf (IndexedDB Library) */}
        {library.length > 0 && (
          <section className="mt-14 w-full">
            <div className="mb-5 flex items-baseline justify-between border-b border-slate-800/80 pb-3">
              <h2 className="font-display text-xl font-semibold text-slate-100">
                Your local shelf
              </h2>
              <span className="tabular-nums text-sm text-slate-400">
                {library.length} {library.length === 1 ? 'book' : 'books'} on this device
              </span>
            </div>

            <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {library.map((entry) => {
                const pct =
                  entry.pageCount > 1
                    ? Math.round(((entry.lastPage - 1) / (entry.pageCount - 1)) * 100)
                    : 100;
                const canReopen = entry.sourceType === 'demo' || Boolean(entry.files?.length);
                const canUploadToDrive =
                  driveConnected &&
                  entry.sourceType !== 'demo' &&
                  entry.sourceType !== 'images' &&
                  Boolean(entry.files && entry.files.length === 1);

                return (
                  <div key={entry.id} className="group relative flex flex-col">
                    <button
                      type="button"
                      onClick={() => onOpenLibraryEntry(entry)}
                      disabled={isLoading || !canReopen}
                      className="shelf-book-card relative aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-r-lg rounded-l-xs border border-sky-400/20 bg-[#0b1222] text-left disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {entry.coverDataUrl ? (
                        <img
                          src={entry.coverDataUrl}
                          alt={entry.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 to-sky-950/60 p-4">
                          <BookOpen className="h-10 w-10 text-sky-400/40" />
                        </div>
                      )}

                      <div className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/55 via-white/10 to-transparent" />

                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-slate-950/80">
                        <div
                          style={{ width: `${Math.max(4, pct)}%` }}
                          className="h-full bg-gradient-to-r from-sky-500 to-cyan-300"
                        />
                      </div>
                    </button>

                    <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                      {canUploadToDrive && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUploadLocalEntryToDrive(entry);
                          }}
                          title="Sync this book to Google Drive"
                          className="glass-hud flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-sky-300 hover:border-sky-400/60 hover:bg-sky-400/20"
                        >
                          <CloudUpload className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteLibraryEntry(entry.id);
                        }}
                        aria-label={`Remove ${entry.title} from local shelf`}
                        className="glass-hud flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-300 hover:border-rose-400/50 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2.5 px-0.5">
                      <p
                        className="truncate text-sm font-medium text-slate-200"
                        title={entry.title}
                      >
                        {entry.title}
                      </p>
                      <p className="tabular-nums mt-0.5 text-xs text-slate-400">
                        p. {entry.lastPage.toLocaleString()} / {entry.pageCount.toLocaleString()}
                        {!canReopen ? ' (re-drop file)' : ''}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
