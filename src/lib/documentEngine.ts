import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import type {
  BookDocument,
  OutlineItem,
  PageCropBounds,
  PageTextSpan,
  SearchHighlightRect,
  SearchMatch,
} from '../types/book';
import { PageRenderCache } from './renderCache';

// Bundle the PDF.js worker cleanly with Vite for zero-CDN Vercel deployments
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i;
const TEXT_EXT_RE = /\.(txt|md|markdown|log|json|csv)$/i;
const ARCHIVE_EXT_RE = /\.(zip|cbz)$/i;

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

function canvasToBlobUrl(
  canvas: HTMLCanvasElement,
  lossless = false,
  quality = 0.92
): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode rendered page canvas.'));
          return;
        }
        resolve(URL.createObjectURL(blob));
      },
      lossless ? 'image/png' : 'image/webp',
      lossless ? undefined : quality
    );
  });
}

function fingerprintFile(name: string, size: number, extra = ''): string {
  return `${name}::${size}::${extra}`;
}

async function resolvePdfOutline(
  pdf: pdfjsLib.PDFDocumentProxy
): Promise<OutlineItem[]> {
  try {
    const raw = await pdf.getOutline();
    if (!raw || raw.length === 0) return [];

    const items: OutlineItem[] = [];
    const walk = async (nodes: typeof raw, level: number) => {
      for (const node of nodes) {
        if (items.length >= 250) return;
        let pageNum = 1;
        try {
          let dest = node.dest;
          if (typeof dest === 'string') {
            dest = await pdf.getDestination(dest);
          }
          if (Array.isArray(dest) && dest[0]) {
            const pageIndex = await pdf.getPageIndex(dest[0]);
            pageNum = pageIndex + 1;
          }
        } catch {
          // Keep default pageNum if destination reference is broken
        }
        items.push({
          title: (node.title || 'Untitled section').trim(),
          page: Math.max(1, Math.min(pdf.numPages, pageNum)),
          level,
        });
        if (node.items && node.items.length > 0 && level < 2) {
          await walk(node.items, level + 1);
        }
      }
    };

    await walk(raw, 0);
    return items;
  } catch {
    return [];
  }
}

