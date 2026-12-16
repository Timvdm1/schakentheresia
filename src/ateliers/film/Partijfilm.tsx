import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Chess, type Color } from 'chess.js';
import {
  ArrowLeft, ArrowUUpLeft, ArrowsDownUp, CaretLeft, CaretRight, DownloadSimple, Eye,
  FilmStrip, GitBranch, Path, Pause, Play, SkipBack, SkipForward, VideoCamera, X,
} from '@phosphor-icons/react';
import { loadPieceSetId, loadRecentGames } from '../../chess/storage';
import { coordsToSquare, parseFenToVirtualBoard } from '../../chess/premove';
import type { PieceSetId, PromotionPiece } from '../../chess/types';
import { ChessBoard } from '../../components/ChessBoard';
import {
  buildFilm, castlingRook, demos, duration, fromHistory, nextStep, playStep, side, toPgn, xy,
  type Film, type Shot,
} from './timeline';
import { canRecord, clipSeconds, recordClip } from './capture';
import './film.css';

const noMoves = { w: [], b: [] };
const noop = () => {};
const time = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const label = (shot: Shot) => shot.notation + ': ' + shot.title;
const frames = (n: number) => n === 1 ? '1 halve zet' : n + ' halve zetten';

// Chapter links and compare controls sit below the fold on a phone. After
// deliberately choosing one, reveal the position, not just its thumbnail.
function revealBoard() {
  const stage = document.querySelector<HTMLElement>('.pf-root .pf-stage');
  if (stage && stage.getBoundingClientRect().top < -8) {
    stage.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function SavePgn({ film, branch }: { film: Film; branch?: Branch }) {
  const [failed, setFailed] = useState(false);
  return (
    <button className="pf-soft" type="button" disabled={branch?.line.length === 0}
      title="Zetten met Nederlandse uitleg, zonder namen" onClick={() => {
        try {
          const text = toPgn(film, branch);
          download(new Blob([text], { type: 'application/x-chess-pgn;charset=utf-8' }),
            branch ? 'mijn-variant.pgn' : 'partijfilm.pgn');
          setFailed(false);
        } catch { setFailed(true); }
      }}>
      <DownloadSimple size={18}/>{failed ? 'Opnieuw proberen' : branch ? 'Variant als PGN' : 'PGN met uitleg'}
    </button>
  );
}

function VideoExport({ film, pieces, color, onStart }: {
  film: Film; pieces: PieceSetId; color: Color; onStart: () => void;
}) {
  const recording = useRef<AbortController | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const onHidden = () => {
      if (document.hidden && recording.current) {
        recording.current.abort();
        setError('Export gestopt. Houd dit tabblad open tijdens de opname.');
      }
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      recording.current?.abort();
      recording.current = null;
    };
  }, []);
  const save = async () => {
    if (recording.current) { recording.current.abort(); return; }
    const controller = new AbortController();
    recording.current = controller;
    setError('');
    onStart();
    setPercent(0);
    try {
      const file = await recordClip(film, pieces, color, setPercent, controller.signal);
      if (!controller.signal.aborted) download(file.blob, 'partijfilm.' + file.extension);
    } catch {
      if (!controller.signal.aborted) setError('Video maken lukt hier niet. Je kunt wel de PGN bewaren.');
    } finally {
      if (recording.current === controller) {
        recording.current = null;
        setPercent(null);
      }
    }
  };
  if (!canRecord()) return <span className="pf-unavailable">Deze browser kan geen video opslaan.</span>;
  return (
    <>
      <button className="pf-soft" type="button" onClick={save}
        title={percent === null ? 'Korte video met hoogtepunten, zonder namen of geluid' : 'Opname annuleren'}>
        {percent !== null
          ? <><X size={17} /> Stop · {percent}%</>
          : <><VideoCamera size={19} /> Video · {clipSeconds(film)} s</>}
      </button>
      {error && <p role="status">{error}</p>}
    </>
  );
}

