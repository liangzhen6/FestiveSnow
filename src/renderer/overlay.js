// 透明全屏覆盖层的渲染入口

import { DEFAULT_SETTINGS, resolveTheme } from './core.js';
import { Snow } from './snow.js';
import { Pets } from './pets.js';
import { Sfx } from './sfx.js';
import { ChristmasTheme } from './christmas.js';
import { SpringTheme } from './spring.js';

const params = new URLSearchParams(location.search);
const isPreview = params.get('preview') === '1';
const previewTheme = params.get('theme');
const previewEffect = params.get('effect');
const meta = window.__OVERLAY_META__ || {};
const layerParam = params.get('layer');
const isBack = meta.layer === 'back' || layerParam === 'back';
const layered = meta.layer === 'front' || meta.layer === 'back' || layerParam === 'front' || layerParam === 'back';

function reportDebug(message) {
  const tauri = window.__TAURI__;
  if (tauri?.core?.invoke) tauri.core.invoke('debug_log', { message }).catch(() => {});
}
function reportError(message) {
  window.__LAST_ERROR__ = message;
  document.documentElement.setAttribute('data-error', message);
  if (typeof window.__SHOW_ERROR__ === 'function') window.__SHOW_ERROR__(message);
  reportDebug(message);
}
if (window.__LAST_ERROR__) reportDebug('boot-error: ' + window.__LAST_ERROR__);
window.addEventListener('error', (e) => {
  reportError(`error: ${e.message} @ ${e.filename}:${e.lineno}:${e.colno}`);
});
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason;
  reportError('rejection: ' + ((r && (r.stack || r.message)) || r));
});

// 悬停/拖动雪球时短暂取消鼠标穿透，避免拖动雪球时把下面的窗口一起拖走。
// 只在指针真的压在雪球上时开启，离开后立刻恢复穿透。
let captureOn = false;
let captureBusy = false;

function setCapture(tauri, active) {
  if (isPreview || !meta.label || !tauri?.core) return;
  if (captureBusy || captureOn === active) return;
  captureOn = active;
  captureBusy = true;
  tauri.core
    .invoke('set_pointer_capture', { label: meta.label, active })
    .catch(() => { captureOn = !active; })
    .finally(() => { captureBusy = false; });
}

function syncCapture(tauri, x, y) {
  if (isBack) return;
  const want =
    !!scene.snow.drag ||
    !!scene.snow.ballAt(x, y) ||
    !!scene.theme?.pointerOver?.(x, y) ||
    !!scene.theme?.pointerActive?.() ||
    !!scene.pets?.pointerOver?.(x, y) ||
    !!scene.pets?.pointerActive?.();
  if (want !== captureOn) setCapture(tauri, want);
}


const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');
const bgm = document.getElementById('bgm');
let musicOn = false;
let activeTrack = null;

// 两个主题各一首；授权信息见 AUDIO-LICENSES.md
const MUSIC_TRACKS = {
  christmas: './audio/jingle-bells.mp3',
  spring: './audio/spring-edm.m4a',
};

const scene = {
  w: 0,
  h: 0,
  dpr: 1,
  insetTop: Number.isFinite(meta.insetTop) ? meta.insetTop : 24,
  snow: null,
  theme: null,
  themeName: '',
  sfx: null,
  settings: { ...DEFAULT_SETTINGS },
  paused: false,
  layered,
  surfaceY(x) {
    return this.snow ? this.snow.baseYAt(x) : this.h;
  },
};
if (!isBack) {
  scene.snow = new Snow(scene);
  scene.pets = new Pets(scene);
  // 预览截图不需要发声，也避免无头浏览器创建 AudioContext
  if (!isPreview) scene.sfx = new Sfx(scene, reportDebug);
}

// ---------- 尺寸 ----------

function resize() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  scene.w = w;
  scene.h = h;
  scene.dpr = dpr;

  if (!isBack) scene.snow.reset(w, h);
  scene.theme?.layout(w, h);
  if (!isBack) scene.pets.layout(w, h);
  if (!isBack && isPreview) applyPreviewSurfaces();

  if (scene.paused) draw(performance.now() / 1000);
}

// ---------- 主题 ----------

