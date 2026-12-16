import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowClockwise, ArrowLeft, ArrowsDownUp, CaretLeft, CaretRight,
  ChartBar, Gear, Lightbulb, MagnifyingGlassPlus, Path, X,
} from '@phosphor-icons/react';
import {
  alternativeArrow, gradePracticeAttempt, makeReplay, nextReviewMoment, whiteShare,
  type ReplayFrame, type ReviewPerspective,
} from '../chess/reviewLesson';
import type { Color, EvalInfo, MoveRecord, PieceSetId, PromotionPiece } from '../chess/types';
import type { OpeningInfo } from '../chess/openings';
import type { GameReview as Report, ReviewedMove, MoveClass } from '../chess/review';
import { ChessBoard } from './ChessBoard';
import './game-review.css';

interface ReviewProps {
  review: Report | null;
  startFen: string;
  moves: readonly MoveRecord[];
  viewPly: number;
  onJumpToPly: (ply: number) => void;
  onClose: () => void;
  onRetry: () => void;
  whiteName: string;
  blackName: string;
  resultLabel?: string;
  light: boolean;
  onToggleLight: () => void;
  orientation: Color;
  onFlipBoard: () => void;
  pieceSetId: PieceSetId;
  showBestMoveArrow: boolean;
  opening?: OpeningInfo | null;
  error?: string | null;
}

type Lesson =
  | { at: number; kind: 'best' }
  | { at: number; kind: 'line'; base: 'before' | 'after'; frames: ReplayFrame[]; step: number; playing: boolean }
  | { at: number; kind: 'try'; hint: boolean; attempt?: { frame: ReplayFrame; matches: boolean } };

const grades = {
  brilliant: ['Briljant', '!!', '#087d7c'],
  great: ['Sterke zet', '!', '#336eb3'],
  best: ['Beste zet', '★', '#377741'],
  excellent: ['Uitstekend', '✓', '#467646'],
  good: ['Goed', '+', '#55705c'],
  book: ['Boekzet', '≡', '#88633d'],
  forced: ['Gedwongen', '→', '#5b6878'],
  inaccuracy: ['Onnauwkeurig', '?!', '#996403'],
  mistake: ['Fout', '?', '#ba4c14'],
  miss: ['Gemiste kans', '×', '#935185'],
  blunder: ['Blunder', '??', '#c23842'],
} as const satisfies Record<MoveClass, readonly [string, string, string]>;
const classOrder = Object.keys(grades) as MoveClass[];
const number = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 });
const noPremoves = { w: [], b: [] };
const noop = () => {};

function ReviewBadge({ classification, decorative = false }: { classification: MoveClass; decorative?: boolean }) {
  const [label, symbol, color] = grades[classification];
  return (
    <span className="vr-badge" data-grade={classification} role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined} aria-label={decorative ? undefined : label}
      style={{ backgroundColor: color }}>
      {symbol}
    </span>
  );
}

function ReviewBoardMarker({ move, orientation }: { move: ReviewedMove; orientation: Color }) {
  if (!/^[a-h][1-8]$/.test(move.to)) return null;
  const file = move.to.charCodeAt(0) - 97;
  const rank = Number(move.to[1]);
  const col = orientation === 'w' ? file : 7 - file;
  const row = orientation === 'w' ? 8 - rank : rank - 1;
  return (
    <div className="vr-marker" aria-hidden="true">
      <span key={move.ply} style={{ left: (col + .85) * 12.5 + '%', top: (row + .17) * 12.5 + '%' }}>
        <ReviewBadge classification={move.classification} decorative />
      </span>
    </div>
  );
}

function moveNumber(move: MoveRecord) {
  return Number(move.fen.split(' ')[5]) - Number(move.color === 'b');
}

function notation(move: MoveRecord) {
  return moveNumber(move) + (move.color === 'w' ? '. ' : '… ') + move.san;
}

