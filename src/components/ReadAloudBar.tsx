import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioLines, Pause, Play, Square, X } from 'lucide-react';
import type { BookDocument } from '../types/book';

interface ReadAloudBarProps {
  isOpen: boolean;
  book: BookDocument;
  currentPage: number;
  onNextPage: () => void;
  onClose: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export const ReadAloudBar: React.FC<ReadAloudBarProps> = ({
  isOpen,
  book,
  currentPage,
  onNextPage,
  onClose,
}) => {
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'empty'>('idle');
  const [rate, setRate] = useState(1);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [supported] = useState(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window
  );

  const sessionIdRef = useRef(0);
  const autoAdvanceRef = useRef(autoAdvance);
  autoAdvanceRef.current = autoAdvance;
  const onNextPageRef = useRef(onNextPage);
  onNextPageRef.current = onNextPage;
  const shouldContinueOnPageChangeRef = useRef(false);

  const stopSpeech = useCallback(() => {
    sessionIdRef.current += 1;
    shouldContinueOnPageChangeRef.current = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setStatus('idle');
  }, []);

  const speakCurrentPage = useCallback(
    async (speechRate: number) => {
      if (!supported || !book.getPageText) return;
      const mySession = ++sessionIdRef.current;
      window.speechSynthesis.cancel();
      setStatus('loading');

      try {
        const text = await book.getPageText(currentPage);
        if (sessionIdRef.current !== mySession) return;
        const cleaned = text.trim();
        if (!cleaned) {
          setStatus('empty');
          return;
        }

        // Split long pages into natural sentence chunks so mobile Safari / Chrome don't stall
        const sentences =
          cleaned.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ??
          [cleaned];

        let idx = 0;
        setStatus('playing');
        shouldContinueOnPageChangeRef.current = true;

        const speakNextChunk = () => {
          if (sessionIdRef.current !== mySession) return;
          if (idx >= sentences.length) {
            if (autoAdvanceRef.current && currentPage < book.pageCount) {
              shouldContinueOnPageChangeRef.current = true;
              onNextPageRef.current();
            } else {
              shouldContinueOnPageChangeRef.current = false;
              setStatus('idle');
            }
            return;
          }

          const utterance = new SpeechSynthesisUtterance(sentences[idx]);
          utterance.rate = speechRate;
          utterance.onend = () => {
            idx += 1;
            speakNextChunk();
          };
          utterance.onerror = (ev) => {
            if (ev.error === 'canceled' || ev.error === 'interrupted') return;
            if (sessionIdRef.current === mySession) {
              setStatus('idle');
            }
          };
          window.speechSynthesis.speak(utterance);
        };

        speakNextChunk();
      } catch {
        if (sessionIdRef.current === mySession) {
          setStatus('idle');
        }
      }
    },
    [supported, book, currentPage]
  );

  // Clean up on unmount or when closed
  useEffect(() => {
    if (!isOpen) {
      stopSpeech();
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isOpen, stopSpeech]);

  // If currently playing and the page flips (either automatically or manually), speak the new page
  useEffect(() => {
    if (!isOpen) return;
    if (shouldContinueOnPageChangeRef.current) {
      speakCurrentPage(rate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, isOpen]);

  if (!isOpen) return null;

  const handlePlayPause = () => {
    if (!supported) return;
    if (status === 'playing') {
      window.speechSynthesis.pause();
      setStatus('paused');
    } else if (status === 'paused') {
      window.speechSynthesis.resume();
      setStatus('playing');
    } else {
      speakCurrentPage(rate);
    }
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(rate);
    const nextRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setRate(nextRate);
    if (status === 'playing') {
      speakCurrentPage(nextRate);
    }
  };

  return (
    <div className="pointer-events-none fixed bottom-20 left-0 right-0 z-30 flex justify-center px-3 sm:bottom-22">
      <div className="glass-hud pointer-events-auto flex items-center gap-2 rounded-2xl border border-sky-400/35 bg-[#080d18]/92 px-3 py-2 text-xs text-slate-200 shadow-2xl">
        <AudioLines
          className={`h-4 w-4 shrink-0 text-sky-400 ${status === 'playing' ? 'animate-pulse' : ''}`}
        />

        {!supported ? (
          <span className="text-slate-400">Read-aloud is not supported in this browser.</span>
        ) : (
          <>
            <button
              type="button"
              onClick={handlePlayPause}
              aria-label={status === 'playing' ? 'Pause reading' : 'Read page aloud'}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-sky-500 text-slate-950 transition-colors duration-150 hover:bg-sky-400"
            >
              {status === 'playing' ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4 translate-x-[1px]" />
              )}
            </button>

            <button
              type="button"
              onClick={stopSpeech}
              disabled={status === 'idle'}
              aria-label="Stop reading"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 disabled:opacity-35"
            >
              <Square className="h-3.5 w-3.5" />
            </button>

            <div className="h-4 w-px bg-slate-700/80" />

            <button
              type="button"
              onClick={cycleSpeed}
              title="Reading speed"
              className="tabular-nums cursor-pointer rounded-md border border-slate-700/80 bg-slate-900/80 px-2 py-1 font-medium text-sky-300 transition-colors duration-150 hover:border-sky-400/50"
            >
              {rate}x
            </button>

            <button
              type="button"
              onClick={() => setAutoAdvance((v) => !v)}
              title="Automatically turn to the next page when finished"
              className={`cursor-pointer rounded-md border px-2 py-1 font-medium transition-colors duration-150 ${
                autoAdvance
                  ? 'border-sky-400/40 bg-sky-400/15 text-sky-200'
                  : 'border-slate-700/80 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              Auto-flip
            </button>

            <span className="hidden text-slate-400 sm:inline">
              {status === 'empty'
                ? 'No text on this page'
                : status === 'loading'
                ? 'Loading...'
                : status === 'playing'
                ? `Reading p. ${currentPage}`
                : status === 'paused'
                ? 'Paused'
                : `Ready · p. ${currentPage}`}
            </span>
          </>
        )}

        <button
          type="button"
          onClick={() => {
            stopSpeech();
            onClose();
          }}
          aria-label="Close read aloud bar"
          className="ml-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/8 hover:text-slate-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
