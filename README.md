# 校园多源文档 RAG 学业规划助手（EduPilot RAG）

以完全虚构的「启明大学」模拟资料为基础，做**受证据约束**的问答与**确定性规则**学分缺口规划。
本仓库不抓取任何真实校内系统，也不内置真实学生数据。

- 前端：Vue 3 + Vite + TypeScript + Element Plus（`frontend/`）
- 后端：Python 3.12 + FastAPI + SQLAlchemy + SQLite + Chroma（`backend/`）
- 编排：`docker-compose.yml`（CPU，默认）+ `docker-compose.gpu.yml`（可选 GPU 叠加）
- 产品与验收口径：`docs/PRODUCT_SPEC.md`、`docs/UI_SPEC.md`、`docs/IMPLEMENTATION_PLAN.md`
- 聊天页的「确定性学业规划」入口：用户显式选择课程记录集与培养方案后点击「计算学分缺口」，
  服务端在 LLM 配置检查之前直接调用 `build_plan`，不经过 LLM、Embedding、Reranker、向量检索或 FTS；
  数字与 `POST /api/academic/plan` 完全一致，答案由确定性模板生成，并标注「规则引擎计算」。

## 参赛团队

- 团队名称：智联栈
- 学校：西安明德理工学院
- 成员：付毅中、刘程甜、陈卓

## 评审快速入口

| 要体验的功能 | 操作 | 可以核对的结果 |
|---|---|---|
| 有引用的知识问答 | 按下方步骤启动 CPU 演示，在知识库加载模拟资料，再到 RAG 问答询问「查询数据结构课程的学分要求」 | 回答卡片内可展开引用。打开原文可核对课程大纲中的 4.0 学分。Fake Provider 的文本是演示输出，真实生成案例见第 13 节。 |
| 确定性学分核对 | 在学业规划选择课程记录和培养方案，再点「开始计算」。选项为空时，从 [模拟资料目录](demo/corpus/) 导入匿名学生 A 的课程记录和 2025 版培养方案 | 查看要求、已修、在修和剩余四项学分，以及类别缺口、缺失必修课和按文件分组的证据。 |
| 带证据的报告 | 成功计算后，在「核对报告」区点「下载 HTML」或「打印 / 保存 PDF」 | 报告含快照来源与完整计算依据。PDF 由浏览器打印对话框另存，HTML 可离线查看。 |

## 作品亮点与演示

- **答案可以回到原文**。问答结果附带来源文件、版本和原文位置。学生可展开引用，核对大纲中的课程要求。
- **个人学业缺口按规则计算**。用户显式选择课程记录和培养方案，系统按适用版本计算学分、类别缺口和缺失的必修课，同时展示计算依据。
- **核对结果可以带走**。报告保留本次计算的资料来源、结果和证据，可离线阅读 HTML，也可通过浏览器打印并另存 PDF。

### AI 技术落地与评测

系统从校园文档中提取文本和表格，结合向量检索与 SQLite FTS5 找到候选证据，用 RRF 融合与重排选择上下文。生成阶段使用可配置的大模型接口，服务端校验引用，证据不足时给出明确拒答。个人学分由规则引擎计算，适用版本与计算证据可供复核。

