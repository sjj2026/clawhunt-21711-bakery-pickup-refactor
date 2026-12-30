# 烘焙自提时段预约与订单核销 — 微信小程序重构迁移题包（ClawHunt #21711 独立替代题包）

> 本题包专为 ClawHunt #21711「B5 重构迁移·微信小程序·中等·#12698」独立原创设计，业务域为**门店自提时段预约、满员并发改期与核销时间窗状态机**，与同客户另一订单 #21710（售后工单列表增量渲染 #12697）**业务模型、核心算法、文件代码完全不同**（非换皮重复题）。

## 1. 目录结构（仓库根目录即题包根目录）

- `TASK.md`：完整题目说明、业务契约、模块接口签名、错误码优先级、验收标准与复跑命令。
- `workspace/miniprogram/`：初始待重构工程（含 `app.json`、`project.config.json`、两个页面 `pages/slots` 与 `pages/order`、`utils/schedule.cjs` 业务核心、`utils/api.cjs` 异步接口层、`utils/slot-view.cjs` 视图适配层）。
- `solution/miniprogram/`：完整参考解（与 `workspace` 同一文件布局）。
- `verifier/verify.sh` + `verifier/verify.test.mjs`：独立 verifier（19 个 `node:test` 用例（t00–t18），零第三方依赖，支持评测任意目录路径）。
- `verifier/fixtures/alt_correct/`：第二种**结构写法完全不同**的正确实现（用于自证验收第 4 条「不同正确实现均通过」，做题者可不看此目录独立作答）。
- `verifier/mutants/rule-relax/`、`verifier/mutants/cache-stale/`：两个故意植入错误规则的变异体，用于自证「规避/不完整实现不通过」。
- `artifacts/test-output.txt`：5 组评测矩阵在本机 Node.js v22.24.0 下运行的**完整原始 TAP 输出与退出码**。
- `SOURCES.md`：来源与授权说明。

## 2. 逐条验收对应与证据

| 验收标准 | 实现位置与证据 | 复跑方式 |
| --- | --- | --- |
| 1. 完整的微信小程序重构迁移题：任务说明、初始 workspace、参考解、verifier 齐全 | `TASK.md` + `workspace/miniprogram` + `solution/miniprogram` + `verifier/`；两单业务独立 | `ls TASK.md workspace solution verifier` |
| 2. 环境能独立启动并稳定复现 | Node.js ≥ 18（实测 v22.24.0）内置 `node:test`，零 npm 依赖、无需联网；支持任意目录评测与相对/绝对路径 | `bash verifier/verify.sh solution`（exit 0） |
| 3. verifier 覆盖功能与回归、正确性及性能/交互 | 19 个用例（t00–t18）：反作弊与完整性（t00）、名额计算、改期/核销优先级与边界、排序分页边界、深冻结不可变回归、5×120 步随机种子对拍（t11–t12）、30 路异步并发防超卖（t13）、`Page` mock 页面 setData 增量与引用复用交互（t15–t16）、WXML/WXSS 契约（t17） | `bash verifier/verify.sh` |
| 4. 不完整实现与规避测试不通过；不同正确实现均通过 | 实测 5 矩阵见下表：参考解与第二实现均 19/19 全过；初始工程、2 个错误变异体均被拦截 | 见第 3 节 |
| 5. 附来源与授权说明 | `SOURCES.md`：全原创代码、零第三方包、纯虚构种子数据，授权覆盖 AI 训练与评测并允许改写加工 | `cat SOURCES.md` |

## 3. 实测矩阵结果（完整原始日志见 `artifacts/test-output.txt`）

| 被测目录 | 命令 | 实测结果 | 退出码 | 预期 |
| --- | --- | --- | --- | --- |
| 参考解 | `bash verifier/verify.sh solution` | pass 19 / fail 0 | 0 | 全通过 |
| 第二正确实现 | `bash verifier/verify.sh verifier/fixtures/alt_correct` | pass 19 / fail 0 | 0 | 全通过（同样实测拷贝到 `/tmp` 外部目录评测通过） |
| 初始 workspace | `bash verifier/verify.sh workspace` | pass 5 / fail 14 | 1 | 不通过 |
| 变异体 1（放宽满员/第 30 分钟边界） | `bash verifier/verify.sh verifier/mutants/rule-relax` | pass 15 / fail 4 | 1 | 不通过（被 t03/t06/t11/t13 拦截） |
| 变异体 2（缓存旧 activeCount 无视后续输入变化） | `bash verifier/verify.sh verifier/mutants/cache-stale` | pass 14 / fail 5 | 1 | 不通过（被 t04/t11/t13/t15/t18 拦截） |

