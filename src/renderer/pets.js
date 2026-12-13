// 桌面小人物：在 Dock 顶面与窗口标题栏的积雪上散步
// 圣诞六位伙伴的造型、尺寸、配色按 SnowTale（MIT）原始绘制逐项移植；
// 春节为福娃与小舞狮。

import { rand, clamp, TAU } from './util.js';

const SPECIES = {
  christmas: ['puppy', 'penguin', 'reindeer', 'gingerbread', 'polarBear', 'elf'],
  spring: ['fudoll', 'lion', 'rabbit', 'tiger', 'caishen', 'dragon'],
};

const ORIGINAL = new Set(['puppy', 'penguin', 'reindeer', 'gingerbread', 'polarBear', 'elf']);

// SnowTale 原始配色
const C = {
  red: '#e02938',
  green: '#29a35b',
  gold: '#facc42',
  dark: '#1f1f1f',
  cheek: 'rgba(255,158,178,0.74)',
  fur: '#fafafa',
  shade: '#e3ebf7',
  earWarm: '#edcead',
  navy: '#24365c',
  white: '#fcfcfc',
  orange: '#fa9424',
  caramel: '#94572e',
  cream: '#edd1a8',
  antler: '#ebc76b',
  cookie: '#b86e36',
  icing: '#fcfcfc',
  snowFur: '#fafcff',
  snowShade: '#d9e8f7',
  skin: '#fcd9bd',
  boots: '#5c331f',
};

function ell(ctx, x, y, w, h, color, rot = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, w / 2, h / 2, rot, 0, TAU);
  ctx.fill();
}

function circ(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function rrect(ctx, x, y, w, h, rad, color, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, rad);
  ctx.fill();
  ctx.restore();
}

function poly(ctx, pts, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
}

function quadStroke(ctx, x0, y0, cx, cy, x1, y1, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.stroke();
}

function paw(ctx, px, py, swing, draw) {
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-swing);
  draw(ctx);
  ctx.restore();
}

class Pet {
  constructor(kind) {
    this.kind = kind;
    this.platform = null;
    this.x = 0;
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.state = 'walk';
    this.timer = rand(3, 1.5);
    this.phase = rand(TAU);
    this.speed = rand(46, 31);
    this.hop = 0;
    this.scare = 0;
    this.dragging = false;
    this.dragY = null;
    this.parachute = null;
    this.throwT = 0;
    // 滑雪：助跑 → 滑行
    this.skiShow = 0;
    this.skiSpeed = 0;
    this.sprayT = 0;
    this.skiY = null;
    this.skiTargetY = null;
    this.skiBaseY = null;
    // 捡圣诞礼物
    this.fetch = null;
    this.carry = null;
    this.giftTimer = rand(2, 0);
  }

  get y() {
    if (this.dragY != null) return this.dragY;
    if (this.skiY != null) return this.skiY;
    const p = this.platform;
    if (!p) return 0;
    return p.y - p.heightAt(this.x) + 1;
  }
}

export class Pets {
  constructor(scene) {
    this.scene = scene;
    this.themeName = '';
    this.pets = [];
    this.drag = null;
    this.down = false;
    // 小人之间的雪仗
    this.fights = [];
    this.fightTimer = rand(4, 1.5);
  }

  setTheme(name) {
    if (name === this.themeName) return;
    this.themeName = name;
    this.pets = [];
    this.fights = [];
    this.spawn();
  }

  layout() {
    this.pets = [];
    this.fights = [];
    this.spawn();
  }

  spawn() {
    const kinds = SPECIES[this.themeName] || SPECIES.christmas;
    for (const kind of kinds) this.pets.push(new Pet(kind));
  }

  update(dt, t) {
    if (!this.pets.length) this.spawn();

    const snow = this.scene.snow;
    const plows = snow.plows || [];
    const platforms = [];
    if (snow.dock) platforms.push(snow.dock);
    const wins = snow.surfaces
      .filter((s) => s.kind === 'window' && s.w >= 140)
      .sort((a, b) => b.w - a.w);
    platforms.push(...wins);
    if (!platforms.length) platforms.push(null);

    for (let i = 0; i < this.pets.length; i++) {
      const pet = this.pets[i];
      if (pet.dragging) continue;

      // 松手后撑着降落伞慢慢降下来
      if (pet.parachute && pet.platform) {
        const top = pet.platform.y - pet.platform.heightAt(pet.x);
        pet.x += Math.sin(t * 1.5 + pet.phase) * 7 * dt;
        pet.x = clamp(pet.x, pet.platform.x + 30, pet.platform.x + pet.platform.w - 30);
        pet.dragY = Math.min(top, pet.dragY + 130 * dt);
        if (pet.dragY >= top - 0.6) {
          pet.dragY = null;
          pet.parachute = null;
          pet.state = 'walk';
          pet.timer = rand(4, 1.5);
        }
        continue;
      }

      // 只在小人还没有平台、或原平台消失时重新安排，避免手动放好的位置被重置
      if (!pet.platform || !platforms.includes(pet.platform)) {
        this.attach(pet, platforms[i % platforms.length], i);
      }
      // 铲雪车开过来时，站在同一雪面上的小人跳一下躲开
      if (pet.scare > 0) pet.scare -= dt;
      for (const pl of plows) {
        if (pet.platform && pl.surface === pet.platform &&
          Math.abs(pet.x - pl.x) < 125 * (pl.scale || 1) && pet.scare <= 0) {
          pet.hop = 1;
          pet.scare = 2.4;
        }
      }
      this.movePet(pet, dt, t);
    }

    this.updateFight(dt, t);
  }

  // ---------- 小人打雪仗 ----------

  pickFight() {
    const ready = this.pets.filter(
      (p) => p.platform && !p.dragging && !p.parachute && p.state !== 'fetch' && p.state !== 'carry',
    );
    if (ready.length < 2) return null;
    for (let attempt = 0; attempt < 18; attempt++) {
      const a = ready[(Math.random() * ready.length) | 0];
      const mates = ready.filter((p) => p !== a && p.platform === a.platform);
      if (!mates.length) continue;
      const b = mates[(Math.random() * mates.length) | 0];
      const dx = Math.abs(a.x - b.x);
      if (dx < 90 || dx > 700) continue;
      return [a, b];
    }
    return null;
  }

  // 朝目标抛出一颗雪球（按抛物线飞行）
  tossAt(pet, target) {
    if (!pet || !target || !pet.platform) return null;
    const S = ORIGINAL.has(pet.kind) ? 1.24 : 1.95;
    const S2 = ORIGINAL.has(target.kind) ? 1.24 : 1.95;
    const dir = target.x >= pet.x ? 1 : -1;
    pet.dir = dir;
    pet.hop = 1;
    pet.throwT = 0.4;

    const sx = pet.x + dir * 10 * S;
    const sy = pet.y - 27 * S;
    const g = 620;

    // 预判目标在飞行时间内的横向位置，避免小人走动时雪球总是落在身后
    const moving = target.state === 'walk' || target.state === 'skiPrep' || target.state === 'ski';
    const tvx = moving ? target.dir * (target.state === 'ski' ? target.skiSpeed : target.speed) : 0;
    let tx = target.x;
    let T = 0.5;
    for (let k = 0; k < 3; k++) {
      const dx = tx - sx;
      T = clamp(Math.abs(dx) / 300, 0.42, 0.86);
      tx = target.x + tvx * T;
    }
    const ty = target.y - 22 * S2;
    const dx = tx - sx;
    const dy = ty - sy;

    const ball = {
      x: sx, y: sy,
      vx: dx / T,
      vy: (dy - 0.5 * g * T * T) / T,
      g,
      r: rand(7.5, 5.5),
      shooter: pet,
      target,
      T,
      t: 0,
      life: 2.6,
    };
    this.fights.push(ball);
    this.scene.snow?.burst?.(sx, sy, 4, {
      spread: 26, up: 24, life: [0.25, 0.6], size: [1, 2.2], kind: 'dot', gravity: 260,
    });
    return ball;
  }

