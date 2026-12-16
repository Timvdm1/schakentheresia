import { useId } from 'react';

/** A pair of cut-paper knights over a perspective board, drawn for Clubavond. */
export function ClubPoster({ reversed }: { reversed: boolean }) {
  const pattern = useId();
  return <svg className="club-poster" viewBox="0 0 420 252" aria-hidden="true" focusable="false">
    <defs>
      <pattern id={pattern} patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(32)">
        <path d="M0 0V5" stroke="currentColor" strokeWidth="1.5" opacity=".55" />
      </pattern>
    </defs>
    <circle cx="210" cy="111" r="95" fill="var(--club-gold)" />
    <path d="M210 25v44m-27-33 10 23m44-23-10 23" stroke="var(--surface)" strokeWidth="1.75" opacity=".6" />
    <g fill="currentColor" opacity=".14">
      {[0, 1, 2, 3].map(row => {
        const y = [162, 175, 193, 218, 252];
        const w = [30, 36, 44, 56, 73];
        const x = (n: number, r: number) => 210 + n * w[r];
        return Array.from({ length: 8 }, (_, j) => {
          const n = -8 + j * 2 + row % 2;
          const a = row, b = row + 1;
          return <polygon key={row + '-' + n} points={[
            [x(n, a), y[a]], [x(n + 1, a), y[a]], [x(n + 1, b), y[b]], [x(n, b), y[b]],
          ].map(pair => pair.join(',')).join(' ')} />;
        });
      })}
    </g>
    {[0, 1].map(side => {
      const white = side === Number(reversed);
      return <g key={side} style={{ color: white ? '#20352D' : '#FFF9E8' }} transform={side ? 'translate(420 0) scale(-1 1)' : undefined}>
        <g fill={white ? '#FFF9E8' : '#20352D'} stroke="#20352D" strokeWidth="3" strokeLinejoin="round">
          <path d="M52 179C70 148 28 76 123 61l7-21 17 20 17-11-3 23 29 32-4 18-12 5-34-18 7 11 2 17c0 26 15 34 19 42Z" />
          <path d="M51 178h117l8 13H43Zm-8 13h133v10H43Z" />
        </g>
        <path d="M65 177C76 139 37 88 122 67c-57 34-32 73-43 110ZM48 189l6-9h110l6 9zM140 112c-16-2-26 6-37 18q-7 12-5 23 6-29 40-30z" fill={'url(#' + pattern + ')'} stroke="none" />
        <path d="M121 71Q82 91 89 128m77-34-13-7-8-1m-15 17 13 8m30 7 7-4M108 174q-8-27 21-40m2 38q-9-13 8-24" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <path d="m148 91 9 2-1 5-5 1ZM128 65l3-14 8 11z" fill="currentColor" />
        <circle cx="182" cy="107" r="2" fill="currentColor" />
      </g>;
    })}
    <path d="m210 87 4 11 10 4-10 4-4 11-4-11-10-4 10-4z" fill="#FFF9E8" />
  </svg>;
}

/** Draw the wreath first; the crown then settles on the scorecard. No blocking overlays. */
export function Seal({ tied }: { tied: boolean }) {
  return <svg viewBox="0 0 126 78" className="club-seal" aria-hidden="true">
    <circle className="club-disc" cx="63" cy="38" r="30" fill="var(--club-gold)" />
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5">
      {[0, 1].map(i => <g key={i} transform={i ? 'translate(126 0) scale(-1 1)' : undefined}>
        <path className="club-wreath" pathLength="1" d="M53 72Q14 61 24 20M38 65l-17-2m10-6-15-6m9-4-11-11m9-1-5-13m8-3 6-10"/>
      </g>)}
    </g>
    <g className="club-crown" stroke="#483516" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      {tied ? <path d="M51 33h24M51 43h24"/> :
        <path d="m46 29 10 8 7-13 7 13 10-8-4 19H50Zm6 24h22"/>}
    </g>
  </svg>;
}
