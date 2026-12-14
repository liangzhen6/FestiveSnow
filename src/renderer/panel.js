// 控制面板：主题选择、雪量、装饰开关、节日效果

import { DEFAULT_SETTINGS, resolveTheme, festivalCaption } from './core.js';

const params = new URLSearchParams(location.search);
const tauri = window.__TAURI__ && window.__TAURI__.core ? window.__TAURI__ : null;
const invoke = (cmd, args) => (tauri ? tauri.core.invoke(cmd, args) : Promise.resolve(null));

let state = {
  settings: { ...DEFAULT_SETTINGS, ...(params.get('theme') ? { theme: params.get('theme') } : {}) },
  login: false,
  version: '0.1.1',
};

const $ = (id) => document.getElementById(id);
const els = {
  card: $('card'),
  ver: $('ver'),
  preview: $('preview'),
  artChristmas: $('artChristmas'),
  artSpring: $('artSpring'),
  caption: $('festivalCaption'),
  themeName: $('themeName'),
  autoTheme: $('autoTheme'),
  intensity: $('intensitySeg'),
  snowDesc: $('snowDesc'),
  decor: $('decor'),
  sfx: $('sfx'),
  music: $('music'),
  musicRow: $('musicRow'),
  musicNote: $('musicNote'),
  paused: $('paused'),
  login: $('login'),
  effectBtn: $('effectBtn'),
  plowBtn: $('plowBtn'),
  close: $('close'),
  quit: $('quit'),
};

const INTENSITY_LABEL = { light: '小雪', medium: '中雪', heavy: '大雪' };

function render() {
  const s = state.settings;
  const theme = resolveTheme(s.theme);

  els.card.dataset.theme = theme;
  els.ver.textContent = `v${state.version}`;
  els.autoTheme.checked = s.theme === 'auto';

  document.querySelectorAll('.theme-card').forEach((card) => {
    card.classList.toggle('active', card.dataset.theme === theme);
  });

  if (render._theme !== theme) {
    render._theme = theme;
    els.preview.innerHTML = theme === 'spring' ? springArt() : christmasArt();
  }

  els.caption.textContent = festivalCaption(theme);
  els.themeName.textContent = theme === 'spring' ? '春节主题' : '圣诞主题';

  els.intensity.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('active', b.dataset.v === s.intensity);
  });
  els.snowDesc.textContent = INTENSITY_LABEL[s.intensity] || '中雪';

  els.decor.checked = !!s.decorations;
  els.sfx.checked = s.sfx !== false;
  els.music.checked = !!s.music;
  els.music.disabled = false;
  els.musicRow.classList.remove('disabled');
  els.musicNote.textContent = theme === 'christmas'
    ? '《铃儿响叮当》· Kevin MacLeod · CC BY 4.0'
    : '原创《新春电音》· 本项目原创 · MIT';
  els.paused.checked = !!s.paused;
  els.login.checked = !!state.login;

  els.effectBtn.textContent = theme === 'spring' ? '放一场烟花' : '圣诞老人巡游';
}

function setSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  render();
  invoke('set_settings', { patch }).catch((err) => console.error(err));
}

function flash(btn) {
  btn.classList.remove('flash');
  void btn.offsetWidth;
  btn.classList.add('flash');
}

// ---------- 事件 ----------

document.querySelectorAll('.theme-card').forEach((card) => {
  card.addEventListener('click', () => setSettings({ theme: card.dataset.theme }));
});

els.autoTheme.addEventListener('change', () => {
  if (els.autoTheme.checked) setSettings({ theme: 'auto' });
  else setSettings({ theme: resolveTheme('auto') });
});

els.intensity.querySelectorAll('button').forEach((b) => {
  b.addEventListener('click', () => setSettings({ intensity: b.dataset.v }));
});

els.decor.addEventListener('change', () => setSettings({ decorations: els.decor.checked }));
els.sfx.addEventListener('change', () => setSettings({ sfx: els.sfx.checked }));
els.music.addEventListener('change', () => setSettings({ music: els.music.checked }));
els.paused.addEventListener('change', () => setSettings({ paused: els.paused.checked }));

