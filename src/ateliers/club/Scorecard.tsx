import { useState, useEffect, type CSSProperties } from 'react';
import type { Color } from '../../chess/types';
import { SEATS, colorName, displayPoints, formatTime, reasonLabel, seatOf, standings, type Series } from './series';

export function SeatBar({ color, name, active, millis, anchor, currentScore, timed }: {
  color: Color; name: string; active: boolean; millis: number; anchor: number | null;
  currentScore: number; timed: boolean;
}) {
  const start = active && timed ? anchor : null;
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (start === null) return;
    let id: number;
    function tick() {
      if (start === null) return;
      const at = performance.now();
      setNow(at);
      const left = millis - (at - start);
      if (left > 0) id = window.setTimeout(tick, left <= 10_000 ? 60 : 220);
    }
    tick();
    return () => window.clearTimeout(id);
  }, [start, millis]);
  const remaining = start !== null ? millis - Math.max(0, now - start) : millis;
  return <div className="club-seat" data-active={active}>
    <span className={'club-dot ' + (color === 'w' ? 'club-white' : 'club-black')} />
    <span className="club-side">{colorName(color)}</span>
    <strong dir="auto">{name}</strong>
    <span className="club-seat-score" aria-label={'Punten: ' + displayPoints(currentScore)}>{displayPoints(currentScore)}</span>
    {timed ? <span className="club-time" data-low={remaining <= 10_000} role="timer">{formatTime(remaining)}</span> :
      active && <span className="club-turn">Aan zet</span>}
  </div>;
}

export function Scorecard({ series, selected, onInspect }: {
  series: Series; selected: number; onInspect?: (index: number) => void;
}) {
  const { config, rounds } = series;
  const { points, cards, over } = standings(series);
  const numbers = Array.from({ length: config.limit }, (_, i) => i);
  return <div className="club-sheet" style={{ '--columns': config.limit } as CSSProperties}>
    <div className="club-sum" aria-label="Tussenstand">
      {SEATS.map(n => <div key={n} className="club-player">
        <bdi>{config.names[n]}</bdi>
        <strong className="club-digits" key={points[n]}>{displayPoints(points[n])}</strong>
      </div>)}
    </div>
    <div className="club-ribbon" aria-label="Score per ronde">
      {numbers.map(i => {
        const result = rounds[i]?.result;
        const white = config.names[seatOf(config, i, 'w')];
        const label = 'Ronde ' + (i + 1) + ': ' + (result ?
          cards[i].map((p, seat) => config.names[seat] + ' ' + displayPoints(p)).join(', ') +
          '. ' + white + ' met wit. ' + reasonLabel(result) : over ? 'niet nodig' : white + ' met wit');
        const content = <>
          <span>{i + 1}</span>
          {cards[i] ? <b className="club-imprint">{displayPoints(cards[i][0])} : {displayPoints(cards[i][1])}</b> :
            <b>{over ? '×' : '–'}</b>}
        </>;
        return onInspect && result
          ? <button type="button" key={i} className="club-mark" aria-pressed={i === selected} aria-label={label} title={label} onClick={() => onInspect(i)}>{content}</button>
          : <div key={i} className="club-mark" data-active={!over && i === selected} role="img" aria-label={label} title={label}>{content}</div>;
      })}
    </div>
  </div>;
}