function setTheme(name) {
  if (scene.themeName === name || !scene.w) return;
  scene.themeName = name;
  scene.theme = name === 'spring' ? new SpringTheme(scene) : new ChristmasTheme(scene);
  scene.theme.enabled = !!scene.settings.decorations;
  scene.theme.layout(scene.w, scene.h);
  if (!isBack) scene.pets.setTheme(name);
}

function syncMusic() {
  if (!bgm || isPreview || isBack) return;
  const theme = scene.themeName === 'spring' ? 'spring' : 'christmas';
  const want = musicOn && (meta.index ?? 0) === 0;
  if (!want) {
    if (!bgm.paused) bgm.pause();
    return;
  }
  const track = MUSIC_TRACKS[theme];
  if (activeTrack !== track) {
    bgm.pause();
    bgm.src = track;
    activeTrack = track;
    bgm.load();
  }
  bgm.volume = theme === 'spring' ? 0.44 : 0.5;
  if (bgm.paused) bgm.play().catch(() => {});
}

function applyState(state) {
  const s = { ...DEFAULT_SETTINGS, ...(state && state.settings ? state.settings : {}) };
  scene.settings = s;
  scene.paused = !!s.paused;

  if (!isBack) scene.snow.setIntensity(s.intensity);
  const resolved = resolveTheme(s.theme);
  const stateKey = `theme=${s.theme}->${resolved} intensity=${s.intensity} decor=${s.decorations} paused=${s.paused} music=${s.music} sfx=${s.sfx}`;
  if (stateKey !== applyState.lastKey) {
    applyState.lastKey = stateKey;
    reportDebug(`state ${meta.label || 'preview'}: ${stateKey}`);
  }
  setTheme(resolved);
  if (scene.theme) scene.theme.enabled = !!s.decorations;
  if (!isBack) {
    musicOn = !!s.music;
    syncMusic();
    scene.sfx?.setEnabled(s.sfx !== false);
    if (s.sfx !== false) scene.sfx?.resume();
  }

  // 背景层窗口压在普通窗口下面，rAF 可能被系统暂停；
  // 主题切换时主动重绘一次，避免旧的春联 / 灯笼残留在画布上
  if (isBack) draw(clock);

  if (scene.paused) {
    stopLoop();
    draw(performance.now() / 1000);
  } else {
    startLoop();
  }
}

// ---------- 主循环 ----------

let raf = 0;
let last = 0;
let clock = 0;
let lastRafAt = 0;
let loggedError = false;

function advanceAndDraw(now) {
  const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 0.016;
  last = now;
  clock += dt;

  try {
    if (!isBack) {
      scene.snow.update(dt, clock);
      scene.theme?.update(dt, clock);
      scene.pets.update(dt, clock);
    }
    draw(clock);
  } catch (err) {
    if (!loggedError) {
      loggedError = true;
      console.error('[节日雪] 渲染出错', err);
      reportError(`render-error: ${(err && (err.stack || err.message)) || err}`);
    }
  }
}

function frame(now) {
  lastRafAt = now;
  advanceAndDraw(now);
  raf = requestAnimationFrame(frame);
}

// 兜底：部分 WebView 会把窗口误判为 hidden 而暂停 rAF，此时用定时器接管；
// 同时兜住 Windows 上偶发的 resize 事件丢失，保证画布始终铺满窗口。
setInterval(() => {
  if (window.innerWidth !== scene.w || window.innerHeight !== scene.h) resize();
  if (!raf || scene.paused) return;
  const now = performance.now();
  if (now - lastRafAt < 1000) return;
  advanceAndDraw(now);
}, 16);

function startLoop() {
  if (raf) return;
  last = 0;
  lastRafAt = 0;
  raf = requestAnimationFrame(frame);
}

function stopLoop() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

function draw(t) {
  if (isBack) {
    ctx.clearRect(0, 0, scene.w, scene.h);
    scene.theme?.drawBackDecor?.(ctx, t);
    return;
  }
  if (isPreview) drawPreviewDesktop();
  else ctx.clearRect(0, 0, scene.w, scene.h);

  const theme = scene.theme;
  if (!theme) return;

  scene.snow.drawFlakes(ctx, t, 0);
  theme.drawSkyBack(ctx, t);
  theme.drawHanging(ctx, t);
  scene.snow.drawFlakes(ctx, t, 1);
  theme.drawGroundDecor(ctx, t);
  scene.snow.drawSurfaces(ctx, t);
  theme.drawWindowDecor(ctx, t);
  scene.snow.drawBalls(ctx, t);
  scene.pets.draw(ctx, t);
  theme.drawItems(ctx, t);
  theme.drawMotes(ctx, t);
  theme.drawSkyFront(ctx, t);
  scene.snow.drawFlakes(ctx, t, 2);
  scene.snow.drawParticles(ctx);
}

