import type { MateFinale } from '../chess/types';

export interface FinaleProps {
  finale: MateFinale;
  onFinaleChange: (scene: MateFinale) => void;
}

export function FinalePicker({ finale, onFinaleChange }: FinaleProps) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs font-medium">
      Matfinale
      <select
        className="min-w-0 max-w-[74%] rounded-md py-1.5 px-2 cursor-pointer text-xs"
        style={{ color: 'var(--text)', backgroundColor: 'var(--surface-2)' }}
        value={finale}
        onChange={(event) => onFinaleChange(event.target.value as MateFinale)}
      >
        <option value="escape">Geen ontsnapping</option>
        <option value="kingdom">De val van het koninkrijk</option>
      </select>
    </label>
  );
}
