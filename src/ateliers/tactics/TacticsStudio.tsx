import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft, ArrowRight, ArrowsClockwise, BookOpen, Check, Eye, Keyboard,
  Lightbulb, MagnifyingGlass, Play, Target as TargetIcon, X,
} from '@phosphor-icons/react';
import { loadPieceSetId, loadRecentGames } from '../../chess/storage';
import { ChessBoard } from '../../components/ChessBoard';
import { soundEngine } from '../../chess/sound';
import { bank, goals, type Exercise } from './bank';
import { seeds } from './archive';
import { begin, advanceLesson } from './lesson';
import {
  readBook, record, reviewDue, trainingSet, writeBook,
  type Mark, type RecordBook, type Track,
} from './notebook';
import { branch, clue, colorName, describeBoard, dutchSan, example, explain, goalText, prompt } from './play';
import { Diagram, Stamp, Target } from './Diagram';
import './tactics.css';

const tracks = {
  mix: 'Gemengd',
  ...goals,
  own: 'Eigen partijen',
  again: 'Herhalen',
};
const labels = { direct: 'In één keer', practice: 'Met hulp of herkansing', shown: 'Bekeken' };
const empty = { w: [], b: [] };
const noop = () => {};
type Round = { id: number; track: Track; deck: Exercise[]; marks: Mark[]; index: number };