// These thumbnails are crops of the actual shot, not stock illustrations. The
// preview of the original line in a variation shows the entire matching board.
function Still({ shot, pieces, color, size = 3 }: {
  shot: Shot; pieces: PieceSetId; color: Color; size?: 3 | 8;
}) {
  const board = useMemo(() => parseFenToVirtualBoard(shot.fen).squares, [shot.fen]);
  const center = xy(shot.move?.to ?? 'd2', color);
  const first = (position: number) => Math.min(8 - size, Math.max(0, position - 1));
  return (
    <span aria-hidden="true" className={'pf-still pf-still-' + size}>
      {Array.from({ length: size * size }, (_, i) => {
        const col = first(center.x) + i % size;
        const row = first(center.y) + Math.floor(i / size);
        const sq = coordsToSquare(color === 'w' ? col : 7 - col, color === 'w' ? 7 - row : row)!;
        const man = board.get(sq);
        return (
          <span key={sq} style={{ backgroundColor: (row + col) % 2 ? 'var(--sq-dark)' : 'var(--sq-light)' }}
            data-target={sq === shot.move?.to || undefined}>
            {man && <img loading="lazy" src={'/pieces/' + pieces + '/' + man.color + man.type.toUpperCase() + '.svg'} alt="" />}
          </span>
        );
      })}
    </span>
  );
}

// The trail fades at the moving piece, leaving its silhouette unobstructed.
function Traces({ shot, color, ghost = false }: { shot: Shot; color: Color; ghost?: boolean }) {
  const m = shot.move;
  if (!m) return null;
  const path = (from: string, to: string, jump = false) => {
    const a = xy(from, color), b = xy(to, color);
    const x = a.x * 100 + 50, y = a.y * 100 + 50;
    const destX = b.x * 100 + 50, destY = b.y * 100 + 50;
    const elbow = Math.abs(b.x - a.x) > 1 ? ' H' + destX : ' V' + destY;
    return 'M' + x + ' ' + y + (jump ? elbow : '') + ' L' + destX + ' ' + destY;
  };
  const castle = castlingRook(m);
  const dest = xy(m.to, color);
  return (
    <svg className="pf-traces" data-ghost={ghost || undefined} aria-hidden="true" viewBox="0 0 800 800">
      <path pathLength="100" d={path(m.from, m.to, m.piece === 'n')} />
      {castle && <path pathLength="100" d={path(castle.from, castle.to)} />}
      <rect x={dest.x * 100 + 3} y={dest.y * 100 + 3} width="94" height="94" rx="8" />
    </svg>
  );
}

function ChapterList({ film, step, pieces, color, onSeek }: {
  film: Film; step: number; pieces: PieceSetId; color: Color; onSeek: (step: number) => void;
}) {
  const selected = film.chapters.filter(i => i <= step).at(-1);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = list.current;
    const active = container?.querySelector<HTMLButtonElement>('[aria-current]');
    if (!container || !active) return;
    if (active.offsetTop < container.scrollTop) container.scrollTop = active.offsetTop;
    else if (active.offsetTop + active.offsetHeight > container.scrollTop + container.clientHeight) {
      container.scrollTop = active.offsetTop + active.offsetHeight - container.clientHeight;
    }
  }, [selected]);
  return (
    <div className="pf-scenes vs-scroll" aria-label="Scènes" role="group" ref={list}>
      {film.chapters.map(ply => {
        const shot = film.shots[ply];
        return (
          <button type="button" key={ply} aria-label={label(shot)}
            aria-current={ply === selected ? 'step' : undefined} onClick={() => onSeek(ply)}>
            <Still shot={shot} pieces={pieces} color={color} />
            <strong>{ply ? shot.title : 'Beginstelling'}</strong>
            <span>{shot.notation}</span>
          </button>
        );
      })}
    </div>
  );
}

