import { useState } from 'react';
import { ArrowRight, ArrowsDownUp } from '@phosphor-icons/react';
import { CLUB_CLOCKS, SEATS, other, tempoLabel, twoNames, type Seat, type Settings, type Tempo } from './series';
import { ClubPoster } from './ClubArt';

export function ClubSetup({ onStart }: { onStart: (config: Settings) => void }) {
  const [names, setNames] = useState<[string, string]>(['', '']);
  const [firstWhite, setFirstWhite] = useState<Seat>(0);
  const [limit, setLimit] = useState<3 | 5>(3);
  const [tempo, setTempo] = useState<Tempo>('unlimited');
  const cleaned = twoNames(names);
  return <section className="club-setup">
    <div className="club-cover">
      <h1>Clubavond</h1>
      <p>Wie wint de reeks? Speel samen op één scherm en wissel na elke ronde van kleur.</p>
      <ClubPoster reversed={firstWhite === 1} />
    </div>
    <form className="club-form" onSubmit={e => {
      e.preventDefault();
      if (cleaned) onStart({ names: cleaned, limit, tempo, firstWhite });
    }} autoComplete="off">
      <div>
        <div className="club-pair">
          {SEATS.map(n => <label key={n}>
            <span className={'club-dot ' + (firstWhite === n ? 'club-white' : 'club-black')} aria-hidden="true" />
            <span>{firstWhite === n ? 'Wit' : 'Zwart'}</span>
            <input maxLength={20} autoComplete="off" spellCheck={false} aria-label={'Naam speler ' + (n + 1)}
              placeholder={'Speler ' + (n + 1)} value={names[n]}
              aria-invalid={!cleaned} onChange={e => {
                const copy: [string, string] = [...names];
                copy[n] = e.target.value;
                setNames(copy);
              }} />
          </label>)}
          <button type="button" className="club-icon club-swap" title="Wissel de startkleuren" aria-label="Wissel de startkleuren" onClick={() => setFirstWhite(other)}>
            <ArrowsDownUp weight="bold" size={20} />
          </button>
        </div>
        {!cleaned && <p className="club-error" role="alert">Gebruik twee verschillende namen.</p>}
      </div>
      <fieldset>
        <legend>Maximaal aantal rondes</legend>
        <div className="club-options">
          {([3, 5] as const).map(n => <label key={n}><input type="radio" name="rounds" checked={limit === n} onChange={() => setLimit(n)} />
            <span>{n} rondes</span>
          </label>)}
        </div>
        <p>Winst: 1 punt. Remise: ½ punt. De reeks stopt zodra de voorsprong niet meer in te halen is.</p>
      </fieldset>
      <fieldset>
        <legend>Bedenktijd per speler</legend>
        <div className="club-options club-clocks">
          {CLUB_CLOCKS.map(t => <label key={t}><input type="radio" name="tempo" checked={tempo === t} onChange={() => setTempo(t)} />
            <span>{tempoLabel(t)}</span>
          </label>)}
        </div>
        <p>{tempo === 'unlimited' ? 'Speel zonder tijdsdruk. Je kunt later verdergaan.' :
          (tempo === '3+2' ? '3 minuten en 2 seconden extra per zet.' : (tempo === '1+0' ? '1 minuut.' : '5 minuten.')) + ' De klok start na de eerste zet.'}</p>
      </fieldset>
      <button type="submit" className="club-main" disabled={!cleaned}>Start de reeks <ArrowRight weight="bold" size={19} /></button>
    </form>
  </section>;
}
