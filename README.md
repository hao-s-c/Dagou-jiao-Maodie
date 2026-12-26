# 耄耋 vs 大狗 · Minecraft 方块风随机小地图 MVP

纯单机浏览器游戏，独立目录，不依赖课题组网页，不使用任何外链 / CDN（Three.js 已下载到本地 `js/three.min.js`，r149 UMD 版），**直接双击 `index.html`（file://）即可玩**。

---

## 一、本地打开方式

1. **最简单**：双击 `index.html`（Chrome / Edge / Firefox 均可，file:// 下全部功能正常：脚本为经典 `<script>`，头部贴图以 base64 内嵌在 `assets/heads/heads_data.js`，不触发跨域限制）。
2. 或本地起服务（可选）：
   ```
   cd D:\dev\deepseek-agent\workspace\maodie-vs-dog
   python -m http.server 8080     → 浏览器打开 http://localhost:8080
   ```
3. 进入后**选边**（玩耄耋 / 玩大狗）；「地图种子」留空 = 随机，填整数（如 12345）可复现同一张地图。

### 操作（v2 手感版）

**键鼠（桌面）**

| 输入 | 作用 |
|---|---|
| WASD / 方向键 | 移动（相机相对；跳跃中仍然生效） |
| **空格** | 跳（垂向速度已砍半，手感更沉） |
| **鼠标左键 / J** | 攻击（命中红闪 + 扇形残影） |
| **鼠标右键 / K** | 耄耋=哈气（黑色声波）/ 大狗=气味搜索（扩散环 + 方向提示） |
| **L** | **唯一的合并动作**：耄耋=合并同类项（可进化）/ 大狗=大狗嚼（只回血），10s，可被哈气打断 |
| 鼠标拖动 / 滚轮 / V | 转镜头 / 缩放 / 俯视切换 |
| T | 手动切换触屏控件显示 |

**触屏（移动端，自动显示；`?touch=1` 可强制显示、`?touch=0` 强制隐藏）**

- 左下 **虚拟摇杆**：推杆即移动（y 向上 = 前进），杆心跟手，松手归零
- 右下 **4 个虚拟按钮**：`攻击`（左键）、`哈气`（右键，大狗为气味搜索）、`跳`（空格）、`合并`（L）
- **右侧滑动**仍可拖拽旋转镜头（摇杆按住时互不干扰：摇杆走自己的 pointer capture，镜头走画布 pointermove）
- 小地图自动缩到 112px，竖屏不遮挡视野

> 键位/灵敏度全部集中在 `js/config.js` 的 `CFG.keys`、`CFG.mouse`。

### 调试用 URL 参数（不影响正常游玩）

`?seed=12345&side=cat|dog|none&auto=1&view=top&dist=45&pitch=0.6&hazard=rain|flood&hzstate=warn|active&teleport=x,z&goto=bi|ramp|cliff&bi=3&demo=attack|hiss|eat&drop=6&touch=1|0&shot=60&bench=30&dbg=1`

- `shot=N`：同步渲染 N 帧后**停止 requestAnimationFrame**（页面 idle → 无头浏览器可直接截图，单张 ~2s）
- `bench=N`：同步跑 N 帧并输出 ms/帧
- `demo=attack` 强制连击并拉敌人到攻击范围 / `demo=hiss` 每 17 帧自动哈气 / `demo=eat` 造尸体并开始合并
- `goto=cliff` 站到内部最大陡坎下方（拍地形高坡）/ `goto=ramp` 站丘顶看缓坡 / `goto=bi&bi=k` 建筑内部
- `drop=N` 把玩家抬高 N 格自由落体（验证摔落分段）；`touch=1|0` 强制显示/隐藏触屏控件

---

## 二、文件清单（本次新增/改动）

