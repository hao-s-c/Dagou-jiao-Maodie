// ============================================================================
//  贴图与模型: 像素风方块材质 + 方块人角色 (头部贴图来自 assets/heads/*.png)
//  每个角色持有自己的材质实例 → 命中红闪可单独控制 (emissive)
//  血条挂在独立的 bars 组上 (不作为角色子节点) → 每帧 billboard 朝向相机
// ============================================================================
(function () {
  const T = window.THREE;

  // ---- 通用像素噪点贴图 (与 instanceColor / color 相乘) ----
  function pixelNoiseTexture(contrast, seed) {
    const S = 16, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const rnd = window.mulberry32(seed || 7);
    const img = g.createImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      const v = 255 - Math.floor(rnd() * contrast);
      img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new T.CanvasTexture(c);
    t.magFilter = T.NearestFilter; t.minFilter = T.LinearMipMapLinearFilter;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }

  const FUR = { hajimi: 0xeea85c, hasheli: 0xcd8446, hajihu: 0xeb9637, dog: 0x96806a };
  const HEAD_KEYS = ['hajimi', 'hasheli', 'hajihu', 'dog'];
  const CAT_KEYS = ['hajimi', 'hasheli', 'hajihu'];
  const FLASH_COLOR = 0xff2b2b;
  const TMP_ORANGE = new T.Color(0xffb066);
  const TMP_BLACK = new T.Color(0x000000);

  const ASSETS = {
    headMats: {}, headTex: {}, furMats: {}, geos: {},

    init() {
      this.blockTex = pixelNoiseTexture(46, 1234);
      this.blockMat = new T.MeshLambertMaterial({ map: this.blockTex });
      this.waterMat = new T.MeshLambertMaterial({
        color: 0x3d7fd6, transparent: true, opacity: 0.55, depthWrite: false, side: T.DoubleSide
      });
      this.waterEdgeMat = new T.MeshBasicMaterial({
        color: 0xff2b2b, transparent: true, opacity: 0.75, depthWrite: false, side: T.DoubleSide
      });
      this.floodWarnMat = new T.MeshBasicMaterial({
        color: 0xff2b2b, transparent: true, opacity: 0.3, depthWrite: false, side: T.DoubleSide
      });
      const loader = new T.TextureLoader();
      for (const k of HEAD_KEYS) {
        const uri = (window.HEAD_TEXTURES || {})[k];
        let tex = null;
        if (uri) {
          tex = loader.load(uri);
          tex.magFilter = T.NearestFilter; tex.minFilter = T.NearestFilter;
        }
        this.headTex[k] = tex;
        this.headMats[k] = new T.MeshLambertMaterial(tex ? { map: tex } : { color: FUR[k] });
        this.furMats[k] = new T.MeshLambertMaterial({ color: FUR[k] });
      }
      // 共享几何体 (单位尺寸, 由 group.scale 缩放)
      this.geos.head = new T.BoxGeometry(0.44, 0.42, 0.44);
      this.geos.body = new T.BoxGeometry(0.42, 0.34, 0.28);
      this.geos.leg = new T.BoxGeometry(0.12, 0.26, 0.12);
      this.geos.bar = new T.BoxGeometry(1, 1, 1);
    },

    // 单位高度 = 1 的方块人 (头 + 身 + 四肢); 由调用方按 size 缩放
    makeEntity(side, level) {
      const root = new T.Group();
      const body = new T.Group();
      root.add(body);

      // 每角色独立材质 (命中红闪用 emissive)
      const furMat = new T.MeshLambertMaterial({ color: 0xffffff });
      const headMat = new T.MeshLambertMaterial({ color: 0xffffff });

      const head = new T.Mesh(this.geos.head, [furMat, furMat, furMat, furMat, headMat, furMat]);
      head.position.y = 0.79;
      const torso = new T.Mesh(this.geos.body, furMat);
      torso.position.y = 0.41;
      const legs = [];
      for (const p of [[-0.14, 0.09], [0.14, 0.09], [-0.14, -0.09], [0.14, -0.09]]) {
        const leg = new T.Mesh(this.geos.leg, furMat);
        leg.position.set(p[0], 0.13, p[1]);
        legs.push(leg);
      }
      body.add(head); body.add(torso);
      legs.forEach(l => body.add(l));

      // ---- 血条 (独立 bars 组: 不是 root 子节点 → 不随角色旋转; 关闭深度测试 → 不被墙体遮挡) ----
      const bars = new T.Group();
      const mkBar = (color) => {
        const m = new T.MeshBasicMaterial({
          color, depthTest: false, depthWrite: false, transparent: true, opacity: 0.95
        });
        const mesh = new T.Mesh(this.geos.bar, m);
        mesh.renderOrder = 30;
        bars.add(mesh);
        return mesh;
      };
      const hpBg = mkBar(0x101418);
      const hpFill = mkBar(0x4dd44d);
      const eatBar = mkBar(0xffd23f);
      const W = (window.CFG && window.CFG.fx && window.CFG.fx.hpBarWidth) || 0.7;

      const obj = {
        root, body, head, torso, legs, bars,
        furMat, headMat,
        hpBg, hpFill, eatBar,
        level: -1, size: 0.2, barY: 0.4, flash: false, baseColor: FUR.hajimi,

        setSide(s2, lv) {
          const k = s2 === 'dog' ? 'dog' : CAT_KEYS[Math.min(lv, 2)];
          obj.baseColor = FUR[k];
          if (!obj.flash) furMat.color.setHex(FUR[k]);
          const tex = ASSETS.headTex[k];
          if (tex) { headMat.map = tex; headMat.color.setHex(0xffffff); headMat.needsUpdate = true; }
          else { headMat.map = null; headMat.color.setHex(FUR[k]); headMat.needsUpdate = true; }
          obj.level = lv;
          obj.key = s2 + ':' + lv;
        },
        setSize(s) {
          obj.size = s;
          body.scale.setScalar(s);
          obj.barY = s + 0.18;
          hpBg.position.set(0, obj.barY + 0.1, 0); hpBg.scale.set(W + 0.06, 0.09, 0.02);
          hpFill.position.z = 0.001; eatBar.position.z = 0.001;
        },
        setHp(ratio) {
          const r = Math.max(0, Math.min(1, ratio));
          const w = Math.max(0.001, W * r);
          hpFill.position.set(-(W - w) / 2, obj.barY + 0.1, 0.001);
          hpFill.scale.set(w, 0.05, 0.02);
          hpFill.material.color.setHex(r > 0.5 ? 0x4dd44d : (r > 0.25 ? 0xffd23f : 0xe04a4a));
        },
        setEat(ratio) {
          if (ratio == null) { eatBar.visible = false; return; }
          eatBar.visible = true;
          const w = Math.max(0.001, W * Math.max(0, Math.min(1, ratio)));
          eatBar.position.set(-(W - w) / 2, obj.barY + 0.02, 0.001);
          eatBar.scale.set(w, 0.05, 0.02);
        }
      };
      obj.setSide(side, level);
      obj.setSize(0.2);
      obj.setEat(null);
      return obj;
    },

    // ---- 命中红闪: emissive 变红 + 身体底色压向红 (150ms) ----
    setHurtFlash(obj, on) {
      if (obj.flash === on) return;
      obj.flash = on;
      obj.furMat.emissive.setHex(on ? FLASH_COLOR : 0x000000);
      obj.headMat.emissive.setHex(on ? FLASH_COLOR : 0x000000);
      obj.furMat.color.setHex(on ? 0xff6b6b : obj.baseColor);
    },

    // ---- v2: 统一动作姿态/配色 (命中红闪 + 前摇蓄力 + 哈气变暗 + 啃咬前倾) ----
    // st: { hurt, wind(0..1 蓄力), hiss(0..1), bite(0..1), assist(0..1), t, size }
    applyState(obj, st) {
      const F = (window.CFG && window.CFG.fx) || {};
      const base = obj.baseColor;
      const fur = obj.furMat.color, emi = obj.furMat.emissive;
      const hem = obj.headMat.emissive;

      // 底色
      if (st.hurt) fur.setHex(0xff6b6b);
      else if (st.hiss > 0) fur.setHex(base).lerp(TMP_BLACK, 0.62 * st.hiss);       // 哈气: 压暗 (黑色残影)
      else if (st.wind > 0) fur.setHex(base).lerp(TMP_ORANGE, 0.5 * st.wind);       // 前摇: 蓄力发亮
      else fur.setHex(base);

      // 自发光 (优先级: 红闪 > 求援 > 前摇)
      emi.setHex(0x000000);
      if (st.hurt) emi.setHex(FLASH_COLOR);
      else if (st.assist > 0) emi.setHex(F.assistGlow || 0x7a45c8).multiplyScalar(st.assist);
      else if (st.wind > 0) emi.setHex(F.windupGlow || 0x8a4a00).multiplyScalar(st.wind);
      hem.copy(emi);
      // 头部贴图在哈气时同样压暗
      if (obj.headMat.map) {
        const g = st.hurt ? 1 : (st.hiss > 0 ? 1 - 0.55 * st.hiss : 1);
        obj.headMat.color.setScalar(g);
      }

      // 形变
      const sq = F.windupSquash || 0.16;
      let sx = 1, sy = 1;
      if (st.wind > 0) { sx *= 1 - 0.6 * sq * st.wind; sy *= 1 + sq * st.wind; }   // 蓄力下压
      if (st.hiss > 0) { sy *= 1 - 0.10 * st.hiss; sx *= 1 + 0.10 * st.hiss; }
      let chew = 0;
      if (st.bite > 0) {
        chew = 0.5 + 0.5 * Math.sin(st.t * (Math.PI * 2 / (F.bitePeriod || 0.6)));
        sx *= 1 + 0.09 * chew * st.bite;
        sy *= 1 - 0.05 * chew * st.bite;
      }
      obj.body.scale.set(st.size * sx, st.size * sy, st.size * sx);
      // 姿态: 啃咬前倾 / 哈气后仰 / 前摇下压
      obj.body.rotation.x = (st.bite > 0 ? (F.biteLean || 0.42) * st.bite * (0.75 + 0.25 * chew) : 0)
        + (st.hiss > 0 ? -0.28 * st.hiss : 0)
        + (st.wind > 0 ? -0.22 * st.wind : 0);
      // 头部随啃咬点头
      obj.head.position.y = 0.79 - 0.07 * st.bite * chew;
    },

    // ---- 血条 billboard: 位置跟随角色脚底, 朝向始终 = 相机朝向 (每帧调用) ----
    billboard(obj, x, y, z, camQuat) {
      obj.bars.position.set(x, y, z);
      obj.bars.quaternion.copy(camQuat);
      obj.bars.visible = true;
    }
  };

  window.ASSETS = ASSETS;
})();
