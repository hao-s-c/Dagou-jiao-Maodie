// ============================================================================
//  随机地图生成 (Minecraft 方块风, 0.5m 方格)
//  地形高度以"格"为单位 (1 格 = grid 米), 相邻格高差 ≤ 1 格 (0.5m) → 不出现陡坎
//  硬约束: 无浮空方块 / 地形有明显起伏(丘陵+缓坡走廊) / 建筑·道路·围墙落地连续
// ============================================================================
(function () {
  const KIND = window.KIND = {
    GRASS: 0, ROAD: 1, FLOOR: 2, WALL: 3, DOOR: 4, BORDER: 5, INLET: 6
  };
  // 建筑内部结构件 (只加碰撞层 propH, 不改 kind/floorH/roofH)
  const PROP = window.PROP = {
    NONE: 0,
    CRATE: 1,      // 箱子: 0.5m 高, 可跨上去 (不阻挡行走)
    PILLAR: 2,     // 柱子: 落地到屋顶, 阻挡
    PARTITION: 3   // 隔断墙: 落地到屋顶, 阻挡 (留开口)
  };

  window.mulberry32 = function (a) {
    a = a >>> 0 || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // 值噪声 (0..1), 光滑插值
  function makeNoise(rnd) {
    const perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const k = Math.floor(rnd() * (i + 1));
      const t = p[i]; p[i] = p[k]; p[k] = t;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const h = (i, j) => perm[(perm[i & 255] + (j & 255)) & 255] / 255;
    return function (x, z) {
      const xi = Math.floor(x), zi = Math.floor(z);
      const fx = x - xi, fz = z - zi;
      const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
      const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    };
  }

  class WorldMap {
    constructor(cfg, seed) {
      this.cfg = cfg;
      this.seed = (seed === null || seed === undefined || seed === '') ?
        Math.floor(Math.random() * 1e9) : (seed >>> 0);
      this.grid = cfg.grid;
      this.buildings = [];
      this.build();
    }

    idx(i, j) { return j * this.n + i; }
    cellX(i) { return -this.half + (i + 0.5) * this.grid; }
    cellZ(j) { return -this.half + (j + 0.5) * this.grid; }
    iOf(x) { return Math.floor((x + this.half) / this.grid); }
    jOf(z) { return Math.floor((z + this.half) / this.grid); }
    inside(i, j) { return i >= 0 && j >= 0 && i < this.n && j < this.n; }

    // 物理用: 某格对实体而言的可站立面 (m)
    //  - 屋顶: 站在上方时按屋顶高度
    //  - 结构件 propH: 高出地面 > stepUp 的 (柱子/隔断) 直接挡住; 箱子(0.5m) 可跨上去
    floorOf(i, j, feetY) {
      if (!this.inside(i, j)) return Infinity;
      const id = j * this.n + i, g = this.grid;
      let h = this.floorH[id];
      const rh = this.roofH[id];
      if (rh && this.kind[id] === KIND.FLOOR && feetY >= rh * g - 0.35) h = rh;  // 站到屋顶上
      const ph = this.propH[id];
      if (ph) {
        const top = ph * g;
        if (feetY >= top - window.CFG.phys.stepUp - 1e-6) { if (top > h) h = top; }
        else return Infinity;                 // 柱子/隔断 → 阻挡
      }
      return h * g;
    }
    // 忽略结构件的可站立面 (实体被卡在柱子格内时的兜底)
    floorOfRaw(i, j, feetY) {
      if (!this.inside(i, j)) return Infinity;
      const id = j * this.n + i, g = this.grid;
      let h = this.floorH[id];
      const rh = this.roofH[id];
      if (rh && this.kind[id] === KIND.FLOOR && feetY >= rh * g - 0.35) h = rh;
      return h * g;
    }
    // 地形/地表高度 (m)
    groundY(x, z) { return this.floorOf(this.iOf(x), this.jOf(z), 1e9); }

    build() {
      const cfg = this.cfg, g = this.grid, rnd = mulberry32(this.seed);
      const step2m = g * 4;
      const raw = cfg.sizeMin + rnd() * (cfg.sizeMax - cfg.sizeMin);
      const sizeM = Math.max(step2m, Math.round(raw / step2m) * step2m);
      const N = this.n = Math.round(sizeM / g);
      this.sizeM = N * g;
      this.half = this.sizeM / 2;

      const n2 = N * N;
      this.terrH = new Uint16Array(n2);   // 地表高度(格)
      this.floorH = new Uint16Array(n2);  // 可站立面高度(格)
      this.roofH = new Uint16Array(n2);   // 屋顶/顶部渲染高度(格), 0=无
      this.propH = new Uint16Array(n2);   // 结构件顶面高度(格), 0=无
      this.prop = new Uint8Array(n2);     // PROP 类型
      this.kind = new Uint8Array(n2);
      this.fixed = new Uint8Array(n2);    // 1 = 高度不被平滑修改 (道路/建筑)

      // ---- 1. 地形: 三倍频噪声 → 明显丘陵 ----
      this.noise = makeNoise(rnd);
      const w = cfg.octaves, S = cfg.hillScale;
      const ox = rnd() * 100, oz = rnd() * 100;
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const x = this.cellX(i), z = this.cellZ(j);
          const v = w[0] * this.noise(x / S + ox, z / S + oz) +
                    w[1] * this.noise(x / (S / 2.6) + ox * 1.7, z / (S / 2.6) + oz * 1.7) +
                    w[2] * this.noise(x / (S / 6) + ox * 2.3, z / (S / 6) + oz * 2.3);
          const hm = cfg.minTerraceMeters + cfg.hillAmp * v;
          this.terrH[j * N + i] = Math.max(2, Math.round(hm / g));
        }
      }
      this.rampInfo = this.carveRamp(rnd);
      for (let k = 0; k < n2; k++) this.floorH[k] = this.terrH[k];

      // ---- 2. 道路 (十字, 尽量平) ----
      const margin = cfg.roadMargins;
      const rw = () => cfg.roadWidthCells[0] +
        Math.floor(rnd() * (cfg.roadWidthCells[1] - cfg.roadWidthCells[0] + 1));
      const w1 = rw(), w2 = rw();
      const jc = Math.round(N * (0.32 + rnd() * 0.36));  // 东西向主路
      const ic = Math.round(N * (0.32 + rnd() * 0.36));  // 南北向主路
      this.roadJ = jc; this.roadI = ic; this.roadW = [w1, w2];
      const roadBase = this.terrH[jc * N + ic];
      this.roadBase = roadBase;
      const halfW1 = Math.floor(w1 / 2), halfW2 = Math.floor(w2 / 2);
      for (let i = margin; i < N - margin; i++) {
        for (let j = jc - halfW1; j <= jc + halfW1; j++) {
          if (!this.inside(i, j)) continue;
          const id = j * N + i;
          this.terrH[id] = roadBase; this.kind[id] = KIND.ROAD; this.fixed[id] = 1;
        }
      }
      for (let j = margin; j < N - margin; j++) {
        for (let i = ic - halfW2; i <= ic + halfW2; i++) {
          if (!this.inside(i, j)) continue;
          const id = j * N + i;
          this.terrH[id] = roadBase; this.kind[id] = KIND.ROAD; this.fixed[id] = 1;
        }
      }
      this.roadRects = [
        { i0: margin, i1: N - margin, j0: jc - halfW1, j1: jc + halfW1 },
        { i0: ic - halfW2, i1: ic + halfW2, j0: margin, j1: N - margin }
      ];
      this.projectTerrain();     // 相邻高差 ≤ 1 格 + 道路/建筑落地夹逼

      // ---- 3. 建筑 (道路两侧) ----
      const bSize = cfg.buildingSize;
      const rb = () => bSize[0] + Math.floor(rnd() * (bSize[1] - bSize[0] + 1));
      const gapR = cfg.buildingGap;
      const rgap = () => gapR[0] + Math.floor(rnd() * (gapR[1] - gapR[0] + 1));
      let i = margin + 2;
      while (i < N - margin - bSize[0] - 2) {
        const bw = rb(), bd = rb();
        this.tryBuilding(i, jc - halfW1 - 1 - bd, bw, bd, 'S'); // 路北侧, 门朝南(+Z)
        this.tryBuilding(i, jc + halfW1 + 2, bw, bd, 'N');       // 路南侧, 门朝北(-Z)
        i += bw + rgap();
      }
      let j = margin + 2;
      while (j < N - margin - bSize[0] - 2) {
        const bw = rb(), bd = rb();
        this.tryBuilding(ic - halfW2 - 1 - bw, j, bw, bd, 'E'); // 路西侧, 门朝东(+X)
        this.tryBuilding(ic + halfW2 + 2, j, bw, bd, 'W');       // 路东侧, 门朝西(-X)
        j += bd + rgap();
      }
      this.projectTerrain();

      // ---- 4. 边界围墙 (落地连续) + 洪水入口 ----
      let maxTerr = 0;
      for (let k = 0; k < n2; k++) if (this.terrH[k] > maxTerr) maxTerr = this.terrH[k];
      this.maxTerr = maxTerr;
      const edges = ['N', 'S', 'W', 'E'];
      const chosen = [];
      while (chosen.length < 2) {
        const e = edges[Math.floor(rnd() * 4)];
        if (chosen.indexOf(e) < 0) chosen.push(e);
      }
      const inlLen = Math.round(N * 0.22);
      this.inlets = chosen.map(e => ({
        edge: e, a: Math.round(N * (0.2 + rnd() * 0.4)), len: inlLen
      }));
      const inInlet = (ii, jj) => {
        for (const it of this.inlets) {
          if (it.edge === 'N' && jj === 0 && ii >= it.a && ii < it.a + it.len) return true;
          if (it.edge === 'S' && jj === N - 1 && ii >= it.a && ii < it.a + it.len) return true;
          if (it.edge === 'W' && ii === 0 && jj >= it.a && jj < it.a + it.len) return true;
          if (it.edge === 'E' && ii === N - 1 && jj >= it.a && jj < it.a + it.len) return true;
        }
        return false;
      };
      for (let jj = 0; jj < N; jj++) {
        for (let ii = 0; ii < N; ii++) {
          if (ii === 0 || jj === 0 || ii === N - 1 || jj === N - 1) {
            const id = jj * N + ii;
            const inlet = inInlet(ii, jj);
            this.kind[id] = inlet ? KIND.INLET : KIND.BORDER;
            this.floorH[id] = this.terrH[id] + cfg.borderHeightSteps;
            this.roofH[id] = 0;
          }
        }
      }
      this.projectTerrain();
      for (let jj = 0; jj < N; jj++) {
        for (let ii = 0; ii < N; ii++) {
          if (ii === 0 || jj === 0 || ii === N - 1 || jj === N - 1) {
            const id = jj * N + ii;
            this.floorH[id] = this.terrH[id] + cfg.borderHeightSteps;
          }
        }
      }

      // ---- 5. 出生点 ----
      this.spawnPoints = [];
      for (let jj = 2; jj < N - 2; jj++) {
        for (let ii = 2; ii < N - 2; ii++) {
          const id = jj * N + ii;
          const k = this.kind[id];
          if ((k === KIND.GRASS || k === KIND.ROAD) && this.floorH[id] === this.terrH[id]) {
            this.spawnPoints.push(ii, jj);
          }
        }
      }
      this.centerSpawn = { x: this.cellX(ic), z: this.cellZ(jc) };
      this.stats = this.computeStats();
      return this;
    }

    // ---- 缓坡走廊: 高处小丘 → 低处洼地, 直连一条缓坡 (让地形有可读性) ----
    carveRamp(rnd) {
      const N = this.n, t = this.terrH, f = this.fixed, R = this.cfg.ramp;
      const m = Math.max(6, Math.round(N * 0.06));
      // 1) 全图最高点 (排除边缘)
      let hiH = -1, hiI = 0, hiJ = 0;
      for (let j = m; j < N - m; j++) {
        for (let i = m; i < N - m; i++) {
          const h = t[j * N + i];
          if (h > hiH) { hiH = h; hiI = i; hiJ = j; }
        }
      }
      // 2) 距离足够远的低点
      const minD = R.minLen;
      let loH = 1e9, loI = 0, loJ = 0, found = false;
      for (let j = m; j < N - m; j++) {
        for (let i = m; i < N - m; i++) {
          if (Math.hypot(i - hiI, j - hiJ) < minD) continue;   // 欧氏距离 → 走廊实际长度 ≥ minLen
          const h = t[j * N + i];
          if (h < loH) { loH = h; loI = i; loJ = j; found = true; }
        }
      }
      if (!found) { loI = N - 1 - hiI; loJ = N - 1 - hiJ; loH = t[loJ * N + loI]; }

      // 3) 小丘: 以最高点为心的锥体 (坡度 1 格/格 = 0.5m/0.5m, 天然满足约束)
      const kr = R.knollRadius, kTop = hiH + R.knollLift;
      for (let j = Math.max(0, hiJ - kr); j <= Math.min(N - 1, hiJ + kr); j++) {
        for (let i = Math.max(0, hiI - kr); i <= Math.min(N - 1, hiI + kr); i++) {
          const id = j * N + i;
          if (f[id]) continue;
          const d = Math.round(Math.hypot(i - hiI, j - hiJ));
          t[id] = Math.max(t[id], kTop - d);
        }
      }
      // 4) 洼地: 以最低点为心的倒锥
      const br = R.knollRadius, bBot = Math.max(2, loH - R.basinLift);
      for (let j = Math.max(0, loJ - br); j <= Math.min(N - 1, loJ + br); j++) {
        for (let i = Math.max(0, loI - br); i <= Math.min(N - 1, loI + br); i++) {
          const id = j * N + i;
          if (f[id]) continue;
          const d = Math.round(Math.hypot(i - loI, j - loJ));
          t[id] = Math.min(t[id], bBot + d);
        }
      }
      // 5) 走廊: 小丘顶 → 洼地底 线性插值, 边缘与原地形平滑混合
      const len = Math.hypot(loI - hiI, loJ - hiJ);
      const steps = Math.ceil(len * 2);
      const hw = R.width;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const pi = hiI + (loI - hiI) * u, pj = hiJ + (loJ - hiJ) * u;
        const target = kTop + (bBot - kTop) * u;
        const ci = Math.round(pi), cj = Math.round(pj);
        for (let j = cj - hw; j <= cj + hw; j++) {
          for (let i = ci - hw; i <= ci + hw; i++) {
            if (!this.inside(i, j)) continue;
            const id = j * N + i;
            if (f[id]) continue;                     // 道路/建筑不动
            const d = Math.hypot(i - pi, j - pj);
            if (d > hw) continue;
            const wt = 1 - (d / hw) * (d / hw);      // 中心 1 → 边缘 0
            const cur = t[id];
            t[id] = Math.max(2, Math.round(cur * (1 - wt) + target * wt));
          }
        }
      }
      return {
        from: { i: hiI, j: hiJ, h: kTop },
        to: { i: loI, j: loJ, h: bBot },
        lenCells: Math.round(len),
        dropMeters: (kTop - bBot) * this.grid
      };
    }

    // ---- 高度场投影 ----
    //  1) BFS 距离场 (到最近的道路/建筑固定格) → 夹逼到 [base-d, base+d]  (±d 保证落地可衔接)
    //  2) 两遍腐蚀 (曼哈顿距离变换) → 结果 1-Lipschitz: 任意相邻格高差 ≤ 1 格 (0.5m)
    //     且固定格保持原高, 不会低于 base-d (即不会在路/建筑旁形成深坑)
    projectTerrain() {
      const N = this.n, t = this.terrH, f = this.fixed, base = this.roadBase;
      const n2 = N * N, INF = 1 << 20;
      const dist = new Int32Array(n2).fill(INF);
      const q = new Int32Array(n2);
      let qs = 0, qe = 0;
      for (let k = 0; k < n2; k++) if (f[k]) { dist[k] = 0; q[qe++] = k; }
      while (qs < qe) {
        const id = q[qs++], i = id % N, j = (id - i) / N, d = dist[id] + 1;
        if (i > 0 && dist[id - 1] > d) { dist[id - 1] = d; q[qe++] = id - 1; }
        if (i < N - 1 && dist[id + 1] > d) { dist[id + 1] = d; q[qe++] = id + 1; }
        if (j > 0 && dist[id - N] > d) { dist[id - N] = d; q[qe++] = id - N; }
        if (j < N - 1 && dist[id + N] > d) { dist[id + N] = d; q[qe++] = id + N; }
      }
      for (let k = 0; k < n2; k++) {
        if (f[k]) { t[k] = base; continue; }
        const d = dist[k];
        if (d === INF) continue;
        let h = t[k];
        const lo = base - d, hi = base + d;
        if (h < lo) h = lo;
        if (h > hi) h = hi;
        if (h < 2) h = 2;
        t[k] = h;
      }
      // 前向 + 后向腐蚀 (步长 = maxStepCells)
      // v2: 走路不再自动爬台阶 → 地形允许 1~3 格陡坎/高台, 因此这里放宽到 3 格
      const K = Math.max(1, this.cfg.maxStepCells || 3);
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const id = j * N + i;
          if (f[id]) continue;
          let v = t[id];
          if (i > 0 && t[id - 1] + K < v) v = t[id - 1] + K;
          if (j > 0 && t[id - N] + K < v) v = t[id - N] + K;
          t[id] = v;
        }
      }
      for (let j = N - 1; j >= 0; j--) {
        for (let i = N - 1; i >= 0; i--) {
          const id = j * N + i;
          if (f[id]) continue;
          let v = t[id];
          if (i < N - 1 && t[id + 1] + K < v) v = t[id + 1] + K;
          if (j < N - 1 && t[id + N] + K < v) v = t[id + N] + K;
          t[id] = v;
        }
      }
      // 缓坡走廊: 强制 1 格坡度 → 给"跳不上 3 格陡坎"的角色留一条可绕行的坡道
      this.smoothRamp();
      for (let k = 0; k < n2; k++) {
        const kd = this.kind[k];
        if (kd === KIND.GRASS || kd === KIND.ROAD) this.floorH[k] = t[k];
      }
    }

    // 缓坡走廊 1-Lipschitz 平滑 (只降不升, 不动道路/建筑)
    smoothRamp() {
      const info = this.rampInfo;
      if (!info) return;
      const N = this.n, t = this.terrH, f = this.fixed;
      const w = this.cfg.ramp.smoothWidth;
      const mask = new Uint8Array(N * N);
      const steps = Math.ceil(info.lenCells * 2);
      for (let s2 = 0; s2 <= steps; s2++) {
        const u = s2 / steps;
        const pi = info.from.i + (info.to.i - info.from.i) * u;
        const pj = info.from.j + (info.to.j - info.from.j) * u;
        for (let j = Math.floor(pj - w); j <= Math.ceil(pj + w); j++) {
          for (let i = Math.floor(pi - w); i <= Math.ceil(pi + w); i++) {
            if (!this.inside(i, j)) continue;
            if (Math.hypot(i - pi, j - pj) > w) continue;
            mask[j * N + i] = 1;
          }
        }
      }
      for (let pass = 0; pass < 60; pass++) {
        let changed = 0;
        for (let j = 0; j < N; j++) {
          for (let i = 0; i < N; i++) {
            const id = j * N + i;
            if (!mask[id] || f[id]) continue;
            let v = t[id];
            if (i > 0 && t[id - 1] + 1 < v) v = t[id - 1] + 1;
            if (i < N - 1 && t[id + 1] + 1 < v) v = t[id + 1] + 1;
            if (j > 0 && t[id - N] + 1 < v) v = t[id - N] + 1;
            if (j < N - 1 && t[id + N] + 1 < v) v = t[id + N] + 1;
            if (v < 2) v = 2;
            if (v !== t[id]) { t[id] = v; changed++; }
          }
        }
        if (!changed) break;
      }
    }

    tryBuilding(i0, j0, w, d, doorEdge) {
      const N = this.n, cfg = this.cfg;
      if (i0 < 3 || j0 < 3 || i0 + w > N - 3 || j0 + d > N - 3) return false;
      if (w < 8 || d < 8) return false;
      for (let j = j0; j < j0 + d; j++) {
        for (let i = i0; i < i0 + w; i++) {
          const id = j * N + i;
          if (this.kind[id] !== KIND.GRASS || this.fixed[id]) return false;
        }
      }
      const base = this.roadBase;
      const wallTop = base + cfg.wallHeightSteps + 1;   // 墙顶(含屋顶块)
      const doorH = cfg.doorHeightSteps;
      const dw = cfg.doorWidthCells;
      let di, dj;
      if (doorEdge === 'S' || doorEdge === 'N') {
        di = i0 + 1 + Math.floor(this.rngAt(i0, j0) * Math.max(1, w - dw - 1));
        if (di < i0 + 1) di = i0 + 1;
        if (di + dw > i0 + w - 1) di = i0 + w - 1 - dw;
        dj = (doorEdge === 'S') ? j0 + d - 1 : j0;
      } else {
        dj = j0 + 1 + Math.floor(this.rngAt(j0, i0) * Math.max(1, d - dw - 1));
        if (dj < j0 + 1) dj = j0 + 1;
        if (dj + dw > j0 + d - 1) dj = j0 + d - 1 - dw;
        di = (doorEdge === 'E') ? i0 + w - 1 : i0;
      }
      for (let j = j0; j < j0 + d; j++) {
        for (let i = i0; i < i0 + w; i++) {
          const id = j * N + i;
          this.terrH[id] = base; this.fixed[id] = 1;
          const edge = (i === i0 || i === i0 + w - 1 || j === j0 || j === j0 + d - 1);
          if (edge) {
            let isDoor = false;
            if (doorEdge === 'S' || doorEdge === 'N') {
              if (j === dj && i >= di && i < di + dw) isDoor = true;
            } else {
              if (i === di && j >= dj && j < dj + dw) isDoor = true;
            }
            if (isDoor) {
              this.kind[id] = KIND.DOOR; this.floorH[id] = base; this.roofH[id] = wallTop;
            } else {
              this.kind[id] = KIND.WALL; this.floorH[id] = wallTop; this.roofH[id] = 0;
            }
          } else {
            this.kind[id] = KIND.FLOOR; this.floorH[id] = base; this.roofH[id] = wallTop;
          }
        }
      }
      const b = { i0, j0, w, d, base, wallTop, doorEdge, di, dj, dw, props: 0 };
      this.addProps(b);
      this.buildings.push(b);
      return true;
    }

    // ---- 建筑内部结构件: 隔断墙 (带开口) + 柱子 + 箱子 ----
    // 只写 propH/prop, 不改 kind/floorH/roofH → 原有"内部地面可站立/门洞可通行"约束不变
    addProps(b) {
      const N = this.n, cfg = this.cfg, P = cfg.props;
      const i1 = b.i0 + 1, i2 = b.i0 + b.w - 2, j1 = b.j0 + 1, j2 = b.j0 + b.d - 2;
      const rnd = (k) => this.rngAt(b.i0 * 7 + k, b.j0 * 13 + k);
      const setP = (i, j, type, topH) => {
        if (i < i1 || i > i2 || j < j1 || j > j2) return false;
        const id = j * N + i;
        if (this.kind[id] !== KIND.FLOOR || this.propH[id]) return false;
        this.propH[id] = topH; this.prop[id] = type; b.props++;
        return true;
      };
      // 门内 1~2 格保持通畅, 不放任何结构件
      const keepClear = (i, j) => {
        if (b.doorEdge === 'N' || b.doorEdge === 'S') {
          const inner = (b.doorEdge === 'N') ? b.j0 + 1 : b.j0 + b.d - 2;
          if (j === inner && i >= b.di && i < b.di + b.dw) return true;
          const inner2 = (b.doorEdge === 'N') ? b.j0 + 2 : b.j0 + b.d - 3;
          if (j === inner2 && i >= b.di && i < b.di + b.dw) return true;
        } else {
          const inner = (b.doorEdge === 'W') ? b.i0 + 1 : b.i0 + b.w - 2;
          if (i === inner && j >= b.dj && j < b.dj + b.dw) return true;
          const inner2 = (b.doorEdge === 'W') ? b.i0 + 2 : b.i0 + b.w - 3;
          if (i === inner2 && j >= b.dj && j < b.dj + b.dw) return true;
        }
        return false;
      };

      // 1) 隔断墙: 垂直于门洞方向, 留 partitionGap 格开口 (≥ 门洞宽度)
      if (rnd(1) < P.partitionChance) {
        const gap = Math.max(P.partitionGap, b.dw);
        if (b.doorEdge === 'N' || b.doorEdge === 'S') {
          // 竖向隔断 (固定 i)
          const ip = i1 + Math.floor((i2 - i1 + 1) / 2);
          const span = j2 - j1 + 1;
          if (span >= gap + 3) {
            const g0 = j1 + 1 + Math.floor(rnd(2) * Math.max(1, span - gap - 1));
            for (let j = j1; j <= j2; j++) {
              if (j >= g0 && j < g0 + gap) continue;
              if (keepClear(ip, j)) continue;
              setP(ip, j, PROP.PARTITION, b.wallTop);
            }
          }
        } else {
          const jp = j1 + Math.floor((j2 - j1 + 1) / 2);
          const span = i2 - i1 + 1;
          if (span >= gap + 3) {
            const g0 = i1 + 1 + Math.floor(rnd(3) * Math.max(1, span - gap - 1));
            for (let i = i1; i <= i2; i++) {
              if (i >= g0 && i < g0 + gap) continue;
              if (keepClear(i, jp)) continue;
              setP(i, jp, PROP.PARTITION, b.wallTop);
            }
          }
        }
      }
      // 2) 柱子 (4 根, 距墙 2 格)
      if (rnd(4) < P.pillarChance && (i2 - i1 + 1) >= 5 && (j2 - j1 + 1) >= 5) {
        for (const [pi, pj] of [[i1 + 1, j1 + 1], [i2 - 1, j1 + 1], [i1 + 1, j2 - 1], [i2 - 1, j2 - 1]]) {
          if (keepClear(pi, pj)) continue;
          setP(pi, pj, PROP.PILLAR, b.wallTop);
        }
      }
      // 3) 箱子 (1×1 格, 0.5m 高, 可跨上去)
      if (rnd(5) < P.crateChance) {
        const n = 1 + Math.floor(rnd(6) * P.crateMax);
        let placed = 0;
        for (let tries = 0; tries < 24 && placed < n; tries++) {
          const ci = i1 + Math.floor(rnd(10 + tries) * (i2 - i1 + 1));
          const cj = j1 + Math.floor(rnd(20 + tries) * (j2 - j1 + 1));
          if (keepClear(ci, cj)) continue;
          if (setP(ci, cj, PROP.CRATE, b.base + P.crateHeightCells)) placed++;
        }
      }
      // 兜底: 保证每个建筑至少 2 个结构件 (不是"空壳")
      for (let t = 0; t < 40 && b.props < 2; t++) {
        const ci = i1 + Math.floor(rnd(50 + t) * (i2 - i1 + 1));
        const cj = j1 + Math.floor(rnd(90 + t) * (j2 - j1 + 1));
        if (keepClear(ci, cj)) continue;
        setP(ci, cj, PROP.CRATE, b.base + P.crateHeightCells);
      }
      return b.props;
    }

    rngAt(a, b) { // 稳定伪随机 (同一建筑可复现)
      const s = Math.sin((a * 374761393 + b * 668265263 + this.seed) % 2147483647) * 43758.5453;
      return s - Math.floor(s);
    }

    computeStats() {
      const N = this.n, K = KIND;
      let hMin = 1e9, hMax = -1e9, grassMin = 1e9, grassMax = -1e9;
      const cnt = {};
      let props = 0, propTypes = { crate: 0, pillar: 0, partition: 0 };
      for (let k = 0; k < N * N; k++) {
        const kd = this.kind[k], H = this.terrH[k];
        cnt[kd] = (cnt[kd] || 0) + 1;
        if (this.prop[k]) {
          props++;
          if (this.prop[k] === PROP.CRATE) propTypes.crate++;
          else if (this.prop[k] === PROP.PILLAR) propTypes.pillar++;
          else propTypes.partition++;
        }
        if (kd === K.GRASS) {
          if (H < grassMin) grassMin = H;
          if (H > grassMax) grassMax = H;
        }
        if (H < hMin) hMin = H;
        if (H > hMax) hMax = H;
      }
      let maxStep = 0, rough = 0, cliff1 = 0, cliff2 = 0, cliff3 = 0;
      for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
        const id = j * N + i;
        const d1 = Math.abs(this.terrH[id] - this.terrH[id + 1]);
        const d2 = Math.abs(this.terrH[id] - this.terrH[id + N]);
        const d = Math.max(d1, d2);
        if (d > maxStep) maxStep = d;
        if (d1 || d2) rough++;
        if (d >= 2) cliff1++;          // ≥ 2 格 (1.0m) 陡坎/高台
        if (d >= 3) cliff2++;
        if (d >= 4) cliff3++;          // 不应出现 (> maxStepCells)
      }
      // 走廊实测: 端点落差 + 沿走廊中心线的最大相邻高差
      let rampInfo = this.rampInfo;
      if (rampInfo) {
        const A = rampInfo.from, B = rampInfo.to;
        const steps = Math.ceil(rampInfo.lenCells * 2);
        let prev = null, maxLineStep = 0;
        for (let s2 = 0; s2 <= steps; s2++) {
          const u = s2 / steps;
          const i = Math.round(A.i + (B.i - A.i) * u), j = Math.round(A.j + (B.j - A.j) * u);
          if (!this.inside(i, j)) continue;
          const h = this.terrH[j * N + i];
          if (prev !== null && Math.abs(h - prev) > maxLineStep) maxLineStep = Math.abs(h - prev);
          prev = h;
        }
        rampInfo = {
          from: A, to: B, lenCells: rampInfo.lenCells,
          dropCells: Math.abs(this.terrH[A.j * N + A.i] - this.terrH[B.j * N + B.i]),
          dropMeters: Math.abs(this.terrH[A.j * N + A.i] - this.terrH[B.j * N + B.i]) * this.grid,
          maxLineStepCells: maxLineStep
        };
        this.rampInfo = rampInfo;
      }
      return {
        n: N, grid: this.grid, sizeM: this.sizeM,
        terrMin: hMin * this.grid, terrMax: hMax * this.grid,
        grassRelief: (grassMax - grassMin) * this.grid,
        maxStepMeters: maxStep * this.grid,
        maxStepCells: maxStep,
        slopeCells: rough / (N * N),          // 有高差的格占比
        cliffCells: cliff1,                   // ≥2 格陡坎的格数
        cliff3Cells: cliff2,                  // ≥3 格陡坎的格数
        overStepCells: cliff3,                // 超过上限 (>3 格) 的格数 (应为 0)
        counts: cnt, buildings: this.buildings.length,
        props: props, propTypes: propTypes,
        ramp: this.rampInfo
      };
    }

    // 洪水方向: 到某边的距离 (m)
    edgeDist(x, z, edge) {
      switch (edge) {
        case 'N': return z + this.half;
        case 'S': return this.half - z;
        case 'W': return x + this.half;
        default: return this.half - x;
      }
    }
  }

  window.WorldMap = WorldMap;
})();