async function createPdfBook(file: File): Promise<BookDocument> {
  const objectUrl = URL.createObjectURL(file);
  const loadingTask = pdfjsLib.getDocument({
    url: objectUrl,
    disableAutoFetch: true,
    disableStream: false,
    cMapPacked: true,
  });

  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  // Determine aspect ratio from page 1
  const firstPage = await pdf.getPage(1);
  const vp1 = firstPage.getViewport({ scale: 1 });
  const aspectRatio = vp1.width / vp1.height || 0.72;
  firstPage.cleanup();

  const outline = await resolvePdfOutline(pdf);
  const mainCache = new PageRenderCache(24);
  const thumbCache = new PageRenderCache(96);

  const renderPage = async (
    pageNumber: number,
    targetWidth: number,
    signal?: AbortSignal
  ): Promise<string> => {
    const safePage = Math.max(1, Math.min(pageCount, pageNumber));
    const isThumb = targetWidth <= 320;
    const dpr = isThumb ? 1 : Math.max(2, Math.min(window.devicePixelRatio || 2, 3));
    const rawPixelWidth = isThumb
      ? 280
      : Math.min(4096, Math.max(1600, Math.ceil((targetWidth * dpr) / 320) * 320));
    const cache = isThumb ? thumbCache : mainCache;
    const cacheKey = `${safePage}@${rawPixelWidth}`;

    return cache.getOrCompute(cacheKey, async () => {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const page = await pdf.getPage(safePage);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = rawPixelWidth / baseViewport.width;
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Unable to acquire 2D canvas context.');

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const renderTask = page.render({ canvasContext: ctx, viewport });
      const onAbort = () => {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        await renderTask.promise;
      } finally {
        signal?.removeEventListener('abort', onAbort);
        page.cleanup();
      }

      return canvasToBlobUrl(canvas, !isThumb, 0.78);
    });
  };

  const search = async (
    query: string,
    onProgress?: (checked: number, total: number) => void,
    signal?: AbortSignal
  ): Promise<SearchMatch[]> => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return [];
    const results: SearchMatch[] = [];

    for (let p = 1; p <= pageCount; p++) {
      if (signal?.aborted) break;
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const fullText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ');
      page.cleanup();

      const idx = fullText.toLowerCase().indexOf(trimmed);
      if (idx !== -1) {
        const start = Math.max(0, idx - 36);
        const end = Math.min(fullText.length, idx + trimmed.length + 54);
        const snippet =
          (start > 0 ? '...' : '') +
          fullText.slice(start, end).trim() +
          (end < fullText.length ? '...' : '');
        results.push({ page: p, snippet });
        if (results.length >= 80) break;
      }

      if (p % 15 === 0 || p === pageCount) {
        onProgress?.(p, pageCount);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    return results;
  };

  const getSearchHighlights = async (
    pageNumber: number,
    query: string,
    signal?: AbortSignal
  ): Promise<SearchHighlightRect[]> => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return [];
    const safePage = Math.max(1, Math.min(pageCount, pageNumber));
    if (signal?.aborted) return [];

    const page = await pdf.getPage(safePage);
    try {
      if (signal?.aborted) return [];
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      if (signal?.aborted) return [];

      type PdfSpan = {
        str: string;
        transform: number[];
        width: number;
        height: number;
      };

      const spans: PdfSpan[] = [];
      let fullLower = '';
      const charMap: Array<{ spanIdx: number; charIdx: number } | null> = [];

      for (const rawItem of textContent.items) {
        if (!('str' in rawItem) || !rawItem.str) continue;
        const spanIdx = spans.length;
        spans.push({
          str: rawItem.str,
          transform: rawItem.transform,
          width: rawItem.width,
          height: rawItem.height,
        });
        const lowerStr = rawItem.str.toLowerCase();
        for (let i = 0; i < lowerStr.length; i++) {
          fullLower += lowerStr[i];
          charMap.push({ spanIdx, charIdx: i });
        }
        // Virtual space between PDF text spans so multi-word queries match seamlessly
        fullLower += ' ';
        charMap.push(null);
      }

      const rects: SearchHighlightRect[] = [];
      let searchFrom = 0;
      while (searchFrom < fullLower.length) {
        const hitIdx = fullLower.indexOf(trimmed, searchFrom);
        if (hitIdx === -1) break;
        searchFrom = hitIdx + Math.max(1, trimmed.length);

        const perSpan = new Map<number, { start: number; end: number }>();
        for (let k = hitIdx; k < hitIdx + trimmed.length; k++) {
          const ref = charMap[k];
          if (!ref) continue;
          const existing = perSpan.get(ref.spanIdx);
          if (!existing) {
            perSpan.set(ref.spanIdx, { start: ref.charIdx, end: ref.charIdx + 1 });
          } else {
            existing.end = Math.max(existing.end, ref.charIdx + 1);
          }
        }

        for (const [spanIdx, range] of perSpan.entries()) {
          const span = spans[spanIdx];
          const len = Math.max(1, span.str.length);
          const tx = pdfjsLib.Util.transform(viewport.transform, span.transform);
          const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(span.height) || 12;
          const spanWidth = Math.abs(span.width) || fontHeight * len * 0.52;

          const fracStart = range.start / len;
          const fracEnd = range.end / len;

          const rawX = tx[4] + spanWidth * fracStart;
          const rawW = Math.max(4, spanWidth * (fracEnd - fracStart));
          const rawY = tx[5] - fontHeight * 0.88;
          const rawH = fontHeight * 1.18;

          const padX = Math.max(1.5, fontHeight * 0.14);
          const x = Math.max(0, Math.min(1, (rawX - padX) / viewport.width));
          const y = Math.max(0, Math.min(1, rawY / viewport.height));
          const w = Math.max(0.006, Math.min(1 - x, (rawW + padX * 2) / viewport.width));
          const h = Math.max(0.008, Math.min(1 - y, rawH / viewport.height));

          rects.push({ x, y, w, h });
        }
      }

      return rects;
    } finally {
      page.cleanup();
    }
  };

  const cropCache = new Map<number, PageCropBounds | null>();

  const getPageTextSpans = async (
    pageNumber: number,
    signal?: AbortSignal
  ): Promise<PageTextSpan[]> => {
    const safePage = Math.max(1, Math.min(pageCount, pageNumber));
    if (signal?.aborted) return [];
    const page = await pdf.getPage(safePage);
    try {
      if (signal?.aborted) return [];
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      if (signal?.aborted) return [];

      const result: PageTextSpan[] = [];
      for (const rawItem of textContent.items) {
        if (!('str' in rawItem) || !rawItem.str) continue;
        const tx = pdfjsLib.Util.transform(viewport.transform, rawItem.transform);
        const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(rawItem.height) || 12;
        const spanWidth = Math.abs(rawItem.width) || fontHeight * rawItem.str.length * 0.52;

        const rawX = tx[4];
        const rawY = tx[5] - fontHeight * 0.88;
        const x = Math.max(0, Math.min(1, rawX / viewport.width));
        const y = Math.max(0, Math.min(1, rawY / viewport.height));
        const w = Math.max(0.004, Math.min(1 - x, spanWidth / viewport.width));
        const h = Math.max(0.008, Math.min(1 - y, (fontHeight * 1.15) / viewport.height));

        result.push({ str: rawItem.str, x, y, w, h });
      }
      return result;
    } finally {
      page.cleanup();
    }
  };

  const getPageText = async (
    pageNumber: number,
    signal?: AbortSignal
  ): Promise<string> => {
    const safePage = Math.max(1, Math.min(pageCount, pageNumber));
    if (signal?.aborted) return '';
    const page = await pdf.getPage(safePage);
    try {
      if (signal?.aborted) return '';
      const textContent = await page.getTextContent();
      return textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    } finally {
      page.cleanup();
    }
  };

  const getPageCropBounds = async (
    pageNumber: number,
    signal?: AbortSignal
  ): Promise<PageCropBounds | null> => {
    const safePage = Math.max(1, Math.min(pageCount, pageNumber));
    if (cropCache.has(safePage)) {
      return cropCache.get(safePage) ?? null;
    }
    if (signal?.aborted) return null;

    const page = await pdf.getPage(safePage);
    try {
      if (signal?.aborted) return null;
      const baseVp = page.getViewport({ scale: 1 });
      const scanW = 220;
      const scale = scanW / baseVp.width;
      const vp = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      if (signal?.aborted) return null;

      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let minX = width;
      let minY = height;
      let maxX = 0;
      let maxY = 0;
      let found = false;

      // Scan pixels for non-white content (works for both vector text & scanned PDFs)
      for (let y = 0; y < height; y++) {
        const rowOffset = y * width * 4;
        for (let x = 0; x < width; x++) {
          const i = rowOffset + x * 4;
          if (data[i] < 242 || data[i + 1] < 242 || data[i + 2] < 242) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            found = true;
          }
        }
      }

      if (!found || maxX - minX < width * 0.15 || maxY - minY < height * 0.1) {
        cropCache.set(safePage, null);
        return null;
      }

      const pad = 0.024;
      const left = Math.max(0, minX / width - pad);
      const top = Math.max(0, minY / height - pad);
      const right = Math.min(1, (maxX + 1) / width + pad);
      const bottom = Math.min(1, (maxY + 1) / height + pad);

      // Skip cropping if page is already near edge-to-edge
      if (right - left > 0.94 && bottom - top > 0.94) {
        cropCache.set(safePage, null);
        return null;
      }

      const bounds: PageCropBounds = { left, top, right, bottom };
      cropCache.set(safePage, bounds);
      return bounds;
    } finally {
      page.cleanup();
    }
  };

  return {
    id: fingerprintFile(file.name, file.size, String(pageCount)),
    title: file.name.replace(/\.pdf$/i, ''),
    sourceType: 'pdf',
    pageCount,
    aspectRatio,
    outline,
    renderPage,
    search,
    getSearchHighlights,
    getPageTextSpans,
    getPageText,
    getPageCropBounds,
    destroy: () => {
      mainCache.clear();
      thumbCache.clear();
      cropCache.clear();
      pdf.destroy().catch(() => {});
      URL.revokeObjectURL(objectUrl);
    },
  };
}

