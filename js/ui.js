// ============================================================================
//  UI: 小地图 (道路/草地/建筑轮廓/玩家/下雨红圈/洪水方向) + HUD + 预警横幅
// ============================================================================
(function () {
  const CFG = window.CFG, KIND = window.KIND;

  const UI = {
    touchOn: false,

    // ---------------- 触屏控件: 左下摇杆 + 右下 攻击/哈气/跳/合并 ----------------
    // opts: { onMove(x,y) / onAction(name) }   x,y ∈ [-1,1] (y 向上 = 前进)
    buildControls(parent, opts) {
      opts = opts || {};
      const U = CFG.ui;
      const wrap = document.createElement('div');
      wrap.id = 'touchUI';
      wrap.innerHTML =
        '<div id="stick" class="stick"><div id="stickKnob" class="knob"></div></div>' +
        '<div id="touchBtns" class="touchBtns">' +
          '<div class="tbtn atk" data-act="attack">攻击</div>' +
          '<div class="tbtn spc" data-act="special">哈气</div>' +
          '<div class="tbtn jmp" data-act="jump">跳</div>' +
          '<div class="tbtn eat" data-act="eat">合并</div>' +
        '</div>';
      parent.appendChild(wrap);

      // ---- 摇杆 ----
      const stick = wrap.querySelector('#stick');
      const knob = wrap.querySelector('#stickKnob');
      const st = { active: false, id: -1 };
      const RADIUS = U.stickRadius || 58;
      function stickPos(e) {
        const r = stick.getBoundingClientRect();
        const R = (r.width / 2) || RADIUS;
        let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
        const d = Math.hypot(dx, dy);
        if (d > R) { dx = dx / d * R; dy = dy / d * R; }
        knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
        if (opts.onMove) opts.onMove(dx / R, -dy / R);
      }
      function stickEnd() {
        if (!st.active) return;
        st.active = false; st.id = -1;
        knob.style.transform = 'translate(0px,0px)';
        stick.classList.remove('active');
        if (opts.onMove) opts.onMove(0, 0);
      }
      stick.addEventListener('pointerdown', e => {
        st.active = true; st.id = e.pointerId;
        try { stick.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件无捕获 */ }
        stick.classList.add('active');
        stickPos(e);
        e.preventDefault();
      });
      window.addEventListener('pointermove', e => {
        if (!st.active) return;
        if (st.id !== -1 && e.pointerId !== undefined && e.pointerId !== st.id) return;
        stickPos(e);
      });
      window.addEventListener('pointerup', e => {
        if (st.active && (st.id === -1 || e.pointerId === undefined || e.pointerId === st.id)) stickEnd();
      });
      window.addEventListener('pointercancel', stickEnd);

      // ---- 四个按钮 ----
      wrap.querySelectorAll('.tbtn').forEach(btn => {
        const act = btn.getAttribute('data-act');
        btn.addEventListener('pointerdown', e => {
          btn.classList.add('down');
          if (opts.onAction) opts.onAction(act);
          e.preventDefault(); e.stopPropagation();
        });
        const up = () => btn.classList.remove('down');
        btn.addEventListener('pointerup', up);
        btn.addEventListener('pointerleave', up);
        btn.addEventListener('pointercancel', up);
      });

      this.controls = wrap;
      return wrap;
    },

    // 触屏 UI 只在移动端/触屏显示 (可用 URL ?touch=1|0 或 T 键切换)
    setTouchMode(on) {
      this.touchOn = !!on;
      if (document.body) document.body.classList.toggle('touchOn', this.touchOn);
      return this.touchOn;
    },

    init(map, game) {
      this.map = map; this.game = game;
      this.el = {
        banner: document.getElementById('banner'),
        mm: document.getElementById('minimap'),
        hpFill: document.getElementById('hpFill'),
        hpText: document.getElementById('hpText'),
        formText: document.getElementById('formText'),
        cdText: document.getElementById('cdText'),
        signals: document.getElementById('signals'),
        eatWrap: document.getElementById('eatWrap'),
        eatFill: document.getElementById('eatFill'),
        eatText: document.getElementById('eatText'),
        log: document.getElementById('log'),
        stats: document.getElementById('statsText')
      };
      const isMobile = window.innerWidth < 720;
      const px = isMobile ? CFG.ui.minimapPxMobile : CFG.ui.minimapPx;
      this.mmSize = px;
      this.el.mm.width = px; this.el.mm.height = px;
      this.mmCtx = this.el.mm.getContext('2d');
      this.buildBase();
      this.hudT = 0;
    },

    // 预渲染地形底图 (1 格 = 1 像素)
    buildBase() {
      const m = this.map, N = m.n;
      const c = document.createElement('canvas');
      c.width = c.height = N;
      const g = c.getContext('2d');
      const img = g.createImageData(N, N);
      const st = m.stats;
      const hMin = st.terrMin, hSpan = Math.max(0.5, st.terrMax - st.terrMin);
      const rnd = window.mulberry32(99);
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const id = j * N + i, kd = m.kind[id];
          const hm = (m.terrH[id] * m.grid - hMin) / hSpan;   // 0..1 高度
          let r, gg, b;
          const nz = 1 - rnd() * 0.08;
          switch (kd) {
            case KIND.ROAD: r = 150; gg = 150; b = 152; break;
            case KIND.FLOOR: r = 205; gg = 180; b = 130; break;
            case KIND.WALL: r = 104; gg = 72; b = 54; break;
            case KIND.DOOR: r = 236; gg = 205; b = 110; break;
            case KIND.BORDER: r = 120; gg = 128; b = 136; break;
            case KIND.INLET: r = 70; gg = 120; b = 170; break;
            default: { // 草地: 按高度渐变 (低处深绿, 高处浅绿)
              const s = 0.78 + 0.45 * hm;
              r = 96 * s; gg = 172 * s; b = 68 * s;
            }
          }
          const p = (j * N + i) * 4;
          img.data[p] = r * nz; img.data[p + 1] = gg * nz; img.data[p + 2] = b * nz; img.data[p + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      this.base = c;
    },

    w2m(x, z) {  // 世界 → 小地图像素
      const S = this.mmSize, H = this.map.half;
      return [(x + H) / (2 * H) * S, (z + H) / (2 * H) * S];
    },

    drawMinimap() {
      const g = this.game, c = this.mmCtx, S = this.mmSize, m = this.map;
      const k = S / m.sizeM;   // m → px
      c.imageSmoothingEnabled = false;
      c.clearRect(0, 0, S, S);
      c.drawImage(this.base, 0, 0, m.n, m.n, 0, 0, S, S);

      // ---- 灾害: 下雨红圈 / 洪水方向 ----
      for (const h of g.hazards) {
        const warn = !h.active;
        if (h.type === 'rain') {
          const [px, py] = this.w2m(h.x, h.z), pr = h.r * k;
          c.beginPath(); c.arc(px, py, pr, 0, Math.PI * 2);
          c.fillStyle = warn ? 'rgba(255,60,60,0.14)' : 'rgba(255,60,60,0.32)';
          c.fill();
          c.setLineDash(warn ? [3, 2] : []);
          c.lineWidth = warn ? 1.5 : 2.5;
          c.strokeStyle = '#ff2b2b';
          c.stroke();
          c.setLineDash([]);
        } else {
          const dpx = h.depth * k;
          c.fillStyle = 'rgba(60,130,230,0.45)';
          c.strokeStyle = '#ff2b2b'; c.lineWidth = warn ? 2 : 3;
          // 已推进的洪水条带
          if (h.edge === 'N') { c.fillRect(0, 0, S, dpx); }
          else if (h.edge === 'S') { c.fillRect(0, S - dpx, S, dpx); }
          else if (h.edge === 'W') { c.fillRect(0, 0, dpx, S); }
          else { c.fillRect(S - dpx, 0, dpx, S); }
          // 边界高亮 + 红箭头
          c.beginPath();
          const cx = S / 2, cy = S / 2, A = S * 0.22;
          if (h.edge === 'N') {
            c.moveTo(0, 1); c.lineTo(S, 1);
            c.moveTo(cx, 4); c.lineTo(cx - A * 0.5, 4 + A * 0.6); c.lineTo(cx + A * 0.5, 4 + A * 0.6); c.closePath();
          } else if (h.edge === 'S') {
            c.moveTo(0, S - 1); c.lineTo(S, S - 1);
            c.moveTo(cx, S - 4); c.lineTo(cx - A * 0.5, S - 4 - A * 0.6); c.lineTo(cx + A * 0.5, S - 4 - A * 0.6); c.closePath();
          } else if (h.edge === 'W') {
            c.moveTo(1, 0); c.lineTo(1, S);
            c.moveTo(4, cy); c.lineTo(4 + A * 0.6, cy - A * 0.5); c.lineTo(4 + A * 0.6, cy + A * 0.5); c.closePath();
          } else {
            c.moveTo(S - 1, 0); c.lineTo(S - 1, S);
            c.moveTo(S - 4, cy); c.lineTo(S - 4 - A * 0.6, cy - A * 0.5); c.lineTo(S - 4 - A * 0.6, cy + A * 0.5); c.closePath();
          }
          c.strokeStyle = '#ff2b2b';
          c.fillStyle = warn ? 'rgba(255,60,60,0.25)' : '#ff2b2b';
          c.stroke(); c.fill();
        }
      }

      // ---- 尸体 ----
      for (const co of g.corpses) {
        const [px, py] = this.w2m(co.x, co.z);
        c.fillStyle = co.side === 'cat' ? '#8a5a2b' : '#555a63';
        c.fillRect(px - 1, py - 1, 2, 2);
      }
      // ---- 攻击残影标记 (短暂, 命中为黄色) ----
      for (const f of (g.fx || [])) {
        const [ax, ay] = this.w2m(f.x, f.z);
        const fr = Math.max(2.5, f.r * k);
        const life = Math.max(0.001, f.expire - f.t);
        c.globalAlpha = Math.max(0, Math.min(1, (f.expire - g.t) / life));
        c.strokeStyle = f.hit ? '#ffd23f' : '#fff2a8';
        c.lineWidth = 1.5;
        c.beginPath(); c.arc(ax, ay, fr, 0, Math.PI * 2); c.stroke();
        c.globalAlpha = 1;
      }
      // ---- 角色 ----
      for (const e of g.ents) {
        if (!e.alive || e.isPlayer) continue;
        const [px, py] = this.w2m(e.x, e.z);
        if (e.side === 'dog') {
          c.fillStyle = '#1d2b6b';
          c.fillRect(px - 2, py - 2, 4, 4);
        } else {
          c.fillStyle = e.level >= 2 ? '#e04a1a' : (e.level === 1 ? '#e8842a' : '#f0b24a');
          c.fillRect(px - 1.5, py - 1.5, 3, 3);
        }
      }
      // ---- 气味/求援指示线 ----
      const p = g.player;
      if (p && p.alive) {
        for (const s of g.signals) {
          const [ax, ay] = this.w2m(p.x, p.z), [bx, by] = this.w2m(s.x, s.z);
          c.strokeStyle = s.type === 'assist' ? '#c06bff' : (s.type === 'eatScent' ? '#38d6e0' : '#ffe14d');
          c.lineWidth = 1.5;
          c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
        }
        const [px, py] = this.w2m(p.x, p.z);
        c.fillStyle = '#111'; c.fillRect(px - 4, py - 4, 8, 8);
        c.fillStyle = p.side === 'dog' ? '#7fd4ff' : '#fff45a';
        c.fillRect(px - 3, py - 3, 6, 6);
      }
      // 边框
      c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 2;
      c.strokeRect(1, 1, S - 2, S - 2);
    },

    update(dt) {
      const g = this.game, p = g.player, el = this.el;
      this.hudT -= dt;
      if (this.hudT > 0) return;
      this.hudT = 0.08;

      this.drawMinimap();

      // ---- 顶部预警横幅 ----
      let btxt = '', bcls = 'hide';
      const h = g.hazards[0];
      if (h) {
        if (h.type === 'rain') {
          const [dx, dz] = [h.x - (p ? p.x : 0), h.z - (p ? p.z : 0)];
          const rel = p ? (g.compass(dx, dz) + '方 ' + Math.round(Math.hypot(dx, dz)) + 'm') : '';
          btxt = (h.active ? '🌧 正在下雨：' + h.region : '⚠ 预警：' + h.region + '将下雨') +
            '　' + (h.active ? '剩余 ' + h.left.toFixed(1) + 's' : (h.warn - h.age).toFixed(1) + 's 后到达') +
            '　（在你' + rel + '）';
        } else {
          btxt = (h.active ? '🌊 洪水推进：' + g.edgeName(h.edge) + '方向' : '⚠ 预警：' + g.edgeName(h.edge) + '方向将有洪水') +
            '　' + (h.active ? '剩余 ' + h.left.toFixed(1) + 's' : (h.warn - h.age).toFixed(1) + 's 后到达') +
            '（仅耄耋受伤）';
        }
        bcls = h.active ? 'danger active' : 'danger warn';
      }
      el.banner.className = bcls;
      el.banner.textContent = btxt;

      // ---- 状态 ----
      if (p) {
        const hr = Math.max(0, p.hp / p.maxHp);
        el.hpFill.style.width = (hr * 100).toFixed(1) + '%';
        el.hpFill.style.background = hr > 0.5 ? '#4dd44d' : (hr > 0.25 ? '#ffd23f' : '#e04a4a');
        el.hpText.textContent = 'HP ' + p.hp.toFixed(1) + ' / ' + p.maxHp;
        const lvName = p.side === 'cat' ? CFG.cat.levels[p.level] : '大狗';
        el.formText.textContent = (p.side === 'cat' ? '耄耋' : '大狗') + ' · ' + lvName +
          (p.side === 'cat' ? '（' + (p.level + 1) + '/3 形态）' : '') +
          '　攻' + p.atk.toFixed(1) + '　速' + p.speed.toFixed(2) + 'm/s' +
          '　跳' + p.jumpEff.toFixed(2) + 'm' + '　体积' + p.size.toFixed(2) + 'm' +
          (p.side === 'cat' && p.level < 2 ? '　经验 ' + p.exp.toFixed(2) + '/' + CFG.cat.expNeed : '');
        const cdAttack = Math.max(0, p.atkCD).toFixed(1);
        const cdSp = p.side === 'cat' ? Math.max(0, p.hissCD).toFixed(1) : Math.max(0, p.scentCD).toFixed(1);
        const acts = UI.touchOn
          ? ('攻击 ' + cdAttack + 's　' + (p.side === 'cat' ? '哈气 ' : '气味 ') + cdSp + 's')
          : ('左键/J 攻击 ' + cdAttack + 's　' + (p.side === 'cat' ? '右键/哈气 ' : '右键/气味 ') + cdSp + 's');
        el.cdText.textContent = acts;
        // 吃进度
        if (p.eatTarget) {
          el.eatWrap.style.display = 'block';
          const r = Math.min(1, p.eatTarget.progress / CFG.eat.dur);
          el.eatFill.style.width = (r * 100).toFixed(1) + '%';
          el.eatText.textContent = (p.side === 'cat' ? '合并同类项' : '大狗嚼') +
            ' ' + p.eatTarget.progress.toFixed(1) + ' / ' + CFG.eat.dur + 's（不能动，被哈气退 1s）';
        } else el.eatWrap.style.display = 'none';
      }

      // ---- 右侧信号 (气味搜索 / 交战求援 / 吃的气味提示 分开显示) ----
      const lines = [];
      const s1 = g.newestSignal('scent');
      if (s1) lines.push('<div class="sig scent">🔍 气味搜索：' + g.compass(s1.dx, s1.dz) + '方 ' + Math.round(s1.dist) + 'm</div>');
      const s2 = g.newestSignal('assist');
      if (s2) lines.push('<div class="sig assist">⚔ 交战求援：' + g.compass(s2.dx, s2.dz) + '方 ' + Math.round(s2.dist) + 'm</div>');
      const s3 = g.newestSignal('eatScent');
      if (s3) lines.push('<div class="sig eat">👃 气味提示：' + g.compass(s3.dx, s3.dz) + '方 ' + Math.round(s3.dist) + 'm 有东西在吃</div>');
      el.signals.innerHTML = lines.join('');

      // ---- 日志 ----
      const logs = g.logs.slice(-CFG.ui.logMax).reverse();
      el.log.innerHTML = logs.map(l => '<div class="logline">' + l.text + '</div>').join('');

      // ---- 存活统计 ----
      el.stats.textContent = '耄耋 ' + g.aliveCats() + '　大狗 ' + g.aliveDogs() + '　时间 ' + g.t.toFixed(0) + 's';
    }
  };

  window.UI = UI;
})();