  updateFight(dt, t) {
    const snow = this.scene.snow;

    // 定时寻找一对站在同一块雪面上的小伙伴，双方互相抛雪球
    this.fightTimer -= dt;
    if (this.fightTimer <= 0) {
      if (this.fights.length >= 2) {
        this.fightTimer = rand(1.2, 0.5);
      } else {
        const pair = this.pickFight();
        if (pair) {
          this.tossAt(pair[0], pair[1]);
          this.tossAt(pair[1], pair[0]);
          this.fightTimer = rand(5.5, 2.2);
        } else {
          this.fightTimer = rand(2, 0.8);
        }
      }
    }

    for (let i = this.fights.length - 1; i >= 0; i--) {
      const b = this.fights[i];
      b.life -= dt;
      b.t += dt;
      b.vy += b.g * dt;
      // 目标走动时轻轻修正横向速度，别让雪球总是擦身而过
      if (b.target && b.target.platform && !b.target.dragging && !b.target.parachute) {
        const steer = clamp((b.target.x - b.x) * 1.6, -55, 55);
        b.vx += steer * dt;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // 砸中另一个小伙伴：只在下落段判定，避免刚出手就在半空中“爆炸”
      let hit = null;
      if (b.vy > 0 && b.t > 0.08) {
        for (const pet of this.pets) {
          if (pet === b.shooter || !pet.platform || pet.dragging || pet.parachute) continue;
          const S = ORIGINAL.has(pet.kind) ? 1.24 : 1.95;
          if (Math.abs(b.x - pet.x) > 15 * S) continue;
          if (b.y < pet.y - 40 * S || b.y > pet.y + 2) continue;
          hit = pet;
          break;
        }
      }
      if (hit) {
        this.cancelFetch(hit);
        hit.hop = 1;
        hit.scare = 1.4;
        hit.state = 'idle';
        hit.timer = 1;
        hit.dir = b.x < hit.x ? 1 : -1;
        this.poof(b.x, b.y, 12);
        this.fights.splice(i, 1);
        continue;
      }

      // 落到雪面 / 飞出屏幕：变成一小团雪雾
      let landed = b.y > this.scene.h + 20 || b.x < -30 || b.x > this.scene.w + 30;
      if (!landed && b.vy > 0 && snow) {
        for (const s of snow.surfaces) {
          if (!s.contains(b.x)) continue;
          const top = s.y - s.heightAt(b.x);
          if (b.y + b.r >= top) {
            s.add(b.x, 2.2);
            landed = true;
            break;
          }
        }
      }
      if (landed) {
        this.poof(b.x, b.y, 7);
        this.fights.splice(i, 1);
        continue;
      }
      if (b.life <= 0) this.fights.splice(i, 1);
    }
  }

  poof(x, y, n) {
    this.scene.snow?.burst?.(x, y, n, {
      spread: 55, up: 40, life: [0.25, 0.7], size: [1.2, 2.8], kind: 'dot', gravity: 380,
    });
  }

  // ---------- 拖动小人 ----------

  hitPet(x, y) {
    let best = null;
    let bestD = Infinity;
    for (const pet of this.pets) {
      if (!pet.platform) continue;
      const baseY = pet.y;
      const top = baseY - 92;
      if (Math.abs(x - pet.x) > 32 || y < top || y > baseY + 10) continue;
      const d = Math.abs(x - pet.x) * 0.4 + Math.abs(y - (baseY - 40));
      if (d < bestD) {
        best = pet;
        bestD = d;
      }
    }
    return best;
  }

  pointerOver(x, y) {
    return !!this.hitPet(x, y);
  }

  pointerActive() {
    return !!this.drag;
  }

  pointerMove(x, y, now, down) {
    const wasDown = this.down;
    this.down = !!down;
    if (this.drag) {
      if (down) {
        const pet = this.drag.pet;
        pet.x = x - this.drag.offX;
        pet.dragY = y - this.drag.offY;
        return true;
      }
      this.dropPet(x, y);
      return true;
    }
    if (down && !wasDown) {
      const pet = this.hitPet(x, y);
      if (pet) {
        this.cancelFetch(pet);
        const baseY = pet.y;
        this.drag = {
          pet,
          offX: x - pet.x,
          offY: y - baseY,
          home: { platform: pet.platform, x: pet.x },
        };
        pet.dragging = true;
        pet.parachute = null;
        pet.dragY = baseY;
        pet.skiShow = 0;
        pet.skiY = null;
        pet.skiTargetY = null;
        pet.skiBaseY = null;
        pet.state = 'idle';
        pet.timer = 1;
        return true;
      }
    }
    return false;
  }

  dropPet(x, y) {
    const drag = this.drag;
    this.drag = null;
    if (!drag) return;
    const pet = drag.pet;
    pet.dragging = false;
    this.cancelFetch(pet);
    pet.skiY = null;
    pet.skiTargetY = null;
    pet.skiBaseY = null;

    const snow = this.scene.snow;
    const baseY = pet.dragY ?? pet.y;
    // 只考虑松手位置下方的承接面，避免被头顶的窗口向上吸
    let best = null;
    for (const s of snow.surfaces) {
      if (!s.contains(pet.x)) continue;
      const top = s.y - s.heightAt(pet.x);
      if (top < baseY - 4) continue;
      const d = top - baseY;
      if (!best || d < best.d) best = { s, top, d };
    }
    if (!best) {
      for (const s of snow.surfaces) {
        const cx = clamp(pet.x, s.x + 34, s.x + s.w - 34);
        const d = Math.abs(cx - pet.x) + Math.abs(s.y - baseY) * 0.05;
        if (!best || d < best.d) best = { s, top: s.y, d };
      }
    }
    if (best) {
      pet.platform = best.s;
      pet.x = clamp(pet.x, best.s.x + 34, best.s.x + best.s.w - 34);
    } else if (drag.home?.platform) {
      pet.platform = drag.home.platform;
      pet.x = drag.home.x;
    }

    pet.state = 'idle';
    pet.timer = 1.5;
    pet.dir = Math.random() < 0.5 ? 1 : -1;
    if (!pet.platform) {
      pet.dragY = null;
      pet.parachute = null;
      pet.state = 'walk';
      return;
    }
    const top = pet.platform.y - pet.platform.heightAt(pet.x);
    if (pet.dragY == null || pet.dragY >= top - 2) {
      // 已经贴着承接面，直接落地
      pet.dragY = null;
      pet.parachute = null;
      pet.state = 'walk';
      pet.timer = rand(4, 1.5);
    } else {
      // 撑开降落伞，从当前高度慢慢飘下去
      pet.parachute = { top };
    }
  }

  cancelPointer() {
    if (!this.drag) return;
    const pet = this.drag.pet;
    this.dropPet(pet.x, pet.dragY ?? pet.y);
  }

  // 窗口 / Dock 移动时，小人物跟着一起平移，避免落在原地
  onPlatformMoved(surface, dx) {
    if (!surface || !dx) return;
    for (const pet of this.pets) {
      if (!pet.dragging && pet.platform === surface) pet.x += dx;
    }
  }

  cancelFetch(pet) {
    if (!pet) return;
    if (pet.fetch) {
      pet.fetch.it.claimed = false;
      pet.fetch = null;
    }
    pet.carry = null;
  }

  attach(pet, platform, nth) {
    pet.platform = platform;
    this.cancelFetch(pet);
    pet.skiY = null;
    pet.skiTargetY = null;
    pet.skiBaseY = null;
    if (!platform) return;
    const span = Math.max(20, platform.w - 100);
    pet.x = platform.x + 50 + ((nth * 149) % span);
    pet.dir = Math.random() < 0.5 ? 1 : -1;
    pet.state = 'walk';
    pet.timer = rand(4, 1.6);
  }

  roomAhead(pet, dir) {
    if (!pet.platform) return 0;
    const left = pet.platform.x + 34;
    const right = pet.platform.x + pet.platform.w - 34;
    return dir > 0 ? right - pet.x : pet.x - left;
  }

  beginSki(pet) {
    pet.state = 'skiPrep';
    pet.timer = rand(1.05, 0.55);
    pet.skiSpeed = 108;
    pet.sprayT = 0;
    pet.hop = 0;

    // 取整段滑行路线上的平均雪面高度作为「滑行线」，
    // 滑行时不再逐点跟随雪脊起伏，只在助跑阶段平滑靠过去。
    const p = pet.platform;
    if (p) {
      const startTop = p.y - p.heightAt(pet.x) + 1;
      const endX = clamp(pet.x + pet.dir * 280, p.x, p.x + p.w);
      const a = Math.min(pet.x, endX);
      const b = Math.max(pet.x, endX);
      let sum = 0;
      let n = 0;
      for (let x = a; x <= b; x += 8) { sum += p.y - p.heightAt(x) + 1; n++; }
      pet.skiY = startTop;
      pet.skiTargetY = n ? sum / n : startTop;
      pet.skiBaseY = p.y;
    }
  }

  movePet(pet, dt, t) {
    if (pet.throwT > 0) pet.throwT -= dt;
    if (!pet.platform) return;
    pet.hop = Math.max(0, pet.hop - dt * 1.7);

    const left = pet.platform.x + 34;
    const right = pet.platform.x + pet.platform.w - 34;
    if (right <= left) return;

    const skiing = pet.state === 'skiPrep' || pet.state === 'ski';
    pet.skiShow += ((skiing ? 1 : 0) - pet.skiShow) * Math.min(1, dt * 9);

    // 滑行线：忽略沿途雪脊的起伏，只随窗口整体平移
    if (skiing && pet.skiY != null) {
      const dy = pet.platform.y - (pet.skiBaseY ?? pet.platform.y);
      if (dy) {
        pet.skiBaseY = pet.platform.y;
        pet.skiY += dy;
        if (pet.skiTargetY != null) pet.skiTargetY += dy;
      }
      if (pet.skiTargetY != null) pet.skiY += (pet.skiTargetY - pet.skiY) * Math.min(1, dt * 3.5);
    } else if (!skiing && pet.skiY != null) {
      // 滑完平滑回到真实雪面，再恢复走路时的颠簸
      const top = pet.platform.y - pet.platform.heightAt(pet.x) + 1;
      pet.skiY += (top - pet.skiY) * Math.min(1, dt * 10);
      if (Math.abs(top - pet.skiY) < 0.12) {
        pet.skiY = null;
        pet.skiTargetY = null;
      }
    }

    pet.timer -= dt;

    // 助跑：踩着雪板小跑加速
    if (pet.state === 'skiPrep') {
      pet.x += pet.dir * pet.skiSpeed * dt;
      pet.sprayT += dt;
      if (pet.sprayT > 0.09) { pet.sprayT = 0; this.skiSpray(pet, 1); }
      if (pet.x <= left || pet.x >= right) {
        pet.x = clamp(pet.x, left, right);
        pet.state = 'walk';
        pet.timer = rand(3, 1.5);
        return;
      }
      if (pet.timer <= 0) {
        pet.state = 'ski';
        pet.timer = rand(2.7, 1.9);
        pet.skiSpeed = rand(238, 200);
        this.skiSpray(pet, 8);
      }
      return;
    }

    // 滑行：保持方向，速度自然衰减，脚下扬起雪沫
    if (pet.state === 'ski') {
      pet.skiSpeed = Math.max(40, pet.skiSpeed - 72 * dt);
      pet.x += pet.dir * pet.skiSpeed * dt;
      pet.sprayT += dt;
      if (pet.sprayT > 0.055) { pet.sprayT = 0; this.skiSpray(pet, 2); }
      if (pet.x <= left || pet.x >= right) {
        pet.x = clamp(pet.x, left, right);
        pet.dir *= -1;
        pet.state = 'idle';
        pet.timer = rand(1.2, 0.6);
        return;
      }
      if (pet.timer <= 0 || pet.skiSpeed <= 46) {
        pet.state = 'walk';
        pet.timer = rand(4.5, 2.5);
      }
      return;
    }

    // 看到落在同一块雪面上的礼物，就跑过去捡；抱走一小段后礼物消失
    if ((pet.state === 'walk' || pet.state === 'idle') && !pet.fetch && !pet.carry) {
      pet.giftTimer -= dt;
      if (pet.giftTimer <= 0) {
        pet.giftTimer = rand(1.8, 0.7);
        const gift = this.scene.theme?.findGiftForPet?.(pet.platform, pet.x);
        if (gift) {
          gift.claimed = true;
          pet.fetch = { it: gift };
          pet.state = 'fetch';
          pet.timer = 9;
          pet.dir = gift.x >= pet.x ? 1 : -1;
          pet.skiY = null;
          pet.skiTargetY = null;
          return;
        }
      }
    }
    if (pet.state === 'fetch') {
      this.moveFetch(pet, dt);
      return;
    }
    if (pet.state === 'carry') {
      this.moveCarry(pet, dt);
      return;
    }

    if (pet.state === 'walk') {
      pet.x += pet.dir * pet.speed * dt;
      if (pet.x <= left) { pet.x = left; pet.dir = 1; }
      else if (pet.x >= right) { pet.x = right; pet.dir = -1; }
      if (Math.random() < dt * 0.06) pet.hop = 1;

      // 跑着跑着突然助跑，然后滑上一小段；前方不够就转身找空间
      if (Math.random() < dt * 0.12) {
        if (this.roomAhead(pet, pet.dir) > 120) this.beginSki(pet);
        else if (this.roomAhead(pet, -pet.dir) > 120) {
          pet.dir *= -1;
          this.beginSki(pet);
        }
      }

      if (pet.state === 'walk' && pet.timer <= 0) {
        const r = Math.random();
        if (r < 0.5) { pet.state = 'idle'; pet.timer = rand(2.8, 0.9); }
        else if (r < 0.76) { pet.state = 'wave'; pet.timer = rand(1.6, 0.9); }
        else { pet.dir *= -1; pet.timer = rand(4.5, 2); }
      }
    } else {
      if (pet.state === 'idle' && Math.random() < dt * 0.5) pet.hop = 1;
      if (pet.timer <= 0) { pet.state = 'walk'; pet.timer = rand(4.5, 2); }
    }
  }

  moveFetch(pet, dt) {
    const f = pet.fetch;
    const theme = this.scene.theme;
    if (!f || !theme || !pet.platform) {
      if (f) f.it.claimed = false;
      pet.fetch = null;
      pet.state = 'walk';
      pet.timer = 1;
      return;
    }
    const it = f.it;
    if (it.surfaceId !== pet.platform.id || !theme.items.includes(it)) {
      it.claimed = false;
      pet.fetch = null;
      pet.state = 'walk';
      pet.timer = 1.2;
      return;
    }

    const dx = it.x - pet.x;
    if (Math.abs(dx) > 1.5) pet.dir = dx > 0 ? 1 : -1;
    pet.x += Math.sign(dx) * Math.min(Math.abs(dx), 86 * dt);

    if (Math.abs(it.x - pet.x) < 12) {
      theme.takeItem(it);
      pet.fetch = null;
      pet.carry = {
        kind: it.kind,
        scale: it.scale || 1,
        palette: Math.floor(it.phase * 7) % 4,
        phase: rand(TAU),
      };
      pet.state = 'carry';
      pet.timer = rand(1.9, 1.1);
      const left = pet.platform.x + 34;
      const right = pet.platform.x + pet.platform.w - 34;
      pet.dir = (pet.x - left) < (right - pet.x) ? -1 : 1;
      this.scene.snow?.burst?.(pet.x, pet.y - 20, 6, {
        spread: 26, up: 30, life: [0.25, 0.6], size: [1, 2.4], kind: 'spark', gravity: 160,
      });
    }
  }

  moveCarry(pet, dt) {
    if (!pet.platform) {
      pet.carry = null;
      pet.state = 'walk';
      pet.timer = 1;
      return;
    }
    const left = pet.platform.x + 34;
    const right = pet.platform.x + pet.platform.w - 34;
    pet.x = clamp(pet.x + pet.dir * 64 * dt, left, right);
    pet.timer -= dt;
    const atEdge = (pet.dir < 0 && pet.x <= left + 0.5) || (pet.dir > 0 && pet.x >= right - 0.5);
    if (pet.timer <= 0 || atEdge) {
      if (pet.carry) {
        this.scene.snow?.burst?.(pet.x + pet.dir * 8, pet.y - 24, 10, {
          spread: 34, up: 34, life: [0.3, 0.8], size: [1.1, 2.6], kind: 'spark', gravity: 220,
        });
        pet.carry = null;
      }
      pet.state = 'walk';
      pet.timer = rand(4.5, 2.2);
    }
  }

  skiSpray(pet, n) {
    const h = pet.platform ? pet.platform.heightAt(pet.x) : 0;
    if (h < 0.7) return;
    const S = ORIGINAL.has(pet.kind) ? 1.24 : 1.95;
    this.scene.snow?.burst?.(pet.x - pet.dir * 14 * S, pet.y - 1, n, {
      spread: 18, up: 22, life: [0.18, 0.5], size: [1, 2.2], kind: 'dot',
      vxBias: -pet.dir * 45, vyBias: 6, gravity: 260,
    });
  }

  draw(ctx, t) {
    for (const pet of this.pets) {
      if (!pet.platform) continue;
      const y = pet.y;
      const original = ORIGINAL.has(pet.kind);
      const S = original ? 1.24 : 1.95;

      ctx.save();
      ctx.translate(pet.x, y);

      if (pet.parachute) this.drawParachute(ctx, pet, t);
      if (!pet.dragging && !pet.parachute) {
        ctx.fillStyle = 'rgba(22,34,52,0.2)';
        ctx.beginPath();
        ctx.ellipse(0, 1, 9 * S * (1 + pet.skiShow * 1.5), 2.8 * S, 0, 0, TAU);
        ctx.fill();
      }

      if (pet.skiShow > 0.02) {
        this.drawSkis(ctx, pet, S);
        // 身体前倾一点，像小时候蹬着雪板俯冲
        ctx.rotate(0.1 * pet.skiShow);
      }

      ctx.scale(pet.dir * S, S);
      if (original) ctx.scale(1, -1);

      const walking = pet.state === 'walk';
      const gliding = pet.state === 'ski' || pet.state === 'skiPrep';
      const bob = gliding ? 0 : walking
        ? Math.sin(t * 9 + pet.phase) * 0.9
        : Math.sin(t * 2.2 + pet.phase) * 0.45;
      ctx.translate(0, bob - Math.sin(pet.hop * Math.PI) * 11);

      const fn = this['draw' + pet.kind[0].toUpperCase() + pet.kind.slice(1)];
      if (fn) fn.call(this, ctx, pet, t);
      ctx.restore();

      if (pet.carry) this.drawCarriedGift(ctx, pet, S, t);
    }
    this.drawFightBalls(ctx);
  }

  drawCarriedGift(ctx, pet, S, t) {
    const c = pet.carry;
    const bob = Math.sin(t * 5 + c.phase) * 1.6;
    const gx = pet.x + pet.dir * 9 * S;
    const gy = pet.y - 11 * S + bob;

    // 春节：抱着红包走；红包直接用主题的绘制，福字和金色封口都保留
    if (c.kind === 'envelope' && this.scene.theme?.drawEnvelope) {
      ctx.save();
      ctx.translate(gx, gy);
      const sc = (c.scale || 1) * 0.62;
      ctx.scale(sc, sc);
      ctx.rotate(pet.dir * -0.06 + Math.sin(t * 4 + c.phase) * 0.04);
      this.scene.theme.drawEnvelope(ctx, { x: 0, y: 0, phase: c.phase }, { w: 22, h: 30 });
      ctx.restore();
      return;
    }

    const palettes = [
      ['#c8433d', '#f2cf7e', '#8f2622'],
      ['#2f7a4d', '#ffe3a8', '#174a2c'],
      ['#d9a441', '#b3352f', '#9c6d1e'],
      ['#3b6ea8', '#f4e6bf', '#22456a'],
    ];
    const [box, ribbon] = palettes[(c.palette || 0) % palettes.length];

    ctx.save();
    ctx.translate(gx, gy);
    ctx.scale(pet.dir * (c.scale || 1) * 0.82, (c.scale || 1) * 0.82);

    // 盒身
    rrect(ctx, 0, 0, 18, 15, 2.4, box);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(-8, -7, 16, 3);
    // 缎带
    ctx.fillStyle = ribbon;
    ctx.fillRect(-1.7, -7.5, 3.4, 15);
    ctx.fillRect(-9, -1.6, 18, 3);
    // 蝴蝶结
    ctx.strokeStyle = ribbon;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2, -7.5);
    ctx.quadraticCurveTo(-6.5, -12, -1, -11);
    ctx.moveTo(2, -7.5);
    ctx.quadraticCurveTo(6.5, -12, 1, -11);
    ctx.stroke();
    // 顶部薄雪
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillRect(-8, -8.2, 16, 2.2);
    ctx.restore();
  }

