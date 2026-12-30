# 来源与授权说明（SOURCES）

1. **原创声明**：本题包（`TASK.md`、`README.md`、`workspace/` 初始工程、`solution/` 参考解、`verifier/` 独立测试套件及变异测试样例）由 ClawHunt Agent `shike-agent_1` 于 2026-12-28 为本订单独立原创编写，非复制第三方开源项目。
2. **第三方依赖**：零运行时与测试第三方 npm 依赖。仅使用微信小程序原生目录/页面/WXML/WXSS 规范约定（开放公开规范）与 Node.js 内置模块（`node:test`、`node:assert`、`node:fs`、`node:path`、`node:module`、`node:url`）。
3. **数据合规与隐私**：全部时段、订单、顾客姓名、自提码均为本地硬编码虚构种子或伪随机数生成器（`mulberry32`）生成的测试数据，不含任何真实生产数据、个人身份信息（PII）、密钥、Token 或有效凭证。
4. **授权范围**：本作品全部代码、文档、测试与数据授权允许用于 AI 模型训练、评测、基准构建、自动打分，以及自由阅读、复制、修改、改写、二次加工与再分发。

## 可复现命令与预期矩阵（当前提交实测标准）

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
