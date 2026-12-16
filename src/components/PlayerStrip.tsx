import { ClockBadge } from './ClockBadge';
import type { Color, PieceSetId, PieceType } from '../chess/types';

interface PlayerStripProps {
  color: Color;
  pieceSetId?: PieceSetId;
  name: string;
  subtitle?: string;
  connected?: boolean;
  showConnectionDot?: boolean;
  capturedPieces: PieceType[];
  advantage: number;
  clockBaseMs: number;
  clockAnchorMs: number;
  clockRunning: boolean;
  unlimited: boolean;
  isActiveTurn: boolean;
  premoveCount: number;
  onTimeout?: () => void;
}

export function PlayerStrip({
  color,
  pieceSetId = 'cburnett',
  name,
  subtitle,
  connected,
  showConnectionDot = false,
  capturedPieces,
  advantage,
  clockBaseMs,
  clockAnchorMs,
  clockRunning,
  unlimited,
  isActiveTurn,
  premoveCount,
  onTimeout,
}: PlayerStripProps) {
  const oppColor: Color = color === 'w' ? 'b' : 'w';

  return (
    <div className="flex items-center justify-between gap-3 h-11 sm:h-12">
      <div className="flex items-center gap-3 min-w-0">
        <span
          className="vs-avatar"
          style={{ backgroundColor: color === 'w' ? '#f3eddf' : '#a9a599' }}
        >
          <img
            src={`/pieces/${pieceSetId}/${color}N.svg`}
            alt=""
            className="w-7 h-7 object-contain select-none"
            draggable={false}
          />
        </span>

        <div className="min-w-0 flex flex-col justify-center">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-[15px] sm:text-base leading-tight truncate">
              {name}
            </span>
            {subtitle && (
              <span
                className="vs-num text-xs sm:text-sm font-medium shrink-0"
                style={{ color: 'var(--text-muted)' }}
              >
                {subtitle}
              </span>
            )}
            {showConnectionDot && (
              <span
                className="w-2 h-2 rounded-full shrink-0"
                title={connected ? 'Verbonden' : 'Niet verbonden'}
                style={{
                  backgroundColor: connected ? 'var(--connected-dot, #4ade80)' : '#71717a',
                }}
              />
            )}
            {premoveCount > 0 && (
              <span
                className="vs-num text-[11px] font-semibold px-1.5 py-0.5 rounded shrink-0"
                style={{
                  backgroundColor: 'var(--premove-badge, var(--sq-premove))',
                  color: '#FFFFFF',
                }}
              >
                {premoveCount}× premove
              </span>
            )}
          </div>

          <div className="flex items-center -space-x-1 mt-0.5 h-4 empty:hidden">
            {capturedPieces.slice(0, 14).map((pt, idx) => (
              <img
                key={`${pt}-${idx}`}
                src={`/pieces/${pieceSetId}/${oppColor}${pt.toUpperCase()}.svg`}
                alt=""
                className="w-4 h-4 opacity-90"
                draggable={false}
              />
            ))}
            {advantage > 0 && (
              <span
                className="vs-num text-xs font-semibold pl-2"
                style={{ color: 'var(--text-muted)' }}
              >
                +{advantage}
              </span>
            )}
          </div>
        </div>
      </div>

      <ClockBadge
        baseMs={clockBaseMs}
        anchorMs={clockAnchorMs}
        running={clockRunning}
        unlimited={unlimited}
        isActiveTurn={isActiveTurn}
        onTimeout={onTimeout}
      />
    </div>
  );
}
