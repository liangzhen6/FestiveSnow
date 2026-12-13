import test from 'node:test';
import assert from 'node:assert/strict';

import { Snow } from '../src/renderer/snow.js';
import { Theme } from '../src/renderer/theme.js';
import { SpringTheme } from '../src/renderer/spring.js';
import { ChristmasTheme } from '../src/renderer/christmas.js';
import { Pets } from '../src/renderer/pets.js';

function scene() {
  return { w: 1800, h: 1169, theme: null };
}

test('完全被前窗遮住的窗口不产生积雪面', () => {
  const snow = new Snow(scene());
  snow.syncSurfaces(
    [
      { id: 'front', x: -1, y: 39, w: 1800, h: 1046, pile: false },
      { id: 'back', x: 460, y: 264, w: 880, h: 640, pile: true },
    ],
    { id: 'dock', x: 58, y: 1085, w: 1684, h: 84, pile: true },
  );
  assert.deepEqual(
    snow.surfaces.filter((s) => s.kind === 'window').map((s) => s.id),
    [],
  );
  assert.equal(snow.dock.id, 'dock');
});

test('部分遮挡只保留露出的那一段', () => {
  const snow = new Snow(scene());
  snow.setSurfaces(
    [
      { id: 'cover', x: 460, y: 200, w: 440, h: 300, pile: false },
      { id: 'part', x: 460, y: 264, w: 880, h: 640, pile: true },
    ],
    null,
  );
  const ws = snow.surfaces.filter((s) => s.kind === 'window');
  assert.equal(ws.length, 1);
  assert.equal(ws[0].x, 900);
  assert.equal(ws[0].w, 440);
});

test('窗口上方的遮挡不影响下方窗口的积雪', () => {
  const snow = new Snow(scene());
  snow.setSurfaces(
    [
      { id: 'top', x: 100, y: 100, w: 500, h: 200, pile: false },
      { id: 'low', x: 100, y: 600, w: 500, h: 300, pile: true },
    ],
    null,
  );
  const ws = snow.surfaces.filter((s) => s.kind === 'window');
  assert.equal(ws.length, 1);
  assert.equal(ws[0].id, 'low');
  assert.equal(ws[0].x, 100);
  assert.equal(ws[0].w, 500);
});

test('窗口移动时积雪会被抖落', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([{ id: 'w', x: 100, y: 300, w: 400, h: 200, pile: true }], null);
  const s = snow.surfaces[0];
  s.add(300, 999);
  assert.ok(s.heightAt(300) > 0);
  snow.setSurfaces([{ id: 'w', x: 200, y: 300, w: 400, h: 200, pile: true }], null);
  assert.equal(snow.surfaces[0].average(), 0);
  assert.ok(snow.particles.length > 0);
});

test('窗口移动时积雪、雪球会被抖落', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([{ id: 'w', x: 100, y: 300, w: 400, h: 200, pile: true }], null);
  const s = snow.surfaces[0];
  s.add(200, 999);
  const ball = snow.addBall(s, 240, 12);
  snow.releaseSurface(s);
  assert.equal(s.average(), 0);
  assert.equal(ball.falling, true);
  assert.ok(snow.particles.length > 0);
});

test('滚雪球会把经过的积雪卷走，球也随之变大', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([{ id: 'w', x: 100, y: 300, w: 400, h: 200, pile: true }], null);
  const s = snow.surfaces[0];
  s.add(220, 999);
  const before = s.heightAt(220);
  assert.ok(before > 3);
  const ball = snow.addBall(s, 220, 4);
  assert.equal(ball.r, 4);
  snow.rollBall(ball, s, 260);
  assert.ok(s.heightAt(220) < before);
  assert.ok(ball.r > 4);
  // 滚动过的雪面不会再凭空补回来
  assert.ok(s.average() < s.maxH);
});

test('按住拖动雪球，把三颗摞成雪人', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([{ id: 'w', x: 100, y: 300, w: 400, h: 200, pile: true }], null);
  const s = snow.surfaces[0];
  const base = snow.addBall(s, 220, 13);
  const mid = snow.addBall(s, 224, 11);

  // 按住中间的球，拖到底球正上方松手
  snow.pointer = { x: mid.x, y: mid.y, t: 0 };
  snow.pointerMove(mid.x, mid.y, 0.1, true);
  assert.ok(snow.drag && snow.drag.ball === mid);
  snow.pointerMove(base.x, base.y - base.r - mid.r, 0.2, true);
  snow.pointerMove(base.x, base.y - base.r - mid.r, 0.3, false);
  assert.equal(snow.drag, null);
  assert.equal(mid.below, base);
  assert.equal(base.above, mid);

  const top = snow.addBall(s, 220, 9);
  const midY = mid.y;
  snow.pointerMove(top.x, top.y, 0.4, true);
  snow.pointerMove(mid.x, midY - mid.r - top.r, 0.5, true);
  snow.pointerMove(mid.x, midY - mid.r - top.r, 0.6, false);
  assert.equal(top.below, mid);
  assert.equal(base.above.above, top);

  snow.updateBalls(0.016, 0.7);
  assert.ok(top.y < mid.y && mid.y < base.y);
});

