import React from 'react';
import {
  Crop,
  RotateCcw,
  ScanLine,
  SunMedium,
  Type,
  X,
} from 'lucide-react';
import type { ReaderDisplaySettings } from '../types/book';

interface DisplaySettingsPopoverProps {
  isOpen: boolean;
  settings: ReaderDisplaySettings;
  canTrimMargins: boolean;
  canSelectText: boolean;
  onChange: (next: ReaderDisplaySettings) => void;
  onReset: () => void;
  onClose: () => void;
}

export const DisplaySettingsPopover: React.FC<DisplaySettingsPopoverProps> = ({
  isOpen,
  settings,
  canTrimMargins,
  canSelectText,
  onChange,
  onReset,
  onClose,
}) => {
  if (!isOpen) return null;

  const update = (patch: Partial<ReaderDisplaySettings>) => {
    onChange({ ...settings, ...patch });
  };

  const isModified =
    settings.contrast !== 100 ||
    settings.brightness !== 100 ||
    settings.trimMargins ||
    settings.readingRuler ||
    settings.textSelectMode;

  return (
    <div className="fixed inset-0 z-40" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-hud fixed top-16 right-3 z-50 w-76 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-sky-400/25 bg-[#080d18]/95 p-4 text-slate-200 shadow-2xl sm:right-6"
      >
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SunMedium className="h-4 w-4 text-sky-400" />
            <h2 className="font-display text-sm font-semibold tracking-tight text-slate-100">
              Readability &amp; Display
            </h2>
          </div>

          <div className="flex items-center gap-1">
            {isModified && (
              <button
                type="button"
                onClick={onReset}
                title="Reset all display settings"
                className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-400 transition-colors duration-150 hover:bg-white/8 hover:text-sky-300"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close readability settings"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/8 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Toggle switches */}
        <div className="space-y-2">
          {canTrimMargins && (
            <button
              type="button"
              onClick={() => update({ trimMargins: !settings.trimMargins })}
              className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors duration-150 ${
                settings.trimMargins
                  ? 'border-sky-400/45 bg-sky-400/12 text-sky-100'
                  : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Crop className="h-4 w-4 shrink-0 text-sky-400" />
                <div>
                  <div className="text-xs font-medium">Trim White Margins</div>
                  <div className="text-[11px] text-slate-400">
                    Auto-crop borders for larger text
                  </div>
                </div>
              </div>
              <span
                className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors duration-150 ${
                  settings.trimMargins ? 'bg-sky-400' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full bg-slate-950 transition-transform duration-150 ${
                    settings.trimMargins ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          )}

          {canSelectText && (
            <button
              type="button"
              onClick={() => update({ textSelectMode: !settings.textSelectMode })}
              className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors duration-150 ${
                settings.textSelectMode
                  ? 'border-sky-400/45 bg-sky-400/12 text-sky-100'
                  : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Type className="h-4 w-4 shrink-0 text-sky-400" />
                <div>
                  <div className="text-xs font-medium">Selectable Text Layer</div>
                  <div className="text-[11px] text-slate-400">
                    Highlight &amp; copy text from PDF
                  </div>
                </div>
              </div>
              <span
                className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors duration-150 ${
                  settings.textSelectMode ? 'bg-sky-400' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full bg-slate-950 transition-transform duration-150 ${
                    settings.textSelectMode ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => update({ readingRuler: !settings.readingRuler })}
            className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors duration-150 ${
              settings.readingRuler
                ? 'border-sky-400/45 bg-sky-400/12 text-sky-100'
                : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <ScanLine className="h-4 w-4 shrink-0 text-sky-400" />
              <div>
                <div className="text-xs font-medium">Reading Focus Ruler</div>
                <div className="text-[11px] text-slate-400">
                  Dims outside your active reading line
                </div>
              </div>
            </div>
            <span
              className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors duration-150 ${
                settings.readingRuler ? 'bg-sky-400' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-slate-950 transition-transform duration-150 ${
                  settings.readingRuler ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Contrast & Brightness sliders */}
        <div className="mt-4 space-y-3 border-t border-slate-800/90 pt-3.5">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-slate-300">Contrast</span>
              <span className="tabular-nums font-medium text-sky-300">{settings.contrast}%</span>
            </div>
            <input
              type="range"
              aria-label="Page contrast"
              min={80}
              max={150}
              step={5}
              value={settings.contrast}
              onChange={(e) => update({ contrast: Number.parseInt(e.target.value, 10) })}
              className="quantum-scrubber w-full"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-slate-300">Brightness</span>
              <span className="tabular-nums font-medium text-sky-300">{settings.brightness}%</span>
            </div>
            <input
              type="range"
              aria-label="Page brightness"
              min={65}
              max={130}
              step={5}
              value={settings.brightness}
              onChange={(e) => update({ brightness: Number.parseInt(e.target.value, 10) })}
              className="quantum-scrubber w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
