// ============================================================================
//  主程序: 场景/方块实例化/相机/输入/主循环
// ============================================================================
(function () {
  const T = window.THREE, CFG = window.CFG, KIND = window.KIND;
  let renderer, scene, camera, map, game;
  let camYaw = 0, camPitch = CFG.cam.pitch, camDist = 3.2, topView = false;
  let running = false, dragging = false, lastX = 0, lastY = 0;
  let blockMesh, corpseMesh, rain, rainGeo, rainPos, water, floodEdge, ring, floodWarn, arrowPivot, arrowMesh;
  let entObjs = {}, dummy, tmpColor;
  let swingPool = [], swingIdx = 0;
  let fxRings = [], fxRingIdx = 0;          // 哈气黑色声波 / 气味搜索扩散环 对象池
  const stick = { x: 0, y: 0 };             // 触屏摇杆向量
  const RAIN_N = 460, CORPSE_CAP = 256;
  const keys = {};
  const pending = { jump: false, attack: false, eat: false, special: false };
  const input = { mx: 0, mz: 0, jump: false, attack: false, eat: false, special: false };

  // ---------------- Three 初始化 ----------------
  function initThree() {
    renderer = new T.WebGLRenderer({ canvas: document.getElementById('scene'), antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    scene = new T.Scene();
    scene.background = new T.Color(0x8fb6d9);
    scene.fog = new T.Fog(0x9dc0e0, 70, 300);
    camera = new T.PerspectiveCamera(CFG.cam.fov, window.innerWidth / window.innerHeight, 0.05, 700);
    camera.position.set(0, 8, 12);
    scene.add(new T.HemisphereLight(0xffffff, 0x6f7a63, 0.55));
    const dl = new T.DirectionalLight(0xffffff, 0.5);
    dl.position.set(60, 110, 40);
    scene.add(dl);
    scene.add(new T.AmbientLight(0xffffff, 0.12));
    dummy = new T.Object3D();
    tmpColor = new T.Color();

    // 雨 (点)
    rainPos = new Float32Array(RAIN_N * 3);
    rainGeo = new T.BufferGeometry();
    rainGeo.setAttribute('position', new T.BufferAttribute(rainPos, 3));
    rain = new T.Points(rainGeo, new T.PointsMaterial({
      color: 0xdff2ff, size: 0.12, transparent: true, opacity: 0.95, sizeAttenuation: true
    }));
    rain.frustumCulled = false; rain.visible = false;
    scene.add(rain);

    // 洪水水面 (半透明蓝色箱体: 覆盖已推进条带, 顶面 = 逻辑水位)
    water = new T.Mesh(new T.BoxGeometry(1, 1, 1), ASSETS.waterMat);
    water.visible = false; water.renderOrder = 2; scene.add(water);
    // 洪水前锋红色描边
    floodEdge = new T.Mesh(new T.BoxGeometry(1, 1, 1), ASSETS.waterEdgeMat);
    floodEdge.visible = false; floodEdge.renderOrder = 3; scene.add(floodEdge);

    // 下雨预警圈
    ring = new T.Mesh(new T.RingGeometry(1, 1.05, 72), new T.MeshBasicMaterial({
      color: 0xff2b2b, transparent: true, opacity: 0.8, side: T.DoubleSide
    }));
    ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring);

    // 洪水预警标记 (入口边界红色半透明带)
    floodWarn = new T.Mesh(new T.BoxGeometry(1, 1, 1), ASSETS.floodWarnMat);
    floodWarn.visible = false; scene.add(floodWarn);

    // 攻击残影扇形 (对象池, 半径由 CFG 攻击范围决定)
    const fan = new T.RingGeometry(CFG.fx.swingInner, 1, 18, 1,
      -Math.PI / 2 - CFG.fx.swingAngle / 2, CFG.fx.swingAngle);
    fan.rotateX(-Math.PI / 2);        // 平铺到地面, 扇形中心朝本地 +Z
    swingPool = [];
    for (let k = 0; k < CFG.fx.swingPool; k++) {
      const m = new T.Mesh(fan, new T.MeshBasicMaterial({
        color: 0xfff2a8, transparent: true, opacity: 0.85, depthWrite: false, side: T.DoubleSide
      }));
      m.visible = false; m.frustumCulled = false;
      m.userData.t = 0; m.userData.dur = CFG.fx.swingDur;
      scene.add(m);
      swingPool.push(m);
    }

    // 环形特效池: 哈气黑色声波 / 大狗气味搜索扩散环
    const ringGeo = new T.RingGeometry(0.52, 1, 30, 1);   // 较厚的环带, 黑色声波更明显
    ringGeo.rotateX(-Math.PI / 2);
    const RING_POOL = Math.max(CFG.fx.hissPool, CFG.fx.scentPool);
    fxRings = [];
    for (let k = 0; k < RING_POOL; k++) {
      const m = new T.Mesh(ringGeo, new T.MeshBasicMaterial({
        color: 0x000000, transparent: true, opacity: 0.8, depthWrite: false, side: T.DoubleSide
      }));
      m.visible = false; m.frustumCulled = false;
      m.userData.t = 0; m.userData.dur = 0.3; m.userData.kind = 'hiss';
      m.userData.x = 0; m.userData.z = 0; m.userData.yaw = 0;
      m.userData.r0 = 0.2; m.userData.r1 = 1;
      scene.add(m);
      fxRings.push(m);
    }

    // 方向箭头 (气味/求援)
    arrowMesh = new T.Mesh(new T.ConeGeometry(0.1, 0.32, 4),
      new T.MeshBasicMaterial({ color: 0xffe14d }));
    arrowMesh.geometry.rotateX(Math.PI / 2);
    arrowPivot = new T.Group();
    arrowPivot.add(arrowMesh);
    arrowPivot.visible = false;
    scene.add(arrowPivot);
  }

  // ---------------- 地图 → 方块实例 ----------------
  function buildBlocks() {
    const g = map.grid, N = map.n, K = KIND;
    const rnd = window.mulberry32(4321);
    const colLow = new T.Color(0x5c9c3d), colHigh = new T.Color(0x8ecb60);
    const C = { road: 0x9a9a9c, floor: 0xc9b184, wall: 0xd8cbb2, roof: 0x8f4a3a, border: 0x9aa3ab, inlet: 0x4f7fa8,
      crate: 0xb07a3c, pillar: 0x93a0ab, partition: 0xcbc0a8 };
    const hMin = map.stats.terrMin, hSpan = Math.max(0.5, map.stats.terrMax - map.stats.terrMin);
    const arr = [];
    const add = (cx, cz, level, hex, jit) => arr.push(cx, level * g - g / 2, cz, hex, jit);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const id = j * N + i, kd = map.kind[id];
        const cx = map.cellX(i), cz = map.cellZ(j);
        const tH = map.terrH[id], fH = map.floorH[id], rH = map.roofH[id];
        const jit = 0.92 + rnd() * 0.16;
        const hm = Math.max(0, Math.min(1, (tH * g - hMin) / hSpan));
        const grassHex = tmpColor.copy(colLow).lerp(colHigh, hm).getHex();
        switch (kd) {
          case K.ROAD: add(cx, cz, tH, C.road, jit); break;
          case K.FLOOR:
            add(cx, cz, fH, C.floor, jit);
            add(cx, cz, rH, C.roof, 0.92 + rnd() * 0.14);
            break;
          case K.DOOR:
            add(cx, cz, fH, C.floor, jit);
            for (let L = fH + CFG.map.doorHeightSteps + 1; L <= rH; L++) add(cx, cz, L, C.wall, jit * 0.97);
            break;
          case K.WALL:
            add(cx, cz, tH, grassHex, jit);
            for (let L = tH + 1; L <= fH; L++) add(cx, cz, L, C.wall, jit * (0.96 + rnd() * 0.06));
            break;
          case K.BORDER:
            add(cx, cz, tH, grassHex, jit);
            for (let L = tH + 1; L <= fH; L++) add(cx, cz, L, C.border, jit * 0.97);
            break;
          case K.INLET:
            add(cx, cz, tH, grassHex, jit);
            for (let L = tH + 1; L <= fH; L++) add(cx, cz, L, C.inlet, jit * 0.97);
            break;
          default: add(cx, cz, tH, grassHex, jit);
        }
        // 建筑内部结构件 (箱子/柱子/隔断): 从地面之上堆到 propH, 天然落地不悬空
        const pT = map.prop[id];
        if (pT) {
          const topH = map.propH[id];
          const hex = pT === 1 ? C.crate : (pT === 2 ? C.pillar : C.partition);
          for (let L = fH + 1; L <= topH; L++) {
            add(cx, cz, L, hex, (pT === 1 ? 0.82 : 0.9) + rnd() * 0.18);
          }
        }
      }
    }
    const total = arr.length / 5;
    const geo = new T.BoxGeometry(g, g, g);
    blockMesh = new T.InstancedMesh(geo, ASSETS.blockMat, total);
    const color = new T.Color();
    for (let k = 0; k < total; k++) {
      const o = k * 5;
      dummy.position.set(arr[o], arr[o + 1], arr[o + 2]);
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      blockMesh.setMatrixAt(k, dummy.matrix);
      color.setHex(arr[o + 3]).multiplyScalar(arr[o + 4]);
      blockMesh.setColorAt(k, color);
    }
    blockMesh.instanceMatrix.needsUpdate = true;
    if (blockMesh.instanceColor) blockMesh.instanceColor.needsUpdate = true;
    blockMesh.frustumCulled = false;
    scene.add(blockMesh);

    corpseMesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1),
      new T.MeshLambertMaterial({}), CORPSE_CAP);
    corpseMesh.frustumCulled = false;
    scene.add(corpseMesh);
    return total;
  }

  // ---------------- 场景同步 ----------------
  let animT = 0;
  function syncEntities() {
    for (const e of game.ents) {
      let o = entObjs[e.id];
      if (!o) {
        o = ASSETS.makeEntity(e.side, e.level);
        o._key = e.side + ':' + e.level;
        scene.add(o.root);
        scene.add(o.bars);          // 血条独立挂在场景上 (不随角色旋转 → 可 billboard)
        entObjs[e.id] = o;
      }
      const key = e.side + ':' + e.level;
      if (o._key !== key) { o.setSide(e.side, e.level); o._key = key; }
      if (Math.abs(o.size - e.size) > 1e-6) o.setSize(e.size);
      o.root.position.set(e.x, e.y, e.z);
      o.root.rotation.y = e.yaw;
      o.root.visible = e.alive;
      if (e.alive) {
        o.setHp(e.hp / e.maxHp);
        o.setEat(e.eatTarget ? e.eatTarget.progress / CFG.eat.dur : null);
        // v2 统一动作姿态: 命中红闪 / 前摇蓄力 / 哈气变暗 / 啃咬前倾 / 求援脉冲
        ASSETS.applyState(o, {
          hurt: e.hurtT > 0,
          wind: e.windup > 0
            ? 1 - e.windup / (e.side === 'dog' ? CFG.dog.atkWindup : CFG.cat.atkWindup) : 0,
          hiss: e.hissAnim > 0 ? e.hissAnim / CFG.fx.hissAnimDur : 0,
          bite: e.biteAnim > 0 ? e.biteAnim / CFG.fx.biteAnimDur : 0,
          assist: e.assistAnim > 0 ? e.assistAnim / CFG.fx.assistPulseDur : 0,
          t: animT, size: e.size
        });
      } else {
        o.bars.visible = false;
        ASSETS.applyState(o, { hurt: false, wind: 0, hiss: 0, bite: 0, assist: 0, t: 0, size: e.size });
      }
    }
  }

  // 血条 billboard: 每帧在相机更新之后调用 → 始终正对相机 (depthTest 关闭 → 不被墙体遮挡)
  function syncBars() {
    for (const e of game.ents) {
      const o = entObjs[e.id];
      if (!o) continue;
      if (!e.alive) { o.bars.visible = false; continue; }
      if (e.isPlayer && !CFG.fx.hpBarShowSelf) { o.bars.visible = false; continue; }
      ASSETS.billboard(o, e.x, e.y, e.z, camera.quaternion);
    }
  }

  function showError(err) {
    const d = document.getElementById('err');
    if (!d) return;
    d.style.display = 'block';
    d.textContent += '[ERR] ' + (err && err.message ? err.message : String(err)) + ' @' +
      ((err && err.stack) ? String(err.stack).split('\n').slice(1, 3).join(' | ') : '') + ' ';
  }

  function syncCorpses() {
    let k = 0;
    for (const c of game.corpses) {
      if (k >= CORPSE_CAP) break;
      const s = c.side === 'cat' ? 0.42 + c.level * 0.14 : 0.62;
      dummy.position.set(c.x, c.y + 0.06, c.z);
      dummy.rotation.set(0, c.id * 0.9, 0);
      dummy.scale.set(s, 0.14, s);
      dummy.updateMatrix();
      corpseMesh.setMatrixAt(k, dummy.matrix);
      tmpColor.setHex(c.side === 'cat' ? 0xb8763a : 0x6b7280);
      corpseMesh.setColorAt(k, tmpColor);
      k++;
    }
    for (let q = k; q < CORPSE_CAP; q++) {
      dummy.position.set(0, -999, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(0.001, 0.001, 0.001);
      dummy.updateMatrix();
      corpseMesh.setMatrixAt(q, dummy.matrix);
    }
    corpseMesh.instanceMatrix.needsUpdate = true;
    if (corpseMesh.instanceColor) corpseMesh.instanceColor.needsUpdate = true;
  }

  function updateHazardVisuals(dt) {
    // 雨
    let rainH = null, floodH = null, warnRain = null, warnFlood = null;
    for (const h of game.hazards) {
      if (h.type === 'rain') { if (h.active) rainH = h; else warnRain = h; }
      else { if (h.active) floodH = h; else warnFlood = h; }
    }
    if (rainH) {
      rain.visible = true;
      const baseY = map.groundY(rainH.x, rainH.z);
      for (let i = 0; i < RAIN_N; i++) {
        const o = i * 3;
        rainPos[o + 1] -= 12 * dt;
        if (rainPos[o + 1] < baseY - 0.5) {
          const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * rainH.r;
          rainPos[o] = rainH.x + Math.cos(a) * rr;
          rainPos[o + 2] = rainH.z + Math.sin(a) * rr;
          rainPos[o + 1] = baseY + 0.6 + Math.random() * 5.5;
        }
      }
      rainGeo.attributes.position.needsUpdate = true;
    } else rain.visible = false;

    // 洪水水面 (箱体覆盖已推进条带, 顶面 = 逻辑水位 h.level) + 红色前锋描边
    if (floodH) {
      const w = FX.floodWater(floodH, map);
      water.visible = w.visible;
      if (w.visible) { water.position.set(w.x, w.y, w.z); water.scale.set(w.sx, w.sy, w.sz); }
      const e2 = FX.floodEdge(floodH, map);
      floodEdge.visible = e2.visible;
      if (e2.visible) { floodEdge.position.set(e2.x, e2.y, e2.z); floodEdge.scale.set(e2.sx, e2.sy, e2.sz); }
    } else { water.visible = false; floodEdge.visible = false; }

    // 预警可视
    if (rainH || warnRain) {
      const h = rainH || warnRain;
      const rr = FX.rainRing(h, map);
      ring.visible = rr.visible;
      ring.scale.set(rr.r, rr.r, 1);
      ring.position.set(rr.x, rr.y, rr.z);
      ring.material.opacity = rainH ? 0.5 : 0.85;
    } else ring.visible = false;

    if (warnFlood) {
      const q2 = FX.floodWarn(warnFlood, map);
      floodWarn.visible = true;
      floodWarn.position.set(q2.x, q2.y, q2.z);
      floodWarn.scale.set(q2.sx, q2.sy, q2.sz);
    } else floodWarn.visible = false;

    // 方向箭头 (气味搜索/交战求援/气味提示)
    const p = game.player;
    if (p && p.alive) {
      let best = null;
      for (const s of game.signals) if (!best || s.t > best.t) best = s;
      if (best) {
        arrowPivot.visible = true;
        arrowPivot.position.set(p.x, p.y + p.size + 0.65, p.z);
        arrowPivot.rotation.y = Math.atan2(best.dx, best.dz);
        arrowMesh.material.color.setHex(best.type === 'assist' ? 0xc06bff :
          (best.type === 'eatScent' ? 0x38d6e0 : 0xffe14d));
      } else arrowPivot.visible = false;
    } else arrowPivot.visible = false;
  }

  // ---------------- 相机 ----------------
  function updateCamera(dt) {
    const p = game.player;
    if (!p) return;
    const pitch = topView ? CFG.cam.topPitch : camPitch;
    const dist = topView ? Math.max(9, p.size * 26, camDist) : camDist;
    const tx = p.x, ty = p.y + p.size * 0.85, tz = p.z;
    let cx = tx + Math.sin(camYaw) * Math.cos(pitch) * dist;
    let cy = ty + Math.sin(pitch) * dist;
    let cz = tz + Math.cos(camYaw) * Math.cos(pitch) * dist;
    const gy = map.groundY(cx, cz);
    if (isFinite(gy) && cy < gy + 0.35) cy = gy + 0.35;
    const k = 1 - Math.exp(-14 * dt);
    camera.position.lerp(new T.Vector3(cx, cy, cz), k);
    camera.lookAt(tx, ty, tz);
  }

  // ---------------- 输入 ----------------
  function bindInput() {
    const cv = document.getElementById('scene');
    window.addEventListener('keydown', e => {
      keys[e.code] = true;
      if (e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      const KB = CFG.keys;
      if (e.code === KB.jump) pending.jump = true;
      else if (e.code === KB.attack) pending.attack = true;
      else if (e.code === KB.eat) pending.eat = true;
      else if (e.code === KB.special) pending.special = true;
      else if (e.code === KB.topView) topView = !topView;
    });
    window.addEventListener('keyup', e => { keys[e.code] = false; });
    window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
    // ---- 鼠标: 左键=攻击 / 右键=哈气·气味搜索 / 左键按住拖动=转镜头 ----
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') {           // 触屏: 画布滑动转镜头 (摇杆在左下独立区域)
        dragging = true; lastX = e.clientX; lastY = e.clientY;
        e.preventDefault();
        return;
      }
      if (e.button === CFG.mouse.attack) {       // 左键: 攻击 (+ 可继续拖动转镜头)
        pending.attack = true;
        dragging = true; lastX = e.clientX; lastY = e.clientY;
      } else if (e.button === CFG.mouse.special) { // 右键: 哈气 / 气味搜索
        pending.special = true;
      } else {                                   // 中键等: 只转镜头
        dragging = true; lastX = e.clientX; lastY = e.clientY;
      }
      e.preventDefault();
    });
    window.addEventListener('pointerup', () => { dragging = false; });
    window.addEventListener('pointermove', e => {
      if (!dragging) return;
      camYaw -= (e.clientX - lastX) * CFG.mouse.dragYaw;
      camPitch = Math.max(0.12, Math.min(1.5, camPitch + (e.clientY - lastY) * CFG.mouse.dragPitch));
      lastX = e.clientX; lastY = e.clientY;
    });

    // ---- 触屏虚拟控件 (摇杆 + 4 按钮), 只在触屏/移动端显示 ----
    window.UI.buildControls(document.body, {
      onMove: (x, y) => { stick.x = x; stick.y = y; },
      onAction: (name) => { if (pending[name] !== undefined) pending[name] = true; }
    });
    const q = new URLSearchParams(location.search);
    const coarse = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
    const isTouch = q.get('touch') === '1' ? true :
      (q.get('touch') === '0' ? false : (coarse && (navigator.maxTouchPoints || 0) > 0));
    window.UI.setTouchMode(isTouch);
    window.addEventListener('keydown', e => {                 // T 键切换触屏控件显示
      if (e.code === 'KeyT') window.UI.setTouchMode(!window.UI.touchOn);
    });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      camDist = Math.max(CFG.cam.minDist, Math.min(CFG.cam.maxDist, camDist * (1 + e.deltaY * 0.0012)));
    }, { passive: false });
    window.addEventListener('resize', () => {
      renderer.setSize(window.innerWidth, window.innerHeight);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    });
  }

  function pollInput() {
    const ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x;
    const iz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + stick.y;
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);   // 相机朝向
    const rx = -fz, rz = fx;                                // 屏幕右
    let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
    const L = Math.hypot(dx, dz);
    if (L > 1) { dx /= L; dz /= L; }
    input.mx = dx; input.mz = dz;
    input.jump = pending.jump; input.attack = pending.attack;
    input.eat = pending.eat; input.special = pending.special;
    pending.jump = pending.attack = pending.eat = pending.special = false;
  }

  // ---------------- 演示/调试 (仅 URL 参数触发) ----------------
  let demoMode = null, demoFrame = 0;
  function applyDemo() {
    if (!demoMode || !game || !game.player || !game.player.alive) return;
    const pl = game.player;
    demoFrame++;
    if (demoMode === 'hiss') {                       // 演示哈气黑色声波
      if (demoFrame % 17 === 0) { pl.hissCD = 0; pending.special = true; }
      return;
    }
    if (demoMode === 'eat') {                        // 演示合并/啃咬动作
      if (!pl.eatTarget) {
        let best = null, bd = Infinity;
        for (const e of game.ents) {
          if (!e.alive || e === pl || e.side !== 'cat') continue;
          const d = Math.hypot(e.x - pl.x, e.z - pl.z);
          if (d < bd) { bd = d; best = e; }
        }
        if (best) {
          best.x = pl.x + Math.sin(pl.yaw) * 0.45;
          best.z = pl.z + Math.cos(pl.yaw) * 0.45;
          best.y = game.map.groundY(best.x, best.z);
          game.kill(best, 12);
          pending.eat = true;
        }
      }
      return;
    }
    if (demoMode === 'attack') {
      pl.atkCD = 0;                                 // 强制连击
      pending.attack = true;
      let best = null, bd = Infinity;
      for (const e of game.ents) {
        if (!e.alive || e === pl) continue;
        const d = Math.hypot(e.x - pl.x, e.z - pl.z);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) {                                   // 拉到攻击范围内 → 保证命中
        const R = pl.size * 0.5 + 0.1;
        best.x = pl.x + Math.sin(pl.yaw) * R;
        best.z = pl.z + Math.cos(pl.yaw) * R;
        best.y = game.map.groundY(best.x, best.z);
      }
    }
  }

  // ---------------- 哈气声波 / 气味搜索环 ----------------
  function spawnRing(ev) {
    if (!fxRings.length) return;
    const m = fxRings[fxRingIdx % fxRings.length];
    fxRingIdx++;
    m.userData.kind = ev.type;                 // 'hiss' | 'scent'
    m.userData.t = 0;
    m.userData.dur = Math.max(0.05, ev.expire - ev.t);
    m.userData.x = ev.x; m.userData.z = ev.z; m.userData.yaw = ev.yaw || 0;
    if (ev.type === 'hiss') {
      m.userData.r0 = ev.r * CFG.fx.hissWaveStart;
      m.userData.r1 = ev.r;
      m.material.color.setHex(CFG.fx.hissWaveColor !== undefined ? CFG.fx.hissWaveColor : 0x000000);
      m.material.opacity = 1.0;
      m.position.set(ev.x, ev.y + 0.35, ev.z);
    } else {
      m.userData.r0 = 0.4;
      m.userData.r1 = ev.r;
      m.material.color.setHex(0xbfe9ff);
      m.material.opacity = 0.55;
      m.position.set(ev.x, ev.y + 0.15, ev.z);
    }
    m.scale.set(m.userData.r0, 1, m.userData.r0);
    m.visible = true;
  }

  function updateFxRings(dt) {
    for (const m of fxRings) {
      if (!m.visible) continue;
      m.userData.t += dt;
      const k = m.userData.t / m.userData.dur;
      if (k >= 1) { m.visible = false; continue; }
      const r = m.userData.r0 + (m.userData.r1 - m.userData.r0) * k;
      m.scale.set(r, 1, r);
      if (m.userData.kind === 'hiss') {
        // 向前扩散: 声波中心随扩散前移
        const fwd = m.userData.r1 * 0.55 * k;
        m.position.x = m.userData.x + Math.sin(m.userData.yaw) * fwd;
        m.position.z = m.userData.z + Math.cos(m.userData.yaw) * fwd;
        m.material.opacity = 1.0 * (1 - k) * (1 - k) + 0.12 * (1 - k);   // 起始很黑, 之后快速淡出
      } else {
        m.material.opacity = 0.55 * (1 - k);
      }
    }
  }

  // ---------------- 攻击残影 ----------------
  function spawnSwing(f) {
    if (!swingPool.length) return;
    const m = swingPool[swingIdx % swingPool.length];
    swingIdx++;
    m.position.set(f.x, f.y + 0.05, f.z);
    m.rotation.y = f.yaw;
    m.scale.set(f.r, 1, f.r);
    m.material.color.setHex(f.hit ? 0xffd23f : 0xfff2a8);
    m.material.opacity = 0.85;
    m.userData.t = 0;
    m.userData.dur = CFG.fx.swingDur;
    m.userData.lastGrow = 1;
    m.visible = true;
  }

  function updateSwings(dt) {
    for (const m of swingPool) {
      if (!m.visible) continue;
      m.userData.t += dt;
      const k = m.userData.t / (m.userData.dur || CFG.fx.swingDur);
      if (k >= 1) { m.visible = false; continue; }
      m.material.opacity = 0.85 * (1 - k);
      const grow = 1 + 0.3 * k;
      m.scale.set(m.scale.x / (m.userData.lastGrow || 1) * grow, 1, m.scale.z / (m.userData.lastGrow || 1) * grow);
      m.userData.lastGrow = grow;
    }
  }

  // ---------------- 主循环 ----------------
  let lastT = 0, fpsAcc = 0, fpsN = 0, fpsShown = 0, shotMode = false;

  // 推进一帧 (游戏逻辑 + 场景同步), bench / shot / 正常 rAF 共用
  function stepFrame(dt) {
    animT += dt;
    applyDemo();
    pollInput();
    game.update(dt, input);
    for (const f of game.fx) {
      if (f.consumed) continue;
      f.consumed = true;
      if (f.type === 'swing') spawnSwing(f);
      else spawnRing(f);
    }
    syncEntities();
    syncCorpses();
    updateHazardVisuals(dt);
    updateSwings(dt);
    updateFxRings(dt);
    updateCamera(dt);
    syncBars();                       // 必须在 updateCamera 之后 → 血条与相机同帧对齐
    window.UI.update(dt);
  }
  function frame(now) {
    if (shotMode) return;             // 截图模式: 不再申请下一帧
    requestAnimationFrame(frame);
    if (!lastT) lastT = now;
    let dt = (now - lastT) / 1000;
    lastT = now;
    if (dt > 0.06) dt = 0.06;
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) {
      fpsShown = fpsN / fpsAcc;
      document.getElementById('fps').textContent = fpsShown.toFixed(0) + ' FPS';
      fpsAcc = 0; fpsN = 0;
    }
    if (running && game) {
      try {
        stepFrame(dt);
        if (game.over && !document.getElementById('over').dataset.shown) {
          showOver();
        }
      } catch (err) {
        showError(err);
        running = false;
      }
    }
    renderer.render(scene, camera);
  }

  function showOver() {
    const el = document.getElementById('over');
    el.dataset.shown = '1';
    el.classList.remove('hide');
    document.getElementById('overTitle').textContent = game.over.win ? '🏆 胜 利' : '💀 失 败';
    document.getElementById('overReason').textContent = game.over.reason +
      '　（存活 ' + game.t.toFixed(0) + 's，耄耋 ' + game.aliveCats() + ' · 大狗 ' + game.aliveDogs() + '）';
    running = false;
  }

  // 让相机从门洞方向看进房间 (演示/截图用)
  function spawnYawFor(b) {
    switch (b.doorEdge) {
      case 'N': return 0;              // 门在北墙(-Z) → 相机在房间南侧(+Z), 朝北看
      case 'S': return Math.PI;
      case 'W': return Math.PI / 2;
      default: return -Math.PI / 2;
    }
  }

  // ---------------- 启动 ----------------
  function startGame(side, seed) {
    map = new window.WorldMap(CFG.map, seed);
    CFG.map.seed = map.seed;
    const nBlocks = buildBlocks();
    game = new window.Game(map).init(side);
    const p = game.player;
    camDist = Math.max(1.8, Math.min(9, p.size * 11));
    camYaw = p.yaw;
    window.UI.init(map, game);
    game.log('方块实例 ' + nBlocks + ' 个（0.5m 方格）');
    // --- 调试/截图参数 (不影响正常游玩) ---
    const q0 = new URLSearchParams(location.search);
    if (q0.get('view') === 'top') topView = true;
    if (q0.get('dist')) camDist = parseFloat(q0.get('dist'));
    if (q0.get('pitch')) camPitch = parseFloat(q0.get('pitch'));
    demoMode = q0.get('demo');
    if (q0.get('goto') === 'cliff') {     // 站在最陡的坎下面, 相机正对高墙
      let best = null, bs = 0;
      const MG = 26;                          // 避开边界围墙, 找地图内部的自然陡坎
      for (let j = MG; j < map.n - MG; j++) {
        for (let i = MG; i < map.n - MG; i++) {
          const id = j * map.n + i;
          if (map.kind[id] !== KIND.GRASS) continue;
          for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nid = (j + d[1]) * map.n + (i + d[0]);
            if (map.kind[nid] !== KIND.GRASS) continue;
            const diff = map.floorH[nid] - map.floorH[id];
            if (diff > bs) {
              // 检查高侧是否连续 (真正的"高墙")
              const nid2 = (j + 2 * d[1]) * map.n + (i + 2 * d[0]);
              const cont = map.inside(i + 2 * d[0], j + 2 * d[1]) && map.floorH[nid2] >= map.floorH[nid];
              bs = diff * (cont ? 10 : 1);
              best = { i: i, j: j, diff: diff, d: d, cont: cont };
            }
          }
        }
      }
      if (best) {
        p.x = map.cellX(best.i); p.z = map.cellZ(best.j);
        p.y = map.floorH[best.j * map.n + best.i] * map.grid;
        camYaw = Math.atan2(-best.d[0], -best.d[1]);   // 相机站在低侧, 朝高墙看
        camera.position.set(p.x + Math.sin(camYaw) * 5, p.y + 3, p.z + Math.cos(camYaw) * 5);
      }
    }
    if (q0.get('drop')) {                 // 演示摔落: 把玩家抬高 N 格后自由落体
      p.y += parseFloat(q0.get('drop')) * map.grid;
      p.onGround = false; p.airMaxY = p.y; p.vy = 0;
    }
    if (q0.get('goto') === 'ramp' && map.rampInfo) {
      const A = map.rampInfo.from, B = map.rampInfo.to;
      p.x = map.cellX(A.i); p.z = map.cellZ(A.j); p.y = map.groundY(p.x, p.z);
      camYaw = Math.atan2(p.x - map.cellX(B.i), p.z - map.cellZ(B.j));   // 相机在丘顶后方, 朝洼地看
      camera.position.set(p.x + Math.sin(camYaw) * 6, p.y + 4, p.z + Math.cos(camYaw) * 6);
    }
    if (q0.get('goto') === 'bi') {       // 传送到指定建筑内部 (截图/调试)
      const bi = Math.abs(parseInt(q0.get('bi') || '0', 10)) % map.buildings.length;
      const b = map.buildings[bi];
      let spot = null;
      for (let j = b.j0 + 1; j < b.j0 + b.d - 1 && !spot; j++) {
        for (let i = b.i0 + 1; i < b.i0 + b.w - 1 && !spot; i++) {
          const id = j * map.n + i;
          if (map.kind[id] === KIND.FLOOR && !map.prop[id]) spot = { x: map.cellX(i), z: map.cellZ(j), i: i, j: j };
        }
      }
      if (spot) {
        p.x = spot.x; p.z = spot.z; p.y = map.groundY(p.x, p.z);
        camYaw = spawnYawFor(b);
        camera.position.set(p.x + Math.sin(camYaw) * 3, p.y + 2, p.z + Math.cos(camYaw) * 3);
      }
    }
    const hz = q0.get('hazard');
    if (hz === 'rain' || hz === 'flood') {
      const real = game.rng;
      game.rng = () => (hz === 'rain' ? 0.1 : 0.9);
      game.spawnHazard();
      game.rng = real;
      game.nextHazardT = 1e9;
      const hh = game.hazards[0];
      hh.warn = 999;
      if (q0.get('hzstate') === 'active') { hh.active = true; hh.age = 0; hh.warn = 0; }
      if (hh.type === 'flood' && q0.get('hzstate') === 'active') { hh.depth = map.sizeM * 0.2; }
    }
    const tp = q0.get('teleport');
    if (tp) {   // 测试用: 把玩家挪到归一化坐标 (x,z) ∈ [-1,1]
      const ab = tp.split(',');
      p.x = parseFloat(ab[0]) * map.half * 0.78;
      p.z = parseFloat(ab[1]) * map.half * 0.78;
      p.y = map.groundY(p.x, p.z);
      camera.position.set(p.x, p.y + 5, p.z + 5);
    }
    document.getElementById('start').classList.add('hide');
    running = true;
    console.log('[game] map', map.stats, 'blocks', nBlocks);
    return { map, game };
  }

  function restart(sameMap) {
    const q = new URLSearchParams();
    if (sameMap) q.set('seed', map.seed);
    q.set('side', game.playerSide);
    q.set('auto', '1');
    location.search = '?' + q.toString();
  }

  window.addEventListener('load', () => {
   try {
    ASSETS.init();      // 必须先于 initThree (水面/方块材质)
    initThree();
    bindInput();
    requestAnimationFrame(frame);

    const q = new URLSearchParams(location.search);
    const seedParam = q.get('seed');
    if (seedParam !== null && seedParam !== '') document.getElementById('seedInput').value = seedParam;

    document.getElementById('btnCat').onclick = () => {
      const v = document.getElementById('seedInput').value;
      startGame('cat', v === '' ? null : parseInt(v, 10));
    };
    document.getElementById('btnDog').onclick = () => {
      const v = document.getElementById('seedInput').value;
      startGame('dog', v === '' ? null : parseInt(v, 10));
    };
    document.getElementById('btnAgain').onclick = () => restart(true);
    document.getElementById('btnNew').onclick = () => restart(false);

    const side = q.get('side'), auto = q.get('auto');
    if (auto && (side === 'cat' || side === 'dog')) {
      startGame(side, (seedParam === null || seedParam === '') ? null : parseInt(seedParam, 10));
    }
    // 性能基准 / 截图: 同步跑 N 帧 (不依赖 requestAnimationFrame → 无头浏览器能正常 idle 退出)
    const shot = q.get('shot');
    if (q.get('bench') || shot) {
      if (!game && side !== 'none') startGame((side === 'dog' ? 'dog' : 'cat'), (seedParam ? parseInt(seedParam, 10) : 12345));
      const n = parseInt(q.get('bench') || shot, 10) || 30;
      const t0 = performance.now();
      for (let k = 0; k < n && game; k++) stepFrame(1 / 60);
      const ms = (performance.now() - t0) / n;
      renderer.render(scene, camera);          // 保证最后一帧已绘制
      let dbg = '';
      if (q.get('dbg') && game) {
        const po = game.player ? entObjs[game.player.id] : null;
        const hz = game.hazards[0];
        dbg = ' | WATER visible=' + water.visible +
          ' top=' + (water.position.y + water.scale.y / 2).toFixed(2) +
          ' level=' + (hz && hz.level !== undefined ? hz.level.toFixed(2) : 'na') +
          ' | barsQuat=' + (po ? po.bars.quaternion.toArray().map(v => v.toFixed(3)).join(',') : 'na') +
          ' camQuat=' + camera.quaternion.toArray().map(v => v.toFixed(3)).join(',') +
          ' barsDepthTest=' + (po ? po.hpFill.material.depthTest : 'na') +
          ' | rings=' + fxRings.filter(m => m.visible).length +
          (fxRings.filter(m => m.visible)[0]
            ? ' r=' + fxRings.filter(m => m.visible)[0].scale.x.toFixed(2) +
              ' a=' + fxRings.filter(m => m.visible)[0].material.opacity.toFixed(2)
            : '') +
          ' | swings=' + swingPool.filter(m => m.visible).length +
          ' fx=' + game.fx.length;
        // 最近的非玩家实体 (验证命中红闪)
        let tgt = null, tgd = Infinity;
        for (const e of game.ents) {
          if (!e.alive || e === game.player) continue;
          const d = Math.hypot(e.x - game.player.x, e.z - game.player.z);
          if (d < tgd) { tgd = d; tgt = e; }
        }
        const to = tgt ? entObjs[tgt.id] : null;
        dbg += ' | pl hissAnim=' + (game.player ? game.player.hissAnim.toFixed(3) : 'na') +
          ' biteAnim=' + (game.player ? game.player.biteAnim.toFixed(3) : 'na') +
          ' windup=' + (game.player ? game.player.windup.toFixed(2) : 'na') +
          ' eat=' + (game.player && game.player.eatTarget ? game.player.eatTarget.progress.toFixed(1) : 'na') +
          ' hp=' + (game.player ? game.player.hp.toFixed(1) : 'na');
        dbg += ' | tgt hurtT=' + (tgt ? tgt.hurtT.toFixed(3) : 'na') +
          ' emissive=' + (to ? to.furMat.emissive.getHexString() : 'na') +
          ' dist=' + (tgt ? tgd.toFixed(2) : 'na') +
          ' hp=' + (tgt ? tgt.hp.toFixed(1) : 'na');
      }
      document.getElementById('fps').textContent =
        'BENCH ' + ms.toFixed(1) + ' ms/frame = ' + (1000 / ms).toFixed(1) + ' fps' + dbg;
      running = false;
      if (shot) {                              // 截图模式: 彻底停掉 rAF → 页面 idle → Edge 可截图
        shotMode = true;
        if (q.get('dataurl')) {                 // 兜底: 把 canvas 以 base64 写进 DOM
          const d = document.createElement('div');
          d.id = 'shotdata';
          d.style.display = 'none';
          d.textContent = renderer.domElement.toDataURL('image/png');
          document.body.appendChild(d);
        }
        document.title = 'SHOT_READY';
      }
    }
    window.__startGame = startGame;
    window.__getGame = () => game;
    window.__getMap = () => map;
   } catch (err) { showError(err); }
  });
})();
