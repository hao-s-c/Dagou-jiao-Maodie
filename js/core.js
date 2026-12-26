// ============================================================================
//  游戏核心逻辑: 实体/物理/战斗/吃合并/哈气/气味/灾害/AI/胜负
//  (纯逻辑, 不碰渲染; 渲染与 UI 在 main.js / ui.js)
// ============================================================================
(function () {
  const CFG = window.CFG, KIND = window.KIND;
  const H = (dx, dz) => Math.sqrt(dx * dx + dz * dz);

  class Game {
    constructor(map) {
      this.map = map;
      this.t = 0;
      this.ents = [];
      this.corpses = [];
      this.signals = [];    // 玩家可见提示 {type,x,z,dist,expire}
      this.fx = [];         // 视觉特效事件 (攻击残影), 由 main.js 消费
      this.logs = [];       // {t,text}
      this.hazards = [];
      this.nextId = 1;
      this.player = null;
      this.over = null;
      this.rng = window.mulberry32(((map.seed >>> 0) ^ 0x9e3779b9) >>> 0);
      this.nextHazardT = CFG.hazard.firstDelay;
      this.dogIntel = null;
      this.catsAlive = 0; this.dogsAlive = 0;
    }

    ri(a, b) { return a + Math.floor(this.rng() * (b - a + 1)); }
    rf(a, b) { return a + this.rng() * (b - a); }
    log(text) { this.logs.push({ t: this.t, text }); if (this.logs.length > 60) this.logs.shift(); }

    // ---------------- 初始化 / 生成 ----------------
    init(playerSide) {
      this.playerSide = playerSide;
      const nCat = this.ri(CFG.counts.cat[0], CFG.counts.cat[1]);
      const nDog = this.ri(CFG.counts.dog[0], CFG.counts.dog[1]);
      this.nCat = nCat; this.nDog = nDog;

      const pts = this.map.spawnPoints, nPts = pts.length / 2;
      const cands = [];
      for (let k = 0; k < nPts; k++) cands.push({ x: this.map.cellX(pts[2 * k]), z: this.map.cellZ(pts[2 * k + 1]) });
      const used = [];
      const pick = (nearCenter) => {
        let best = null, bestD = Infinity;
        for (let k = 0; k < 80; k++) {
          const c = cands[Math.floor(this.rng() * cands.length)];
          if (!c) break;
          let ok = true;
          for (let q = 0; q < used.length; q++) if (H(used[q].x - c.x, used[q].z - c.z) < 1.6) { ok = false; break; }
          if (!ok) continue;
          if (nearCenter) {
            const d = H(c.x - this.map.centerSpawn.x, c.z - this.map.centerSpawn.z);
            if (d < bestD) { bestD = d; best = c; }
          } else { used.push(c); return c; }
        }
        const c = best || cands[Math.floor(this.rng() * cands.length)] || { x: 0, z: 0 };
        used.push(c); return c;
      };

      for (let i = 0; i < nCat; i++) {
        const isP = (playerSide === 'cat' && i === 0);
        const c = pick(isP);
        const e = this.spawnEntity('cat', c.x, c.z, isP);
        if (isP) this.player = e;
      }
      for (let i = 0; i < nDog; i++) {
        const isP = (playerSide === 'dog' && i === 0);
        const c = pick(isP);
        const e = this.spawnEntity('dog', c.x, c.z, isP);
        if (isP) this.player = e;
      }
      this.log('地图 ' + this.map.sizeM + 'm × ' + this.map.sizeM + 'm · 种子 ' + this.map.seed +
        ' · 耄耋 ' + nCat + ' 只 · 大狗 ' + nDog + ' 只');
      return this;
    }

    spawnEntity(side, x, z, isPlayer) {
      const c = side === 'cat' ? CFG.cat : CFG.dog;
      const pad = this.map.half - 5;
      const designH = side === 'cat' ? CFG.jump.catDesignH[0] : CFG.jump.dogDesignH;
      const e = {
        id: this.nextId++, side, isPlayer: !!isPlayer, level: 0,
        name: side === 'cat' ? CFG.cat.levels[0] : '大狗',
        hp: c.hp, maxHp: c.hp, atk: c.atk,
        speed: c.speed * CFG.moveSpeed,          // 全局移速倍率
        jumpH: designH,                          // 设计跳高 (进化翻倍)
        jumpEff: designH * CFG.jump.velScale * CFG.jump.velScale,   // 实际可达跳高 (显示用)
        size: c.size,
        airMaxY: 0, hissAnim: 0, biteAnim: 0, biteT: 0, scentAnim: 0, assistAnim: 0,
        x, z, y: 0, vy: 0, yaw: this.rng() * Math.PI * 2, onGround: true,
        mx: 0, mz: 0, exp: 0,
        atkCD: 0, windup: 0, hissT: 0, hissCD: 0, scentCD: 0,
        eatTarget: null, pingT: 0, alive: true,
        thinkT: this.rng() * CFG.ai.think, stuckT: 0, unstickT: 0, unstickDir: 0,
        aiState: 'wander', hurtT: 0, lastCombatT: -99, lastAssistT: -99,
        assist: null, scentTarget: null, corner: null,
        wx: 0, wz: 0, wanderT: 0
      };
      e.y = this.map.groundY(x, z);
      if (!isFinite(e.y)) e.y = this.map.roadBase * this.map.grid;
      if (side === 'cat') {
        e.corner = {
          x: (this.rng() < 0.5 ? -1 : 1) * (pad - this.rng() * 8),
          z: (this.rng() < 0.5 ? -1 : 1) * (pad - this.rng() * 8)
        };
      }
      this.ents.push(e);
      return e;
    }

    aliveCats() { let n = 0; for (const e of this.ents) if (e.alive && e.side === 'cat') n++; return n; }
    aliveDogs() { let n = 0; for (const e of this.ents) if (e.alive && e.side === 'dog') n++; return n; }

    // ---------------- 主循环 ----------------
    update(dt, input) {
      if (this.over) return;
      this.t += dt;
      this.updateHazards(dt);

      for (const e of this.ents) {
        if (!e.alive) continue;
        if (e.atkCD > 0) e.atkCD = Math.max(0, e.atkCD - dt);
        if (e.hissCD > 0) e.hissCD = Math.max(0, e.hissCD - dt);
        if (e.scentCD > 0) e.scentCD = Math.max(0, e.scentCD - dt);
        if (e.hurtT > 0) e.hurtT = Math.max(0, e.hurtT - dt);
        if (e.unstickT > 0) e.unstickT = Math.max(0, e.unstickT - dt);
        if (!e.isPlayer) {
          e.thinkT -= dt;
          if (e.thinkT <= 0) { e.thinkT = CFG.ai.think; this.think(e); }
        }
      }
      if (this.fx.length) {
        for (let k = this.fx.length - 1; k >= 0; k--) if (this.fx[k].expire < this.t) this.fx.splice(k, 1);
      }
      if (this.player && this.player.alive && input) this.applyInput(this.player, input);
      for (const e of this.ents) { if (e.alive) this.updateEntity(e, dt); }
      this.updateDogIntel(dt);
      this.updateSignals();
      this.checkVictory();
    }

    updateEntity(e, dt) {
      if (e.hissT > 0) e.hissT = Math.max(0, e.hissT - dt);
      if (e.hissAnim > 0) e.hissAnim = Math.max(0, e.hissAnim - dt);
      if (e.biteAnim > 0) e.biteAnim = Math.max(0, e.biteAnim - dt);
      if (e.scentAnim > 0) e.scentAnim = Math.max(0, e.scentAnim - dt);
      if (e.assistAnim > 0) e.assistAnim = Math.max(0, e.assistAnim - dt);
      if (e.windup > 0) {
        e.windup -= dt;
        if (e.windup <= 0) { e.windup = 0; this.resolveAttack(e); }
      }
      if (e.eatTarget) this.updateEat(e, dt);

      const canMove = !e.eatTarget && e.hissT <= 0 && e.windup <= 0;
      let wantMove = false, wantX = e.mx, wantZ = e.mz;
      if (canMove && (wantX || wantZ)) {
        const L = Math.hypot(wantX, wantZ);
        if (L > 1e-6) { wantX /= L; wantZ /= L; wantMove = true; } else wantMove = false;
      }
      if (wantMove) {
        const moved = this.moveEntity(e, wantX, wantZ, dt);
        e.yaw = Math.atan2(wantX, wantZ);
        if (!e.isPlayer) {
          if (moved < e.speed * dt * 0.4) {
            e.stuckT += dt;
            // 走路爬不上台阶 → 先试着跳; 跳不上去再随机侧移脱困
            if (e.stuckT > CFG.ai.jumpStuckT && e.onGround && this.jump(e)) {
              e.stuckT = 0;
            } else if (e.stuckT > CFG.ai.sideStepStuckT) {
              e.stuckT = 0; e.unstickT = 0.6; e.unstickDir = this.rng() * Math.PI * 2;
            }
          } else e.stuckT = 0;
        }
      } else if (!e.isPlayer) e.stuckT = 0;

      this.applyVertical(e, dt);
    }

    // ---------------- 物理 ----------------
    canStand(e, x, z, y) {
      const m = this.map, r = e.size * 0.4;
      const i0 = m.iOf(x - r), i1 = m.iOf(x + r), j0 = m.jOf(z - r), j1 = m.jOf(z + r);
      if (i0 < 0 || j0 < 0 || i1 >= m.n || j1 >= m.n) return false;
      const lim = y + CFG.phys.stepUp + 1e-6;   // 走路只允许 0.1m 内的贴地微调 → 台阶必须跳
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (m.floorOf(i, j, y) > lim) return false;
      }
      return true;
    }

    floorUnder(e, x, z) {
      const m = this.map, r = e.size * 0.4;
      const i0 = Math.max(0, m.iOf(x - r)), i1 = Math.min(m.n - 1, m.iOf(x + r));
      const j0 = Math.max(0, m.jOf(z - r)), j1 = Math.min(m.n - 1, m.jOf(z + r));
      let f = -Infinity;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const v = m.floorOf(i, j, e.y);
        if (isFinite(v) && v > f) f = v;            // 被柱子/隔断挡住的格 (Infinity) 不参与
      }
      if (f > -Infinity) return f;
      // 兜底: 实体被卡在柱子格里 → 忽略结构件找地面, 避免掉进虚空
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const v = m.floorOfRaw(i, j, e.y);
        if (isFinite(v) && v > f) f = v;
      }
      return isFinite(f) ? f : this.map.roadBase * m.grid;
    }

    ceilingOver(e, x, z) {
      const m = this.map, r = e.size * 0.5;
      const i0 = Math.max(0, m.iOf(x - r)), i1 = Math.min(m.n - 1, m.iOf(x + r));
      const j0 = Math.max(0, m.jOf(z - r)), j1 = Math.min(m.n - 1, m.jOf(z + r));
      let c = Infinity;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const rh = m.roofH[j * m.n + i];
        if (!rh) continue;
        const bottom = rh * m.grid - m.grid;
        if (bottom > e.y + 0.1 && bottom < c) c = bottom;
      }
      return c;
    }

    // 返回实际水平位移 (m)
    moveEntity(e, dx, dz, dt) {
      const stepLen = e.speed * dt;
      const ox = e.x, oz = e.z;
      const stuckNow = !this.canStand(e, e.x, e.z, e.y);
      const nx = e.x + dx * stepLen, nz = e.z + dz * stepLen;
      if (stuckNow || this.canStand(e, nx, e.z, e.y)) e.x = nx;
      if (stuckNow || this.canStand(e, e.x, nz, e.y)) e.z = nz;
      // 只吸附 stepUp 以内的落差 (0.1m); 0.5m 台阶必须靠跳跃
      if (e.onGround) {
        const f = this.floorUnder(e, e.x, e.z);
        if (f > e.y && f - e.y <= CFG.phys.stepUp + 1e-6) e.y = f;
      }
      return Math.hypot(e.x - ox, e.z - oz);
    }

    applyVertical(e, dt) {
      const g = CFG.phys.g;
      const floorY = this.floorUnder(e, e.x, e.z);
      if (!e.onGround) {
        e.vy -= g * dt;
        e.y += e.vy * dt;
        if (e.y > e.airMaxY) e.airMaxY = e.y;              // 记录腾空最高点 → 落差
        const ceil = this.ceilingOver(e, e.x, e.z);
        if (e.vy > 0 && e.y + e.size > ceil) { e.y = ceil - e.size; e.vy = 0; }
        if (e.y <= floorY + 1e-6) {
          const drop = Math.max(0, e.airMaxY - floorY);   // 落差 (m)
          e.y = floorY; e.vy = 0; e.onGround = true; e.airMaxY = floorY;
          this.onLand(e, drop);
        }
      } else {
        if (floorY < e.y - 1e-4) { e.onGround = false; e.vy = 0; e.airMaxY = e.y; }  // 走出边缘 → 开始下坠
        else e.y = e.airMaxY = floorY;
      }
    }

    // 摔落伤害: 按"落差格数"分段 (1 格 = grid = 0.5m)
    //   < safeCells 无伤 ; safeCells ~ lethalCells 线性扣血 ; ≥ lethalCells 直接摔死
    onLand(e, dropY) {
      const F = CFG.phys.fall, grid = this.map.grid;
      const cells = dropY / grid;
      e.lastFallCells = cells;
      if (cells >= F.lethalCells) {
        this.log((e.isPlayer ? '你' : (e.side === 'cat' ? '一只耄耋' : '一只大狗')) +
          ' 从 ' + cells.toFixed(1) + ' 格 (' + dropY.toFixed(2) + 'm) 高处摔下 (≥' + F.lethalCells + ' 格)，直接死亡');
        this.kill(e, e.hp);
        return;
      }
      if (cells >= F.safeCells) {
        const frac = (cells - F.safeCells) / (F.lethalCells - F.safeCells);   // 0 → 1
        const dmg = e.maxHp * frac;
        if (e.isPlayer) this.log('摔落 ' + cells.toFixed(1) + ' 格 (' + dropY.toFixed(2) + 'm)，掉血 ' + dmg.toFixed(1));
        this.damage(e, dmg, null, '摔落');
      }
    }

    jump(e) {
      if (!e.onGround || e.eatTarget || e.hissT > 0 || e.windup > 0) return false;
      // 垂向初速 = sqrt(2*g*设计跳高) * velScale (v2: velScale=0.5 → 初速砍半, 手感更沉)
      e.vy = Math.sqrt(2 * CFG.phys.g * e.jumpH) * CFG.jump.velScale;
      e.onGround = false;
      e.airMaxY = e.y;
      return true;
    }

    // ---------------- 战斗 ----------------
    startAttack(e) {
      if (e.atkCD > 0 || e.windup > 0 || e.hissT > 0 || e.eatTarget) return false;
      const c = e.side === 'dog' ? CFG.dog : CFG.cat;
      e.windup = c.atkWindup; e.atkCD = c.atkCD;
      return true;
    }

    resolveAttack(e) {
      const extra = e.side === 'dog' ? CFG.dog.reachExtra : CFG.cat.reachExtra;
      const R = e.size * 0.5 + extra;                 // 攻击范围 (m) → 扇形残影半径
      let best = null, bd = Infinity;
      for (const o of this.ents) {
        if (!o.alive || o === e) continue;
        if (o.side === 'dog' && e.side === 'dog') continue;   // 大狗无友伤
        const d = H(o.x - e.x, o.z - e.z) - o.size * 0.5;
        if (d <= R && d < bd) { bd = d; best = o; }
      }
      // 攻击残影 (攻击瞬间生成, 持续 CFG.fx.swingDur 后淡出)
      if (CFG.fx.swingDur > 0) {
        this.fx.push({
          type: 'swing', x: e.x, y: e.y, z: e.z, yaw: e.yaw, r: R,
          side: e.side, level: e.level, hit: !!best, owner: e.id,
          t: this.t, expire: this.t + CFG.fx.swingDur
        });
        if (this.fx.length > 80) this.fx.shift();
      }
      if (best) this.damage(best, e.atk, e, '攻击');
      return best;
    }

    damage(target, amount, attacker, reason) {
      if (!target.alive || !(amount > 0)) return;
      const before = target.hp;
      target.hp -= amount;
      target.hurtT = CFG.fx.hurtFlash;
      if (attacker) target.lastHitBy = attacker.id;
      // 被攻击打断哈气 ("会被攻击打断")
      if (target.hissT > 0) target.hissT = 0;
      // 大狗参战 → 通知 100m 内其他大狗
      if (attacker) {
        if (attacker.side === 'dog' && target.side === 'cat') this.markCombat(attacker, target);
        else if (attacker.side === 'cat' && target.side === 'dog') this.markCombat(target, attacker);
      }
      if (target.hp <= 0) {
        this.kill(target, before, reason);
        if (attacker && attacker.alive && CFG.cat.expOnKill) this.grantExp(attacker, target.level);
      }
    }

    // 经验 (击杀升级 / 合并同类项 共用; 吃低等级按 1/2^n 折算)
    grantExp(cat, victimLevel) {
      if (cat.side !== 'cat') return;
      const lvMax = CFG.cat.levels.length - 1;
      if (cat.level >= lvMax) return;
      const n = Math.max(0, cat.level - victimLevel);
      const gain = 1 / Math.pow(2, n);
      cat.exp += gain;
      const before = cat.level;
      while (cat.exp >= CFG.cat.expNeed && cat.level < lvMax) { cat.exp -= CFG.cat.expNeed; this.evolve(cat); }
      if (cat.isPlayer && cat.level > before) this.log('击杀进化 → ' + cat.name);
    }

    markCombat(dog, cat) {
      dog.lastCombatT = this.t;
      this.dogIntel = { x: cat.x, z: cat.z, t: this.t };
      if (this.t - dog.lastAssistT < 0.6) return;
      dog.lastAssistT = this.t;
      for (const d of this.ents) {
        if (!d.alive || d.side !== 'dog' || d === dog) continue;
        if (H(cat.x - d.x, cat.z - d.z) <= CFG.scent.maxDist) {
          d.assist = { x: cat.x, z: cat.z, t: this.t, from: dog.id };
          d.assistAnim = CFG.fx.assistPulseDur;      // 求援脉冲反馈
          if (d.isPlayer) this.addSignal('assist', cat.x, cat.z, { dur: CFG.ai.assistHold });
        }
      }
    }

    kill(e, hpBeforeLastHit, reason) {
      if (!e.alive) return;
      e.alive = false; e.hp = 0;
      if (e.eatTarget) {
        const c = e.eatTarget; if (c.claimer === e.id) c.claimer = null;
        e.eatTarget = null;
      }
      this.corpses.push({
        x: e.x, y: e.y, z: e.z, side: e.side, level: e.level, name: e.name,
        hpBeforeLastHit: Math.max(1, hpBeforeLastHit), t: this.t, progress: 0,
        claimer: null, taken: false, id: this.nextId++
      });
      if (this.corpses.length > 240) this.corpses.shift();
      if (e.isPlayer) {
        this.log('你被击倒（' + (reason || '死亡') + '）');
        this.finish(false, '你阵亡了');
      }
    }

    // ---------------- 哈气 (耄耋) ----------------
    hiss(e) {
      if (e.hissCD > 0 || e.eatTarget || e.windup > 0) return false;
      e.hissCD = CFG.hiss.cd;
      e.hissT = CFG.hiss.dur;
      e.hissAnim = CFG.fx.hissAnimDur;              // 动画状态位 (0.3s 后复位)
      const R = CFG.hiss.radius + e.size;
      // 黑色声波残影 (向前扩散, 持续 CFG.fx.hissWaveDur)
      this.fx.push({
        type: 'hiss', x: e.x, y: e.y, z: e.z, yaw: e.yaw, r: R, owner: e.id,
        t: this.t, expire: this.t + CFG.fx.hissWaveDur
      });
      if (this.fx.length > 80) this.fx.shift();
      let hit = 0;
      for (const o of this.ents) {
        if (!o.alive || o === e) continue;
        if (H(o.x - e.x, o.z - e.z) - o.size * 0.5 > R) continue;
        hit++;
        if (o.eatTarget) this.interruptEat(o, true);
        const ol = o.side === 'cat' ? o.level : CFG.dog.level;
        if (ol <= e.level + 1 && !o.onGround) { o.vy = 0; }     // 打断跳跃
        if (o.side === 'cat' && !o.isPlayer) { o.aiState = 'flee'; o.fleeT = this.t + 1.2; }
      }
      if (e.isPlayer) this.log('哈气！影响 ' + hit + ' 个目标 (半径 ' + R.toFixed(1) + 'm)');
      return true;
    }

    // ---------------- 气味搜索 (大狗) ----------------
    scentSearch(e) {
      if (e.scentCD > 0) return false;
      e.scentCD = CFG.scent.cd;
      e.scentAnim = CFG.fx.scentRingDur;
      this.fx.push({
        type: 'scent', x: e.x, y: e.y, z: e.z, r: CFG.scent.maxDist * 0.25, owner: e.id,
        t: this.t, expire: this.t + CFG.fx.scentRingDur
      });
      if (this.fx.length > 80) this.fx.shift();
      let best = null, bd = Infinity;
      for (const o of this.ents) {
        if (!o.alive || o.side !== 'cat') continue;
        const d = H(o.x - e.x, o.z - e.z);
        if (d < bd) { bd = d; best = o; }
      }
      if (best) {
        this.addSignal('scent', best.x, best.z, { dur: CFG.scent.dur });
        this.dogIntel = { x: best.x, z: best.z, t: this.t };
        if (e.isPlayer) this.log('气味搜索：最近耄耋在 ' + this.compass(best.x - e.x, best.z - e.z) + ' ' + Math.round(bd) + 'm');
      } else if (e.isPlayer) this.log('气味搜索：没有耄耋了');
      return true;
    }

    // ---------------- 吃 / 合并 (L) ----------------
    tryEat(e) {
      if (e.eatTarget) return true;
      if (e.hissT > 0 || e.windup > 0) return false;
      const R = e.size * 0.5 + CFG.eat.range;
      let best = null, bd = Infinity;
      for (const c of this.corpses) {
        if (c.taken) continue;
        if (e.side === 'cat' && c.side !== 'cat') continue;   // 耄耋只能吃倒下的耄耋
        if (c.claimer && c.claimer !== e.id) continue;
        const d = H(e.x - c.x, e.z - c.z);
        if (d > R + 0.5) continue;
        if (d < bd) { bd = d; best = c; }
      }
      if (!best) {
        if (e.isPlayer) this.log(e.side === 'cat' ? '附近没有可合并的倒下耄耋' : '附近没有可嚼的尸体');
        return false;
      }
      best.claimer = e.id; e.eatTarget = best; e.pingT = 0;
      e.biteAnim = CFG.fx.biteAnimDur; e.biteT = CFG.fx.bitePeriod;   // 吃饭/啃咬动作 (0.3s 后复位, 每 0.6s 再啃一次)
      if (e.isPlayer) this.log((e.side === 'cat' ? '开始合并同类项' : '开始大狗嚼') +
        '（' + CFG.eat.dur + 's，可被哈气打断）');
      return true;
    }

    updateEat(e, dt) {
      const c = e.eatTarget;
      if (!c || c.taken) { e.eatTarget = null; return; }
      if (H(e.x - c.x, e.z - c.z) > e.size * 0.5 + CFG.eat.range + 0.6) {
        if (c.claimer === e.id) c.claimer = null;
        e.eatTarget = null; return;
      }
      c.progress += dt;
      e.biteT -= dt;
      if (e.biteT <= 0) { e.biteT = CFG.fx.bitePeriod; e.biteAnim = CFG.fx.biteAnimDur; }
      e.pingT -= dt;
      if (e.pingT <= 0) { e.pingT = CFG.eat.scentPing; this.emitEatScent(e); }
      if (c.progress >= CFG.eat.dur) this.completeEat(e, c);
    }

    interruptEat(e, byHiss) {
      const c = e.eatTarget; if (!c) return;
      if (byHiss) c.progress = Math.max(0, c.progress - CFG.eat.hissBack);
      if (c.claimer === e.id) c.claimer = null;
      e.eatTarget = null;
      if (e.isPlayer) this.log('合并/咀嚼被哈气打断，进度 -' + CFG.eat.hissBack + 's（已累计 ' + c.progress.toFixed(1) + 's）');
    }

    completeEat(e, c) {
      c.taken = true;
      e.eatTarget = null;
      const idx = this.corpses.indexOf(c);
      if (idx >= 0) this.corpses.splice(idx, 1);
      const healAmt = c.hpBeforeLastHit;          // 回血 = 被吃对象最后一击前剩余血量
      const hp0 = e.hp;
      e.hp = Math.min(e.maxHp, e.hp + healAmt);
      const healed = e.hp - hp0;
      if (e.side === 'cat') {
        const n = Math.max(0, e.level - c.level);
        const gain = 1 / Math.pow(2, n);           // 吃低等级按 1/2^n 折算
        const lvMax = CFG.cat.levels.length - 1;
        const before = e.level;
        e.exp += gain;
        while (e.exp >= CFG.cat.expNeed && e.level < lvMax) { e.exp -= CFG.cat.expNeed; this.evolve(e); }
        if (e.isPlayer) {
          this.log('合并完成：回血 ' + healed.toFixed(1) + '，经验 +' + gain.toFixed(2) +
            (e.level > before ? '，进化 → ' + e.name : (e.level >= lvMax ? '（已封顶哈基虎，只回血）' : '')));
        }
      } else if (e.isPlayer) {
        this.log('大狗嚼完成：回血 ' + healed.toFixed(1) + '（不升级）');
      }
      this.emitEatScent(e);
    }

    evolve(e) {
      e.level++;
      e.maxHp *= 2; e.hp = Math.min(e.maxHp, e.hp * 2);
      e.atk *= 2; e.size *= 2;                    // 血/攻/体积 翻倍
      e.jumpH *= 2;                               // 设计跳高翻倍
      e.jumpEff = e.jumpH * CFG.jump.velScale * CFG.jump.velScale;
      e.speed *= CFG.cat.evolveSpeedMul;          // v2: 越强越慢 (每级 -12%)
      e.name = CFG.cat.levels[Math.min(e.level, CFG.cat.levels.length - 1)];
      if (e.isPlayer) this.log('进化 → ' + e.name + '：血/攻/跳高/体积 翻倍，移速 -' +
        Math.round((1 - CFG.cat.evolveSpeedMul) * 100) + '%');
      // 体积变大后避免卡在墙里
      if (!this.canStand(e, e.x, e.z, e.y)) e.y = this.floorUnder(e, e.x, e.z);
    }

    emitEatScent(e) {
      const R = CFG.eat.scentRange;
      let n = 0;
      for (const d of this.ents) {
        if (!d.alive || d.side !== 'dog') continue;
        if (H(e.x - d.x, e.z - d.z) <= R) {
          d.scentTarget = { x: e.x, z: e.z, t: this.t };
          if (d.isPlayer) this.addSignal('eatScent', e.x, e.z, { dur: 1.6, fromSide: e.side });
          n++;
        }
      }
      if (e.isPlayer && n > 0) this.log('气味提示：' + n + ' 只大狗收到你的大致方向（100m 内）');
      return n;
    }

    // ---------------- 提示通道 ----------------
    compass(dx, dz) {
      const a = Math.atan2(dx, -dz);            // 北 = -Z
      const d = (a * 180 / Math.PI + 360) % 360;
      const names = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
      return names[Math.round(d / 45) % 8];
    }
    regionName(x, z) {
      const h = this.map.half;
      const nx = x / h, nz = z / h;
      if (Math.abs(nx) < 0.25 && Math.abs(nz) < 0.25) return '中部区域';
      return (nz < 0 ? '北' : '南') + (nx < 0 ? '西' : '东') + '区域';
    }
    edgeName(edge) {
      return { N: '正北', S: '正南', W: '正西', E: '正东' }[edge];
    }
    addSignal(type, x, z, extra) {
      const p = this.player; if (!p) return;
      const dx = x - p.x, dz = z - p.z;
      this.signals.push(Object.assign({
        type, x, z, dx, dz, dist: H(dx, dz), t: this.t,
        expire: this.t + ((extra && extra.dur) || CFG.scent.dur)
      }, extra || {}));
      if (this.signals.length > 12) this.signals.shift();
    }
    updateSignals() {
      for (let k = this.signals.length - 1; k >= 0; k--) {
        if (this.signals[k].expire < this.t) this.signals.splice(k, 1);
      }
    }
    newestSignal(type) {
      for (let k = this.signals.length - 1; k >= 0; k--) if (this.signals[k].type === type) return this.signals[k];
      return null;
    }

    // ---------------- 大狗团队情报 ----------------
    updateDogIntel(dt) {
      this.intelT = (this.intelT || 0) - dt;
      if (this.intelT > 0) return;
      this.intelT = 0.5;
      for (const d of this.ents) {
        if (!d.alive || d.side !== 'dog') continue;
        let best = null, bd = CFG.ai.sightDog;
        for (const o of this.ents) {
          if (!o.alive || o.side !== 'cat') continue;
          const dd = H(o.x - d.x, o.z - d.z);
          if (dd < bd) { bd = dd; best = o; }
        }
        if (best) { this.dogIntel = { x: best.x, z: best.z, t: this.t }; return; }
      }
    }

    // ---------------- AI (有限状态机, 不做复杂寻路) ----------------
    think(e) {
      if (e.unstickT > 0) { e.mx = Math.cos(e.unstickDir); e.mz = Math.sin(e.unstickDir); return; }
      if (e.side === 'cat') this.thinkCat(e); else this.thinkDog(e);
    }

    wander(e) {
      if (!e.wanderT || e.wanderT <= this.t || H(e.wx - e.x, e.wz - e.z) < 2) {
        e.wanderT = this.t + 3 + this.rng() * 4;
        const a = this.rng() * Math.PI * 2, r = 5 + this.rng() * 14;
        const lim = this.map.half - 4;
        e.wx = Math.max(-lim, Math.min(lim, e.x + Math.cos(a) * r));
        e.wz = Math.max(-lim, Math.min(lim, e.z + Math.sin(a) * r));
      }
      const d = H(e.wx - e.x, e.wz - e.z) || 1;
      e.mx = (e.wx - e.x) / d; e.mz = (e.wz - e.z) / d;
      e.aiState = 'wander';
    }

    thinkCat(e) {
      if (e.eatTarget) { e.mx = 0; e.mz = 0; return; }
      // 被哈气 → 逃
      if (e.aiState === 'flee' && e.fleeT > this.t) {
        let th = null, td = Infinity;
        for (const o of this.ents) {
          if (!o.alive || o === e) continue;
          const d = H(o.x - e.x, o.z - e.z);
          if (d < 8 && d < td) { td = d; th = o; }
        }
        if (th) { const dx = e.x - th.x, dz = e.z - th.z, L = H(dx, dz) || 1; e.mx = dx / L; e.mz = dz / L; return; }
      }
      // 残血逃跑
      if (e.hp < e.maxHp * CFG.ai.fleeHpRatio) {
        let th = null, td = Infinity;
        for (const o of this.ents) {
          if (!o.alive || o === e) continue;
          const d = H(o.x - e.x, o.z - e.z);
          if (d < 12 && d < td) { td = d; th = o; }
        }
        if (th) { const dx = e.x - th.x, dz = e.z - th.z, L = H(dx, dz) || 1; e.mx = dx / L; e.mz = dz / L; e.aiState = 'flee'; return; }
      }
      // 1. 交战: 耄耋互相攻击(优先低级) + 与近身大狗互殴
      let catT = null, catScore = Infinity, dogT = null, dogD = Infinity;
      for (const o of this.ents) {
        if (!o.alive || o === e) continue;
        const d = H(o.x - e.x, o.z - e.z);
        if (o.side === 'cat' && d < CFG.ai.sightCat) {
          const score = d + (o.level < e.level ? -5 : 0) + (o.level > e.level ? 4 : 0);
          if (score < catScore) { catScore = score; catT = o; }
        } else if (o.side === 'dog' && d < 6) {
          if (d < dogD) { dogD = d; dogT = o; }
        }
      }
      const target = catT || dogT;
      if (target) {
        const d = H(target.x - e.x, target.z - e.z);
        const reach = e.size * 0.5 + CFG.cat.reachExtra + target.size * 0.5;
        if (d > reach * 0.8) {
          e.mx = (target.x - e.x) / d; e.mz = (target.z - e.z) / d; e.aiState = 'chase';
        } else { e.mx = 0; e.mz = 0; this.startAttack(e); e.aiState = 'attack'; }
        return;
      }
      // 2. 优先吃低级尸体 (只能吃倒下的耄耋)
      let corpse = null, cd = Infinity;
      for (const c of this.corpses) {
        if (c.taken || c.side !== 'cat') continue;
        if (c.claimer && c.claimer !== e.id) continue;
        const d = H(c.x - e.x, c.z - e.z);
        if (d > 16) continue;
        const score = d + c.level * 3;
        if (score < cd) { cd = score; corpse = c; }
      }
      if (corpse) {
        const d = H(corpse.x - e.x, corpse.z - e.z);
        const rr = e.size * 0.5 + CFG.eat.range;
        if (d > rr * 0.9) { e.mx = (corpse.x - e.x) / d; e.mz = (corpse.z - e.z) / d; e.aiState = 'toCorpse'; }
        else { e.mx = 0; e.mz = 0; this.tryEat(e); e.aiState = 'eat'; }
        return;
      }
      // 3. 进化后找角落
      if (e.level >= 1 && e.hp > e.maxHp * 0.6) {
        const d = H(e.corner.x - e.x, e.corner.z - e.z);
        if (d > 3) { e.mx = (e.corner.x - e.x) / d; e.mz = (e.corner.z - e.z) / d; e.aiState = 'corner'; return; }
      }
      // 4. 巡逻
      this.wander(e);
    }

    thinkDog(e) {
      if (e.eatTarget) { e.mx = 0; e.mz = 0; return; }
      // 1. 残血先吃尸体 (倒下的耄耋 / 倒下的其他大狗 都能吃, 只回血)
      if (e.hp < e.maxHp * 0.55) {
        let corpse = null, cd = Infinity;
        for (const c of this.corpses) {
          if (c.taken) continue;
          if (c.claimer && c.claimer !== e.id) continue;
          const d = H(c.x - e.x, c.z - e.z);
          if (d > 25) continue;
          if (d < cd) { cd = d; corpse = c; }
        }
        if (corpse) {
          const d = H(corpse.x - e.x, corpse.z - e.z);
          const rr = e.size * 0.5 + CFG.eat.range;
          if (d > rr * 0.9) { e.mx = (corpse.x - e.x) / d; e.mz = (corpse.z - e.z) / d; e.aiState = 'toCorpse'; }
          else { e.mx = 0; e.mz = 0; this.tryEat(e); e.aiState = 'eat'; }
          return;
        }
      }
      // 2. 团队情报 / 交战求援 / 气味提示
      let tp = null;
      if (this.dogIntel && this.t - this.dogIntel.t < 4) tp = this.dogIntel;
      if (e.assist && this.t - e.assist.t < CFG.ai.assistHold) tp = e.assist;
      if (e.scentTarget && this.t - e.scentTarget.t < 3) tp = e.scentTarget;
      if (!tp) {
        let best = null, bd = CFG.ai.sightDog;
        for (const o of this.ents) {
          if (!o.alive || o.side !== 'cat') continue;
          const d = H(o.x - e.x, o.z - e.z);
          if (d < bd) { bd = d; best = o; }
        }
        if (best) { tp = { x: best.x, z: best.z, t: this.t }; this.dogIntel = tp; }
      }
      if (tp) {
        let target = null, td = Infinity;
        for (const o of this.ents) {
          if (!o.alive || o.side !== 'cat') continue;
          const d = H(o.x - tp.x, o.z - tp.z);
          if (d < 8 && d < td) { td = d; target = o; }
        }
        const px = target ? target.x : tp.x, pz = target ? target.z : tp.z;
        const d = H(px - e.x, pz - e.z) || 1;
        const reach = e.size * 0.5 + CFG.dog.reachExtra + (target ? target.size * 0.5 : 0);
        if (target && d <= reach * 0.85) { e.mx = 0; e.mz = 0; this.startAttack(e); e.aiState = 'attack'; return; }
        // 包围: 每只大狗带一个角度偏移
        const ang = (e.id % 7) / 7 * Math.PI * 2;
        const gx = px + Math.cos(ang) * 0.9 - e.x, gz = pz + Math.sin(ang) * 0.9 - e.z;
        const L = Math.hypot(gx, gz) || 1;
        e.mx = gx / L; e.mz = gz / L; e.aiState = 'chase';
        return;
      }
      this.wander(e);
    }

    // ---------------- 玩家输入 ----------------
    // 统一动作表 (键鼠/触屏一致):
    //   jump=跳  attack=攻击  special=哈气(耄耋)/气味搜索(大狗)  eat=唯一的合并动作
    //   eat: 耄耋=合并同类项 / 大狗=大狗嚼 (同一套 tryEat → updateEat → completeEat)
    applyInput(e, input) {
      if (e.eatTarget) { e.mx = 0; e.mz = 0; }
      else { e.mx = input.mx; e.mz = input.mz; }
      if (input.jump) this.jump(e);
      if (input.attack) this.startAttack(e);
      if (input.eat) this.tryEat(e);
      if (input.special) this.special(e);
    }

    // 阵营技能入口: 耄耋=哈气 / 大狗=气味搜索
    special(e) {
      return e.side === 'cat' ? this.hiss(e) : this.scentSearch(e);
    }

    // ---------------- 灾害 ----------------
    spawnHazard() {
      const HH = CFG.hazard, rnd = this.rng;
      const type = rnd() < 0.5 ? 'rain' : 'flood';
      const warn = this.rf(HH.warn[0], HH.warn[1]);
      if (type === 'rain') {
        const r = this.rf(HH.rain.rMin, HH.rain.rMax);
        const lim = Math.max(5, this.map.half - r * 0.5);
        const x = (rnd() * 2 - 1) * lim, z = (rnd() * 2 - 1) * lim;
        const h = {
          type: 'rain', x, z, r, warn, age: 0, active: false,
          left: this.rf(HH.rain.dur[0], HH.rain.dur[1]), dps: HH.rain.dps,
          region: this.regionName(x, z)
        };
        this.hazards.push(h);
        this.log('预警：' + h.region + '将下雨（约 ' + warn.toFixed(1) + 's 后）');
      } else {
        const edge = ['N', 'S', 'W', 'E'][Math.floor(rnd() * 4)];
        const h = {
          type: 'flood', edge, warn, age: 0, active: false,
          left: this.rf(HH.flood.dur[0], HH.flood.dur[1]), dps: HH.flood.dps,
          depth: 0, speed: HH.flood.speed,
          maxDepth: Math.min(HH.flood.maxDepth, this.map.sizeM * 0.45),
          level: window.FX ? window.FX.floodLevelMin(this.map) : this.map.stats.terrMax + HH.flood.baseRise,
          levelMin: window.FX ? window.FX.floodLevelMin(this.map) : this.map.stats.terrMax + HH.flood.baseRise,
          levelMax: window.FX ? window.FX.floodLevelMax(this.map) : this.map.stats.terrMax + HH.flood.maxRise
        };
        this.hazards.push(h);
        this.log('预警：' + this.edgeName(edge) + '方向将有洪水（约 ' + warn.toFixed(1) + 's 后）');
      }
    }

    updateHazards(dt) {
      if (this.t >= this.nextHazardT && this.hazards.length === 0) this.spawnHazard();
      for (let k = this.hazards.length - 1; k >= 0; k--) {
        const h = this.hazards[k];
        h.age += dt;
        if (!h.active) {
          if (h.age >= h.warn) {
            h.active = true; h.age = 0;
            this.log(h.type === 'rain' ? ('降雨到达：' + h.region) : ('洪水开始从' + this.edgeName(h.edge) + '方向推进'));
          }
          continue;
        }
        h.left -= dt;
        if (h.type === 'rain') {
          const dps = h.dps * dt, r2 = h.r * h.r;
          for (const e of this.ents) {
            if (!e.alive || e.side !== 'cat') continue;         // 仅耄耋受伤, 大狗淋雨不掉血
            const dx = e.x - h.x, dz = e.z - h.z;
            if (dx * dx + dz * dz <= r2) this.damage(e, dps, null, '淋雨');
          }
        } else {
          h.depth = Math.min(h.maxDepth, h.depth + h.speed * dt);
          const pr = h.depth / h.maxDepth;
          // 水位始终 ≥ 最高地形 + baseRise → 水面前锋一推进就能被看见, 也与"淹没条带"的伤害判定一致
          h.level = h.levelMin + (h.levelMax - h.levelMin) * Math.min(1, pr);
          const dps = h.dps * dt;
          for (const e of this.ents) {
            if (!e.alive || e.side !== 'cat') continue;         // 大狗不受水伤
            if (this.map.edgeDist(e.x, e.z, h.edge) <= h.depth && e.y < h.level) {
              this.damage(e, dps, null, '洪水');
            }
          }
        }
        if (h.left <= 0) {
          this.hazards.splice(k, 1);
          this.nextHazardT = this.t + this.rf(CFG.hazard.interval[0], CFG.hazard.interval[1]);
          this.log(h.type === 'rain' ? '降雨结束' : '洪水退去');
        }
      }
    }

    // ---------------- 胜负 ----------------
    checkVictory() {
      if (this.over) return;
      const cats = this.aliveCats(), dogs = this.aliveDogs();
      this.catsAlive = cats; this.dogsAlive = dogs;
      if (this.playerSide === 'cat') {
        if (this.player && this.player.alive && cats === 1 && dogs === 0) this.finish(true, '你是唯一存活的耄耋，大狗全灭');
      } else {
        if (cats === 0) this.finish(true, '所有耄耋被清除');
      }
    }
    finish(win, reason) {
      if (this.over) return;
      this.over = { win, reason, t: this.t };
    }
  }

  window.Game = Game;
})();
