import React, { useRef, useState } from 'react';
import { StickyNote, Trash2, X } from 'lucide-react';
import type { AnnotationTool, HighlightColor, PageNote, PageStroke } from '../types/book';

interface PageAnnotationOverlayProps {
  pageNumber: number;
  tool: AnnotationTool;
  activeColor: HighlightColor;
  notes: PageNote[];
  strokes: PageStroke[];
  onAddNote: (page: number, x: number, y: number, color: HighlightColor) => string;
  onUpdateNote: (id: string, text: string) => void;
  onDeleteNote: (id: string) => void;
  onAddStroke: (stroke: PageStroke) => void;
}

const STROKE_COLORS: Record<HighlightColor, string> = {
  cyan: 'rgba(56, 189, 248, 0.42)',
  amber: 'rgba(251, 191, 36, 0.42)',
  rose: 'rgba(251, 113, 133, 0.42)',
};

const PIN_STYLES: Record<HighlightColor, string> = {
  cyan: 'border-sky-300/70 bg-sky-400/25 text-sky-200 shadow-[0_0_14px_rgba(56,189,248,0.55)]',
  amber: 'border-amber-300/70 bg-amber-400/25 text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.55)]',
  rose: 'border-rose-300/70 bg-rose-400/25 text-rose-200 shadow-[0_0_14px_rgba(251,113,133,0.55)]',
};

export const PageAnnotationOverlay: React.FC<PageAnnotationOverlayProps> = ({
  pageNumber,
  tool,
  activeColor,
  notes,
  strokes,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onAddStroke,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [draftPoints, setDraftPoints] = useState<Array<{ x: number; y: number }> | null>(null);
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);

  const getNormalizedPoint = (e: React.PointerEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0.5, y: 0.5 };
    return {
      x: Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (tool === 'none') return;
    e.stopPropagation();

    if (tool === 'note') {
      const pt = getNormalizedPoint(e);
      const id = onAddNote(pageNumber, pt.x, pt.y, activeColor);
      setOpenNoteId(id);
      return;
    }

    if (tool === 'highlight') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = getNormalizedPoint(e);
      setDraftPoints([pt]);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (tool !== 'highlight' || !draftPoints) return;
    e.stopPropagation();
    const pt = getNormalizedPoint(e);
    setDraftPoints((prev) => (prev ? [...prev, pt] : [pt]));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (tool !== 'highlight' || !draftPoints) return;
    e.stopPropagation();
    if (draftPoints.length >= 2) {
      onAddStroke({
        id: `${pageNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        page: pageNumber,
        color: activeColor,
        points: draftPoints,
      });
    }
    setDraftPoints(null);
  };

  const allStrokes: Array<{ id: string; color: HighlightColor; points: Array<{ x: number; y: number }> }> =
    draftPoints
      ? [...strokes, { id: 'draft', color: activeColor, points: draftPoints }]
      : strokes;

  const isInteractive = tool !== 'none';

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onClick={(e) => {
        if (isInteractive) e.stopPropagation();
      }}
      className={`absolute inset-0 z-20 ${
        tool === 'highlight'
          ? 'cursor-crosshair'
          : tool === 'note'
          ? 'cursor-cell'
          : 'pointer-events-none'
      }`}
    >
      {/* Freehand Highlight Strokes */}
      {allStrokes.length > 0 && (
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {allStrokes.map((stroke) => {
            const d = stroke.points
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(p.x * 1000).toFixed(1)} ${(p.y * 1000).toFixed(1)}`)
              .join(' ');
            return (
              <path
                key={stroke.id}
                d={d}
                fill="none"
                stroke={STROKE_COLORS[stroke.color]}
                strokeWidth={22}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}
        </svg>
      )}

      {/* Glowing Sticky Note Pins */}
      {notes.map((note) => {
        const isOpen = openNoteId === note.id;
        const alignRight = note.x > 0.62;
        const alignBottom = note.y > 0.68;

        return (
          <div
            key={note.id}
            style={{ left: `${note.x * 100}%`, top: `${note.y * 100}%` }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute z-30 -translate-x-1/2 -translate-y-1/2"
          >
            <button
              type="button"
              onClick={() => setOpenNoteId(isOpen ? null : note.id)}
              title={note.text || 'Open note'}
              className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border backdrop-blur-md transition-transform duration-150 hover:scale-110 ${PIN_STYLES[note.color]}`}
            >
              <StickyNote className="h-3.5 w-3.5" />
            </button>

            {isOpen && (
              <div
                className={`glass-hud absolute z-40 w-60 rounded-xl border border-sky-400/35 bg-[#080e1c]/95 p-3 shadow-2xl ${
                  alignRight ? 'right-0' : 'left-0'
                } ${alignBottom ? 'bottom-9' : 'top-9'}`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="tabular-nums text-xs font-medium text-sky-300">
                    Page {pageNumber} note
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteNote(note.id);
                        setOpenNoteId(null);
                      }}
                      aria-label="Delete note"
                      className="cursor-pointer rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenNoteId(null)}
                      aria-label="Close note"
                      className="cursor-pointer rounded p-1 text-slate-400 hover:bg-white/10 hover:text-slate-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <textarea
                  autoFocus
                  rows={3}
                  value={note.text}
                  onChange={(e) => onUpdateNote(note.id, e.target.value)}
                  placeholder="Write your note..."
                  className="w-full resize-none rounded-lg border border-slate-700/80 bg-slate-950/80 px-2.5 py-2 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
