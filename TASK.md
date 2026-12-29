# 任务说明：烘焙自提时段预约小程序 · 重构迁移（中等）

> 本题包用于「微信小程序·重构迁移」工程评测。目标：把门店自提时段与订单核销模块从「页面直接拼装 + 旧版回调式全局缓存」迁移为「纯函数业务核心 + 原子接口层 + 增量视图适配层」，同时保留已有的页面与接口联动功能。

## 1. 背景与业务对象

一家社区烘焙店提供门店自提服务。业务数据分为两类：

- **自提时段 `slot`**：`{ id, label, startMinute, endMinute, capacity }`，其中 `startMinute`/`endMinute` 为当天逻辑分钟数（如 540 表示 09:00），`capacity` 为该时段最大自提名额。
- **自提订单 `order`**：`{ id, orderNo, customer, slotId, status, pickupCode, revision }`：
  - `status` 取值：`booked`（已预约）、`picked`（已取餐）、`cancelled`（已取消）。
  - `pickupCode` 为 6 位数字自提码字符串。
  - `revision` 为改期次数（非负整数，可缺省视为 0）。

默认 4 个时段（各模块导出的 `DEFAULT_SLOTS`）：

| id | label | startMinute | endMinute | capacity |
| --- | --- | --- | --- | --- |
| s1 | 09:00 时段 | 540 | 570 | 10 |
| s2 | 09:30 时段 | 570 | 600 | 6 |
| s3 | 10:00 时段 | 600 | 630 | 4 |
| s4 | 10:30 时段 | 630 | 660 | 8 |

初始工程位于 `workspace/miniprogram/`，已具备页面骨架、基础列表与模拟接口，但迁移过程中遗留了多处规则与状态一致性缺陷：基本列表能显示，部分订单操作在简单场景能跑通，但在满员并发、时间窗边界、参数优先级、不可变更新与页面增量刷新等场景不符合下方契约。请阅读本契约修复或重构实现，使独立 verifier 全部通过。

## 2. 运行环境约束

- 微信小程序原生工程结构（`miniprogram/app.json`、`project.config.json`、WXML/WXSS/JS）。
- 业务逻辑模块为 CommonJS（`.cjs` 或 `.js` 均可 `require`），**不得依赖 `wx` 全局对象**（页面文件除外），以便在 Node.js ≥ 18 环境直接评测。
- **零 npm 运行时依赖**（不得引入第三方 npm 包）；WXSS 只允许使用 `rpx` 单位（不得出现裸 `px` 数值）。

## 3. 模块接口契约

### 3.1 `miniprogram/utils/schedule.cjs`（纯函数业务核心）

导出：`DEFAULT_SLOTS`、`STATUSES`（`["booked","picked","cancelled"]`）、`activeCount`、`remainingCapacity`、`rescheduleOrder`、`isValidPickupCode`、`pickupOrder`、`listOrders`、`makeSeedOrders`。

1. `activeCount(orders, slotId)` → number：仅统计 `status` 为 `booked` 或 `picked` 的订单数；`cancelled` 不占名额。
2. `remainingCapacity(orders, slotId, slots = DEFAULT_SLOTS)` → number：`Math.max(0, slot.capacity - activeCount(orders, slotId))`；未知 `slotId` 抛出消息含 `unknown slot` 的 `Error`。
3. `rescheduleOrder(orders, orderId, newSlotId, slots = DEFAULT_SLOTS)` → `{ ok, code, orders }`：
   - 纯函数、不可变更新：**绝不原地修改 `orders` 或其元素属性**；返回的新数组中未变动的订单对象保持原引用。
   - 失败时返回 `{ ok: false, code, orders }` 且 `orders` 为传入的原数组引用（引用不变）。
   - 检查顺序与失败码：
     1. 订单不存在 → `ORDER_NOT_FOUND`
     2. 目标时段 `newSlotId` 不存在 → `SLOT_NOT_FOUND`
     3. 订单状态不是 `booked`（已取餐/已取消不可改期） → `ORDER_NOT_BOOKED`
     4. 目标时段与当前时段相同 → 幂等成功 `{ ok: true, code: 'OK', orders }`，名额不变
     5. 目标时段剩余名额 `<= 0` → `SLOT_FULL`
   - 成功改期：返回新订单数组，目标订单 `slotId` 更新为新时段、`revision` 加 1（缺省视为 0 后加 1）。