// ---------- 预览用假桌面（仅开发截图时使用，不读取真实桌面） ----------

function drawPreviewDesktop() {
  const { w, h } = scene;
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0d1830');
  bg.addColorStop(0.45, '#1f2c4b');
  bg.addColorStop(1, '#0f1729');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 柔光
  for (const [cx, cy, r, color] of [
    [w * 0.22, h * 0.24, w * 0.4, 'rgba(86,120,190,0.22)'],
    [w * 0.82, h * 0.72, w * 0.38, 'rgba(120,80,160,0.16)'],
    [w * 0.6, h * 0.1, w * 0.3, 'rgba(70,140,150,0.12)'],
  ]) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // 模拟菜单栏
  const barH = Math.max(22, scene.insetTop);
  ctx.fillStyle = 'rgba(6,10,18,0.55)';
  ctx.fillRect(0, 0, w, barH);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.arc(24, barH / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.35 + i * 0.04})`;
    ctx.fillRect(w - 210 + i * 30, barH / 2 - 3, 16, 6);
  }

  mockWindow(w * 0.055, h * 0.22, w * 0.36, h * 0.46, 'light');
  mockWindow(w * 0.58, h * 0.4, w * 0.3, h * 0.38, 'dark');

  // 模拟程序坞
  const dx = w * 0.12;
  const dy = h * 0.925;
  const dw = w * 0.76;
  const dh = Math.max(40, h * 0.075);
  ctx.fillStyle = 'rgba(18,24,38,0.68)';
  ctx.beginPath();
  ctx.roundRect(dx, dy, dw, dh, Math.min(24, dh * 0.3));
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const iconSize = dh * 0.5;
  const gap = iconSize * 0.6;
  const total = 9 * iconSize + 8 * gap;
  let ix = dx + (dw - total) / 2;
  const iy = dy + (dh - iconSize) / 2;
  const palette = ['#5b8ff9', '#f6bd16', '#5ad8a6', '#e8684a', '#6dc8ec', '#9270ca', '#ff9d4d', '#269a99', '#ff99c3'];
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = palette[i];
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.roundRect(ix, iy, iconSize, iconSize, iconSize * 0.24);
    ctx.fill();
    ix += iconSize + gap;
  }
  ctx.globalAlpha = 1;
}

// 预览模式下用假窗口 / 假 Dock 喂给积雪模型，截图时也能看到窗口顶面积雪
function applyPreviewSurfaces() {
  const { w, h } = scene;
  scene.snow.setSurfaces(
    [
      { id: 'preview-a', x: w * 0.055, y: h * 0.22, w: w * 0.36 },
      { id: 'preview-b', x: w * 0.58, y: h * 0.4, w: w * 0.3 },
    ],
    { x: w * 0.12, y: h * 0.925, w: w * 0.76 },
  );
}

function mockWindow(x, y, w, h, tone) {
  const light = tone === 'light';
  const bg = light ? 'rgba(244,247,252,0.94)' : 'rgba(22,27,40,0.94)';
  const line = light ? 'rgba(40,55,85,0.18)' : 'rgba(255,255,255,0.12)';

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.restore();

  // 标题栏
  ctx.fillStyle = light ? 'rgba(230,236,246,0.95)' : 'rgba(34,40,58,0.95)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 34, [14, 14, 0, 0]);
  ctx.fill();

  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = ['#ff6159', '#ffbd2e', '#28c941'][i];
    ctx.beginPath();
    ctx.arc(x + 18 + i * 16, y + 17, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 内容行
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = line;
    const lw = w * (0.28 + ((i * 37) % 50) / 100);
    ctx.beginPath();
    ctx.roundRect(x + 24, y + 64 + i * 24, lw, 8, 4);
    ctx.fill();
  }
}

// ---------- 启动 ----------

let surfacesBusy = false;
let surfacesTimer = 0;

// 后端每次轮询送来的窗口列表（含 pile 标记），变化时写日志。
function payloadKey(payload) {
  return (payload.displays || [])
    .map((d, i) => {
      const wins = (d.windows || [])
        .map(
          (w) =>
            `${w.id}@${Math.round(w.x)},${Math.round(w.y)},${Math.round(w.w)}x${Math.round(w.h)}${w.pile === false ? '!' : ''}`,
        )
        .join(',');
      const dock = d.dock
        ? `dock@${Math.round(d.dock.x)},${Math.round(d.dock.y)},${Math.round(d.dock.w)}`
        : 'dock=none';
      return `#${i}[${wins}]${dock}`;
    })
    .join('|');
}