els.login.addEventListener('change', async () => {
  const enabled = els.login.checked;
  state.login = enabled;
  render();
  try {
    const actual = await invoke('set_login', { enabled });
    if (typeof actual === 'boolean') {
      state.login = actual;
      render();
    }
  } catch (err) {
    console.error(err);
  }
});

els.effectBtn.addEventListener('click', () => {
  flash(els.effectBtn);
  invoke('trigger_effect', { kind: 'sky' }).catch(console.error);
});

els.plowBtn.addEventListener('click', () => {
  flash(els.plowBtn);
  invoke('trigger_effect', { kind: 'plow' }).catch(console.error);
});

els.close.addEventListener('click', () => invoke('hide_panel').catch(console.error));
els.quit.addEventListener('click', () => invoke('quit_app').catch(console.error));

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') invoke('hide_panel').catch(console.error);
});

// ---------- 初始化 ----------

els.artChristmas.innerHTML = christmasCardArt();
els.artSpring.innerHTML = springCardArt();

if (tauri) {
  tauri.event.listen('settings:changed', (e) => {
    state.settings = { ...DEFAULT_SETTINGS, ...(e.payload.settings || {}) };
    if (typeof e.payload.login === 'boolean') state.login = e.payload.login;
    if (e.payload.version) state.version = e.payload.version;
    render();
  });
  invoke('get_state')
    .then((st) => {
      if (!st) return;
      state = {
        ...state,
        ...st,
        settings: { ...DEFAULT_SETTINGS, ...(st.settings || {}) },
      };
      render();
    })
    .catch((err) => console.error(err));
}

render();

// ---------- 插画工具 ----------

function snowDots(n, seedX, seedY, spreadY, width = 360) {
  let out = '';
  for (let i = 0; i < n; i++) {
    const x = 4 + ((i * seedX) % (width - 8));
    const y = 4 + ((i * seedY) % spreadY);
    const r = 0.55 + (i % 3) * 0.42;
    out += `<circle class="twinkle" cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="0.8" style="animation-delay:${((i % 8) * 0.34).toFixed(2)}s"/>`;
  }
  return out;
}

// ---------- 预览横幅（圣诞） ----------