```
maodie-vs-dog/
├─ index.html                 # 页面骨架 + HUD 样式 + 资源加载顺序
├─ js/config.js               # ★ 数值配置表（所有可调数值集中在这里）
├─ js/mapgen.js               # 随机地图生成（0.5m 方格、地形/道路/建筑/围墙/注水点、坡度约束、出生点）
├─ js/core.js                 # 核心规则：物理/战斗/吃合并/哈气/气味/灾害/AI/胜负
├─ js/fx.js                   # 灾害 3D 视觉规格（洪水水面/前锋描边/预警带/雨圈，纯函数可断言）
├─ js/assets.js               # 方块材质 + 方块人模型（头部贴图 / 独立材质 / 血条 billboard / applyState 动作姿态）
├─ js/ui.js                   # 小地图 + HUD + 预警横幅 + **触屏控件 (摇杆 4 按钮) buildControls/setTouchMode**
├─ js/main.js                 # Three.js 场景/方块实例化/相机/输入/主循环
├─ js/three.min.js            # 本地 Three.js r149（无外链）
├─ assets/heads/*.png         # 头部像素贴图（hajimi / hasheli / hajihu / dog）
├─ assets/heads/heads_data.js # 上述 PNG 的 base64 内嵌（file:// 直接可读）
├─ tools/gen_heads.py         # 生成头部 PNG + heads_data.js（换图后重跑）
├─ tools/selftest.html        # 234 项自动断言（地图硬约束 + 核心规则 + 视觉反馈 + v2 手感/输入/动画）
├─ tools/selftest_out.txt     # 最近一次自测输出：pass=234 fail=0
└─ screenshots/               # 运行截图（见下）
```

**换素材**：把 `assets/heads/` 里的 4 张 PNG 换成自己的像素图，然后
`python tools/gen_heads.py`（会重写 PNG 并重新内嵌 base64）。后续换 3D 模型只需改 `js/assets.js` 的 `makeEntity()`。

---

## 三、数值配置表位置

**全部在 `js/config.js`（`window.CFG`）**，主要项：