function score(evaluation?: EvalInfo) {
  if (!evaluation) return '—';
  const { mate, cp } = evaluation;
  if (mate !== null) return mate === 0 ? 'Mat' : (mate > 0 ? '+' : '−') + 'M' + Math.abs(mate);
  if (cp === null) return '—';
  return (cp > 0 ? '+' : cp < 0 ? '−' : '') + (Math.abs(cp) / 100).toFixed(2).replace('.', ',');
}

const glyphs: Record<string, string> = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' };
function MoveFace({ san }: { san: string }) {
  const glyph = glyphs[san[0]];
  return <span data-san={san}>
    {glyph ? <><span className="sr-only">{san}</span>
      <span aria-hidden="true"><span className="vr-glyph">{glyph}</span>{san.slice(1)}</span></> : san}
  </span>;
}

function ReviewEval({ evaluation, orientation, winner }: {
  evaluation?: EvalInfo; orientation: Color; winner?: Color;
}) {
  const white = whiteShare(evaluation, winner);
  const own = orientation === 'w' ? white : 100 - white;
  const lead = white === 50 ? orientation : white > 50 ? 'w' : 'b';
  return (
    <div className="vr-evalbar" data-left={orientation} title={'Evaluatie voor wit: ' + score(evaluation)}
      role="img" aria-label={'Evaluatie voor wit: ' + score(evaluation)}>
      <div className="vr-eval-fill" style={{ '--half': own + '%' } as React.CSSProperties} />
      {evaluation && <span className="vr-eval-label" data-side={lead} data-near={lead === orientation}>
        {score(evaluation)}
      </span>}
    </div>
  );
}

function ReviewGraph({ report, ply, jump }: {
  report: Report; ply: number; jump: (ply: number) => void;
}) {
  const { moves, total, keyPlies } = report;
  if (!moves.length || !total) return null;
  const y = (ev: EvalInfo, winner?: Color) => 51 - whiteShare(ev, winner) * .46;
  const x = (n: number) => 4 + 352 * n / total;
  const values = [y(moves[0].before), ...moves.map(m => y(m.after, m.color))];
  const end = report.complete ? 360 : x(moves.length);
  const trace = values.map((v, i) => x(i) + ',' + v).join(' ');
  return (
    <div className="vr-graph">
      <span>Partijverloop</span>
      <div className="vr-plot">
        <svg viewBox="0 0 360 56" preserveAspectRatio="none" aria-hidden="true">
          <rect width={end} height="56" fill="#373934" />
          <polygon points={`0,56 0,${values[0]} ${trace} ${end},${values.at(-1)} ${end},56`} fill="#eceee1" />
          <path d="M0 28H360" stroke="#96999f" strokeDasharray="3 4" />
          <polyline points={trace} stroke="#899479" strokeWidth="1.25" fill="none" strokeLinejoin="round" />
          {keyPlies.map(i => moves[i - 1] && <circle key={i} cx={x(i)} cy={values[i]} r="3.1"
            fill={grades[moves[i - 1].classification][2]} stroke="white" />)}
          <g className="vr-cursor" style={{ transform: `translateX(${x(ply)}px)` }}>
            <path d="M0 0v56" stroke="white" strokeWidth="3" strokeOpacity=".65" />
            <path d="M0 0v56" stroke="#709f4a" strokeWidth="1.8" />
            {values[ply] !== undefined && <circle cy={values[ply]} r="3.5"
              stroke="white" strokeWidth="1.5" fill="#598749" />}
          </g>
        </svg>
        <input type="range" min={0} max={total} step={1} value={ply}
          aria-label="Kies een zet op de grafiek"
          aria-valuetext={moves[ply - 1] ? notation(moves[ply - 1]) : ply ? 'Nog niet beoordeeld' : 'Beginstelling'}
          onChange={event => jump(event.currentTarget.valueAsNumber)} />
      </div>
    </div>
  );
}