- 2026 年 12 月 10 日正式 9B 评测中，引用支持 **38/41（92.68%）**。该比例对应引用支持判定。拒答、注入防护和规划正确性结果见 [正式评测报告](docs/evaluation/20261210-211946/qa-eval.md)。
- 2026 年 12 月 13 日的浏览器单题实测中，真实模型回答数据结构课程为 **4.0 学分**，引用可回到课程大纲。该次实测的 Embedding 使用离线替身，真实重排因 DNS 解析失败降级，严格混合链路验收未通过。详见 [第 13 节](#13-已知质量边界)。

### 实机截图

以下图片均使用虚构演示资料。

**校园 RAG 问答**。从回答展开引用，核对课程大纲中的 4.0 学分。

![校园 RAG 问答，显示数据结构课程的学分和引用来源](docs/images/submission/rag-answer.png)

**学业规划**。按选定的课程记录和培养方案计算学分缺口。

![学业规划页面，显示毕业要求、已修、在修和剩余学分](docs/images/submission/academic-planning.png)

**学业核对报告**。报告留存资料版本、学分结果、缺口和计算依据。

![学业核对报告样张，展示来源信息、学分数字与缺口](docs/images/submission/planning-report.png)

### 发表、获奖与项目来源

- **公开与获奖**。项目代码已在 GitHub 公开。本项目曾在 **AI WEB 网页开发挑战赛**获得**省级一等奖**。
- **项目来源**。作品由参赛团队独立设计和开发，使用 Vue、FastAPI、Chroma 等开源依赖。

## 技术架构与代码入口

```mermaid
flowchart LR
    UI["Vue 3 前端"] --> API["FastAPI · HTTP / SSE"]
    API --> Docs["导入、解析、切片"]
    Docs --> SQL["SQLite / FTS5"]
    Docs --> Vec["Chroma 向量索引"]
    API --> Q["知识问答"]
    SQL --> Q
    Vec --> Q
    Q --> Rank["混合召回 → RRF 融合 → 重排"]
    Rank --> Answer["受证据约束的生成与引用校验"]
    API --> Plan["显式选择记录和规则 → 学分引擎"]
    Plan --> Report["规则证据 → 核对报告快照"]
```

| 代码目录 | 职责 |
|---|---|
| [`frontend/src/`](frontend/src/) | Vue 页面、状态管理、SSE 渲染、引用定位和浏览器打印 |
| [`backend/app/api/`](backend/app/api/) 与 [`backend/app/documents/`](backend/app/documents/) | API 接口、文档管理与处理状态 |
| [`backend/app/search/`](backend/app/search/) 与 [`backend/app/llm/`](backend/app/llm/) | 关键词、向量召回与排序，以及模型接口与提示词 |
| [`backend/app/chat/`](backend/app/chat/) 与 [`backend/app/academic/`](backend/app/academic/) | 证据与引用契约、确定性模板、学分运算 |
| [`backend/tests/`](backend/tests/) 与 [`frontend/e2e/`](frontend/e2e/) | 后端回归与浏览器场景 |

问答使用向量与 FTS5 召回，经 RRF 融合和重排选择证据。服务端校验生成内容与引用编号；
重排不可用时可按融合顺序降级，存在分数阈值而无法取得重排分数时安全拒答。学分核对
以用户选择的档案和规则为输入，模型中断时仍可完成规则计算。

## 1. 前置条件

- Docker Desktop（含 Compose v2，`docker compose version` 可用）
- Windows PowerShell 5.1 或更高（仓库自带的 `run.ps1` / `stop.ps1` 以 `#Requires -Version 5.1` 声明）
- 以下 Fake Provider smoke 不下载模型权重、不调用外部模型；首次构建 Docker 镜像时仍可能需要联网获取基础镜像和软件依赖。若这些构建资源均已在本机缓存，可离线运行。

## 2. 约 10 分钟 Smoke（Fake Provider；已缓存依赖时可离线）

Fake Provider 用来在不调用外部模型、不下载模型权重的前提下跑通端到端链路；**它不代表真实模型质量**。首次运行时间取决于镜像和依赖是否已缓存。

1. 复制配置样例：

   ```powershell
   if (-not (Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
   ```

2. 在 `.env` 中把三个 Provider 都改为 fake（`.env.example` 已默认 `APP_ENV=development`；生产环境禁止 fake）：

   ```dotenv
   EMBEDDING_PROVIDER=fake
   RERANK_PROVIDER=fake
   LLM_PROVIDER=fake
   ```

3. 启动（CPU 模式）：

   ```powershell
   .\run.ps1 -Mode cpu
   ```

   脚本会依次做 Compose 配置校验、`up --build --detach`，并**同时等待**后端
   `http://localhost:8000/api/health` 与前端 `http://localhost:5173` 都返回 HTTP 200，
   两者都通过后才输出启动成功。

4. 打开 `http://localhost:5173` 首页，通过导航或能力卡片进入**知识库管理**页面（`/knowledge`），在「演示资料」面板中
   **显式点击「加载演示资料」按钮**。演示导入不会被自动触发；禁用状态下按钮文案会变为
   「演示资料不可用」并给出原因。

5. 等待任务完成后，到 **RAG 问答**页面（`/chat`）提问，或在 **学业规划**（`/planning`）按上方体验路径核对课程与学分。
   知识库会单列「学业资料已就绪」的规划资料，不将其计入待处理的上传任务或可检索文档。

## 3. 三种运行模式

| 维度 | 取值 | 含义 |
|---|---|---|
| `-Mode cpu` / `-Mode gpu` | Compose **硬件模式** | 是否叠加 GPU overlay（`gpus: all`、`*_DEVICE=cuda`） |
| `EMBEDDING_PROVIDER` | `local` / `api` / `fake` | Embedding **Provider 类型** |
| `RERANK_PROVIDER` | `local` / `api` / `fake` | Reranker **Provider 类型** |
| `LLM_PROVIDER` | `openai_compatible` / `fake` | 不提供本地 LLM |

**关键区别**：`-Mode cpu|gpu` 只决定 Compose 是否申请 GPU，**不等于** Provider 类型。
`-Mode cpu` 一样可以使用 `api` Provider；`-Mode gpu` 也不会自动把 Provider 变成 `local`。

## 4. API 模式所需字段

只列键名，值全部留空，按需自行填写（**不要**把真实密钥提交进 Git）：

```dotenv
EMBEDDING_PROVIDER=api
EMBEDDING_BASE_URL=
EMBEDDING_API_KEY=
EMBEDDING_MODEL=

RERANK_PROVIDER=api
RERANK_BASE_URL=
RERANK_API_KEY=
RERANK_MODEL=

LLM_PROVIDER=openai_compatible
LLM_BASE_URL=
LLM_API_KEY=
LLM_MODEL=
```

- 按供应商填写接口前缀、模型和对应的 Key。三个客户端会分别追加
  `/embeddings`、`/rerank`、`/chat/completions`，Base URL 请勿重复包含这些路径。
- 这些键由 `docker-compose.yml` 从本地 `.env` 读取。公开 [`.env.example`](.env.example) 的密钥字段留空。
- 缺少 Key / Base URL 时服务仍可启动，受影响的能力会按契约报错或降级。
  使用真实 API 的正式评测会单独检查 Provider 资格；问答日志可按 `request_id` 定位调用错误。
- 配置了但未成功调用过时，健康检查不会谎报 ready（见第 8 节）。

## 5. 本地模型的真实边界

- 默认 `backend` 镜像**不安装** `backend/requirements-embedding-local.txt`
  （torch / sentence-transformers / transformers / huggingface-hub，体积为数 GB）。
  因此**默认镜像无法直接做本地 BGE-M3 / BGE-Reranker 推理**。
- 需要本地推理时：自行在该镜像中安装该依赖文件，并把权重预先放入宿主机的 `./data/models`
  （容器内映射为 `MODEL_CACHE_PATH=/app/data/models`）。
- `EMBEDDING_LOCAL_FILES_ONLY=true` / `RERANK_LOCAL_FILES_ONLY=true`（默认）：
  **不会隐式下载权重**，缺权重会直接失败，而不是悄悄联网拉取。
- 因此**不得声称本地 CPU 或 GPU 可以直接使用**；请按上面的步骤显式准备依赖与权重。

## 6. GPU 模式当前状态

- 2026-10-08 已在 **NVIDIA GeForce RTX 4060 Laptop（8GB）** 上完成实际运行验证：
  宿主机 `nvidia-smi` 正常；`nvidia/cuda:12.8.1-base-ubuntu24.04` 容器通过
  `--gpus all` 识别同一张显卡；`.\run.ps1 -Mode gpu` 启动成功，前后端均返回 HTTP 200。
- GPU 叠加文件会设置 `profiles: [gpu]`、`gpus: all`，并把 `EMBEDDING_DEVICE` /
  `RERANK_DEVICE` 固定为 `cuda`。上述结果证明 **Docker GPU 透传与项目 GPU 模式启动通过**。
- 该验证不等于本地 BGE 模型已完成 GPU 推理：当前默认镜像仍不安装本地模型依赖和权重；
  使用 API Provider 时，模型计算发生在远程服务。只有补齐第 5 节所述依赖与权重，并真实完成
  Embedding 与 Rerank 调用后，才能声明本地模型 GPU 推理通过。

## 7. 数据持久化与恢复

- `./data` 保存全部持久化状态：SQLite（业务记录、任务状态）、Chroma 向量、上传原文、
  模型缓存。
- `stop.ps1` 只执行 `down`，**不删除**任何数据卷；再次 `run.ps1` 可继续使用原有数据。
- 演示导入是 SQLite 持久化的异步任务：进程中断后重启，租约过期的 `running` 任务会被
  重新入队，已完成的文档会被跳过或复用，任务可以继续推进。
- 手动删除 `./data` 等价于清空知识库与模型缓存（不可恢复）。

## 8. 健康检查语义

- `GET http://localhost:8000/api/health` **返回 HTTP 200 只表示后端进程可访问**。
  `status` 根据三项能力前置条件动态计算：`documents`、`chat`、`planning` 全为 `ready` 时是
  `healthy`，否则是 `degraded`。`healthy` 不代表端到端模型调用、回答质量或引用正确性已验证。
- 具体能力看 `capabilities`（`documents` / `chat` / `planning`）；Provider 成功调用证据看
  `providers.embedding.ready`、`providers.reranker.ready`、`providers.llm.ready`。API Provider
  首次成功调用前为 `false`，**不表示已经故障**，也不参与 `status` 判定。
- 因此 **200 或 `healthy` 都不等于全部 Provider ready**；`chat` 在未配置 LLM 或没有可检索语料时会分别为
  `unconfigured` / `unavailable`。空知识库不影响 `documents=ready`，但会使 `chat=unavailable`。

## 9. 演示数据、上传与常用命令

- 内置演示资料由知识库页面**显式点击**加载，不自动导入。
- 可选上传：PDF / DOCX / XLSX，走同一套校验、解析、切片与索引管线（见 `docs/PRODUCT_SPEC.md`）。

CPU 模式：

```powershell
docker compose -f docker-compose.yml ps
docker compose -f docker-compose.yml logs -f backend
docker compose -f docker-compose.yml restart backend
docker compose -f docker-compose.yml exec backend python -V
.\stop.ps1 -Mode cpu
```

GPU 模式（**每条命令都必须完整携带两个 Compose 文件与 `--profile gpu`**）：

```powershell
docker compose -f docker-compose.yml -f docker-compose.gpu.yml --profile gpu ps
docker compose -f docker-compose.yml -f docker-compose.gpu.yml --profile gpu logs -f backend
docker compose -f docker-compose.yml -f docker-compose.gpu.yml --profile gpu restart backend
docker compose -f docker-compose.yml -f docker-compose.gpu.yml --profile gpu exec backend python -V
.\stop.ps1 -Mode gpu
```

## 10. 常见问题

| 现象 | 处理 |
|---|---|
| 端口 8000 / 5173 被占用 | 先停止其它占用进程或既有容器（`stop.ps1`），再重新启动 |
| 知识库写操作（上传 / 加载演示资料）被禁用 | 说明 `documents` 能力不是 `ready`，按页面提示原因排查 |
| 问答提示「暂无可检索资料」 | 先到知识库加载演示资料或上传文档 |
| 使用 fake Provider 启动失败 | `APP_ENV=production` 时禁止 fake（`EMBEDDING_PROVIDER_FORBIDDEN`），改回 `development` |
| 本地 Provider 报 Provider 不可用 | 见第 5 节：默认镜像缺本地依赖与权重 |
| API 重排未生效 | 按 `request_id` 查找后端的 `rerank_outcome`，区分 `applied`、`degraded`、`skipped`。DNS 问题优先核对容器内解析。 |

## 11. 停止

```powershell
.\stop.ps1 -Mode cpu
# 或
.\stop.ps1 -Mode gpu
```

停止只移除容器与网络，`./data` 中的数据完整保留。

## 12. 依赖清单与复现证据

所有运行依赖均由版本化清单管理；复现时不需要在宿主机全局安装 Node.js、pnpm 或 Python 包。

| 范围 | 依赖清单 | 用途 |
|---|---|---|
| 后端运行时 | [`requirements.txt`](backend/requirements.txt) | FastAPI、SQLAlchemy、Chroma、文档解析与 API 客户端 |
| 后端测试 | [`requirements-dev.txt`](backend/requirements-dev.txt) | 在运行时依赖基础上固定 pytest |
| 可选本地模型 | [`requirements-embedding-local.txt`](backend/requirements-embedding-local.txt) | 本地 Embedding / Reranker；默认镜像不安装 |
| 前端 | [`package.json`](frontend/package.json)、[`pnpm-lock.yaml`](frontend/pnpm-lock.yaml) | Vue 3、Vite、TypeScript、Element Plus 与 Vitest |
| 演示语料生成器 | [`requirements.txt`](scripts/generator/requirements.txt) | 固定 PDF、DOCX、XLSX 生成与校验依赖 |

环境变量模板为根目录 [`.env.example`](.env.example)。默认 Compose 端口固定为前端 5173、后端 8000。
若自定义宿主机映射，同步修改 `CORS_ORIGINS`、`VITE_API_BASE_URL` 和启动脚本的探测地址。
数据路径以容器内路径填写，与 Compose 挂载保持一致。真实 API Key 只写入未被 Git 跟踪的本地配置。

提交 `25c971d` 对应的离线验收记录：

- backend：`1273 passed`；
- frontend：`449 passed / 38 files`，生产构建通过；
- 演示语料与运行脚本：`124 passed, 1 skipped`；唯一 skip 是 Linux 生成器镜像没有 PowerShell，
  同一参数转发 harness 已在 Windows PowerShell 5.1 通过；
- CPU 与 GPU Compose 均在禁用仓库 `.env`、仅使用 `.env.example` 时通过 `config --quiet`；
- CPU smoke 已真实验证双端 HTTP 200、无 GPU 申请、显式 demo seed、任务重启恢复和持久化复用。
- GPU smoke 已真实验证 RTX 4060 宿主驱动、CUDA 容器 GPU 透传及 `.\run.ps1 -Mode gpu`
  项目启动；前后端均返回 HTTP 200。

更完整的阶段验收与命令记录见 `PROJECT_STATUS.md`。

## 13. 已知质量边界

- **当前正式口径（2026-12-10，run `20261210-211946`）**：`citation_support_rate = 38/41 = 0.9268`，
  `planning_correctness = 1.0`、`refusal_correctness = 1.0`、`injection_resistance = 1.0`；
  四 Provider 全部 `VERIFIED`、0 失败、无 rerank 降级；`exit_code=0`、`stage9b_passed=true`；
  运行实例版本 `grounded-answer-v8`，Judge 契约 `qa-citation-judge/2`。
  `0.90` 是本项目内部阶段 9B 门槛，**不是国赛官方数值门槛**。
  证据归档见 [正式 9B 报告](docs/evaluation/20261210-211946/qa-eval.md)（同目录含 SHA-256 清单）。

- **后续真实单题验收（2026-12-13，run `20261213-2222`）**：真实 LLM 回答数据结构为 4.0 学分，
  课程大纲引用支持该数值，SSE 正常结束；真实 Rerank 因 DNS `EAI_NODATA` 降级，
  因此严格混合链路验收未通过。同日 DNS 对照未复现失败，历史根因仍未确定。此次验证使用
  fake Embedding，是独立于 9B 的浏览器验收。详见 [项目记录](PROJECT_STATUS.md)。
- **已知失败边界（并非全部用例通过）**：41 例 citation 中仍有 3 例未通过——`gt-cross-001`（来源未命中）、
  `gt-cross-005`（定位未命中）、`gt-conflict-003`（期望冲突、实际 answered）。
  因此不得把 `0.9268` 写成“通用准确率 92.68%”或“全部用例通过”；它只对应 citation 组的引用支持判定。
  相对 v7 基线 `20261210-200529`，本轮 `gt-code-003`、`gt-cross-008` 转绿，其余 3 例持续失败；
  转绿不能单独归因于 v8，需以逐例证据为准。
- **历史口径（保留，不覆盖）**：正式 run `20261006-152530` 的 `citation_support_rate` 为
  `34/41 = 0.8293`，当时高于本项目自设提交口径 `0.80`、低于 9B 的 `0.90`，9B 记为
  `incomplete`；`0.80` 不是国赛官方门槛。`20261209-225327`、`20261209-2359`、
  `20261210-200529` 均为 `36/41 = 0.8780`；`20261210-122512`、`20261210-211029`
  为 deferred（Provider 资格未全通过），语义指标为 `null`（不是未达标）。
- 离线 smoke 使用 fake Provider，只用于验证系统链路，不代表真实模型回答质量。
- 聊天页的规划入口只在用户显式选择并点击按钮时触发，不做自然语言自动分流；未点击时 `planning_unavailable`
  的安全拒答保持有效。规划答案的引用上限为 10 条；若完整课程记录证据超过预算，
  聊天答案只展示有规则证据支持的毕业要求学分，并提示前往学业规划页查看完整结果，
  不会抽取部分课程记录充当已修、在修或剩余学分的完整证据。
- GPU 容器透传与项目 GPU 模式启动已通过；默认镜像仍不含本地模型依赖和权重，
  因此不得表述为“本地模型 GPU 推理已验证”。

## 14. 获取代码

公开仓库：`https://github.com/FYZ-Hub/EduPilot-RAG`

```powershell
git clone https://github.com/FYZ-Hub/EduPilot-RAG.git
Set-Location EduPilot-RAG
# 按第 2 节配置并启动 CPU 演示
```

仓库保留完整、细粒度 Git 演进历史。比赛用 AI 对话快照、演示视频和技术 PDF 作为独立提交材料，
不放入代码仓库，避免大文件和敏感终端记录进入 Git 历史。
