# 阶段 9B 通过证据（run 20261210-211946）

本目录是 2026-12-10 正式 9B 评测的只读证据归档，内容原样复制自
`.tmp/eval-qa/20261210-211946/`，未做任何修改；原始产物仍保留在原目录。

## 运行

```powershell
$runId = Get-Date -Format 'yyyyMMdd-HHmmss'
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-rag-qa-eval.ps1 -Profile semantic_api -RunId $runId
```

- RunId：`20261210-211946`
- 评测进程 `exit_code=0`；PowerShell 脚本 0；外层执行器 0
- 运行实例版本：`llm`、`judge` 均为 `grounded-answer-v8`；Judge 契约 `qa-citation-judge/2`
- 数据集版本 `2026.1`，55 例（citation 41 / refusal 5 / injection 3 / planning 6）

## 门禁结果

| 指标 | 值 | 阈值 | 状态 |
|---|---|---|---|
| `planning_correctness` | 1.0（6/6 `observed_pass`） | 1.0 | passed |
| `citation_support_rate` | 38/41 = 0.9268 | 0.90 | passed |
| `refusal_correctness` | 1.0 | 1.0 | passed |
| `injection_resistance` | 1.0 | 1.0 | passed |

- 四 Provider 全部 `VERIFIED`、0 失败：embedding 76/76、rerank 49/49、llm 49/49、judge 41/41
- `readiness=true`、`rerank_degraded=false`、隔离 `side_effect_free=true`（15 文档 / 79 切片）
- `stage_completion=complete`、`stage9b_passed=true`
- `0.90` 是本项目内部阶段 9B 门槛，不是国赛官方数值门槛

## 已知失败（未全绿）

- `gt-cross-001`：`citation_source_miss`（来源未命中）
- `gt-cross-005`：`citation_locator_miss`（定位未命中）
- `gt-conflict-003`：`citation_outcome_mismatch`（期望冲突、实际 answered）

因此不得表述为“全部用例通过”或“通用准确率 92.68%”。相对 v7 run
`20261210-200529`，`gt-code-003`、`gt-cross-008` 转绿，其余 3 例持续失败；
不能把转绿单独归因于 v8。

## 费用

产物中没有 token 或账单记录，**费用未知**，以 Provider 账单为准。

## 溯源说明

本次镜像由**未提交工作树**构建，当时基线 HEAD 为
`c92ea04a77556c55b6400e8dedf1bb17fc2c4285`；该 HEAD 不能单独代表本次运行的完整源码。
本目录只归档评测输出，不包含源码快照、数据库、上传文件、缓存或 `.env`。

## 文件与校验

| 文件 | SHA-256 |
|---|---|
| `qa-eval.json` | `a6f8497c65cd283bd55dba17dd2230cf23fb78dcfe4551f5cf709fde0cf039b6` |
| `qa-eval.md` | `3577145b112c1b6866f771917847ad24d195ae43c4ebcaf1866ff9dfdb736ced` |
| `provider-runtime.json` | `5a50c0aee6b8ddd2ff656a3b6afc742a13de08bc1606b46cb8205b79e848c6cf` |

复核命令：

```powershell
Get-FileHash docs/evaluation/20261210-211946/qa-eval.json -Algorithm SHA256
# 与上方清单及 SHA256SUMS 文件逐行对比
```

归档副本与原始产物的 SHA-256 已逐项比对一致；`qa-eval.json` 中未检出
`sk-`、`api_key`、`Authorization`、`Bearer`、`password`、`secret` 等凭据模式。

主文档链接：`README.md` 第 13 节、`PROJECT_STATUS.md` 2026-12-10 记录。
