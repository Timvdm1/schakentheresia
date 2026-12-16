import { timingSafeEqual } from 'node:crypto';
import { DurableObject } from 'cloudflare:workers';
import { Chess } from 'chess.js';
import type {
  Color, GameResult, MoveRecord, PlayerSlot, PublicRoom, TimeControl,
} from '../src/chess/types';
import { getGameResultFromChess } from '../src/chess/premove';
import {
  json, MAX_SOCKETS, parseClientMessage, publicPlayer, ROOM_IDLE_MS, ROOM_MAX_MS,
} from './security';

const encoder = new TextEncoder();
function sameVerifier(a: string | undefined, b: string): boolean {
  if (a?.length !== 64 || b.length !== 64) return false;
  return timingSafeEqual(encoder.encode(a), encoder.encode(b));
}

interface StoredPlayer extends PlayerSlot {
  verifier: string;
}

interface StoredRoomState {
  gameId: string;
  status: 'waiting' | 'playing' | 'finished';
  timeControl: TimeControl;
  fen: string;
  moves: MoveRecord[];
  players: Partial<Record<Color, StoredPlayer>>;
  whiteMs: number;
  blackMs: number;
  turn: Color;
  lastMoveAtMs: number;
  lastBroadcastMs: number;
  result: GameResult | null;
  drawOfferBy: Color | null;
  rematchVotes: Color[];
  lastMove: { from: string; to: string } | null;
  createdAtMs: number;
  expiresAtMs: number;
}

interface SocketAttachment {
  verifier: string;
  windowMs: number;
  messages: number;
}

interface InitRoomPayload {
  verifier: string;
  playerName: string;
  timeControl: TimeControl;
  preferredSide: 'w' | 'b' | 'random';
}

interface PendingGuest {
  verifier: string;
  playerName: string;
  until: number;
}

const TICKET_LIFETIME = 60_000;
const LIMIT_PER_SOCKET = 20;
const BUSY = () => json({ error: 'Kamer vol.' }, 429);
const MISSING = () => json({ error: 'Kamer niet gevonden.' }, 404);

export class ChessRoom extends DurableObject<Env> {
  private cachedState: StoredRoomState | null = null;

  private hasV2Table(): boolean {
    return this.ctx.storage.sql.exec(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='room_v2'",
    ).toArray().length > 0;
  }

  private loadState(now = Date.now()): StoredRoomState | null {
    if (!this.cachedState) {
      // Only a successful creation creates a table. Invalid lookups leave no room data.
      if (!this.hasV2Table()) return null;
      const rows = this.ctx.storage.sql
        .exec<{ state_json: string }>('SELECT state_json FROM room_v2 WHERE id = 1').toArray();
      if (!rows.length) return null;
      this.cachedState = JSON.parse(rows[0].state_json) as StoredRoomState;
    }
    return this.cachedState.expiresAtMs > now ? this.cachedState : null;
  }

