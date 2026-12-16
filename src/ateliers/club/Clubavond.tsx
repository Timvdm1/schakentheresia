import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowsClockwise, DownloadSimple, Flag, Handshake, Pause, Play, Repeat, X } from '@phosphor-icons/react';
import { ChessBoard } from '../../components/ChessBoard';
import { detectOpening } from '../../chess/openings';
import { loadPieceSetId } from '../../chess/storage';
import type { Color, PremoveItem } from '../../chess/types';
import { ClubSetup } from './ClubSetup';
import { Seal } from './ClubArt';
import { Scorecard, SeatBar } from './Scorecard';
import { useClub } from './useClub';
import {
  advance, begin, boardFen, colorName, current, opposite, parseMove, reasonLabel, rematch,
  seatOf, seriesPgn, standings, tempoLabel, toPlay, type Round, type Series,
} from './series';
import './club.css';

type Club = ReturnType<typeof useClub>;
type Confirmation = 'reset' | 'agreement' | 'resign';

function downloadSeries(series: Series) {
  const blob = new Blob([seriesPgn(series)], { type: 'application/x-chess-pgn;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = 'Clubavond.pgn';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

function Confirm({ action, player, opponent, onSelect }: {
  action: Confirmation; player: string; opponent: string; onSelect: (accepted: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const [title, detail, accept] = {
    reset: ['Nieuwe reeks?', 'De huidige reeks gaat van dit apparaat af. Sla eerst de PGN op als je de partijen wilt bewaren.', 'Reeks wissen'],
    agreement: ['Remise voor deze ronde?', opponent + ', ga je akkoord? Jullie krijgen dan ieder een half punt.', 'Remise accepteren'],
    resign: [player + ', geef je op?', 'Deze ronde gaat dan naar ' + opponent + '.', 'Ja, opgeven'],
  }[action];
  return <dialog ref={dialog} className="club-dialog" aria-labelledby="club-question" aria-describedby="club-detail"
    onCancel={e => { e.preventDefault(); onSelect(false); }}>
    <h2 id="club-question">{title}</h2><p id="club-detail">{detail}</p>
    <div className="club-actions">
      <button className="club-soft" type="button" onClick={() => onSelect(false)}>Annuleren</button>
      <button className="club-main" type="button" onClick={() => onSelect(true)}>{accept}</button>
    </div>
  </dialog>;
}

function CoordinateInput({ round, move }: { round: Round; move: (item: PremoveItem) => void }) {
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setInvalid(false);
    setValue('');
  }, [round.moves]);
  return <form className="club-coords" autoComplete="off" onSubmit={e => {
    e.preventDefault();
    const item = parseMove(round, value);
    if (!item) { setInvalid(true); return; }
    setInvalid(false);
    setValue('');
    move(item);
  }}>
    <input type="text" maxLength={14} spellCheck={false} inputMode="text" autoCapitalize="off"
      value={value} aria-label="Zet typen, bijvoorbeeld e2e4 of Pf3" placeholder="Zet typen, bijv. e2e4" aria-invalid={invalid}
      onKeyDown={e => { if (e.key === 'Escape') { e.currentTarget.blur(); setInvalid(false); } }}
      onChange={e => { setValue(e.target.value); setInvalid(false); }} />
    <button className="club-soft" type="submit" disabled={!value.trim()}>Zet</button>
    {invalid && <p className="club-error" role="alert">Deze zet mag niet. Probeer bijvoorbeeld de notatie e2e4.</p>}
  </form>;
}

function MoveStrip({ round }: { round: Round }) {
  const finalPly = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = finalPly.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [round]);
  const opening = detectOpening(round.moves);
  return <div className="club-history">
    {opening && <p>{opening.name === 'Fool’s Mate' ? 'Gekkenmat' : opening.name}</p>}
    <ol className="club-line" ref={finalPly} tabIndex={0} aria-label="Gespeelde zetten, van wit naar zwart">
      {round.moves.map((m, i) => <li key={i}>
        {i % 2 === 0 && <span>{i / 2 + 1}.</span>}{m.san}
      </li>)}
    </ol>
  </div>;
}

function Duel({ club, series, onAsk }: { club: Club; series: Series; onAsk: (action: Confirmation) => void }) {
  const { config, rounds } = series;
  const round = current(series);
  const index = rounds.length - 1;
  const turn = toPlay(round);
  const { points, over, leader } = standings(series);
  const [bottom, setBottom] = useState<Color>('w');
  const [inspect, setInspect] = useState<number | null>(null);
  const [pieceSetId] = useState(loadPieceSetId);
  const selected = round.result ? (inspect ?? index) : index;
  const shown = rounds[selected];
  const interact = !round.result && !club.paused;
  const name = (color: Color, at = index) => config.names[seatOf(config, at, color)];
  const last = shown.moves.at(-1);
  const queued = club.queues.w.length + club.queues.b.length;
  const isCheck = last?.san.endsWith('+');
  const showFinal = over && !club.paused;
  const { act, clear } = club;
  const result = shown.result;
  const currentLabel = result ? (result.winner === 'draw' ? 'Remise' : name(result.winner, selected) + ' wint') :
    club.paused ? 'Gepauzeerd' : name(turn) + ' aan zet';
  const playerBar = (color: Color) => {
    const n = seatOf(config, selected, color);
    return <SeatBar name={config.names[n]} color={color} currentScore={points[n]} active={interact && turn === color}
      millis={shown.clock[color]} anchor={club.anchor} timed={config.tempo !== 'unlimited'} />;
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.repeat ||
        (e.target as HTMLElement)?.closest('dialog,input,textarea,select,[contenteditable=true]')) return;
      if (e.key === 'Escape') clear();
      if (e.key.toLowerCase() === 'f') setBottom(opposite);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clear]);
  return <div className="club-duel" data-showcase={showFinal || club.paused}>
    <section className="club-board" aria-label="Schaakbord">
      {playerBar(opposite(bottom))}
      <div key={shown.date} className="club-boardbase" inert={!interact}>
        <ChessBoard mode="local" fen={boardFen(shown)} lastMove={last} pieceSetId={pieceSetId}
          interactive={interact} isViewingHistory={!!round.result} orientation={bottom}
          premoveQueues={club.queues} onPremove={club.queue} onClearPremoves={clear}
          onMove={(from, to, promotion) => act({ kind: 'move', move: { from, to, promotion } })} />
      </div>
      {playerBar(bottom)}
    </section>
    <section className="club-rail" aria-label="Stand en bediening">
      <div className="club-boardhead">
        <h1>Clubavond</h1>
        <span>{tempoLabel(config.tempo)}</span>
        <button type="button" className="club-icon" onClick={() => setBottom(opposite)} aria-label="Bord draaien" title="Bord draaien (F)">
          <ArrowsClockwise size={21} />
        </button>
      </div>
      {showFinal && <div className="club-winner" role="status">
        <Seal tied={leader === null} />
        <h2>{leader === null ? 'Reeks gelijkgespeeld' : config.names[leader] + ' wint de reeks'}</h2>
      </div>}
      <Scorecard series={series} selected={selected} onInspect={round.result ? setInspect : undefined} />
      <div className="club-result" aria-live="polite" aria-atomic="true">
        <p>Ronde {selected + 1} van {config.limit}{result ? ' · ' + reasonLabel(result) : ''}</p>
        <h2>{currentLabel}{isCheck && interact ? ' · schaak!' : ''}</h2>
        {!result && !club.paused && config.tempo !== 'unlimited' && !last && <p>De klok start zodra wit zet.</p>}
      </div>
      {last && <MoveStrip round={shown} />}
      {interact ? <>
        <CoordinateInput round={round} move={move => act({ kind: 'move', move })} />
        <div className="club-actions">
          <button type="button" className="club-soft" onClick={() => act({ kind: 'pause' })}><Pause weight="fill" /> Pauze</button>
          <button type="button" className="club-soft" onClick={() => onAsk('agreement')}><Handshake /> Remise</button>
          <button type="button" className="club-soft" onClick={() => onAsk('resign')}><Flag /> Opgeven</button>
        </div>
        {queued > 0 && <button type="button" className="club-link" onClick={clear}><X /> Wis {queued} {queued === 1 ? 'voorzet' : 'voorzetten'}</button>}
        {club.notice && <p className="club-notice" role="status">{club.notice}</p>}
      </> : round.result ? <>
        {!over && <p className="club-next">Volgende ronde: {name('w', index + 1)} speelt met wit.</p>}
        <button type="button" className="club-main" onClick={() => {
          setInspect(null);
          setBottom('w');
          club.replace(over ? rematch(series) : advance(series));
        }}>
          {over ? <><Repeat size={19} /> Revanche</> : <>Start ronde {index + 2} <ArrowRight size={19} /></>}
        </button>
        {over && <p className="club-next">{name('b', 0)} begint bij de revanche met wit.</p>}
      </> : <>
        <p className="club-next">{name(turn)} is aan zet met {colorName(turn).toLowerCase()}.</p>
        <button type="button" className="club-main" onClick={club.resume}><Play weight="fill" /> Hervat ronde {index + 1}</button>
      </>}
      <div className="club-tools">
        <button type="button" className="club-link" onClick={() => downloadSeries(series)} title="Bewaar alle rondes in één PGN-bestand">
          <DownloadSimple size={17} /> Bewaar PGN
        </button>
        <button type="button" className="club-link" onClick={() => onAsk('reset')}>Nieuwe reeks</button>
      </div>
    </section>
  </div>;
}