test('拖到空中松手后，雪球快速落到 Dock 上', () => {
  const snow = new Snow(scene());
  snow.setSurfaces(
    [{ id: 'w', x: 100, y: 300, w: 800, h: 200, pile: true }],
    { id: 'dock', x: 100, y: 800, w: 1600, h: 60, pile: true },
  );
  const s = snow.surfaces.find((it) => it.kind === 'window');
  const dock = snow.dock;
  const ball = snow.addBall(s, 240, 10);
  snow.pointerMove(240, ball.y, 0, true);
  snow.pointerMove(340, 200, 0.2, true);
  snow.pointerMove(340, 200, 0.3, false);
  assert.equal(ball.falling, true, '离承接面较远时应先下落而不是瞬移');
  let frames = 0;
  while (ball.falling && frames < 600) {
    snow.updateBalls(1 / 60, 0.3 + frames / 60);
    frames++;
  }
  assert.equal(ball.falling, false);
  assert.equal(ball.surface, dock);
  assert.ok(Math.abs(ball.x - 340) < 160);
  assert.ok(Math.abs(ball.y + ball.r - dock.y) < 3);
  assert.ok(frames < 240, `应该按糖葫芦的速度下落（实际 ${frames} 帧）`);
});

test('从窗口拖出来的雪球会快速落到 Dock 上，而不是穿过去', () => {
  const snow = new Snow(scene());
  snow.setSurfaces(
    [{ id: 'w', x: 100, y: 200, w: 400, h: 300, pile: true }],
    { id: 'dock', x: 50, y: 1000, w: 1600, h: 80, pile: true },
  );
  const win = snow.surfaces.find((it) => it.kind === 'window');
  const ball = snow.addBall(win, 200, 12);
  ball.x = 700; // 松手时已经在窗口外
  snow.dropBall(ball, 0, 200);

  let frames = 0;
  while (ball.falling && frames < 600) {
    snow.updateBalls(1 / 60, frames / 60);
    frames++;
  }
  assert.equal(ball.falling, false);
  assert.equal(ball.surface.kind, 'dock');
  assert.ok(frames > 30 && frames < 260, `应该按糖葫芦的速度下落（实际 ${frames} 帧）`);
  assert.ok(Math.abs(ball.y + ball.r - ball.surface.y) < 2);
});

test('没有 Dock 时雪球快速落出屏幕后移除', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([{ id: 'w', x: 100, y: 200, w: 400, h: 300, pile: true }], null);
  const win = snow.surfaces[0];
  const ball = snow.addBall(win, 200, 10);
  ball.x = 700;
  snow.dropBall(ball, 0, 60);
  let frames = 0;
  while (snow.balls.includes(ball) && frames < 900) {
    snow.updateBalls(1 / 60, frames / 60);
    frames++;
  }
  assert.ok(!snow.balls.includes(ball));
  assert.ok(frames > 30 && frames < 300, `应该按糖葫芦的速度下落（实际 ${frames} 帧）`);
});

test('窗口移动时小人物跟着窗口一起平移', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  const pets = new Pets(sc);
  pets.setTheme('christmas');
  const pet = pets.pets[0];
  const platform = { x: 100, y: 300, w: 400, h: 200 };
  pet.platform = platform;
  pet.x = 160;
  pets.onPlatformMoved(platform, 55);
  assert.equal(pet.x, 215);
});

test('铲雪车会把 Dock 上的雪球 / 雪人推下去', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([], { id: 'dock', x: 100, y: 800, w: 1200, h: 60, pile: true });
  const ball = snow.addBall(snow.dock, 300, 12);
  snow.plows = [{
    surface: snow.dock, scale: 1, dir: 1, x: 242, speed: 100, dist: 0, sprayAcc: 0,
    baseY: snow.dock.y + 2, minX: 0, maxX: 1400,
  }];
  snow.update(1 / 60, 1);
  assert.equal(ball.falling, true);
  assert.equal(ball.surface, null);
  assert.equal(ball.clear, true);
});

test('铲雪车撞翻雪人后，整摞雪球都会掉下去并被清走', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([], { id: 'dock', x: 100, y: 800, w: 1200, h: 60, pile: true });
  const dock = snow.dock;
  const base = snow.addBall(dock, 300, 13);
  const mid = snow.addBall(dock, 300, 11);
  const top = snow.addBall(dock, 300, 9);
  base.above = mid;
  mid.below = base;
  mid.above = top;
  top.below = mid;

  snow.plows = [{
    surface: dock, scale: 1, dir: 1, x: 242, speed: 100, dist: 0, sprayAcc: 0,
    baseY: dock.y + 2, minX: 0, maxX: 1400,
  }];
  snow.update(1 / 60, 1);
  for (const b of [base, mid, top]) {
    assert.equal(b.falling, true, '整摞雪球都应该被撞翻');
    assert.equal(b.clear, true, '被铲雪车撞落的雪球不再落回雪面');
  }

  for (let i = 0; i < 600 && snow.balls.length; i++) snow.update(1 / 60, 1 + i / 60);
  assert.equal(snow.balls.length, 0, '雪球应该全部掉出屏幕并被清理');
});

