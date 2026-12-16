import { lazy, Suspense, useState, type ComponentType } from 'react';
import { ArrowLeft, ArrowUpRight, FilmStrip, PuzzlePiece, Trophy } from '@phosphor-icons/react';
import './ateliers.css';

type StudioProps = { onClose: () => void };
type StudioKey = 'tactics' | 'film' | 'club';
const modules = import.meta.glob<Record<string, ComponentType<StudioProps>>>('./*/*.tsx');
const entries = [
  { id: 'tactics', name: 'Tactiekatelier', label: '01 / OEFEN', icon: PuzzlePiece, file: './tactics/TacticsStudio.tsx', exportName: 'TacticsStudio', text: 'Vind de zet. Oefen lastige stellingen en keer terug naar gemiste kansen uit eigen partijen.' },
  { id: 'film', name: 'Partijfilm', label: '02 / KIJK TERUG', icon: FilmStrip, file: './film/Partijfilm.tsx', exportName: 'Partijfilm', text: 'Bekijk de beslissende zetten terug en speel één andere afslag op een kopie van het bord.' },
  { id: 'club', name: 'Clubavond', label: '03 / SPEEL SAMEN', icon: Trophy, file: './club/Clubavond.tsx', exportName: 'Clubavond', text: 'Speel een reeks op hetzelfde scherm, wissel van kleur en bouw de tussenstand op.' },
] as const;

function BrokenStudio({ onClose }: StudioProps) {
  return <section className="at-shell at-fallback"><h1>Dit atelier kon niet laden</h1><p>Je gewone partij is niet veranderd.</p><button className="at-back" onClick={onClose}>Terug naar de ateliers</button></section>;
}

const loadStudio = ({ file, exportName }: typeof entries[number]) => lazy(async () => {
  try { return { default: (await modules[file]?.())?.[exportName] ?? BrokenStudio }; }
  catch { return { default: BrokenStudio }; }
});
const studios = { tactics: loadStudio(entries[0]), film: loadStudio(entries[1]), club: loadStudio(entries[2]) };

export function Ateliers({ onClose }: StudioProps) {
  const [picked, setPicked] = useState<StudioKey | null>(null);
  if (picked) {
    const Studio = studios[picked];
    return <Suspense fallback={<div className="at-shell at-fallback" role="status">Atelier laden…</div>}><Studio onClose={() => setPicked(null)} /></Suspense>;
  }
  return <main className="at-shell" aria-label="Schaakateliers">
    <header className="at-top">
      <button type="button" className="at-back" onClick={onClose}><ArrowLeft size={17} /> Terug naar Veldschaak</button>
      <span className="at-local">Werkt op dit apparaat</span>
    </header>
    <div className="at-wrap">
      <div className="at-lead">
        <p>Veldschaak</p><h1>Ateliers</h1>
        <h2>De partij is niet altijd klaar na de laatste zet.</h2>
      </div>
      <div className="at-grid">
        {entries.map(({ id, name, label, icon: Icon, text, file }) => (
          <button type="button" className={'at-card at-' + id} key={id} onClick={() => setPicked(id)} disabled={!modules[file]}>
            <span className="at-index">{label}</span>
            <Icon size={34} weight="duotone" aria-hidden="true" />
            <span className="at-name">{name} <ArrowUpRight size={19} aria-hidden="true" /></span>
            <span className="at-description">{text}</span>
          </button>
        ))}
      </div>
    </div>
  </main>;
}