function Timeline({ film, step, onSeek }: { film: Film; step: number; onSeek: (s: number) => void }) {
  const end = film.shots.length - 1;
  const pc = step * 100 / end + '%';
  return (
    <div className="pf-timeline" style={{ '--percent': pc } as CSSProperties}>
      <div className="pf-stops" aria-hidden="true">
        {film.chapters.map(ply =>
          <span key={ply} style={{ left: ply * 100 / end + '%' }} data-past={step >= ply || undefined} />
        )}
      </div>
      <input type="range" min={0} max={end} value={step} onChange={e => onSeek(e.currentTarget.valueAsNumber)}
        aria-label="Blader door de zetten" aria-valuetext={label(film.shots[step])} />
    </div>
  );
}

interface Branch {
  pivot: number;
  line: Shot[];
}

function Variation({ film, branch, pieces, color, onReturn }: {
  film: Film; branch: Branch; pieces: PieceSetId; color: Color; onReturn: () => void;
}) {
  const [line, setLine] = useState(branch.line);
  const [compare, setCompare] = useState(false);
  const [chosen, setChosen] = useState('');
  useEffect(revealBoard, [compare]);
  const [error, setError] = useState('');
  const { pivot } = branch;
  const current = line.at(-1) ?? film.shots[pivot];
  const counterpart = film.shots[pivot + Math.max(1, line.length)];
  const real = counterpart ?? film.shots.at(-1)!;
  const shown = compare ? real : current;
  const live = !current.result && !compare && current.ply < 2000;
  const choices = useMemo(() => live ? new Chess(current.fen).moves() : [], [current, live]);
  const updateLine = (next: Shot[]) => {
    setLine(next);
    setCompare(false);
    setChosen('');
    setError('');
  };
  const play = (step: string | { from: string; to: string; promotion?: PromotionPiece }) => {
    if (!live) return;
    const next = playStep(film, pivot, line, step);
    if (!next) { setError('Kies een geldige zet.'); return; }
    updateLine([...line, next]);
    if (typeof step === 'string') revealBoard();
  };
  return (
    <div className="pf-screen pf-variation">
      <section className="pf-stage">
        <div className="pf-board" aria-label={compare ? 'De echte partij' : 'Jouw speelbord'} role="group">
          <ChessBoard key={compare ? 'original' : 'branch'} fen={shown.fen} mode="stockfish"
            orientation={color} pieceSetId={pieces} playerColor={shown.turn} lastMove={shown.move}
            interactive={live} isViewingHistory={!live} premoveQueues={noMoves}
            onMove={(from, to, promotion) => play({ from, to, promotion })} onPremove={noop} onClearPremoves={noop} />
          {!compare && !line.length && <Traces shot={real} color={color} ghost />}
        </div>
        <div className="pf-branch-bar">
          <button type="button" className="pf-soft" onClick={onReturn}><ArrowLeft size={17}/> Terug naar film</button>
          <button type="button" className="pf-soft" disabled={line.length === 0}
            onClick={() => updateLine(line.slice(0, -1))}><ArrowUUpLeft size={17} /> Zet terug</button>
        </div>
      </section>
      <aside className="pf-panel">
        <div className="pf-story" aria-live="polite">
          <span className="pf-badge"><GitBranch size={16}/> {compare ? 'Echte partij' : 'Jouw variant'}</span>
          <h2>{compare ? real.title : current.result || current.ply >= 2000 ? 'Einde variant' : side(current.turn) + ' aan zet'}</h2>
          <p>{compare ? real.text : !line.length
            ? 'Speel een andere zet in plaats van ' + real.notation + '. Je speelt beide kleuren op een kopie.'
            : current.notation + '. ' + current.text}</p>
        </div>
        <button type="button" className="pf-compare" aria-pressed={compare} onClick={() => setCompare(!compare)}>
          <Still shot={compare ? current : real} pieces={pieces} color={color} size={8} />
          <span>
            <small>{compare ? 'Jouw variant' : !counterpart ? 'Echte eindstand' : line.length ? 'In de partij' : 'Gespeeld'}</small>
            <strong>{compare ? current.notation : real.notation}</strong>
            <span><Eye size={16} />{compare ? 'Verder spelen' : 'Vergelijk'}</span>
          </span>
        </button>
        {line.length > 0 && <p className="pf-line">
          {line.length > 6 && '… '}{line.slice(-6).map(s => s.notation).join('  ')}
        </p>}
        <div className="pf-entry">
          {compare ? (
            <button type="button" className="pf-action" onClick={() => setCompare(false)}>Terug naar je variant</button>
          ) : live && (
            <>
              <select aria-label="Zet kiezen" value={chosen} onChange={e => setChosen(e.currentTarget.value)}>
                <option value="">Zet kiezen</option>
                {choices.map(san => <option key={san} value={san}>{san}</option>)}
              </select>
              <button type="button" className="pf-action" disabled={!chosen} onClick={() => play(chosen)}>Speel</button>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="pf-save">
          <SavePgn film={film} branch={{ pivot, line }} />
          <p>Alleen deze kopie verdwijnt als je teruggaat.</p>
        </div>
      </aside>
    </div>
  );
}

function Player({ film, pieces }: { film: Film; pieces: PieceSetId }) {
  const [step, setStep] = useState(0);
  const [cut, setCut] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reel, setReel] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [color, setColor] = useState<Color>('w');
  const [trace, setTrace] = useState(true);
  const [branch, setBranch] = useState<Branch | null>(null);
  const end = film.shots.length - 1;
  const shot = film.shots[step];
  const seek = (where: number, keepPlaying = false) => {
    const next = Math.max(0, Math.min(end, where));
    if (Math.abs(next - step) > 1) setCut(c => c + 1);
    setStep(next);
    setPlaying(keepPlaying && next < end);
  };
  const toggle = () => {
    if (step === end) seek(0, true);
    else setPlaying(v => !v);
  };
  const flip = () => setColor(prev => prev === 'w' ? 'b' : 'w');

  useEffect(() => {
    if (!playing) return;
    const freeze = () => { if (document.hidden) setPlaying(false); };
    const timer = window.setTimeout(() => {
      if (document.hidden) setPlaying(false);
      else seek(nextStep(film, step, reel), true);
    }, duration(shot, film.chapters.includes(step)) / speed);
    document.addEventListener('visibilitychange', freeze);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', freeze);
    };
  }, [playing, step, speed, reel, film]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t?.isContentEditable || t?.closest('input,textarea,select')) return;
      if (branch) {
        if (e.key === 'Escape') { e.preventDefault(); setBranch(null); }
        return;
      }
      switch (e.key) {
        case 'ArrowRight': seek(step + 1); break;
        case 'ArrowLeft': seek(step - 1); break;
        case 'Home': seek(0); break;
        case 'End': seek(end); break;
        case ' ':
          if (t?.closest('button,a')) return;
          if (!e.repeat) toggle();
          break;
        case 'f': case 'F': if (!e.repeat) flip(); break;
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [step, branch, end]);

  if (branch) return <Variation film={film} branch={branch} pieces={pieces} color={color} onReturn={() => setBranch(null)} />;

  const playText = playing ? 'Pauzeren' : step === end ? 'Opnieuw afspelen' : 'Afspelen';
  return (
    <div className="pf-screen">
      <section className="pf-stage" aria-label="Filmspeler">
        <div className="pf-board pf-replay" aria-label={label(shot)} role="img">
          <ChessBoard key={'board-' + cut} mode="local" fen={shot.fen} lastMove={shot.move} orientation={color}
            pieceSetId={pieces} interactive={false} isViewingHistory premoveQueues={noMoves}
            onMove={noop} onPremove={noop} onClearPremoves={noop} />
          {trace && <Traces key={'trace-' + step} color={color} shot={shot} />}
        </div>
        <Timeline film={film} step={step} onSeek={seek} />
        <div className="pf-controls">
          <span className="pf-position" title={frames(step) + ' van ' + end}>{step} / {end}</span>
          <div className="pf-transport">
            <button type="button" disabled={!step} aria-label="Naar het begin" title="Begin" onClick={() => seek(0)}><SkipBack weight="fill" /></button>
            <button type="button" disabled={!step} aria-label="Vorige zet" title="Vorige zet (←)" onClick={() => seek(step - 1)}><CaretLeft weight="bold" /></button>
            <button type="button" aria-label={playText} className="pf-play" title={playText} onClick={toggle}>
              {playing ? <Pause weight="fill" /> : <Play weight="fill" />}
            </button>
            <button type="button" disabled={step === end} aria-label="Volgende zet" title="Volgende zet (→)" onClick={() => seek(step + 1)}><CaretRight weight="bold" /></button>
            <button type="button" disabled={step === end} aria-label="Naar het einde" title="Einde" onClick={() => seek(end)}><SkipForward weight="fill" /></button>
          </div>
          <select aria-label="Afspeelsnelheid" value={speed} onChange={e => setSpeed(Number(e.currentTarget.value))}>
            {[.5, 1, 1.5, 2, 3].map(v => <option key={v} value={v}>{String(v).replace('.', ',')}×</option>)}
          </select>
        </div>
      </section>
      <aside className="pf-panel">
        <div className="pf-filter">
          <div role="group" aria-label="Montage">
            <button type="button" aria-pressed={!reel} onClick={() => setReel(false)}>Alle zetten</button>
            <button type="button" aria-pressed={reel} onClick={() => setReel(true)}>Hoogtepunten</button>
          </div>
          <button type="button" className="pf-icon" aria-label="Zetspoor" title="Zetspoor" aria-pressed={trace}
            onClick={() => setTrace(t => !t)}><Path size={20}/></button>
          <button type="button" className="pf-icon" aria-label="Bord draaien" title="Bord draaien (F)"
            onClick={flip}><ArrowsDownUp size={19}/></button>
        </div>
        <div className="pf-story" aria-live={playing ? 'off' : 'polite'}>
          <span className="pf-badge">{step ? shot.notation : <><FilmStrip size={17} />{film.chapters.length} scènes</>}</span>
          <h2>{shot.title}</h2>
          <p>{shot.text}</p>
        </div>
        <button type="button" className="pf-action" onClick={() => {
          setPlaying(false);
          setBranch({ pivot: Math.max(0, step - 1), line: [] });
        }}><GitBranch size={19} /> Wat als je anders speelt?</button>
        <ChapterList film={film} pieces={pieces} color={color} step={step} onSeek={s => { seek(s); revealBoard(); }} />
        <div className="pf-save">
          <SavePgn film={film} />
          <VideoExport film={film} pieces={pieces} color={color} onStart={() => setPlaying(false)} />
          <p>Op dit apparaat, zonder spelersnamen.</p>
        </div>
      </aside>
    </div>
  );
}