function christmasArt() {
  const bulbColors = ['#ffe6a8', '#ff8f7d', '#9fe0a5', '#ffd479', '#9cc9ff', '#fff4d0', '#ffd479', '#ff8f7d'];
  let bulbs = '';
  for (let i = 0; i < 9; i++) {
    const x = 18 + i * 40;
    const y = 7 + (i % 2 === 0 ? 3.5 : 0);
    const c = bulbColors[i % bulbColors.length];
    bulbs += `<circle cx="${x}" cy="${y}" r="5" fill="${c}" opacity="0.16"/><circle cx="${x}" cy="${y}" r="2" fill="${c}"/>`;
  }

  return `<svg viewBox="0 0 360 96" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="csky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#081528"/>
        <stop offset="0.55" stop-color="#123143"/>
        <stop offset="1" stop-color="#0b2230"/>
      </linearGradient>
      <radialGradient id="cmoon" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#ffe6b0" stop-opacity="0.5"/>
        <stop offset="0.55" stop-color="#ffd98f" stop-opacity="0.1"/>
        <stop offset="1" stop-color="#ffd98f" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="ctree" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#328059"/>
        <stop offset="1" stop-color="#123c2a"/>
      </linearGradient>
      <linearGradient id="cstar" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff2bd"/>
        <stop offset="1" stop-color="#e8a72b"/>
      </linearGradient>
    </defs>
    <rect width="360" height="96" fill="url(#csky)"/>
    <circle cx="300" cy="22" r="34" fill="url(#cmoon)"/>
    <circle cx="300" cy="22" r="8" fill="#ffe8b5" opacity="0.95"/>
    <path d="M-2 6 Q 43 15 88 6 T 178 6 T 268 6 T 362 6" fill="none" stroke="#3c5346" stroke-width="0.9" opacity="0.8"/>
    ${bulbs}

    <!-- 大圣诞树 -->
    <g transform="translate(92 84)">
      <rect x="-2" y="-2" width="4" height="8" fill="#5b412e"/>
      <path d="M0 -26 L17 0 L-17 0 Z" fill="url(#ctree)"/>
      <path d="M0 -36 L12.5 -12 L-12.5 -12 Z" fill="url(#ctree)"/>
      <path d="M0 -45 L8.5 -25 L-8.5 -25 Z" fill="url(#ctree)"/>
      <path d="M-17 0 H17 M-12.5 -12 H12.5 M-8.5 -25 H8.5" stroke="#fff" stroke-width="1.3" opacity="0.75" stroke-linecap="round"/>
      <path d="M0 -52 l2 4.2 4.6 0.6 -3.3 3.2 0.8 4.6 -4.1 -2.2 -4.1 2.2 0.8 -4.6 -3.3 -3.2 4.6 -0.6 Z" fill="url(#cstar)"/>
      <circle cx="-7" cy="-8" r="1.6" fill="#e44c43"/>
      <circle cx="6" cy="-5" r="1.4" fill="#f2c14e"/>
      <circle cx="-3" cy="-18" r="1.4" fill="#cfe8ff"/>
      <circle cx="5" cy="-23" r="1.3" fill="#e44c43"/>
      <circle cx="-5" cy="-30" r="1.2" fill="#f2c14e"/>
    </g>

    <!-- 小圣诞树 -->
    <g transform="translate(304 86) scale(0.62)">
      <rect x="-2" y="-2" width="4" height="8" fill="#5b412e"/>
      <path d="M0 -26 L17 0 L-17 0 Z" fill="url(#ctree)"/>
      <path d="M0 -36 L12.5 -12 L-12.5 -12 Z" fill="url(#ctree)"/>
      <path d="M0 -45 L8.5 -25 L-8.5 -25 Z" fill="url(#ctree)"/>
      <path d="M-17 0 H17 M-12.5 -12 H12.5" stroke="#fff" stroke-width="1.4" opacity="0.75" stroke-linecap="round"/>
      <path d="M0 -52 l2 4.2 4.6 0.6 -3.3 3.2 0.8 4.6 -4.1 -2.2 -4.1 2.2 0.8 -4.6 -3.3 -3.2 4.6 -0.6 Z" fill="url(#cstar)"/>
    </g>

    <!-- 树底礼物 -->
    <g transform="translate(56 88)">
      <rect x="-7" y="-9" width="14" height="10" rx="1.4" fill="#c8433d"/>
      <rect x="-1.6" y="-9" width="3.2" height="10" fill="#f2cf7e"/>
      <rect x="-7" y="-5.6" width="14" height="1.8" fill="#f2cf7e"/>
      <rect x="9" y="-7" width="10" height="8" rx="1.2" fill="#2f7a4d"/>
      <rect x="13.4" y="-7" width="1.8" height="8" fill="#ffe3a8"/>
    </g>

    ${snowDots(30, 53, 37, 84)}

    <path d="M0 88 Q 62 82 130 87 T 360 85 L 360 96 L 0 96 Z" fill="#e9f2fc" opacity="0.97"/>
    <path d="M0 88 Q 62 82 130 87 T 360 85" fill="none" stroke="#b8cee4" stroke-width="0.7" opacity="0.7"/>
  </svg>`;
}

// ---------- 预览横幅（春节） ----------

