export type GameMode = 'stockfish' | 'online' | 'local';
export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type StockfishPace = 'human' | 'instant';

export interface TimeControl {
  id: string;
  label: string;
  initialMs: number;
  incrementMs: number;
}

export const TIME_CONTROLS: TimeControl[] = [
  { id: '1+0', label: '1 + 0', initialMs: 60_000, incrementMs: 0 },
  { id: '1+1', label: '1 + 1', initialMs: 60_000, incrementMs: 1_000 },
  { id: '3+0', label: '3 + 0', initialMs: 180_000, incrementMs: 0 },
  { id: '3+2', label: '3 + 2', initialMs: 180_000, incrementMs: 2_000 },
  { id: '5+0', label: '5 + 0', initialMs: 300_000, incrementMs: 0 },
  { id: '10+0', label: '10 + 0', initialMs: 600_000, incrementMs: 0 },
  { id: 'unlimited', label: 'Onbeperkt', initialMs: 0, incrementMs: 0 },
];

export interface PremoveItem {
  from: string;
  to: string;
  promotion?: PromotionPiece;
}

export interface MoveRecord {
  san: string;
  from: string;
  to: string;
  promotion?: string;
  fen: string;
  uci: string;
  color: Color;
  ply: number;
}

export type GameEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold'
  | 'insufficient'
  | 'fifty-move'
  | 'timeout'
  | 'resign'
  | 'agreement';

export interface GameResult {
  winner: Color | 'draw';
  reason: GameEndReason;
}

export interface SavedGame {
  id: string;
  createdAt: number;
  mode: GameMode;
  whiteName: string;
  blackName: string;
  timeLabel: string;
  result: GameResult;
  moves: MoveRecord[];
  startFen?: string;
  playerColor?: Color;
  stockfishElo?: number;
}

export interface PlayerSlot {
  name: string;
  connected: boolean;
}

export interface PublicRoom {
  gameId: string;
  status: 'waiting' | 'playing' | 'finished';
  timeControl: TimeControl;
  fen: string;
  moves: MoveRecord[];
  players: {
    w?: PlayerSlot;
    b?: PlayerSlot;
  };
  whiteMs: number;
  blackMs: number;
  turn: Color;
  lastMoveAtMs: number;
  lastBroadcastMs: number;
  serverNowMs: number;
  result?: GameResult | null;
  drawOfferBy?: Color | null;
  rematchVotes: Color[];
  yourColor?: Color | 'spectator';
  lastMove?: { from: string; to: string } | null;
}

/** The invite is local UI state; it never comes from a game snapshot. */
export interface RoomSnapshot extends PublicRoom {
  code: string;
}

export type ClientMsg =
  | { type: 'ping'; clientMs: number }
  | { type: 'move'; from: string; to: string; promotion?: PromotionPiece; isPremove?: boolean }
  | { type: 'claim_timeout' }
  | { type: 'resign' }
  | { type: 'offer_draw' }
  | { type: 'accept_draw' }
  | { type: 'decline_draw' }
  | { type: 'rematch' };

export type ServerMsg =
  | { type: 'snapshot'; room: PublicRoom }
  | { type: 'pong'; clientMs: number; serverNowMs: number }
  | { type: 'error'; reason: string; room?: PublicRoom };

export interface EvalInfo {
  depth: number;
  cp: number | null;
  mate: number | null;
  pvUci: string[];
  pvSan: string[];
  bestMoveUci: string | null;
}

export type ArrowColor = 'orange' | 'red' | 'green' | 'blue';

export interface ArrowAnnotation {
  from: string;
  to: string;
  color: ArrowColor;
}

export type ThemeId = 'daglicht' | 'nocturne' | 'brutalist' | 'vilt' | 'papier' | 'staal';

export type PieceSetId = 'cburnett' | 'merida';

export type MateFinale = 'escape' | 'kingdom';
export type CutsceneMode = 'all' | 'mate' | 'off';

export type BoardThemeId =
  | 'auto'
  | 'green'
  | 'brown'
  | 'walnut'
  | 'wood'
  | 'icy-sea'
  | 'blue'
  | 'sky'
  | 'bubblegum'
  | 'purple'
  | 'dark-wood'
  | 'newspaper'
  | 'glass'
  | 'burled-wood'
  | 'red'
  | 'emerald'
  | 'midnight'
  | 'marble'
  | 'orange'
  | 'stone';