| 分组 | 键 | 值 | 说明 |
|---|---|---|---|
| **手感 v2** | `moveSpeed` | **0.65** | 全局走路速度倍率（双方同比收紧） |
| | `jump.velScale` | **0.5** | 起跳垂向速度砍半：`v = sqrt(2·g·设计跳高) × velScale` |
| | `jump.catDesignH` | **[2.5, 5.0, 10.0]** | 耄耋三形态设计跳高（进化翻倍）→ 实际可达 0.625 / 1.25 / 2.5 m |
| | `jump.dogDesignH` | **4.0** | 大狗设计跳高 → 实际可达 1.0 m |
| | `phys.stepUp` | **0.1 m** | 走路只能贴地微调，**0.5m 台阶必须跳** |
| | `phys.fall.safeCells / lethalCells` | **4 / 8 格** | 落差分段：<4 格无伤，4~8 格线性扣血（每格 25%），≥8 格(4m) 摔死 |
| | `cat.evolveSpeedMul` | **0.88** | 每进化一级移速 ×0.88（-12%），越强越慢；跳高/血/攻/体积仍翻倍 |
| | `map.maxStepCells` | **3 格 (1.5m)** | 地形允许的最大陡坎 → 出现高坡/高台 |
| | `map.ramp.smoothWidth` | 6 格 | 缓坡走廊平滑半宽：走廊内强制 ≤1 格坡度，供绕行 |
| 鼠标 | `mouse.attack / special` | 0 / 2 | 左键=攻击，右键=哈气·气味搜索 |
| 动画 | `fx.hissAnimDur / hissWaveDur` | 0.30 / 0.28 s | 哈气状态位 / 黑色声波持续 |
| | `fx.biteAnimDur / bitePeriod / biteLean` | 0.30 / 0.60 s / 0.42 rad | 啃咬状态位 / 脉冲周期 / 身体前倾角 |
| | `fx.windupSquash / windupGlow` | 0.16 / `#8a4a00` | 前摇蓄力压缩幅度与发光 |
| | `fx.assistPulseDur / assistGlow` | 0.45 s / `#7a45c8` | 大狗收到求援的脉冲反馈 |
| | `fx.scentRingDur` | 0.50 s | 气味搜索扩散环 |
| 触屏 | `ui.stickRadius / knobRadius / btnSize` | 58 / 26 / 62 px | 摇杆与按钮尺寸 |
| 地图 | `map.grid` | 0.5 | 方格边长 m（碰撞/移动按此 AABB） |
| | `map.sizeMin/sizeMax` | 120 / 160 | 地图边长范围 m（对齐 2m） |
| | `map.seed` | null | 种子（null=随机） |
| | `map.hillAmp / hillScale` | 4.2 m / 9 m | 草地起伏幅度/主频尺度 → 实测落差 5~5.5m、35% 的格有 0.5m 高差 |
| | `map.octaves` | [0.45,0.33,0.22] | 三倍频权重（尺度 S、S/2.6、S/6），小尺度起伏提供"颗粒感" |
| | `map.ramp.*` | kr=5, lift=2, width=5, minLen=60 | 缓坡走廊：丘顶→洼地直连坡道（实测落差 5~5.5m、长 68~186 格） |
| | `map.props.*` | partition .75 / gap 3 / pillar .8 / crate .9 / max 4 / h 1 | 建筑内部结构件：隔断(留≥3格开口)、4 根柱子、1~4 个箱子(0.5m 可跨) |
| | `map.roadWidthCells` | [6,8] | 道路宽 3~4m |
| | `map.buildingSize / buildingGap` | [9,14] / [3,9] | 建筑平面尺寸(格)/间隔 |
| | `map.wallHeightSteps / doorHeightSteps / doorWidthCells` | 6 / 4 / 3 | 墙高 3m、门洞高 2m 宽 1.5m |
| | `map.borderHeightSteps` | 6 | 边界围墙高 3m（逐格随地形落地） |
| 阵营 | `counts.cat / counts.dog` | [30,50] / [10,15] | 耄耋（各自为战）/ 大狗（团队）数量 |
| 耄耋 | `cat.hp/atk/speed` | 20 / 2 / 5 | 初始数值 |
| | `cat.jumpH / size` | 0.5 m / 0.2 m | 进化后 ×2（血/攻/跳高/体积），**移速不翻倍** |
| | `cat.levels` | 哈基米→哈猞猁→哈基虎 | 最高哈基虎 |
| | `cat.expNeed / expOnKill` | 1.0 / true | 进化所需经验；击杀也给经验 |
| 大狗 | `dog.hp/atk/speed` | 50 / 5 / 7 | 初始数值 |
| | `dog.atkWindup / atkCD` | 0.45 / 1.0 | 攻击前摇「略长」 |
| | `dog.friendlyFire` | false | 无友伤 |
| 哈气 | `hiss.dur / radius / cd / backStep` | 0.5 s / 3 m / 3 s / 1 s | 打断吃&跳，进度退 1s |
| 气味 | `scent.cd / dur / maxDist` | 2 s / 3 s / 100 m | 大狗气味搜索 + 100m 内共享/助战 |
| 吃合并 | `eat.dur / hissBack / scentPing / scentRange / range` | 10 s / 1 s / 1 s / 100 m / 0.9 m | 耗时、打断退 1s、吃期间气味提示 |
| 反馈 | `fx.hurtFlash` | 0.15 s | 命中红闪时长（emissive + 底色压向红） |
| | `fx.swingDur / swingAngle / swingInner / swingPool` | 0.20 s / 1.9 rad / 0.25 / 24 | 攻击扇形残影：持续时间、张角、内半径比、对象池 |
| | `fx.hpBarWidth / hpBarShowSelf` | 0.7 m / true | 血条宽度、是否显示自己的血条 |
| 键位 | `keys.jump / special / attack / eat / topView` | Space / KeyK / KeyJ / KeyL / KeyV | 空格=跳，K=哈气/气味搜索（已对调） |
| 物理 | `phys.g` | 12.0 m/s² | 重力 |
| | `phys.stepUp` | 0.5 m | 可跨 0.5m 台阶 |
| | `phys.fallLethal / fallThresh / fallK` | 15 m/s / 5 m/s / 1.0 | ≥15 直接死；更快按 `maxHp*(v/15)²*fallK` 扣血 |
| 灾害 | `hazard.warn` | [5,8] s | 提前 5~8s 全图预警 |
| | `hazard.rain` | r 12~26m / 16~26s / 2 dps | 仅耄耋掉血，小地图红圈 |
| | `hazard.flood` | speed 3.5 / maxDepth 45 / dur 24~36 / dps 3 | 从某一边推进，仅耄耋掉血，小地图红箭头+边高亮 |
| | `hazard.flood.baseRise / maxRise / fillDown` | 0.45 / 1.5 / 1.5 | 水位 = 最高地形 + baseRise ~ maxRise（**一激活就高于地面，3D 水面必然可见**）；水面箱体向下填到 地形最低-fillDown |
| AI | `ai.think/sightCat/sightDog/fleeHpRatio/assistHold` | 0.35 / 12 / 45 / 0.3 / 5 | 有限状态机参数 |
| 相机/UI | `cam.*`、`ui.minimapPx / minimapPxMobile` | 168 / 118 px | 竖屏自动缩小，不挡视野 |