function springArt() {
  return `<svg viewBox="0 0 360 96" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="ssky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2a0910"/>
        <stop offset="0.55" stop-color="#4a1014"/>
        <stop offset="1" stop-color="#1c0609"/>
      </linearGradient>
      <radialGradient id="sglow" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#ff7a4d" stop-opacity="0.35"/>
        <stop offset="0.6" stop-color="#ff4d3c" stop-opacity="0.08"/>
        <stop offset="1" stop-color="#ff4d3c" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="lantern" cx="0.42" cy="0.32" r="0.75">
        <stop offset="0" stop-color="#ff7f66"/>
        <stop offset="0.45" stop-color="#e02a24"/>
        <stop offset="1" stop-color="#8d0d12"/>
      </radialGradient>
      <linearGradient id="sgold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff0bd"/>
        <stop offset="1" stop-color="#d9a441"/>
      </linearGradient>
    </defs>
    <rect width="360" height="96" fill="url(#ssky)"/>
    <circle cx="180" cy="24" r="90" fill="url(#sglow)" class="glowpulse"/>

    <!-- 横批 -->
    <g>
      <rect x="118" y="5" width="124" height="23" rx="2" fill="#c81e1e" stroke="#7e0c0e" stroke-width="1"/>
      <rect x="121" y="8" width="118" height="17" rx="1" fill="none" stroke="#f2cf7e" stroke-width="0.6" opacity="0.8"/>
      <text x="180" y="21" text-anchor="middle" font-family="'Songti SC','KaiTi','SimSun',serif"
        font-size="12" font-weight="700" fill="url(#sgold)" letter-spacing="4">恭贺新禧</text>
    </g>

    <!-- 烟花 -->
    <g stroke="#ffd166" stroke-width="0.9" opacity="0.8" stroke-linecap="round">
      <path d="M262 24 L262 10 M262 24 L273 15 M262 24 L273 33 M262 24 L251 33 M262 24 L251 15"/>
      <g fill="#ffd166" stroke="none" opacity="0.85">
        <circle cx="262" cy="9.4" r="1.2"/><circle cx="274" cy="14.4" r="1.2"/>
        <circle cx="274" cy="33.6" r="1.2"/><circle cx="250" cy="33.6" r="1.2"/>
        <circle cx="250" cy="14.4" r="1.2"/>
      </g>
    </g>

    <!-- 灯笼 -->
    <g class="lantern">
      <line x1="74" y1="0" x2="74" y2="7" stroke="#7a1a18" stroke-width="0.9"/>
      <rect x="70.5" y="6" width="7" height="2.2" rx="0.8" fill="#e8b94f"/>
      <ellipse cx="74" cy="19" rx="9.5" ry="11" fill="url(#lantern)"/>
      <path d="M74 8.8 V29.2" stroke="#8f1518" stroke-width="0.5" opacity="0.45"/>
      <ellipse cx="74" cy="19" rx="2.6" ry="11" fill="none" stroke="#fff" stroke-width="0.3" opacity="0.18"/>
      <rect x="70.5" y="29.4" width="7" height="2.2" rx="0.8" fill="#e8b94f"/>
      <path d="M74 31.6 v4" stroke="#e8b94f" stroke-width="1"/>
      <path d="M71.6 36.6 l-1.1 5.6 M74 37 v5.8 M76.4 36.6 l1.1 5.6" stroke="#d92c2a" stroke-width="1.6" stroke-linecap="round"/>
    </g>
    <g class="lantern" style="animation-delay:-1.7s">
      <line x1="292" y1="0" x2="292" y2="6" stroke="#7a1a18" stroke-width="0.9"/>
      <rect x="288.5" y="5" width="7" height="2.2" rx="0.8" fill="#e8b94f"/>
      <ellipse cx="292" cy="17" rx="8.2" ry="9.6" fill="url(#lantern)"/>
      <path d="M292 8 V26" stroke="#8f1518" stroke-width="0.5" opacity="0.45"/>
      <rect x="288.5" y="26" width="7" height="2.2" rx="0.8" fill="#e8b94f"/>
      <path d="M292 28.2 v3.6" stroke="#e8b94f" stroke-width="0.9"/>
      <path d="M289.8 31.8 l-0.9 5 M292 32.2 v5.2 M294.2 31.8 l0.9 5" stroke="#d92c2a" stroke-width="1.4" stroke-linecap="round"/>
    </g>

    <!-- 倒福 -->
    <g>
      <path d="M180 44 L198 62 L180 80 L162 62 Z" fill="#c81e1e" stroke="#f2cf7e" stroke-width="0.9"/>
      <path d="M180 48 L194 62 L180 76 L166 62 Z" fill="none" stroke="#8f0e13" stroke-width="0.6" opacity="0.7"/>
      <text x="180" y="63" transform="rotate(180 180 62)" text-anchor="middle" dominant-baseline="central"
        font-family="'Songti SC','KaiTi','SimSun',serif" font-size="14" font-weight="700" fill="url(#sgold)">福</text>
      <path d="M168 53 L180 45 L192 53" fill="none" stroke="#fff" stroke-width="1.8" opacity="0.8" stroke-linecap="round"/>
    </g>

    <!-- 梅枝 -->
    <g stroke-linecap="round" fill="none">
      <path d="M362 88 C 338 80, 328 66, 310 60" stroke="#3e241d" stroke-width="3.4"/>
      <path d="M330 74 C 322 68, 316 66, 308 66" stroke="#3e241d" stroke-width="2"/>
      <path d="M312 60 C 306 54, 304 50, 297 48" stroke="#3e241d" stroke-width="1.5"/>
    </g>
    <g fill="#ffb0c0">
      <circle cx="308" cy="65" r="2.4"/><circle cx="305.4" cy="63" r="1.8"/><circle cx="307.4" cy="61.2" r="1.7"/>
      <circle cx="296" cy="47" r="2.1"/><circle cx="293.6" cy="45" r="1.5"/>
    </g>
    <g fill="#f2cf7e">
      <circle cx="308" cy="65" r="0.9"/><circle cx="296" cy="47" r="0.8"/>
    </g>

    ${snowDots(32, 59, 41, 84)}

    <path d="M0 89 Q 72 83 150 88 T 360 86 L 360 96 L 0 96 Z" fill="#e9f2fc" opacity="0.97"/>
    <path d="M0 89 Q 72 83 150 88 T 360 86" fill="none" stroke="#b8cee4" stroke-width="0.7" opacity="0.7"/>
  </svg>`;
}