async function measureImageAspect(url: string): Promise<number> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0.72);
    };
    img.onerror = () => resolve(0.72);
    img.src = url;
  });
}

async function createImageBook(files: File[]): Promise<BookDocument> {
  const sorted = [...files].sort((a, b) => naturalCollator.compare(a.name, b.name));
  const cache = new PageRenderCache(80);
  const firstUrl = URL.createObjectURL(sorted[0]);
  const aspectRatio = await measureImageAspect(firstUrl);
  cache.set('1', firstUrl);

  const totalSize = sorted.reduce((acc, f) => acc + f.size, 0);
  const title =
    sorted.length === 1
      ? sorted[0].name.replace(IMAGE_EXT_RE, '')
      : `${sorted[0].name.replace(IMAGE_EXT_RE, '')} (+${sorted.length - 1} pages)`;

  return {
    id: fingerprintFile(title, totalSize, String(sorted.length)),
    title,
    sourceType: 'images',
    pageCount: sorted.length,
    aspectRatio,
    outline: [],
    renderPage: async (pageNumber: number) => {
      const safe = Math.max(1, Math.min(sorted.length, pageNumber));
      return cache.getOrCompute(String(safe), async () => URL.createObjectURL(sorted[safe - 1]));
    },
    destroy: () => {
      cache.clear();
    },
  };
}