4. `isValidPickupCode(code)` → boolean：必须是恰好 6 位的纯数字字符串，且 **6 位数字不能全部相同**（如 `000000`、`666666` 非法；`123456` 合法）。
5. `pickupOrder(orders, orderId, code, nowMinute, slots = DEFAULT_SLOTS)` → `{ ok, code, orders }`（同样不可变更新，失败返回原 `orders` 引用）：
   - 检查顺序与失败码（**严格按此优先级**）：
     1. 订单不存在 → `ORDER_NOT_FOUND`
     2. 自提码不合法或与订单 `pickupCode` 不一致 → `INVALID_CODE`
     3. 订单状态为 `picked` → `ALREADY_PICKED`；为 `cancelled` → `CANCELLED`
     4. 所属时段不存在 → `SLOT_NOT_FOUND`
     5. `nowMinute < slot.startMinute` → `TOO_EARLY`；`nowMinute > slot.startMinute + 30` → `WINDOW_EXPIRED`（**第 `startMinute + 30` 分钟整点允许核销**）
   - 成功：返回新数组，该订单 `status` 变为 `picked`，其余订单引用不变。
6. `listOrders(orders, query = {}, slots = DEFAULT_SLOTS)` → `{ total, page, pageSize, items }`：
   - `query` 字段：`slotId`、`status`、`page`（默认 1）、`pageSize`（默认 20）。
   - 参数校验：非正整数 `page` 抛出消息含 `invalid page`（不含 `pageSize`）的 `Error`；非正整数 `pageSize` 抛出含 `invalid pageSize` 的 `Error`；`status` 非空且不在 `STATUSES` 内抛出含 `unknown status` 的 `Error`；`slotId` 非空且不在 `slots` 内抛出含 `unknown slot` 的 `Error`。
   - `pageSize` 超过 50 时截断为 50，返回值里的 `pageSize` 为截断后的有效值；`total` 为过滤后总数（不随页码截断）。
   - 过滤：按 `status`（若提供）和 `slotId`（若提供）过滤。
   - 排序：先按订单所属时段的 `startMinute` **数值升序**（注意不能按字符串比较），再按 `orderNo` 字符串字典序升序。
   - `items`：当前页订单的拷贝，并附加 `slotLabel` 字段（对应时段的 `label`）。
7. `makeSeedOrders()` → 每次返回一份新的初始订单数组（纯虚构演示数据）。

### 3.2 `miniprogram/utils/api.cjs`（异步接口层，模拟页面与后端联动）

导出：`createMockApi(initialOrders, opts = {})`（`opts.slots` 可覆盖默认时段）和 `defaultApi`。

`createMockApi` 返回对象包含以下返回 Promise 的方法：
- `fetchSlots()` → 解析为时段数组深拷贝。
- `fetchAllOrders()` → 解析为全量订单数组深拷贝。
- `fetchOrders(query)` → 解析为 `listOrders` 结果深拷贝；若 `listOrders` 参数校验抛错则 **reject** 该 Error。
- `reschedule(orderId, newSlotId)` → 解析为 `{ ok, code, order }`（`order` 为操作后该订单的快照或 `null`）。
- `pickup(orderId, code, nowMinute)` → 解析为 `{ ok, code, order }`。

硬性要求：
- **快照隔离**：所有返回给调用方的数组/对象均为深拷贝，调用方修改返回值不得污染接口内部状态。
- **并发原子性**：`reschedule`/`pickup` 必须在返回 Promise 之前同步完成「读取内部状态 → 计算 → 写回内部状态」全过程（不得把读-改-写放进 `setTimeout` 回调后再做，否则 `Promise.all` 并发 30 路抢容量 5 的时段会超卖）。

### 3.3 `miniprogram/utils/slot-view.cjs`（视图模型与增量 diff）

- `buildSlotCard(slot, orders)` → `{ id, label, capacity, used, remaining, remainingText, level }`：
  - `used = activeCount(orders, slot.id)`，`remaining = Math.max(0, slot.capacity - used)`。
  - `level`：`remaining === 0` → `'full'`；否则若 `capacity > 0 && remaining / capacity <= 0.25` → `'tight'`；否则 `'ok'`。
  - `remainingText`：非空字符串且包含剩余数量数字（如 `'剩 ' + remaining + ' 份'`）。
- `diffSlotCards(prevCards, nextCards)` → `{ cards, changedIds }`：
  - 按 `id` 对齐；若旧卡片存在且上述内容字段未变化，`cards` 中对应项必须 **复用旧对象引用**（`prev === next` 严格相等）；变化的项使用新对象。
  - `changedIds` 仅包含新增或内容发生变化的卡片 `id`，顺序与 `nextCards` 一致。

### 3.4 页面（`Page({...})` 注册，页面与接口联动）

页面通过 `getApp().api` 获取接口实例。