test('铲雪车也会清扫窗口顶部的积雪', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([{ id: 'w', x: 300, y: 420, w: 700, h: 400, pile: true }], null);
  const win = snow.surfaces[0];
  for (let i = 0; i < win.cols; i++) win.heights[i] = win.maxH;
  const ball = snow.addBall(win, 520, 12);
  const k = 0.65;
  snow.plows = [{
    surface: win, scale: k, dir: 1, x: 510 - 34 * k, speed: 100, dist: 0, sprayAcc: 0,
    baseY: win.y + 2, minX: 0, maxX: 1400,
  }];
  snow.update(1 / 60, 1);
  assert.ok(win.average() < win.maxH);
  assert.equal(ball.falling, true);
});

test('每块有积雪的面会各自派出铲雪车', () => {
  const snow = new Snow(scene());
  snow.setSurfaces(
    [{ id: 'w', x: 300, y: 420, w: 700, h: 400, pile: true }],
    { id: 'dock', x: 100, y: 900, w: 1200, h: 60, pile: true },
  );
  for (const s of snow.surfaces) for (let i = 0; i < s.cols; i++) s.heights[i] = s.maxH;
  snow.plowCooldown = 0;
  snow.update(1 / 60, 1);
  assert.equal(snow.plows.length, 2);
  assert.ok(snow.plows.some((pl) => pl.surface === snow.dock && pl.scale === 1));
  assert.ok(snow.plows.some((pl) => pl.surface.kind === 'window' && pl.scale < 1));
  assert.ok(snow.plowCooldown >= 60 && snow.plowCooldown <= 80, '出车后冷却应在 60–80 秒');
});

test('点「清扫积雪」会立刻给所有窗口顶面和 Dock 派车', () => {
  const snow = new Snow(scene());
  snow.setSurfaces(
    [
      { id: 'a', x: 200, y: 300, w: 500, h: 300, pile: true },
      { id: 'b', x: 900, y: 500, w: 400, h: 300, pile: true },
    ],
    { id: 'dock', x: 0, y: 900, w: 1800, h: 60, pile: true },
  );
  const winA = snow.surfaces.find((s) => s.id === 'a');
  const winB = snow.surfaces.find((s) => s.id === 'b');

  // 即使没有积雪也要立刻出车
  snow.startCleanup();
  assert.equal(snow.plows.length, 3);
  assert.ok(snow.plows.some((pl) => pl.surface === snow.dock));
  assert.ok(snow.plows.some((pl) => pl.surface === winA));
  assert.ok(snow.plows.some((pl) => pl.surface === winB));
  for (const pl of snow.plows) {
    const s = pl.surface;
    const gap = pl.dir > 0 ? s.x - pl.x : pl.x - s.x1;
    assert.ok(gap >= 0, '从雪面外侧驶入');
    assert.ok(gap < 60, '车就在雪面边缘，点击后马上能看到');
  }

  // 再点一次会重新出车，不会叠加
  snow.startCleanup();
  assert.equal(snow.plows.length, 3);
  assert.ok(snow.plowCooldown >= 60 && snow.plowCooldown <= 80, '手动清扫后冷却也应在 60–80 秒');
});

test('糖葫芦能拖到窗口上，并跟着窗口移动', () => {
  const sc = {
    w: 1440, h: 900, insetTop: 24, settings: { decorations: true }, snow: null, theme: null,
  };
  sc.snow = new Snow(sc);
  sc.surfaceY = (x) => sc.snow.baseYAt(x);
  const theme = new SpringTheme(sc);
  theme.layout(1440, 900);
  sc.theme = theme;
  sc.snow.setSurfaces(
    [{ id: 'w', x: 300, y: 300, w: 600, h: 400, pile: true }],
    { id: 'dock', x: 100, y: 800, w: 1200, h: 60, pile: true },
  );

  const th = theme.tanghulu;
  const startY = theme.tanghuluBaseY() - 80;
  assert.ok(theme.hitTanghulu(th.x, startY));
  theme.pointerMove(th.x, startY, 0, true);
  assert.equal(theme.pointerActive(), true);
  // 在窗口上方松手：先下落，再落到窗口上
  theme.pointerMove(800, 140, 0.1, true);
  theme.pointerMove(800, 140, 0.2, false);
  assert.equal(theme.pointerActive(), false);
  assert.equal(th.falling, true);
  let frames = 0;
  while (th.falling && frames < 400) {
    theme.update(1 / 60, 0.2 + frames / 60);
    frames++;
  }
  assert.equal(th.surfaceId, 'w');
  assert.ok(Math.abs(th.baseY - 306) < 1.5);

  // 窗口右移，糖葫芦跟着走
  sc.snow.setSurfaces(
    [{ id: 'w', x: 380, y: 300, w: 600, h: 400, pile: true }],
    { id: 'dock', x: 100, y: 800, w: 1200, h: 60, pile: true },
  );
  theme.update(0.016, 0.3);
  assert.equal(Math.round(th.x), 880);
  assert.ok(Math.abs(th.baseY - 306) < 1.5);

  // 在窗口下方松手：不能向上吸回窗口，应该落到 Dock
  theme.pointerMove(th.x, theme.tanghuluBaseY() - 80, 0.4, true);
  theme.pointerMove(700, 420, 0.5, true);
  theme.pointerMove(700, 420, 0.6, false);
  assert.equal(th.falling, true);
  frames = 0;
  while (th.falling && frames < 500) {
    theme.update(1 / 60, 0.6 + frames / 60);
    frames++;
  }
  assert.equal(th.surfaceId, 'dock');
  assert.ok(Math.abs(th.baseY - 806) < 1.5);
});