async function createArchiveBook(file: File): Promise<BookDocument> {
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files)
    .filter((entry) => {
      if (entry.dir) return false;
      if (entry.name.includes('__MACOSX/') || entry.name.split('/').some((p) => p.startsWith('.'))) {
        return false;
      }
      return IMAGE_EXT_RE.test(entry.name);
    })
    .sort((a, b) => naturalCollator.compare(a.name, b.name));

  if (entries.length === 0) {
    throw new Error('No supported image pages were found inside this archive.');
  }

  const cache = new PageRenderCache(48);
  const firstBlob = await entries[0].async('blob');
  const firstUrl = URL.createObjectURL(firstBlob);
  const aspectRatio = await measureImageAspect(firstUrl);
  cache.set('1', firstUrl);

  // Build folder-based chapters if the archive has subdirectories
  const outline: OutlineItem[] = [];
  const seenFolders = new Set<string>();
  entries.forEach((entry, idx) => {
    const parts = entry.name.split('/');
    if (parts.length > 1) {
      const folder = parts[parts.length - 2];
      if (!seenFolders.has(folder)) {
        seenFolders.add(folder);
        outline.push({ title: folder, page: idx + 1, level: 0 });
      }
    }
  });

  return {
    id: fingerprintFile(file.name, file.size, String(entries.length)),
    title: file.name.replace(ARCHIVE_EXT_RE, ''),
    sourceType: 'archive',
    pageCount: entries.length,
    aspectRatio,
    outline,
    renderPage: async (pageNumber: number) => {
      const safe = Math.max(1, Math.min(entries.length, pageNumber));
      return cache.getOrCompute(String(safe), async () => {
        const blob = await entries[safe - 1].async('blob');
        return URL.createObjectURL(blob);
      });
    },
    destroy: () => {
      cache.clear();
    },
  };
}