---

## 四、验收对照

| 验收项 | 实现 / 验证 |
|---|---|
| 选边后可玩，移动/跳/攻击/哈气/气味搜索正常 | `index.html` 选边按钮 → `main.js:startGame()`；`core.js` 的 `jump/startAttack/hiss/scentSearch` |
| 击杀可进化，封顶哈基虎后只回血 | `core.js:grantExp/evolve/completeEat`；自测 `击杀可进化`、`哈基虎封顶: 不再进化/只回血` |
| L 合并 10s，被哈气打断只退 1s，进度可累计 | `core.js:tryEat/updateEat/interruptEat`；自测 `打断后进度倒退 1s`、`进度可累计` |
| 被攻击不打断但掉血，血到 0 合并失败 | `core.js:damage()`（不清 `eatTarget`）+ `kill()`（清空并留下尸体）；自测 `吃/合并中被打不打断/掉血` |
| 大狗嚼可吃倒下猫/狗，只回血不升级 | `core.js:tryEat/completeEat`；自测 4 条 |
| 回血 = 被吃对象最后一击前剩余血量 | `kill(e, hpBeforeLastHit)` 记录，`completeEat` 使用；自测 |
| 洪水/降雨伤耄耋不伤大狗 | `core.js:updateHazards`（`e.side!=='cat' → continue`）；自测 4 条 |
| 大狗互助 / 气味提示可见且分开显示 | `markCombat()` 100m 内 `assist`；`emitEatScent()` 100m 内 `scentTarget`；UI 右侧三种配色分行（气味搜索/交战求援/气味提示） |
| 胜负能判定 | 耄耋=唯一存活且大狗全灭；大狗=耄耋清零（`checkVictory`）；自测 4 条 |
| 降雨/洪水提前 5~8s 全图提示，小地图同步红圈/方向 | `spawnHazard()` 先进入预警态；顶部横幅（黄=预警 / 红=生效）+ 小地图红圈 / 红箭头+高亮边 + 3D 预警圈/红条；`screenshots/05,06,07` |
| 地图随机生成、0.5m 方格、道路/草地/建筑可进入 | `mapgen.js:build()`；自测 `建筑内部可从外部进入`、`可行走区域连通>90%` |
| 碰撞 0.5m AABB，可跨/跳 0.5m 台阶，门洞 ≥1~2 格 | `core.js:canStand/moveEntity/floorUnder`；门洞 3 格 = 1.5m |
| 无浮空方块 / 不是全平 / 建筑·道路·围墙落地连接 | 自测对 5 个种子逐方块检查支撑、屋顶有墙、墙落地、`草地起伏≥1m`、`相邻高差≤0.5m`（全部 PASS） |
| 无外链 CDN，Three.js 本地，file:// 可打开 | `js/three.min.js` 本地；全部脚本为经典 script；贴图 base64 内嵌 |
| 帧率可接受 | 无头同步基准：0.4~11.6 ms/帧（软件渲染）；主场景 11~14 万方块实例（单 InstancedMesh，1 次 draw call）+ 24 扇形残影 + 8 环形声波对象池 |

