import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  ChevronDown,
  ChevronUp,
  Minus,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { BookDocument } from '../types/book';

interface ReadAloudBarProps {
  isOpen: boolean;
  book: BookDocument;
  currentPage: number;
  onNextPage: () => void;
  onClose: () => void;
}

interface StoredReadAloudPrefs {
  rate: number;
  voiceURI: string;
  autoAdvance: boolean;
}

const PREFS_KEY = 'aetherfolio:read-aloud-prefs';
const SPEED_PRESETS = [0.8, 1.0, 1.2, 1.5, 1.75, 2.0];

// Legacy novelty or robotic OS voices to deprioritize when auto-picking
const ROBOTIC_VOICE_RE =
  /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|espeak|compact)\b/i;

// High-quality neural / enhanced / WaveNet voices across Chrome, Edge, Safari, macOS, iOS, Windows
const NATURAL_VOICE_RE =
  /(online \(natural\)|natural|neural|premium|enhanced|siri|google us english|google uk english|aria|jenny|guy|emma|andrew|ava|zoe|allison|samantha|daniel|serena|moira|tessa|karen)/i;

function loadPrefs(): StoredReadAloudPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { rate: 1.0, voiceURI: '', autoAdvance: true };
    const parsed = JSON.parse(raw) as Partial<StoredReadAloudPrefs>;
    const rate =
      typeof parsed.rate === 'number' && Number.isFinite(parsed.rate)
        ? Math.max(0.5, Math.min(2.5, Number(parsed.rate.toFixed(2))))
        : 1.0;
    return {
      rate,
      voiceURI: typeof parsed.voiceURI === 'string' ? parsed.voiceURI : '',
      autoAdvance: typeof parsed.autoAdvance === 'boolean' ? parsed.autoAdvance : true,
    };
  } catch {
    return { rate: 1.0, voiceURI: '', autoAdvance: true };
  }
}

function savePrefs(prefs: StoredReadAloudPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

function scoreVoice(voice: SpeechSynthesisVoice, preferredLang: string): number {
  const name = voice.name;
  const lang = voice.lang.toLowerCase();
  const basePref = preferredLang.split('-')[0].toLowerCase();
  let score = 0;

  // Language match
  if (lang === preferredLang.toLowerCase()) score += 45;
  else if (lang.startsWith(basePref)) score += 30;
  else if (lang.startsWith('en')) score += 15;

  // Neural / Premium / Enhanced tiers
  if (/online \(natural\)|neural/i.test(name)) score += 130;
  else if (/premium|siri/i.test(name)) score += 120;
  else if (/enhanced/i.test(name)) score += 105;
  else if (/google us english|google uk english/i.test(name)) score += 100;
  else if (/google /i.test(name)) score += 80;
  else if (NATURAL_VOICE_RE.test(name)) score += 65;

  // Penalize robotic novelty voices heavily
  if (ROBOTIC_VOICE_RE.test(name)) score -= 120;

  // Slight preference for non-local cloud neural voices when high-scoring
  if (!voice.localService && score > 50) score += 10;

  return score;
}

function isNaturalTierVoice(voice: SpeechSynthesisVoice): boolean {
  if (ROBOTIC_VOICE_RE.test(voice.name)) return false;
  return NATURAL_VOICE_RE.test(voice.name);
}

/**
 * Cleans raw PDF/Markdown text so TTS reads smoothly like an audiobook narrator
 * instead of stumbling over hyphenated line breaks, ligatures, or stray bullets.
 */
function prepareTextForSpeech(raw: string): string[] {
  let text = raw
    // Fix common PDF ligatures
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    // Remove soft hyphens & zero-width chars
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, '')
    // Rejoin hyphenated PDF line breaks ("connec-\n tion" -> "connection")
    .replace(/([A-Za-z])-\s*[\r\n]+\s*([A-Za-z])/g, '$1$2')
    // Replace bullet/box symbols with a soft pause
    .replace(/[•▪■◆●◦]/g, ', ')
    // Normalize em-dashes so TTS pauses naturally
    .replace(/\s*[—–]\s*/g, ', ')
    // Collapse multiple spaces/newlines
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return [];

  // Protect common abbreviations from splitting sentences prematurely
  const protectedText = text.replace(
    /\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|Fig|No|Vol|Ch|pp|e\.g|i\.e|U\.S|U\.K)\./gi,
    '$1<DOT>'
  );

  const rawSentences =
    protectedText
      .match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g)
      ?.map((s) => s.replace(/<DOT>/g, '.').trim())
      .filter((s) => s.length > 0 && /[A-Za-z0-9]/.test(s)) ?? [text];

  // Keep chunks under ~220 chars so Chrome/Safari cloud neural voices never stall mid-sentence
  const chunks: string[] = [];
  for (const sentence of rawSentences) {
    if (sentence.length <= 220) {
      chunks.push(sentence);
      continue;
    }
    const subParts = sentence.split(/(?<=[,;:])\s+/);
    let buf = '';
    for (const part of subParts) {
      if (buf && buf.length + part.length + 1 > 210) {
        chunks.push(buf.trim());
        buf = part;
      } else {
        buf = buf ? `${buf} ${part}` : part;
      }
    }
    if (buf.trim()) chunks.push(buf.trim());
  }

  return chunks;
}

