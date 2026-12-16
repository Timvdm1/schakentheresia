import { useEffect, useRef, useState } from 'react';

interface ClockBadgeProps {
  baseMs: number;
  running: boolean;
  anchorMs: number;
  unlimited: boolean;
  isActiveTurn: boolean;
  onTimeout?: () => void;
}

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 20_000) {
    const totalTenths = Math.ceil(clamped / 100);
    const secs = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins}:${String(remSecs).padStart(2, '0')}.${tenths}`;
  }
  const totalSecs = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function ClockBadge({
  baseMs,
  running,
  anchorMs,
  unlimited,
  isActiveTurn,
  onTimeout,
}: ClockBadgeProps) {
  const [displayMs, setDisplayMs] = useState(baseMs);
  const timeoutFiredRef = useRef(false);
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    timeoutFiredRef.current = false;
    setDisplayMs(running && !unlimited ? Math.max(0, baseMs - Math.max(0, Date.now() - anchorMs)) : baseMs);
  }, [baseMs, anchorMs, running, unlimited]);

  useEffect(() => {
    if (unlimited || !running) return;

    let rafId = 0;
    let lastShown = -1;

    const tick = () => {
      const elapsed = Math.max(0, Date.now() - anchorMs);
      const next = Math.max(0, baseMs - elapsed);
      const bucket = next < 20_000 ? Math.ceil(next / 100) : Math.ceil(next / 250);
      if (bucket !== lastShown) {
        lastShown = bucket;
        setDisplayMs(next);
      }
      if (next <= 0) {
        if (!timeoutFiredRef.current) {
          timeoutFiredRef.current = true;
          onTimeoutRef.current?.();
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [unlimited, running, baseMs, anchorMs]);

  if (unlimited) {
    return (
      <div
        className="vs-clock relative overflow-hidden vs-num h-10 sm:h-11 px-4 text-lg font-bold select-none flex items-center justify-center rounded-lg"
        style={{
          backgroundColor: isActiveTurn ? 'var(--clock-active-bg)' : 'var(--clock-idle-bg)',
          color: isActiveTurn ? 'var(--clock-active-fg)' : 'var(--clock-idle-fg)',
          minWidth: '96px',
        }}
      >
        {isActiveTurn && (
          <span
            className="vs-turn-light"
            style={{ backgroundColor: 'var(--time-accent, var(--accent))' }}
          />
        )}
        ∞
      </div>
    );
  }

  const lowTime = displayMs > 0 && displayMs < 15_000 && running;
  const zeroTime = displayMs <= 0;

  return (
    <div
      className={`vs-clock relative overflow-hidden vs-num h-10 sm:h-11 px-4 text-xl sm:text-2xl font-bold leading-none select-none flex items-center justify-end rounded-lg ${
        lowTime ? 'vs-low-time' : ''
      }`}
      style={{
        backgroundColor: zeroTime
          ? '#8E2020'
          : lowTime
          ? '#C83737'
          : isActiveTurn
          ? 'var(--clock-active-bg)'
          : 'var(--clock-idle-bg)',
        color: zeroTime || lowTime
          ? '#FFFFFF'
          : isActiveTurn
          ? 'var(--clock-active-fg)'
          : 'var(--clock-idle-fg)',
        minWidth: 'clamp(94px, 23vw, 115px)',
      }}
    >
      {isActiveTurn && !lowTime && !zeroTime && (
        <span
          className="vs-turn-light"
          style={{ backgroundColor: 'var(--time-accent, var(--accent))' }}
        />
      )}
      {formatClockMs(displayMs)}
    </div>
  );
}