### v2 手感版改动对照（本轮）

| # | 要求 | 实现 | 断言/证据 |
|---|---|---|---|
| 1 | 只保留一个合并动作 | `CFG.keys.eat` 是唯一合并键；`core.applyInput` 只有一条 `eat → tryEat`（耄耋=合并同类项 / 大狗=大狗嚼共用同一套 `tryEat→updateEat→completeEat`），技能统一走 `special(e)` | 「只有一个合并键位」「eat 输入触发合并同类项」「同一个 eat 输入在大狗侧=大狗嚼」 |
| 2 | 鼠标左键攻击、右键哈气·气味搜索 | `CFG.mouse.attack=0 / special=2`；`cv.pointerdown` 按 `e.button` 分发，右键 `contextmenu` 已屏蔽；左键按住仍可拖镜头 | 「鼠标左键=攻击」「鼠标右键=哈气/气味搜索」「attack 输入进入前摇」「special 在耄耋侧=哈气 / 大狗侧=气味搜索」 |
| 3 | 移动端摇杆 + 3 个按钮 | `ui.js: buildControls()` 生成 `#stick` 摇杆 + 4 个 `.tbtn`（攻击/哈气/跳/合并）；`setTouchMode()` 通过 `body.touchOn` 控制显隐（自动探测 pointer:coarse，`?touch=1/0` 或 T 键切换）；触屏在画布上滑动仍可转镜头 | DOM 断言 12 条：4 个按钮齐全、点按钮依次触发 `attack,special,jump,eat`、摇杆推右→`(1,0)`、推上→`(0,1)`、松手归零、`setTouchMode` 切换 body class |
| 4 | 降低走路速度 | `CFG.moveSpeed = 0.65` 全局倍率：耄耋 5→**3.25 m/s**，大狗 7→**4.55 m/s**（同比收紧，比例不变） | 「全部角色移速都乘了 CFG.moveSpeed」「新版移速=旧版的 60~70%」「大狗/耄耋移速比 1.3~1.5」 |
| 5 | 跳跃垂向速度减半 | `jump.velScale = 0.5`，`v = sqrt(2·g·设计跳高)×0.5`；设计跳高改为 2.5/5/10（耄耋）与 4.0（大狗）→ 实际可达 **0.625 / 1.25 / 2.5 m** 与 **1.0 m**，保证仍能跳上 1 格台阶 | 「跳跃垂向初速 = sqrt(2*g*设计跳高) * velScale」「耄耋可达跳高 ∈ (1格,2格)」「大狗可达跳高 = 1.0m」 |
| 6 | 禁止主动爬高（台阶必须跳） | `phys.stepUp: 0.5 → **0.1**`（只允许贴地微调），`canStand` / `moveEntity` 同步；AI 卡住时先尝试跳（`ai.jumpStuckT=0.3s`），跳不上再随机侧移 | 「走路上限 stepUp ≤ 0.1m」「走路撞 0.5m 台阶被挡住（位移 0）」「撞台阶后高度没被抬高」「跳到台面高度后可以前进」 |
| 7 | 地形允许高坡/陡坎但可通行 | `map.maxStepCells: 1 → **3**`（1.5m 高墙/高台）；新增 `smoothRamp()` 对缓坡走廊做 1 格平滑（只降不升、不动道路建筑） | 5 个种子实测：落差 **6~8m**、≥2 格陡坎 **4194~8386 格**、≥3 格陡坎 **132~269 格**、越界 0；走廊中心线最大高差 **1 格**、长 57~179 格；BFS 连通 **100%**（climb=3 与 climb=1 均 100%） |
| 8 | 摔落按落差格数分段 | `phys.fall{safeCells:4, lethalCells:8}`；`applyVertical` 记录腾空最高点算落差，`onLand(e, dropY)` 分段：<4 格无伤 / 4~8 格线性（每格 25% 血）/ ≥8 格即死；玩家会收到「摔落 6.0 格 (3.00m)，掉血 10.0」日志 | 「摔落 3 格无伤」「5 格受伤且比例正确」「7 格掉 75%」「8 格直接死」「大狗 6 格掉 50%」「出生即站地，不会出生即摔死」；运行实测日志一致 |
| 9 | 进化后减速 | `cat.evolveSpeedMul = 0.88`，`evolve()` 里 `speed *= 0.88`，跳高/血/攻/体积仍翻倍 | 「进化后移速逐级递减 (3 级)」「递减幅度为每级 -12%」「封顶哈基虎移速 ≥ 哈基米 70%」「进化后可达跳高翻倍」 |
| 10 | 大狗相对平衡 | 大狗不进化 → 无逐级减速；双方同乘 `moveSpeed` | 见 #4 的 3 条断言（比值仍 1.4） |
| 11 | 哈气黑色声波 | `hiss()` 置 `hissAnim=0.3s` 并推 `fx{type:'hiss'}`；`main.js` 用环形对象池渲染**黑色半透明声波**（内径 0.52R 的厚环，向前扩散 0.28s，起始 opacity 1.0 快速淡出），角色同步变暗后仰 | 「哈气: 动画状态位 hissAnim > 0」「生成黑色声波 fx 事件」「声波半径 = 影响半径」「约 0.3s 后复位」；截图中心纯黑占比 **6.5%**（无哈气对照 1.0%） |
| 12 | 合并吃饭动作 | `tryEat` 置 `biteAnim=0.3s`，`updateEat` 每 `bitePeriod=0.6s` 重新触发；`assets.applyState` 做**身体前倾 0.42rad + 缩放脉冲 + 点头**，大狗嚼同一套 | 「合并: 动画状态位 biteAnim > 0」「约 0.3s 后复位」「啃咬周期到点后再次触发」 |
| 13 | 大狗动作手感 | 前摇：蓄力下压（`windupSquash`）+ 橙色发光；求援：`assistAnim` 紫色脉冲；气味搜索：地面扩散环 + `scentAnim` | 「大狗求援: 收到信号的大狗有脉冲状态位」「气味搜索: 生成扩散环 fx 事件」 |
| 14 | 保留红闪 + 扇形残影 | `applyState` 统一优先级：红闪 > 求援 > 前摇；扇形残影仍在（命中偏橙黄/未命中浅黄） | 上一轮 12 条断言全部保留通过 |

