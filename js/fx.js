// ============================================================================
//  FX: 灾害的 3D 视觉规格 (纯函数, 不依赖渲染器 → 可在自测里直接断言)
//  main.js 只负责把这些规格套到 mesh 上
// ============================================================================
(function () {
  const CFG = window.CFG;

  const FX = {
    // 水位基准 (m): 激活时水面就要高于地图最高地形, 否则会被地面挡住看不见
    floodLevelMin(map) { return map.stats.terrMax + CFG.hazard.flood.baseRise; },
    floodLevelMax(map) { return map.stats.terrMax + CFG.hazard.flood.maxRise; },

    // 洪水水面箱体: 覆盖已推进条带, 顶面 = 逻辑水位 h.level, 向下填满到地形最低点
    floodWater(h, map) {
      const F = CFG.hazard.flood;
      const top = h.level;
      const bot = Math.min(map.stats.terrMin - F.fillDown, top - 0.2);
      const sy = top - bot;
      const size = map.sizeM, half = map.half;
      let sx = size, sz = size, cx = 0, cz = 0;
      const d = Math.max(0, h.depth);
      if (h.edge === 'N') { sz = d; cz = -half + d / 2; }
      else if (h.edge === 'S') { sz = d; cz = half - d / 2; }
      else if (h.edge === 'W') { sx = d; cx = -half + d / 2; }
      else { sx = d; cx = half - d / 2; }
      return {
        visible: d > 0.05 && sy > 0.05,
        x: cx, y: bot + sy / 2, z: cz, sx: sx, sy: sy, sz: sz,
        top: top, bottom: bot, depth: d
      };
    },

    // 洪水前锋红色描边 (已推进条带的最前沿, 一条薄板)
    floodEdge(h, map) {
      const w = this.floodWater(h, map);
      const size = map.sizeM, half = map.half;
      const th = 0.6;                             // 前锋描边厚度 (m)
      const d = Math.max(0, h.depth);
      let sx = size, sz = size, cx = 0, cz = 0;
      const y = v => w.top + 0.05;
      if (h.edge === 'N') { sz = th; cz = -half + d - th / 2; }
      else if (h.edge === 'S') { sz = th; cz = half - d + th / 2; }
      else if (h.edge === 'W') { sx = th; cx = -half + d - th / 2; }
      else { sx = th; cx = half - d + th / 2; }
      void y;
      return {
        visible: d > 0.05,
        x: cx, y: w.top + 0.05, z: cz,
        sx: sx, sy: 0.25, sz: sz
      };
    },

    // 洪水预警: 沿入口边界的一条红色半透明带 (宽 = 全边, 厚 1.5m, 高出地面 1.5m)
    floodWarn(h, map) {
      const size = map.sizeM, half = map.half;
      const th = 1.5, hgt = 1.5;
      const yTop = this.floodLevelMin(map) + hgt;
      const yBot = map.stats.terrMin - 0.5;
      const sy = yTop - yBot;
      let sx = size, sz = size, cx = 0, cz = 0;
      if (h.edge === 'N') { sz = th; cz = -half + th / 2; }
      else if (h.edge === 'S') { sz = th; cz = half - th / 2; }
      else if (h.edge === 'W') { sx = th; cx = -half + th / 2; }
      else { sx = th; cx = half - th / 2; }
      return { visible: true, x: cx, y: yBot + sy / 2, z: cz, sx: sx, sy: sy, sz: sz };
    },

    // 降雨预警/生效圈
    rainRing(h, map) {
      const y = Math.max(map.stats.terrMin, map.groundY(h.x, h.z) || 0) + 0.3;
      return { visible: h.r > 0, x: h.x, y: y, z: h.z, r: h.r };
    }
  };

  window.FX = FX;
})();
