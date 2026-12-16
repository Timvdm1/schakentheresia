import { Chess, type Square } from 'chess.js';
import { coordsToSquare, squareToCoords } from './premove';
import type { CheckCutsceneEvent } from './checkInfo';
import type { PieceType } from './types';

export type EscapeRoute = {
  square: Square;
  blocker?: PieceType;
  defender?: { square: Square; type: PieceType };
  capture: boolean;
};

// A king can expose a line through its old square. Query attacks with that
// square vacated. The occupant of the destination never defends itself.
export function escapeRoutes(event: CheckCutsceneEvent): EscapeRoute[] {
  if (event.kind !== 'checkmate') return [];
  const board = new Chess(event.fen);
  board.remove(event.kingSquare as Square);
  const [file, rank] = squareToCoords(event.kingSquare);
  const walls: EscapeRoute[] = [];
  const covered: { square: Square; sources: Square[]; capture: boolean }[] = [];
  for (const [df, dr] of [
    [-1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, -1],
  ]) {
    const square = coordsToSquare(file + df, rank + dr) as Square | null;
    if (!square) continue;
    const occupant = board.get(square);
    if (occupant?.color === event.victimColor) {
      walls.push({ square, blocker: occupant.type, capture: false });
      continue;
    }
    const sources = board.attackers(square, event.attackerColor);
    if (sources.length) covered.push({ square, sources, capture: !!occupant });
  }
  // Reserve forced defenders first, then show as many distinct pieces as possible.
  const used = new Set<Square>();
  const attacks = covered
    .sort((a, b) => a.sources.length - b.sources.length)
    .map(({ square, sources, capture }) => {
      const source = sources.find((s) => !used.has(s)) ?? sources[0];
      used.add(source);
      return { square, defender: { square: source, type: board.get(source)!.type }, capture };
    });
  return [...walls, ...attacks.sort((a, b) => Number(a.capture) - Number(b.capture))];
}
