import type { Color } from '../../chess/types';
import { forkNet, mateNet } from './play';

function point(sq: string, side: Color) {
  const x = sq.charCodeAt(0) - 97;
  const y = 8 - Number(sq[1]);
  return side === 'w' ? { x: x + .5, y: y + .5 } : { x: 7.5 - x, y: 7.5 - y };
}

function Line({ a, b, side }: { a: string; b: string; side: Color }) {
  const from = point(a, side);
  const to = point(b, side);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const angle = Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
  return <g transform={'translate(' + from.x + ' ' + from.y + ') rotate(' + angle + ')'}>
    <path d={'M.28 0H' + (length - .23)} pathLength="1" className="ta-trace" />
    <circle cx=".28" cy="0" r=".065" fill="#135349" />
  </g>;
}

export function Diagram({ fen, side, fork }: { fen: string; side: Color; fork: boolean }) {
  const connections = fork ? forkNet(fen) : [];
  const net = fork ? null : mateNet(fen);
  if (!net && !connections.length) return null;
  const targets = [...new Set(connections.map(c => c.to))];
  const caption = net ? net.routes.map(r =>
    r.square + (r.blocker ? ' geblokkeerd' : ' gedekt vanaf ' + r.defender?.square),
  ) : connections.map(c => 'Van ' + c.from + ' naar ' + c.to);
  return <svg className="ta-diagram" viewBox="0 0 8 8" role="img" aria-label={caption.join('. ')}>
    {connections.map(c => <Line key={c.from + c.to} a={c.from} b={c.to} side={side} />)}
    {targets.map(sq => {
      const { x, y } = point(sq, side);
      return <circle key={sq} cx={x} cy={y} r=".445" stroke="#156251" strokeWidth=".065" fill="none" />;
    })}
    {net?.routes.map(r => {
      const { x, y } = point(r.square, side);
      return <g key={r.square}>
        {r.defender && <Line a={r.defender.square} b={r.square} side={side} />}
        <g transform={'translate(' + (x + .29) + ' ' + (y + .27) + ')'}>
          <circle r=".17" fill={r.blocker ? '#6d4931' : '#115a49'} stroke="white" strokeWidth=".022"/>
          {r.blocker
            ? <path d="M-.06-.06L.06.06M-.06.06L.06-.06" stroke="white" strokeWidth=".04" strokeLinecap="round" />
            : <circle r=".063" stroke="white" fill="none" strokeWidth=".04" />}
        </g>
      </g>;
    })}
  </svg>;
}

export function Target({ square, side, wrong = false }: { square: string; side: Color; wrong?: boolean }) {
  const { x, y } = point(square, side);
  return <svg viewBox="0 0 8 8" aria-hidden="true" className="ta-diagram">
    <g transform={'translate(' + x + ' ' + y + ')'} strokeLinecap="round" strokeWidth=".06" fill="none">
      <path d="M-.43-.19V-.43H-.19M.19-.43H.43V-.19M.43.19V.43H.19M-.19.43H-.43V.19"
        stroke={wrong ? '#bd2934' : '#1551ad'} className="ta-focus" />
    </g>
  </svg>;
}

export function Stamp() {
  return <svg viewBox="0 0 44 44" className="ta-stamp" aria-hidden="true">
    <circle cx="22" cy="22" r="20" fill="currentColor"/>
    <path d="M12 22L19 29L32 15" fill="none" stroke="var(--accent-fg)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength="1"/>
  </svg>;
}
