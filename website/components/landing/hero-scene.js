// Builds the landing hero as a @motionswift/wasm project, one revision per frame.
// Everything is drawn with the renderer's rounded-rect primitive: pixel glyphs,
// orbit rings (dotted), the morphing core and the waveform.

export const WIDTH = 1280;
export const HEIGHT = 720;
export const FPS = 30;

export const palettes = {
  dark: {bg: '#0e1526', fg: '#f3eedd', orange: '#f0894f', lime: '#dfe87a', dim: '#2a3450'},
  light: {bg: '#f5f0e4', fg: '#121a2e', orange: '#e0682e', lime: '#a3b51f', dim: '#d6cfbd'},
};

// 5×7 bitmap glyphs, one string per row.
const glyphs = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '11001', '10101', '10011', '10011', '10001'],
  O: ['11111', '10001', '10001', '10001', '10001', '10001', '11111'],
  S: ['11111', '10000', '10000', '11111', '00001', '00001', '11111'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  V: ['10001', '10001', '10001', '10001', '01010', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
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

function shapes(frame, c) {
  const out = [];
  const rect = (x, y, width, height, radius, color) => out.push({x, y, width, height, radius, color});
  const text = (value, x, y, cell, color, reveal = () => 1) => {
    [...value].forEach((ch, i) => (glyphs[ch] ?? glyphs[' ']).forEach((row, r) => [...row].forEach((on, col) => {
      if (on !== '1') return;
      const t = reveal(i * 5 + col, r);
      if (t <= 0) return;
      const gap = cell < 6 ? 0 : 1;
      const drop = (1 - easeOut(t)) * cell * 2;
      rect(x + (i * 6 + col) * cell, y + r * cell - drop, cell - gap, cell - gap, cell < 6 ? 0 : 1, mix(c.bg, color, easeOut(t)));
    })));
  };

  for (let i = 1; i < 12; i++) rect((WIDTH / 12) * i, 0, 1, HEIGHT, 0, mix(c.bg, c.fg, 0.06));

  const labelIn = easeOut(frame / 12);
  rect(60, 46, 20, 20, 4, mix(c.bg, c.lime, labelIn));
  text('NATIVE MOTION', 94, 46, 3, mix(c.bg, c.fg, labelIn));
  text('SWIFT + SKIA', WIDTH - 60 - textWidth('SWIFT + SKIA', 3), 46, 3, mix(c.bg, c.fg, labelIn));

  const cell = 17;
  const sweep = (offset, column, row) => (frame - offset - column * 0.7 - row * 0.4) / 8;
  text('MOTION', 60, 168, cell, c.fg, (col, row) => sweep(2, col, row));
  text('SWIFT', 60, 168 + 7 * cell + 34, cell, c.orange, (col, row) => sweep(10, col, row));

  const cx = 940, cy = 318, grow = easeOut((frame - 4) / 24);
  const spin = frame / FPS;
  [[236, 120], [172, 88]].forEach(([radius, count]) => {
    for (let i = 0; i < count; i++) {
      if (i / count > grow) continue;
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      rect(cx + Math.cos(a) * radius - 1.5, cy + Math.sin(a) * radius - 1.5, 3, 3, 1.5, mix(c.bg, c.fg, 0.22));
    }
  });
  const onRing = (radius, angle, size, round, color) => {
    const x = cx + Math.cos(angle) * radius * grow, y = cy + Math.sin(angle) * radius * grow;
    rect(x - size / 2, y - size / 2, size, size, round, mix(c.bg, color, grow));
  };
  for (let i = 0; i < 8; i++) onRing(236, (i / 8) * Math.PI * 2 + 0.4 + spin * 0.35, 12, 6, c.fg);
  onRing(236, -Math.PI / 2 + spin * 0.6, 42, 21, c.orange);
  onRing(236, Math.PI / 2 + spin * 0.6, 42, 21, c.orange);
  onRing(172, Math.PI - spin * 0.8, 40, 7, c.orange);
  onRing(172, -spin * 0.8, 40, 7, c.orange);

  const pulse = Math.sin(spin * Math.PI * 0.8);
  const core = (190 + pulse * 18) * easeOut((frame - 8) / 20);
  if (core > 2) {
    rect(cx - core / 2, cy - core / 2, core, core, core * (0.3 + 0.12 * (pulse + 1)), c.lime);
    const hole = core * 0.42;
    rect(cx - hole / 2, cy - hole / 2, hole, hole, hole / 2, c.bg);
  }

  const bars = 56, left = 60, span = WIDTH - 120, step = span / bars, base = 612;
  for (let i = 0; i < bars; i++) {
    const t = i / (bars - 1);
    const wave = Math.abs(Math.sin(t * Math.PI * 3 - spin * 2.4)) * (0.55 + 0.45 * Math.sin(t * 7 + spin));
    const enter = easeOut((frame - 6 - i * 0.35) / 10);
    const h = Math.max(10, 10 + 74 * wave * enter);
    const tone = t < 0.48 ? c.orange : c.lime;
    rect(left + i * step + (step - 12) / 2, base - h / 2, 12, h, 6, mix(c.bg, tone, 0.35 + 0.65 * Math.max(wave, 0.15) * enter));
  }

  rect(60, 676, span, 2, 1, mix(c.bg, c.fg, 0.16));
  // Travel to the other end in six seconds, easing through each turnaround.
  const progress = (1 - Math.cos(Math.PI * spin / 6)) / 2;
  rect(60 + (span - 100) * progress, 672, 100, 10, 5, c.fg);
  return out;
}

export function heroProject(id, revision, frame, theme) {
  const palette = palettes[theme] ?? palettes.dark;
  const layers = shapes(frame, palette).map((s, i) => ({
    ...s, id: 'l' + i, name: 'Layer ' + i, kind: 'shape', from: 0, duration: 1, expressions: {},
  }));
  return {
    version: 1, id, name: 'MotionSwift hero', width: WIDTH, height: HEIGHT, fps: FPS, revision, playhead: 0, assets: [],
    scenes: [{id: 'hero', name: 'Hero', composition: 'Blank', duration: 1, background: palette.bg, layers}],
  };
}