1. `pages/slots/slots.js`：
   - `data` 含 `slotsView`（初始 `[]`）。
   - `onLoad()`：触发 `this.refreshSlots()` 并返回其 Promise。
   - `refreshSlots()`：拉取时段与全部订单，计算卡片并 diff；**仅当 `diff.changedIds.length > 0` 时调用 `this.setData({ slotsView: diff.cards })`**（无变化刷新不得调用 `setData`）；返回 `diff`（Promise 解析为 diff 结果）。
   - `onSlotTap(e)`：取 `e.currentTarget.dataset.id`，调用 `wx.navigateTo({ url: '/pages/order/order?slotId=' + id })`。
2. `pages/order/order.js`：
   - `data` 含 `{ orders: [], total: 0, page: 1, pageSize: 10, status: '', slotId: '', nowMinute: 570, errorMsg: '' }`。
   - `onLoad(query)`：`setData({ slotId: query.slotId || '' })` 后调用 `this.loadOrders()` 并返回 Promise。
   - `loadOrders()`：调用 `api.fetchOrders`（传当前 `slotId`、`status`、`page`、`pageSize`，空字符串字段传 `undefined`），成功后 `setData({ orders, total, page, pageSize, errorMsg: '' })` 并返回该响应。
   - `onPickup(e)`：从 `e.currentTarget.dataset` 取 `id` 与 `code`，调 `api.pickup(id, code, this.data.nowMinute)`；成功（`r.ok`）则重新 `loadOrders()` 后返回 `r`；失败则 `setData({ errorMsg: r.code })` 并返回 `r`。

### 3.5 小程序视图契约

- `app.json` 注册 `pages/slots/slots` 与 `pages/order/order`。
- `pages/slots/slots.wxml` 使用 `wx:for="{{slotsView}}"`、`wx:key="id"`、`bindtap="onSlotTap"`。
- `pages/order/order.wxml` 使用 `wx:for="{{orders}}"`、`bindtap="onPickup"`。
- 两个页面的 WXSS 只使用 `rpx` 单位。

## 4. 验收标准（逐条对应）

1. **题包完整**：包含本任务说明、`workspace/`（初始工程）、`solution/`（参考解）、`verifier/`（独立 verifier）。
2. **环境独立可复现**：Node.js ≥ 18 即可离线执行 `bash verifier/verify.sh solution`（默认参数 `solution`），零第三方依赖；脚本支持传入任意包含 `miniprogram/utils/...` 的实现目录路径（相对仓库根或绝对路径）。
3. **verifier 覆盖功能、回归、边界、性能/交互**：共 18 个用例（t01–t18），除正确性外包含：深冻结不可变检查、5×120 步随机种子对拍、异步 30 路并发防超卖预算、页面 `setData` 增量与引用复用检查、WXML/WXSS 交互与样式契约。
4. **不完整实现与规避测试不通过；不同正确实现均通过**：
   - 初始工程 `workspace` 运行 verifier 不通过（exit ≠ 0）。
   - 内置两个已知错误变异体（`verifier/mutants/rule-relax` 放宽满员/时间窗规则、`verifier/mutants/cache-stale` 缓存旧占用计数）运行 verifier 均不通过。
   - 两种结构不同的正确实现（`solution` 与 `verifier/fixtures/alt_correct`）均 100% 通过。
5. **来源与授权说明**：见 `SOURCES.md`。

## 5. 快速复跑

```bash
bash verifier/verify.sh                              # 默认评测 solution，exit 0
bash verifier/verify.sh solution                     # 参考解，exit 0
bash verifier/verify.sh verifier/fixtures/alt_correct # 第二正确实现，exit 0
bash verifier/verify.sh workspace                    # 初始工程，exit 1
bash verifier/verify.sh verifier/mutants/rule-relax  # 变异体 1，exit 1
bash verifier/verify.sh verifier/mutants/cache-stale # 变异体 2，exit 1
```

## 评测纪律（与 verifier 机器规则一致）
- 评分器会在加载任何被测模块前预绑定 `node:assert/strict` 原始断言方法并做断言完整性自检：候选代码不得修改或去活化断言函数，否则相关用例直接失败。
- 被测目录（含 `miniprogram` 及内部文件）不得使用符号链接指向外部目录或参考解。
- WXML/WXSS 静态契约检查会剥离 `<!-- -->` 与 `/* */` 注释并在标签属性内匹配，请保持真实元素绑定（`wx:for`/`wx:key`/事件 handler 须与页面 JS 定义一致），不要把契约文本藏在注释里。
- 接口层 `reschedule`/`pickup` 的读-改-写须在返回 Promise 之前同步完成（评分器会在未 await 返回 Promise 的同一同步时刻抓取 `fetchAllOrders` 快照核对）。