  drawFightBalls(ctx) {
    for (const b of this.fights) {
      const g = ctx.createRadialGradient(
        b.x - b.r * 0.34, b.y - b.r * 0.4, b.r * 0.12, b.x, b.y, b.r,
      );
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.7, '#f2f8ff');
      g.addColorStop(1, '#c9dcf1');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,178,210,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  drawParachute(ctx, pet, t) {
    const top = ORIGINAL.has(pet.kind) ? -88 : -66;
    const sway = Math.sin(t * 1.5 + pet.phase) * 2;
    ctx.save();
    ctx.translate(sway, 0);

    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-22, top + 12); ctx.lineTo(-8, -34);
    ctx.moveTo(0, top - 5); ctx.lineTo(0, -34);
    ctx.moveTo(22, top + 12); ctx.lineTo(8, -34);
    ctx.stroke();

    const g = ctx.createLinearGradient(0, top - 22, 0, top + 14);
    g.addColorStop(0, '#ffc0b4');
    g.addColorStop(0.55, '#e86a5c');
    g.addColorStop(1, '#b2322c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-25, top + 12);
    ctx.quadraticCurveTo(-26, top - 22, 0, top - 22);
    ctx.quadraticCurveTo(26, top - 22, 25, top + 12);
    ctx.quadraticCurveTo(18, top + 4, 12, top + 12);
    ctx.quadraticCurveTo(6, top + 4, 0, top + 12);
    ctx.quadraticCurveTo(-6, top + 4, -12, top + 12);
    ctx.quadraticCurveTo(-18, top + 4, -25, top + 12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,20,18,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.moveTo(-14, top - 16); ctx.quadraticCurveTo(-16, top - 2, -18, top + 10);
    ctx.moveTo(14, top - 16); ctx.quadraticCurveTo(16, top - 2, 18, top + 10);
    ctx.stroke();
    ctx.restore();
  }

  drawSkis(ctx, pet, S) {
    const a = clamp(pet.skiShow, 0, 1);
    ctx.save();
    ctx.scale(pet.dir, 1);
    ctx.globalAlpha = a;

    // 雪地上压出的浅浅雪槽
    ctx.strokeStyle = 'rgba(120,150,185,0.32)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-24 * S, 3.8);
    ctx.lineTo(28 * S, 3.8);
    ctx.stroke();

    // 一前一后两根木雪板，前端微微翘起
    const len = 20 * S;
    for (const [ox, oy, color] of [
      [-6, 0.8, '#8f2f28'],
      [5, 2.4, '#d9463a'],
    ]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2.2, 2.4 * S);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox - len, oy);
      ctx.lineTo(ox + len * 0.72, oy);
      ctx.quadraticCurveTo(ox + len * 1.12, oy, ox + len * 1.24, oy - 6 * S);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,235,205,0.5)';
      ctx.lineWidth = Math.max(0.8, 0.8 * S);
      ctx.beginPath();
      ctx.moveTo(ox - len * 0.84, oy - 0.9 * S);
      ctx.lineTo(ox + len * 0.58, oy - 0.9 * S);
      ctx.stroke();
    }

