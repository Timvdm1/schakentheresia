/** A small chess engraving for the empty scoresheet. */
export function OpeningIllustration() {
  return (
    <svg viewBox="0 0 220 132" className="vs-engraving" aria-hidden="true" fill="none">
      <defs>
        <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M-1 1 1-1M0 4 4 0M3 5 5 3" stroke="currentColor" strokeWidth=".8" />
        </pattern>
      </defs>
      <g stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round">
        <g opacity=".43" strokeWidth=".9">
          <path d="m6 88 110 37 97-38M14 74l110 36 77-29M42 70l91 28 41-17M24 94l84-30 85 26M52 104l84-32 31 29M83 115l74-32" />
          <path d="m54 104 25-10 32 10-27 11zm57 0 23-10 30 10-25 10zm-85-10 24-9 29 9-25 10z" fill="currentColor" opacity=".23" stroke="none" />
        </g>
        <g fill="var(--surface)">
          <path d="M131 80q9-7 9-20h12q0 13 9 20zM129 84q0-5 5-5h24q5 0 5 5zM128 85h36v4h-36z" />
          <circle cx="146" cy="50" r="10.5" />
          <path d="M138 60h16v3h-16z" />
          <path d="M145 60q11-3 7-18 10 10-2 17zm1 4h6l6 14h-9z" fill="url(#hatch)" stroke="none" />
        </g>
        <g strokeWidth="2" fill="var(--surface)">
          <path d="M72 86q0-13 13-22 13-9 12-21l-8 9-10 4-5 7-10-3-3-8 15-21 2-8 7-1 3-13 9 10q30 4 35 35l-5-3 4 12-5-2 3 12-5-2v15z" />
          <path d="M69 86h57l5 8H64zM63 95h69v5H63z" />
        </g>
        <path d="M96 21q25 12 23 43-1 14 5 21h-16c-7-27 14-37-12-64ZM70 88h55l3 5H67z" fill="url(#hatch)" stroke="none" />
        <path d="m73 46 7-11 3-1m14 9 3-6M68 54l2-2m10-11 5-5 3 2-5 3zM81 80q1-7 10-13 10-7 12-17m15-14 3-2m0 8 4-2m-2 9 4-2" />
      </g>
    </svg>
  );
}
