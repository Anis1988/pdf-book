# AetherFolio

A futuristic, TypeScript + React + Vite 3D page-flipping book reader built for massive PDFs (1,000+ pages), image sequences, CBZ/ZIP archives, and Markdown/text documents — ready for one-click deployment on Vercel.

## Features

- **Massive 1,000+ Page Performance**: Uses Mozilla `pdfjs-dist` with streaming object URLs, background spread prefetching, and a memory-bounded LRU canvas cache that automatically revokes off-screen page blobs so RAM stays flat even on multi-thousand-page PDFs.
- **Universal Book Formats**: Open PDFs, multi-image folders/selections (naturally sorted), `.cbz` / `.zip` comic/book archives, `.txt` / `.md` documents, or launch the built-in **1,200-page Aether Codex** demo.
- **1-Click 3D Page Flipping**: Click either page edge, use keyboard arrows / Spacebar, or swipe to trigger realistic 3D `rotateY` page-turn physics with spine crease shadows and optional Web Audio flip sound effects.
- **Instant Navigation**: Quantum timeline scrubber with floating page preview, click-to-jump page counter, virtualized thumbnail grid (handles 1,000+ pages at 60fps), embedded PDF Table of Contents, full-text PDF search, persistent local bookmarks, and automatic reading-progress resume.
- **100% Client-Side Privacy**: Everything renders locally in your browser with zero server uploads.

## Local Development

```bash
npm install
npm run dev
```

## Production Build & Vercel Deployment

```bash
npm run build
```

Push this repository to `https://github.com/Anis1988/pdf-book` and import it directly in Vercel — `vercel.json` is preconfigured for Vite SPA routing and immutable asset caching.