test('红梅枝可以拖动，挂到窗口上并跟着窗口移动', () => {
  const sc = {
    w: 1440, h: 900, insetTop: 24, settings: { decorations: true }, snow: null, theme: null,
  };
  sc.snow = new Snow(sc);
  sc.surfaceY = (x) => sc.snow.baseYAt(x);
  const theme = new SpringTheme(sc);
  theme.layout(1440, 900);
  sc.theme = theme;
  sc.snow.setSurfaces(
    [{ id: 'w', x: 300, y: 300, w: 600, h: 400, pile: true }],
    { id: 'dock', x: 100, y: 800, w: 1200, h: 60, pile: true },
  );

  const p = theme.plum;
  const baseY = theme.plumBaseY();
  assert.ok(theme.hitPlum(p.x - 60, baseY - 100));
  theme.pointerMove(p.x - 60, baseY - 100, 0, true);
  assert.equal(theme.pointerActive(), true);

  // 拖到窗口顶面附近松手：吸附到窗口上
  theme.pointerMove(740, 196, 0.1, true);
  theme.pointerMove(740, 196, 0.2, false);
  assert.equal(theme.pointerActive(), false);
  assert.equal(p.surfaceId, 'w');
  assert.ok(Math.abs(p.x - 800) < 2);
  assert.ok(Math.abs(theme.plumBaseY() - 304) < 2);

  // 窗口右移，红梅跟着走
  sc.snow.setSurfaces(
    [{ id: 'w', x: 380, y: 300, w: 600, h: 400, pile: true }],
    { id: 'dock', x: 100, y: 800, w: 1200, h: 60, pile: true },
  );
  theme.update(0.016, 0.3);
  assert.equal(Math.round(p.x), 880);

  // 点一下：抖落积雪
  theme.pointerMove(780, 184, 0.4, true);
  theme.pointerMove(780, 184, 0.5, false);
  assert.ok(p.shakeT > 0);
  assert.equal(p.surfaceId, 'w');

  // 在窗口下方松手：落到 Dock，而不是被窗口吸回去
  theme.pointerMove(780, 184, 0.6, true);
  theme.pointerMove(736, 500, 0.7, true);
  theme.pointerMove(736, 500, 0.8, false);
  assert.equal(p.falling, true);
  let frames = 0;
  while (p.falling && frames < 400) {
    theme.update(1 / 60, 0.8 + frames / 60);
    frames++;
  }
  assert.equal(p.surfaceId, 'dock');
  assert.ok(Math.abs(theme.plumBaseY() - 804) < 1.5);
});

test('窗口轻微平移时积雪跟着窗口一起走', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([{ id: 'w', x: 100, y: 300, w: 400, h: 200, pile: true }], null);
  const s = snow.surfaces[0];
  s.add(220, 999);
  const col = Math.round((220 - s.x) / s.colW);
  const h = s.heights[col];
  assert.ok(h > 0);

  snow.setSurfaces([{ id: 'w', x: 103, y: 300, w: 400, h: 200, pile: true }], null);
  const moved = snow.surfaces[0];
  assert.equal(moved.x, 103);
  assert.equal(moved.heights[col], h);
  assert.equal(moved.heightAt(103 + col * moved.colW), h);
});

