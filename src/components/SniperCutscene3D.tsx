import { useEffect, useRef } from 'react';
import type { CheckCutsceneEvent } from '../chess/checkInfo';
import { runSniperScene3d, type HudFrameState } from '../three/sniperScene3d';

interface SniperCutscene3DProps {
  event: CheckCutsceneEvent;
  flipped: boolean;
  onFinish: (eventId: number) => void;
}

export function SniperCutscene3D({ event, flipped, onFinish }: SniperCutscene3DProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const topBarRef = useRef<HTMLDivElement>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const scopeLayerRef = useRef<HTMLDivElement>(null);
  const scopeReticleRef = useRef<SVGGElement>(null);
  const lockRingRef = useRef<SVGGElement>(null);
  const zoomTextRef = useRef<HTMLSpanElement>(null);
  const statusTextRef = useRef<HTMLSpanElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLSpanElement>(null);
  const stampRef = useRef<HTMLDivElement>(null);

  const startMsRef = useRef(0);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    startMsRef.current = performance.now();

    const applyHud = (hud: HudFrameState) => {
      if (rootRef.current) {
        rootRef.current.style.opacity = hud.canvasOpacity.toFixed(3);
      }
      if (topBarRef.current) {
        topBarRef.current.style.transform = `translate3d(0, ${(-100 + hud.letterbox * 100).toFixed(1)}%, 0)`;
      }
      if (bottomBarRef.current) {
        bottomBarRef.current.style.transform = `translate3d(0, ${(100 - hud.letterbox * 100).toFixed(1)}%, 0)`;
      }
      if (scopeLayerRef.current) {
        scopeLayerRef.current.style.transform = `scale(${1 + (1 - hud.scopeOpacity) * 0.19})`;
        scopeLayerRef.current.style.opacity = hud.scopeOpacity.toFixed(3);
      }
      if (scopeReticleRef.current) {
        scopeReticleRef.current.style.transform = `translate(${hud.scopeOffsetX.toFixed(1)}px, ${hud.scopeOffsetY.toFixed(1)}px)`;
      }
      if (lockRingRef.current) {
        lockRingRef.current.style.transform = `rotate(${hud.lockRotDeg.toFixed(1)}deg) scale(${hud.lockScale.toFixed(3)})`;
      }
      if (zoomTextRef.current) {
        zoomTextRef.current.textContent = `${hud.scopeZoom.toFixed(1)}×`;
      }
      if (statusTextRef.current) {
        statusTextRef.current.textContent = hud.statusText;
      }
      if (flashRef.current) {
        flashRef.current.style.opacity = hud.flashOpacity.toFixed(3);
      }
      if (captionRef.current && hud.caption && captionRef.current.textContent !== hud.caption) {
        captionRef.current.textContent = hud.caption;
      }
      if (stampRef.current) {
        stampRef.current.style.opacity = hud.stampOpacity.toFixed(3);
        stampRef.current.style.transform = `translate3d(0, ${hud.stampLiftPx.toFixed(1)}px, 0)`;
      }
    };

    // Let the move land before scene construction and shader compilation.
    // The overlay can already be skipped while Three.js is waiting.
    let stopScene = () => {};
    const startTimer = window.setTimeout(() => {
      stopScene = runSniperScene3d({
        canvas,
        event,
        flipped,
        onHudFrame: applyHud,
        onFinish: () => onFinishRef.current(event.id),
      });
    }, 215);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopScene();
        onFinishRef.current(event.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(startTimer);
      window.removeEventListener('keydown', onKeyDown);
      stopScene();
    };
  }, [event, flipped]);

  const isMate = event.kind === 'checkmate';
  const primary = event.attackers[0];
  const primarySq = primary?.square ?? '';
  const distText = (primary?.distSquares ?? 1).toFixed(1);
  const formatLabel = (raw: string) =>
    raw ? raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase() : '';
  const pieceLabel = formatLabel(event.attackerPieceName);
  const winnerText = formatLabel(event.winnerLabel);

  const handleSkip = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const minGuardMs = isMate ? 220 : 0;
    if (performance.now() - startMsRef.current >= minGuardMs) {
      onFinish(event.id);
    }
  };

  return (
    <div
      ref={rootRef}
      onPointerDown={handleSkip}
      className="absolute inset-0 z-50 overflow-hidden cursor-pointer select-none"
      style={{ opacity: 0, borderRadius: 'var(--radius-board)', containerType: 'inline-size' }}
      title="Tik of druk Esc om over te slaan"
    >
      {/* Full-bleed real-time Three.js WebGL2 Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* True Circular Optical Sniper Scope Aperture HUD */}
      <div
        ref={scopeLayerRef}
        className="absolute inset-0 pointer-events-none"
        style={{ opacity: 0 }}
      >
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
          <defs>
            <radialGradient id="vs-scope-glass" cx="50%" cy="50%" r="44%">
              <stop offset="68%" stopColor="rgba(16, 26, 36, 0)" />
              <stop offset="88%" stopColor="rgba(12, 22, 32, 0.28)" />
              <stop offset="97%" stopColor="rgba(5, 8, 12, 0.92)" />
              <stop offset="100%" stopColor="#040507" />
            </radialGradient>
            <mask id="vs-scope-mask">
              <rect width="1000" height="1000" fill="white" />
              <circle cx="500" cy="500" r="395" fill="black" />
            </mask>
          </defs>

          {/* Opaque darkened outer scope housing */}
          <rect width="1000" height="1000" fill="rgba(4, 5, 7, 0.94)" mask="url(#vs-scope-mask)" />
          {/* Optical lens interior falloff */}
          <circle cx="500" cy="500" r="395" fill="url(#vs-scope-glass)" />
          {/* Machined inner lens rim */}
          <circle cx="500" cy="500" r="395" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="4" />
          <circle cx="500" cy="500" r="384" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />

          {/* Moving Crosshair + Mil-Dots + Locking Brackets */}
          <g ref={scopeReticleRef}>
            {/* Thick outer German post bars */}
            <line x1="105" y1="500" x2="310" y2="500" stroke="#080A0C" strokeWidth="6.5" />
            <line x1="690" y1="500" x2="895" y2="500" stroke="#080A0C" strokeWidth="6.5" />
            <line x1="500" y1="690" x2="500" y2="895" stroke="#080A0C" strokeWidth="6.5" />

            {/* Fine precision hairlines */}
            <line x1="115" y1="500" x2="478" y2="500" stroke="rgba(255,255,255,0.68)" strokeWidth="1.4" />
            <line x1="522" y1="500" x2="885" y2="500" stroke="rgba(255,255,255,0.68)" strokeWidth="1.4" />
            <line x1="500" y1="115" x2="500" y2="478" stroke="rgba(255,255,255,0.68)" strokeWidth="1.4" />
            <line x1="500" y1="522" x2="500" y2="885" stroke="rgba(255,255,255,0.68)" strokeWidth="1.4" />

            {/* Mil-Dot rangefinder stadia ticks */}
            {[-180, -135, -90, -45, 45, 90, 135, 180].map((d) => (
              <g key={d}>
                <line
                  x1={500 + d}
                  y1={492}
                  x2={500 + d}
                  y2={508}
                  stroke="rgba(255,255,255,0.78)"
                  strokeWidth={Math.abs(d) % 90 === 0 ? '2' : '1.3'}
                />
                <line
                  x1={492}
                  y1={500 + d}
                  x2={508}
                  y2={500 + d}
                  stroke="rgba(255,255,255,0.78)"
                  strokeWidth={Math.abs(d) % 90 === 0 ? '2' : '1.3'}
                />
              </g>
            ))}

            {/* Rotating Tactical Acquisition Ring */}
            <g ref={lockRingRef} style={{ transformOrigin: '500px 500px' }}>
              <circle
                cx="500"
                cy="500"
                r="116"
                fill="none"
                stroke="var(--sq-premove-border)"
                strokeWidth="2.4"
                strokeDasharray="44 36"
                opacity="0.92"
              />
              <path d="M428 428 L454 428 M428 428 L428 454" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
              <path d="M572 428 L546 428 M572 428 L572 454" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
              <path d="M428 572 L454 572 M428 572 L428 546" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
              <path d="M572 572 L546 572 M572 572 L572 546" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
            </g>

            {/* Illuminated center dot */}
            <circle cx="500" cy="500" r="6" fill="var(--sq-premove-border)" opacity="0.95" />
            <circle cx="500" cy="500" r="2.2" fill="#FFFFFF" />
          </g>
        </svg>

        {/* Crisp optical rangefinder telemetry inside lower scope ring */}
        <div
          className="vs-num absolute left-1/2 -translate-x-1/2 bottom-[13%] flex items-center gap-[1.6cqw] whitespace-nowrap px-3 py-1 text-[clamp(9px,2.4cqw,14px)] font-semibold rounded"
          style={{
            backgroundColor: 'rgba(8, 10, 14, 0.84)',
            color: '#FFFFFF',
          }}
        >
          <span ref={zoomTextRef} style={{ color: '#FFD69A' }}>
            1.0×
          </span>
          <span className="text-white/35">·</span>
          <span>{distText} velden</span>
          <span className="text-white/35">·</span>
          <span ref={statusTextRef}>{isMate ? 'Richten' : 'Schaak'}</span>
        </div>
      </div>

      {/* Cinematic Letterbox Bars */}
      <div
        ref={topBarRef}
        className="absolute inset-x-0 top-0 h-[9%] pointer-events-none flex items-center justify-between px-4"
        style={{
          backgroundColor: '#07080B',
          transform: 'translate3d(0, -100%, 0)',
        }}
      >
        <span ref={captionRef} className="vs-num text-xs font-medium text-white/85">
          {pieceLabel} {primarySq} → Koning {event.kingSquare}
        </span>
        <span className="text-xs font-semibold" style={{ color: '#FFD69A' }}>
          {isMate ? 'Schaakmat' : 'Schaak'}
        </span>
      </div>

      <div
        ref={bottomBarRef}
        className="absolute inset-x-0 bottom-0 h-[9%] pointer-events-none flex items-center justify-between px-4"
        style={{
          backgroundColor: '#07080B',
          transform: 'translate3d(0, 100%, 0)',
        }}
      >
        <span className="text-xs text-white/55">
          Klik of druk Esc om over te slaan
        </span>
        <span className="vs-num text-xs font-medium text-white/85">
          {isMate ? winnerText : `${distText} velden`}
        </span>
      </div>

      {/* Hitstop Kinetic Flash */}
      <div
        ref={flashRef}
        className="absolute inset-0 pointer-events-none"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at center, #FFFFFF 0%, #ffcd8b 30%, rgba(0,0,0,0) 72%)',
        }}
      />

      {/* Checkmate Stamp */}
      {isMate && (
        <div
          ref={stampRef}
          className="absolute inset-x-0 bottom-[9%] pt-[15%] pb-[5%] text-center pointer-events-none"
          style={{
            opacity: 0,
            paddingBottom: event.finale === 'escape' ? '1.8%' : undefined,
            background: 'linear-gradient(transparent, rgba(6, 8, 12, .94))',
          }}
        >
          <div className="text-[8cqw] font-bold tracking-[-.035em] text-white leading-none"
            style={{ fontSize: event.finale === 'escape' ? '6.5cqw' : undefined }}>
            Schaakmat
          </div>
          <div className="vs-num mt-[1.6cqw] text-[clamp(10px,2.6cqw,17px)] font-semibold text-[#FFD69A]">
            {winnerText} · {pieceLabel} {primarySq}
          </div>
        </div>
      )}
    </div>
  );
}

export default SniperCutscene3D;
