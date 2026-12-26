---
title: Unity 2D RPG 架构演进与开发日志
image: "cover.jpg"
published: 2026-11-25
updated: 2026-12-07
description: "记录 Unity 2D RPG 项目的开发日志"
tags: [Unity, C#, 2D RPG, 架构设计, 开发日志]
category: 游戏开发
draft: false
pinned: true
---

> 本日志持续更新，记录 Unity 2D RPG 项目每节核心机制的**底层设计思想**与**全局因果时序图**（最新进度在最上方）。

---

## 2026-12-07 (下) · 碎片章节收官：统一攻击数据包（AttackData）

> **核心思想**：**“参数对象化（AttackData）+ 消除重复结算逻辑”**——把散落在近战（`Entity_Combat`）与脱手技能（`SkillObject_Base`）两处的物理、暴击、元素与异常状态计算收拢进 `Entity_Stats.GetAttackData(scaleData)`，让所有伤害来源共用同一份标准化的 `AttackData` 结算包。

```mermaid
sequenceDiagram
    autonumber
    participant Combat as 近战: Entity_Combat
    participant SkillObj as 技能: SkillObject_Base
    participant Stats as 数值中台: Entity_Stats
    participant Target as 受击方: IDamagable & StatusHandler

    par 两条战线共用同一套公式
        Combat->>Stats: 1a. GetAttackData(basicAttackScale)
    and
        SkillObj->>Stats: 1b. GetAttackData(damageScaleData)
    end

    Stats-->>Combat: 返回 AttackData (物理/暴击/元素/EffectData)
    Stats-->>SkillObj: 返回 AttackData (物理/暴击/元素/EffectData)

    Combat->>Target: 2a. TakeDamage(...) + ApplyStatusEffect(...)
    SkillObj->>Target: 2b. TakeDamage(...) + ApplyStatusEffect(...)
```

---

## 2026-12-07 · 跨技能联动（冲刺召唤碎片与爆炸元素染色）

> **核心思想**：**“纯净工厂接口（`CreateRawShard`）+ 跨树升级继承”**——`Skill_Base` 缓存 `skillManager` 打通技能间横向调用；`Skill_Shard` 额外暴露不污染 `currentShard` 与二段传送状态的 `CreateRawShard()` 供 `Skill_Dash` 借用，同时在内部检测碎片树是否已解锁追踪，实现“点亮冲刺树 + 点亮碎片追踪 = 冲刺留下的碎片自动追踪敌人”，并在爆炸时按 `usedElement` 动态染色特效。

```mermaid
sequenceDiagram
    autonumber
    participant State as Player_DashState
    participant Dash as Skill_Dash
    participant Mgr as Player_SkillManager
    participant ShardSkill as Skill_Shard
    participant ShardObj as SkillObject_Shard
    participant VFX as Player_VFX (Entity_VFX)

    State->>Dash: 1. Enter() / Exit() 触发 OnStartEffect / OnEndEffect
    Dash->>Mgr: 2. 访问 skillManager.shard (来自 Skill_Base)
    Dash->>ShardSkill: 3. CreateRawShard() (不修改 currentShard 状态)
    ShardSkill->>ShardSkill: 4. 检查 Shard_MoveToEnemy / MultiCast 是否解锁 (canMove)
    ShardSkill->>ShardObj: 5. SetupShard(this, detonateTime, canMove, shardSpeed)
    opt canMove == true
        ShardObj->>ShardObj: 6. MoveTowardsClosestTarget() 自动追踪最近敌人
    end
    Note over ShardObj,VFX: 碰撞敌人或超时引爆
    ShardObj->>ShardObj: 7. DamageEnemiesInRadius() 记录 usedElement
    ShardObj->>VFX: 8. GetElementColor(usedElement) 为爆炸特效染色
```

---

## 2026-12-04 (下) · 技能伤害缩放与元素结算接入（DamageScaleData 注入）

> **核心思想**：**“数据管道复用 + 上下文打包注入”**——脱手技能物体不再写死假伤害（`1, 1`），而是通过 `UpgradeData -> Skill_Base -> SkillObject_Shard.SetupShard(this)` 链路把 `playerStats` 与 `damageScaleData` 注入基类 `SkillObject_Base`，直接复用 `Entity_Stats` 的物理/暴击/元素公式与 `Entity_StatusHandler` 异常状态管线。

```mermaid
sequenceDiagram
    autonumber
    participant SO as Skill_DataSO (UpgradeData)
    participant Skill as Skill_Shard (Skill_Base)
    participant Shard as SkillObject_Shard
    participant Base as SkillObject_Base
    participant Stats as Entity_Stats (Player)
    participant Target as 目标: IDamagable & StatusHandler

    Note over SO,Skill: 解锁时注入缩放配置
    SO->>Skill: 1. SetSkillUpgrade(upgradeData) 写入 damageScaleData

    Note over Skill,Shard: 施法生成时打包注入上下文
    Skill->>Shard: 2. SetupShard(this) 传入 Skill_Shard 引用
    Shard->>Base: 3. 绑定 playerStats 与 damageScaleData

    Note over Base,Target: 爆炸结算 (DamageEnemiesInRadius)
    Base->>Stats: 4. GetPhysicalDamage(out isCrit, scale) & GetElementalDamage(out element, scale)
    Base->>Base: 5. 构造 ElementalEffectData(playerStats, damageScaleData)
    Base->>Target: 6. TakeDamage(physical, elemental, element)
    opt element != ElementType.None
        Base->>Target: 7. Entity_StatusHandler.ApplyStatusEffect(element, effectData)
    end
```

---

## 2026-12-04 · 碎片传送与生命回溯（两段式状态机 + OnExplode 观察者兜底）

> **核心思想**：**“两段式技能状态（`currentShard == null`）+ `OnExplode` 事件兜底”**——第一次施法只放信标与快照血量、故意不进冷却；第二次施法完成位置互换、原地引爆与血量回溯后再进冷却；若信标在 10 秒内被敌人踩爆或超时自毁，则通过 `SkillObject_Shard.OnExplode` 事件回调触发 `ForceCooldown()` 兜底进入冷却。

```mermaid
sequenceDiagram
    autonumber
    actor Player as 玩家按 Spell 键
    participant Skill as Skill_Shard
    participant Shard as SkillObject_Shard (信标)
    participant PlayerObj as Player.cs
    participant Health as Entity_Health

    alt 第一段：currentShard == null (放置信标)
        Player->>Skill: 1a. TryUseSkill() -> HandleShardTeleport / HealthRewind
        Skill->>Shard: 2a. CreateShard(shardExistDuration = 10s)
        Skill->>Shard: 3a. 订阅 currentShard.OnExplode += ForceCooldown
        opt HealthRewind 分支
            Skill->>Health: 4a. GetHealthPercent() 快照当前血量百分比
        end
        Note over Skill: 此时暂不触发 SetSkillCooldown()，等待二段传送
    else 第二段：currentShard != null (换位回溯)
        Player->>Skill: 1b. 再次按下 Spell 键
        Skill->>Shard: 2b. 把碎片挪到玩家原位置并立刻 Explode()
        Skill->>PlayerObj: 3b. TeleportPlayer(shardPosition) 瞬移到碎片处
        opt HealthRewind 分支
            Skill->>Health: 4b. SetHealthToPercent(savedHealthPercent) 回溯血量
        end
        Skill->>Skill: 5b. SetSkillCooldown() 正式进入冷却
    else 兜底：未传送但碎片提前被踩爆/超时
        Shard->>Skill: OnExplode?.Invoke() -> ForceCooldown() 补触发冷却并退订
    end
```

---

## 2026-12-03 (下) · 碎片追踪与多重充能（TryUseSkill 统一入口与充能循环）

> **核心思想**：**“统一入口路由 + 单实例后台充能循环”**——在基类 `Skill_Base` 抽象出 `TryUseSkill()`，让输入层只管调用不管分支；而多重施法（`Shard_MultiCast`）绕开单次冷却锁，改用 `currentCharge` 计数 + `isRecharging` 保护的 `while` 协程循环，实现“边用边充、互不打断”的充能制体验。

```mermaid
sequenceDiagram
    autonumber
    actor Player as 玩家按下 Spell 键
    participant Input as Player.cs
    participant ShardSkill as Skill_Shard (TryUseSkill)
    participant Recharge as 协程: ShardRecharingCo
    participant Obj as SkillObject_Shard
    participant Base as SkillObject_Base

    Player->>Input: 1. Input.Player.Spell.performed
    Input->>ShardSkill: 2. TryUseSkill() -> CanUseSkill()
    alt 解锁分支: Shard (普通) / Shard_MoveToEnemy (追踪)
        ShardSkill->>Obj: 3a. CreateShard() 生成碎片
        opt Shard_MoveToEnemy
            Obj->>Base: 4a. FindClosestTarget() 搜索 10m 内最近敌人
            Note over Obj: Update() 中 Vector2.MoveTowards 追踪目标
        end
        ShardSkill->>ShardSkill: 5a. SetSkillCooldown() 进入普通冷却
    else 解锁分支: Shard_MultiCast (多重充能)
        ShardSkill->>ShardSkill: 3b. 校验 currentCharge > 0
        ShardSkill->>Obj: 4b. CreateShard() + MoveTowardsClosestTarget()
        ShardSkill->>ShardSkill: 5b. currentCharge-- (不触发 SetSkillCooldown)
        opt isRecharging == false
            ShardSkill->>Recharge: 6b. 启动后台充能循环 (不打断已有循环)
            loop while (currentCharge < maxCharge)
                Recharge->>Recharge: 等待 cooldown 秒后 currentCharge++
            end
        end
    end
```

---

## 2026-12-03 · 碎片解锁、默认解锁与级联互斥锁

> **核心思想**：**“零值哨兵 `None` + 递归级联封锁”**——在 `SkillUpgradeType` 首位引入 `None = 0` 作为未解锁哨兵，让 `Skill_Base.CanUseSkill()` 天然拦截未学习技能；同时通过 `unlockedByDefault` 在 `Start()` 自动解锁初始技能，并在互斥锁触发时沿 `UI_TreeConnectHandler.GetChildNodes()` 递归封锁整条冲突子分支。

```mermaid
sequenceDiagram
    autonumber
    participant Node as UI_TreeNode
    participant SO as Skill_DataSO
    participant Handler as UI_TreeConnectHandler
    participant Conflict as 冲突分支子节点
    participant Mgr as Player_SkillManager
    participant Skill as Skill_Base (Dash / Shard)

    Note over Node,SO: 默认解锁流程 (Start)
    Node->>SO: 1. 检查 unlockedByDefault
    opt unlockedByDefault == true
        Node->>Node: 2. 自动调用 Unlock()
        Node->>Mgr: 3. GetSkillByType(skillType)
        Mgr-->>Node: 返回对应 Skill_Base
        Node->>Skill: 4. SetSkillUpgrade(upgradeData) 脱离 None 状态
    end

    Note over Node,Conflict: 互斥分支级联封锁 (Unlock -> LockConflictNodes)
    Node->>Conflict: 5. LockChildNodes() 置 isLocked = true
    Conflict->>Handler: 6. GetChildNodes() 获取所有下游子节点
    Handler-->>Conflict: 返回子节点数组，递归封锁整条支线

    Note over Skill: 技能释放前安检 (CanUseSkill)
    Skill->>Skill: 7. 若 upgradeType == SkillUpgradeType.None 直接返回 false
```

---

## 2026-12-02 (下) · 碎片技能对象（控制器与脱手实体分离）

> **核心思想**：**“技能控制器（Skill_Base）与脱手实体（SkillObject_Base）分离”**——`Skill_Shard` 留在玩家身上只管“何时生成、注入参数”，真正飞在场景里的 `SkillObject_Shard` 独立拥有碰撞与定时引爆生命周期，并通过 `SkillObject_Base` 复用通用 AOE 索敌与 `IDamagable` 结算逻辑。

```mermaid
sequenceDiagram
    autonumber
    actor Player as 玩家按下 Spell 键
    participant Input as Player.cs (InputSystem)
    participant Skill as Skill_Shard (Skill_Base)
    participant Shard as SkillObject_Shard (Prefab)
    participant Base as SkillObject_Base (AOE 基类)
    participant Enemy as 敌人 (IDamagable)

    Player->>Input: 1. Input.Player.Spell.performed
    Input->>Skill: 2. skillManager.shard.CreateShard()
    Skill->>Shard: 3. Instantiate 碎片预制体，SetupShard(detonateTime)
    Shard->>Shard: 4. Invoke("Explode", detonateTime) 挂载定时引爆

    alt 敌人提前撞上碎片
        Enemy->>Shard: 5a. OnTriggerEnter2D 检测到 Enemy 组件
        Shard->>Shard: 6a. 立刻调用 Explode()
    else 倒计时结束
        Shard->>Shard: 5b. Invoke 定时触发 Explode()
    end

    Shard->>Base: 7. DamageEnemiesInRadius(transform, checkRadius)
    Base->>Enemy: 8. Physics2D.OverlapCircleAll 索敌 -> TakeDamage()
    Shard->>Shard: 9. Instantiate(vfxPrefab) & Destroy(gameObject)
```

---

## 2026-12-02 · 冲刺能力设置与残影特效（UpgradeData 打包与生命周期钩子）

> **核心思想**：**“数据打包注入 + 状态生命周期钩子”**——将 `upgradeType` 与 `cooldown` 打包进 `UpgradeData`，让不同升级分支自带独立冷却；`Player_DashState` 不直接写克隆/碎片判断，只在 `Enter()` 与 `Exit()` 敲响 `OnStartEffect()` / `OnEndEffect()` 两个钩子，同时用 `Player_VFX` 协程按间隔采样当前 `sr.sprite` 生成渐变残影。

```mermaid
sequenceDiagram
    autonumber
    participant State as Player_DashState
    participant Dash as Skill_Dash (Skill_Base)
    participant VFX as Player_VFX (继承 Entity_VFX)
    participant Echo as VFX_ImageEcho (VFX_AutoController)

    State->>Dash: 1. Enter() 触发 OnStartEffect()
    Dash->>Dash: 2. Unlocked() 校验当前 upgradeType (Start 分支)
    Note over Dash: 命中 CloneOnStart / ShardOnStart 则触发对应生成

    State->>VFX: 3. DoImageEchoEffect(dashDuration)
    loop 每隔 imageEchoInterval (0.05s)
        VFX->>Echo: 4. Instantiate 残影预制体，同步当前 sr.sprite
        Echo->>Echo: 5. Start() 启动 FadeCo() 逐帧降低 Alpha 并定时销毁
    end

    State->>Dash: 6. Exit() 触发 OnEndEffect()
    Dash->>Dash: 7. Unlocked() 校验 Arrival 分支 (到达时生成)
```

---

## 2026-12-01 (下) · 技能解锁打通（枚举路由连接 UI 与 SkillManager）

> **核心思想**：**“枚举契约 + 路由分发”**——用 `SkillType`（哪个技能）与 `SkillUpgradeType`（升级到哪个分支）两个枚举作为 UI 配置与玩法逻辑之间的唯一语言；`UI_TreeNode` 解锁时不直接引用具体技能脚本，而是通过 `UI_SkillTree.skillManager.GetSkillByType(...)` 路由到基类 `Skill_Base`，实现 UI 层与玩法层的彻底解耦。

```mermaid
sequenceDiagram
    autonumber
    actor Player as 玩家点击技能节点
    participant Node as UI_TreeNode
    participant SO as 资产: Skill_DataSO
    participant Tree as UI_SkillTree
    participant Mgr as Player_SkillManager
    participant Skill as Skill_Base (如 Skill_Dash)

    Note over Tree,Mgr: UI_SkillTree.Awake() 通过 FindAnyObjectByType 绑定 Player_SkillManager
    Player->>Node: 1. OnPointerDown -> CanBeUnlock() 通过
    Node->>Node: 2. Unlock() 扣点、亮图标、锁互斥节点
    Node->>SO: 3. 读取 skillData.skillType & upgradeType
    Node->>Tree: 4. 访问 skillTree.skillManager
    Tree->>Mgr: 5. GetSkillByType(skillData.skillType)
    Mgr-->>Node: 6. switch 路由返回对应的 Skill_Base 实例
    Node->>Skill: 7. SetSkillUpgrade(skillData.upgradeType) 写入当前升级分支
```

---

## 2026-12-01 · 技能管理与冷却系统（时间戳冷却与 Skill_Base 基类）

> **核心思想**：**“时间戳差值冷却（O(1) 零轮询）+ 技能管理器统一分发”**——`Skill_Base` 不在 `Update()` 里每帧减计时器，而是只记录 `lastTimeUsed = Time.time`，用 `Time.time < lastTimeUsed + cooldown` 按需判定，并在 `Awake()` 预扣一次 `cooldown` 确保开局技能即刻可用；`Player_SkillManager` 作为玩家技能中枢，供所有 `PlayerState` 统一查询与触发冷却。

```mermaid
sequenceDiagram
    autonumber
    actor Player as 玩家按下 Dash 键
    participant State as PlayerState (Update)
    participant Mgr as Player_SkillManager
    participant Dash as Skill_Dash (继承 Skill_Base)
    participant SM as StateMachine

    Note over Dash: 游戏启动 Awake(): lastTimeUsed -= cooldown (确保开局不进 CD)

    Player->>State: 1. Input.Player.Dash.WasPressedThisFrame()
    State->>State: 2. 调用 CanDash()
    State->>Dash: 3. skills.dash.CanUseSkill() -> OnCooldown()
    alt Time.time < lastTimeUsed + cooldown (冷却中)
        Dash-->>State: 返回 false，拦截冲刺
    else 冷却完毕
        Dash-->>State: 返回 true
        State->>Dash: 4. SetSkillCooldown() 记录 lastTimeUsed = Time.time
        State->>SM: 5. ChangeState(player.dashState) 切入冲刺状态
    end
```

---

## 2026-11-30 (下) · 技能树开关集成与代码重构（章节收官）

> **核心思想**：**“非激活查找 `GetComponentInChildren(true)` + 面板关闭防残影”**——用 `includeInactive = true` 解决默认隐藏面板的引用获取问题；开关切换时同步强制隐藏 `skillToolTip` 防止悬停弹窗残留；同时将 `GetColoredText` 上提至基类 `UI_ToolTip` 完成跨子类复用。

```mermaid
sequenceDiagram
    autonumber
    actor Player as 玩家按下快捷键
    participant Input as PlayerInputSet
    participant PlayerScript as Player.cs
    participant UI as UI (总管中介)
    participant Tree as UI_SkillTree (默认隐藏)
    participant Node as UI_TreeNode (OnDisable)
    participant Tip as UI_SkillToolTip

    Note over UI,Tree: 初始化阶段 (Awake)
    UI->>Tree: 1. GetComponentInChildren<UI_SkillTree>(true) 穿透隐藏状态获取引用
    Tip->>Tree: 2. ui.GetComponentInChildren<UI_SkillTree>(true) 同理获取引用

    Note over Player,Tip: 运行时切换开关
    Player->>Input: 3. 触发 ToggleSkillTreeUI.performed
    Input->>PlayerScript: 4. 回调触发 ui.ToggleSkillTreeUI()
    UI->>UI: 5. skillTreeEnabled = !skillTreeEnabled
    UI->>Tree: 6. SetActive(skillTreeEnabled) 显示或隐藏技能树
    UI->>Tip: 7. ShowToolTip(false, null) 强制收起残留弹窗
    opt 面板被关闭时
        Tree-->>Node: 8. 触发 OnDisable() 复位锁定/已解锁节点颜色
    end
```

---

## 2026-11-30 · 技能树最终修饰（连线递归点亮、渲染层级与互斥闪烁）

> **核心思想**：**“中介者解耦 + 递归拓扑注入”**——`UI_SkillToolTip` 改经由 `UI` 中介者获取 `UI_SkillTree` 解除父子层级强绑定；`UI_SkillTree.Start()` 从根节点递归排版并把“父连线 Image”向下注入给子节点，同时用 `SetAsLastSibling()` 保证图标永远压在连线之上；点击锁死节点时用协程防抖触发红橙警示闪烁。

```mermaid
sequenceDiagram
    autonumber
    participant Tree as UI_SkillTree (Start)
    participant Handler as 父节点: UI_TreeConnectHandler
    participant Conn as 线段: UI_TreeConnection
    participant ChildHandler as 子节点: UI_TreeConnectHandler
    participant Node as 子节点: UI_TreeNode
    participant Tip as 提示框: UI_SkillToolTip

    Note over Tree,ChildHandler: 游戏启动：递归排版 + 注入连线引用
    Tree->>Handler: 1. UpdateAllConnections()
    Handler->>Conn: 2. DirectionConnect(dir, len, rotation)
    Handler->>ChildHandler: 3. setPosition() & SetConnectionImage(img)
    Handler->>ChildHandler: 4. SetAsLastSibling() 确保节点图层压在连线上方
    Handler->>ChildHandler: 5. 递归调用 UpdateAllConnections()

    Note over Node,Tip: 运行时交互：解锁点亮连线 / 点击锁死节点警示
    alt 满足条件并点击解锁
        Node->>ChildHandler: 6a. UnlockConnectionImage(true) 点亮父连线为白色
    else 节点已被互斥锁死 (isLocked)
        Node->>Tip: 6b. LockedSkillEffect() 协程防抖，红橙交替闪烁 3 次
    end
```

---

## 2026-11-29 · 技能树解锁系统（前置依赖、互斥锁与动态富文本提示）

> **核心思想**：**“数据依赖图 + 树级账房”**——每个节点只管声明自己的前置（`neededNodes`）与互斥（`conflictNodes`），技能点余额收归 `UI_SkillTree` 统一记账；Tooltip 从“读静态 SO”升级为“读运行时节点引用”，用 `StringBuilder` + 富文本实时着色每一项解锁条件。

```mermaid
sequenceDiagram
    autonumber
    actor Mouse as 玩家鼠标
    participant Node as 节点: UI_TreeNode
    participant Tree as 账房: UI_SkillTree
    participant Conflict as 互斥节点: conflictNodes
    participant Tip as 提示框: UI_SkillToolTip

    Mouse->>Node: 1. 悬停 OnPointerEnter
    Node->>Tip: 2. ShowToolTip(true, rect, this) 传入自身引用
    alt 节点已被互斥锁定 (isLocked == true)
        Tip->>Tip: 3a. 显示重要提示色 lockedSkillText
    else 正常待解锁/已解锁
        Tip->>Tree: 3b. EnoughSkillPoints(cost) 检查点数是否足够
        Tip->>Tip: 4b. 遍历 neededNodes.isUnlocked & conflictNodes 用 StringBuilder 拼装富文本着色
    end

    Mouse->>Node: 5. 点击 OnPointerDown
    Node->>Node: 6. CanBeUnlock() 校验: 未解锁且未锁定 + 点数够 + 前置全通 + 无互斥已解锁
    alt 校验通过
        Node->>Node: 7. isUnlocked = true & 点亮图标 (Color.white)
        Node->>Tree: 8. RemoveSkillPoints(cost) 扣除技能点
        Node->>Conflict: 9. LockConflictNodes() 将互斥节点标记为 isLocked = true
    end
```

---

## 2026-11-27 · 技能树连接（UI_TreeConnectHandler 与坐标空间转换）

> **核心思想**：在编辑器态利用 `OnValidate()` 实现**声明式拓扑排版**（只配方向与长度，自动算坐标吸附子节点）；跨越不同 UI 层级定位时，用 `RectTransformUtility.ScreenPointToLocalPointInRectangle` 完成父级局部坐标系的精准映射。

```mermaid
sequenceDiagram
    autonumber
    actor Dev as 开发者 (Inspector 调参)
    participant Handler as 父节点: UI_TreeConnectHandler
    participant Conn as 线段: UI_TreeConnection
    participant Util as Unity RectTransformUtility
    participant Child as 子节点: UI_TreeConnectHandler

    Dev->>Handler: 1. 修改 connectionDetails (方向/长度/子节点)
    Note over Dev,Handler: 编辑器自动触发 OnValidate()
    Handler->>Handler: 2. 校验配置数组与线段数组长度一致
    Handler->>Handler: 3. UpdateConnections() 遍历每条连接
    Handler->>Conn: 4. GetConnectionPoint(rect) 读取线段末端点
    Conn->>Util: 5. ScreenPointToLocalPointInRectangle(rect.parent, 末端点.position)
    Util-->>Handler: 返回父容器坐标系下的 localPoint
    Handler->>Conn: 6. DirectionConnect(direction, length) 旋转角度 & 拉伸宽度
    Handler->>Child: 7. setPosition(localPoint) 将子节点吸附到末端
```

---

## 2026-11-26 · 技能树工具提示（UI_ToolTip 继承与屏幕防溢出）

> **核心思想**：用**基类封装定位与边界算法、子类填充业务文案**（模板方法/继承复用）；隐藏弹窗时用“移出屏幕外”替代 `SetActive(false)`，保留 LayoutGroup 的实时尺寸计算能力。

```mermaid
sequenceDiagram
    autonumber
    actor Mouse as 玩家鼠标
    participant Node as UI_TreeNode (触发源)
    participant UI as UI (中枢中介)
    participant SkillTip as 子类: UI_SkillToolTip
    participant BaseTip as 基类: UI_ToolTip

    Mouse->>Node: 1. 滑入节点 OnPointerEnter
    Node->>UI: 2. 通过父级引用访问 ui.skillToolTip
    UI-->>Node: 返回弹窗实例
    Node->>SkillTip: 3. ShowToolTip(true, rect, skillData)
    SkillTip->>BaseTip: 4. base.ShowToolTip(true, rect)
    BaseTip->>BaseTip: 5. UpdatePosition: 根据屏幕中线左右翻转 + 上下边界钳制
    SkillTip->>SkillTip: 6. 填充技能名、描述、点数需求 (TMP_Text)

    Mouse->>Node: 7. 滑出节点 OnPointerExit
    Node->>SkillTip: 8. ShowToolTip(false, rect)
    SkillTip->>BaseTip: 9. base.ShowToolTip(false, rect)
    BaseTip->>BaseTip: 10. 坐标流放至 (9999, 9999) 实现无损隐藏
```

---

## 2026-11-25 · 技能数据（Skill_DataSO 与 OnValidate 自动化）

> **核心思想**：用 `OnValidate()` 把数据资产（ScriptableObject）的变更实时投影到编辑器视口中，实现零运行成本的所见即所得（WYSIWYG）工作流。

```mermaid
sequenceDiagram
    autonumber
    actor Dev as 开发者 (Unity Editor)
    participant SO as 资产: Skill_DataSO (.asset)
    participant Node as 节点脚本: UI_TreeNode
    participant Img as 子物体: Image (skillIcon)
    participant Hierarchy as Unity 层级面板 (GameObject)

    Dev->>SO: 1. CreateAssetMenu 创建技能数据资产 (如 Time Echo)
    Dev->>Node: 2. 将 SO 拖拽赋值给 Inspector 的 skillData 字段
    Note over Dev,Node: 编辑器检测到序列化字段变动，自动触发 OnValidate()
    Node->>Node: 3. 判空校验: if (skillData == null) return
    Node->>SO: 4. 读取 displayName 与 icon
    Node->>Node: 5. 同步 skillName = skillData.displayName
    Node->>Img: 6. 自动替换图标 skillIcon.sprite = skillData.icon
    Node->>Hierarchy: 7. 自动重命名物体为 "UI TreeNode - Time Echo"
```

---

## 2026-11-24 · 技能树节点 UI（UI_TreeNode 与 EventSystems）

> **核心思想**：以状态为核心的视觉驱动（State-Driven Visual），用 `IPointerEnter/Exit/Down` 接口契约替代臃肿的普通 Button 组件。

```mermaid
sequenceDiagram
    autonumber
    actor Mouse as 玩家鼠标
    participant EventSys as Unity EventSystem (Raycaster)
    participant Node as UI_TreeNode
    participant Img as UI Image (skillIcon)
    participant FutureMgr as [后续对接] Player_SkillManager

    Note over Node,Img: 初始化: Awake -> 设置置灰颜色 (#9F9797)

    rect rgb(240, 248, 255)
    Note over Mouse,Img: 交互阶段 1：悬停探测 (IPointerEnter / Exit)
    Mouse->>EventSys: 鼠标光标移入节点范围
    EventSys->>Node: 触发 OnPointerEnter(eventData)
    Node->>Node: 检查 isUnlocked == false
    Node->>Img: UpdateIconColor(微亮高亮 Color.white * 0.9f)
    
    Mouse->>EventSys: 鼠标移出节点范围
    EventSys->>Node: 触发 OnPointerExit(eventData)
    Node->>Img: UpdateIconColor(恢复上次的颜色 lastColor)
    end

    rect rgb(255, 250, 240)
    Note over Mouse,FutureMgr: 交互阶段 2：点击解锁 (IPointerDown)
    Mouse->>EventSys: 鼠标左键点击节点
    EventSys->>Node: 触发 OnPointerDown(eventData)
    Node->>Node: CanBeUnlocked 校验 (未解锁 且 未被上锁)
    alt 条件不满足 (已解锁或被锁死)
        Node-->>Mouse: 拒绝解锁
    else 满足解锁条件
        Node->>Node: Unlock() -> isUnlocked = true
        Node->>Img: UpdateIconColor(常驻白光 Color.white)
        Node->>FutureMgr: 通知 SkillManager 激活对应技能逻辑
    end
    end
```

---

## 2026-11-23 · StatSystem 完结：ScriptableObject 数据驱动预设

> **核心思想**：逻辑写在组件里，数据落在资产（SO）上；用数据驱动代替手动配参，用 `[ContextMenu]` 右键菜单工具提升研发管线效率。

```mermaid
sequenceDiagram
    autonumber
    actor Dev as 策划/开发者
    participant SO as 数据配置单: Stat_SetupSO (.asset)
    participant EntityStats as 实体属性网关: Entity_Stats
    participant StatObj as 具体属性: Stat (如 maxHealth)

    Dev->>SO: 1. 创建独立资产配置 (如 Skeleton.asset / Player.asset)
    Dev->>EntityStats: 2. 将 SO 拖拽挂载到 Inspector 的 defaultStatSetup
    Dev->>EntityStats: 3. 右键点击组件菜单 [ContextMenu: ApplyDefaultStatSetup]
    EntityStats->>EntityStats: 4. 校验 defaultStatSetup != null
    
    rect rgb(240, 248, 255)
    Note over EntityStats,StatObj: 批量属性刷入 (SetBaseValue)
    EntityStats->>StatObj: 5. resources.maxHealth.SetBaseValue(SO.maxHealth)
    EntityStats->>StatObj: 6. offense.damage.SetBaseValue(SO.damage)
    EntityStats->>StatObj: 7. ...遍历四大属性组灌注基础数值
    end
```

---

## 2026-11-22 · 状态修正系统与可互动增益对象（Stat Modifiers & Object Buff）

> **核心思想**：修饰符列表实现数值可逆，脏标记（Dirty Flag）杜绝重复计算；道具隐身充当计时沙漏，用完自毁不留垃圾。

```mermaid
sequenceDiagram
    autonumber
    actor Player as 玩家 (带 Collider2D)
    participant BuffObj as 场景道具: Object_Buff
    participant Stats as 实体属性: Entity_Stats
    participant StatObj as 具体属性: Stat (如 Damage)

    Player->>BuffObj: 1. 触发 OnTriggerEnter2D
    BuffObj->>BuffObj: 2. canBeUsed 校验防重入
    BuffObj->>BuffObj: 3. 启动协程 BuffCoroutine(duration)
    BuffObj->>BuffObj: 4. sr.color = Color.clear (视觉隐形伪装被吃)
    
    rect rgb(240, 248, 255)
    Note over BuffObj,StatObj: 步骤 A：注入状态修正 (ApplyBuff: true)
    BuffObj->>Stats: 5. GetStatByType(buff.type)
    Stats-->>BuffObj: 路由并返回具体的 Stat 实例
    BuffObj->>StatObj: 6. AddModifier(value, buffName)
    StatObj->>StatObj: 7. 存入 List<StatModifier>，标记 needToRecalculate = true (立脏标记)
    end

    rect rgb(255, 250, 240)
    Note over Player,StatObj: 步骤 B：按需惰性求值 (Lazy Evaluation)
    Player->>StatObj: 8. 玩家挥刀调用 GetValue()
    StatObj->>StatObj: 9. 发现脏标记为 true -> 遍历 Modifier 计算 baseValue + 修正值
    StatObj->>StatObj: 10. 缓存 finalValue，重置 needToRecalculate = false
    StatObj-->>Player: 返回最新强化后的数值
    end

    rect rgb(255, 240, 245)
    Note over BuffObj,StatObj: 步骤 C：到期卸载与清理 (ApplyBuff: false)
    Note over BuffObj: 11. yield return new WaitForSeconds(duration) 倒计时结束
    BuffObj->>StatObj: 12. RemoveModifier(buffName) (通过名称精准剔除)
    StatObj->>StatObj: 13. 再次立脏标记 needToRecalculate = true
    BuffObj->>BuffObj: 14. Destroy(gameObject) 彻底销毁道具自身
    end
```

---

## 2026-11-18 · 生命回复与攻击速度同步（Health Regen & Attack Speed）

> **核心思想**：以动画速度为唯一真理，将手感节奏全权委托给帧事件；只改动画机播放速率，命中判定与收招硬直自然等比例压缩。

```mermaid
sequenceDiagram
    autonumber
    actor Player as 玩家输入
    participant State as Player_BasicAttackState
    participant BaseState as EntityState
    participant Stats as Entity_Stats (offense)
    participant Anim as Unity Animator
    participant Combat as Entity_Combat (Animation Trigger)

    Player->>State: 1. 按下普通攻击
    State->>State: 2. Enter() 进入攻击状态
    State->>BaseState: 3. 调用 SyncAttackSpeed()
    BaseState->>Stats: 4. 读取 offense.attackSpeed.GetValue()
    Stats-->>BaseState: 返回攻速数值 (如 1.5f)
    BaseState->>Anim: 5. SetFloat("attackSpeedMultiplier", 1.5f)
    Note over Anim: 6. Animator 检测到 Speed Parameter<br/>攻击动画以 1.5 倍速播放
    Anim->>Combat: 7. 动画帧事件提早触发：AnimationTrigger()<br/>(命中检测与伤害结算更快到来)
    Anim->>State: 8. 动画结束帧提早触发：AnimationFinishTrigger()<br/>(提前解除硬直，切回移动或连招)
```

---

## 2026-11-18 · 电击状态效果（Electrify / Lightning）

> **核心思想**：连续施压刷新窗口，蓄力爆发一次结清——用协程生命周期管理实现防抖与时间刷新，用累积阈值模式将多次小攻击转化为爆发雷罚。

```mermaid
sequenceDiagram
    autonumber
    participant AttackerCombat as 攻击方: Entity_Combat
    participant TargetStats as 受击方: Entity_Stats
    participant TargetHandler as 受击方: Entity_StatusHandler
    participant TargetVFX as 受击方: Entity_VFX
    participant TargetHealth as 受击方: Entity_Health

    AttackerCombat->>TargetHandler: 1. ApplyStatusEffect(Lightning) 尝试上雷属性
    TargetHandler->>TargetHandler: 2. CanBeApplied: 检查自身（无状态 或 已是电击可充能）
    TargetHandler->>TargetStats: 3. GetElementalResistance(Lightning) 查雷抗性
    TargetStats-->>TargetHandler: 返回抗性，折算出 finalCharge
    TargetHandler->>TargetHandler: 4. currentCharge += finalCharge (累加电荷)

    alt 电荷未满 (currentCharge < maximumCharge)
        TargetHandler->>TargetHandler: 5a. StopCoroutine (若已有旧倒计时则打断)
        TargetHandler->>TargetHandler: 6a. StartCoroutine(ElectrifyEffectCo) 重新计时
        TargetHandler->>TargetVFX: 7a. PlayOnStatusVfx (维持黄光闪烁)
    else 电荷蓄满 (currentCharge >= maximumCharge)
        TargetHandler->>TargetHandler: 5b. DoLightningStrike(damage) 触发雷罚
        TargetHandler->>TargetHealth: 6b. ReduceHp(damage) 扣除巨额爆发血量
        TargetHandler->>TargetHandler: 7b. Instantiate 落雷特效
        TargetHandler->>TargetHandler: 8b. StopElectrifyEffect 清零电荷 & 恢复状态
    end
```