### 上一轮（试玩反馈 6 项）修复对照

| # | 问题 | 修复 | 断言 / 证据 |
|---|---|---|---|
| 1 | 地形太平 | `map.hillAmp 3.2→4.2`、`hillScale 24→9`、三倍频 `[0.45,0.33,0.22]`；新增 **缓坡走廊**（最高点→最低点，丘顶锥体 + 洼地倒锥 + 线性坡道混合）；高度场投影改成「BFS 距离夹逼 + 两遍腐蚀」，保证 1-Lipschitz | 8 个种子实测：草地落差 **5.0~5.5m**、有高差格 **34~36%**、`maxStep` 仍 **0.50m**、走廊长 68~186 格 / 落差 5.0~5.5m。断言 4 条/种子 |
| 2 | 建筑是空壳 | 新增 `propH/prop` 碰撞层（不动 `kind/floorH/roofH`）：**隔断墙**（留 ≥3 格 = 1.5m 开口）、**4 根柱子**、**1~4 个箱子**（0.5m 高可跨）；门内 1~2 格强制留空；每栋至少 2 个结构件 | 8 个种子：共 436~574 个结构件（箱 96~139 / 柱 104~160 / 隔断 236~302）。断言：带结构件的建筑内部**处处可达**、三类结构件均存在、结构件顶端高度正确 |
| 3 | 洪水 3D 不可见 | 新增 `js/fx.js` 提供水面箱体规格：**水位 = 最高地形 + 0.45 ~ +1.5m（激活即高于地面）**，箱体覆盖已推进条带并向下填到 `地形最低-1.5m`；另加**红色前锋描边**、预警期红色边界带 | 运行时 dump：`WATER visible=true top=7.90 level=7.90`（顶面 = 逻辑水位）；断言 10 条（可见性/高度一致/覆盖范围/四条边方向/前锋/预警带） |
| 4 | 键位够不到 | 空格 ↔ K 对调：**空格=跳**、**K=哈气/气味搜索**；键位集中在 `CFG.keys` | 断言 3 条；`index.html` 提示条与开始界面文案同步 |
| 5 | 血条只有正面可见 | 血条不再是角色子节点，改挂独立 `bars` 组，每帧 `quaternion.copy(camera.quaternion)`（在 `updateCamera` 之后调用）；`depthTest=false` + `renderOrder=30` → 不被墙体遮挡 | 运行时 dump：`barsQuat == camQuat`（4 个分量全等）、`barsDepthTest=false`；断言：任意镜头角度朝向一致 |
| 6 | 攻击无反馈 | 命中：`emissive=0xff2b2b` + 底色压向 `0xff6b6b`，持续 `CFG.fx.hurtFlash=0.15s`；攻击瞬间生成**扇形残影**（半径 = `size/2 + reachExtra`，张角 1.9rad，0.2s 淡出并轻微放大，对象池 24 个，命中偏橙黄/未命中偏浅黄）；小地图上短暂画攻击圈 | 运行时 dump：`tgt hurtT=0.150 emissive=ff2b2b`，同一目标 hp 12→10；断言 12 条（半径/时长/朝向/hit 标记/hurtT 窗口/自动过期/材质独立） |