function PlayerScores({ report, jump }: { report: Report; jump: (ply: number) => void }) {
  const { accuracy, moves } = report;
  return (
    <>
      <table className="vr-scores" aria-label="Beoordelingen per speler">
        <thead>
          <tr><th scope="col">Nauwkeurigheid</th><th scope="col">Wit</th><th scope="col">Zwart</th></tr>
        </thead>
        <tbody>
          <tr className="vr-score-row">
            <th scope="row">{report.complete ? 'Gemiddeld' : 'Tussenstand'}</th>
            {(['w', 'b'] as const).map(side => <td key={side}>
              {accuracy[side] == null ? '—' : number.format(accuracy[side]) + '%'}
            </td>)}
          </tr>
          {classOrder.map(grade => {
            const inClass = moves.filter(m => m.classification === grade);
            if (!inClass.length && grade !== 'brilliant' && grade !== 'blunder') return null;
            return (
              <tr key={grade}>
                <th scope="row"><ReviewBadge classification={grade} decorative /> {grades[grade][0]}</th>
                {(['w', 'b'] as const).map(side => {
                  const matches = inClass.filter(m => m.color === side);
                  return <td key={side}>{matches.length ? <button type="button" onClick={() => jump(matches[0].ply)}
                    aria-label={(side === 'w' ? 'Wit' : 'Zwart') + ': ' + matches.length + ' × ' + grades[grade][0] +
                      '. Bekijk ' + notation(matches[0])}>{matches.length}</button> : 0}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <details className="vr-accuracy">
        <summary>Hoe wordt dit berekend?</summary>
        <p>Veldschaak schat hoeveel kansen je per zet verliest. Een zet dicht bij Stockfish’ beste keuze scoort hoger.
          Gedwongen zetten tellen niet mee.</p>
      </details>
    </>
  );
}

function Coach({
  move, lesson, evaluation, opening, total, progress, complete, ply, error,
  retry, hint, step,
}: {
  move?: ReviewedMove; lesson: Lesson | null; evaluation?: EvalInfo; opening?: OpeningInfo | null;
  total: number; progress: number; complete: boolean; ply: number; error?: string | null;
  retry: () => void; hint: () => void; step: (index: number) => void;
}) {
  let headline: React.ReactNode = 'Partijanalyse';
  let note: React.ReactNode = total ? (opening ? opening.name + ' · ' : '') +
    'Bekijk met Volgende de belangrijke zetten.' : 'Deze partij heeft geen zetten.';
  if (move) {
    headline = <>
      <ReviewBadge classification={move.classification} decorative />
      <MoveFace san={move.san} /> <span className="vr-impression">{grades[move.classification][0]}</span>
    </>;
    note = move.explanation;
  } else if (ply && total) {
    headline = 'Zet nog niet beoordeeld';
    note = 'Je kunt al door de partij bladeren.';
  }
  if (lesson?.kind === 'best' && move) {
    headline = <><ReviewBadge classification="best" decorative /><MoveFace san={move.bestSan} /> <span>Beste zet</span></>;
    note = 'De pijl wijst het alternatief voor ' + move.san + '. Kies Toon om de lijn te volgen.';
  }
  if (lesson?.kind === 'line') {
    headline = <><Path size={20} weight="bold" /> {lesson.base === 'before' ? 'Beste lijn' : 'Verwacht vervolg'}</>;
    note = <span className="vr-line">
      {lesson.frames.map((frame, i) => <button key={i} type="button"
        aria-current={lesson.step === i + 1 ? 'step' : undefined}
        onClick={() => step(i + 1)}>{frame.san}</button>)}
    </span>;
  }
  if (lesson?.kind === 'try') {
    headline = lesson.attempt?.matches ? 'Goed gevonden' : 'Vind de betere zet';
    note = lesson.attempt?.matches ? 'Je speelde ' + lesson.attempt.frame.san + '.'
      : lesson.attempt ? 'Dit was niet Stockfish’ voorkeurszet. Probeer opnieuw.'
        : 'Speel de zet op het bord.';
    if (!lesson.attempt && !lesson.hint) {
      note = <>{note} <button type="button" className="vr-hint" onClick={hint}>Hint</button></>;
    }
  }

  return (
    <div className="vr-coach-area">
      {error ? <div className="vr-progress" role="alert">
        <span>{error}</span><button type="button" onClick={retry}>Analyse opnieuw</button>
      </div> : !complete && total > 0 && <div className="vr-progress">
        <label htmlFor="vr-progress">Analyseert · {progress}/{total}</label>
        <progress id="vr-progress" value={progress} max={total} />
      </div>}
      <div aria-live="polite" aria-atomic="true">
        <article className="vr-coach" key={(lesson?.kind ?? 'game') + ply}>
          <div className="vr-coach-top"><h2>{headline}</h2>
            {evaluation && <span className="vr-eval-pip" title="Voordeel voor wit">{score(evaluation)}</span>}
          </div>
          <p>{note}</p>
        </article>
      </div>
    </div>
  );
}

function scrollToSelected(rail: HTMLDivElement, animate: boolean) {
  const active = rail.querySelector<HTMLElement>('[aria-current="step"]');
  const vertical = getComputedStyle(rail).display === 'grid';
  const left = !vertical && active ? active.offsetLeft + (active.offsetWidth - rail.clientWidth) / 2 : 0;
  const top = vertical && active ? active.offsetTop + (active.offsetHeight - rail.clientHeight) / 2 : 0;
  rail.scrollTo({ left, top, behavior: animate ? 'smooth' : 'instant' });
}

function MoveStrip({ moves, reviewed, ply, jump, lesson, step }: {
  moves: readonly MoveRecord[]; reviewed: readonly ReviewedMove[]; ply: number;
  jump: (n: number) => void; lesson: Lesson | null; step: (n: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const line = lesson?.kind === 'line' ? lesson : null;
  const cursor = line ? line.step : ply;
  const count = line ? line.frames.length : moves.length;
  const go = line ? step : jump;
  const last = useRef(cursor);
  useLayoutEffect(() => {
    const rail = strip.current;
    if (!rail) return;
    const smooth = Math.abs(last.current - cursor) > 0 && Math.abs(last.current - cursor) < 3 &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    last.current = cursor;
    scrollToSelected(rail, smooth);
  }, [cursor, line != null]);
  useEffect(() => {
    const rail = strip.current;
    if (!rail) return;
    const resize = new ResizeObserver(() => scrollToSelected(rail, false));
    resize.observe(rail);
    return () => resize.disconnect();
  }, []);
  return (
    <div className="vr-navigator">
      <button type="button" aria-label="Vorige zet" disabled={cursor <= 0} onClick={() => go(cursor - 1)}>
        <CaretLeft size={17} weight="bold" />
      </button>
      <div className="vr-moves" ref={strip} data-line={Boolean(line)}
        aria-label={line ? 'Zetten in de variant' : 'Zetten in de partij'}>
        {line ? <>
          <button type="button" onClick={() => go(0)} aria-current={cursor === 0 ? 'step' : undefined}>Stelling</button>
          {line.frames.map((frame, i) => <button key={i} type="button" onClick={() => go(i + 1)}
            aria-current={cursor === i + 1 ? 'step' : undefined}><MoveFace san={frame.san} /></button>)}
        </> : moves.map((move, i) => (
          <button type="button" key={i} onClick={() => go(i + 1)} aria-label={notation(move) +
            (reviewed[i] ? ' · ' + grades[reviewed[i].classification][0] : '')}
            aria-current={cursor === i + 1 ? 'step' : undefined} data-grade={reviewed[i]?.classification}
            data-side={move.color}>
            {(move.color === 'w' || i === 0) && <span className="vr-turn">{moveNumber(move)}{move.color === 'w' ? '.' : '…'}</span>}
            {reviewed[i] && <ReviewBadge classification={reviewed[i].classification} decorative />}
            <MoveFace san={move.san} />
          </button>
        ))}
      </div>
      <button type="button" aria-label="Volgende zet" disabled={cursor >= count} onClick={() => go(cursor + 1)}>
        <CaretRight size={17} weight="bold" />
      </button>
    </div>
  );
}

export function GameReview({
  review, startFen, moves, viewPly, onJumpToPly, onClose, onRetry, opening, error,
  whiteName, blackName, resultLabel, light, onToggleLight, orientation, onFlipBoard,
  pieceSetId, showBestMoveArrow,
}: ReviewProps) {
  const total = moves.length;
  const reviewed = review?.moves ?? [];
  const keys = review?.keyPlies ?? [];
  const current = reviewed[viewPly - 1];
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [panel, setPanel] = useState<'overview' | 'settings' | null>(null);
  const [perspective, setPerspective] = useState<ReviewPerspective>('both');
  const [showBadges, setShowBadges] = useState(true);
  const [showArrows, setShowArrows] = useState(showBestMoveArrow);
  const [activeMotion, setActiveMotion] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const active = lesson?.at === viewPly ? lesson : null;
  const line = active?.kind === 'line' ? active : null;
  const practice = active?.kind === 'try' ? active : null;
  const prevFen = moves[viewPly - 2]?.fen ?? startFen;
  const postFen = moves[viewPly - 1]?.fen ?? startFen;
  const starting = review?.moves[0]?.before;
  const after = viewPly === 0 ? starting : current?.after;
  const next = nextReviewMoment(viewPly, 1, reviewed, keys, perspective) ??
    (!keys.length ? nextReviewMoment(viewPly, 1, reviewed, reviewed.map(m => m.ply), perspective) : undefined);
  const playingFrame = line?.frames[line.step - 1] ?? practice?.attempt?.frame;
  const before = active?.kind === 'best' || !!practice || line?.base === 'before';
  const boardFen = playingFrame?.fen ?? (before ? prevFen : postFen);
  const displayEval = line?.step || (practice?.attempt && !practice.attempt.matches) ? undefined
    : before ? current?.before : after;
  const markedMove = !active && showBadges ? current : undefined;
  const bestContinuation = useMemo(() => current ? makeReplay(prevFen, current.before.pvUci) : [],
    [current, prevFen]);
  const actualContinuation = useMemo(() => current ? makeReplay(postFen, current.after.pvUci) : [],
    [current, postFen]);

  const lastMove = playingFrame ?? (!before ? moves[viewPly - 1] : undefined);
  const alternative = !active && current ? alternativeArrow(current, bestContinuation[0]) : null;
  // A hint and a deliberately requested alternative remain visible even
  // with automatic arrows turned off.
  const arrow = practice ? (practice.hint && !practice.attempt ? current?.bestUci : null)
    : active?.kind === 'best' ? current?.bestUci
    : line ? line.frames[line.step]?.uci
    : showArrows ? alternative ?? after?.bestMoveUci : null;

  function jump(ply: number) {
    setLesson(null);
    onJumpToPly(Math.max(0, Math.min(total, ply)));
  }

  function showLine() {
    if (line) {
      setLesson(line.base === 'before' ? { at: viewPly, kind: 'best' } : null);
      return;
    }
    const base = active?.kind === 'best' ? 'before' : 'after';
    const frames = base === 'before' ? bestContinuation : actualContinuation;
    if (frames.length) setLesson({ at: viewPly, kind: 'line', base, frames, step: 0, playing: activeMotion });
  }

  function setStep(n: number) {
    setLesson(previous => previous?.kind === 'line'
      ? { ...previous, step: Math.max(0, Math.min(previous.frames.length, n)), playing: false } : previous);
  }

  function beginPractice() {
    setLesson(practice && !practice.attempt ? null : { kind: 'try', at: viewPly, hint: false });
  }

  function practiceMove(from: string, to: string, promotion?: PromotionPiece) {
    if (!current || !practice || practice.attempt) return;
    const attempt = gradePracticeAttempt(prevFen, current, from, to, promotion);
    if (attempt) setLesson({ ...practice, attempt });
  }

  function goNext() {
    if (next != null) jump(next);
    else if (viewPly < total && review?.complete && perspective === 'both') jump(total);
    else setPanel('overview');
  }

  useEffect(() => {
    back.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setActiveMotion(!media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!line?.playing || !activeMotion || line.step >= line.frames.length || panel) return;
    const id = window.setTimeout(() => {
      setLesson(previous => previous === line ? { ...line, step: line.step + 1 } : previous);
    }, line.step === 0 ? 420 : 710);
    return () => window.clearTimeout(id);
  }, [line, activeMotion, panel]);

  useEffect(() => {
    if (!panel) return;
    const node = dialog.current;
    if (!node) return;
    const opener = document.activeElement;
    if (!node.open) node.showModal();
    return () => {
      if (node.open) node.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [panel]);

  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      const element = event.target as HTMLElement | null;
      if (event.defaultPrevented || panel || event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
          element?.closest('input,textarea,select,[contenteditable=true]')) return;
      if (event.key === 'Escape' && active) {
        setLesson(null);
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const delta = event.key === 'ArrowLeft' ? -1 : 1;
        if (line) setStep(line.step + delta);
        else jump(viewPly + delta);
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        jump(event.key === 'Home' ? 0 : total);
      } else if (!event.repeat && event.key.toLowerCase() === 'f') {
        onFlipBoard();
      }
    };
    window.addEventListener('keydown', navigate);
    return () => window.removeEventListener('keydown', navigate);
  });

  return (
    <main className="vr-screen" data-light={light}>
      <div className="vr-layout">
        <header className="vr-header">
          <button ref={back} type="button" aria-label="Terug naar de partij" title="Terug naar de partij" onClick={onClose}>
            <ArrowLeft size={20} weight="bold" />
          </button>
          <h1>Partijanalyse</h1>
          <button type="button" aria-label="Overzicht" title="Partijoverzicht" onClick={() => setPanel('overview')}>
            <MagnifyingGlassPlus size={19} weight="bold" />
          </button>
          <button type="button" aria-label="Analyse-instellingen" title="Analyse-instellingen" onClick={() => setPanel('settings')}>
            <Gear size={20} weight="fill" />
          </button>
        </header>

        <ReviewEval evaluation={displayEval} orientation={orientation}
          winner={displayEval?.mate === 0 ? current?.color : undefined} />

        <Coach move={current} lesson={active} evaluation={displayEval} opening={opening}
          total={total} progress={reviewed.length} complete={Boolean(review?.complete)} ply={viewPly}
          error={error} retry={onRetry} hint={() => practice && setLesson({ ...practice, hint: true })}
          step={setStep} />

        <div className="vr-board" data-grade={markedMove?.classification}
          title={showArrows && alternative ? 'Groene pijl: betere zet in de vorige stelling' : undefined}
          style={{ '--vr-grade': markedMove ? grades[markedMove.classification][2] : undefined } as React.CSSProperties}>
          <ChessBoard fen={boardFen} mode="local" orientation={orientation} pieceSetId={pieceSetId}
            interactive={Boolean(practice && !practice.attempt)} isViewingHistory={!practice}
            premoveQueues={noPremoves} lastMove={lastMove} bestMoveUci={arrow}
            showBestMoveArrow={Boolean(arrow)} onMove={practiceMove} onPremove={noop} onClearPremoves={noop} />
          {markedMove && <ReviewBoardMarker move={markedMove} orientation={orientation} />}
        </div>

        <div className="vr-desktop-info">
          <div className="vr-pair">
            <span>{whiteName}</span><i aria-hidden="true">·</i><span>{blackName}</span>
            {resultLabel && <small>{resultLabel}</small>}
          </div>
          {review && <ReviewGraph report={review} ply={viewPly} jump={jump} />}
          <button type="button" className="vr-open-overview" onClick={() => setPanel('overview')}>
            <ChartBar size={18} weight="bold" /> Partijoverzicht
          </button>
        </div>

        <MoveStrip moves={moves} reviewed={reviewed} ply={viewPly} lesson={active} jump={jump} step={setStep} />

        <nav className="vr-actions" aria-label="Partijanalyse bedienen">
          <button type="button" title="Laat de enginevariant zien"
            disabled={!line && (active?.kind === 'best' ? !bestContinuation.length : !actualContinuation.length)}
            aria-pressed={Boolean(line)} onClick={showLine}>
            <Path size={20} weight="bold" /><span>{line ? 'Verberg' : 'Toon'}</span>
          </button>
          <button type="button" title="Toon Stockfish’ beste zet"
            disabled={!current?.bestUci} aria-pressed={active?.kind === 'best'}
            onClick={() => setLesson(active?.kind === 'best' ? null : { at: viewPly, kind: 'best' })}>
            <MagnifyingGlassPlus size={21} weight="bold" /><span>Beste</span>
          </button>
          <button type="button" title="Probeer de zet zelf opnieuw"
            disabled={!current || current.bestUci === current.uci || current.loss <= 0}
            aria-pressed={Boolean(practice)} onClick={beginPractice}>
            <ArrowClockwise size={21} weight="bold" /><span>{practice && !practice.attempt ? 'Stop' : 'Opnieuw'}</span>
          </button>
          <button type="button" className="vr-next" onClick={goNext}>
            {next != null || (viewPly < total && review?.complete && perspective === 'both') ? 'Volgende' : 'Overzicht'}
          </button>
        </nav>

        {panel && <dialog ref={dialog} className="vr-dialog"
          aria-label={panel === 'settings' ? 'Analyse-instellingen' : 'Partijoverzicht'}
          onCancel={event => { event.preventDefault(); setPanel(null); }}
          onClick={event => { if (event.target === event.currentTarget) setPanel(null); }}>
          <div className="vr-dialog-pad">
            <div className="vr-dialog-head">
              <h2>{panel === 'settings' ? 'Analyse-instellingen' : 'Partijoverzicht'}</h2>
              <button type="button" onClick={() => setPanel(null)} aria-label="Sluiten"><X size={20} /></button>
            </div>
            {panel === 'settings' ? <div className="vr-settings">
              <label>Sleutelmomenten voor
                <select value={perspective} onChange={event => setPerspective(event.target.value as ReviewPerspective)}>
                  <option value="both">Wit en zwart</option><option value="w">Wit</option><option value="b">Zwart</option>
                </select>
              </label>
              <label>Zetbadges op het bord <input type="checkbox" checked={showBadges}
                onChange={event => setShowBadges(event.target.checked)} /></label>
              <label>Toon vervolg met pijl <input type="checkbox" checked={showArrows}
                onChange={event => setShowArrows(event.target.checked)} /></label>
              <button type="button" onClick={onFlipBoard}><ArrowsDownUp size={19} /> Bord omdraaien</button>
              <button type="button" onClick={onToggleLight}><Lightbulb size={19} /> {light ? 'Donker thema' : 'Licht thema'}</button>
            </div> : <>
              <p className="vr-dialog-sub">{whiteName} tegen {blackName}{resultLabel ? ' · ' + resultLabel : ''}</p>
              {review?.moves.length ? <>
                <ReviewGraph report={review} ply={viewPly} jump={p => { jump(p); setPanel(null); }} />
                <PlayerScores report={review} jump={p => { jump(p); setPanel(null); }} />
              </> : <p>{error ? 'Er is nog geen analyse beschikbaar.' : total ? 'De analyse loopt.' : 'Geen zetten om te beoordelen.'}</p>}
            </>}
          </div>
        </dialog>}
      </div>
    </main>
  );
}
