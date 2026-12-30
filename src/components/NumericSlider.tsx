import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface NumericSliderProps {
  label: ReactNode;
  ariaLabel?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Minimum decimal places shown when not editing (default 2). */
  decimals?: number;
  /** Maximum decimal places preserved when user types higher precision (default 6). */
  maxDecimals?: number;
  /** Multiplier for display/editing (e.g. 100 to show 0..1 as 0..100%). Default 1. */
  displayScale?: number;
  /** Optional unit suffix shown next to the input (e.g. '%', '×', 'px'). */
  suffix?: string;
  /** Lower bound for typed values in internal units (defaults to `min`). */
  inputMin?: number;
  /** Upper bound for typed values in internal units (defaults to `max`; `null` = unbounded). */
  inputMax?: number | null;
  /** Reject typed values <= 0 (useful for strictly positive quantities like isovalue). */
  strictPositive?: boolean;
  /** Container className (default 'slider-field'). */
  className?: string;
  /** Header row className (default 'slider-head'). */
  headClassName?: string;
  /** Optional className on the label span. */
  labelClassName?: string;
  /** Optional token that cancels any active edit draft when changed. */
  resetKey?: unknown;
}

export function NumericSlider({
  label,
  ariaLabel,
  value,
  min,
  max,
  step,
  onChange,
  decimals = 2,
  maxDecimals = 6,
  displayScale = 1,
  suffix,
  inputMin,
  inputMax,
  strictPositive = false,
  className = 'slider-field',
  headClassName = 'slider-head',
  labelClassName,
  resetKey,
}: NumericSliderProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelEditRef = useRef(false);

  useEffect(() => {
    setDraft(null);
  }, [resetKey]);

  const formatDisplay = (internalVal: number): string => {
    const scaled = internalVal * displayScale;
    if (!Number.isFinite(scaled)) return (0).toFixed(decimals);
    const fixed = scaled.toFixed(decimals);
    if (Math.abs(Number(fixed) - scaled) < 1e-9) return fixed;
    return scaled.toFixed(maxDecimals).replace(/0+$/, '').replace(/\.$/, '');
  };

  const parseDraft = (raw: string): number | null => {
    let normalized = raw.trim().replace(',', '.');
    if (suffix) {
      const escaped = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      normalized = normalized.replace(new RegExp(`\\s*${escaped}$`, 'i'), '');
      if (suffix === '×') normalized = normalized.replace(/\s*x$/i, '');
    }
    if (!normalized) return null;
    const parsedDisplay = Number(normalized);
    if (!Number.isFinite(parsedDisplay)) return null;
    let internal = parsedDisplay / displayScale;
    if (strictPositive && internal <= 0) return null;
    const lo = inputMin !== undefined ? inputMin : min;
    const hi = inputMax === undefined ? max : inputMax;
    internal = Math.max(lo, internal);
    if (hi !== null) internal = Math.min(hi, internal);
    return Number(internal.toFixed(Math.max(maxDecimals, 6)));
  };

  const displayText = formatDisplay(value);

  const commitDraft = (raw: string | null) => {
    if (raw === null) return;
    const next = parseDraft(raw);
    if (next !== null && Math.abs(next - value) > 1e-9) {
      onChange(next);
    }
  };

  const computedAriaLabel = ariaLabel ?? (typeof label === 'string' ? label : undefined);

  return (
    <div className={className}>
      <div className={headClassName}>
        <span className={labelClassName}>{label}</span>
        <span className="slider-num-wrap">
          <input
            type="text"
            inputMode="decimal"
            className="slider-num-input mono-sm"
            aria-label={computedAriaLabel}
            value={draft ?? displayText}
            onFocus={(e) => {
              cancelEditRef.current = false;
              setDraft(displayText);
              e.currentTarget.select();
            }}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (cancelEditRef.current) {
                cancelEditRef.current = false;
                setDraft(null);
                return;
              }
              commitDraft(draft);
              setDraft(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                cancelEditRef.current = true;
                setDraft(null);
                e.currentTarget.blur();
              } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                const base = draft !== null ? parseDraft(draft) : value;
                const current = base !== null ? base : value;
                const delta = (e.shiftKey ? step / 10 : step) * (e.key === 'ArrowUp' ? 1 : -1);
                const lo = inputMin !== undefined ? inputMin : min;
                const hi = inputMax === undefined ? max : inputMax;
                let rawNext = current + delta;
                rawNext = Math.max(lo, rawNext);
                if (hi !== null) rawNext = Math.min(hi, rawNext);
                const next = Number(rawNext.toFixed(Math.max(maxDecimals, 6)));
                onChange(next);
                setDraft(formatDisplay(next));
              }
            }}
          />
          {suffix && <span className="slider-num-suffix mono-sm">{suffix}</span>}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => {
          setDraft(null);
          onChange(Number(e.target.value));
        }}
      />
    </div>
  );
}