说明：第 6 项的「每角色独立材质」是必需的——原来所有角色共享一份材质，红闪会全员一起变红，所以 `assets.js` 改为每角色 `MeshLambertMaterial` 实例。

自测运行方式（无头 Edge）：
```
msedge --headless=old --dump-dom --disable-gpu --virtual-time-budget=60000 ^
  file:///D:/dev/deepseek-agent/workspace/maodie-vs-dog/tools/selftest.html
```
结果：`RESULT pass=234 fail=0`（见 `tools/selftest_out.txt`；v1 的 113 项 + v1.5 的 59 项 + v2 的 62 项全部通过）。
浏览器真实运行无 JS 报错（页面底部有红色错误条，实测为空）。

---

## 五、截图（`screenshots/`）

| 文件 | 内容 |
|---|---|
| `01_start.png` | 选边界面（含 v2 键鼠 + 移动端说明） |
| `02_play_cat.png` | 玩耄耋：第三人称、方块人 + 头部贴图、HUD（速度 3.25m/s / 跳 0.63m）、小地图 |
| `03_play_dog.png` | 玩大狗：速度 4.55m/s / 跳 1.00m |
| `04_terrain_top.png` | **地形高坡（俯视）**：6~8m 起伏 + 十字道路 + 建筑 + 围墙 |
| `05_terrain_cliff.png` | **地形高坡（平视）**：站在地图内部最大陡坎下，正对 1.5m 高墙/高台 |
| `06_building_inside.png` | 建筑内部：隔断墙（中间开口）、柱子、箱子（现在 0.5m 箱子要跳上去） |
| `07_hiss_wave.png` | **哈气黑色声波**：黑色半透明冲击环向前扩散，角色变暗后仰（中心纯黑 6.5%） |
| `08_eat_bite.png` | **合并/啃咬动作**：身体前倾 + 缩放脉冲（大狗嚼同一套） |
| `09_fall_damage.png` | **摔落分段**：从 6 格落下，右下日志「摔落 6.0 格 (3.00m)，掉血 10.0」 |
| `10_attack_hit.png` | 攻击命中：黄色扇形残影 + 目标红闪 |
| `11_flood_top.png` | 洪水（俯视）：半透明蓝色水面自边界推进 + 红色前锋描边 |
| `12_flood_ground.png` | 洪水（地面视角）：水位高于地形，仅耄耋掉血 |
| `13_rain_warn.png` | 降雨预警：顶部黄条横幅 + 小地图红圈 + 3D 红色预警圈 |
| `14_mobile_portrait.png` | **移动端竖屏 390×844**：左下摇杆 + 右下 攻击/哈气/跳/合并 四键，小地图缩到 112px |
| `15_mobile_landscape.png` | **移动端横屏 844×390**：同上 |

