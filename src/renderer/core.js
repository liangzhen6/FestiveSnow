// 节日与主题判定（纯函数，overlay / panel 共用，可单元测试）

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'auto',      // auto | christmas | spring
  intensity: 'medium', // light | medium | heavy
  decorations: true,
  paused: false,
  music: false,
  sfx: true,
});

// 2024–2040 年春节（农历正月初一）公历日期
export const CNY_DATES = [
  '2024-02-10', '2025-01-29', '2026-02-17', '2027-02-06', '2028-01-26',
  '2029-02-13', '2030-02-03', '2031-01-23', '2032-02-11', '2033-01-31',
  '2034-02-19', '2035-02-08', '2036-01-28', '2037-02-15', '2038-02-04',
  '2039-01-24', '2040-02-12',
];

const DAY = 86400000;

function atNoon(y, m, d) {
  return new Date(y, m, d, 12, 0, 0, 0);
}

function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return atNoon(y, m - 1, d);
}

function dayStart(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** 下一个（含当天的）春节 */
export function nextCNY(now = new Date()) {
  const t = dayStart(now);
  for (const s of CNY_DATES) {
    const d = parseDate(s);
    if (dayStart(d) >= t) return d;
  }
  return null;
}

/** 与春节相差的天数：>0 未到，0 当天，<0 已过 */
export function daysToCNY(now = new Date()) {
  const n = nextCNY(now);
  if (!n) return null;
  return Math.round((dayStart(n) - dayStart(now)) / DAY);
}

/** 是否处于「春节季」：春节前 14 天 ～ 正月十六 */
export function inSpringSeason(now = new Date()) {
  const t = dayStart(now);
  for (const s of CNY_DATES) {
    const cny = dayStart(parseDate(s));
    if (t >= cny - 14 * DAY && t <= cny + 16 * DAY) return true;
  }
  return false;
}

/** 是否处于「圣诞季」：11 月 15 日 ～ 次年 1 月 7 日 */
export function inChristmasSeason(now = new Date()) {
  const y = now.getFullYear();
  const t = dayStart(now);
  const nov15 = dayStart(atNoon(y, 10, 15));
  const dec31 = dayStart(atNoon(y, 11, 31));
  const jan1 = dayStart(atNoon(y, 0, 1));
  const jan7 = dayStart(atNoon(y, 0, 7));
  return (t >= nov15 && t <= dec31) || (t >= jan1 && t <= jan7);
}

/**
 * 根据设置解析实际主题。
 * auto：春节季 → 春节；圣诞季 → 圣诞；其余时间取距下一个节日更近者。
 */
export function resolveTheme(setting, now = new Date()) {
  if (setting === 'christmas' || setting === 'spring') return setting;
  if (inSpringSeason(now)) return 'spring';
  if (inChristmasSeason(now)) return 'christmas';

  const t = dayStart(now);
  const y = now.getFullYear();
  const xmas = dayStart(atNoon(y, 11, 25));
  const nextXmas = t <= xmas ? xmas : dayStart(atNoon(y + 1, 11, 25));
  const n = nextCNY(now);
  if (!n) return 'christmas';
  return dayStart(n) < nextXmas ? 'spring' : 'christmas';
}

/** 面板文案：当前所在节日的补充说明 */
export function festivalCaption(theme, now = new Date()) {
  const t = dayStart(now);
  if (theme === 'spring') {
    // 正处于某个春节窗口内（含节前 14 天与正月）
    for (const s of CNY_DATES) {
      const cny = dayStart(parseDate(s));
      if (t >= cny - 14 * DAY && t <= cny + 16 * DAY) {
        const diff = Math.round((t - cny) / DAY);
        if (diff === 0) return '今天就是春节';
        if (diff > 0) return '新春快乐 · 正月里';
        return `距春节还有 ${-diff} 天`;
      }
    }
    const days = daysToCNY(now);
    if (days == null) return '春节季';
    return `距春节还有 ${days} 天`;
  }
  // christmas
  const y = now.getFullYear();
  let xmas = dayStart(atNoon(y, 11, 25));
  if (t > xmas) xmas = dayStart(atNoon(y + 1, 11, 25));
  const days = Math.round((xmas - t) / DAY);
  if (days <= 0) return '圣诞快乐';
  if (days <= 20) return `距圣诞还有 ${days} 天`;
  return '冬日雪季';
}

export function themeLabel(theme) {
  return theme === 'spring' ? '春节' : '圣诞';
}
