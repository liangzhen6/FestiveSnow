export const TAU = Math.PI * 2;

export const rand = (a = 1, b = 0) => b + Math.random() * (a - b);
export const randInt = (a, b) => Math.floor(rand(b + 1, a));
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export const FONT_SERIF = '"Songti SC", "STSong", "Kaiti SC", "KaiTi", "STKaiti", "SimSun", "Noto Serif CJK SC", serif';
export const FONT_UI = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif';

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function diamond(ctx, cx, cy, w, h) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy);
  ctx.lineTo(cx, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy);
  ctx.closePath();
}

export function starPath(ctx, cx, cy, outer, inner, points = 5, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// ---------- 预渲染贴图 ----------

const sprites = new Map();

function makeSprite(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  return c;
}

/** 柔和圆点雪花 */
function dotSprite(size = 64) {
  return makeSprite(size, (g, s) => {
    const r = s / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.7, 'rgba(255,255,255,0.28)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
  });
}

/** 雪花下方极淡的冷色投影，让白雪花在浅色窗口上也看得清 */
function dotShadowSprite(size = 64) {
  return makeSprite(size, (g, s) => {
    const r = s / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, 'rgba(52,74,108,0.5)');
    grd.addColorStop(0.45, 'rgba(52,74,108,0.28)');
    grd.addColorStop(0.75, 'rgba(52,74,108,0.06)');
    grd.addColorStop(1, 'rgba(52,74,108,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
  });
}

/** 六角冰晶 */
function crystalSprite(size = 128, rgb = '255,255,255', glow = true) {
  return makeSprite(size, (g, s) => {
    const c = s / 2;
    g.translate(c, c);
    g.strokeStyle = `rgba(${rgb},0.95)`;
    g.lineCap = 'round';
    g.lineWidth = s * 0.018;
    if (glow) {
      g.shadowColor = 'rgba(220,240,255,0.9)';
      g.shadowBlur = s * 0.02;
    }
    const R = s * 0.44;
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * TAU) / 6);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -R);
      // 两侧枝杈
      for (const [at, len] of [[0.55, 0.22], [0.8, 0.15]]) {
        g.moveTo(0, -R * at);
        g.lineTo(-R * len * Math.cos(0.6), -R * at - R * len * Math.sin(0.6));
        g.moveTo(0, -R * at);
        g.lineTo(R * len * Math.cos(0.6), -R * at - R * len * Math.sin(0.6));
      }
      g.stroke();
      g.restore();
    }
    // 中心小圈
    g.beginPath();
    g.arc(0, 0, s * 0.028, 0, TAU);
    g.stroke();
  });
}

/** 通用白色光晕 */
function glowSprite(size = 128) {
  return makeSprite(size, (g, s) => {
    const r = s / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.6, 'rgba(255,255,255,0.12)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
  });
}

/** 小闪光（十字星） */
function sparkSprite(size = 64) {
  return makeSprite(size, (g, s) => {
    const c = s / 2;
    const grd = g.createRadialGradient(c, c, 0, c, c, c);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineCap = 'round';
    g.lineWidth = s * 0.03;
    g.beginPath();
    g.moveTo(c, s * 0.12); g.lineTo(c, s * 0.88);
    g.moveTo(s * 0.12, c); g.lineTo(s * 0.88, c);
    g.stroke();
  });
}

export function getSprite(kind) {
  if (!sprites.has(kind)) {
    if (kind === 'dot') sprites.set(kind, dotSprite());
    else if (kind === 'dotShadow') sprites.set(kind, dotShadowSprite());
    else if (kind === 'crystal') sprites.set(kind, crystalSprite());
    else if (kind === 'crystalShadow') sprites.set(kind, crystalSprite(128, '70,95,130', false));
    else if (kind === 'glow') sprites.set(kind, glowSprite());
    else if (kind === 'spark') sprites.set(kind, sparkSprite());
  }
  return sprites.get(kind);
}

function hexToRgba(hex, a = 1) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const colorGlows = new Map();

/** 指定颜色的柔光贴图（带缓存） */
export function coloredGlow(color) {
  if (!colorGlows.has(color)) {
    const c = makeSprite(64, (g, s) => {
      const r = s / 2;
      const grd = g.createRadialGradient(r, r, 0, r, r, r);
      grd.addColorStop(0, hexToRgba(color, 0.9));
      grd.addColorStop(0.3, hexToRgba(color, 0.5));
      grd.addColorStop(0.65, hexToRgba(color, 0.12));
      grd.addColorStop(1, hexToRgba(color, 0));
      g.fillStyle = grd;
      g.fillRect(0, 0, s, s);
    });
    colorGlows.set(color, c);
  }
  return colorGlows.get(color);
}

export { hexToRgba };


/** 种子随机（装饰品位置需要每次一致） */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