test('雪人抓任何一颗球都能整摞拖走', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([{ id: 'w', x: 100, y: 300, w: 600, h: 200, pile: true }], null);
  const s = snow.surfaces[0];
  const b1 = snow.addBall(s, 220, 14);
  const b2 = snow.addBall(s, 220, 10);
  const b3 = snow.addBall(s, 220, 8);
  b2.below = b1; b1.above = b2;
  b3.below = b2; b2.above = b3;
  b2.surface = null; b3.surface = null;
  b2.y = b1.y - b1.r - b2.r * 0.82;
  b3.y = b2.y - b2.r - b3.r * 0.82;

  snow.pointer = { x: b3.x, y: b3.y, t: 0 };
  snow.pointerMove(b3.x, b3.y, 0.1, true);
  assert.ok(snow.drag);
  assert.equal(snow.drag.ball, b1);
  snow.pointerMove(320, b3.y, 0.2, true);
  snow.pointerMove(320, b3.y, 0.3, false);
  assert.equal(b1.x, 320);
  assert.equal(b1.above, b2);
  assert.equal(b2.above, b3);
  assert.equal(b1.falling, false);
});

test('地上的礼物盒等小物可以被拖到窗口上', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.snow.setSurfaces(
    [{ id: 'w', x: 100, y: 300, w: 500, h: 300, pile: true }],
    { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true },
  );
  const theme = new Theme(sc);
  const it = {
    kind: 'x', x: 250, y: 700, vx: 0, vy: 0, rot: 0, spin: 0, phase: 0,
    scale: 1, landed: true, age: 0, landedRot: 0,
  };
  theme.items.push(it);
  theme.pointerMove(250, 700, 0, true);
  assert.equal(theme.pointerActive(), true);
  theme.pointerMove(300, 280, 0.1, true);
  theme.pointerMove(300, 280, 0.2, false);
  assert.equal(theme.pointerActive(), false);
  assert.equal(it.landed, true);
  assert.equal(it.surfaceId, 'w');
  assert.ok(Math.abs(it.y - 294) < 1.5);
});

test('圣诞树可以被拖到窗口上，并跟着窗口移动', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.insetTop = 24;
  sc.surfaceY = (x) => sc.snow.baseYAt(x);
  sc.snow.setSurfaces(
    [{ id: 'w', x: 100, y: 300, w: 500, h: 300, pile: true }],
    { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true },
  );
  const theme = new ChristmasTheme(sc);
  theme.layout(1800, 1169);
  const tree = theme.trees[0];
  const baseY = theme.treeBaseY(tree);
  theme.pointerMove(tree.x, baseY - 80, 0, true);
  assert.equal(theme.pointerActive(), true);
  theme.pointerMove(300, 180, 0.1, true);
  theme.pointerMove(300, 180, 0.2, false);
  assert.equal(theme.pointerActive(), false);
  assert.equal(tree.falling, true);
  let frames = 0;
  while (tree.falling && frames < 400) {
    theme.update(1 / 60, 0.2 + frames / 60);
    frames++;
  }
  assert.equal(tree.surfaceId, 'w');
  assert.ok(Math.abs(tree.baseY - 305) < 1.5);

  // 在窗口下方松手：落到下一层的 Dock，而不是吸回窗口
  theme.pointerMove(tree.x, theme.treeBaseY(tree) - 80, 0.4, true);
  theme.pointerMove(300, 420, 0.5, true);
  theme.pointerMove(300, 420, 0.6, false);
  assert.equal(tree.falling, true);
  frames = 0;
  while (tree.falling && frames < 500) {
    theme.update(1 / 60, 0.6 + frames / 60);
    frames++;
  }
  assert.equal(tree.surfaceId, 'dock');
  assert.ok(Math.abs(tree.baseY - 805) < 1.5);
});

test('小人物可以被拖动并放到窗口上', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.snow.setSurfaces(
    [{ id: 'w', x: 100, y: 300, w: 500, h: 300, pile: true }],
    { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true },
  );
  const pets = new Pets(sc);
  pets.setTheme('christmas');
  pets.update(0.016, 0);
  const pet = pets.pets[0];
  assert.equal(pet.platform.id, 'dock');
  pets.pointerMove(pet.x, pet.y - 30, 0, true);
  assert.equal(pets.pointerActive(), true);
  pets.pointerMove(300, 220, 0.1, true);
  pets.pointerMove(300, 220, 0.2, false);
  assert.equal(pets.pointerActive(), false);
  assert.equal(pet.platform.id, 'w');
  assert.ok(Math.abs(pet.x - 300) < 40);
  // 松手后撑伞慢慢降落，而不是瞬间落到窗口上
  assert.ok(pet.parachute, '应该进入降落伞状态');
  const startAlt = pet.dragY;
  assert.ok(startAlt < 300, '还在窗口上方');
  // 一帧之后必须仍在下落，不能瞬间落地
  pets.update(1 / 60, 0.2);
  assert.ok(pet.parachute, '不能瞬间落地');
  assert.ok(pet.dragY > startAlt && pet.dragY < 301, '应该向下移动');
  let frames = 0;
  while (pet.parachute && frames < 400) {
    pets.update(1 / 60, 0.2 + frames / 60);
    frames++;
  }
  assert.ok(frames > 10, '至少滑翔十几帧');
  assert.equal(pet.parachute, null);
  assert.equal(pet.dragY, null);
  assert.ok(Math.abs(pet.y - 301) < 2, '最终站到窗口顶面');
});