  private persistState(state: StoredRoomState): void {
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO room_v2 (id, state_json) VALUES (1, ?)',
      JSON.stringify(state),
    );
    this.cachedState = state;
  }

  /** Joining as an observer, reconnecting or pinging must not extend retention. */
  private async touchAlarm(state: StoredRoomState, now: number): Promise<void> {
    state.expiresAtMs = Math.min(now + ROOM_IDLE_MS, state.createdAtMs + ROOM_MAX_MS);
    this.persistState(state);
    await this.scheduleExpiry(state, this.getTickets(now));
  }

  private scheduleExpiry(state: StoredRoomState, tickets: PendingGuest[]): Promise<void> {
    // One DO alarm covers both room retention and abandoned admissions.
    return this.ctx.storage.setAlarm(Math.min(state.expiresAtMs, ...tickets.map((t) => t.until)));
  }

  private seatForPlayer(state: StoredRoomState, verifier: string): Color | 'spectator' {
    if (sameVerifier(state.players.w?.verifier, verifier)) return 'w';
    if (sameVerifier(state.players.b?.verifier, verifier)) return 'b';
    return 'spectator';
  }

  private makeSnapshot(state: StoredRoomState, verifier: string, now: number): PublicRoom {
    return {
      gameId: state.gameId,
      status: state.status,
      timeControl: state.timeControl,
      fen: state.fen,
      moves: state.moves,
      players: { w: publicPlayer(state.players.w), b: publicPlayer(state.players.b) },
      whiteMs: state.whiteMs,
      blackMs: state.blackMs,
      turn: state.turn,
      lastMoveAtMs: state.lastMoveAtMs,
      lastBroadcastMs: state.lastBroadcastMs,
      serverNowMs: now,
      result: state.result,
      drawOfferBy: state.drawOfferBy,
      rematchVotes: state.rematchVotes,
      yourColor: this.seatForPlayer(state, verifier),
      lastMove: state.lastMove,
    };
  }

  private broadcastSnapshot(state: StoredRoomState, now = Date.now()): void {
    state.lastBroadcastMs = now;
    const cache = new Map<string, string>();
    for (const ws of this.ctx.getWebSockets()) {
      try {
        const attachment = ws.deserializeAttachment() as SocketAttachment | null;
        if (!attachment?.verifier) continue;
        const seat = this.seatForPlayer(state, attachment.verifier);
        let payload = cache.get(seat);
        if (!payload) {
          payload = JSON.stringify({ type: 'snapshot', room: this.makeSnapshot(state, attachment.verifier, now) });
          cache.set(seat, payload);
        }
        ws.send(payload);
      } catch {
        // A peer disconnected before the snapshot was sent.
      }
    }
  }

  private sendError(ws: WebSocket, reason: string, state?: StoredRoomState, verifier = ''): void {
    // Only resynchronise a seated player. Errors do not reflect untrusted input.
    ws.send(JSON.stringify({
      type: 'error',
      reason,
      ...(state && verifier ? { room: this.makeSnapshot(state, verifier, Date.now()) } : {}),
    }));
  }

  private getTickets(now: number): PendingGuest[] {
    const held = this.ctx.storage.kv.get<PendingGuest[]>('tickets') ?? [];
    const current = held.filter((t) => t.until > now);
    if (held.length !== current.length) {
      if (current.length) this.ctx.storage.kv.put('tickets', current);
      else this.ctx.storage.kv.delete('tickets');
    }
    return current;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.origin !== 'https://room.internal') return MISSING();

    if (request.method === 'POST' && url.pathname === '/init') {
      const payload = (await request.json()) as InitRoomPayload;
      if (this.loadState()) return json({ exists: true }, 409);

      const side = payload.preferredSide === 'random'
        ? (crypto.getRandomValues(new Uint8Array(1))[0] % 2 === 0 ? 'w' : 'b')
        : payload.preferredSide;
      const now = Date.now();
      const state: StoredRoomState = {
        gameId: crypto.randomUUID(),
        status: 'waiting',
        timeControl: payload.timeControl,
        fen: new Chess().fen(),
        moves: [],
        players: {
          [side]: { verifier: payload.verifier, name: payload.playerName || 'Speler 1', connected: false },
        },
        whiteMs: payload.timeControl.initialMs,
        blackMs: payload.timeControl.initialMs,
        turn: 'w',
        lastMoveAtMs: now,
        lastBroadcastMs: now,
        result: null,
        drawOfferBy: null,
        rematchVotes: [],
        lastMove: null,
        createdAtMs: now,
        expiresAtMs: now + ROOM_IDLE_MS,
      };
      this.ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS room_v2 (id INTEGER PRIMARY KEY CHECK (id = 1), state_json TEXT NOT NULL)',
      );
      await this.touchAlarm(state, now);
      return json({ ok: true });
    }

    if (request.method === 'POST' && url.pathname === '/join') {
      const { verifier, resume, playerName } = await request.json() as {
        verifier: string; resume: string | null; playerName: string;
      };
      const now = Date.now();
      const state = this.loadState(now);
      if (!state) return MISSING();
      if (resume && this.seatForPlayer(state, resume) !== 'spectator') return json({ resume: true });
      // Only a short-lived, single-use verifier is kept until the browser proves cookie
      // receipt. A failed connection cannot silently consume a player's seat.
      const tickets = this.getTickets(now);
      if (tickets.length >= MAX_SOCKETS || this.ctx.getWebSockets().length >= MAX_SOCKETS - 2) return BUSY();
      tickets.push({
        verifier,
        playerName: state.players.w && state.players.b ? '' : playerName,
        until: now + TICKET_LIFETIME,
      });
      this.ctx.storage.kv.put('tickets', tickets);
      await this.scheduleExpiry(state, tickets);
      return json({ resume: false });
    }

    if (url.pathname !== '/connect' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return MISSING();
    }
    const now = Date.now();
    const state = this.loadState(now);
    if (!state) return MISSING();
    const verifier = request.headers.get('X-Seat-Verifier') ?? '';
    if (!/^[a-f0-9]{64}$/.test(verifier)) return MISSING();
    const sockets = this.ctx.getWebSockets();
    if (sockets.length >= MAX_SOCKETS) return BUSY();

    const seat = this.seatForPlayer(state, verifier);
    let player: StoredPlayer | undefined;
    if (seat === 'spectator') {
      const tickets = this.getTickets(now);
      const index = tickets.findIndex((ticket) => sameVerifier(ticket.verifier, verifier));
      if (index < 0) return MISSING();
      const [{ playerName }] = tickets.splice(index, 1);
      if (tickets.length) this.ctx.storage.kv.put('tickets', tickets);
      else this.ctx.storage.kv.delete('tickets');
      if (state.status === 'waiting' && (!state.players.w || !state.players.b)) {
        const empty = state.players.w ? 'b' : 'w';
        player = { verifier, name: playerName || (empty === 'w' ? 'Wit' : 'Zwart'), connected: true };
        state.players[empty] = player;
      } else if (sockets.length >= MAX_SOCKETS - 2) {
        return BUSY();
      }
    } else {
      player = state.players[seat];
      if (player) player.connected = true;
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ verifier, windowMs: now, messages: 0 } satisfies SocketAttachment);
    if (player) {
      if (state.status === 'waiting' && state.players.w?.connected && state.players.b?.connected) {
        state.status = 'playing';
        state.lastMoveAtMs = now;
        state.lastBroadcastMs = now;
        await this.touchAlarm(state, now);
      } else {
        this.persistState(state);
      }
      this.broadcastSnapshot(state, now);
    } else {
      server.send(JSON.stringify({ type: 'snapshot', room: this.makeSnapshot(state, verifier, now) }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    const now = Date.now();
    const state = this.loadState(now);
    if (!attachment?.verifier || !state) {
      ws.close(4004, 'Kamer verlopen');
      return;
    }
    if (now - attachment.windowMs >= 1000) {
      attachment.windowMs = now;
      attachment.messages = 0;
    }
    if (++attachment.messages > LIMIT_PER_SOCKET) {
      ws.close(1008, 'Even wachten');
      return;
    }
    ws.serializeAttachment(attachment);
    const parsed = parseClientMessage(message);
    if (!parsed) {
      this.sendError(ws, 'invalid_message');
      return;
    }
    if (parsed.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', clientMs: parsed.clientMs, serverNowMs: now }));
      return;
    }
    const verifier = attachment.verifier;
    const seat = this.seatForPlayer(state, verifier);
    if (seat === 'spectator') {
      this.sendError(ws, 'spectator_readonly');
      return;
    }

    switch (parsed.type) {
      case 'move': {
        if (state.status !== 'playing') {
          this.sendError(ws, 'game_not_active', state, verifier);
          return;
        }
        if (seat !== state.turn) {
          this.sendError(ws, 'not_your_turn', state, verifier);
          return;
        }

        const chess = new Chess(state.fen);
        let moveResult;
        try {
          moveResult = chess.move({
            from: parsed.from,
            to: parsed.to,
            ...(parsed.promotion ? { promotion: parsed.promotion } : {}),
          });
        } catch {
          this.sendError(ws, 'illegal_move', state, verifier);
          return;
        }
        if (!moveResult) {
          this.sendError(ws, 'illegal_move', state, verifier);
          return;
        }

        // Authoritative clock handling (starts after both White & Black have played 1 move)
        if (state.timeControl.initialMs > 0 && state.moves.length >= 2) {
          const isZeroCostPremove =
            parsed.isPremove === true && now - state.lastMoveAtMs <= 2000;
          const elapsed = isZeroCostPremove ? 0 : Math.max(0, now - state.lastMoveAtMs);

          if (seat === 'w') {
            const remaining = state.whiteMs - elapsed;
            if (remaining <= 0) {
              state.whiteMs = 0;
              state.status = 'finished';
              state.result = { winner: 'b', reason: 'timeout' };
              state.lastMoveAtMs = now;
              this.persistState(state);
              this.broadcastSnapshot(state, now);
              return;
            }
            state.whiteMs = remaining + state.timeControl.incrementMs;
          } else {
            const remaining = state.blackMs - elapsed;
            if (remaining <= 0) {
              state.blackMs = 0;
              state.status = 'finished';
              state.result = { winner: 'w', reason: 'timeout' };
              state.lastMoveAtMs = now;
              this.persistState(state);
              this.broadcastSnapshot(state, now);
              return;
            }
            state.blackMs = remaining + state.timeControl.incrementMs;
          }
        }

        const record: MoveRecord = {
          san: moveResult.san,
          from: moveResult.from,
          to: moveResult.to,
          ...(moveResult.promotion ? { promotion: moveResult.promotion } : {}),
          fen: chess.fen(),
          uci: `${moveResult.from}${moveResult.to}${moveResult.promotion ?? ''}`,
          color: seat,
          ply: state.moves.length + 1,
        };

        state.moves.push(record);
        state.fen = record.fen;
        state.turn = chess.turn() as Color;
        state.lastMove = { from: record.from, to: record.to };
        state.lastMoveAtMs = now;
        state.drawOfferBy = null;

        const gameOver = getGameResultFromChess(chess, state.moves);
        if (gameOver) {
          state.status = 'finished';
          state.result = gameOver;
        }

        await this.touchAlarm(state, now);
        this.broadcastSnapshot(state, now);
        break;
      }

      case 'claim_timeout': {
        if (state.status !== 'playing' || state.timeControl.initialMs <= 0 || state.moves.length < 2) {
          return;
        }
        const elapsed = Math.max(0, now - state.lastMoveAtMs);
        const activeMs = state.turn === 'w' ? state.whiteMs : state.blackMs;
        if (activeMs - elapsed <= 0) {
          if (state.turn === 'w') state.whiteMs = 0;
          else state.blackMs = 0;
          state.status = 'finished';
          state.result = { winner: state.turn === 'w' ? 'b' : 'w', reason: 'timeout' };
          state.lastMoveAtMs = now;
          this.persistState(state);
          this.broadcastSnapshot(state, now);
        } else {
          // Resync client with authoritative clocks
          ws.send(JSON.stringify({ type: 'snapshot', room: this.makeSnapshot(state, verifier, now) }));
        }
        break;
      }

      case 'resign': {
        if (state.status !== 'playing') return;
        state.status = 'finished';
        state.result = { winner: seat === 'w' ? 'b' : 'w', reason: 'resign' };
        state.drawOfferBy = null;
        this.persistState(state);
        this.broadcastSnapshot(state, now);
        break;
      }

      case 'offer_draw': {
        if (state.status !== 'playing' || state.drawOfferBy) return;
        state.drawOfferBy = seat;
        this.persistState(state);
        this.broadcastSnapshot(state, now);
        break;
      }

      case 'accept_draw': {
        if (state.status !== 'playing') return;
        if (!state.drawOfferBy || state.drawOfferBy === seat) return;
        state.status = 'finished';
        state.result = { winner: 'draw', reason: 'agreement' };
        state.drawOfferBy = null;
        this.persistState(state);
        this.broadcastSnapshot(state, now);
        break;
      }

      case 'decline_draw': {
        if (state.status !== 'playing' || !state.drawOfferBy || state.drawOfferBy === seat) return;
        state.drawOfferBy = null;
        this.persistState(state);
        this.broadcastSnapshot(state, now);
        break;
      }

      case 'rematch': {
        if (state.status !== 'finished' || state.rematchVotes.includes(seat)) return;
        state.rematchVotes.push(seat);
        const bothVoted = state.rematchVotes.includes('w') && state.rematchVotes.includes('b');
        if (bothVoted) {
          const prevWhite = state.players.w;
          state.players.w = state.players.b;
          state.players.b = prevWhite;
          state.gameId = crypto.randomUUID();
          state.status = 'playing';
          state.fen = new Chess().fen();
          state.moves = [];
          state.whiteMs = state.timeControl.initialMs;
          state.blackMs = state.timeControl.initialMs;
          state.turn = 'w';
          state.lastMoveAtMs = now;
          state.lastBroadcastMs = now;
          state.result = null;
          state.drawOfferBy = null;
          state.rematchVotes = [];
          state.lastMove = null;
        }

        await this.touchAlarm(state, now);
        this.broadcastSnapshot(state, now);
        break;
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const verifier = (ws.deserializeAttachment() as SocketAttachment | null)?.verifier;
    if (!verifier) return;
    const state = this.loadState();
    if (!state) return;
    const seat = this.seatForPlayer(state, verifier);
    if (seat === 'spectator') return;
    const player = state.players[seat];
    if (!player?.connected) return;
    const stillConnected = this.ctx.getWebSockets().some((sock) =>
      sock !== ws && sock.readyState === WebSocket.OPEN &&
      sameVerifier((sock.deserializeAttachment() as SocketAttachment | null)?.verifier, verifier),
    );
    if (!stillConnected) {
      player.connected = false;
      this.persistState(state);
      this.broadcastSnapshot(state);
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    // Never migrate or purge a legacy room as a side effect of this revision.
    if (!this.hasV2Table()) return;
    // A rescheduled alarm may already be queued. Do not remove a refreshed room.
    const now = Date.now();
    const state = this.loadState(now);
    if (state) {
      await this.scheduleExpiry(state, this.getTickets(now));
      return;
    }
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.close(4004, 'Kamer verlopen'); } catch { /* Already closed. */ }
    }
    this.cachedState = null;
    await this.ctx.storage.deleteAll();
  }
}