// ---------- 主题卡片插画 ----------

function christmasCardArt() {
  const colors = ['#ffe6a8', '#ff8f7d', '#9fe0a5', '#ffd479', '#9cc9ff', '#fff4d0'];
  let bulbs = '';
  for (let i = 0; i < 6; i++) {
    bulbs += `<circle cx="${16 + i * 30}" cy="${7 + (i % 2) * 3}" r="3.4" fill="${colors[i]}" opacity="0.18"/>
      <circle cx="${16 + i * 30}" cy="${7 + (i % 2) * 3}" r="1.4" fill="${colors[i]}"/>`;
  }
  return `<svg viewBox="0 0 180 72" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="ccsky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#09172c"/><stop offset="1" stop-color="#0d2b38"/>
      </linearGradient>
      <linearGradient id="cctree" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#328059"/><stop offset="1" stop-color="#123c2a"/>
      </linearGradient>
    </defs>
    <rect width="180" height="72" fill="url(#ccsky)"/>
    <circle cx="148" cy="16" r="22" fill="#ffd98f" opacity="0.1"/>
    <path d="M-2 6 Q 28 13 58 6 T 118 6 T 182 6" fill="none" stroke="#3c5346" stroke-width="0.8" opacity="0.8"/>
    ${bulbs}
    <g transform="translate(52 66)">
      <rect x="-1.6" y="-2" width="3.2" height="7" fill="#5b412e"/>
      <path d="M0 -22 L14 0 L-14 0 Z" fill="url(#cctree)"/>
      <path d="M0 -31 L10.5 -10 L-10.5 -10 Z" fill="url(#cctree)"/>
      <path d="M0 -39 L7 -21 L-7 -21 Z" fill="url(#cctree)"/>
      <path d="M-14 0 H14 M-10.5 -10 H10.5 M-7 -21 H7" stroke="#fff" stroke-width="1.1" opacity="0.75" stroke-linecap="round"/>
      <path d="M0 -45 l1.7 3.6 3.9 0.5 -2.8 2.7 0.7 3.9 -3.5 -1.9 -3.5 1.9 0.7 -3.9 -2.8 -2.7 3.9 -0.5 Z" fill="#f2cf7e"/>
      <circle cx="-6" cy="-7" r="1.3" fill="#e44c43"/>
      <circle cx="5" cy="-4" r="1.2" fill="#f2c14e"/>
      <circle cx="-2" cy="-16" r="1.2" fill="#cfe8ff"/>
    </g>
    <g transform="translate(30 68)">
      <rect x="-5" y="-7" width="10" height="8" rx="1.2" fill="#c8433d"/>
      <rect x="-1.2" y="-7" width="2.4" height="8" fill="#f2cf7e"/>
      <rect x="-5" y="-4.4" width="10" height="1.4" fill="#f2cf7e"/>
    </g>
    ${snowDots(16, 47, 31, 62, 180)}
    <path d="M0 66 Q 40 61 88 65 T 180 63 L 180 72 L 0 72 Z" fill="#e9f2fc" opacity="0.97"/>
  </svg>`;
}

