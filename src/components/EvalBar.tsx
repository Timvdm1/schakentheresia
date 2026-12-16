import { turnTiming } from './useBoardTurn';
import type { Color, EvalInfo } from '../chess/types';

interface EvalBarProps {
  evalInfo: EvalInfo | null;
  orientation: Color;
  matedBy?: Color;
}

export function EvalBar({ evalInfo, orientation, matedBy }: EvalBarProps) {
  let whitePercent = 50;
  let label = '0.0';

  if (evalInfo) {
    if (evalInfo.mate === 0 && matedBy) {
      whitePercent = matedBy === 'w' ? 100 : 0;
      label = 'Mat';
    } else if (evalInfo.mate !== null) {
      whitePercent = evalInfo.mate > 0 ? 100 : 0;
      label = `${evalInfo.mate > 0 ? '+' : '-'}M${Math.abs(evalInfo.mate)}`;
    } else if (evalInfo.cp !== null) {
      const pawns = evalInfo.cp / 100;
      const winProb = 1 / (1 + Math.exp(-0.42 * pawns));
      whitePercent = Math.max(4, Math.min(96, winProb * 100));
      const absStr = Math.abs(pawns) >= 10 ? Math.abs(pawns).toFixed(0) : Math.abs(pawns).toFixed(1);
      if (pawns > 0.05) label = `+${absStr}`;
      else if (pawns < -0.05) label = `-${absStr}`;
      else label = '0.0';
    }
  }

  const flipped = orientation === 'b';
  const topPercent = flipped ? whitePercent : 100 - whitePercent;
  const pillTopPercent = Math.max(8, Math.min(92, topPercent));
  const whiteTopPercent = flipped ? 0 : 100 - whitePercent;

  return (
    <div
      className="vs-eval-track relative w-4 sm:w-[18px] h-full select-none shrink-0 flex items-center justify-center"
      title={evalInfo ? `Stockfish diepte ${evalInfo.depth}` : 'Evaluatie laden...'}
    >
      {/* Sleek rounded vertical capsule bar — white fill glides smoothly on flip in sync with board */}
      <div
        className="relative w-full h-full overflow-hidden rounded-[6px]"
        style={{
          backgroundColor: '#22201E',
          boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)',
        }}
      >
        <div
          className="absolute inset-x-0"
          style={{
            top: `${whiteTopPercent}%`,
            height: `${whitePercent}%`,
            backgroundColor: '#F0EFEA',
            transition:
              `top ${turnTiming}, height ${turnTiming}`,
          }}
        />
      </div>

      {/* Crisp floating score pill anchored on the live split line */}
      <span
        className="vs-num absolute left-1/2 -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-[10px] font-bold leading-none whitespace-nowrap pointer-events-none z-10"
        style={{
          top: `${pillTopPercent}%`,
          backgroundColor: '#1B1A18',
          color: '#F2F1EE',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.45)',
          transition: `top ${turnTiming}`,
        }}
      >
        {label}
      </span>
    </div>
  );
}
