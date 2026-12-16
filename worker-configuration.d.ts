interface Env {
  ASSETS: Fetcher;
  CHESS_ROOM: DurableObjectNamespace<import('./worker/chess-room').ChessRoom>;
  ROOM_RATE: { limit(options: { key: string }): Promise<{ success: boolean }> };
  PUBLIC_ORIGIN?: string;
}