function useArchive() {
  const [inputs] = useState(() => seeds(loadRecentGames()));
  const [own, setOwn] = useState<Exercise[]>([]);
  const [status, setStatus] = useState(inputs.length ? 'searching' : 'empty');
  useEffect(() => {
    if (!inputs.length) return;
    let worker: Worker | undefined;
    const fail = () => {
      worker?.terminate();
      setStatus('unavailable');
    };
    try {
      worker = new Worker(new URL('./archive.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Exercise[]>) => {
        worker?.terminate();
        setOwn(data);
        setStatus(data.length ? 'ready' : 'none');
      };
      worker.onerror = fail;
      worker.postMessage(inputs);
    } catch { fail(); }
    return () => worker?.terminate();
  }, [inputs]);
  const description: Record<string, string> = {
    searching: 'Matkansen zoeken op dit apparaat…',
    empty: 'Speel eerst een partij uit op dit apparaat.',
    unavailable: 'Partijen doorzoeken lukt niet in deze browser.',
    none: 'Geen mat in één in het onderzochte partijslot.',
    ready: own.length + (own.length === 1 ? ' matkans' : ' matkansen') + ' uit bewaarde partijen',
  };
  return { own, note: description[status] };
}

interface NotebookProps {
  own: Exercise[];
  book: RecordBook;
  note: string;
  size: number;
  setSize: (size: number) => void;
  open: (track: Track, deck: Exercise[]) => void;
  close: () => void;
}

function Notebook({ own, book, note, size, setSize, open, close }: NotebookProps) {
  const modal = useRef<HTMLDialogElement>(null);
  const now = Date.now();
  const marked = [...own, ...bank].filter(p => book[p.id]).sort((a, b) => book[b.id].at - book[a.id].at);
  const captions: Record<Track, string> = {
    mix: 'Elke keer een ander motief',
    one: 'Begin rustig met één beslissende zet',
    queen: 'Geef schaak en sla daarna de dame',
    two: 'Reken de verdediging van je tegenstander uit',
    own: note,
    again: 'Gemiste zetten, hints en geplande herhaling',
  };
  useEffect(() => {
    const node = modal.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={modal} className="ta-book" onCancel={close} aria-labelledby="ta-notebook">
    <div className="ta-row"><h2 id="ta-notebook">Oefenschrift</h2>
      <button className="ta-icon" type="button" aria-label="Schrift sluiten" onClick={close}><X size={21}/></button>
    </div>
    <div className="ta-row ta-size">
      <span>Puzzels per ronde</span>
      <div role="group" aria-label="Puzzels per ronde">{[3, 5].map(count =>
        <button type="button" key={count} aria-pressed={count === size} onClick={() => setSize(count)}>{count}</button>)}
      </div>
    </div>
    <div className="ta-list">
      {(Object.keys(tracks) as Track[]).map(track => {
        const set = trainingSet(track, own, book, now).slice(0, size);
        return <button type="button" key={track} disabled={!set.length} onClick={() => open(track, set)}>
          <span><b>{tracks[track]}</b><small>{track === 'again' && !set.length ? 'Je hebt nu niets te herhalen.' : captions[track]}</small></span>
          {set.length > 0 && <span className="ta-inline">{set.length}<ArrowRight size={17}/></span>}
        </button>;
      })}
    </div>
    {!!marked.length && <>
      <h3>Recent geoefend</h3>
      <div className="ta-list ta-recent">
        {marked.map(p => <button type="button" key={p.id} onClick={() => open(p.game ? 'own' : p.goal, [p])}>
          <span><b>{p.name}{p.game && ' · zet ' + p.game.move}</b>
            <small>{labels[book[p.id].mark]} · {book[p.id].runs}× geoefend</small>
          </span>
          <span className="ta-inline">{reviewDue(book[p.id], now) ? 'Herhalen' : 'Opnieuw'} <ArrowRight size={16}/></span>
        </button>)}
      </div>
    </>}
    <p>Alleen op dit apparaat. Bij eigen partijen zoeken we in de laatste 40 halve zetten van maximaal 15 afgeronde partijen. Lastige puzzels komen meteen terug, de rest na 1, 3 of 7 dagen.</p>
  </dialog>;
}

function Progress({ round }: { round: Round }) {
  return <div>
    <div className="ta-row ta-round"><b>{tracks[round.track]}</b><span>Puzzel {round.index + 1} van {round.deck.length}</span></div>
    <ol className="ta-progress" aria-label="Resultaten in deze ronde">{round.deck.map((item, index) =>
      <li key={item.id} data-mark={round.marks[index]} aria-current={index === round.index ? 'step' : undefined}>
        <span className="sr-only">{index + 1}: {labels[round.marks[index]] ?? 'Nog open'}</span>
      </li>)}</ol>
  </div>;
}

function LessonBoard({ round, runs, onResult, next }: {
  round: Round; runs: number; onResult: (mark: Mark) => void; next: () => void;
}) {
  const exercise = round.deck[round.index];
  const [pieces] = useState(loadPieceSetId);
  const side = useMemo(() => new Chess(exercise.fen).turn(), [exercise]);
  const [state, dispatch] = useReducer(advanceLesson, undefined, () => begin(exercise, runs));
  const { position, pending, hint, message, outcome, demo } = state;
  const [net, setNet] = useState(false);
  const [frame, setFrame] = useState<number | null>(null);
  const [typing, setTyping] = useState(false);
  const [moveText, setMoveText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const marked = useRef(false);
  const heard = useRef<Move | undefined>(undefined);
  const [offset, setOffset] = useState(0);
  const { moves, count } = useMemo(() => branch(exercise, position.moves, offset), [exercise, position, offset]);
  const last = moves.length >= 2;
  const interactive = !pending && !outcome && !demo;
  const fork = exercise.goal === 'queen';
  const displayPly = net && fork ? 1 : frame ?? moves.length;
  const lastMove = pending?.move ?? moves[displayPly - 1];
  const fen = lastMove?.after ?? exercise.fen;
  const answer = useMemo(() => hint && interactive ? example(exercise, position) : undefined,
    [exercise, position, hint, interactive]);
  const description = useMemo(() => describeBoard(fen), [fen]);

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  useEffect(() => {
    if (!pending && !demo) return;
    const pause = pending?.kind === 'retry' ? 770 : demo ? 870 : 610;
    const id = window.setTimeout(() => dispatch({ type: 'advance' }), pause);
    return () => window.clearTimeout(id);
  }, [pending, demo, position]);
  useEffect(() => {
    if (!outcome || marked.current) return;
    marked.current = true;
    onResult(outcome);
  }, [outcome, onResult]);
  useEffect(() => {
    if (pending?.kind === 'retry') return;
    const played = pending?.move ?? position.moves.at(-1);
    if (!played || played === heard.current) return;
    heard.current = played;
    if (played.san.endsWith('#')) soundEngine.playCheck();
    else if (played.captured) soundEngine.playCapture();
    else soundEngine.playMove();
  }, [pending, position]);
  useEffect(() => {
    if (typing && interactive) inputRef.current?.focus({ preventScroll: true });
  }, [typing, interactive]);

  function submit(value: string) {
    if (!interactive) return;
    dispatch({ type: 'try', value });
    setMoveText('');
  }

  const explanation = outcome && explain(exercise, moves);
  const working = demo ? 'Voorbeeld' : pending?.kind === 'continue' ? 'Antwoord volgt' : pending ? 'Probeer het opnieuw' : '';
  const instructions = prompt(exercise, last);
  const colorLabel = colorName(side);
  return <section className="ta-layout" aria-label={'Puzzel ' + (round.index + 1)}>
    <div className="ta-left">
      <div className="ta-topline ta-row">
        <span className="ta-inline"><i data-side={side}/>{outcome ? 'Je speelde met ' + colorLabel.toLowerCase() : working || colorLabel + ' aan zet'}</span>
        {exercise.game && <span>Eigen partij · zet {exercise.game.move}</span>}
        {!outcome && <button className="ta-icon" type="button" aria-pressed={typing} aria-label="Zet typen"
          onClick={() => setTyping(!typing)}><Keyboard size={22} /></button>}
      </div>
      <div className="ta-board" role="group" aria-label={description}>
        <ChessBoard fen={fen} mode="stockfish" orientation={side} playerColor={side}
          pieceSetId={pieces} autoQueen={false} interactive={interactive} isViewingHistory={false}
          premoveQueues={empty} lastMove={lastMove ?? null} bestMoveUci={answer?.lan}
          showBestMoveArrow={hint === 3 && !!answer}
          onMove={(from, to, promotion) => submit(from + to + (promotion ?? ''))}
          onPremove={noop} onClearPremoves={noop}/>
        {hint === 2 && answer && <Target square={answer.from} side={side} />}
        {pending?.kind === 'retry' && <Target square={pending.move.to} side={side} wrong/>}
        {net && <Diagram fen={fen} side={side} fork={fork}/>}
      </div>
      {typing && !outcome && <form className="ta-input" onSubmit={e => { e.preventDefault(); submit(moveText); }}>
        <input ref={inputRef} placeholder="Zet typen, bijv. e2e4 of Pf3" aria-label="Schaakzet" autoComplete="off"
          value={moveText} onChange={e => setMoveText(e.target.value)} onKeyDown={e => {
            if (e.key === 'Escape') setTyping(false);
          }} spellCheck={false} autoCapitalize="off" maxLength={14} readOnly={!interactive} />
        <button className="ta-action" type="submit" disabled={!interactive || !moveText.trim()}>Speel</button>
      </form>}
    </div>
    <div className="ta-desk">
      <Progress round={round} />
      <div className="ta-task" aria-live="polite" aria-atomic="true">
        <h2 tabIndex={-1} ref={titleRef}>{outcome ? exercise.name : goalText(exercise, last)}</h2>
        {outcome ? <div className="ta-result">
          <div className="ta-inline ta-success">{outcome === 'shown' ? <Eye size={21}/> : <Stamp/>}
            {outcome === 'shown' ? 'Zo werkt het' : outcome === 'direct' ? 'Meteen goed!' : 'Opgelost!'}
          </div>
          <p>{explanation}</p>
        </div> : <>
          <p>{instructions}</p>
          {(pending?.kind === 'continue' || last) && <div className="ta-played">
            <Check size={18}/>{pending?.kind === 'continue'
              ? (pending.options > 1 ? 'Goed. Dit werkt tegen alle ' + pending.options + ' antwoorden.' : 'Goed. Er is maar één antwoord.')
              : dutchSan(moves[0].san) + '  ·  ' + dutchSan(moves[1].san)}
          </div>}
          {message && <p className="ta-error">{message}</p>}
          {answer && <div key={hint} className="ta-clue">
            <b>Hint {hint} van 3</b><p>{clue(exercise, last, hint, answer)}</p>
          </div>}
        </>}
      </div>
      {outcome ? <>
        <div className="ta-replay" aria-label="Bekijk de zetten">
          <button type="button" aria-pressed={!displayPly} onClick={() => { setNet(false); setFrame(0); }}>Start</button>
          {moves.map((m, i) => <button type="button" key={i} aria-pressed={displayPly === i + 1}
            onClick={() => { setNet(false); setFrame(i + 1); }}>{dutchSan(m.san)}</button>)}
        </div>
        {count > 1 && <button type="button" className="ta-inline ta-inspect" onClick={() => {
          setOffset((offset + 1) % count);
          setFrame(2);
          setNet(false);
        }}><ArrowsClockwise size={18}/>Ander antwoord ({offset + 1}/{count})</button>}
        <button type="button" className="ta-inline ta-inspect" aria-pressed={net}
          onClick={() => { setNet(!net); setFrame(null); }}>
          <MagnifyingGlass size={18}/>{net ? 'Terug naar de slotzet' : fork ? 'Toon de dubbele aanval' : 'Toon het matnet'}
        </button>
        {net && <p className="ta-key">{fork ? 'De lijnen tonen wie de koning en de dame aanvallen.' : '×  Eigen stuk blokkeert het veld.  ○  Het veld wordt gedekt.'}</p>}
        <button className="ta-action ta-next" type="button" onClick={next}>
          {round.index + 1 === round.deck.length ? 'Bekijk de ronde' : 'Volgende puzzel'}<ArrowRight size={19}/>
        </button>
      </> : <div className="ta-tools">
        <button type="button" className="ta-soft" disabled={hint === 3 || !interactive} onClick={() => dispatch({ type: 'hint' })}>
          <Lightbulb size={20}/>{['Hint', 'Toon stuk', 'Toon pijl', 'Pijl in beeld'][hint]}
        </button>
        <button type="button" className="ta-link" disabled={!interactive} onClick={() => dispatch({ type: 'show' })}>
          <Play size={16} weight="fill" />{demo ? 'Speelt af…' : 'Oplossing'}
        </button>
      </div>}
    </div>
  </section>;
}

function Summary({ round, open }: { round: Round; open: NotebookProps['open'] }) {
  const missed = round.deck.filter((_, i) => round.marks[i] !== 'direct');
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  return <section className="ta-summary">
    <TargetIcon size={34} weight="duotone"/>
    <h2 ref={title} tabIndex={-1}>Ronde klaar</h2>
    <p>{round.deck.length - missed.length} van de {round.deck.length} in één keer goed.</p>
    <div className="ta-list">
      {round.deck.map((exercise, i) =>
        <button type="button" key={exercise.id} onClick={() => open(round.track, [exercise])}>
          <span><b>{exercise.name}</b><small>{labels[round.marks[i]]}</small></span>
          <ArrowsClockwise size={18} />
        </button>)}
    </div>
    <div className="ta-row">
      {!!missed.length && <button type="button" className="ta-soft" onClick={() => open('again', missed)}>Herhaal {missed.length}</button>}
      <button type="button" className="ta-action" onClick={() => open('mix', [])}>Nieuwe mix <ArrowRight size={18}/></button>
    </div>
  </section>;
}

export function TacticsStudio({ onClose }: { onClose: () => void }) {
  const { own, note } = useArchive();
  const [book, setBook] = useState(readBook);
  const [size, setSize] = useState(3);
  const [choosing, setChoosing] = useState(false);
  const [memoryOnly, setMemoryOnly] = useState(false);
  const [round, setRound] = useState<Round>(() => ({
    id: 0, index: 0, marks: [], track: 'mix', deck: trainingSet('mix', [], book).slice(0, 3),
  }));

  const open = (track: Track, deck: Exercise[]) => {
    const recent = new Set(round.deck.map(p => p.id));
    const selected = deck.length ? deck : trainingSet(track, own, book).filter(p => !recent.has(p.id)).slice(0, size);
    if (!selected.length) return;
    setRound({ id: round.id + 1, track, deck: selected, index: 0, marks: [] });
    setChoosing(false);
  };

  function onResult(mark: Mark) {
    const saved = readBook();
    for (const [id, value] of Object.entries(book)) {
      if (!saved[id] || saved[id].at < value.at) saved[id] = value;
    }
    const next = record(saved, round.deck[round.index].id, mark);
    setRound(r => ({ ...r, marks: [...r.marks, mark] }));
    setBook(next);
    setMemoryOnly(!writeBook(next));
  }

  return <main className="at-shell ta-shell">
    <header className="ta-header">
      <button className="ta-link" type="button" onClick={onClose} aria-label="Terug naar de ateliers"><ArrowLeft size={18}/><span>Ateliers</span></button>
      <h1>Tactiekatelier</h1>
      <button type="button" className="ta-soft" aria-haspopup="dialog" aria-label="Oefenschrift" onClick={() => setChoosing(true)}>
        <BookOpen size={19} /><span>Oefenschrift</span>
      </button>
    </header>
    {memoryOnly && <p role="status" className="ta-note">Bewaren lukte niet. Je voortgang blijft alleen tijdens dit bezoek zichtbaar.</p>}
    {round.index >= round.deck.length ? <Summary round={round} open={open}/> :
      <LessonBoard key={round.id + ':' + round.index} round={round} runs={book[round.deck[round.index].id]?.runs ?? 0}
        onResult={onResult} next={() => setRound(r => ({ ...r, index: r.index + 1 }))} />}
    {choosing && <Notebook {...{ own, note, book, size, setSize, open }} close={() => setChoosing(false)}/>}
  </main>;
}