// 前端真正用于画彩灯 / 接雪的雪面，变化时写日志。
function surfaceKey() {
  return scene.snow.surfaces
    .map((s) => `${s.id}@${Math.round(s.x)},${Math.round(s.y)},${Math.round(s.w)}`)
    .join(' ');
}

async function pollSurfaces() {
  const tauri = window.__TAURI__;
  if (isPreview || !tauri || !tauri.core || surfacesBusy) return;
  surfacesBusy = true;
  let moved = false;
  try {
    const payload = await tauri.core.invoke('get_surfaces');
    const key = payloadKey(payload);
    if (key !== pollSurfaces.payloadKey) {
      pollSurfaces.payloadKey = key;
      const now = performance.now();
      if (!pollSurfaces.payloadLogAt || now - pollSurfaces.payloadLogAt > 1000) {
        pollSurfaces.payloadLogAt = now;
        reportDebug(`payload ${meta.label}: ${key}`);
      }
    }
    const beforeSync = surfaceKey();
    moved = scene.snow.applySurfaces(
      payload,
      Number.isInteger(meta.index) ? meta.index : undefined,
      meta.platform === 'windows',
    ) === true;
    const afterSync = surfaceKey();
    if (afterSync !== beforeSync) {
      const now = performance.now();
      if (!pollSurfaces.syncLogAt || now - pollSurfaces.syncLogAt > 800) {
        pollSurfaces.syncLogAt = now;
        const ids = (str) =>
          new Set(str.split(' ').filter(Boolean).map((s) => s.split('@')[0]));
        const beforeIds = ids(beforeSync);
        const afterIds = ids(afterSync);
        const added = [...afterIds].filter((id) => !beforeIds.has(id));
        const removed = [...beforeIds].filter((id) => !afterIds.has(id));
        reportDebug(
          `sync ${meta.label}: +[${added.join(',')}] -[${removed.join(',')}] all=[${afterSync}]`,
        );
      }
    }
    const unit = scene.snow.unitScale;
    if (
      unit &&
      (Math.abs(unit.x - 1) > 0.01 || Math.abs(unit.y - 1) > 0.01) &&
      !pollSurfaces.unitLogged
    ) {
      pollSurfaces.unitLogged = true;
      const raw = Number.isInteger(meta.index) ? payload.displays[meta.index] : null;
      reportDebug(
        `unit-scale ${meta.label}: sx=${unit.x.toFixed(4)} sy=${unit.y.toFixed(4)} css=${scene.w}x${scene.h} raw=${raw ? `${raw.width}x${raw.height}` : '?'} dpr=${window.devicePixelRatio}`,
      );
    }
    const d = scene.snow.display;
    if (
      d &&
      !pollSurfaces.sizeLogged &&
      (Math.abs(d.width - scene.w) > 12 || Math.abs(d.height - scene.h) > 12)
    ) {
      pollSurfaces.sizeLogged = true;
      reportDebug(
        `size mismatch ${meta.label} index=${meta.index} css=${scene.w}x${scene.h} display=${d.width}x${d.height} dpr=${window.devicePixelRatio}`,
      );
    }
  } catch (err) {
    // 窗口列表偶尔读不到时保持现状，不影响飘雪
    if (!pollSurfaces.errorLogged) {
      pollSurfaces.errorLogged = true;
      reportDebug(`surfaces-error ${meta.label}: ${(err && (err.stack || err.message)) || err}`);
    }
  } finally {
    surfacesBusy = false;
  }
  // 窗口正在移动时高频刷新，静止时降回低频，减少开销
  clearTimeout(surfacesTimer);
  surfacesTimer = setTimeout(pollSurfaces, moved ? 70 : 480);
}

window.addEventListener('resize', resize);
resize();