function springCardArt() {
  return `<svg viewBox="0 0 180 72" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="scsky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2a0910"/><stop offset="0.6" stop-color="#4a1014"/><stop offset="1" stop-color="#20070a"/>
      </linearGradient>
      <radialGradient id="sclantern" cx="0.42" cy="0.32" r="0.75">
        <stop offset="0" stop-color="#ff7f66"/><stop offset="0.45" stop-color="#e02a24"/><stop offset="1" stop-color="#8d0d12"/>
      </radialGradient>
      <linearGradient id="scgold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff0bd"/><stop offset="1" stop-color="#d9a441"/>
      </linearGradient>
    </defs>
    <rect width="180" height="72" fill="url(#scsky)"/>
    <circle cx="90" cy="20" r="48" fill="#ff4d3c" opacity="0.1"/>
    <g class="lantern">
      <line x1="46" y1="0" x2="46" y2="6" stroke="#7a1a18" stroke-width="0.8"/>
      <rect x="43" y="5" width="6" height="2" rx="0.7" fill="#e8b94f"/>
      <ellipse cx="46" cy="16" rx="8" ry="9.4" fill="url(#sclantern)"/>
      <rect x="43" y="24.4" width="6" height="2" rx="0.7" fill="#e8b94f"/>
      <path d="M46 26.4 v3.6" stroke="#e8b94f" stroke-width="0.9"/>
      <path d="M43.8 30 l-0.8 4.4 M46 30.4 v4.6 M48.2 30 l0.8 4.4" stroke="#d92c2a" stroke-width="1.3" stroke-linecap="round"/>
    </g>
    <g>
      <path d="M104 34 L118 48 L104 62 L90 48 Z" fill="#c81e1e" stroke="#f2cf7e" stroke-width="0.8"/>
      <text x="104" y="49" transform="rotate(180 104 48)" text-anchor="middle" dominant-baseline="central"
        font-family="'Songti SC','KaiTi','SimSun',serif" font-size="10.5" font-weight="700" fill="url(#scgold)">福</text>
    </g>
    <g stroke="#ffd166" stroke-width="0.7" opacity="0.75" stroke-linecap="round">
      <path d="M146 20 L146 10 M146 20 L154 13 M146 20 L154 27 M146 20 L138 27 M146 20 L138 13"/>
    </g>
    <g fill="#ffb0c0">
      <circle cx="160" cy="54" r="2.2"/><circle cx="156" cy="51" r="1.6"/><circle cx="164" cy="49" r="1.6"/>
    </g>
    ${snowDots(14, 43, 29, 60, 180)}
    <path d="M0 64 Q 42 59 86 63 T 180 61 L 180 72 L 0 72 Z" fill="#e9f2fc" opacity="0.97"/>
  </svg>`;
}