export const ReadAloudBar: React.FC<ReadAloudBarProps> = ({
  isOpen,
  book,
  currentPage,
  onNextPage,
  onClose,
}) => {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'empty'>('idle');
  const [rate, setRate] = useState<number>(initialPrefs.rate);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(initialPrefs.autoAdvance);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>(initialPrefs.voiceURI);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chunkProgress, setChunkProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });
  const [supported] = useState(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window
  );

  const sessionIdRef = useRef(0);
  const pauseTimerRef = useRef<number | null>(null);
  const chunksRef = useRef<string[]>([]);
  const currentChunkIdxRef = useRef(0);
  const loadedPageRef = useRef<number | null>(null);
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const autoAdvanceRef = useRef(autoAdvance);
  autoAdvanceRef.current = autoAdvance;
  const onNextPageRef = useRef(onNextPage);
  onNextPageRef.current = onNextPage;
  const shouldContinueOnPageChangeRef = useRef(false);

  // Load & rank available browser/OS voices (async on Chrome/Edge/Safari)
  useEffect(() => {
    if (!supported) return;
    const preferredLang = navigator.language || 'en-US';

    const loadAvailableVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (!list || list.length === 0) return;

      const sorted = [...list].sort(
        (a, b) => scoreVoice(b, preferredLang) - scoreVoice(a, preferredLang)
      );
      setVoices(sorted);

      setSelectedVoiceURI((prev) => {
        if (prev && sorted.some((v) => v.voiceURI === prev)) return prev;
        return sorted[0]?.voiceURI || '';
      });
    };

    loadAvailableVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadAvailableVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadAvailableVoices);
    };
  }, [supported]);

  const activeVoice = useMemo(
    () => voices.find((v) => v.voiceURI === selectedVoiceURI) || voices[0] || null,
    [voices, selectedVoiceURI]
  );
  const activeVoiceRef = useRef<SpeechSynthesisVoice | null>(activeVoice);
  activeVoiceRef.current = activeVoice;

  const { naturalVoices, standardVoices } = useMemo(() => {
    const nat: SpeechSynthesisVoice[] = [];
    const std: SpeechSynthesisVoice[] = [];
    for (const v of voices) {
      if (isNaturalTierVoice(v)) nat.push(v);
      else std.push(v);
    }
    return { naturalVoices: nat, standardVoices: std };
  }, [voices]);

  // Persist prefs whenever changed
  useEffect(() => {
    savePrefs({ rate, voiceURI: selectedVoiceURI, autoAdvance });
  }, [rate, selectedVoiceURI, autoAdvance]);

  const clearPauseTimer = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
  }, []);

  const stopSpeech = useCallback(() => {
    sessionIdRef.current += 1;
    clearPauseTimer();
    shouldContinueOnPageChangeRef.current = false;
    currentChunkIdxRef.current = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setStatus('idle');
    setChunkProgress((prev) => ({ current: 0, total: prev.total }));
  }, [clearPauseTimer]);

  const speakFromChunk = useCallback(
    (startIndex: number, speechRate: number, voice: SpeechSynthesisVoice | null) => {
      if (!supported) return;
      const chunks = chunksRef.current;
      if (chunks.length === 0) {
        setStatus('empty');
        return;
      }

      const mySession = ++sessionIdRef.current;
      clearPauseTimer();
      window.speechSynthesis.cancel();

      let idx = Math.max(0, Math.min(chunks.length - 1, startIndex));
      currentChunkIdxRef.current = idx;
      setStatus('playing');
      shouldContinueOnPageChangeRef.current = true;

      const speakNext = () => {
        if (sessionIdRef.current !== mySession) return;
        if (idx >= chunks.length) {
          if (autoAdvanceRef.current && currentPage < book.pageCount) {
            shouldContinueOnPageChangeRef.current = true;
            onNextPageRef.current();
          } else {
            shouldContinueOnPageChangeRef.current = false;
            currentChunkIdxRef.current = 0;
            setStatus('idle');
          }
          return;
        }

        currentChunkIdxRef.current = idx;
        setChunkProgress({ current: idx + 1, total: chunks.length });

        const utterance = new SpeechSynthesisUtterance(chunks[idx]);
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        }
        utterance.rate = speechRate;
        utterance.pitch = 1.0;

        utterance.onend = () => {
          if (sessionIdRef.current !== mySession) return;
          idx += 1;
          // Subtle natural breathing pause between sentences (scales with speed)
          const breathMs = Math.round(150 / Math.max(0.75, speechRate));
          pauseTimerRef.current = window.setTimeout(() => {
            pauseTimerRef.current = null;
            speakNext();
          }, breathMs);
        };

        utterance.onerror = (ev) => {
          if (ev.error === 'canceled' || ev.error === 'interrupted') return;
          if (sessionIdRef.current === mySession) {
            setStatus('idle');
          }
        };

        window.speechSynthesis.speak(utterance);
      };

      speakNext();
    },
    [supported, clearPauseTimer, currentPage, book.pageCount]
  );

  const loadAndSpeakPage = useCallback(
    async (startIdx = 0, overrideRate?: number, overrideVoice?: SpeechSynthesisVoice | null) => {
      if (!supported || !book.getPageText) return;
      const mySession = ++sessionIdRef.current;
      clearPauseTimer();
      window.speechSynthesis.cancel();
      setStatus('loading');

      try {
        const text = await book.getPageText(currentPage);
        if (sessionIdRef.current !== mySession) return;

        const chunks = prepareTextForSpeech(text);
        chunksRef.current = chunks;
        loadedPageRef.current = currentPage;
        setChunkProgress({ current: 0, total: chunks.length });

        if (chunks.length === 0) {
          setStatus('empty');
          return;
        }

        speakFromChunk(
          startIdx,
          overrideRate ?? rateRef.current,
          overrideVoice !== undefined ? overrideVoice : activeVoiceRef.current
        );
      } catch {
        if (sessionIdRef.current === mySession) {
          setStatus('idle');
        }
      }
    },
    [supported, book, currentPage, clearPauseTimer, speakFromChunk]
  );

  // Clean up on unmount or close
  useEffect(() => {
    if (!isOpen) {
      stopSpeech();
      setSettingsOpen(false);
    }
    return () => {
      clearPauseTimer();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isOpen, stopSpeech, clearPauseTimer]);

  // If currently playing and page changes, read the new page automatically
  useEffect(() => {
    if (!isOpen) return;
    loadedPageRef.current = null;
    if (shouldContinueOnPageChangeRef.current) {
      loadAndSpeakPage(0);
    } else {
      setChunkProgress({ current: 0, total: 0 });
      setStatus('idle');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, isOpen]);

  if (!isOpen) return null;

  const handlePlayPause = () => {
    if (!supported) return;
    if (status === 'playing') {
      clearPauseTimer();
      window.speechSynthesis.pause();
      setStatus('paused');
    } else if (status === 'paused') {
      window.speechSynthesis.resume();
      setStatus('playing');
    } else if (loadedPageRef.current === currentPage && chunksRef.current.length > 0) {
      speakFromChunk(currentChunkIdxRef.current, rate, activeVoice);
    } else {
      loadAndSpeakPage(0);
    }
  };

  const applyRate = (nextRaw: number) => {
    const clamped = Math.max(0.5, Math.min(2.5, Number(nextRaw.toFixed(2))));
    setRate(clamped);
    if (status === 'playing' && loadedPageRef.current === currentPage) {
      speakFromChunk(currentChunkIdxRef.current, clamped, activeVoice);
    }
  };

  const handleVoiceChange = (nextURI: string) => {
    setSelectedVoiceURI(nextURI);
    const nextVoice = voices.find((v) => v.voiceURI === nextURI) || null;
    if (status === 'playing' && loadedPageRef.current === currentPage) {
      speakFromChunk(currentChunkIdxRef.current, rate, nextVoice);
    }
  };

  const handleSkipSentence = (delta: number) => {
    if (loadedPageRef.current !== currentPage || chunksRef.current.length === 0) return;
    const nextIdx = Math.max(0, Math.min(chunksRef.current.length - 1, currentChunkIdxRef.current + delta));
    speakFromChunk(nextIdx, rate, activeVoice);
  };

  const shortVoiceName = activeVoice
    ? activeVoice.name
        .replace(/^Microsoft\s+/i, '')
        .replace(/^Google\s+/i, 'Google ')
        .replace(/\s+Online\s+\(Natural\).*$/i, ' · Natural')
        .replace(/\s+\(Enhanced\)/i, ' · Enhanced')
        .replace(/\s+\(Premium\)/i, ' · Premium')
    : 'System Voice';

  return (
    <div className="pointer-events-none fixed bottom-20 left-0 right-0 z-30 flex flex-col items-center gap-2 px-3 sm:bottom-22">
      {/* Expandable Voice & Speed Controls Popover */}
      {settingsOpen && supported && (
        <div className="glass-hud pointer-events-auto w-full max-w-md rounded-2xl border border-sky-400/35 bg-[#080d18]/96 p-4 text-xs text-slate-200 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-medium text-slate-100">
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              <span>Voice & Speed Settings</span>
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-white/8 hover:text-slate-100"
              aria-label="Close voice settings"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Voice selector */}
          <div className="mb-3.5">
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="read-aloud-voice" className="text-[11px] font-medium text-slate-300">
                Narrator Voice
              </label>
              {activeVoice && isNaturalTierVoice(activeVoice) && (
                <span className="rounded-full border border-emerald-400/35 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                  Natural
                </span>
              )}
            </div>
            <select
              id="read-aloud-voice"
              value={selectedVoiceURI}
              onChange={(e) => handleVoiceChange(e.target.value)}
              className="w-full cursor-pointer rounded-lg border border-slate-700/90 bg-slate-900/90 px-2.5 py-2 text-xs text-slate-100 outline-none focus:border-sky-400/60"
            >
              {naturalVoices.length > 0 && (
                <optgroup label="Recommended Natural Voices">
                  {naturalVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </optgroup>
              )}
              {standardVoices.length > 0 && (
                <optgroup label={naturalVoices.length > 0 ? 'Other System Voices' : 'Available Voices'}>
                  {standardVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {naturalVoices.length === 0 && (
              <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
                Tip: For the most human-sounding voice, open in Microsoft Edge (built-in Neural
                voices) or download an Enhanced/Premium voice in macOS/iOS Spoken Content settings.
              </p>
            )}
          </div>

          {/* Fine-grained speed slider */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-300">Reading Speed</span>
              <span className="tabular-nums font-semibold text-sky-300">{rate.toFixed(2).replace(/\.00$/, '.0')}x</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={rate}
              onChange={(e) => applyRate(Number(e.target.value))}
              aria-label="Reading speed slider"
              className="h-1.5 w-full cursor-pointer accent-sky-400"
            />
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {SPEED_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyRate(preset)}
                  className={`tabular-nums cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                    Math.abs(rate - preset) < 0.03
                      ? 'border-sky-400/60 bg-sky-400/20 text-sky-200'
                      : 'border-slate-700/80 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset}x
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Floating Read-Aloud Bar */}
      <div className="glass-hud pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-sky-400/35 bg-[#080d18]/92 px-3 py-2 text-xs text-slate-200 shadow-2xl sm:gap-2">
        <AudioLines
          className={`h-4 w-4 shrink-0 text-sky-400 ${status === 'playing' ? 'animate-pulse' : ''}`}
        />

        {!supported ? (
          <span className="text-slate-400">Read-aloud is not supported in this browser.</span>
        ) : (
          <>
            <button
              type="button"
              onClick={() => handleSkipSentence(-1)}
              disabled={status === 'idle' || chunkProgress.current <= 1}
              aria-label="Previous sentence"
              title="Previous sentence"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 disabled:opacity-30"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>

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
              onClick={() => handleSkipSentence(1)}
              disabled={
                status === 'idle' ||
                chunkProgress.total === 0 ||
                chunkProgress.current >= chunkProgress.total
              }
              aria-label="Next sentence"
              title="Next sentence"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 disabled:opacity-30"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={stopSpeech}
              disabled={status === 'idle'}
              aria-label="Stop reading"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300 disabled:opacity-30"
            >
              <Square className="h-3 w-3" />
            </button>

            <div className="h-4 w-px bg-slate-700/80" />

            {/* Instant - / Speed / + Stepper */}
            <div className="flex items-center rounded-lg border border-slate-700/80 bg-slate-900/80">
              <button
                type="button"
                onClick={() => applyRate(rate - 0.1)}
                disabled={rate <= 0.5}
                aria-label="Slower"
                title="Slower (-0.1x)"
                className="flex h-7 w-6 cursor-pointer items-center justify-center text-slate-300 hover:text-sky-300 disabled:opacity-30"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                title="Open speed & voice controls"
                className="tabular-nums cursor-pointer px-1.5 py-1 font-medium text-sky-300 hover:text-sky-200"
              >
                {rate.toFixed(1)}x
              </button>
              <button
                type="button"
                onClick={() => applyRate(rate + 0.1)}
                disabled={rate >= 2.5}
                aria-label="Faster"
                title="Faster (+0.1x)"
                className="flex h-7 w-6 cursor-pointer items-center justify-center text-slate-300 hover:text-sky-300 disabled:opacity-30"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            {/* Voice selector toggle */}
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              title="Choose narrator voice & speed"
              className={`flex max-w-[140px] cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-medium transition-colors duration-150 sm:max-w-[180px] ${
                settingsOpen
                  ? 'border-sky-400/50 bg-sky-400/15 text-sky-200'
                  : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-sky-400/40 hover:text-slate-100'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span className="truncate">{shortVoiceName}</span>
              {settingsOpen ? (
                <ChevronDown className="h-3 w-3 shrink-0" />
              ) : (
                <ChevronUp className="h-3 w-3 shrink-0" />
              )}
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

            <span className="hidden tabular-nums text-slate-400 md:inline">
              {status === 'empty'
                ? 'No text on page'
                : status === 'loading'
                ? 'Loading...'
                : status === 'playing' && chunkProgress.total > 0
                ? `${chunkProgress.current}/${chunkProgress.total} · p. ${currentPage}`
                : status === 'paused'
                ? 'Paused'
                : `p. ${currentPage}`}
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
          className="ml-0.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/8 hover:text-slate-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