async function boot() {
  const tauri = window.__TAURI__;
  if (!isPreview && meta.label && (!tauri || !tauri.core)) {
    // 真实覆盖层拿不到 Tauri 注入时，会退化成纯预览：没有窗口承接面和指针交互。
    reportError('tauri-global-missing');
  }
  if (isPreview || !tauri || !tauri.core) {
    applyState({
      settings: {
        theme: previewTheme || 'auto',
        intensity: params.get('intensity') || 'medium',
        decorations: params.get('decor') !== '0',
        paused: false,
      },
    });

    const warm = Number(params.get('warm') || 0);
    if (warm > 0) {
      // 预热模拟：用于开发截图，瞬间推进指定秒数的画面
      stopLoop();
      const step = 1 / 60;
      const advance = (seconds) => {
        const steps = Math.max(0, Math.round(seconds * 60));
        for (let i = 0; i < steps; i++) {
          clock += step;
          if (isBack) continue;
          scene.snow.update(step, clock);
          scene.theme?.update(step, clock);
          scene.pets.update(step, clock);
        }
      };
      const delay = Math.min(warm, Math.max(0, Number(params.get('effectDelay') || 0)));
      advance(warm - delay);
      if (previewEffect) scene.theme?.trigger(previewEffect);
      advance(delay);
      if (params.get('snowman') === '1') scene.snow.demoSnowman();
      draw(clock);
    } else if (previewEffect) {
      setTimeout(() => scene.theme?.trigger(previewEffect), 1200);
    }
    return;
  }

  try {
    reportDebug(
      `boot ${meta.label || 'preview'} index=${meta.index} back=${isBack} css=${window.innerWidth}x${window.innerHeight} dpr=${window.devicePixelRatio} meta=${JSON.stringify(meta)}`,
    );
    const state = await tauri.core.invoke('get_state');
    applyState(state);
    await tauri.event.listen('settings:changed', (e) => applyState(e.payload));
    // 背景层只需要跟随主题/装饰开关，不处理交互、声音与窗口轮询
    if (isBack) return;
    await tauri.event.listen('effect:trigger', (e) => {
      scene.sfx?.resume();
      scene.theme?.trigger(e.payload);
    });
    await tauri.event.listen('pointer:move', (e) => {
      // 少数 WebView 的自动播放策略要求一次交互才能启动音频
      scene.sfx?.resume();
      const p = e && e.payload;
      if (!p) return;
      let x;
      let y;
      if (p.local) {
        // Windows：坐标已经换算成本屏局部 CSS 像素，并带显示器索引。
        if (
          Number.isInteger(p.display) &&
          Number.isInteger(meta.index) &&
          p.display !== meta.index
        ) {
          return;
        }
        // Windows 指针也按后端 scale_factor 换算，和雪面用同一个
        // 「CSS 视口 / 显示器尺寸」比例校正。
        const ps = scene.snow.pointerScale || { x: 1, y: 1 };
        x = p.x * ps.x;
        y = p.y * ps.y;
      } else {
        // macOS：全局屏幕点，减去当前显示器原点。
        const d = scene.snow.display;
        if (!d) return;
        x = p.x - d.x;
        y = p.y - d.y;
      }
      if (x > -60 && x < scene.w + 60 && y > -60 && y < scene.h + 60) {
        const now = performance.now() / 1000;
        const down = !!p.down;
        // 主题装饰 / 小人物优先接管按住拖动；其余事件交给雪球系统
        let handled = scene.theme?.pointerMove?.(x, y, now, down) === true;
        if (!handled) handled = scene.pets?.pointerMove?.(x, y, now, down) === true;
        if (handled) scene.snow.syncPointer(x, y, now);
        else scene.snow.pointerMove(x, y, now, down);
        syncCapture(tauri, x, y);
      } else if (
        captureOn ||
        scene.snow.drag ||
        scene.theme?.pointerActive?.() ||
        scene.pets?.pointerActive?.()
      ) {
        scene.snow.cancelPointer();
        scene.theme?.cancelPointer?.();
        scene.pets?.cancelPointer?.();
        setCapture(tauri, false);
      }
    });
    pollSurfaces();
  } catch (err) {
    console.error('[节日雪] 初始化失败', err);
    reportError(`boot-failed: ${(err && (err.stack || err.message)) || err}`);
  }
}

boot();