async function createTextBook(file: File): Promise<BookDocument> {
  const raw = await file.text();
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const wrapped: string[] = [];
  const maxChars = 64;

  for (const line of lines) {
    if (line.length <= maxChars) {
      wrapped.push(line);
    } else {
      const words = line.split(' ');
      let current = '';
      for (const word of words) {
        if ((current + ' ' + word).trim().length > maxChars) {
          if (current) wrapped.push(current);
          current = word;
        } else {
          current = current ? `${current} ${word}` : word;
        }
      }
      if (current) wrapped.push(current);
    }
  }

  const linesPerPage = 34;
  const pages: string[][] = [];
  for (let i = 0; i < wrapped.length; i += linesPerPage) {
    pages.push(wrapped.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['(Empty document)']);

  const outline: OutlineItem[] = [];
  pages.forEach((pg, idx) => {
    const heading = pg.find((l) => /^#{1,3}\s+/.test(l));
    if (heading && outline.length < 100) {
      outline.push({
        title: heading.replace(/^#{1,3}\s+/, '').trim(),
        page: idx + 1,
        level: heading.startsWith('###') ? 2 : heading.startsWith('##') ? 1 : 0,
      });
    }
  });

  const cache = new PageRenderCache(40);
  const title = file.name.replace(TEXT_EXT_RE, '');

  const renderPage = async (pageNumber: number, targetWidth: number): Promise<string> => {
    const safe = Math.max(1, Math.min(pages.length, pageNumber));
    const isThumb = targetWidth <= 320;
    const bucket = isThumb
      ? 320
      : Math.min(2400, Math.max(1600, Math.ceil(targetWidth / 400) * 400));
    return cache.getOrCompute(`${safe}@${bucket}`, async () => {
      const width = bucket;
      const height = Math.round(bucket / 0.72);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      const scale = width / 1000;
      ctx.fillStyle = '#0d1322';
      ctx.fillRect(0, 0, width, height);

      // Subtle futuristic frame
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = Math.max(1, 2 * scale);
      ctx.strokeRect(36 * scale, 36 * scale, width - 72 * scale, height - 72 * scale);

      ctx.fillStyle = '#38bdf8';
      ctx.font = `600 ${Math.round(18 * scale)}px "Space Grotesk", sans-serif`;
      ctx.fillText(title.toUpperCase().slice(0, 48), 72 * scale, 82 * scale);

      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'right';
      ctx.fillText(`PAGE ${safe} / ${pages.length}`, width - 72 * scale, 82 * scale);
      ctx.textAlign = 'left';

      let y = 136 * scale;
      const lineH = 33 * scale;
      for (const line of pages[safe - 1]) {
        const isHeading = /^#{1,3}\s+/.test(line);
        ctx.fillStyle = isHeading ? '#f8fafc' : '#cbd5e1';
        ctx.font = isHeading
          ? `700 ${Math.round(24 * scale)}px "Space Grotesk", sans-serif`
          : `400 ${Math.round(19 * scale)}px "Inter", sans-serif`;
        ctx.fillText(line.replace(/^#{1,3}\s+/, ''), 72 * scale, y);
        y += lineH;
      }

      return canvasToBlobUrl(canvas, !isThumb, 0.78);
    });
  };

  return {
    id: fingerprintFile(file.name, file.size, String(pages.length)),
    title,
    sourceType: 'text',
    pageCount: pages.length,
    aspectRatio: 0.72,
    outline,
    renderPage,
    search: async (query) => {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      const matches: SearchMatch[] = [];
      pages.forEach((pg, idx) => {
        const joined = pg.join(' ');
        const pos = joined.toLowerCase().indexOf(q);
        if (pos !== -1 && matches.length < 80) {
          matches.push({
            page: idx + 1,
            snippet: joined.slice(Math.max(0, pos - 30), pos + 65).trim(),
          });
        }
      });
      return matches;
    },
    getSearchHighlights: async (pageNumber, query) => {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      const safe = Math.max(1, Math.min(pages.length, pageNumber));
      const pageLines = pages[safe - 1] ?? [];
      const rects: SearchHighlightRect[] = [];

      const baseW = 1000;
      const baseH = Math.round(1000 / 0.72);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return [];

      let y = 136;
      const lineH = 33;
      for (const rawLine of pageLines) {
        const isHeading = /^#{1,3}\s+/.test(rawLine);
        const displayLine = rawLine.replace(/^#{1,3}\s+/, '');
        const lowerLine = displayLine.toLowerCase();
        ctx.font = isHeading
          ? '700 24px "Space Grotesk", sans-serif'
          : '400 19px "Inter", sans-serif';

        let from = 0;
        while (from < lowerLine.length) {
          const idx = lowerLine.indexOf(q, from);
          if (idx === -1) break;
          from = idx + Math.max(1, q.length);
          const prefixW = ctx.measureText(displayLine.slice(0, idx)).width;
          const matchW = ctx.measureText(displayLine.slice(idx, idx + q.length)).width;
          const fontH = isHeading ? 26 : 21;
          rects.push({
            x: Math.max(0, (72 + prefixW - 3) / baseW),
            y: Math.max(0, (y - fontH * 0.85) / baseH),
            w: Math.min(1, (matchW + 6) / baseW),
            h: (fontH * 1.15) / baseH,
          });
        }
        y += lineH;
      }
      return rects;
    },
    destroy: () => cache.clear(),
  };
}

export async function openBookFromFiles(files: File[]): Promise<BookDocument> {
  if (files.length === 0) {
    throw new Error('No files selected.');
  }

  const pdfFile = files.find((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
  if (pdfFile) {
    return createPdfBook(pdfFile);
  }

  const archiveFile = files.find((f) => ARCHIVE_EXT_RE.test(f.name));
  if (archiveFile) {
    return createArchiveBook(archiveFile);
  }

  const imageFiles = files.filter((f) => f.type.startsWith('image/') || IMAGE_EXT_RE.test(f.name));
  if (imageFiles.length > 0) {
    return createImageBook(imageFiles);
  }

  const textFile = files.find((f) => f.type.startsWith('text/') || TEXT_EXT_RE.test(f.name));
  if (textFile) {
    return createTextBook(textFile);
  }

  throw new Error(
    'Unsupported file format. Drop a PDF, image files, a CBZ/ZIP archive, or a Markdown/Text file.'
  );
}

const DEMO_CHAPTERS = [
  'Orbital Architecture & Lattice Frames',
  'Photonic Memory & Zero-Latency Indexing',
  'Cryogenic Propulsion Topologies',
  'Autonomous Cartography of Deep Basins',
  'Sub-Surface Hydroponic Biomes',
  'Atmospheric Entry & Thermal Shielding',
  'Acoustic Holography & Spatial Fields',
  'Quantum Telemetry & Clock Drift',
  'Modular Habitat Structural Loads',
  'Solar Sail Vector Optimization',
  'Synthetic Material Fatigue Curves',
  'Archive Preservation & Long-Horizon Media',
];

/**
 * Generates an instant 1,200-page procedural sci-fi engineering codex
 * so users can immediately test 1,000+ page flipping, scrubbing, and thumbnails.
 */
export function createDemoBook(pageCount = 1200): BookDocument {
  const cache = new PageRenderCache(40);
  const thumbCache = new PageRenderCache(96);
  const pagesPerChapter = Math.floor(pageCount / DEMO_CHAPTERS.length);

  const outline: OutlineItem[] = [
    { title: 'Cover & Telemetry Overview', page: 1, level: 0 },
    ...DEMO_CHAPTERS.map((title, idx) => ({
      title: `Chapter ${idx + 1}: ${title}`,
      page: idx * pagesPerChapter + 2,
      level: 0,
    })),
  ];

  const renderPage = async (pageNumber: number, targetWidth: number): Promise<string> => {
    const safe = Math.max(1, Math.min(pageCount, pageNumber));
    const isThumb = targetWidth <= 320;
    const width = isThumb
      ? 280
      : Math.min(2400, Math.max(1600, Math.ceil(targetWidth / 400) * 400));
    const height = Math.round(width / 0.72);
    const targetCache = isThumb ? thumbCache : cache;

    return targetCache.getOrCompute(`${safe}@${width}`, async () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      const s = width / 960;
      const chapterIdx = Math.min(
        DEMO_CHAPTERS.length - 1,
        Math.floor(Math.max(0, safe - 2) / pagesPerChapter)
      );
      const chapterTitle = DEMO_CHAPTERS[chapterIdx];

      // Deep slate page background
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, safe === 1 ? '#070d1b' : '#0b1222');
      grad.addColorStop(1, safe === 1 ? '#0c1d36' : '#0e1729');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Fine blueprint grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
      ctx.lineWidth = Math.max(1, 1 * s);
      const step = 48 * s;
      for (let x = step; x < width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = step; y < height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      if (safe === 1) {
        // Futuristic Cover Page
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2 * s;
        ctx.strokeRect(48 * s, 48 * s, width - 96 * s, height - 96 * s);

        // Orbital rings illustration
        const cx = width / 2;
        const cy = height * 0.44;
        for (let r = 1; r <= 4; r++) {
          ctx.beginPath();
          ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 - r * 0.08})`;
          ctx.lineWidth = (r === 2 ? 2.5 : 1.5) * s;
          ctx.ellipse(cx, cy, (70 + r * 52) * s, (70 + r * 52) * s, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.fillStyle = '#38bdf8';
        ctx.arc(cx + 122 * s, cy - 88 * s, 8 * s, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.font = `700 ${Math.round(64 * s)}px "Space Grotesk", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('AETHER CODEX', cx, height * 0.72);

        ctx.fillStyle = '#38bdf8';
        ctx.font = `500 ${Math.round(24 * s)}px "Space Grotesk", sans-serif`;
        ctx.fillText('VOLUME IX — 1,200-PAGE EDITION', cx, height * 0.77);

        ctx.fillStyle = '#94a3b8';
        ctx.font = `400 ${Math.round(18 * s)}px "Inter", sans-serif`;
        ctx.fillText('Instant-scrubbing stress test for massive digital books', cx, height * 0.83);
        ctx.textAlign = 'left';
      } else {
        // Interior Technical Folio Page
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
        ctx.lineWidth = 1.5 * s;
        ctx.strokeRect(44 * s, 44 * s, width - 88 * s, height - 88 * s);

        // Header line
        ctx.fillStyle = '#38bdf8';
        ctx.font = `600 ${Math.round(16 * s)}px "Space Grotesk", sans-serif`;
        ctx.fillText(`CH.${String(chapterIdx + 1).padStart(2, '0')}  ${chapterTitle.toUpperCase()}`, 76 * s, 90 * s);

        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'right';
        ctx.fillText(`FOLIO ${String(safe).padStart(4, '0')} / ${pageCount}`, width - 76 * s, 90 * s);
        ctx.textAlign = 'left';

        ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.fillRect(76 * s, 108 * s, width - 152 * s, 1.5 * s);

        // Section title
        ctx.fillStyle = '#f1f5f9';
        ctx.font = `700 ${Math.round(34 * s)}px "Space Grotesk", sans-serif`;
        ctx.fillText(`Section ${chapterIdx + 1}.${(safe % pagesPerChapter) + 1}`, 76 * s, 174 * s);

        // Procedural geometric schematic unique to each page
        const boxX = 76 * s;
        const boxY = 216 * s;
        const boxW = width - 152 * s;
        const boxH = 390 * s;

        ctx.fillStyle = 'rgba(7, 13, 27, 0.72)';
        ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
        ctx.strokeRect(boxX, boxY, boxW, boxH);

        const cx = boxX + boxW / 2;
        const cy = boxY + boxH / 2;
        const seed = safe * 1.6180339;
        const spokes = 5 + (safe % 7);

        ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
        ctx.lineWidth = 2 * s;
        ctx.beginPath();
        for (let i = 0; i <= spokes * 2; i++) {
          const angle = (i / (spokes * 2)) * Math.PI * 2 + seed;
          const radius = (i % 2 === 0 ? 132 : 58 + ((safe * 13) % 45)) * s;
          const px = cx + Math.cos(angle) * radius;
          const py = cy + Math.sin(angle) * radius;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        // Waveform readout inside schematic
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1.5 * s;
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const px = boxX + 28 * s + (i / 40) * (boxW - 56 * s);
          const py = boxY + boxH - 42 * s + Math.sin(i * 0.45 + safe * 0.7) * 18 * s;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Clean technical paragraphs
        const paragraphs = [
          `Folio ${safe} documents high-density structural tolerances for ${chapterTitle.toLowerCase()}. Rendered pages are cached in a bounded LRU memory ring so jumping across 1,200+ pages stays instant.`,
          `Thermal load index ${(1.12 + ((safe * 17) % 85) / 100).toFixed(2)} kW/m² across primary nodal joints. Optical lattice alignment remains within ±${(0.004 + (safe % 9) * 0.001).toFixed(3)} rad under continuous orbital cycling.`,
          `Click either page edge, drag the bottom timeline scrubber, or press Arrow keys to flip seamlessly between spreads.`,
        ];

        ctx.fillStyle = '#cbd5e1';
        ctx.font = `400 ${Math.round(21 * s)}px "Inter", sans-serif`;
        let textY = 670 * s;

        for (const para of paragraphs) {
          const words = para.split(' ');
          let line = '';
          for (const word of words) {
            const test = line ? `${line} ${word}` : word;
            if (ctx.measureText(test).width > boxW) {
              ctx.fillText(line, boxX, textY);
              textY += 34 * s;
              line = word;
            } else {
              line = test;
            }
          }
          if (line) {
            ctx.fillText(line, boxX, textY);
            textY += 54 * s;
          }
        }

        // Bottom folio marker
        ctx.fillStyle = '#64748b';
        ctx.font = `500 ${Math.round(16 * s)}px "Space Grotesk", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`${safe}`, width / 2, height - 64 * s);
        ctx.textAlign = 'left';
      }

      return canvasToBlobUrl(canvas, !isThumb, 0.78);
    });
  };

  return {
    id: `demo::aether-codex::${pageCount}`,
    title: 'Aether Codex — Vol. IX',
    sourceType: 'demo',
    pageCount,
    aspectRatio: 0.72,
    outline,
    renderPage,
    search: async (query) => {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      const matches: SearchMatch[] = [];
      DEMO_CHAPTERS.forEach((chap, idx) => {
        if (chap.toLowerCase().includes(q)) {
          matches.push({
            page: idx * pagesPerChapter + 2,
            snippet: `Chapter ${idx + 1}: ${chap}`,
          });
        }
      });
      return matches;
    },
    destroy: () => {
      cache.clear();
      thumbCache.clear();
    },
  };
}