数值抽检（脚本量化像素，非目测）：
- `07`：画面中心纯黑占比 **6.5%**（无哈气的 `02` 为 1.0%）→ 黑色声波可见。
- `09`：日志区文本与 `onLand` 分段计算一致（6 格 → 10.0 血 = 20×(6-4)/4）。
- `10`：黄色扇形 19.8%、红闪目标 1.3%（上一轮已量化）。
- `14/15`：右下角橙色(攻击键) 1.8% / 1.3%、青色(跳跃键) 0.6% → 触屏按钮已渲染。

## 六、实现要点（便于后续迭代）

- **地图**：0.5 m 网格柱状高度场（`terrH/floorH/roofH/kind`，Uint16/Uint8 数组）。地形=值噪声；十字道路统一标高；建筑沿路两侧放置（围墙 3m、屋顶板 3.5m、门洞 2m×1.5m、内部可站立）；
  **坡度约束**用两阶段迭代（只降 → 只升），收敛后任意相邻格高差 ≤ 1 格（0.5 m），因此不会出现陡坎；道路/建筑是"固定格"，草地自动生成过渡坡。边界围墙逐格 `地形+3m`，天然落地连续。
- **灾害**：`hazards[]` 里预警态和生效态是同一个对象 → 「预警区域 = 实际区域」由数据结构保证，小地图读同一份数据。
- **AI**：有限状态机（耄耋：逃跑→交战(优先低级)→去尸体→吃→进化后找角落→巡逻；大狗：吃尸体回血→团队情报/求援/气味→包围攻击→巡逻），卡住时随机侧移脱困，不做 A*。
- **渲染**：所有方块合并为 1 个 `InstancedMesh`（`instanceColor` 上色 + 16×16 像素噪点贴图），尸体一个 InstancedMesh，水面/雨/预警圈为独立网格。

## 七、已知限制

1. 物理是 2.5D 柱状高度场 + 0.5m 网格 AABB；v2 起**走路不再自动跨台阶**（`stepUp=0.1m`），0.5m 台阶/箱子必须跳。
   柱状模型没有真正的"悬空/屋檐下钻"逻辑，屋顶只是可站立的平面。
2. AI 无寻路，遇台阶靠"卡住→先试着跳、跳不上再随机侧移"脱困。3 格（1.5m）陡坎对未进化耄耋（跳 0.625m）
   过不去，但缓坡走廊是 1 格坡度可绕行；偶尔仍会在断崖边绕路。
3. 水面是半透明平面（无折射/波动/流动），雨是点精灵，无音效。
4. 角色为方块人（头/身/四肢），头部贴图是 16×16 占位像素图；动作是程序化缩放/前倾，没有骨骼动画。
5. 移动端有虚拟摇杆 + 4 按钮，但没做多指手势（双指缩放）、震动反馈，摇杆无死区/加速曲线。
6. 摔落伤害按"腾空最高点 - 落点"算落差；若中途被哈气打断跳跃（`vy=0`）会直接计入当前高度，属预期行为。