export function Partijfilm({ onClose }: { onClose: () => void }) {
  const [pieces] = useState(loadPieceSetId);
  const [saved] = useState(() => loadRecentGames().flatMap(g => fromHistory(g) ?? []));
  const sources = [...saved, ...demos];
  const [which, setWhich] = useState(0);
  const film = useMemo(() => {
    try { return buildFilm(sources[which]); }
    catch { return null; }
  }, [which, saved]);
  return (
    <main className="pf-root" aria-label="Partijfilm">
      <header className="pf-top">
        <button type="button" onClick={onClose}><ArrowLeft size={18} /> Ateliers</button>
        <h1>Partijfilm</h1>
        <select aria-label="Partij kiezen" value={which} onChange={e => setWhich(Number(e.currentTarget.value))}>
          {sources.map((s, i) => (
            <option value={i} key={i}>
              {i < saved.length ? (s.date === undefined ? 'Bewaard' : time.format(s.date)) : 'Demo'} · {s.title}
            </option>
          ))}
        </select>
      </header>
      {film ? <Player key={which} film={film} pieces={pieces} /> : (
        <section className="pf-error">
          <h2>Deze partij is niet volledig terug te spelen.</h2>
          <p>De opgeslagen zetten passen niet bij de beginstelling. Je partij is niet veranderd.</p>
          <button type="button" className="pf-action" onClick={() => setWhich(saved.length)}>Open een demo</button>
        </section>
      )}
    </main>
  );
}