防规避设计说明：verifier 不仅测固定样例，还使用确定性伪随机数生成器（`mulberry32`）生成多组未知排列订单与时段，与测试内独立编写的参考公式（oracle）逐步对拍（共 600 步改期状态机 + 160 轮核销组合）。任何「只记住固定测试输入/缓存第一次结果/硬编码特定输出」的规避实现都会在随机序列中立即失配。verifier 只断言模块对外返回值、Promise 结果、异常消息前缀与页面外部可观察行为（`setData` 次数、`data` 状态、`wx.navigateTo`），不绑定内部变量名或算法写法。

## 4. 初始 workspace 植入的迁移缺陷对照（供工程师复核）

初始工程保留正常目录结构与可运行列表逻辑（因此完整性与反作弊 t00、工程四件套静态契约 t01、订单详情页链路 t16、WXML/WXSS t17、简单状态迁移链路 t18 共 5 项通过），但存在以下 8 处真实缺陷：

1. `activeCount` 把 `cancelled` 订单也算入占用名额（t02 拦截）。
2. `rescheduleOrder` 不检查目标时段余量，满员也能改入导致超卖（t03/t11 拦截）。
3. `rescheduleOrder` / `pickupOrder` 原地修改入参订单对象属性，非纯函数不可变更新（深冻结 t03/t10 拦截）。
4. `isValidPickupCode` 只查长度 6 位，放行 `000000`/`666666` 等全同数字码（t05/t12 拦截）。
5. 核销时间窗右边界写成 `>= startMinute + 30` 拒绝，导致第 30 分钟整点被误判过期（t06/t12 拦截）。
6. `pickupOrder` 错误检查顺序颠倒，先查订单状态再查自提码，违反优先级契约（t07 拦截）。
7. `listOrders` 把 `startMinute` 转字符串排序（跨百位数错序），且 `pageSize` 不按 50 截断（t08/t09 拦截）。
8. `api.cjs` 的 `reschedule` 在 `setTimeout` 回调里异步读-改-写，且 `slot-view.cjs` 每次全量新建卡片对象、页面无条件 `setData`（并发超卖 t13、引用复用与零变更零 setData t14/t15 拦截）。

## 5. 快速运行环境

- 最低版本：Node.js ≥ 18（推荐 20+；本次原始记录环境为 Node v22.24.0 / Linux x86_64）。
- 不需要安装微信开发者工具即可离线完成自动评测（页面层由 verifier 的 `Page`/`getApp`/`wx` mock 驱动）；目录本身为标准原生微信小程序工程结构。

## 可复现命令与预期矩阵（当前提交实测标准，原始汇总日志见 `artifacts/reproducibility-matrix-latest.txt`）

依赖前提：Node.js >= 18（零第三方 npm 依赖，离线可跑；`verify.sh` 强制使用 `--test-reporter=tap` 输出标准 TAP，跨 Node 版本汇总格式一致）。

克隆与进入仓库：
```bash
git clone https://github.com/sjj2026/clawhunt-21711-bakery-pickup-refactor.git
cd clawhunt-21711-bakery-pickup-refactor
```

路径解析规则（消除 cwd 歧义）：`verify.sh` 先自行定位脚本所在的仓库根目录 `PKG_DIR`；传入的目录参数若是相对路径，一律相对 `PKG_DIR` 解析；若是绝对路径则原样使用。最终统一规范化为绝对路径再传给测试（日志首行打印 `VERIFY_VARIANT_ABS=...` 明示实际评测目录）。因此无论你站在哪个工作目录调用（例如 `bash /tmp/xxx/repo/verifier/verify.sh workspace` 或 `bash verifier/verify.sh /tmp/my_impl`），评测的都是同一个目标目录。

| 被测目录（传给 verify.sh 的参数） | 预期退出码 | 预期 TAP pass | 预期 TAP fail | 含义 |
| --- | ---: | ---: | ---: | --- |
| `solution` | 0 | 19 | 0 | 全通过 |
| `verifier/fixtures/alt_correct` | 0 | 19 | 0 | 全通过 |
| `workspace` | 1 | 5 | 14 | 按预期失败（被测试断言拦截） |
| `verifier/mutants/rule-relax` | 1 | 15 | 4 | 按预期失败（被测试断言拦截） |
| `verifier/mutants/cache-stale` | 1 | 14 | 5 | 按预期失败（被测试断言拦截） |

统一批量核对示例（在仓库根目录执行）：

```bash
bash verifier/verify.sh solution
bash verifier/verify.sh workspace
bash verifier/verify.sh verifier/fixtures/alt_correct
```