test('同一块雪面上的小人会互相打雪仗', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.snow.setSurfaces([], { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true });
  const pets = new Pets(sc);
  pets.setTheme('christmas');
  const [a, b] = pets.pets;
  a.platform = sc.snow.dock;
  b.platform = sc.snow.dock;
  a.x = 300;
  b.x = 520;
  pets.fightTimer = 9999;
  const ball = pets.tossAt(a, b);
  assert.ok(ball, '应该抛出一颗雪球');
  assert.equal(pets.fights.length, 1);
  let frames = 0;
  while (pets.fights.length && frames < 200) {
    pets.updateFight(1 / 60, frames / 60);
    frames++;
  }
  assert.equal(pets.fights.length, 0);
  assert.ok(b.scare > 0, '雪球应该打中目标');
  assert.ok(frames < 120, '抛物线飞行时间应在一秒多以内');
});

test('雪球会飞到目标身上再爆开，不会刚出手就在半空爆炸', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.snow.setSurfaces([], { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true });
  const pets = new Pets(sc);
  pets.setTheme('christmas');
  const [a, b] = pets.pets;
  a.platform = sc.snow.dock;
  b.platform = sc.snow.dock;
  a.x = 300;
  b.x = 330;
  a.state = 'idle';
  b.state = 'idle';
  a.timer = 99;
  b.timer = 99;
  pets.fightTimer = 9999;
  pets.fights.length = 0;

  const poofs = [];
  pets.poof = (x, y) => poofs.push({ x, y });
  pets.tossAt(a, b);
  let frames = 0;
  while (pets.fights.length && frames < 200) {
    pets.updateFight(1 / 60, frames / 60);
    frames++;
  }
  assert.equal(poofs.length, 1, '应该只爆开一次');
  assert.ok(poofs[0].x > a.x + 15, '雪球应该离开投掷者后再命中');
  assert.ok(Math.abs(poofs[0].x - b.x) < 20, `应该在目标附近命中（x=${poofs[0].x.toFixed(1)}）`);
  assert.ok(b.scare > 0, '目标应该被砸中');
});

test('目标走动时雪球会预判并命中', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.snow.setSurfaces([], { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true });
  const pets = new Pets(sc);
  pets.setTheme('christmas');
  const [a, b] = pets.pets;
  a.platform = sc.snow.dock;
  b.platform = sc.snow.dock;
  a.x = 300;
  b.x = 700;
  b.state = 'walk';
  b.dir = 1;
  b.speed = 46;
  pets.fightTimer = 9999;
  pets.fights.length = 0;

  pets.tossAt(a, b);
  let frames = 0;
  while (pets.fights.length && frames < 200) {
    b.x += b.dir * b.speed * (1 / 60);
    pets.updateFight(1 / 60, frames / 60);
    frames++;
  }
  assert.ok(b.scare > 0, '走动中的目标也应该被砸中');
});

test('小人会把落在雪面上的圣诞礼物捡走，礼物随后消失', () => {
  const sc = {
    w: 1440, h: 900, insetTop: 24, settings: { decorations: true }, snow: null, theme: null,
  };
  sc.snow = new Snow(sc);
  sc.surfaceY = (x) => sc.snow.baseYAt(x);
  const theme = new ChristmasTheme(sc);
  theme.layout(1440, 900);
  sc.theme = theme;
  sc.snow.setSurfaces([], { id: 'dock', x: 100, y: 800, w: 1200, h: 60, pile: true });

  const pets = new Pets(sc);
  pets.setTheme('christmas');
  const pet = pets.pets[0];
  pet.platform = sc.snow.dock;
  pet.x = 400;
  pet.state = 'walk';
  pet.timer = 5;
  pet.giftTimer = 0;
  pets.fightTimer = 9999;

  theme.spawnItem('gift', 470, 0);
  const gift = theme.items[theme.items.length - 1];
  gift.landed = true;
  gift.surfaceId = 'dock';
  gift.x = 470;
  gift.y = 780;
  gift.age = 0;

  let frames = 0;
  let sawCarry = false;
  while (theme.items.length && frames < 300) {
    pets.update(1 / 60, frames / 60);
    if (pet.carry) sawCarry = true;
    frames++;
  }
  assert.equal(theme.items.length, 0, '礼物应该被小人捡走');
  assert.ok(sawCarry || pet.carry, '捡起后应该抱着礼物');
  assert.equal(pet.state, 'carry');

  while (pet.carry && frames < 600) {
    pets.update(1 / 60, frames / 60);
    frames++;
  }
  assert.equal(pet.carry, null, '抱走一段后礼物应该消失');
  assert.equal(pet.state, 'walk');
});

