export const WIDTH = 1280;
export const HEIGHT = 720;
export const FPS = 30;
export const LOOP_FRAMES = 12 * FPS;

export const captionFonts = {
  'zh-CN': 'PingFang SC, Hiragino Sans GB, sans-serif',
  'zh-TW': 'PingFang TC, Hiragino Sans GB, sans-serif',
  ja: 'Hiragino Sans, sans-serif',
};

const palettes = {
  dark: {bg: '#0e1526', fg: '#f3eedd', orange: '#f0894f', shine: '#ffd4b8', lime: '#dfe87a'},
  light: {bg: '#f5f0e4', fg: '#121a2e', orange: '#e0682e', shine: '#f7b48c', lime: '#a3b51f'},
};

// 5×7 bitmap glyphs, one string per row.
export const glyphs = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['11111', '10000', '10000', '10000', '10000', '10000', '11111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '11001', '10101', '10011', '10011', '10001'],
  O: ['11111', '10001', '10001', '10001', '10001', '10001', '11111'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['11111', '10000', '10000', '11111', '00001', '00001', '11111'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '11111'],
  V: ['10001', '10001', '10001', '10001', '01010', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  '·': ['00000', '00000', '00000', '00100', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

const hex = n => n.toString(16).padStart(2, '0');
function mix(a, b, t) {
  const pa = Number.parseInt(a.slice(1), 16), pb = Number.parseInt(b.slice(1), 16);
  const ch = s => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return '#' + hex(ch(16)) + hex(ch(8)) + hex(ch(0));
}
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const easeOut = t => 1 - (1 - clamp(t)) ** 3;
const textWidth = (text, cell) => text.length * 6 * cell - cell;

const CAPTION_FRAMES = 3 * FPS;
const CAPTION_CELL = 3;
const BITMAP_CAPTION_HEIGHT = 7 * CAPTION_CELL;
const wordmark = ['MOTION', 'SWIFT'];
const runtimeOrbit = {outer: ['NODE', 'WASM', 'SWIFT'], inner: ['MACOS', 'LINUX']};

export function heroFrame(frame, {theme, locale, captions, title = wordmark, orbit = runtimeOrbit}) {
  const c = palettes[theme];
  const shapes = [];
  const rect = (x, y, width, height, radius, color) => shapes.push({x, y, width, height, radius, color});
  const text = (value, x, y, cell, color, clip) => {
    [...value].forEach((ch, i) => (glyphs[ch] ?? glyphs[' ']).forEach((row, r) => [...row].forEach((on, col) => {
      if (on !== '1') return;
      const gap = cell < 6 ? 0 : 1;
      const top = y + r * cell;
      if (clip && (top < clip[0] || top + cell > clip[1])) return;
      const tone = typeof color === 'function' ? color(i * 6 + col) : color;
      rect(x + (i * 6 + col) * cell, top, cell - gap, cell - gap, gap, tone);
    })));
  };

  for (let i = 1; i < 12; i++) rect((WIDTH / 12) * i, 0, 1, HEIGHT, 0, mix(c.bg, c.fg, 0.06));

  const [firstLine, secondLine] = title;
  const left = 60, maxTitleWidth = 630, maxCell = 17;
  const titleCells = Math.max(textWidth(firstLine, 1), textWidth(secondLine, 1));
  const cell = Math.min(maxCell, Math.floor(maxTitleWidth / titleCells));
  const titleY = 196 + 7 * (maxCell - cell);

  // A soft glint crosses the wordmark every four seconds.
  const glint = (frame % (4 * FPS)) * 0.45 - 4;
  text(firstLine, left, titleY, cell, c.fg);
  text(secondLine, left, titleY + 7 * cell + 34, cell,
    col => mix(c.orange, c.shine, clamp(1 - Math.abs(col - glint) / 2.5)));

  // Captions roll up every three seconds inside a fixed band.
  const useBitmap = locale === 'en';
  const capH = useBitmap ? BITMAP_CAPTION_HEIGHT : 44;
  const markerY = 520, capY = markerY + (BITMAP_CAPTION_HEIGHT - capH) / 2, roll = capH + 5;
  rect(left, markerY, 20, 20, 4, c.lime);
  const capX = left + 34, band = [capY - 1, capY + capH + 1];
  const index = Math.floor(frame / CAPTION_FRAMES), local = frame % CAPTION_FRAMES;
  const swap = easeOut((local - (CAPTION_FRAMES - 12)) / 12);
  const capColor = mix(c.bg, c.fg, 0.8);
  const captionLines = [];
  function drawCaption(caption, y, opacity) {
    const color = mix(c.bg, capColor, opacity);
    if (useBitmap) text(caption, capX, capY + y, CAPTION_CELL, color, band);
    else captionLines.push({caption, y, color});
  }
  drawCaption(captions[index % captions.length], -roll * swap, 1 - swap);
  if (swap > 0) drawCaption(captions[(index + 1) % captions.length], roll * (1 - swap), swap);

  // Orbit: dotted rings with the pills riding them, and the morphing core in the middle.
  const cx = 950, cy = 360, outer = 228, inner = 164;
  const phase = frame / LOOP_FRAMES * Math.PI * 2;
  const turn = phase + 0.5;
  [[outer, 120], [inner, 88]].forEach(([radius, count]) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      rect(cx + Math.cos(a) * radius - 1.5, cy + Math.sin(a) * radius - 1.5, 3, 3, 1.5, mix(c.bg, c.fg, 0.22));
    }
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.75 + phase;
    const x = cx + Math.cos(a) * outer, y = cy + Math.sin(a) * outer;
    rect(x - 5, y - 5, 10, 10, 5, c.fg);
  }

  const pulse = Math.sin(phase * 5);
  const core = 190 + pulse * 18;
  rect(cx - core / 2, cy - core / 2, core, core, core * (0.3 + 0.12 * (pulse + 1)), c.lime);
  const hole = core * 0.42;
  rect(cx - hole / 2, cy - hole / 2, hole, hole, hole / 2, c.bg);

  const pill = (label, radius, angle, fill, ink) => {
    const width = textWidth(label, 3) + 24, height = 37;
    const x = cx + Math.cos(angle) * radius - width / 2;
    const y = cy + Math.sin(angle) * radius - height / 2;
    rect(x, y, width, height, height / 2, fill);
    text(label, x + 12, y + 8, 3, ink);
  };
  // Every pill turns together, so the spacing below (60° between rings) keeps them from ever touching.
  const step = (Math.PI * 2) / 3;
  orbit.outer.forEach((label, i) => pill(label, outer, -Math.PI / 2 + i * step + turn, c.orange, '#0e1526'));
  orbit.inner.forEach((label, i) => pill(label, inner, -Math.PI / 6 + i * step + turn, c.fg, c.bg));

  // The playhead returns to the start after each pair of captions.
  const trackY = 650, span = WIDTH - 120;
  const cycle = CAPTION_FRAMES * captions.length;
  const progress = (frame % cycle) / cycle;
  rect(left, trackY, span, 2, 1, mix(c.bg, c.fg, 0.16));
  rect(left, trackY, Math.max(2, span * progress), 2, 1, c.orange);
  rect(left + span * progress - 6, trackY - 5, 12, 12, 6, c.fg);
  return {
    background: c.bg, shapes, captionLines,
    captionBox: {left: capX, top: capY, width: 645, height: capH},
  };
}