export function Clubavond({ onClose }: { onClose: () => void }) {
  const club = useClub();
  const { series, status } = club;
  const [ask, setAsk] = useState<Confirmation | null>(null);
  const turn = series && toPlay(current(series));
  const finished = series && !!current(series).result;
  useEffect(() => { setAsk(null); }, [finished, club.paused, status, turn]);
  const close = () => {
    club.act({ kind: 'pause' });
    onClose();
  };
  return <main className="club-page">
    <header className="club-header">
      <button type="button" className="club-link" onClick={close}><ArrowLeft weight="bold" size={18} /> Ateliers</button>
      <span>{status === 'unavailable' ? 'Alleen dit venster' : series && status === 'ok' ? 'Lokaal bewaard' : 'Op dit apparaat'}</span>
    </header>
    {status === 'unavailable' && <p className="club-warning" role="alert">Opslaan lukt niet. Bij afsluiten of vernieuwen kun je de laatste zetten verliezen. Bewaar eerst de PGN.</p>}
    {status === 'invalid' && <p className="club-warning" role="alert">De opgeslagen reeks is onleesbaar. Een nieuwe reeks vervangt deze gegevens.</p>}
    {status === 'conflict' ? <section className="club-conflict">
      <h1>Reeks gewijzigd in een ander tabblad</h1>
      <p>Hier is het spel gestopt, zodat je de nieuwe stand niet overschrijft.</p>
      <button type="button" className="club-main" onClick={club.reload}>Open de laatste stand</button>
    </section> : series ?
      <Duel club={club} series={series} onAsk={setAsk} key={series.rounds[0].date} /> :
      <ClubSetup onStart={settings => club.replace(begin(settings))} />}
    {series && turn && ask && status !== 'conflict' &&
      <Confirm action={ask} player={series.config.names[seatOf(series.config, series.rounds.length - 1, turn)]}
        opponent={series.config.names[seatOf(series.config, series.rounds.length - 1, opposite(turn))]}
        onSelect={ok => {
          setAsk(null);
          if (!ok) return;
          if (ask === 'reset') club.replace(null);
          else club.act({ kind: ask });
        }} />}
  </main>;
}