test('春节小人会把落地的红包捡走并抱着走', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.snow.setSurfaces([], { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true });
  const theme = new Theme(sc);
  theme.enabled = true;
  sc.theme = theme;

  const pets = new Pets(sc);
  pets.setTheme('spring');
  const pet = pets.pets[0];
  pet.platform = sc.snow.dock;
  pet.x = 400;
  pet.state = 'walk';
  pet.timer = 5;
  pet.giftTimer = 0;
  pets.fightTimer = 9999;

  theme.items.push({
    kind: 'envelope', x: 470, y: 780, vx: 0, vy: 0, rot: 0, spin: 0,
    phase: 0.4, scale: 1, landed: true, age: 0, landedRot: 0, surfaceId: 'dock',
  });

  let frames = 0;
  while (theme.items.length && frames < 300) {
    pets.update(1 / 60, frames / 60);
    frames++;
  }
  assert.equal(theme.items.length, 0, '红包应该被小人捡走');
  assert.equal(pet.state, 'carry');
  assert.equal(pet.carry.kind, 'envelope', '怀里抱着的应该还是红包');
});

test('打雪仗时双方会互相抛雪球，频率更高', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.snow.setSurfaces([], { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true });
  const pets = new Pets(sc);
  pets.setTheme('christmas');
  const [a, b] = pets.pets;
  for (const p of pets.pets) p.platform = null;
  a.platform = sc.snow.dock;
  b.platform = sc.snow.dock;
  a.x = 300;
  b.x = 500;

  pets.fights.length = 0;
  pets.fightTimer = 0;
  pets.updateFight(1 / 60, 0);
  assert.equal(pets.fights.length, 2, '双方都应该抛出雪球');
  assert.ok(pets.fights.some((ball) => ball.shooter === a));
  assert.ok(pets.fights.some((ball) => ball.shooter === b));
  assert.ok(pets.fightTimer <= 5.5, '下一轮间隔应该更短');
});

test('小人会先助跑，再踩着雪板滑行一小段', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.snow.setSurfaces([], { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true });
  const pets = new Pets(sc);
  pets.setTheme('christmas');
  const pet = pets.pets[0];
  pet.platform = sc.snow.dock;
  pet.x = 200;
  pet.dir = 1;
  pet.state = 'walk';
  pets.fightTimer = 9999;

  // 前方雪面明显抬高，滑雪时应该平滑越过去，而不是跟着雪脊上下颠
  const dock = sc.snow.dock;
  for (let i = 0; i < dock.cols; i++) {
    const x = dock.x + (i + 0.5) * dock.colW;
    dock.heights[i] = x < 350 ? 0 : dock.maxH;
  }

  const startX = pet.x;
  pets.beginSki(pet);
  assert.equal(pet.state, 'skiPrep');
  assert.ok(pet.skiY != null, '应该锁定一条滑行线');
  let frames = 0;
  let lastY = pet.y;
  let maxStep = 0;
  while (pet.state === 'skiPrep' && frames < 120) {
    pets.update(1 / 60, frames / 60);
    maxStep = Math.max(maxStep, Math.abs(pet.y - lastY));
    lastY = pet.y;
    frames++;
  }
  assert.equal(pet.state, 'ski', '助跑后应该进入滑行');

  for (let i = 0; i < 30; i++) {
    pets.update(1 / 60, (frames + i) / 60);
    maxStep = Math.max(maxStep, Math.abs(pet.y - lastY));
    lastY = pet.y;
  }
  assert.ok(pet.x - startX > 60, '滑行应该明显向前');
  assert.ok(pet.skiShow > 0.5, '滑行时应该画出雪板');
  assert.ok(maxStep < 1.2, `滑行高度应该平顺（单帧最大变化 ${maxStep.toFixed(2)}px）`);
  const surfaceTop = dock.y - dock.heightAt(pet.x) + 1;
  assert.ok(Math.abs(pet.y - surfaceTop) > 2, '滑行线不逐点跟随雪脊');

  let total = frames + 30;
  while (pet.state === 'ski' && total < 600) {
    pets.update(1 / 60, total / 60);
    total++;
  }
  assert.equal(pet.state, 'walk', '滑完应该恢复走路');
  assert.ok(pet.x <= sc.snow.dock.x + sc.snow.dock.w - 34 + 1, '不会滑出雪面');

  // 滑行途中被拎起来时，雪板要收起，不能跟着飘在空中
  pet.state = 'ski';
  pet.skiShow = 1;
  pets.pointerMove(pet.x, pet.y - 30, 2, true);
  assert.equal(pets.pointerActive(), true);
  assert.equal(pet.skiShow, 0);
  pets.cancelPointer();
});

