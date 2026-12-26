// ============================================================================
//  数值配置表 —— 所有可调数值都在这个文件里
//  耄耋 vs 大狗  MVP · v2 手感版
// ============================================================================
window.CFG = {

  // ---------------- 键鼠 / 触屏 输入 ----------------
  // 桌面: WASD 移动 · 空格 跳 · J/鼠标左键 攻击 · K/鼠标右键 哈气或气味搜索 · L 合并同类项/大狗嚼
  // 移动端: 左下虚拟摇杆移动, 右下 攻击/哈气/跳/吃 四个按钮, 右侧滑动转镜头
  keys: {
    jump: 'Space',      // 跳
    special: 'KeyK',    // 耄耋=哈气 / 大狗=气味搜索 (与鼠标右键同义)
    attack: 'KeyJ',     // 攻击 (与鼠标左键同义)
    eat: 'KeyL',        // 唯一的合并动作: 耄耋=合并同类项 / 大狗=大狗嚼
    topView: 'KeyV'     // 俯视模式切换
  },
  mouse: {
    attack: 0,          // 左键 = 攻击
    special: 2,         // 右键 = 哈气 / 气味搜索
    dragYaw: 0.006,     // 拖拽转镜头灵敏度
    dragPitch: 0.005
  },

  // ---------------- 手感 (v2) ----------------
  moveSpeed: 0.65,      // 全局走路速度倍率 (收紧到 65%, 双方同比 → 相对速度比不变)
  jump: {
    velScale: 0.5,      // 起跳垂向速度统一砍半 (v = sqrt(2*g*H设计) * velScale)
    // 设计跳高 (m); 实际可达高度 = 设计 * velScale^2 = 设计 * 0.25
    // 耄耋: 0.625 → 1.25 → 2.5 m (进化翻倍) ; 大狗: 1.0 m
    catDesignH: [2.5, 5.0, 10.0],
    dogDesignH: 4.0
  },

  // ---------------- 地图生成 ----------------
  map: {
    seed: null,            // null = 随机种子; 填整数(如 12345)可复现同一张图
    grid: 0.5,             // 方格边长 (m) —— 0.5m 方块
    sizeMin: 120,          // 地图边长下限 (m)
    sizeMax: 160,          // 地图边长上限 (m)  (对齐到 2m)
    // 地形噪声: 三倍频值噪声, 草地落差约 5m (丘陵)
    hillAmp: 7.0,          // 起伏总振幅 (m) → 实测落差 ~6m 丘陵
    hillScale: 6.0,        // 主频尺度 (m) → 配合 maxStepCells=3 产生 1~3 格陡坎/高台
    octaves: [0.45, 0.33, 0.22],   // 三倍频权重 (尺度分别 = S, S/2.6, S/6)
    minTerraceMeters: 1.5, // 地形最低高度 (m)
    // 因为"走路不再自动爬台阶", 地形允许陡坎 (1~3 格 = 0.5~1.5m 高墙/高台)
    maxStepCells: 3,       // 相邻格最大高差 (格) —— 陡坎上限
    ramp: {
      knollRadius: 5,      // 小丘半径 (格)
      knollLift: 2,        // 小丘抬高 (格, 2 格 = 1m)
      basinLift: 2,        // 洼地挖深 (格)
      width: 5,            // 走廊半宽 (格)
      minLen: 60,          // 走廊最短长度 (格)
      smoothWidth: 6       // 走廊平滑半宽 (格) —— 走廊内强制相邻高差 ≤ 1 格 (可绕行的缓坡)
    },
    roadWidthCells: [6, 8],// 道路宽度 (格, 6 格 = 3m)
    roadMargins: 8,        // 路两端距边界格数
    buildingSize: [10, 16],// 建筑平面尺寸 (格, 5~8m)
    buildingGap: [3, 9],   // 相邻建筑间隔 (格)
    wallHeightSteps: 6,    // 建筑墙高 (格, 6 格 = 3m)
    doorWidthCells: 3,     // 门洞宽度 (格, 3 格 = 1.5m)
    doorHeightSteps: 4,    // 门洞高度 (格, 4 格 = 2m)
    borderHeightSteps: 6,  // 边界围墙高度 (地形以上, 6 格 = 3m)
    // 建筑内部结构件 (柱子/隔断/箱子) —— 不改动 kind/floorH, 只加 propH 碰撞层
    props: {
      partitionChance: 0.75,
      partitionGap: 3,        // 隔断开口宽度 (格, ≥ 门洞宽度)
      pillarChance: 0.8,
      crateChance: 0.9,
      crateMax: 4,
      crateHeightCells: 1     // 箱子高 0.5m (走路不能自动跨, 需要跳)
    }
  },

  // ---------------- 阵营数量 ----------------
  counts: {
    cat: [30, 50],   // 耄耋数量下限/上限 (各自为战)
    dog: [10, 15]    // 大狗数量下限/上限 (团队)
  },

  // ---------------- 耄耋 (一阶段哈基米) ----------------
  cat: {
    hp: 20, atk: 2, speed: 5,      // 血 / 攻击 / 基础移速 m/s (× moveSpeed = 3.25)
    size: 0.2,                     // 体积 (m, 三维立方体) -> 进化翻倍
    atkWindup: 0.15, atkCD: 0.6,   // 攻击前摇 / 冷却
    reachExtra: 0.7,               // 攻击距离附加 (m) —— 也是攻击扇形半径基准
    levels: ['哈基米', '哈猞猁', '哈基虎'],  // 形态(最高哈基虎)
    evolveSpeedMul: 0.88,          // 每进化一级移速 ×0.88 (-12%), 越强越慢
    expNeed: 1.0,                  // 每次进化所需经验
    expOnKill: true                // 击杀也按 1/2^n 给经验
  },

  // ---------------- 大狗 ----------------
  dog: {
    hp: 50, atk: 5, speed: 7,      // × moveSpeed = 4.55 (大狗不进化 → 无逐级减速)
    size: 0.6,
    atkWindup: 0.45,               // 攻击前摇"略长"
    atkCD: 1.0,
    reachExtra: 0.9,
    levels: ['大狗'],
    level: 0,                      // 用于"打断 ≤ 自己等级+1 的跳" 比较
    friendlyFire: false            // 无友伤
  },

  // ---------------- 哈气 (耄耋, K / 鼠标右键) ----------------
  hiss: {
    dur: 0.5,        // 哈气动作时长 (s), 期间不能动/攻击, 被攻击打断
    radius: 3.0,     // 影响半径 (m) + 自身 size
    cd: 3.0,         // 冷却 (s)
    backStep: 1.0    // 打断吃/合并时进度倒退 (s)
  },

  // ---------------- 气味搜索 (大狗, K / 鼠标右键) ----------------
  scent: {
    cd: 2.0,         // 冷却 (s)
    dur: 3.0,        // 提示持续 (s)
    maxDist: 100     // 互通/提示距离 (m)
  },

  // ---------------- 合并 (L, 唯一合并动作) ----------------
  eat: {
    dur: 10.0,       // 耗时 (s)
    hissBack: 1.0,   // 被哈气打断进度倒退 (s)
    scentPing: 1.0,  // 期间每隔多久向 100m 内大狗发一次气味提示 (s)
    scentRange: 100, // 气味提示范围 (m)
    range: 0.9       // 可交互距离附加 (m) + size
  },

  // ---------------- 物理 ----------------
  phys: {
    g: 12.0,           // 重力加速度 (m/s^2)
    stepUp: 0.1,       // 走路可自动跨越的高度 (m) —— 只允许贴地微调, 0.5m 台阶必须跳
    // 摔落伤害按"落差格数"分段 (1 格 = grid = 0.5m)
    fall: {
      safeCells: 4,      // < 4 格 (2.0m) 无伤
      lethalCells: 8     // ≥ 8 格 (4.0m) 直接摔死; 4~8 格线性扣血
    }
  },

  // ---------------- 视觉反馈 ----------------
  fx: {
    hurtFlash: 0.15,    // 命中红闪时长 (s)
    swingDur: 0.20,     // 攻击残影 (扇形) 持续 (s)
    swingAngle: 1.9,    // 扇形张角 (rad)
    swingInner: 0.25,   // 扇形内半径占比
    swingPool: 24,
    // 哈气: 黑色半透明声波 (向前扩散)
    hissAnimDur: 0.30,  // 哈气动画状态位时长 (s)
    hissWaveDur: 0.28,  // 声波残影持续 (s)
    hissPool: 8,
    hissWaveStart: 0.35,// 声波起始半径占比
    // 合并/啃咬: 身体前倾 + 缩放脉冲
    biteAnimDur: 0.30,  // 啃咬动画状态位时长 (s)
    bitePeriod: 0.60,   // 啃咬脉冲周期 (s) —— 吃 10s 里反复啃
    biteLean: 0.42,     // 前倾角 (rad)
    // 大狗: 前摇蓄力 / 求援 / 气味搜索 反馈
    windupSquash: 0.16, // 前摇蓄力缩放幅度
    windupGlow: 0x8a4a00,
    assistPulseDur: 0.45,// 收到求援的脉冲时长 (s)
    assistGlow: 0x7a45c8,
    scentRingDur: 0.50, // 气味搜索扩散环时长 (s)
    scentPool: 8,
    // 血条
    hpBarWidth: 0.7,
    hpBarShowSelf: true
  },

  // ---------------- 灾害 ----------------
  hazard: {
    firstDelay: 12,
    interval: [18, 32],
    warn: [5, 8],
    rain: { rMin: 12, rMax: 26, dur: [16, 26], dps: 2.0 },
    flood: {
      speed: 3.5,
      maxDepth: 45,
      dur: [24, 36],
      dps: 3.0,
      maxRise: 1.5,
      baseRise: 0.45,
      fillDown: 1.5
    }
  },

  // ---------------- AI ----------------
  ai: {
    think: 0.35,
    sightCat: 12,
    sightDog: 45,
    fleeHpRatio: 0.3,
    assistHold: 5.0,
    connectRange: 3.0,
    jumpStuckT: 0.30,   // 卡住多久后尝试跳上台阶 (s)
    sideStepStuckT: 0.9 // 卡住多久后随机侧移脱困 (s)
  },

  // ---------------- 相机 / 界面 ----------------
  cam: {
    dist: 3.6, minDist: 1.5, maxDist: 30,
    pitch: 0.62,
    topPitch: 1.35,
    fov: 60
  },
  ui: {
    minimapPx: 168,
    minimapPxMobile: 112,
    logMax: 6,
    // 触屏控件
    stickRadius: 58,    // 摇杆底盘半径 (px)
    knobRadius: 26,     // 摇杆旋钮半径 (px)
    btnSize: 62         // 虚拟按钮直径 (px)
  }
};
