import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveTheme,
  inSpringSeason,
  inChristmasSeason,
  daysToCNY,
  nextCNY,
  festivalCaption,
  themeLabel,
  CNY_DATES,
  DEFAULT_SETTINGS,
} from '../src/renderer/core.js';

const d = (y, m, day) => new Date(y, m - 1, day, 12, 0, 0);

test('默认设置合法', () => {
  assert.equal(DEFAULT_SETTINGS.theme, 'auto');
  assert.ok(['light', 'medium', 'heavy'].includes(DEFAULT_SETTINGS.intensity));
});

test('显式主题优先于日期', () => {
  assert.equal(resolveTheme('spring', d(2026, 12, 25)), 'spring');
  assert.equal(resolveTheme('christmas', d(2027, 2, 6)), 'christmas');
});

test('春节窗口：除夕前 14 天到正月十六', () => {
  // 2027 春节：2 月 6 日
  assert.equal(inSpringSeason(d(2027, 1, 23)), true);
  assert.equal(inSpringSeason(d(2027, 2, 6)), true);
  assert.equal(inSpringSeason(d(2027, 2, 22)), true);
  assert.equal(inSpringSeason(d(2027, 2, 23)), false);
  assert.equal(resolveTheme('auto', d(2027, 2, 6)), 'spring');
});

test('圣诞季：11 月 15 日至次年 1 月 7 日', () => {
  assert.equal(inChristmasSeason(d(2026, 11, 15)), true);
  assert.equal(inChristmasSeason(d(2026, 12, 25)), true);
  assert.equal(inChristmasSeason(d(2027, 1, 7)), true);
  assert.equal(resolveTheme('auto', d(2026, 12, 12)), 'christmas');
});

test('非节日窗口时选择更近的节日', () => {
  // 6 月 1 日：距圣诞更近
  assert.equal(resolveTheme('auto', d(2026, 6, 1)), 'christmas');
  // 1 月 20 日：已过圣诞季，距春节更近
  assert.equal(resolveTheme('auto', d(2027, 1, 20)), 'spring');
});

test('春节日期表与倒计时', () => {
  assert.ok(CNY_DATES.length >= 10);
  assert.equal(daysToCNY(d(2026, 12, 12)), 56); // 2027-02-06
  assert.equal(daysToCNY(d(2027, 2, 6)), 0);
  assert.equal(nextCNY(d(2026, 12, 12)).getFullYear(), 2027);
});

test('面板文案', () => {
  assert.equal(festivalCaption('spring', d(2026, 12, 12)), '距春节还有 56 天');
  assert.equal(festivalCaption('spring', d(2027, 2, 7)), '新春快乐 · 正月里');
  assert.equal(festivalCaption('spring', d(2027, 2, 6)), '今天就是春节');
  assert.equal(festivalCaption('christmas', d(2026, 12, 12)), '距圣诞还有 13 天');
  assert.equal(themeLabel('spring'), '春节');
  assert.equal(themeLabel('christmas'), '圣诞');
});
