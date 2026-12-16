export interface OpeningInfo {
  eco: string;
  name: string;
}

interface OpeningEntry {
  eco: string;
  name: string;
  line: string[];
}

const OPENINGS: OpeningEntry[] = [
  // 1. e4 — Open games
  { eco: 'B00', name: 'Koningspionopening', line: ['e4'] },
  { eco: 'C20', name: 'Open Spel', line: ['e4', 'e5'] },
  { eco: 'C20', name: 'Herdersmat-poging', line: ['e4', 'e5', 'Qh5'] },
  { eco: 'C20', name: 'Herdersmat', line: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'] },
  { eco: 'C23', name: 'Loperspel', line: ['e4', 'e5', 'Bc4'] },
  { eco: 'C25', name: 'Weense Partij', line: ['e4', 'e5', 'Nc3'] },
  { eco: 'C29', name: 'Weens Gambiet', line: ['e4', 'e5', 'Nc3', 'Nf6', 'f4'] },
  { eco: 'C30', name: 'Koningsgambiet', line: ['e4', 'e5', 'f4'] },
  { eco: 'C33', name: 'Aangenomen Koningsgambiet', line: ['e4', 'e5', 'f4', 'exf4'] },
  { eco: 'C41', name: 'Philidorverdediging', line: ['e4', 'e5', 'Nf3', 'd6'] },
  { eco: 'C42', name: 'Petrovverdediging', line: ['e4', 'e5', 'Nf3', 'Nf6'] },
  { eco: 'C42', name: 'Staffordgambiet', line: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'Nc6'] },
  { eco: 'C44', name: 'Ponziani-opening', line: ['e4', 'e5', 'Nf3', 'Nc6', 'c3'] },
  { eco: 'C45', name: 'Schotse Partij', line: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'] },
  { eco: 'C45', name: 'Schots Gambiet', line: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Bc4'] },
  { eco: 'C46', name: 'Driepaardenspel', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3'] },
  { eco: 'C47', name: 'Vierpaardenspel', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'] },
  { eco: 'C50', name: 'Italiaanse Partij', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { eco: 'C50', name: 'Giuoco Piano', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] },
  { eco: 'C51', name: 'Evansgambiet', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4'] },
  { eco: 'C55', name: 'Tweepaardenspel', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'] },
  { eco: 'C57', name: 'Fried Liver-aanval', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7'] },
  { eco: 'C60', name: 'Spaanse Partij (Ruy Lopez)', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'C65', name: 'Spaanse Partij · Berlijn', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'] },
  { eco: 'C70', name: 'Spaanse Partij · Morphy', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'] },
  { eco: 'C68', name: 'Spaanse Partij · Ruilvariant', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6'] },

  // 1. e4 — Semi-open games
  { eco: 'B20', name: 'Siciliaanse Verdediging', line: ['e4', 'c5'] },
  { eco: 'B22', name: 'Siciliaans · Alapin', line: ['e4', 'c5', 'c3'] },
  { eco: 'B23', name: 'Gesloten Siciliaans', line: ['e4', 'c5', 'Nc3'] },
  { eco: 'B27', name: 'Open Siciliaans', line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'] },
  { eco: 'B70', name: 'Siciliaans · Draak', line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'] },
  { eco: 'B90', name: 'Siciliaans · Najdorf', line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'] },
  { eco: 'B30', name: 'Siciliaans · Rossolimo', line: ['e4', 'c5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'C00', name: 'Franse Verdediging', line: ['e4', 'e6'] },
  { eco: 'C01', name: 'Frans · Ruilvariant', line: ['e4', 'e6', 'd4', 'd5', 'exd5'] },
  { eco: 'C02', name: 'Frans · Doorshuifvariant', line: ['e4', 'e6', 'd4', 'd5', 'e5'] },
  { eco: 'C03', name: 'Frans · Tarrasch', line: ['e4', 'e6', 'd4', 'd5', 'Nd2'] },
  { eco: 'C15', name: 'Frans · Winawer', line: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4'] },
  { eco: 'B10', name: 'Caro-Kann Verdediging', line: ['e4', 'c6'] },
  { eco: 'B12', name: 'Caro-Kann · Doorshuifvariant', line: ['e4', 'c6', 'd4', 'd5', 'e5'] },
  { eco: 'B13', name: 'Caro-Kann · Ruilvariant', line: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5'] },
  { eco: 'B18', name: 'Caro-Kann · Klassiek', line: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'] },
  { eco: 'B01', name: 'Scandinavische Verdediging', line: ['e4', 'd5'] },
  { eco: 'B02', name: 'Alekhineverdediging', line: ['e4', 'Nf6'] },
  { eco: 'B06', name: 'Moderne Verdediging', line: ['e4', 'g6'] },
  { eco: 'B07', name: 'Pircverdediging', line: ['e4', 'd6', 'd4', 'Nf6'] },

  // 1. d4 — Closed & Indian games
  { eco: 'A40', name: 'Damepionopening', line: ['d4'] },
  { eco: 'D00', name: 'Gesloten Spel', line: ['d4', 'd5'] },
  { eco: 'D02', name: 'London Systeem', line: ['d4', 'd5', 'Bf4'] },
  { eco: 'D02', name: 'London Systeem', line: ['d4', 'Nf6', 'Bf4'] },
  { eco: 'D02', name: 'London Systeem', line: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4'] },
  { eco: 'D02', name: 'London Systeem', line: ['d4', 'Nf6', 'Nf3', 'd5', 'Bf4'] },
  { eco: 'D06', name: 'Damegambiet', line: ['d4', 'd5', 'c4'] },
  { eco: 'D10', name: 'Slavische Verdediging', line: ['d4', 'd5', 'c4', 'c6'] },
  { eco: 'D20', name: 'Aangenomen Damegambiet', line: ['d4', 'd5', 'c4', 'dxc4'] },
  { eco: 'D30', name: 'Geweigerd Damegambiet', line: ['d4', 'd5', 'c4', 'e6'] },
  { eco: 'D08', name: 'Albin Tegengambiet', line: ['d4', 'd5', 'c4', 'e5'] },
  { eco: 'A45', name: 'Trompowsky-aanval', line: ['d4', 'Nf6', 'Bg5'] },
  { eco: 'A52', name: 'Boedapestgambiet', line: ['d4', 'Nf6', 'c4', 'e5'] },
  { eco: 'A57', name: 'Benkogambiet', line: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5'] },
  { eco: 'A60', name: 'Benoniverdediging', line: ['d4', 'Nf6', 'c4', 'c5', 'd5'] },
  { eco: 'A80', name: 'Hollandse Verdediging', line: ['d4', 'f5'] },
  { eco: 'E00', name: 'Catalaanse Opening', line: ['d4', 'Nf6', 'c4', 'e6', 'g3'] },
  { eco: 'E12', name: 'Dame-Indisch', line: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'] },
  { eco: 'E20', name: 'Nimzo-Indisch', line: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'] },
  { eco: 'E60', name: 'Konings-Indisch', line: ['d4', 'Nf6', 'c4', 'g6'] },
  { eco: 'D80', name: 'Grünfeldverdediging', line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'] },

  // Flank openings
  { eco: 'A10', name: 'Engelse Opening', line: ['c4'] },
  { eco: 'A20', name: 'Engels · Omgekeerd Siciliaans', line: ['c4', 'e5'] },
  { eco: 'A30', name: 'Symmetrisch Engels', line: ['c4', 'c5'] },
  { eco: 'A04', name: 'Réti-opening', line: ['Nf3'] },
  { eco: 'A09', name: 'Réti-opening', line: ['Nf3', 'd5', 'c4'] },
  { eco: 'A02', name: 'Bird-opening', line: ['f4'] },
  { eco: 'A00', name: 'Fool’s Mate', line: ['f3', 'e5', 'g4', 'Qh4#'] },
  { eco: 'A01', name: 'Larsen-opening', line: ['b3'] },
  { eco: 'A00', name: 'Grob-aanval', line: ['g4'] },
];

function stripCheckSuffix(san: string): string {
  return san.replace(/[+#!?]+$/g, '');
}

/**
 * Longest-prefix opening detector from a move list (instant & 100% offline).
 */
export function detectOpening(moves: { san: string }[]): OpeningInfo | null {
  if (moves.length === 0) return null;
  let best: OpeningEntry | null = null;

  for (const entry of OPENINGS) {
    if (entry.line.length > moves.length) continue;
    if (best && entry.line.length < best.line.length) continue;

    let match = true;
    for (let i = 0; i < entry.line.length; i++) {
      const target = entry.line[i];
      const played = moves[i].san;
      if (target !== played && stripCheckSuffix(target) !== stripCheckSuffix(played)) {
        match = false;
        break;
      }
    }
    if (match) {
      best = entry;
    }
  }

  return best ? { eco: best.eco, name: best.name } : null;
}