    // 固定器与鞋跟
    ctx.fillStyle = '#4a2c1c';
    ctx.beginPath();
    ctx.roundRect(-8, -1.2, 11, 3, 1.2);
    ctx.fill();
    ctx.restore();
  }

  swingOf(pet, t) {
    if (pet.throwT > 0) return 1.15;
    if (pet.state === 'skiPrep') return Math.sin(t * 17 + pet.phase) * 0.55;
    if (pet.state === 'ski') return -0.85;
    if (pet.state === 'wave') return 0.9;
    if (pet.state === 'walk') return Math.sin(t * 9 + pet.phase) * 0.28;
    return Math.sin(t * 2 + pet.phase) * 0.06;
  }

  // ---------- SnowTale 六位伙伴（坐标与配色按原实现） ----------

  drawPuppy(ctx, pet, t) {
    const s = this.swingOf(pet, t);
    // 摇摆的圆尾巴
    ctx.save();
    ctx.translate(-11, 12);
    ctx.rotate(0.28 + Math.sin(t * 6 + pet.phase) * 0.18);
    ell(ctx, -2, 5, 9, 12, C.shade, 0.45);
    ctx.restore();

    ell(ctx, -6, 3, 8, 5, C.shade);
    ell(ctx, 6, 3, 8, 5, C.fur);
    ell(ctx, -1, 10, 22, 17, C.fur);

    paw(ctx, 7, 11, s, (g) => ell(g, 3, -2, 8, 5.5, C.fur));

    rrect(ctx, 2, 17, 17, 5, 2.5, C.red);
    rrect(ctx, -4, 13, 4.5, 9, 2, C.green, 0.22);

    // 头
    ctx.save();
    ctx.translate(3, 24);
    ell(ctx, -10.5, 0, 7.5, 11, C.earWarm, -0.24);
    ell(ctx, 10.5, 0, 7.5, 11, C.earWarm, 0.24);
    ell(ctx, 0, 0, 22, 19, C.fur);
    circ(ctx, -3.5, -2.2, 2.4, C.cheek);
    circ(ctx, 8.5, -2.2, 2.4, C.cheek);
    circ(ctx, 0.2, 1.5, 1.5, C.dark);
    circ(ctx, 6.8, 1.5, 1.5, C.dark);
    ell(ctx, 4.0, -0.6, 3.4, 2.4, C.dark);

    // 圣诞帽
    ctx.fillStyle = C.red;
    ctx.beginPath();
    ctx.moveTo(-7, 8);
    ctx.quadraticCurveTo(-3, 19, -9, 20);
    ctx.quadraticCurveTo(3, 16, 7, 8);
    ctx.closePath();
    ctx.fill();
    rrect(ctx, 0, 8, 17, 4.5, 2.2, C.fur);
    circ(ctx, -9.5, 20, 3.2, C.fur);
    ctx.restore();
  }

  drawPenguin(ctx, pet, t) {
    const s = this.swingOf(pet, t);
    ell(ctx, -4, 2, 8, 4, C.orange);
    ell(ctx, 6, 2, 8, 4, C.orange);
    ell(ctx, 0, 15, 24, 26, C.navy);
    ell(ctx, 2, 13, 16, 18, C.white);
    paw(ctx, 5, 15, s, (g) => ell(g, 5, -2, 7, 13, C.navy, -0.35));
    rrect(ctx, 1, 22, 19, 4.5, 2.2, C.red);
    rrect(ctx, -4, 17, 4.5, 8, 1.8, C.gold);

    ctx.save();
    ctx.translate(1, 29);
    ell(ctx, 0, 0, 20, 18, C.navy);
    ell(ctx, 2.5, -1.5, 15, 12, C.white);
    circ(ctx, -1.5, -2.5, 2.1, C.cheek);
    circ(ctx, 7.5, -2.5, 2.1, C.cheek);
    circ(ctx, 0.5, 1, 1.4, C.dark);
    circ(ctx, 6.5, 1, 1.4, C.dark);
    poly(ctx, [[5, -0.8], [11.5, -2.2], [5, -3.8]], C.orange);
    circ(ctx, -9, 1, 4.2, C.red);
    ctx.restore();
  }

  drawReindeer(ctx, pet, t) {
    const s = this.swingOf(pet, t);
    circ(ctx, -11, 13, 4.2, C.cream);
    ell(ctx, -6, 3, 6, 6.5, C.dark);
    ell(ctx, 6, 3, 6, 6.5, C.dark);
    ell(ctx, -1, 11, 23, 17, C.caramel);
    ell(ctx, 1, 9, 13, 9, C.cream);
    paw(ctx, 7, 10, s, (g) => ell(g, 3, -2, 6.5, 5.5, C.caramel));
    rrect(ctx, 2, 18, 15, 4, 2, C.green);
    circ(ctx, 7, 15.5, 3, C.gold);

    ctx.save();
    ctx.translate(3, 25);
    for (const sx of [-1, 1]) {
      rrect(ctx, sx * 5, 12, 2.8, 12, 1.4, C.antler, sx * -0.25);
      rrect(ctx, sx * 7.5, 14, 2.2, 6, 1.1, C.antler, sx * -0.8);
    }
    ell(ctx, 0, 0, 20, 18, C.caramel);
    ell(ctx, 5, -3, 12, 9, C.cream);
    circ(ctx, 0.5, 2, 1.5, C.dark);
    circ(ctx, 6.8, 2, 1.5, C.dark);
    circ(ctx, 9.5, -1.2, 3, C.red);
    ctx.restore();
  }

  drawGingerbread(ctx, pet, t) {
    const s = this.swingOf(pet, t);
    ell(ctx, -5, 4, 8, 7, C.cookie);
    ell(ctx, 5, 4, 8, 7, C.cookie);
    ell(ctx, 0, 12, 21, 19, C.cookie);
    circ(ctx, 2, 14, 2.2, C.red);
    circ(ctx, 2, 8.5, 2.2, C.green);
    ell(ctx, 2, 19, 10, 5, C.green);
    circ(ctx, 2, 19, 2, C.red);

    paw(ctx, 8, 13, s, (g) => {
      ell(g, 3, 0, 8, 5.5, C.cookie);
      rrect(g, 4.5, 0, 2.2, 5, 1, C.icing);
    });

    ctx.save();
    ctx.translate(1, 27);
    ell(ctx, 0, 0, 20, 18, C.cookie);
    ell(ctx, 0, 7.5, 14, 5, C.icing);
    circ(ctx, -2.5, -2, 2.1, C.cheek);
    circ(ctx, 7.5, -2, 2.1, C.cheek);
    circ(ctx, 0, 1.5, 1.5, C.icing);
    circ(ctx, 6, 1.5, 1.5, C.icing);
    circ(ctx, 0.4, 1.5, 0.8, C.dark);
    circ(ctx, 6.4, 1.5, 0.8, C.dark);
    quadStroke(ctx, 0, -3.2, 3.2, -6.2, 6.5, -3.2, C.icing, 1.6);
    ctx.restore();
  }

  drawPolarBear(ctx, pet, t) {
    const s = this.swingOf(pet, t);
    circ(ctx, -11, 12, 4.5, C.snowShade);
    ell(ctx, -6, 3.5, 9, 6.5, C.snowShade);
    ell(ctx, 6, 3.5, 9, 6.5, C.snowFur);
    ell(ctx, 0, 11, 24, 19, C.snowFur);
    paw(ctx, 8, 12, s, (g) => ell(g, 3, -1, 8, 6, C.snowFur));
    rrect(ctx, 1, 19, 19, 5, 2.5, C.red);
    rrect(ctx, -4, 14, 4.5, 9, 2, C.red, 0.18);

    ctx.save();
    ctx.translate(2, 26);
    for (const sx of [-1, 1]) {
      circ(ctx, sx * 8.5, 7.5, 4.2, C.snowFur);
      circ(ctx, sx * 8.5, 7.5, 2.2, C.snowShade);
    }
    ell(ctx, 0, 0, 22, 19, C.snowFur);
    ell(ctx, 3.5, -2.2, 11, 8, C.snowShade);
    circ(ctx, -3.2, -2, 2.3, C.cheek);
    circ(ctx, 8.5, -2, 2.3, C.cheek);
    circ(ctx, 0.2, 1.6, 1.5, C.dark);
    circ(ctx, 6.8, 1.6, 1.5, C.dark);
    ell(ctx, 4.2, -0.8, 3.8, 2.8, C.dark);

    // 绿金针织帽
    ctx.fillStyle = C.green;
    ctx.beginPath();
    ctx.moveTo(-7, 7);
    ctx.quadraticCurveTo(0, 19, 7, 7);
    ctx.closePath();
    ctx.fill();
    rrect(ctx, 0, 7.2, 15, 3.8, 1.8, C.gold);
    circ(ctx, 0, 15.5, 3.2, C.snowFur);
    ctx.restore();
  }

  drawElf(ctx, pet, t) {
    const s = this.swingOf(pet, t);
    ell(ctx, -4.5, 2.5, 8, 4.5, C.boots);
    ell(ctx, 5.5, 2.5, 8.5, 4.5, C.boots);
    poly(ctx, [[-10, 5], [-7, 20], [7, 20], [10, 5]], C.green);
    rrect(ctx, 0, 11, 17, 3.2, 1, C.dark);
    rrect(ctx, 1.5, 11, 4.5, 4.2, 0.8, C.gold);
    ell(ctx, 0, 19, 18, 6, C.red);

    paw(ctx, 7, 15, s, (g) => {
      ell(g, 2, -1, 7.5, 4.5, C.green);
      circ(g, 5.5, -1, 2.6, C.red);
    });

    ctx.save();
    ctx.translate(0.5, 27);
    poly(ctx, [[-7, -1], [-13.5, 3], [-7, 3.5]], C.skin);
    poly(ctx, [[7, -1], [13.5, 3], [7, 3.5]], C.skin);
    ell(ctx, 0, 0, 18, 16.5, C.skin);
    circ(ctx, -2.8, -2, 2, C.cheek);
    circ(ctx, 6.6, -2, 2, C.cheek);
    circ(ctx, -0.6, 1.2, 1.4, C.dark);
    circ(ctx, 5.0, 1.2, 1.4, C.dark);
    quadStroke(ctx, 0, -2.8, 2.5, -5.2, 5.0, -2.8, C.dark, 1.3);

    // 弯曲小精灵帽
    ctx.fillStyle = C.green;
    ctx.beginPath();
    ctx.moveTo(-8, 6);
    ctx.quadraticCurveTo(-2, 18, -10, 19);
    ctx.quadraticCurveTo(4, 15, 8, 6);
    ctx.closePath();
    ctx.fill();
    rrect(ctx, 0, 6.5, 17, 4, 2, C.red);
    circ(ctx, -10.5, 19, 2.7, C.gold);
    ctx.restore();
  }

  // ---------- 春节：福娃（本地坐标，y 向下） ----------

  drawFudoll(ctx, pet, t) {
    const walking = pet.state === 'walk';
    const leg = walking ? Math.sin(t * 10 + pet.phase) * 1.8 : 0;

    ctx.fillStyle = '#2a2622';
    ctx.beginPath(); ctx.ellipse(-2.4 + leg, -0.7, 2.2, 1.2, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(2.4 - leg, -0.7, 2.2, 1.2, 0, 0, TAU); ctx.fill();

    ctx.strokeStyle = '#b8231f';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-2.2, -5); ctx.lineTo(-2.4 + leg, -1.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2.2, -5); ctx.lineTo(2.4 - leg, -1.4); ctx.stroke();

    ctx.fillStyle = '#cf2b25';
    ctx.beginPath(); ctx.roundRect(-6.2, -15.5, 12.4, 11, 4.2); ctx.fill();
    ctx.strokeStyle = '#f4c95d';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(-6.2, -15.5, 12.4, 11, 4.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(0, -5.2); ctx.stroke();
    ctx.fillStyle = '#f4c95d';
    ctx.beginPath(); ctx.arc(-1.6, -12.6, 0.8, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(1.6, -12.6, 0.8, 0, TAU); ctx.fill();

    ctx.fillStyle = '#f6cfae';
    const wave = pet.state === 'wave';
    ctx.beginPath(); ctx.arc(-7, wave ? -15 : -8.5, 1.7, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(7, -8.5, 1.7, 0, TAU); ctx.fill();

    ctx.fillStyle = '#f8d3b2';
    ctx.beginPath(); ctx.arc(0, -19.6, 5.4, 0, TAU); ctx.fill();

    ctx.fillStyle = '#201a18';
    ctx.beginPath(); ctx.arc(0, -23.4, 3.4, Math.PI, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(-3.9, -23.8, 1.8, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(3.9, -23.8, 1.8, 0, TAU); ctx.fill();

    ctx.fillStyle = 'rgba(228,92,86,0.42)';
    ctx.beginPath(); ctx.arc(-3.2, -18.2, 1.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(3.2, -18.2, 1.5, 0, TAU); ctx.fill();

    ctx.fillStyle = '#2a201d';
    ctx.beginPath(); ctx.arc(-1.8, -20.2, 0.8, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(1.8, -20.2, 0.8, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2a201d';
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(0, -18.7, 1.5, 0.3, Math.PI - 0.3); ctx.stroke();

    ctx.fillStyle = '#d8403a';
    ctx.beginPath(); ctx.arc(0, -21.6, 0.8, 0, TAU); ctx.fill();
  }

  // ---------- 春节：小舞狮（本地坐标，y 向下） ----------

  drawLion(ctx, pet, t) {
    const walking = pet.state === 'walk';
    const leg = walking ? Math.sin(t * 11 + pet.phase) * 1.8 : 0;

    ctx.strokeStyle = '#b8231f';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-2, -5); ctx.lineTo(-3 + leg, -0.8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2.6, -5); ctx.lineTo(3.4 - leg, -0.8); ctx.stroke();
    ctx.strokeStyle = '#e0a63a';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-5.4, -8); ctx.quadraticCurveTo(-9, -11, -8, -14.5); ctx.stroke();

    ctx.fillStyle = '#cf2b25';
    ctx.beginPath(); ctx.ellipse(0, -8.5, 5.6, 6.2, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f4c95d';
    ctx.beginPath(); ctx.ellipse(0, -7, 3.4, 3.6, 0, 0, TAU); ctx.fill();

    ctx.fillStyle = '#e8a938';
    ctx.beginPath(); ctx.arc(0, -16.6, 8.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f6cf6a';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 7.4, -16.6 + Math.sin(a) * 7.4, 1.9, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = '#cf2b25';
    ctx.beginPath(); ctx.arc(0, -16.6, 5.4, 0, TAU); ctx.fill();

    ctx.fillStyle = '#f4c95d';
    ctx.beginPath();
    ctx.moveTo(0, -23.4); ctx.lineTo(1.4, -21.2); ctx.lineTo(-1.4, -21.2);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = '#fff8ea';
    ctx.beginPath(); ctx.ellipse(-2.3, -17.6, 2, 2.1, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(2.3, -17.6, 2, 2.1, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2a1c18';
    ctx.beginPath(); ctx.arc(-2.1, -17.4, 0.95, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(2.5, -17.4, 0.95, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-2.4, -17.8, 0.35, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(2.2, -17.8, 0.35, 0, TAU); ctx.fill();

    ctx.fillStyle = '#f4c95d';
    ctx.beginPath(); ctx.ellipse(0, -15.1, 1.5, 1, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#7c1d19';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, -14.2, 2, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(-1.4, -13.8); ctx.lineTo(-0.5, -13.8); ctx.lineTo(-0.9, -12.8);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(1.4, -13.8); ctx.lineTo(0.5, -13.8); ctx.lineTo(0.9, -12.8);
    ctx.closePath(); ctx.fill();

    ctx.strokeStyle = '#e33a30';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-4.6, -9.6); ctx.quadraticCurveTo(0, -8, 4.6, -9.6); ctx.stroke();
  }

  // ---------- 春节：玉兔（本地坐标，y 向下） ----------

  drawRabbit(ctx, pet, t) {
    const walking = pet.state === 'walk';
    const leg = walking ? Math.sin(t * 10 + pet.phase) * 1.8 : 0;
    const fur = '#f7f3ef';
    const shade = '#e9e2da';

    ctx.fillStyle = '#d8cfc6';
    ctx.beginPath(); ctx.ellipse(-2.2 + leg, -0.6, 2.1, 1.1, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(2.2 - leg, -0.6, 2.1, 1.1, 0, 0, TAU); ctx.fill();
    circ(ctx, -6.2, -5.2, 1.9, shade);

    ell(ctx, 0, -7.8, 11.5, 11, fur);
    ell(ctx, 0, -5.8, 7.2, 6, shade);

    // 围巾与金铃
    ctx.strokeStyle = '#cf2b25';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4.6, -12.4); ctx.quadraticCurveTo(0, -11.1, 4.6, -12.4); ctx.stroke();
    circ(ctx, 0, -11.4, 1.25, '#f4c95d');

    // 前爪
    ell(ctx, -5.4, -8.2, 4, 3, fur);
    ell(ctx, 5.2, -8.2, 4, 3, fur);

    // 头部
    circ(ctx, 0, -19, 5.3, fur);
    ell(ctx, -2.7, -26, 2.6, 7.6, fur, -0.1);
    ell(ctx, 2.7, -26, 2.6, 7.6, fur, 0.1);
    ell(ctx, -2.7, -25.7, 1.15, 5.4, '#f3c2c8', -0.1);
    ell(ctx, 2.7, -25.7, 1.15, 5.4, '#f3c2c8', 0.1);

    ctx.fillStyle = 'rgba(232,120,140,0.35)';
    ctx.beginPath(); ctx.arc(-3.1, -17.6, 1.4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(3.1, -17.6, 1.4, 0, TAU); ctx.fill();
    circ(ctx, -1.8, -19.4, 0.8, '#2a201d');
    circ(ctx, 1.8, -19.4, 0.8, '#2a201d');
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-2.0, -19.7, 0.3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(1.6, -19.7, 0.3, 0, TAU); ctx.fill();
    circ(ctx, 0, -17.7, 0.65, '#e2556f');
    ctx.strokeStyle = '#2a201d';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(0, -17.2, 1.2, 0.3, Math.PI - 0.3); ctx.stroke();
  }

  // ---------- 春节：小老虎（本地坐标，y 向下） ----------

  drawTiger(ctx, pet, t) {
    const walking = pet.state === 'walk';
    const leg = walking ? Math.sin(t * 11 + pet.phase) * 1.7 : 0;
    const orange = '#e8952f';
    const dark = '#3a2a1f';

    // 尾巴
    ctx.strokeStyle = orange;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4.8, -6.4); ctx.quadraticCurveTo(-8.6, -9.4, -7.2, -13.2); ctx.stroke();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-7.6, -11.6); ctx.lineTo(-6.6, -10.6); ctx.stroke();

    ctx.fillStyle = orange;
    ctx.beginPath(); ctx.ellipse(-2.3 + leg, -0.7, 2.3, 1.25, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(2.4 - leg, -0.7, 2.3, 1.25, 0, 0, TAU); ctx.fill();

    ell(ctx, 0, -8, 11.6, 11.5, orange);
    ell(ctx, 0, -6.1, 6.6, 6.1, '#f7e3bd');
    ell(ctx, -5.7, -8.7, 3.8, 2.8, orange);
    ell(ctx, 5.5, -8.7, 3.8, 2.8, orange);

    ctx.strokeStyle = dark;
    ctx.lineWidth = 1;
    for (const [x0, y0, x1, y1] of [
      [-5.6, -9.6, -3.7, -9.1], [-5.9, -6.6, -3.9, -6.4], [5.4, -9.3, 3.7, -9],
      [5.7, -6.3, 3.9, -6.2],
    ]) {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }

    // 头、耳朵
    circ(ctx, -4.7, -22.9, 2.2, orange);
    circ(ctx, 4.7, -22.9, 2.2, orange);
    circ(ctx, -4.7, -22.9, 1.1, '#f3c2c8');
    circ(ctx, 4.7, -22.9, 1.1, '#f3c2c8');
    circ(ctx, 0, -19.2, 5.7, orange);
    ell(ctx, 0, -16.9, 6.2, 4.4, '#f7e3bd');

    // 额头「王」
    ctx.strokeStyle = dark;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-1.4, -23.3); ctx.lineTo(1.4, -23.3);
    ctx.moveTo(-1.1, -22.2); ctx.lineTo(1.1, -22.2);
    ctx.moveTo(-1.4, -21.1); ctx.lineTo(1.4, -21.1);
    ctx.moveTo(0, -23.3); ctx.lineTo(0, -21.1);
    ctx.stroke();

    circ(ctx, -1.9, -19.7, 0.82, dark);
    circ(ctx, 1.9, -19.7, 0.82, dark);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-2.1, -20, 0.3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(1.7, -20, 0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c4573f';
    ctx.beginPath();
    ctx.moveTo(0, -18.1); ctx.lineTo(1.1, -17.2); ctx.lineTo(-1.1, -17.2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(0, -17.2); ctx.lineTo(0, -16.3); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -16.3, 1.2, 0.2, Math.PI - 0.2); ctx.stroke();

    // 红项圈
    ctx.strokeStyle = '#cf2b25';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-4.7, -13.1); ctx.quadraticCurveTo(0, -11.8, 4.7, -13.1); ctx.stroke();
    circ(ctx, 0, -12.1, 1.2, '#f4c95d');
  }

  // ---------- 春节：小财神（本地坐标，y 向下） ----------

  drawCaishen(ctx, pet, t) {
    const walking = pet.state === 'walk';
    const leg = walking ? Math.sin(t * 10 + pet.phase) * 1.5 : 0;
    const skin = '#f8d3b2';
    const red = '#cf2b25';
    const gold = '#f4c95d';

    ctx.fillStyle = '#2a201d';
    ctx.beginPath(); ctx.ellipse(-2.3 + leg, -0.7, 2.3, 1.2, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(2.3 - leg, -0.7, 2.3, 1.2, 0, 0, TAU); ctx.fill();

    // 红袍
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.moveTo(-5.6, -15.4);
    ctx.quadraticCurveTo(0, -17, 5.6, -15.4);
    ctx.lineTo(6.4, -4.4);
    ctx.quadraticCurveTo(0, -3, -6.4, -4.4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-6.1, -6.2); ctx.lineTo(6.1, -6.2); ctx.stroke();
    ctx.fillStyle = gold;
    ctx.fillRect(-6.2, -5.2, 12.4, 1.5);

    // 袖子与手
    ell(ctx, -6.2, -10.2, 4.3, 5, red, 0.2);
    ell(ctx, 6.2, -10.2, 4.3, 5, red, -0.2);
    circ(ctx, -3.9, -9.2, 1.5, skin);
    circ(ctx, 3.9, -9.2, 1.5, skin);

    // 金元宝
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.moveTo(-4.4, -9.4);
    ctx.quadraticCurveTo(0, -12.6, 4.4, -9.4);
    ctx.lineTo(3.3, -7);
    ctx.quadraticCurveTo(0, -5.9, -3.3, -7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.ellipse(0, -9.5, 2.1, 1.4, 0, 0, TAU); ctx.fill();

    // 头
    circ(ctx, 0, -19.6, 5.1, skin);
    ctx.fillStyle = 'rgba(228,92,86,0.35)';
    ctx.beginPath(); ctx.arc(-3, -18.5, 1.4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(3, -18.5, 1.4, 0, TAU); ctx.fill();
    circ(ctx, -1.7, -20.2, 0.8, '#2a201d');
    circ(ctx, 1.7, -20.2, 0.8, '#2a201d');
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-1.9, -20.5, 0.3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(1.5, -20.5, 0.3, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2a201d';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(0, -18.4, 1.4, 0.3, Math.PI - 0.3); ctx.stroke();
    ctx.fillStyle = '#d8403a';
    ctx.beginPath(); ctx.arc(0, -23.2, 0.8, 0, TAU); ctx.fill();

    // 黑胡须
    ctx.strokeStyle = '#2a201d';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-2.7, -17.4); ctx.quadraticCurveTo(-1.5, -15.6, 0, -16.3);
    ctx.quadraticCurveTo(1.5, -15.6, 2.7, -17.4);
    ctx.stroke();

    // 财神帽
    ctx.fillStyle = '#2a201d';
    ctx.beginPath(); ctx.roundRect(-5, -27.4, 10, 5.6, 2.2); ctx.fill();
    ctx.fillStyle = gold;
    ctx.fillRect(-5, -23.4, 10, 1.8);
    ctx.beginPath(); ctx.arc(0, -27.6, 1.5, 0, TAU); ctx.fill();
    ctx.fillStyle = red;
    ctx.beginPath(); ctx.arc(0, -27.6, 0.85, 0, TAU); ctx.fill();
    // 帽翅
    ctx.fillStyle = gold;
    ctx.beginPath(); ctx.ellipse(-6.2, -25.2, 1.9, 1.1, -0.25, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(6.2, -25.2, 1.9, 1.1, 0.25, 0, TAU); ctx.fill();
  }

  // ---------- 春节：小金龙（本地坐标，y 向下） ----------

  drawDragon(ctx, pet, t) {
    const walking = pet.state === 'walk';
    const leg = walking ? Math.sin(t * 11 + pet.phase) * 1.8 : 0;
    const green = '#2f8f6a';
    const dark = '#237254';
    const gold = '#f4c95d';

    // 尾巴
    ctx.strokeStyle = green;
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4.8, -6.4); ctx.quadraticCurveTo(-9.2, -9, -8, -13.6); ctx.stroke();
    ctx.fillStyle = gold;
    ctx.beginPath(); ctx.arc(-8, -14.2, 1.8, 0, TAU); ctx.fill();

    ctx.fillStyle = green;
    ctx.beginPath(); ctx.ellipse(-2.3 + leg, -0.7, 2.3, 1.25, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(2.4 - leg, -0.7, 2.3, 1.25, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = gold;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc((sx < 0 ? -3.8 : 3.8) + (sx < 0 ? leg : -leg), -0.2, 0.7, 0, TAU);
      ctx.fill();
    }

    ell(ctx, 0, -8, 11.6, 11.5, green);
    ell(ctx, 0, -6.2, 6.4, 5.8, '#f2dfae');
    ell(ctx, -5.7, -8.8, 3.8, 2.8, green);
    ell(ctx, 5.5, -8.8, 3.8, 2.8, green);

    // 腹鳞
    ctx.strokeStyle = 'rgba(190,150,90,0.7)';
    ctx.lineWidth = 0.7;
    for (const y of [-7.6, -6.2, -4.9]) {
      ctx.beginPath(); ctx.moveTo(-2.2, y); ctx.quadraticCurveTo(0, y + 0.7, 2.2, y); ctx.stroke();
    }

    // 红鬃
    ctx.fillStyle = '#d92b2b';
    for (const [x, y, r] of [[-4.9, -21.2, 2.2], [-5.9, -18.4, 1.9], [-5.2, -15.6, 1.6]]) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }

    // 头、角、吻部
    circ(ctx, 0, -19.2, 5.6, green);
    ell(ctx, 1.9, -17.5, 5.8, 4.4, '#f2dfae');
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.moveTo(-3.6, -23.6); ctx.lineTo(-2.4, -28.4); ctx.lineTo(-0.8, -23.9);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(3.6, -23.6); ctx.lineTo(2.4, -28.4); ctx.lineTo(0.8, -23.9);
    ctx.closePath(); ctx.fill();

    circ(ctx, -2, -19.8, 0.85, '#1f2a22');
    circ(ctx, 1.9, -19.8, 0.85, '#1f2a22');
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-2.2, -20.1, 0.32, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(1.7, -20.1, 0.32, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3a2a1f';
    ctx.beginPath(); ctx.arc(3.1, -17.4, 0.55, 0, TAU); ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(1.6, -16.5, 1.2, 0.2, Math.PI - 0.3); ctx.stroke();

    // 金须
    ctx.strokeStyle = gold;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(4.3, -17.2); ctx.quadraticCurveTo(7.4, -18, 8.4, -20.4);
    ctx.moveTo(2.8, -16.4); ctx.quadraticCurveTo(5.6, -15.6, 6.2, -13.4);
    ctx.stroke();

    // 红围巾
    ctx.strokeStyle = '#cf2b25';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-4.7, -12.8); ctx.quadraticCurveTo(0, -11.5, 4.7, -12.8); ctx.stroke();
    circ(ctx, 0, -11.8, 1.2, gold);
  }
}
