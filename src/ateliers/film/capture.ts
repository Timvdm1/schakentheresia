import type { Color, PieceSetId } from '../../chess/types';
import { parseFenToVirtualBoard, type VirtualPiece } from '../../chess/premove';
import { castlingRook, xy, type Film, type Shot } from './timeline';

// Silent, portrait video. This only records the canvas we draw below: no
// screen, webcam, microphone, name, account, permission prompt or live room.
const formats = [
  { type: 'video/webm;codecs=vp8', extension: 'webm' },
  { type: 'video/mp4;codecs=avc1.42E01F', extension: 'mp4' },
  { type: 'video/webm', extension: 'webm' },
  { type: 'video/mp4', extension: 'mp4' },
];
function selectFormat() {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined' ||
    !MediaRecorder.isTypeSupported || !HTMLCanvasElement.prototype.captureStream) return null;
  return formats.find(f => MediaRecorder.isTypeSupported(f.type)) ?? null;
}
export function canRecord() { return !!selectFormat(); }

const w = 720, h = 960;
const tile = 84, top = 108, left = 24;
const stillMs = 2500;
const finalMs = 1100;
export const clipSeconds = (film: Film) => Math.round(((film.chapters.length - 1) * stillMs + finalMs) / 1000);

type Ctx = CanvasRenderingContext2D;
type Palette = { background: string; ink: string; accent: string; light: string; dark: string };
type SpriteMap = Map<string, HTMLImageElement>;

const id = (man: VirtualPiece) => man.color + man.type.toUpperCase();
async function sprites(pieces: PieceSetId) {
  const map: SpriteMap = new Map();
  await Promise.all(['w', 'b'].flatMap(side => Array.from('KQRBNP', async piece => {
    const img = new Image();
    img.src = '/pieces/' + pieces + '/' + side + piece + '.svg';
    await img.decode();
    map.set(side + piece, img);
  })));
  return map;
}

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const css = (name: string) => style.getPropertyValue('--' + name).trim();
  return {
    background: css('surface'), ink: css('text'), accent: css('accent'),
    light: css('sq-light'), dark: css('sq-dark'),
  };
}

function prepareShot(s: Shot, bottom: Color) {
  const move = s.move!;
  const before = parseFenToVirtualBoard(move.before).squares;
  const rook = castlingRook(move);
  const captured = move.isEnPassant() ? move.to[0] + move.from[1] : move.to;
  const layer = [];
  for (const [square, man] of before) {
    const piece = id(man);
    const start = xy(square, bottom);
    const destination = square === move.from ? move.to : square === rook?.from ? rook.to : null;
    layer.push({
      piece, start, victim: square === captured,
      finish: destination ? xy(destination, bottom) : null,
      promoteTo: move.promotion && square === move.from ? move.color + move.promotion.toUpperCase() : null,
    });
  }
  layer.sort((a, b) => Number(!!a.finish) - Number(!!b.finish));
  return { shot: s, layer, origin: xy(move.from, bottom), landing: xy(move.to, bottom) };
}

function caption(ctx: Ctx, text: string, y: number) {
  let line = '';
  for (const word of text.split(' ')) {
    if (line && ctx.measureText(line + ' ' + word).width > w - 2 * left) {
      ctx.fillText(line, left, y);
      line = '';
      y += 30;
    }
    line += (line ? ' ' : '') + word;
  }
  ctx.fillText(line, left, y);
}