test('窗口被抖动时礼物会掉下去，而不是粘回原窗口', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.snow.setSurfaces(
    [{ id: 'w', x: 100, y: 300, w: 500, h: 300, pile: true }],
    { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true },
  );
  const theme = new Theme(sc);
  const win = sc.snow.surfaces.find((it) => it.id === 'w');
  const it = {
    kind: 'x', x: 300, y: 294, vx: 0, vy: 0, rot: 0, spin: 0, phase: 0,
    scale: 1, landed: true, age: 0, landedRot: 0, surfaceId: 'w',
  };
  theme.items.push(it);
  theme.onSurfaceShake(win, 8);
  assert.equal(it.landed, false);
  theme.updateItems(1 / 60, 0);
  assert.equal(it.landed, false, '不能立刻被同一块窗口接住');
  for (let i = 0; i < 900 && !it.landed; i++) theme.updateItems(1 / 60, i / 60);
  assert.equal(it.landed, true);
  assert.equal(it.surfaceId, 'dock');
});

test('点一下圣诞树会抖动并抖下雪', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.insetTop = 24;
  sc.surfaceY = (x) => sc.snow.baseYAt(x);
  sc.snow.setSurfaces([], { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true });
  const theme = new ChristmasTheme(sc);
  theme.layout(1800, 1169);
  const tree = theme.trees[0];
  const baseY = theme.treeBaseY(tree);
  const x0 = tree.x;
  const before = sc.snow.particles.length;
  theme.pointerMove(tree.x, baseY - 80, 0, true);
  theme.pointerMove(tree.x, baseY - 80, 0.1, false);
  assert.equal(theme.pointerActive(), false);
  assert.ok(tree.shakeT > 0, '应该进入抖动状态');
  assert.equal(tree.x, x0, '点按不应移动树');
  assert.ok(Math.abs(tree.baseY - baseY) < 0.01);
  assert.ok(sc.snow.particles.length > before, '应该抖下雪花');
});

test('点一下糖葫芦也会抖动并抖下雪', () => {
  const sc = scene();
  sc.snow = new Snow(sc);
  sc.settings = { decorations: true };
  sc.insetTop = 24;
  sc.surfaceY = (x) => sc.snow.baseYAt(x);
  sc.snow.setSurfaces([], { id: 'dock', x: 0, y: 800, w: 1800, h: 60, pile: true });
  const theme = new SpringTheme(sc);
  theme.layout(1800, 1169);
  const th = theme.tanghulu;
  const baseY = theme.tanghuluBaseY();
  const x0 = th.x;
  const before = sc.snow.particles.length;
  theme.pointerMove(th.x, baseY - 100, 0, true);
  theme.pointerMove(th.x, baseY - 100, 0.1, false);
  assert.equal(theme.pointerActive(), false);
  assert.ok(th.shakeT > 0, '应该进入抖动状态');
  assert.equal(th.x, x0, '点按不应移动糖葫芦');
  assert.ok(sc.snow.particles.length > before, '应该抖下雪花');
});

test('积雪完全抖落后不再绘制残留雪线', () => {
  const snow = new Snow(scene());
  snow.setSurfaces([{ id: 'w', x: 100, y: 300, w: 400, h: 200, pile: true }], null);
  const s = snow.surfaces[0];
  let calls = 0;
  const ctx = new Proxy({}, { get: () => () => { calls++; } });
  snow.drawSurface(ctx, s, 0);
  assert.equal(calls, 0, '零积雪时不应该画任何线条');
});

test('Windows 的 scale_factor 与 WebView 比例不一致时换算到 CSS 视口', () => {
  const sc = { w: 1402, h: 789, theme: null };
  const snow = new Snow(sc);
  snow.applySurfaces(
    {
      displays: [
        {
          x: 0,
          y: 0,
          width: 1920,
          height: 1080,
          windows: [{ id: 'w1', x: 286, y: -8, w: 1114, h: 677, pile: true }],
          dock: { id: 'dock', x: 0, y: 1032, w: 1920, h: 48, pile: true },
        },
      ],
    },
    0,
    true,
  );
  assert.ok(Math.abs(snow.dock.y - 1032 * (1402 / 1920)) < 0.5, '任务栏雪面应换算到 CSS 坐标');
  assert.ok(Math.abs(snow.pointerScale.x - 1402 / 1920) < 0.001, '指针应使用同一比例');
  assert.equal(snow.surfaces.find((s) => s.kind === 'window').y, 0, '负的窗口顶边应夹到 0');
});

test('Windows scale_factor 正确时不做二次缩放', () => {
  const sc = { w: 1402, h: 789, theme: null };
  const snow = new Snow(sc);
  snow.applySurfaces(
    {
      displays: [
        {
          x: 0,
          y: 0,
          width: 1402,
          height: 789,
          windows: [{ id: 'w1', x: 209, y: 100, w: 813, h: 494, pile: true }],
          dock: { id: 'dock', x: 0, y: 753, w: 1402, h: 35, pile: true },
        },
      ],
    },
    0,
    true,
  );
  assert.equal(snow.dock.y, 753);
  assert.equal(snow.surfaces.find((s) => s.kind === 'window').y, 100);
  assert.deepEqual(snow.pointerScale, { x: 1, y: 1 });
});