function draw(
  ctx: Ctx, scene: ReturnType<typeof prepareShot>, palette: Palette, images: SpriteMap,
  ms: number, elapsed: number, total: number, reduced: boolean,
) {
  const { shot, layer, origin, landing } = scene;
  const raw = Math.max(0, Math.min(1, (ms - 300) / 490));
  const t = reduced ? Number(raw > .55) : raw * raw * (3 - 2 * raw);
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'left';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText('Veldschaak  /  Partijfilm', left, 42);
  ctx.fillStyle = palette.ink;
  ctx.font = 'bold 37px Arial, sans-serif';
  ctx.fillText(shot.title, left, 85, 461);
  ctx.textAlign = 'right';
  ctx.font = 'bold 30px Arial, sans-serif';
  ctx.fillText(shot.notation, w - left, 85, 185);

  for (let i = 0; i < 64; i++) {
    const x = i % 8, y = Math.floor(i / 8);
    ctx.fillStyle = (x + y) % 2 ? palette.dark : palette.light;
    ctx.fillRect(left + x * tile, top + y * tile, tile, tile);
  }
  ctx.fillStyle = 'rgba(255,215,76,.56)';
  for (const p of [origin, landing]) ctx.fillRect(left + p.x * tile, top + p.y * tile, tile, tile);
  for (const man of layer) {
    if (man.victim && t > .77) continue;
    const sprite = images.get(man.promoteTo && t > .81 ? man.promoteTo : man.piece)!;
    const x = man.start.x + ((man.finish?.x ?? man.start.x) - man.start.x) * t;
    const y = man.start.y + ((man.finish?.y ?? man.start.y) - man.start.y) * t;
    const lift = man.finish && !reduced ? Math.sin(Math.PI * t) : 0;
    const size = tile * (.86 + .07 * lift);
    ctx.globalAlpha = man.victim && t > .57 ? (.77 - t) / .2 : 1;
    ctx.drawImage(sprite, left + tile * (x + .5) - size / 2, top + tile * (y + .5) - size / 2 - lift * 9, size, size);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink;
  ctx.font = '25px Arial, sans-serif';
  caption(ctx, shot.text, 828);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(left, h - 23, (w - left * 2) * elapsed / total, 5);
}

export async function recordClip(
  film: Film, pieces: PieceSetId, color: Color, onPercent: (value: number) => void, signal: AbortSignal,
) {
  const format = selectFormat();
  if (!format) throw new Error('Video niet ondersteund');
  const scenes = film.chapters.slice(1).map(index => prepareShot(film.shots[index], color));
  const total = stillMs * scenes.length + finalMs;
  const palette = readPalette();
  const images = await sprites(pieces);
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx || !scenes.length) throw new Error('Geen videobeeld');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  draw(ctx, scenes[0], palette, images, 0, 0, total, reduced);
  const stream = canvas.captureStream(24);
  let frame = 0;
  let timeout = 0;
  try {
    const recorder = new MediaRecorder(stream, { mimeType: format.type, videoBitsPerSecond: 2_500_000 });
    const chunks: Blob[] = [];
    const halt = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    signal.addEventListener('abort', halt, { once: true });
    try {
      return await new Promise<{ blob: Blob; extension: string }>((resolve, reject) => {
        let finished = false;
        recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        recorder.onerror = () => reject(new Error('Opname mislukt'));
        recorder.onstop = () => {
          if (signal.aborted || !finished || !chunks.length) { reject(new Error('Geen volledige opname')); return; }
          resolve({ blob: new Blob(chunks, { type: recorder.mimeType }), extension: format.extension });
        };
        recorder.start();
        const startedAt = performance.now();
        let percent = -1;
        const tick = (now: number) => {
          if (signal.aborted) { halt(); return; }
          const elapsed = Math.max(0, Math.min(total, now - startedAt));
          const index = Math.min(scenes.length - 1, Math.floor(elapsed / stillMs));
          try {
            draw(ctx, scenes[index], palette, images, elapsed - index * stillMs, elapsed, total, reduced);
          } catch (error) { reject(error); halt(); return; }
          const pc = Math.floor(100 * elapsed / total);
          if (pc !== percent) { onPercent(pc); percent = pc; }
          if (elapsed < total) frame = requestAnimationFrame(tick);
          else { finished = true; halt(); }
        };
        timeout = window.setTimeout(() => { reject(new Error('Opname onderbroken')); halt(); }, total + 5000);
        frame = requestAnimationFrame(tick);
      });
    } finally {
      signal.removeEventListener('abort', halt);
      halt();
    }
  } finally {
    cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
    stream.getTracks().forEach(track => track.stop());
  }
}
