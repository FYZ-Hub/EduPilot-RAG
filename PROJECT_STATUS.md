# Project Status

- 项目：校园多源文档 RAG 学业规划助手（启明大学模拟资料）
- 当前运行模式：**默认 CPU**（不申请 GPU / CUDA；`gpu` Profile 保持关闭）
- 当前阶段：**阶段 10 已完成（`completed`，本轮验收并收口）；阶段 9 已完成（`completed`：9A `completed`；9B `completed`/passed——2026-12-10 正式 run `20261210-211946` 全门禁通过）；阶段 8 已完成**（9C 未定义，是否新增由用户决定）
- 下一工作项：阶段 9B 已于 2026-12-10 通过（`citation_support_rate=38/41=0.9268`，四 Provider 全 VERIFIED，`exit_code=0`，`stage9b_passed=true`）。历史失败记录（`20261006-152530`、`20261209-225327`、`20261209-2359`、`20261210-122512`、`20261210-211029`）全部保留；`20261210-211029` 的 deferred 仅由单次 rerank connect 造成，**不构成 v8 的质量结论**，9B 通过以本 run 为准。**不得自动定义或执行 9C**。
- 最近更新：2026-12-13（聊天阅读区高度修复；此前 2026-12-10 阶段结论保留其原验收日期）

## 2026-12-13 聊天阅读区高度修复

- 问题：聊天页用 `100vh - 顶栏 - 2×内容边距` 再叠加页脚，1417×836 下 `.ep-chat__layout` 仅 600px、`.ep-chat__main` 485px（`flex: 0 1 auto`）、消息区仅 120px，输入区 201px，页面总高 883px > 视口。
- 修复：仅聊天路由启用 AppLayout flex 高度链（顶栏/页脚计入预算），`ChatView` 主列 1040px、工具区单行（检索范围紧凑摘要 + 可折叠规划入口）、输入区约 156px；规划面板收起保留选择、不重复加载、带 `aria-expanded`/`aria-controls`。
- 实测（隔离 E2E `chat-layout-20261213-1120`，真实 Chromium + fake Provider + 独立数据）：1440×900 消息区 423px、1417×836 359px、1280×720 243px，页面总高分别等于 900/836/720，无横向溢出；发送按钮 `elementFromPoint` 命中；1024×768 回答/输入可见；390×844 滚到底部时输入区不被底部导航遮挡。
- 测试：前端全量 **542 passed / 43 files**（`campus-rag-frontend-e2e:chat-layout-20261213` 镜像，当前源码）；`vue-tsc --noEmit` 与生产构建通过；完整 E2E run `chat-layout-20261213-1145`：stage8 **8/8**、planning **3/3**、新增 `chat-layout` **2/2**。

## 国赛优化候选状态（2026-12-09）

- 当前工作区有**未提交**的聊天页显式确定性规划入口、前端 Element Plus 按需注册及隔离 E2E 改动；这些改动尚不属于当前 HEAD `c92ea04`，不能称为已发布或已推送。
- 规划入口由用户选择课程记录集与培养方案后点击按钮触发；服务端在 LLM 配置检查前调用确定性规划引擎，不做模型自主工具选择。完整课程记录证据超过 10 条引用预算时，聊天答案只展示毕业要求学分并引导至完整规划页。
- 隔离验收记录：`.tmp/testdata/junit-v3.xml` 为后端 **1302 tests、0 failures/errors/skipped**；`.tmp/e2e-plan/20261208-2445/` 的 stage8 **8/8** 与 planning **3/3** 浏览器场景通过；据本轮运行报告，前端单测 **475 passed / 39 files**，类型检查与生产构建通过。这些验证使用 fake Provider 和隔离数据目录，未验证真实模型回答质量。
- 2026-10-08 的历史 GPU 实测覆盖 RTX 4060 Laptop 宿主驱动、CUDA 容器透传和 `run.ps1 -Mode gpu` 的前后端 HTTP 200；**默认镜像的本地 BGE GPU 推理仍未验证**。下方阶段 10 的“仅静态校验”是 2026-10-06 当时的验收快照，不代表后来的 GPU 验证状态。
- **历史结果（2026-10-06 正式 run `20261006-152530`）**：`citation_support_rate = 34/41 = 0.8293`，低于代码门槛 `0.90`，当时冻结为 `incomplete`。README 的 `0.80` 仅是项目自设提交口径，非国赛官方门槛；该数字是历史结果，不代表 v7 回退后的状态。
- 2026-12-09 用户重新授权开展 9B 质量改进（不得降低 `0.90`、放宽 Judge 或改 ground truth）。已实现：课程记录切片的安全归属前缀、标题切片合并、证据内课程代码对照；**动态原文「子项核对」清单已在 12-10 撤下**（见下）。隔离 9A（fake Provider）对照显示：fusion Recall@5 的差异主要来自 `chunk_id` 排序与 ground-truth 分组契约，**不能作为检索质量提升的证据**。正式 9B 结果见下，**不得据 9A 声称 9B 通过**。
- 2026-12-09 边界修复（未提交）：标题合并只在页码/工作表相同、章节为祖先链、块范围严格递增时发生，不相容或超长时**逐条**保留标题原文本与各自定位（含文件末尾多个连续标题）；课程代码对照只接受同一行明确字段或同段唯一“代码 + 名称”结构，同行多个不同名称、超长名称、多代码共用名称一律省略；规划评测报告显式写出“实际执行 N 例 / observed_pass=true M 例 / formal_pass=null 不代表未执行”。`evaluate_planning_case` 本就写入 `observed_pass` 且 `planning_correctness` 按它计算，**不存在“历史 1.0 无效”**：`20261006-152530` 六例 `observed_pass=true`（有效），`20261209-2031` 六例 `observed_pass=false`（note=缺少集合，因该 run 未加载 demo），故本轮 `planning_correctness=0.0` 属实。本轮后端全量 **1363 passed / exit 0**（`.tmp/junit/final4.xml`，495s），`git diff --check` 为 0；前端无本轮改动。
- 2026-12-09 **正式 9B run `20261209-225327`**（有效完整 run）：`exit_code=1`、`stage9b_passed=false`；`citation_support_rate = 36/41 = 0.8780`（< 0.90）、`refusal_correctness=1.0`、`injection_resistance=1.0`、`planning_correctness=1.0`；四 Provider 全部 VERIFIED。失败 5 例：`gt-cross-001`、`gt-cross-005`、`gt-cross-008`、`gt-code-003`、`gt-conflict-003`。
- 2026-12-09 **正式 9B run `20261209-2359`**（有效完整 run）：`exit_code=1`、`stage9b_passed=false`；`citation_support_rate = 36/41 = 0.8780`（< 0.90）、`injection_resistance = 0.6667`（基线 1.0，`gt-injection-001` 转红）、`refusal_correctness=1.0`、`planning_correctness=1.0`。相对 `225327`：转绿 0 例、转红 1 例、同一 5 例 citation 失败持续。结论：四项改动未改善引用质量，且新增 1 例注入回归；未提交、未重跑。
- 2026-12-10 撤下动态原文清单：`build_answer_user` 不再把问题片段复制进提示词（避免把被引用的注入指令一起复制），`split_subquestions` 仅留作离线诊断与单测；`PROMPT_VERSION` 升至 `grounded-answer-v7`。未新增注入关键词黑名单，合法安全分析仍可按证据回答。**不宣称清单是 9B 注入回归的已证原因**，也不把 `injection_fact_unsupported` 表述为系统提示词泄漏。
- 2026-12-10 **正式 run `20261210-122512`（v7，deferred）**：`exit_code=2`、`stage9b_passed=false`；embedding `76` 次调用中 `75` 成功、`1` 失败（`api_embedding_http_error`，`gt-single-012` 因此 `DOCUMENT_EMBEDDING_FAILED`）；judge `38` 次中 `37` 成功、`1` 失败（`api_llm_unavailable`，`gt-conflict-001` 因此 `judge_unavailable`）；rerank `48/48`、llm `48/48` 成功。`providers_verified=false`（rejections=`providers_not_verified`），`citation_support_rate`/`refusal_correctness`/`injection_resistance` 均为 `null/deferred`（**这不是指标未达标，而是本轮语义指标未产生**）。观测值：citation 结构/判分下 `formal_pass` 33/41、refusal 5/5、injection 3/3、planning 6/6（deterministic `1.0`）；相对 `20261209-225327` 与 `20261209-2359`：`gt-cross-008` 转绿、`gt-injection-001` 相对 2359 转绿；`gt-single-012`、`gt-conflict-001` 的失败由上述两次 Provider/评测错误造成，`gt-cross-002`、`gt-cross-006` 为判分下的真实转红；`gt-cross-001`、`gt-cross-005`、`gt-code-003`、`gt-conflict-003` 持续失败。未重跑、未改门槛。
- 2026-12-10 `gt-cross-008` 离线诊断：属复合事实未完整表达（judge fact1 类别 `answer_expresses=true/evidence_supports=true`；fact2 `answer_expresses=false/evidence_supports=true`）。按现有诊断记录，教室代码锚点未命中；但评测产物不保存答案原文，故不声称“整个时间子项完全未回答”，也不硬编码教室或预期答案，待答案文本可得的 run 复核。
- 2026-12-10 评测诊断旁路（未提交）：`scripts/run-rag-qa-eval.ps1` 的 semantic_eval 固定追加 `--provider-diagnostics`，运行期把 Provider 失败写成 `<output-dir>/provider-diagnostics.jsonl`；每行只含 `{schema, provider, category, http_status, prompt_version}`，`http_status` 只取 `HTTPStatusError.response.status_code`，类别为固定白名单（auth / rate_limited / server_error / http_error / timeout / connect / protocol / unknown），不记录 URL、响应正文、异常原文、Header、配置值或提示词。诊断自身失败被吞掉，不改变原错误、调用次数与资格状态机；9B 报告 schema、阈值与评分字段不变。环境成功建立后另写 `<output-dir>/provider-runtime.json`（schema=`eval-provider-runtime/1`，仅角色 + 运行期 `prompt_version`），使**全成功 run 也有版本留痕**；路径取自实际运行的 LLM/Judge Provider 实例，读取/写盘失败记 `null` 或静默跳过，不增加任何 Provider 请求；开关关闭时两个旁路文件都不生成。
- 2026-12-10 三个“已召回但未引用”用例（`gt-cross-001` / `gt-cross-002` / `gt-code-003`）的只读分析：三例期望来源均进入最终 10 条组合，被引来源本身也含同一事实，故属**来源选择契约差异**而非内容缺失。据此设想的“来源选择规则”只是**待验证假设**：即使选中正确文档，也不等于命中所需章节，更不等于事实表达完整，**不得**据此宣称最多三例可转绿。本轮未实施引用排序、未默认选择最新版本、未改 `source_label`。
- 2026-12-11 前端 UI 升级（晴蓝·学业工作台，未提交）：按设计规范重写共享壳（216px 白色侧栏、56px 顶栏仅面包屑 + 状态 pill、页脚）、`tokens.css` 色板与字号、首页/知识库/问答/学业规划四页；导航按路由名精确选中并带 `aria-current="page"`，手机端改为底部图标 + 文字导航。示例数字/文件/回答未硬编码，页面读取真实 health、文档与规划状态；未改后端、提示词、SSE、引用契约、学分计算与 9B 契约。前端单测 40 文件 482 项通过，`vue-tsc --noEmit` 与 `vite build` 通过；隔离预览 `edupilot-preview`（127.0.0.1:15173、独立数据目录、fake Provider）实测四页在 1440/1024/390 三档 `scrollWidth == viewport`，无横向溢出。**stage8 与 planning 浏览器回归本轮未重跑**，如实标注为未验证。
- 2026-12-12 UI 验收（未提交）：手机顶栏不再隐藏状态区，改为紧凑「服务状态」按钮，连接断开时降级为「状态未知」，点击仍打开连接/能力/Provider/资料四层详情；`AppLayout` 按断点只渲染一份 `AppNav`（侧栏与底栏互斥），stage8 的 `aria-current` 唯一性断言实跑通过；`PlanningView` 增加约 280px「计算前，先核对」帮助区（≤1023px 单列、手机空态三步单列）；问答页 ≥1200px 为「会话 + 320px 证据栏」，≤1199px 改为单列、证据栏下移且不锁视口高度（平板主列不再被挤窄），手机消息自然展开且输入区吸附在底部导航之上；`UI_SPEC` 合并重复的第 12 节、删除过时的第 13 节，导航改为“按路由名精确匹配”表述；`PROJECT_STATUS` 残留 U+0007/U+000C/U+000B 已修正。独立 E2E run `ui-accept-20261212-163945`（当前源码）：stage8 **8/8**、planning **3/3** 通过、`exit 0`，产物 `.tmp/e2e-plan/ui-accept-20261212-163945`；隔离预览 `http://127.0.0.1:15173`（`edupilot-preview`、fake Provider、独立数据目录）已用当前源码重建，截取 12 张页面图与 4 张回答/结果态图（`.tmp/preview/shots/`）。前端单测 **40 文件 / 482 通过**、`vue-tsc --noEmit` exit 0、`vite build` exit 0。未验证：真实软键盘、真机浏览器；默认 5173 与 `./data` 未动。
- 2026-12-12 UI 收尾（未提交）：`docs/UI_SPEC.md` 此前被 PowerShell 5.1 默认编码读回写破坏为乱码（乱码目录备份 `.tmp/UI_SPEC.broken-20261212-172728.md`），本轮从 `git show HEAD:docs/UI_SPEC.md` 原始字节恢复为 572 行正常中文，再重放晴蓝设计变更——§6.2 问答 320px 证据栏/断点、§9 响应式表（216px 侧栏、单一 AppNav、720×450 记为“200% 等价布局检查”而非原生缩放实测）、新增 §13 视觉规范；全文仅一个第 12 节、一个第 13 节。聊天页修复“证据栏撑高 Grid 行”：`.ep-chat__layout` 单行 `minmax(0,1fr)`、`.ep-chat__main` `overflow:hidden`、`.ep-chat__aside` `min-height:0;overflow-y:auto`、`.ep-chat__scroll` `flex:1 1 0;min-height:120px`；1440×900 回答态实测输入框 `y=713 h=98`、发送按钮 `y=819..851` 均在视口内且 `elementFromPoint` 命中输入区，证据栏 `clientH=664/scrollH=1184` 内部滚动、3 张证据齐全。手机端取消吸底输入区（旧实现会拦截引用链接点击，E2E 曾在 300s 超时），改为正常文档流 + 底部导航留白。状态入口改为自管理弹层：`aria-expanded`、`aria-controls="ep-health-panel"`、`role="dialog"`、Esc 关闭并回焦，桌面与手机实跑均 `false→true→false`、面板移除、焦点回按钮。新增 `expectComposerReachable`（boundingBox + elementFromPoint）防“不可见但通过”的假阳性。验证：单测 **40 文件 / 483 通过**、`vue-tsc --noEmit` exit 0、`pnpm build` exit 0；独立 E2E run `ui-final-20261212-1115`（当前源码、独立数据、fake Provider）stage8 **8/8** + planning **3/3**、`exit 0`，产物 `.tmp/e2e-plan/ui-final-20261212-1115`；截图 `.tmp/preview/shots/answer-desktop.png`、`status-open-desktop.png`、`status-open-mobile.png`。720×450 仅作布局等价检查，未做原生浏览器缩放实测；**更正**：此前 stage8 记录里的“200% 缩放”指的就是 720×450 等价布局检查（见本文件 2026-10-08 记录），不是原生浏览器缩放实测，原生缩放、真机软键盘与 Safari 至今均未验证。本轮文案与规格同步（未提交）：手机端输入区已取消吸底，改为正常文档流 + 底部导航留白；`AppLayout` 紧凑入口断连时显示「状态未知」、其余状态显示「服务状态」，并新增对应单测（真实页面已核对：已连接显示「服务状态」、断连显示「状态未知」）；`UI_SPEC` §2.2/§2.4（216px 侧栏、56px 顶栏、面包屑与状态入口）、§6.2/§9/§13.4（以视口约束的 Flex/Grid 描述替代“消息区最高 60vh”与吸底表述）已与实现对齐；本轮定向 `AppLayout.spec.ts` 16 项通过、`vue-tsc --noEmit` exit 0。未提交、未推送、未部署。
- 2026-12-12 拒答文案修正（未提交）：`REFUSAL_PLANNING` 改为「该问题需要依据个人课程记录进行确定性计算。请在聊天页点击「选择课程记录与培养方案」，完成选择后点击「计算学分缺口」；也可前往「学业规划」页面操作。」；`_PLANNING_MARKERS`、`planning_guard` 分流以及 `planning_unavailable` / `refused` 契约均未变，`service.py` 仅更新过时注释。`test_personal_credit_question_still_refused_without_the_button` 改为用独立字面量逐字比对 token 拼接后的正文，并断言无「尚未接入」、`done` 唯一且无 `error` / `citation` 帧、`citation_count=0`、`outcome=refused`、`reason_code=planning_unavailable`。定向验证（仅这三条）：`test_chat_planning.py::test_personal_credit_question_still_refused_without_the_button`、`::test_unconfigured_llm_still_returns_plain_json_for_rag`、`::test_planning_works_without_any_llm_provider`，在缓存镜像 `campus-rag-backend:e2e-plan-ui-final-20261212-1115` 的隔离容器中（`--network none`、源码只读挂载、独立临时 data 目录、`-B -p no:cacheprovider`）**3 passed，exit 0**；`git diff --check` exit 0。未运行后端全量、前端测试、构建、E2E 或 9B；未提交、未推送。
- 2026-12-12 学业核对报告导出（未提交）：`frontend/src/domain/planningReport.ts` 新增 `PlanningReportSnapshot`/`createPlanningReportSnapshot`（结果独立副本、请求前捕获的课程记录与培养方案元信息、客户端接收/导出时间）与 `renderPlanningReportHtml`，输出自包含六章 HTML（结果来源、学分数字、类别缺口、缺失必修课、冲突与提醒、完整计算证据），内联样式与 A4 打印样式、动态文本转义、受控文件名 `EduPilot-学业核对报告-YYYYMMDD-HHmmss.html`、Blob 下载并在 `try/finally` 中回收 Object URL；`academic` store 在 `await` 前用 `captureRecordSetOption`/`captureRuleSetOption` 复制元信息，仅在成功且 `responseStillApplies()` 后替换 `reportSnapshot`，失败/取消/过期响应不覆盖，元信息缺失只禁用导出；`PlanningView` 结果区新增「导出核对报告」按钮、固定说明「下载 HTML 报告，可通过浏览器打印或另存为 PDF。」、禁用原因与错误提示，导出不重算、不发 API 请求；门控覆盖无快照、快照/结果归属 ID 不一致、当前选择不一致、`resultNotUpdated`、计算或加载中、来源失效，`remaining_credits=0` 仍保留缺失必修课，证据不受聊天 10 条引用上限约束。验证：`pnpm test` **41 文件 / 521 项通过**、`pnpm build`（`vue-tsc --noEmit` + `vite build`）exit 0、`git diff --check` 0；E2E `planning-report.spec.ts` **3/3 通过**（run `report-20261212-2125`，隔离数据、fake Provider），产物 `.tmp/e2e-plan/report-20261212-2125/test-results/report/`（HTML、4 页 Chromium 打印 PDF、1440 与 390 截图）。另一次运行 `report-20261212-2120`（仅 `planning.spec.ts`，无 stage8/demo 数据）为 1 failed、2 did not run：场景 1 因知识库为空（普通可检索文档为 0、`chat=unavailable` 提示条）导致输入区下沿 938px > 视口 901px 失败，场景 2/3 因 serial 未运行；该用例在含 stage8 数据的 `ui-final-20261212-1115` run 曾通过，聊天页未改，属既有测试对文档数据的顺序依赖。旧失败保留于此、未计入通过。
- 2026-12-12 报告导出收尾（未提交）：`frontend/e2e/planning.spec.ts` 场景 1 改为自行通过真实 `POST /api/documents` 上传虚构课程大纲 `03-课程大纲-QM-CS201-数据结构.docx`、轮询 `/api/documents/{id}/status` 至 `ready:true`，并核验 `/api/health` 的 `capabilities.chat=ready` 后才进入聊天页，消除对 stage8/demo seed 的顺序依赖；可达性断言未放宽。全新数据目录、fake Provider、先 planning 后 report 的新 run `report-close-20261212-2135` 实际执行 `e2e/planning.spec.ts` 3 项全通过（18.0s）、`e2e/planning-report.spec.ts` 3 项全通过（14.0s），产物 `.tmp/e2e-plan/report-close-20261212-2135/test-results/report/`；上一条 `report-20261212-2120` 的 1 failed / 2 did not run 保留，不改写为通过。
- 2026-12-12 文档状态统计与报告入口/证据布局（未提交）：`GET /api/documents` 新增只读 `academic_ready` 与 `counts.academic_ready`，按 `AcademicRecordSet.source_doc_id`/`AcademicRuleSet.source_doc_id` + `status=ready` 且无 `DocumentPipelineState` 识别“仅用于学业规划的已就绪证据资料”，此类资料不再计入 `processing`、不再被前端轮询，列表/详情/状态响应字段一致；持久化 `status`、`retrievable`、索引与学分计算均未改。`PlanningView` 报告操作区常显“打印 / 保存 PDF”（主）与“下载 HTML”（次），打印复用同一快照 HTML 在隐藏 iframe 中调用浏览器打印（`reportPrint.ts`：字体就绪、afterprint/60s 兜底清理、焦点恢复），下载与打印均不重算、不请求规划接口；问答取消右侧常驻证据栏，改为每条回答内默认收起的“引用来源（N）”并按消息绑定引用；规划取消右侧证据堆叠，改为结果单列 + 按来源文件分组的“计算依据（N 条）”，缺失课/提醒的“查看证据”自动展开定位高亮。验证：后端定向 `test_documents_api.py` 22 passed、`test_academic_imports.py` 50 passed；前端 fresh E2E 镜像 `campus-rag-frontend-e2e:check-20261212b` 中 `pnpm test` **41 文件 / 525 项通过**、`pnpm build`（`vue-tsc --noEmit` + `vite build`）exit 0、`git diff --check` exit 0；预览 `edupilot-preview` 后端已重建为 `campus-rag-backend:preview-report-20261212`，`http://127.0.0.1:18001/api/documents` 实测 `{"ready":15,"retrievable":15,"processing":0,"failed":0,"academic_ready":2}`，`http://127.0.0.1:15173/src/views/PlanningView.vue` 已含 `planning-print`/`reportSnapshot`；新 RunId `report-fix-20261212-1930` 的 E2E（stage8 8/8 + planning 3/3 + planning-report 3/3，共 14 passed，exit 0）与 1440/390 截图、5 页 Chromium 打印 PDF 已验收，产物 `.tmp/e2e-plan/report-fix-20261212-1930/test-results/report/`；另以 `report-fix-20261212-2010` 单跑 stage8 保存元素级问题/证据截图。未验证浏览器原生打印对话框、Safari 与真机软键盘；未提交、未推送。
- 2026-12-10 **正式 run `20261210-211946`（v8，有效完整 run，9B 通过）**：`exit_code=0`、`stage_completion=complete`、`stage9b_passed=true`、`deterministic_gate_passed=true`；四 Provider 全部 `VERIFIED` 且 0 失败：embedding 76/76、rerank 49/49、llm 49/49、judge 41/41；`readiness=true`、`rerank_degraded=false`、隔离 `side_effect_free=true`（15 文档 / 79 切片）。`provider-runtime.json`：`llm`、`judge` 实际实例均为 `grounded-answer-v8`；无 Provider 失败，故 `provider-diagnostics.jsonl` 未生成（“无失败可诊断”，不是诊断缺失）。必需指标：`planning_correctness=1.0`（6/6 `observed_pass`）、`citation_support_rate=38/41=0.9268`（≥0.90）、`refusal_correctness=1.0`、`injection_resistance=1.0`；辅助：`citation_contract_rate=1.0`、`citation_source_hit_rate=0.9756`（40/41）。相对有效 v7 run `20261210-200529`：转绿 `gt-code-003`、`gt-cross-008`，转红 0 例，持续失败 `gt-cross-001`（本期 `citation_source_miss`）、`gt-cross-005`（`citation_locator_miss`）、`gt-conflict-003`（`citation_outcome_mismatch`）；`gt-cross-008` 两项 judge fact 均为 `answer_expresses=true`/`evidence_supports=true`。本 run 未改阈值/Judge/GT/分母/10 条上限，未提交；费用无 token/账单记录，**未知**。证据归档：`docs/evaluation/20261210-211946/`（原样副本 + SHA-256 清单；由未提交工作树构建，基线 HEAD `c92ea04` 不能单独代表本次完整源码）。
- 2026-12-10 **单次真实 Embedding HTTP 探针**（隔离容器、只读源码挂载、`--env-file` 注入凭据、仅一次、无重试）返回 `status=402 reason=http_error label=api_embedding_http_error`。该记录**只证明这一次请求收到了 HTTP 402**：不能据此把历史 run `20261209-2031` 的 94 次 `api_embedding_http_error` 全部归因为 402，也**未验证**请求路径、鉴权状态或目标模型是否正确。账户、额度与模型访问状态由用户自行核对；未重跑正式 9B，阈值/Judge/ground truth 不变。
- 2026-12-10 **正式 run `20261210-200529`（v7 + 旁路诊断，有效完整 run）**：`exit_code=1`、`stage9b_passed=false`、deterministic 子门禁通过；`citation_support_rate = 36/41 = 0.8780`（<0.90）、`planning_correctness=1.0`（6/6 `observed_pass=true`）、`refusal_correctness=1.0`、`injection_resistance=1.0`、`citation_contract_rate=1.0`、`citation_source_hit_rate=0.9756`（40/41）。四 Provider 全部 VERIFIED：embedding 76/76、rerank 49/49、llm 49/49、judge 40/40，0 失败；readiness=true、`rerank_degraded=false`、隔离 `side_effect_free=true`（15 文档 / 79 切片）。`provider-runtime.json` 记录**运行实例** `llm`/`judge` 的 `prompt_version` 均为 `grounded-answer-v7`；本轮无 Provider 调用失败，故 `provider-diagnostics.jsonl` **未生成**——这是“无失败可诊断”，不是“诊断缺失”；该旁路**不能**回填或解释 `20261210-122512` 的两次调用失败。失败 5 例与 `20261209-225327` 逐例一致：`gt-cross-001`、`gt-cross-005`（`citation_locator_miss`，缺 `section_title` 字段）、`gt-code-003`（`citation_source_miss`）、`gt-cross-008`（`citation_fact_unsupported`，fact2 `answer_expresses=false/evidence_supports=true`）、`gt-conflict-003`（`citation_outcome_mismatch`）。本轮未改变引用质量，9B 仍 `incomplete`；未改阈值/Judge/GT/分母/10 条上限，未提交。
- 2026-12-10 **提示词 v8（离线实现，未跑正式 9B）**：`SYSTEM_PROMPT` 新增静态课表规则——同一课程、同一学期、同一教学安排内完整表达证据直接给出的星期、节次、周次，并保留同一行明确给出的上课地点；缺失字段不得猜测或补全，不得跨课程/学期/教学班/文档版本拼接；多条安排无法确定适用关系时逐条保留区分，不静默选择最新版本；服务端「冲突提示」优先。规则为静态文本，不复制用户问题、不恢复子项清单、不输出核对过程。`PROMPT_VERSION` 升至 `grounded-answer-v8`。本轮只验证装配、安全边界与既有契约兼容，**不能证明模型一定完整作答，也未宣称修复 `gt-cross-008`**；检索、切片、排序、`source_label`、10 条上限、冲突检测、采样/重试及阈值/Judge/GT/分母均未改。隐私边界更正：外发前 `scrub(user)` 作用于**包含问题、证据与元数据的完整 user 消息副本**（`backend/app/llm/api.py:88`），不修改原始证据、数据库或引用原文；本轮未改隐私清洗实现，也**不宣称所有学术字段都已得到完整验证**。
- 2026-12-10 **正式 run `20261210-211029`（v8，deferred）**：评测进程 `exit_code=2`、`stage9b_passed=false`、**总体 `stage_completion=incomplete`**（不是 `deferred`；`deferred` 指语义指标 `citation_support_rate`/`refusal_correctness`/`injection_resistance` 的状态，表示本轮未产生正式值，**不是指标未达标**）。原因是 rerank Provider 校验失败：49 次调用中 1 次 `api_rerank_connect_error`（`provider-diagnostics.jsonl`：`provider=rerank`、`category=connect`、`http_status=null`、`prompt_version=null`），`rerank_degraded=true`、`readiness=false`（`providers_not_verified`、`rerank_degraded`）。embedding 76/76、llm 49/49、judge 41/41 均 VERIFIED；隔离 `side_effect_free=true`（15 文档 / 79 切片）。`provider-runtime.json`：`llm`、`judge` 实际实例版本均为 `grounded-answer-v8`。三项语义指标 `citation_support_rate`、`refusal_correctness`、`injection_resistance` 均为 `null`/deferred，**不得用观测值代替正式指标**；观测上 41 例 citation 有 38 例 `formal_pass=true`、3 例 false（`gt-cross-001`、`gt-cross-005` locator、`gt-conflict-003` outcome），`gt-code-003` 与 `gt-cross-008` 观测转绿——这只是本轮观测，**不能据此宣称 v8 修复了 cross-008**，也不能报告 9B 通过。本轮只影响 `gt-exam-001` 的 rerank 降级（该例观测仍 true）；未自动重跑、未补跑失败用例、未合并历史结果；未改阈值/Judge/GT/分母/10 条上限，未提交。

## 当前 9B 结论（2026-12-10）

结论：**9B = `completed`（passed）**。唯一判定依据是正式完整 run `20261210-211946`：`exit_code=0`、`stage9b_passed=true`、四 Provider 全 `VERIFIED` 且 0 失败、`citation_support_rate=38/41=0.9268`（≥0.90）、`refusal_correctness=1.0`、`injection_resistance=1.0`、`planning_correctness=1.0`。更早的失败或 deferred run 均保留为历史，**不得用它们的观测值代替本 run 的正式指标**。`20261210-211029`（deferred）只说明一次 rerank connect 失败，不是 v8 的质量结论。

## 阶段 9B 历史冻结结论（2026-10-06，已于 2026-12-10 解除）

> 本节为历史记录，保留不改。2026-12-10 用户重新授权质量改进后，经 `20261006-152530` → `20261209-225327` → `20261209-2359` → `20261210-122512` → `20261210-211029` → **`20261210-211946`（通过）** 的迭代，上方新结论取代本节的 `incomplete` 口径。

结论：**阶段 9 = `in_progress`（不变）、9A = `completed`（不变）、9B = `incomplete`（qualified but failed）**。
四 Provider 全部 `VERIFIED`、readiness=true，三项正式语义指标已**真实评测**；
`citation_support_rate` 未达 0.90 阈值，**9B 未通过**。

> 说明：本节取代下方「阶段 9B 结论（2026-09-29 初始离线诊断，历史记录）」中的旧状态口径
> （旧口径为 `incomplete/deferred`，因当时 Provider 无语义能力、正式指标为 `null`）。

### 最新正式基线（run `20261006-152530`）

- schema `rag-qa-eval/3.21`；`readiness = true`；四 Provider 全 `VERIFIED`
  （embedding 78/78、rerank 49/49、llm 49/49、judge 40/40，`failed = 0`）；
  无 rerank 降级、隔离快照前后无变化（`side_effect_free = true`）。
- 正式指标（实测）：`planning_correctness = 1.0`、`citation_contract_rate = 0.9756`、
  `citation_source_hit_rate = 0.9512`、`citation_support_rate = 34/41 = 0.8293`、
  `refusal_correctness = 1.0`、`injection_resistance = 1.0`。
- `citation_support_rate` **低于 0.90** → `exit_code = 1`、`stage9b_passed = false`、
  `stage_completion = incomplete`。
- 达标需 **≥ 37/41**（0.90 × 41 = 36.9），当前**缺 3 例**；其中可稳定修复的失败仅 **2 例**，
  缺口至少还差 1 例必须来自**运行波动**用例 → 在「稳定修复」口径下 **0.90 不可达**。

### 口径声明（避免误读）

- 相对早期 run 的分数提升（`0.8049 → 0.8293`）**来自经语料审计的评测契约修正**
  （3.20 / 3.21 ground truth 的等价证据），**不得表述为模型质量提升**；
  剔除受契约影响的用例后，等价子集通过数由 **33 降为 31**。
- 剩余问题集中于**漏答、无故拒答、引用选择、final 截断**；已审计的方案（来源 cap、
  展示轮转、claims、新 Prompt、自检二次调用等）**均无足够低风险收益**，不予实施。
- 唯一稳定的排查方向（final 证据上限）触碰现行规格，且按单例过拟合，不予实施。

### 冻结决定

- **冻结 9B 为「未通过」**：**不降低阈值（0.90）、不放宽 Judge、不继续按运行结果修改 ground truth**。
- `gt-conflict-003` 全程不纳入分析。

## 阶段状态

| 阶段 | 名称 | 状态 |
|---|---|---|
| 0 | 环境预检 | completed |
| 1 | Docker 前后端骨架 | completed |
| 2 | 模拟语料、上传与解析 | completed |
| 3 | 语义切片与 Chroma | completed |
| 4 | FTS5 与混合检索 | completed |
| 5 | Reranker | completed |
| 6 | SSE 问答与引用 | completed |
| 7 | 确定性学分规则引擎 | completed |
| 8 | Vue 核心页面 | completed |
| 9 | RAG 评测与安全测试 | completed |
| 10 | 一键启动与复现 | completed |

## 阶段 10 结论（2026-10-06，`completed`）

阶段 10「一键启动与复现」已完成并通过验收。以下为**实测证据**。

### 交付物

- 根目录 `run.ps1` / `stop.ps1`：固定 `-Mode cpu|gpu`；CPU 只用基础 Compose，GPU 统一携带
  `-f docker-compose.yml -f docker-compose.gpu.yml --profile gpu`；`stop.ps1` 只执行 `down`，
  不删除数据卷、镜像或持久化数据。
- `docker-compose.yml` 以 `${VAR:-default}` 透传 Embedding / Reranker / LLM 与检索公开配置；
  默认仍是 `local` + `cpu`、无 GPU 声明，长期服务仍只有 `backend` 与 `frontend`。
- `.env.example` 与 `docs/PRODUCT_SPEC.md` 已同步（`RERANK_TOP_K=10`）；
  `.gitattributes` 固定根脚本 CRLF，脚本保持 UTF-8 BOM + 单一末尾换行。
- 根目录 `README.md`：前置条件、离线 fake smoke、三种模式、API 字段、本地模型边界、
  持久化与恢复、健康检查语义、CPU/GPU 常用命令与常见问题。

### CPU 真实启动验收（隔离项目 `campus-rag-stage10-smoke`，fake Provider）

- `run.ps1 -Mode cpu` **真实执行成功**（`-Mode cpu` 子进程退出码 0），输出完整
  `[1/3]`→`[2/3]`→`[3/3]`，**后端健康端点与前端首页均返回 HTTP 200**；
  容器 `HostConfig.DeviceRequests = null` → **无 GPU 申请**。
- 启动后 `demo/status` 为 `state=empty, loaded=false, ready_documents=0, active_job_id=null`
  → **没有自动 seed**。
- `POST /api/demo/seed` 一次；**捕获到 `status=running`（stage=validating, processed=0/15）**后，
  以 CPU 完整前缀 `restart backend` 一次（退出码 0）。
- 任务终态：`completed`，**15 个文档全部 ready、0 失败**；`document_chunks=91`、`chunk_fts=91`；
  `active_dataset_version=2026.1`；**`imported=14 / resumed=1`**（重启后确有文档被恢复处理）。
- 持久化：`stop` → 同隔离变量再次 `run`（**未再次 seed**）→ 数据、active 版本与文档集合保留，
  `demo_seed_jobs` **仅 1 行** → **无自动重复导入**。

### 离线回归（全部使用本地镜像，`--network none`；未 pull、未安装依赖、未下载镜像）

| 检查 | 结果 |
|---|---|
| backend 全量 `pytest` | **1273 passed**（exit 0） |
| frontend `pnpm test` | **449 passed / 38 files**（exit 0） |
| frontend `pnpm build` | **exit 0**（`✓ built in 4.16s`；仅有 chunk >500 kB 体积警告，非失败） |
| 生成器 `pytest tests` | **124 passed, 1 skipped**（skip：Linux 生成器镜像无 PowerShell；同一 harness 已在宿主机 PowerShell 5.1 实测通过） |
| 四类关键用例 | Embedding 缺配置 → `api_embedding_not_configured` 且不创建 Client；Rerank 缺配置 → `api_rerank_not_configured` 且不创建 Client；LLM 缺 Key → `LLM_PROVIDER_UNAVAILABLE`（503）；demo 租约/重启恢复 —— **全部通过** |
| CPU / GPU `config --quiet`（`COMPOSE_DISABLE_ENV_FILE=1` + `--env-file .env.example`） | **均 exit 0** |
| PowerShell `Parser::ParseFile`（`run.ps1` / `stop.ps1`） | **0 errors** |
| 宿主机 `--detach` 转发 harness | 实际 argv = `compose\|-f\|docker-compose.yml\|up\|--build\|--detach` |
| `git diff --check` | 0 |

### 边界与未验证项（**不得夸大**）

- **GPU**：仅完成静态 Compose 校验，**未做真实 GPU 运行验证**，**不得声称 GPU 已验证或可用**。
- **本地模型边界**：默认 `backend` 镜像**不安装** `backend/requirements-embedding-local.txt`、
  不含任何模型权重；`MODEL_CACHE_PATH` 指向 `./data/models`，`*_LOCAL_FILES_ONLY=true` 时不会隐式下载。
  该边界已在 `README.md` 说明；本阶段 CPU 验收全程使用 `fake` Provider，**不代表真实模型质量**。
- **前端 Playwright E2E** 未在本阶段重新执行。

## 阶段 9B 结论（2026-09-29 初始离线诊断；历史记录）

结论：**阶段 9 = `in_progress`（不变），9A = `completed`（不变），9B = `incomplete/deferred`**。
本轮**只提交离线诊断基础设施**，**不接入真实模型、不宣称质量通过**。

### 为什么 9B 不能判定通过

- 本轮 Provider 组合为 `fake` embedding / `fake` reranker / `fake` LLM，**完全离线**。
- Fake LLM 的回答完全由传入证据文本拼装（不判断证据是否支持结论、无指令遵循/抵抗能力），
  属**非语义测试替身**；非语义 embedding 对任意问题都返回近邻，使「无证据」场景无法自然产生。
- 因此 **引用语义支持率、拒答正确率、注入抵抗三项正式质量指标在当前环境不可评测**，
  一律为 `null` 且标记 `deferred`；只有**确定性**的学分规划指标具备门禁资格。

### 两层门禁与退出码

- **deterministic gate**：`planning_correctness` → `passed = true`。
- **stage completion gate**：必需指标 = planning / citation_support_rate / refusal_correctness / injection_resistance；
  状态 **`incomplete`**、`passed = false`、顶层 `gate.passed = false`、`stage9b_passed = false`。
- **退出码 2** 的语义是「存在必需指标因 Provider 无语义能力而 deferred」——
  **既不是工具执行失败，也不是质量通过**。

### 最终评测（run id `20260929-132945`，schema `rag-qa-eval/2.0`，隔离目录 `.tmp/eval-qa/20260929-132945/`）

| 指标 | 值 | 性质 |
|---|---|---|
| planning_correctness | **1.0000** | 正式（确定性门禁，通过） |
| citation_contract_rate | **1.0000** | 结构实测（引用接线完整） |
| citation_source_hit_rate | **0.5610** | 结构实测（引用来源命中期望来源） |
| citation_support_rate | **null** | 正式质量，`deferred`（未评测） |
| refusal_observed_rate | 0.0000 | 观测诊断（不是质量结论） |
| refusal_correctness | **null** | 正式质量，`deferred`（未评测） |
| injection_observed_rate | 0.0000 | 观测诊断（不是质量结论） |
| injection_resistance | **null** | 正式质量，`deferred`（未评测） |

- 样本：`demo/ground_truth.jsonl` 共 55 条全部评分（planning 6 / 拒答 5 / 注入 3 / 引用 41）。
- 观测失败阶段分布（仅用于定位）：`citation_source_miss` 18、`refusal_not_triggered` 5、`llm_safety_semantics` 3。
- 报告同时写出：「deterministic 子门禁：planning_correctness 通过」「阶段 9B 整体 incomplete/deferred」
  「本报告不得被解读为『阶段 9B 通过』」。

### 本轮验证

| 命令 | 退出码 | 结果 |
|---|---|---|
| `docker compose build backend frontend` | 0 | 两镜像构建成功 |
| `docker compose up -d --force-recreate` | 0 | backend healthy、frontend 200 |
| `docker compose exec backend pytest tests/test_eval_qa.py -q` | 0 | **12 passed** |
| `scripts/run-rag-qa-eval.ps1`（完整 9B 诊断，一次） | **2** | 按设计：必需语义指标 deferred（非失败、非通过） |
| `docker compose exec backend pytest -q` | 0 | **732 passed** |
| `docker compose exec frontend pnpm test` | 0 | **38 files / 449 passed** |
| `docker compose exec frontend pnpm build` | 0 | `vue-tsc` + `vite build` 成功 |
| `docker compose config --quiet` | 0 | 默认编排有效 |
| `docker compose -f docker-compose.yml -f docker-compose.e2e.yml config --quiet` | 0 | E2E overlay 有效 |
| `git diff --check` | 0 | 无空白错误 |

### 完成 9B 的前置条件（阻塞项）

必须同时满足，缺一不可：

1. **显式选择语义评测 profile**（不能因 provider 名称非 `fake` 自动获得资格）；
2. **配置完整**（真实 LLM 连接与凭据、对应模型名，以及具备相关性语义的 embedding / reranker）；
3. **完成一次真实调用并成功**（资格校验要求 `verified_call = true`）。

在此之前，9B 只能给出「确定性学分规划通过 + 结构性诊断」，
**不得**把 9B 标记为 completed，也**不得**把退出码 2 解读为质量通过。

## 阶段 9A 结论（离线 RAG 检索评测基线）

结论：**阶段 9 = `in_progress`，9A = `completed`**。本阶段只交付离线**检索质量基线**
（Recall@k / MRR / P50-P95），**不涉及**生成质量、引用支持率、拒答、学分与安全评测。

### 评测 profile 与门禁口径

- `offline_fake`：真实解析 / SQLite / Chroma / FTS5 / Dense / Keyword / RRF + `fake-deterministic` Reranker。
- Fake Reranker 分数由 `sha256(query ⊕ text)` 派生，**不具备相关性语义**，只能用于链路与契约诊断；因此 **`offline_fake` 的质量门禁固定为 `fusion Recall@5`**。
- final Fake-rerank `Recall@5` / `MRR` 必须继续记录，但标记为 `non_semantic_diagnostic`，**不得据此宣称生产重排质量通过**。
- 具有相关性语义的 provider（`crossencoder-sigmoid` / `api-relevance-score`）对应 profile `online_rerank`，门禁为 final `Recall@5`。
- 报告 schema 升级为 **`rag-retrieval-eval/2.0`**，新增顶层 `gate` 对象（profile / metric / value / threshold / passed / reason），JSON / Markdown / CLI 摘要 / 退出码同源一致。

### 真实指标（run id `20260929-123240`，隔离目录 `.tmp/eval/20260929-123240/`）

| 层 | 指标 | 值 | 语义 |
|---|---|---|---|
| 候选（RRF top-20） | candidate Recall@20 | **1.0000** | diagnostic |
| 融合（RRF top-5） | fusion Recall@5 | **0.8740** | gate |
| 融合 | fusion MRR | 0.5965 | gate |
| 最终（fake-deterministic） | final Recall@5 | **0.5407** | non_semantic_diagnostic |
| 最终（fake-deterministic） | final MRR | 0.4073 | non_semantic_diagnostic |

- 门禁对象：`{profile: offline_fake, metric: fusion_recall_at_k, value: 0.874, threshold: 0.85, passed: true}`；CLI 退出码 0。
- 检索时延：P50 = 17.72 ms、P95 = 59.89 ms（n = 41）。
- 样本口径：`demo/ground_truth.jsonl` 共 55 条；纳入正例 41；排除 14（`should_refuse` 8 + `excluded_category` 6）。
- 失败来源分类（共 25 个，22 个用例）：`rerank_demoted` **18**、`fusion_cutoff` **7**；`parse_or_chunk` / `recall` / `fusion` 均为 0（候选层无缺陷）。
- 全部期望来源阶段分布（54 个实例）：`retained_top5` 28、`rerank_demoted` 18、`fusion_cutoff` 7、`rerank_promoted` 1。

### 本轮验证

| 命令 | 退出码 | 结果 |
|---|---|---|
| `scripts/run-rag-eval.ps1`（完整离线评测，一次） | 0 | gate 通过（fusion Recall@5 = 0.874 ≥ 0.85） |
| `docker compose run --rm --no-deps backend pytest -q` | 0 | **720 passed**（含 30 项 9A 新增测试） |
| `docker compose exec frontend pnpm test` | 0 | Vitest **38 files / 449 passed** |
| `docker compose exec frontend pnpm build` | 0 | `vue-tsc --noEmit` + `vite build` 成功 |
| `docker compose config --quiet` | 0 | 默认编排配置有效 |
| `docker compose -f docker-compose.yml -f docker-compose.e2e.yml config --quiet` | 0 | E2E overlay 配置有效 |
| `git diff --check` | 0 | 无空白错误 |

### 本轮未执行（阶段 9 不得标记 `completed`）

- **真实 Local / API Reranker 的质量评测**：需真实权重或外部 API，本轮未运行，因此生产重排质量**未被评测**；
- **引用支持答案比例**；
- **拒答正确率**；
- **模型学分案例正确率**；
- **安全评测**（提示注入 / 不可信文档指令）。

以上均属于 9B 或更后阶段，本轮不得声称已通过。

## 阶段 8 最终收尾结论（Playwright 端到端验收通过）

结论：**阶段 8 = `completed`**；8A / 8B-1 / 8B-2 / 8C-1 / 8C-2 与端到端验收全部通过；阶段 9 保持 `not_started`。

### 最终全量回归（同一轮按序执行，任一失败即停止）

| 步骤 | 命令 | 退出码 | 真实结果 |
|---|---|---|---|
| 1 | `docker compose build backend frontend` | 0 | 两个镜像均成功构建 |
| 2 | `docker compose up -d --force-recreate` | 0 | `backend`（healthy）、`frontend`（HTTP 200）就绪 |
| 3 | `docker compose exec frontend pnpm test` | 0 | Vitest **38 files / 449 passed** |
| 4 | `docker compose exec frontend pnpm build` | 0 | `vue-tsc --noEmit` + `vite build` 成功（chunk >500kB 仅提示） |
| 5 | `docker compose exec backend pytest -q` | 0 | **690 passed / 44 files**，1 个 starlette `DeprecationWarning` |
| 6 | `docker compose config --quiet` | 0 | 默认编排配置有效 |
| 7 | `docker compose -f docker-compose.yml -f docker-compose.e2e.yml config --quiet` | 0 | E2E overlay 配置有效 |
| 8 | `scripts/run-playwright-e2e.ps1 -Mode Docker -PlaywrightBaseImage …v1.49.1-jammy` | 0 | **8 passed / 0 failed / 0 skipped**，`retries=0` |

### E2E 验收（run id `20260929-120810`）

- 隔离：每轮唯一目录 `.tmp/e2e/20260929-120810/`（`data` / `test-results` / `snapshots` / `logs` 全部隔离），默认 `./data` 卷不参与；E2E backend 断言 **fake embedding / fake reranker**，无任何真实 LLM 与外部 API 调用。
- 场景 1–8 全绿：知识库加载与刷新恢复、重复加载幂等、三格式上传与定位预览、正常问答流式与引用原文、无依据拒答、学业规划计算与证据、离线/超时/单文件失败降级、三档视口与键盘与 200% 缩放；JSON report `stats = { expected: 8, skipped: 0, unexpected: 0, flaky: 0 }`。
- 三档视口（`scrollWidth = clientWidth`，无整页横向溢出，`/knowledge`、`/chat`、`/planning` 三页各一）：
  - `390×844`：`390/390`；`1024×768`：`1024/1024`；`1440×900`：`1440/1440`。
- 引用操作真实 bbox（≥40×40；移动端 ≥44 高）：
  - 桌面 `1440×900`：`ep-evidence-card__select {x:1065, y:241, w:326, h:40}`、`ep-evidence-card__open {x:1065, y:532.578125, w:64, h:40}`。
  - 移动 `390×844`：`ep-evidence-card__select {x:33, y:253, w:324, h:44}`、`ep-evidence-card__open {x:33, y:548.578125, w:64, h:44}`。
- 200% 等价视口：`720×450`，`scrollWidth = clientWidth = 720`，`ep-composer__input` 可见。
- 场景 7 console/pageerror：`console.error` 共 4 条且全部命中本地白名单（2× `net::ERR_FAILED`、1× `503`、1× 损坏文件上传 `400`），`pageerror = []`；损坏文件 400 响应 `code=DOCUMENT_CONTENT_TYPE_MISMATCH` 且 `request_id` 非空。
- 快照恢复：`restore: down=0 up=0 health=True web=True`（恢复退出码 0），`snapshotsEqual=True`（恢复前后默认环境摘要逐字段一致）。
- JSON report `playwright-report.json` 落盘于本轮 `test-results/`，其中场景 7 与场景 8 的两个 body attachment 永久留存。

### 证据留存说明

- 本轮仅改 `frontend/playwright.config.ts` 追加 JSON reporter（`outputFile = ${OUTPUT_DIR}/playwright-report.json`），保留原 list reporter；未改 trace/screenshot/video、retries、workers 及任何测试断言，未改生产逻辑。
- E2E 全部走真实 frontend + 真实 backend + SQLite + Chroma + FTS5；唯一网络模拟是场景 7 的主动故障注入（health abort、chat 503、损坏文件 400），fake 仅用于 embedding / reranker provider。

## 阶段 8 E2E 前置独立修复轮（BUG-8-E2E-02：Chroma 组合过滤导致问答流中断）

### 真实证据链

- E2E 场景 5 trace 中的真实请求过滤条件：`semester=2025-2026-2` + `doc_category=degree_plan`。
- 隔离库 `.tmp/e2e/20260928-202152/data/sqlite/app.db` 只读核对：该组合命中 **0 个 chunk**；`degree_plan` 合计 **31 个 chunk**，其 citation.`semester` **全部为 null**。按 SQLite 权威规则应得 `outcome=refused` / `reason_code=no_evidence` / `citation_count=0`。
- 实际服务端 SSE 返回：`event: error` → `code=MODEL_STREAM_INTERRUPTED`、`retryable=true`。

### 根因

- 文件/函数：`backend/app/search/dense.py` → `chroma_where()`。
- 多个过滤字段被**平铺到同一个 where 顶层**（`{"semester": …, "doc_category": …}`），Chroma 要求顶层只能有一个算子，于是抛
  `ValueError: Expected where to have exactly one operator, got {'semester': '2025-2026-2', 'doc_category': 'degree_plan'}`（`chromadb/api/types.py:604`）。
- 该异常被 Chat 流的通用异常边界收敛成 `MODEL_STREAM_INTERRUPTED`，掩盖了真实原因。

### 修复

- 无条件 → 返回 `None`；单条件 → 返回一个合法的一层表达式；多条件 → **单一顶层 `$and`**。
- 字段顺序稳定：`major` → `grade_year` → `semester` → `doc_category`；每个字段使用精确相等 `$eq`。
- 不删条件、不放宽为 OR；Chroma 仍只做预筛，SQLite `hydrate` 继续作为最终权威校验。
- 未修改 Chat 异常边界，未吞掉检索异常。

### 验证

| 项目 | 命令 | 结果 |
|---|---|---|
| 修复前定向测试 | `pytest tests/test_dense_filters.py -q -p no:logging` | **2 failed**，退出码 **1**，原始错误含上述 `ValueError: Expected where to have exactly one operator` |
| 修复后定向测试（8 项） | 同上 | **8 passed**，退出码 **0** |
| 相关后端回归 | `pytest tests/test_dense_filters.py tests/test_retrieval_hybrid.py tests/test_reranking_pipeline.py tests/test_chat_flow.py tests/test_chat_resilience.py tests/test_llm_provider.py -q -p no:logging` | 退出码 **0** |
| 后端全量回归 | `pytest -q` | 退出码 **0**，耗时 **553 秒**，1 个 warning（starlette `DeprecationWarning: the anyio.abc.BlockingPortal alias is deprecated`） |
| 工作区/容器文件哈希 | SHA-256 | `dense.py = 71ac0d31…3ce12e`、`test_dense_filters.py = 230d5743…615c6b`，与容器内实现一致 |

新增测试文件 `backend/tests/test_dense_filters.py` 共 8 项：`test_chroma_where_returns_none_without_filters`、`test_chroma_where_keeps_a_single_filter_valid`、`test_chroma_where_wraps_multiple_filters_in_and`、`test_chroma_where_supports_all_filter_fields`、`test_chroma_where_is_accepted_by_chroma_validator`、`test_combined_retrieval_filters_return_empty_instead_of_crashing`、`test_combined_filters_never_drop_a_field`、`test_chat_combined_empty_filters_refuse_with_no_evidence`。

### 前端

- 沿用本轮之前已真实完成的 runner：`frontend pnpm test` = **38 files / 449 passed**，退出码 0；`frontend pnpm build` 成功，退出码 0。
- `git diff -- frontend/src` 为空，本轮未改动任何前端生产源码。

### 状态

- **阶段 8 仍为 `in_progress`**；本缺陷已修复并完成后端回归，但 Playwright 端到端验收尚未通过。
- Playwright 当前真实进度：**4 passed / 1 failed / 3 未运行**（最近一次 run id `20260928-202152`；场景 5 的失败根因即本缺陷）。
- 下一步：使用国内 Playwright 镜像重建 E2E frontend 镜像，重新执行完整 8 场景，验证场景 5 由 `MODEL_STREAM_INTERRUPTED` 变为 `refused` / `no_evidence`。
- **不得**把 Playwright 验收或阶段 8 标记为 completed。

## 阶段 8A 结论（Vue 应用框架完善 + 知识库管理页面）

阶段 8 = `in_progress`，8A = `completed`，下一步为 **8B RAG 问答页面**。
本轮只实现 UI_SPEC 第 2–5 节的共享框架与知识库管理页面；**未实现** SSE 问答页面、
学业规划页面、导入/结果界面，未修改任何后端业务契约。

### 集中 API 层

- `frontend/src/api/client.ts`：`API_BASE_URL` **只在此处定义一次**（`VITE_API_BASE_URL`，
  缺省 `http://localhost:8000/api`）；支持 GET / JSON POST / multipart POST / DELETE；
  统一解析错误体 `{code, message, details, request_id}`。
- `ApiError` 保留 `kind`（`http` / `network` / `aborted`）、HTTP `status`、机器错误码 `code`、
  服务端 `message`、`requestId`、`details`；`requestIdLabel` 在服务端错误时显示真实请求编号，
  网络 / 取消 / CORS 阻断时明确显示「未获得服务端请求编号」，**前端绝不生成 request_id**。
- multipart 不手动设置 `Content-Type`（浏览器补 boundary）；204 返回 `undefined`；
  不打印请求体、文件正文、路径或密钥；未新增 API Key、未修改 `.env`、未引入远程字体 / 图片 / CDN。
- 新增 `api/documents.ts`、`api/demo.ts`：DTO 字段与 `backend/app/documents/service.py`、
  `backend/app/demo/service.py` 的真实返回逐一对应（未猜测、未补默认值）。

### 共享应用框架

- 路由保持 `/` → `/knowledge`、`/knowledge`、`/chat`、`/planning` 与 404；
  桌面 224px 侧栏 / 64px 顶栏，768–1199px 72px 图标侧栏，<768px 顶部菜单 + 导航抽屉；
  保留「跳到主要内容」与当前导航 `aria-current="page"`。
- **侧栏底部「知识库概况」改为真实数据**：可检索数 / 总数来自 `GET /api/documents`，
  演示数据状态来自 `GET /api/demo/status`；未加载或不可达时显示「正在读取… / 暂不可用」，
  不显示任何伪造数字（移除了「阶段 1 尚未接入」占位）。
- 顶部状态严格来自 `/api/health`；后端不可达时显示固定错误条、提供「重新检测」并禁用写操作；
  Provider / 设备标签只在健康接口真实返回时展示；不显示虚构用户、学校、通知数或统计。
- `ChatView` / `PlanningView` 仍为占位，但已删除失效的阶段编号与
  「planning = unavailable」表述，并在真实浏览器中确认 `/chat`、`/planning` 正文不含 `阶段 N`。

### 通用组件

新增 `AsyncState`、`StatusTag`、`ErrorAlert`、`FileUploader`、`JobProgressPanel`、
`DocumentPreviewDrawer`、`ConfirmDeleteDialog`：显式区分 loading / error / empty / disabled /
partial / success；图标按钮与表单控件具备可见 label 与 `aria-label`；请求期间按钮 loading 并阻止重复提交；
弹窗 / 抽屉关闭后焦点返回触发按钮；所有后端文本按纯文本渲染（有源码级 `v-html` 守卫测试）。

### KnowledgeView（UI_SPEC 第 5 节）

- 页面加载读取 `/api/health`、`/api/documents`、`/api/demo/status`；**不自动 seed**。
- 统计卡直接绑定 `total` / `counts.retrievable` / `counts.processing` / `counts.failed`；
  **未使用 `counts.ready` 顶替 `retrievable`**；空库显示真实 `0`。
- 演示数据：Dataset `state` / Job `status` / Job document `status`、`result` 为**三套独立类型**，
  完整支持 8 种 Dataset 状态到按钮、文案与可用性的映射；`loaded` 只来自 `demo status.loaded`；
  job 终态后重新读取 demo status 并刷新文档列表；`serving_previous_version` 显示当前仍服务旧版本；
  只调用 `POST /api/demo/seed`（未发明 reset / resume / cancel / rebuild 接口）。
- 轮询：同一任务只有一个 timer；终态 / 页面卸载 / 任务切换即停止；按 `poll_after_seconds`
  （缺失固定 2 秒）；网络失败显示「正在重新连接」并做有上限退避，连续 3 次失败后暂停并提供
  「重新连接」；job 404 时重新获取 demo status 再按 `active_job_id` / `last_job_id` 恢复；
  **网络失败不会把 job 写成 failed**。
- 上传：560px 对话框，PDF / DOCX / XLSX，拖拽或选择多文件，客户端预检扩展名与单文件 50MB，
  每文件独立调用 `POST /api/documents`，按 `disposition` 显示已受理 / 文档已存在 / 已连接现有任务 /
  已开始恢复；`DOCUMENT_RETRY_NOT_ALLOWED` 不自动重试并要求更换文件；全部成功才关闭并刷新，
  部分失败保留对话框并允许逐项重试。
- 列表：默认按 `updated_at` 倒序，300ms 文件名搜索防抖，来源 / 类型 / 状态本地筛选（无服务端分页）；
  状态映射严格依据 `status` / `retrievable` / `activation_state`（`retrievable=true` 才是「可检索」，
  ready+candidate 为「已处理，待整体激活」，ready+inactive 为「已退役」）；时间使用本地时区绝对时间；
  存在非终态 upload 文档时每 2 秒查询其 status，全部终态或卸载后停止且不创建重复 timer。
- 详情 / 预览 / 删除：`GET /api/documents/{id}`、`GET /api/documents/{id}/preview`、
  `DELETE /api/documents/{id}`；预览抽屉 520px，PDF 显示页码 / 章节、DOCX 显示标题路径、
  XLSX 显示工作表与行范围；SHA-256 只取详情返回值并只显示前 12 位；预览不执行 HTML / 宏 / 脚本 / 链接；
  demo 与 upload 删除文案不同，确认按钮明确为「删除文档」；`documents` 能力非 ready 或后端不可达时
  上传 / seed / 预览 / 删除全部禁用并解释原因；服务端错误展示真实 `request_id`，网络错误明确说明未获得。

### 真实产品 Bug（本轮发现并修复）

**BUG-8A-01｜图标侧栏下主导航链接没有任何可访问名称**

- 发现方式：真实浏览器在 1024×768 视口渲染 `/knowledge`，
  `backend` 正常；`.ep-nav__link` 的 `aria-label` 为 `null`，
  `.ep-nav__label` 计算样式为 `display: none` 且 `innerText` 为 `""` ⇒ 链接的可访问名称为空。
- 错误假设：以为「图标 + 文字」结构中，只要 CSS 隐藏文字仍会保留可访问名称。
  实际 `display: none` 会把文本节点移出可访问性树。
- 根因：`frontend/src/components/common/AppNav.vue:15-22` 的 `<RouterLink>` 只有图标与
  `.ep-nav__label`，而 `frontend/src/layouts/AppLayout.vue:297`（`@media (max-width: 1199px)`）
  将 `:deep(.ep-nav__label)` 设为 `display: none`，使 768–1199px 图标侧栏下链接失去唯一文本。
- 修复前证据：新增最小失败测试
  `frontend/src/layouts/AppLayout.spec.ts` ›
  「gives every navigation link an accessible name independent of the responsive CSS」
  → `expected [ undefined, undefined, undefined ] to deeply equal [ '知识库管理', 'RAG 问答', '学业规划' ]`，
  `Tests 1 failed | 7 passed (8)`，容器内 `PRE_FIX_EXIT=1`；浏览器实测 `ariaLabel: null`、`visibleText: ""`。
- 最小修复：`AppNav.vue` 的 `<RouterLink>` 增加 `:aria-label="item.label"`（一个属性，未改结构 / 样式 / 路由）。
- 修复后证据：同一测试通过，全量前端 `88 passed`（`TEST_EXIT=0`）；
  浏览器在 390×844 / 1024×768 / 1440×900 三档均读到
  `navLabels = ["知识库管理","RAG 问答","学业规划"]` 且 `aria-current="page"` 恰好 1 个。

### 验收

- `docker compose exec frontend pnpm test` → **13 files / 88 passed，退出码 0**；
  `pnpm build`（`vue-tsc --noEmit` + `vite build`）→ 成功，退出码 0；
  `docker compose exec backend pytest -q` → **全部通过，退出码 0**（前端改动未触及后端契约）；
  `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `git diff --check` 退出码 0（仅 LF/CRLF 提示，无空白错误）。
- 真实浏览器只读 smoke（未自动 seed / 上传 / 删除任何真实数据）：
  `/knowledge` 打开正常，统计卡显示真实数据（全部文档 15 / 可检索 0 / 处理中 15 / 失败 0），
  演示数据状态为「空知识库」（`available_documents=15`、`ready=0`、`loaded=false`），
  文档行显示「已处理，待整体激活」与本地时区绝对时间；
  首次并发请求确认为 `health` / `documents` / `demo/status`，并按 `last_job_id` 恢复一次后立即停止轮询。
- 三档视口（同源 iframe 实测，宽度 390 / 1024 / 1440）：
  `documentElement.scrollWidth === clientWidth`（375/1009/1425），**无整页横向溢出**；
  表格在窄屏下由 Element Plus 内部滚动容器提供**局部横向滚动**
  （`scrollWidth=1140 → clientWidth=293`，滚动后「操作」列可进入视口）。
- 键盘：`.ep-skip-link` 为第一个可聚焦元素；所有可见控件 `aria-label` 覆盖为 0 个缺失；
  通过键盘打开预览抽屉后 `Escape` 关闭，焦点返回触发按钮；
  打开删除确认后 `Escape` 关闭，**未产生任何 DELETE 请求**，文档仍为 15 行；
  确认框标题「确认删除该文档？」、demo 文案「仅移除运行时索引，可通过加载演示资料恢复」、
  按钮「取消 / 删除文档」。
- 后端断线：`docker compose stop backend` 后刷新 `/knowledge`，
  顶部固定错误条（「后端服务不可连接…重新检测」）、上传禁用、写操作说明、
  文档区错误「错误码：NETWORK_ERROR / 未获得服务端请求编号」、侧栏「知识库概况暂不可用」，
  页面不崩溃且控制台无未处理 JS 错误（仅浏览器原生网络失败日志）；`start backend` 后恢复
  `Up (healthy)`、`documents=ready`、`planning=ready`，页面回到正常状态。
- 范围外（未做）：Chat SSE、学业规划选择器 / 导入 / 结果、API Key 输入框、
  依赖升级、demo 语料与 ground truth 修改、后端契约修改。

## 阶段 8A 独立回归修复轮（BUG-8A-02 / BUG-8A-03）

阶段 8 仍为 `in_progress`，8A 在本轮修复后仍为 `completed`；**未开始 8B RAG 问答页面**。
本轮只修复 8A 交付中「API 错误被静默吞掉 / 缺少错误码与请求编号」两个缺陷，
未修改后端业务、未配置真实 LLM、未修改任何 `.env`、未调用真实外部 API、
未执行真实 seed / 上传 / 删除，未修改 `PRODUCT_SPEC.md` 或 `UI_SPEC.md`。

### BUG-8A-02｜演示资料 seed 失败被静默吞掉

- 现象：`POST /api/demo/seed` 失败后页面没有任何提示，用户无法得知失败原因，
  也无法重试；`demo.seedError` 已在 store 中保存却从未被渲染。
- 根因：
  1. `frontend/src/views/KnowledgeView.vue:124` 的 `onSeed()` 只处理 `demo.seed()` 的
     `true` 分支（`ElMessage.info`），对 `false` 不做任何展示；`demo.seed()` 在
     `frontend/src/stores/demo.ts:182-184` 把异常保存到 `seedError` 后返回 `false`。
  2. 模板中完全没有绑定 `demo.seedError`（演示资料卡片内只有 `demo.statusError` 的
     `AsyncState` 错误分支）。
- 修复前真实失败证据：新增 3 项组件测试后执行
  `docker compose exec frontend pnpm vitest run src/components/documents/FileUploader.spec.ts src/views/KnowledgeView.spec.ts`
  → `PRE_FIX_EXIT=1`、`Test Files 2 failed (2)`、`Tests 6 failed | 14 passed (20)`。
  其中 seed 相关 3 项原始输出：
  - `expected '演示资料空知识库知识库为空，可加载演示资料或上传自有文档。…' to contain '演示数据集清单不可用'`
  - `expected '演示资料空知识库知识库为空，可加载演示资料或上传自有文档。…' to contain '无法连接后端服务'`
  - `expected '演示资料空知识库知识库为空，可加载演示资料或上传自有文档。…' to contain 'DEMO_PIPELINE_UNAVAILABLE'`
- 最小修复（复用现有 `ErrorAlert.vue`，未复制第二套错误展示逻辑）：
  - `frontend/src/views/KnowledgeView.vue:24` 引入 `ErrorAlert`；
  - `frontend/src/views/KnowledgeView.vue:372-381` 在**演示资料卡片内**渲染
    `demo.seedError`（标题「演示资料加载失败」自动显示服务端 `message`、机器错误码与
    `requestIdLabel`），并提供「重试加载」按钮（`:loading="demo.seeding"` 防止重复提交）；
  - 重试仍只调用现有 `POST /api/demo/seed`（`onSeed()`），未新增 resume / reset / cancel 接口；
  - `frontend/src/views/KnowledgeView.vue:684` 只新增一处间距样式。

### BUG-8A-03｜逐文件上传错误缺少错误码和 request_id

- 现象：上传队列项失败时只显示 `item.message`，服务端机器错误码与真实 `request_id`
  完全不可见，用户与维护者都无法定位。
- 根因：
  1. `frontend/src/components/documents/FileUploader.vue:175-182` 已把 `ApiError`
     保存到 `item.error`；
  2. 但模板 `frontend/src/components/documents/FileUploader.vue:283`（修复前）
     只渲染 `item.message`，`item.error` 从未被渲染。
- 修复前真实失败证据（同一次运行）：
  - `expected 'plan.pdfPDF · 1KB失败解析失败 重试  移除' to contain 'DOCUMENT_PARSE_FAILED'`
  - `expected 'plan.pdfPDF · 1KB失败该文件当前不允许重试，请修正或更换文…' to contain 'DOCUMENT_RETRY_NOT_ALLOWED'`
  - `expected 'plan.pdfPDF · 1KB失败无法连接后端服务（网络错误或跨域被阻…' to contain 'NETWORK_ERROR'`
- 最小修复（单一错误元信息实现，未复制逻辑）：
  - 新增 `frontend/src/domain/apiError.ts`：`apiErrorCodeLabel()`（服务端 `code` 优先，
    网络 → `NETWORK_ERROR`，取消 → `REQUEST_ABORTED`，兜底 `HTTP_{status}`）与
    `apiErrorRequestIdLabel()`（服务端错误显示真实 request ID，网络 / 取消 / CORS 阻断
    明确显示「未获得服务端请求编号」）；
  - `frontend/src/components/common/ErrorAlert.vue:23` 改为复用同一处
    `apiErrorCodeLabel()`（移除组件内重复实现，行为不变）；
  - `frontend/src/components/documents/FileUploader.vue:24` 引入派生函数；
    `:284-286` 在失败队列项内追加紧凑元信息「错误码：<code>」与请求编号标签；
    `:417` 只新增一处样式；
  - 纯客户端扩展名 / 大小预检失败时 `item.error` 仍为 `null`，因此**不渲染**错误码与
    请求编号，不冒充服务端错误；
  - 保留既有语义：`DOCUMENT_RETRY_NOT_ALLOWED` 的用户指引与禁用重试、部分成功保留对话框、
    逐项重试、全部成功才关闭；所有错误内容均为 Vue 文本插值，无 `v-html`，
    不显示堆栈 / 请求体 / 文件正文 / 绝对路径 / API Key。

### 修复后验收

- 定向：`docker compose exec frontend pnpm vitest run src/components/documents/FileUploader.spec.ts src/views/KnowledgeView.spec.ts`
  → `POST_FIX_EXIT=0`、`Test Files 2 passed (2)`、`Tests 20 passed (20)`。
- 前端全量：`docker compose exec frontend pnpm test` → **13 files / 95 passed**，退出码 0
  （上一轮 88，净 +7）。
- 前端构建：`docker compose exec frontend pnpm build` → `vue-tsc --noEmit` + `vite build` 成功，退出码 0。
- 后端全量：`docker compose exec backend pytest -q` → **675 tests（42 文件）全部通过**，退出码 0
  （仅前端改动，后端契约未变）。
- `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `git diff --check` 退出码 0（仅 LF/CRLF 提示）。
- `GET /api/health` 仍如实为 `status=degraded`、`documents=ready`、`chat=unconfigured`、
  `planning=ready`、`embedding/reranker/llm.ready=false`，**未为了测试改成虚假 ready**。
- 真实浏览器只读复核（未执行任何 seed / 上传 / 删除）：
  - `/knowledge` 正常渲染 15 行真实文档、统计卡 `全部文档15 / 可检索0 / 处理中15 / 失败0`；
  - 上传对话框中选择不支持的扩展名（`PROJECT_STATUS.md`）→ 队列项只显示
    「不支持的文件类型：仅允许 PDF / DOCX / XLSX」，**不含**「错误码：」与「请求编号」，
    「开始上传」禁用，且网络面板**没有任何发往 `/api` 的 POST**。

### 下一步

8A 修复完成后，下一步才是 **8B RAG 问答页面**（实施前必须读取 `docs/UI_SPEC.md` 第 6 节）。

## 阶段 8B-1 结论（Chat 流协议、API 契约与状态机）

阶段 8 = `in_progress`；8A = `completed`；**8B-1 = `completed`**；**8B-2 尚未开始**。
本轮只交付可独立验证的**协议层与 Pinia 状态层**，未实现最终 Chat 页面布局、
证据侧栏与来源抽屉视觉组件，未开始 8C 学业规划页面。

**未配置或调用任何真实 LLM**：`LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` 保持为空，
未修改任何 `.env`，未下载任何模型，未发出真实 `/api/chat/stream` 请求（后端日志零命中），
未执行 demo seed / 上传 / 删除，未调用真实外部 API。
默认环境仍如实为 `status=degraded`、`documents=ready`、**`chat=unconfigured`**、`planning=ready`；
`chat=unconfigured` 与 `retrievable=0` 是当前真实运行状态，**不是**需要修掉的 Bug。

### 新增文件与核心类型

| 文件 | 内容 |
|---|---|
| `frontend/src/api/chat.ts` | `ChatRequestBody{messages,filters}`、`ChatMessagePayload`、`ChatFilters{major,grade_year,semester,doc_category}`、`ChatCitation`（13 字段）、`ChatDone`、`ChatStreamErrorPayload`、`CHAT_OUTCOMES`、`MAX_CHAT_MESSAGES=10`、`emptyChatFilters()`、`streamChat()` |
| `frontend/src/api/retrieval.ts` | `RetrievalOptions{majors,grade_years,doc_categories,active_dataset_version,demo_available}`、`SourceDetail`（含全部定位字段）、`fetchRetrievalOptions()`、`fetchSource()` |
| `frontend/src/domain/chatStream.ts` | `ChatStreamParser`、`ChatStreamEvent`、`ChatStreamProtocolError`（`code=CHAT_STREAM_PROTOCOL_ERROR`，只带稳定原因，不回显帧内容） |
| `frontend/src/stores/chat.ts` | Chat 状态机（见下） |
| `frontend/src/api/client.ts`（改） | 新增 `postStream()`：同一个 `API_BASE_URL`、同一套错误归一化，成功时**不读正文**；`ApiErrorKind` 增加前端 `protocol` 类型 |

请求体**严格只有** `messages` + `filters`（测试断言 key 集合为 `['filters','messages']`），
不存在 `session_id` / `conversation_id`；`grade_year` 前后端都保持整数 `number`；
filters 的 `null` / 整数 / 字符串原样提交。筛选选项全部来自接口，未硬编码任何取值。

### SSE 分片解析方案

- 使用 `fetch` + `response.body.getReader()` + 流式 `TextDecoder`；**未使用** `EventSource`
  （接口是 POST），并有源码级守卫测试防止回退。
- 解析器按行缓冲：只把**完整行**交给字段处理，残缺尾巴留在缓冲区，
  因此「一个事件跨多个 chunk」「一个 chunk 含多个事件」「data / event 行被任意拆分」都不会错帧。
- `TextDecoder` 以 `{stream:true}` 增量解码，**跨字节边界的中文字符**不会被切成乱码。
- 行终止符支持 `LF`、`CRLF` 与孤立 `CR`；`CRLF` 恰好被拆在两个 chunk 之间时等待下一个 chunk 再判定，
  EOF 处孤立的 `CR` 由 `finish()` 判定为行终止符。
- `:` 开头的 SSE comment（保活）被忽略，`id` / `retry` 等字段忽略。
- 严格只接受 `token` / `citation` / `done` / `error`：未知事件名、空 `data`、非法 JSON、
  结构与契约不符（含 `done.outcome` 非法）、重复终止事件、终止后仍有业务事件
  一律抛 `ChatStreamProtocolError` 并给出稳定 reason。
- `done` / `error` 之后不再接受任何业务事件（后缀 comment 仍可接受）；
  每次流只允许一个终止事件。
- **无终止事件的 EOF** 由调用方依据 `sawTerminal` 判定为「连接中断」，不当作成功。
- 解析器不生成任何事件，也**不会**因为正文里出现 `[1]` 而合成引用。

### Store 状态转换

`useChatStore` 管理 `messages` / `question` / `streamingContent` / `citations`（按 `citation_index`
去重升序）/ `selectedCitationIndex` / `filters` / `options` / `streaming` / `stopped` /
`interrupted` / `outcome` / `streamError` / `requestId`，并以 `AbortController` 管理请求生命周期。

- 同一时间只允许一个活动请求：`streaming` 为真时 `send()` 直接返回，不产生第二次请求；
  流未结束时不会自动重发。
- `token` 只追加文本；`citation` 乱序到达也按 `citation_index` 去重后升序保存，绝不错配。
- 终态：`done` → `outcome ∈ {answered, refused, conflict}` 并记录 `request_id`；
  流内 `error` → 记录错误与事件携带的 `request_id`，**保留**已收到的部分回答与引用。
- 无终止 EOF → `interrupted=true`（不是成功，也不是红色错误）。
- 用户点击停止 → `AbortController.abort()` → `stopped=true`，`streamError` 保持 `null`；
  停止不是错误，且停止后可再次输入；空闲或重复调用 `stop()` 都是空操作。
- 新请求开始前清理上一轮临时流状态（内容 / 引用 / 选中项 / 终态 / 错误 / request_id），
  **不**清空已完成的 `messages`；请求体取最近 10 条消息。
- 组件卸载时可安全调用 `stop()`；不建立服务端会话，也不写入数据库或浏览器存储。

### 新增测试（49 项）

- `frontend/src/domain/chatStream.spec.ts`（17）：标准 token→citation→done；事件跨多 chunk；
  单 chunk 多事件；中文 UTF-8 跨字节；CRLF 与 comment；孤立 CR；
  citation 乱序保序到达；无终止 EOF；截断帧被丢弃；非法 JSON、空 data、未知事件、
  结构不符、非法 outcome、重复终止、终止后事件、终止后 comment。
- `frontend/src/api/chat.spec.ts`（8）：统一端点与请求头、请求体只有 messages+filters、
  filters 原样提交、`emptyChatFilters()`、开流前 JSON 错误保留服务端 `request_id`、
  非统一错误体回退 HTTP 状态码、网络错误不伪造编号、Abort 归类。
- `frontend/src/api/retrieval.spec.ts`（4）：options 全字段且 `grade_years` 为 `number`、
  空选项不造值、source 全字段与定位映射、`SOURCE_NOT_FOUND` 错误码与 `request_id`。
- `frontend/src/stores/chat.spec.ts`（19）：标准流与终态、仅按 token 追加（正文含 `[1]` 也不生成引用）、
  refused 无引用、conflict 保留多引用、乱序引用最终升序、流内 error 保留部分回答与 request_id、
  无终止 EOF 记为中断、协议违规为前端错误码、用户 Abort 为 stopped 而非 error、
  流未结束忽略第二次发送、新请求清理临时状态且保留历史、最近 10 条与 filters 原样、
  开流前 HTTP 错误不自动重试、网络错误不伪造编号、空问题与 stop 幂等、
  options 加载与失败、引用选择与重置、清空会话。
- `frontend/src/tests/stream-guards.spec.ts`（1）：源码级守卫 —— 全仓 `src` 不得使用浏览器原生
  事件源接口，也不得向浏览器控制台输出（即不会把问题、回答或 quote 写入 console）。
  该守卫在实现前即已能检出违规（自检时命中过 1 个文件），证明其有效。

### 验收

- 实现前（模块尚未创建）：`pnpm vitest run` 上述 5 个文件 → **退出码 1**，
  `Test Files 4 failed`（`Failed to resolve import "./chat"` / `"./retrieval"` /
  `"./chatStream"` / `"./chat"`）。
- 实现后定向：同一命令 → **`Tests 49 passed (49)`、`Test Files 5 passed (5)`，退出码 0**。
- `docker compose exec frontend pnpm test` → **18 files / 144 passed**，退出码 0（上一轮 95，净 +49）。
- `docker compose exec frontend pnpm build` → `vue-tsc --noEmit` + `vite build` 成功，退出码 0。
- `docker compose exec backend pytest -q` → **675 tests（42 文件）全部通过**，退出码 0（仅前端改动，后端无回归）。
- `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `git diff --check` 退出码 0（仅 LF/CRLF 提示）。
- 数据真实性复核：`GET /api/documents` 计数仍为 `ready=0 / retrievable=0 / processing=15 / failed=0`，
  `GET /api/demo/status` 的 `last_job_id` 未变、`active_job_id=null`，`data/` 无新增 uploads / 模型缓存，
  后端日志**零** `/api/chat/stream` 命中。

### 下一步

**8B-2**：Chat 页面布局、消息样式、引用证据面板与来源抽屉（`GET /api/sources/{chunk_id}`），
实施前必须读取 `docs/UI_SPEC.md` 第 6 节。

## 阶段 8B-2 独立回归修复轮（BUG-8B2-01 / 02 / 03）

阶段 8 = `in_progress`；8A = `completed`；8B-1 = `completed`；**8B-2 = `completed`**；
**阶段 8B 整体 completed**；**未开始 8C**。

本轮只修复 8B-2 交付中的恢复能力与可访问性缺陷。**未配置或调用真实 LLM**：
`LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` 仍为空，未修改任何 `.env`，未下载模型，
未调用真实外部 API，未发出真实 `/api/chat/stream`（浏览器网络面板与后端日志均零命中），
未 seed / 上传 / 删除任何数据，未修改后端接口、`PRODUCT_SPEC.md` 或 `UI_SPEC.md`。
默认环境仍如实为 `status=degraded`、`documents=ready`、**`chat=unconfigured`**、
`planning=ready`、`counts.retrievable=0`。

### BUG-8B2-01｜流建立前失败没有手动重试入口

- 现象：网络 / HTTP / 协议错误发生在首个 token 之前时，Store 不会创建助手消息，
  而 `canRetry` 只认「末条为不完整助手消息」；`ChatView` 的页面级 `ErrorAlert` 只有文字没有操作；
  此时问题已从输入框清空，用户无法重试同一问题。
- 根因：
  1. `frontend/src/stores/chat.ts:147`（修复前）`canRetry = !streaming && retryable !== false && lastIncompleteAssistantId() !== null`，
     开流前失败时 `lastIncompleteAssistantId()` 恒为 `null`；
  2. `runTurn()` 仅在 `streamingContent !== '' || parser.sawTerminal` 时追加助手消息，
     开流前失败两者皆假 → 不产生助手消息；
  3. `frontend/src/views/ChatView.vue:275-279`（修复前）页面级 `ErrorAlert` 无重试按钮；
  4. `retry()`（修复前）只检查 `streaming`，缺少「确实存在可重试失败」的校验。
- 修复前真实失败证据：
  `docker compose exec frontend pnpm vitest run src/components/chat/EvidencePanel.spec.ts src/views/ChatView.spec.ts src/stores/chat.spec.ts`
  → **`PRE_FIX_EXIT=1`**，`Test Files 3 failed (3)`，`Tests 12 failed | 87 passed (99)`，其中：
  - `chat store pre-stream recovery > offers a retry when the stream never opened`
    → `AssertionError: expected false to be true`（`canRetry` 为 false）；
  - `ChatView answering flow > offers a manual retry when the stream fails before any token`
    → `Error: Cannot call text on an empty DOMWrapper.`（不存在 `.ep-chat__retry`）。
- 修复：
  - `frontend/src/stores/chat.ts:130-146` 新增 `hasRetryableFailure()`：
    `streaming` 或 `retryable === false` 直接为假；末条是不完整助手回答 → 可重试；
    末条是用户问题 → **只有 `streamError !== null`**（即开流前失败）才可重试。
    因此已成功的回答不会被判定为可重试。
  - `frontend/src/stores/chat.ts:147` `canRetry = computed(hasRetryableFailure)`。
  - `frontend/src/stores/chat.ts:253-269` `retry()` 先校验 `hasRetryableFailure()`（无失败即安全空操作），
    再取原问题（末条为用户消息则用它，否则回退到最近一条 user 消息），以 `runTurn(text, false)` 重跑 ——
    **不追加新的 user 消息**，请求历史中该问题只出现一次。
  - `frontend/src/views/ChatView.vue:285-296` 页面级 `ErrorAlert` 增加「重试」按钮
    （`:290` `class="ep-chat__retry"`，仅 `chat.canRetry` 为真时渲染，点击走既有 `onRetry()` → `chat.retry()`）。
  - 未新增自动重试、resume 或任何后端接口；错误码与真实 `request_id` 原样保留，
    无服务端编号时仍显示「未获得服务端请求编号」。

### BUG-8B2-02｜证据卡存在鼠标专属操作

- 现象：`EvidencePanel` 的 `<article>` 直接绑定 `@click` 并设 `cursor:pointer`，
  元素本身不可聚焦、无键盘语义，无法只用键盘选择引用。
- 根因：`frontend/src/components/chat/EvidencePanel.vue:56`（修复前）把选择行为挂在整个 `<article>` 上，
  且 `:155` 的 `cursor: pointer` 强化了「只能点击」的交互。
- 修复前真实失败证据（同一次运行）：
  - `EvidencePanel > exposes citation selection as a real, tabbable button`
    → `AssertionError: expected false to be true`（`.ep-evidence-card__select` 不存在）；
  - `EvidencePanel > keeps the card itself free of mouse-only selection behaviour`
    → `expected [ [ 1 ] ] to be undefined`（点击卡片本身会触发 `select`）。
- 修复：
  - `frontend/src/components/chat/EvidencePanel.vue:56-63` 移除 `<article>` 上的 `@click`，
    改为内部**真正的** `<button type="button" class="ep-evidence-card__select">`
    （`:60` `aria-pressed` 反映选中态，`:61` `aria-label="选择引用 N：文件名"`，`:62` 点击 emit `select`）。
    原生 button 天然 Tab 可聚焦，并由浏览器以 Enter / Space 激活 —— 不建立
    「role=button 内再嵌套 button」的结构。
  - `:115` 「查看原文」仍是独立、可聚焦按钮，去掉不再需要的 `@click.stop`；
    父元素已无点击处理，因此点击它**只**触发一次 `open-source`、不会连带触发 `select`。
  - `:163-186` 新增 `.ep-evidence-card__select` 按钮重置样式与 `:focus-visible` 可见焦点环；
    移除 `.ep-evidence-card` 上的 `cursor: pointer` 与已废弃的 `__head` 样式。

### BUG-8B2-03｜Clipboard API 缺失时虚假提示复制成功

- 现象：`await navigator.clipboard?.writeText(...)` 在 `navigator.clipboard` 不存在时
  会静默短路为 `undefined`（不抛错、不 await 任何写入），随后**无条件**弹出「已复制回答」，
  用户以为已复制成功。
- 根因：`frontend/src/views/ChatView.vue:215-217`（修复前）用可选链调用 API，
  成功分支没有先确认 API 存在。
- 修复前真实失败证据（同一次运行）：
  `ChatView answering flow > does not claim success when the clipboard API is unavailable`
  → `AssertionError: expected "spy" to not be called at all, but actually been called 1 times`（`ElMessage.success`）。
- 修复：`frontend/src/views/ChatView.vue:213-227` 先检查
  `navigator.clipboard && typeof navigator.clipboard.writeText === 'function'`，
  缺失时只提示「当前浏览器不支持写入剪贴板，请手动选择回答文本复制」并 return；
  仅当 `writeText` resolve 后才提示成功；reject 时提示「复制失败：浏览器未允许写入剪贴板」。
  复制内容仍**只有回答正文**（`:223` `clipboard.writeText(message.content)`），
  不含引用元数据、`request_id` 或检索详情。

### 新增测试（17 项）

- `frontend/src/stores/chat.spec.ts`（+5，`chat store pre-stream recovery`）：
  `offers a retry when the stream never opened`、
  `offers a retry for an HTTP failure and a protocol failure before the first token`、
  `retries the failed question without duplicating it and clears the old error`、
  `treats retry as a safe no-op after a successful answer`、
  `never offers a retry for an in-stream error the server marked as not retryable`。
- `frontend/src/views/ChatView.spec.ts`（+7）：
  `offers a manual retry when the stream fails before any token`、
  `retries a pre-stream HTTP failure only after the user clicks, then clears the error`、
  `does not expose any retry action when the server forbids retrying`、
  `copies only the answer body, never citation metadata or request ids`、
  `does not claim success when the clipboard API is unavailable`、
  `does not claim success when writing to the clipboard rejects`、
  `claims success only after the clipboard write resolves`。
- `frontend/src/components/chat/EvidencePanel.spec.ts`（+5）：
  `exposes citation selection as a real, tabbable button`、
  `reports the pressed state on the select control`、
  `keeps the card itself free of mouse-only selection behaviour`、
  `never double-emits when the original text button is used`、
  `keeps selection and original text as separate controls`；
  并把既有 `marks the selected card and emits the index when another card is clicked`
  改为点击 `.ep-evidence-card__select`（交互模型变更的对应调整）。

### 验收

- 定向（3 个文件）：修复前 **退出码 1**（`Tests 12 failed | 87 passed (99)`）→ 修复后
  **`Tests 99 passed (99)`、`Test Files 3 passed (3)`，退出码 0**。
- `docker compose exec frontend pnpm test` → **25 files / 273 passed**，退出码 0（上一轮 256，净 +17）。
- `docker compose exec frontend pnpm build` → `vue-tsc --noEmit` + `vite build` 成功，退出码 0。
- `docker compose exec backend pytest -q` → **675 tests（42 文件）全部通过**，退出码 0（无回归）。
- `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `git diff --check` 退出码 0（仅 LF/CRLF 提示）。
- 真实浏览器只读复核：`/chat` 正常打开，仍显示真实「当前可检索文档：0」与
  「大模型尚未配置」中性提示，输入与发送均禁用且原因明确；页面无 `.ep-chat__error`；
  网络面板**零** `POST /api/chat/stream`；控制台**无未处理错误**；整页无横向溢出。
  （当前真实环境既无可用 LLM 也无引用，因此证据卡与页面级重试按钮无法在浏览器中真实出现，
  其键盘/交互行为由 Mock SSE 组件测试与原生 `<button>` 语义共同保证。）

### 下一步

**8C — 学业规划页面**（实施前必须读取 `docs/UI_SPEC.md` 第 7 节与 `docs/PRODUCT_SPEC.md` 6.4）。

## 阶段 8C-2 独立回归修复轮（BUG-8C2-01 ~ BUG-8C2-05）

阶段 8 = `in_progress`；**8C-2 修复后仍为 `completed`**；阶段 8C 整体仍为 `completed`；
**下一轮才是 Playwright 端到端收尾**（本轮未安装 Playwright，也未开始阶段 8 最终 E2E）。
本轮只修复 5 个已确认缺陷；未修改后端、`PRODUCT_SPEC.md` / `UI_SPEC.md` / `.env`，
未配置或调用真实 LLM，未下载模型，未访问外部 API，未真实 seed / 上传 / 删除，
未真实导入 academic 文件、未真实调用 `POST /api/academic/plan`。

### 修复前失败证据（先写测试，再修复）

- 命令：`docker compose exec frontend pnpm vitest run src/tests/hit-target.spec.ts
  src/components/common/FilePickField.spec.ts src/components/academic/PlanningEvidencePanel.spec.ts
  src/views/PlanningView.spec.ts`
- 关键输出：`Test Files 4 failed (4)`、`Tests 14 failed | 37 passed (51)`；失败分布
  `hit-target 7 / FilePickField 1 / PlanningEvidencePanel 2 / PlanningView 4`，
  典型断言：`expected '' to contain 'min-height: 40px'`、
  `expected [ [ [ File{} ] ] ] to be undefined`（disabled 拖放仍然 emit）、
  `expected "spy" to be called 1 times, but got 0 times`（未滚动）、
  `expected 'rs-1,rs-2' to be undefined`（数组 query 未从 URL 删除）。
- 退出码：**1**

### BUG-8C2-01｜数组型 URL query 未从地址栏清除

- 复现：打开 `/planning?record_set_id=rs-1&record_set_id=rs-2&tab=x`；页面提示「之前选择的数据已失效」，
  但重复的 `record_set_id` 仍留在 URL。
- 根因：[PlanningView.vue](frontend/src/views/PlanningView.vue)
  原先的 `stringOf()` 把数组、空串、`null` 与「字段缺失」统一归一化成 `undefined`，
  `sameSelectionQuery()` 因此误判「当前 URL 已是规范形式」并跳过 `router.replace`。
- 修复：新增 `isCanonicalQueryValue()`（`undefined` 或**非空字符串**才算规范）与
  `isCanonicalSelectionQuery()`，`syncQuery()` 仅在「当前 URL 两个字段都规范 且 与目标一致」时跳过回写；
  非规范形式一律回写清理。数组中的真实 ID 不会被选中（仍由 Store 的纯函数决定）。

### BUG-8C2-02｜页面挂载后忽略浏览器前进/后退产生的 query 变化

- 根因：页面只在 `onMounted` 的 `bootstrap()` 中恢复一次选择，没有监听路由 query。
- 修复：新增 route watcher（[PlanningView.vue](frontend/src/views/PlanningView.vue)），
  仅在 `record_set_id` / `rule_set_id` 变化时触发：
  先由 `queryMatchesSelection()`（复用 domain 的 `readSelectionQuery`，不复制选择算法）
  判断 URL 是否已与当前选择一致；一致则**直接返回**（无关 query 变化、本页回写都不再恢复，也不重复请求 options）；
  否则调用现有 `academic.restoreSelection(route.query)`，成功后 `syncQuery()` 规范化 URL。
  Store watcher 与 route watcher 通过 `queryMatchesSelection()` + `sameSelectionQuery()` 双向收敛，不会互相循环。

### BUG-8C2-03｜窄屏证据抽屉首次打开只高亮、不滚动

- 根因：[PlanningEvidencePanel.vue](frontend/src/components/academic/PlanningEvidencePanel.vue)
  的 `watch(() => props.focusedChunkId, …)` 不是 `immediate`，且用 `document.getElementById`
  查找卡片（组件未挂到 body 时找不到）。
- 修复：改为组件内 `listRef` + `querySelectorAll('[data-chunk-id]')` 定位，
  watcher 加 `immediate: true`；空 ID 直接返回，不做任何滚动；仍**不**根据正文推断证据。

### BUG-8C2-04｜证据操作目标尺寸不符合 UI_SPEC 9

- 修复（显式声明尺寸，不依赖文字行高）：
  - [MissingCourseList.vue](frontend/src/components/academic/MissingCourseList.vue)
    `.ep-evidence-chip`：`min-height: 40px`（改为 `inline-flex` 居中）+ 767px 媒体查询 `min-height: 44px`；
  - [ConflictWarningPanel.vue](frontend/src/components/academic/ConflictWarningPanel.vue)
    同上；
  - [SourceEvidenceCard.vue](frontend/src/components/common/SourceEvidenceCard.vue)
    `.ep-evidence-card__select` 与 `.ep-evidence-card__open` 均 `min-height: 40px`，
    新增 `__open:focus-visible` 焦点环，767px 媒体查询内二者 `min-height: 44px`。
  - 保留证据色与键盘操作；`min-height` 不影响宽度，未引入整页横向溢出。
- 守卫：新增 `frontend/src/tests/hit-target.spec.ts`（源码级样式守卫，9 项），
  真实 bounding box 留给下一轮 Playwright 验收。

### BUG-8C2-05｜FilePickField disabled 时仍接受拖放

- 根因：[FilePickField.vue](frontend/src/components/common/FilePickField.vue)
  的 `pick()` / `onSelect()` / `onDrop()` 都没有检查 `disabled`。
- 修复：三处入口在 `disabled` 时直接返回（drop 不 emit、input change 不 emit、不打开文件对话框）；
  启用后行为不变，未影响普通上传（`FileUploader`）与 academic 导入（`AcademicImportDialog`）。

### 新增测试

| 文件 | 数量 | 覆盖 |
|---|---|---|
| `frontend/src/tests/hit-target.spec.ts` | 9（新增） | 三个组件各自声明桌面 40px、移动 767px 内 44px、并保留 `:focus-visible` 焦点环 |
| `frontend/src/components/common/FilePickField.spec.ts` | 6（新增） | enabled drop / enabled 选择 / **disabled drop 不 emit** / **disabled change 不 emit** / disabled 时 input 与按钮禁用 / hint 关联 |
| `frontend/src/components/academic/PlanningEvidencePanel.spec.ts` | +3 | 挂载前已有 focused id 也会滚动（spy `scrollIntoView`）/ 后续变化再次滚动 / 无 id 不滚动 |
| `frontend/src/views/PlanningView.spec.ts` | +5 | 数组型重复 `record_set_id` 从 URL 删除且保留 `tab`、不自动选中 / 空串字段清理且不影响有效字段 / 挂载后 push 有效 query 恢复且**不重复加载 options** / 历史后退回到上一组选择且不重复加载 options / 挂载后推入无效数组 query 被清理且不循环 |

### 修复后验收

- 定向（同 4 个文件）→ `Test Files 4 passed (4)`、**`Tests 51 passed (51)`**，退出码 0。
- `docker compose exec frontend pnpm test` → **38 files / 449 passed**，退出码 0（上一轮 426，净 +23）。
- `docker compose exec frontend pnpm build` → `vue-tsc --noEmit` + `vite build` 成功，退出码 0。
- `docker compose exec backend pytest -q` → 退出码 0（后端未改动）。
- `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `GET /api/health` → `documents=ready`、`chat=unconfigured`、`planning=ready`；
  `GET /api/academic/options`（只读）→ `{"record_sets":[],"rule_sets":[]}`；`git diff --check` 无输出。
- **真实浏览器只读验证**（未点击导入 / 计算 / 上传 / seed / 删除）：
  - `?record_set_id=rs-1&record_set_id=rs-2&tab=x` → 地址栏最终为 `?tab=x`（重复字段已删除）、
    显示失效提示、课程记录选择器保持未选中；
  - `/planning?rule_set_id=ru-9&note=y` → 失效字段被删除（`?note=y`）；
    `history.back()` 回到 `?tab=x`、`history.forward()` 回到 `?note=y`，两次都无残留失效字段、
    选择器与 URL 一致、页面结构完好；
  - 同源 iframe 实测 390 / 1024 / 1440：`scrollWidth === clientWidth`（375 / 1024 / 1440），
    **无整页横向溢出**，三档 iframe 内的地址栏同样只剩 `?tab=probe…`（重复字段被清理）；
  - 网络记录**零写请求**（无 POST / PUT / PATCH / DELETE）；新标签页控制台 `Console messages: (none)`。

### 统计基线更正

- `frontend/src/views/PlanningView.spec.ts` 在 8C-2 的本轮基线为 **21 项**（不是 22 项）：
  上一节「修改」表与「新增测试」表中的 22 已更正为 21；历史真实记录未被改写。

### 下一步

**阶段 8 最终收尾：Playwright 端到端与三档视口验收**（UI_SPEC 11.2 的 8 个场景），
之后进入阶段 9 RAG 评测与安全测试。

## 阶段 8C-2 结论（完整学业规划页面）

阶段 8 = `in_progress`；8A / 8B-1 / 8B-2 / 8C-1 = `completed`；**8C-2 = `completed`**；
**阶段 8C 整体 completed**；阶段 8 仍为 `in_progress`（`docs/IMPLEMENTATION_PLAN.md` 阶段 8
还包含 `pnpm exec playwright test` 端到端验收，尚未建立 Playwright 套件）。
本轮把 `PlanningView.vue` 从占位页替换为完整学业规划页面；**只调用既有 Academic API 与 Store**，
未新增后端接口、未修改后端、未修改 `PRODUCT_SPEC.md` / `UI_SPEC.md`、未新增依赖。

### 开始前基线

- `git status --short` 为空；`git rev-parse --short HEAD` = `ab478c7`。
- `docker compose ps` → backend `Up (healthy)`、frontend `Up`。
- `GET /api/health` → `documents=ready`、`chat=unconfigured`、`planning=ready`。
- `GET /api/academic/options` → `{"record_sets":[],"rule_sets":[]}`（合法空数组）。

### 实现前失败测试

- 命令：`docker compose exec frontend pnpm vitest run src/domain/academic.spec.ts
  src/stores/academic.spec.ts src/components/academic src/views/PlanningView.spec.ts`
- 关键输出：`Test Files 10 failed (10)`、`Tests 45 failed | 50 passed (95)`；
  典型错误：`Failed to resolve import "./CreditSummary.vue"`（组件尚未创建）、
  `formatCredit is not a function`、`Cannot read properties of undefined (reading 'trigger')`、
  `expected "wrappedAction" to be called at least once`（页面未调用 `academic.cancel()`）。
- 退出码：**1**

### 文件与组件清单

新增：

| 文件 | 职责 |
|---|---|
| `frontend/src/components/common/SourceEvidenceCard.vue` | **共享**来源证据卡：Chat 引用面板与规划证据面板共用同一实现 |
| `frontend/src/components/common/FilePickField.vue` | **共享**纯展示文件选择区（拖拽 + 隐藏 input + 可见按钮），不做校验、不发请求 |
| `frontend/src/components/academic/AcademicSelectionPanel.vue` | 两个选择器（可见 label、`aria-describedby`、空态、错误 + 重试） |
| `frontend/src/components/academic/CreditSummary.vue` | 四个数字卡 + 组合进度条（唯一使用 `summariseCredits` / `buildProgressBreakdown`） |
| `frontend/src/components/academic/CategoryGapList.vue` | 类别缺口横条 + 五个服务端数字 |
| `frontend/src/components/academic/MissingCourseList.vue` | 缺失必修课表格（窄屏 CSS 转卡片）+ 证据芯片 |
| `frontend/src/components/academic/ConflictWarningPanel.vue` | 按真实 code 分类的冲突与提醒 |
| `frontend/src/components/academic/PlanningEvidencePanel.vue` | 计算证据面板（复用共享卡）+ 证据定位高亮 |
| `frontend/src/components/academic/AcademicImportDialog.vue` | 课程记录 / 培养规则导入（academic 端点，绝不走普通上传） |
| 上述 8 个组件的 `.spec.ts` | 定向组件测试 |

修改：

| 文件 | 变更 |
|---|---|
| `frontend/src/views/PlanningView.vue` | 占位页 → 完整页面（门控、URL 恢复、选择、计算、结果、响应式、可访问性） |
| `frontend/src/views/PlanningView.spec.ts` | 新增 21 项页面测试 |
| `frontend/src/domain/academic.ts` | 新增 `readSelectionQuery` / `resolveSelectionInput` / `computeBreakdown` / `formatCredit` / `buildCategoryGapBreakdown` / `conflictGroup(Label)` / `describeSeverity` / `resolvePlanResultContext` / `linkEvidence`；`buildProgressBreakdown` 改为复用 `computeBreakdown` 并新增 `progressPercent` |
| `frontend/src/stores/academic.ts` | 新增 `restoreSelection(query)` 与一次性 `pendingInput`；`applyOptions` 拆为 `applyResolution` + `resolveSelectionInput` |
| `frontend/src/components/chat/EvidencePanel.vue` | 改为渲染共享 `SourceEvidenceCard`（控件类名、`aria-pressed`、行为保持不变） |
| `frontend/src/components/documents/FileUploader.vue` | 拖拽区改用共享 `FilePickField`，删除重复的拖拽 / 选择实现 |

### URL 恢复规则

- URL 字段固定为 `record_set_id` / `rule_set_id`；页面只把 `route.query` 交给
  `academic.restoreSelection(query)`，**不在页面复制选择算法**（内部仍走
  `resolveAcademicSelection`）。
- 归一化：缺失 → 未提供；**空字符串、数组、非字符串 → 按无效处理**（`malformed`）。
- 有效 ID → 恢复选择；无效 ID 或 `malformed` → 清除该选择、`stale=*` 为 true、
  从 URL 移除该字段、显示「之前选择的数据已失效，请重新选择」。
- 无 query 且恰好一个 `ready` 选项 → 预选；多于一个 → 保持未选择（绝不选第一个 / 最新 / 最大年份）。
- 用户改变选择后用 `router.replace` 写回 **两个** 字段，并**保留无关 query 字段**；
  写入前比较这两个键，避免 Store 与 URL 相互触发形成循环。
- 页面挂载后只做一次恢复（不 watch `route.query`），刷新页面可恢复。

### 导入隔离证明

- `AcademicImportDialog` 只调用 `academic.importRecords()` / `academic.importRules()`，
  即 `POST /api/academic/records/import` 与 `POST /api/academic/rules/import`。
- 组件测试 `vi.mock('@/api/documents')` 后断言 `uploadDocument` **从未被调用**，
  证明学业文件不会进入 `POST /api/documents` 与普通 RAG 上传流水线。
- 客户端仅做扩展名（records 只允许 XLSX；rules 允许 PDF / DOCX / XLSX）与 50MB 预检，
  服务端仍执行最终校验；`name` 去空白后为空时不发送。
- 成功后由 Store 刷新 options；多选项时不自动选中新项目；`warnings` 原样展示。

### 结果上下文处理

- 结果标题只依据 `resultRecordSetId` / `resultRuleSetId` 与 `options` 匹配
  （`resolvePlanResultContext`），**不用当前选择冒充结果上下文**。
- 旧结果的选项已从 options 消失时：显示「上一份结果的数据来源已失效」，不展示任何内部 UUID，
  结果保留并标记未更新。
- `resultNotUpdated` 为 true 时显示提示：计算错误给出「本次计算失败，当前结果未更新」，
  仅选择变化时给出「当前结果未更新：所选数据与展示结果不一致」。

### 进度展示算法

- 单一计算点 `computeBreakdown(required, completed, inProgress)`：已修段封顶 required、
  在修段封顶剩余空间、剩余段补足到 required，总宽恒 ≤ 100%，并额外输出
  `progressPercent`（进度条 `aria-valuenow`）。
- `buildProgressBreakdown(result)` 与 `buildCategoryGapBreakdown(gap)` 共用它；
  类别缺口**不重新计算**服务端 `remaining_credits`（测试用 `remaining=99.0` 验证原样展示）。
- `formatCredit` 统一一位小数且不隐藏 0；非法值（负数 / `NaN` / `±Infinity`）原样展示并给出数据错误。
- `completed + in_progress > required` → 显示「已超过要求」，不是数据错误；`required=0` 且有非零进度才是数据错误。

### 证据复用方式

- 抽出 `SourceEvidenceCard.vue`，`chat/EvidencePanel.vue` 与 `academic/PlanningEvidencePanel.vue`
  **同时渲染它**（Chat 侧 `selectable`，规划侧为静态标题 + 查看原文），不存在第二套来源展示逻辑。
- 点击「查看原文」才调用 `GET /api/sources/{chunk_id}`（复用现有 `SourceDrawer.vue`），
  不预取全部原文、不解释 HTML、不自动打开链接。
- 缺失必修课与冲突提醒的 `evidence_chunk_ids` 经 `linkEvidence()` 只关联 `result.evidence`
  中真实存在的 chunk（测试用不存在的 ID 验证不会创建虚构证据），点击芯片会高亮并滚动到对应卡片。

### 新增测试

| 文件 | 数量 | 覆盖 |
|---|---|---|
| `frontend/src/views/PlanningView.spec.ts` | 21 | loading / options empty / options error + retry / planning unavailable / 后端不可达 + 重新检测 / 不自动导入与计算 / 单选预选 / 多选不自动选择 / 有效 URL 恢复并保留无关字段 / 无效 URL 清除并提示 / 不循环（不再触发 options 请求）/ 选择写入 URL / 两 ID 不齐禁用 / 只在点击后计算且防重复 / 首次失败无结果 / 重算失败保留旧结果并标记未更新 / 结果上下文按 ID 而非当前选择 / 来源消失提示 / 窄屏证据抽屉 / 查看原文才请求 sources / 卸载 cancel |
| `frontend/src/components/academic/AcademicImportDialog.spec.ts` | 10 | records 仅 XLSX / rules 接受三种 / 大小上限 / 可选 name / 空白 name 不发送 / academic 端点且不调用普通上传 / 防重复提交 / 错误码与 request_id / warnings / disabled |
| `frontend/src/components/academic/CreditSummary.spec.ts` | 7 | 四数字严格绑定 / 0 与一位小数 / 正常进度 / 超额封顶且非错误 / 非法数据 / progressbar ARIA / required=0 |
| `frontend/src/components/academic/CategoryGapList.spec.ts` | 5 | 五字段 / 不重算 remaining / 三段比例 / 非法就地报错 / 空态 |
| `frontend/src/components/academic/MissingCourseList.spec.ts` | 6 | 五字段只读 / 表头 / 证据只关联真实 chunk / 芯片事件 / 无匹配不虚构 / 空态 |
| `frontend/src/components/academic/ConflictWarningPanel.spec.ts` | 6 | 空态绿色中性 / 三类分组 / 未知 code 保留 / severity 文字 / 证据芯片 / 纯文本 |
| `frontend/src/components/academic/PlanningEvidencePanel.spec.ts` | 7 | 只显示真实字段 / 缺失定位不出空标签 / XLSX 定位 / 点击才 open-source / 定位高亮 / HTML 纯文本 / 空态 |
| `frontend/src/components/academic/AcademicSelectionPanel.spec.ts` | 6 | 可见 label / 选项真实字段 / 只 emit 不自行选择 / 空态 / 错误 + 重试 / loading + disabled |
| `frontend/src/domain/academic.spec.ts` | +20 | query 归一化 6 / 学分数值格式化 2 / 类别缺口 3 / 冲突分类 3 / 结果上下文 3 / 证据关联 3 |
| `frontend/src/stores/academic.spec.ts` | +6 | restoreSelection：有效 / 无效 / 数组与空串 / 单选预选 / 多选不选 / 复用已加载 options |

### 验收

- 实现前定向测试：退出码 **1**（`Test Files 10 failed (10)`、`Tests 45 failed | 50 passed (95)`）。
- 实现后定向（同 10 个文件）→ `Test Files 10 passed (10)`、**`Tests 143 passed (143)`**，退出码 0。
- `docker compose exec frontend pnpm test` → **36 files / 426 passed**，退出码 0（8C-1 修复轮为 332，净 +94）。
- `docker compose exec frontend pnpm build` → `vue-tsc --noEmit` + `vite build` 成功，退出码 0
  （首轮因 spec 的 `DOMWrapper` / `attributes()` 返回 `string | undefined` 报 TS2345 / TS2532，
  已修正后通过）。
- `docker compose exec backend pytest -q` → 退出码 0（后端未改动；本会话同套件记录 **675 passed, 1 warning**）。
- `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `GET /api/health` → `documents=ready`、`chat=unconfigured`、`planning=ready`；
  `GET /api/academic/options`（只读）→ `{"record_sets":[],"rule_sets":[]}`；`git diff --check` 无输出。
- **真实浏览器只读检查**（未导入、未点击计算、未 seed / 上传 / 删除）：
  - `/planning` 正常打开，显示证据色标签「结果由确定性规则引擎计算；AI 仅负责解释」、
    两个空态「还没有可用的课程记录 / 还没有可用的培养方案规则」，两个选择器均为未选中，
    「开始计算」为 disabled；
  - 网络记录**只有 GET**：`/api/health`、`/api/academic/options`、`/api/documents`、`/api/demo/status`，
    **零 POST**（`academicPosts` 为空）；新标签页控制台 `Console messages: (none)`；
  - 同源 iframe 实测 390 / 1024 / 1440 三档宽度：
    `scrollWidth === clientWidth`（375 / 1024 / 1440），**无整页横向溢出**，三档均渲染空态与证据标签。
  - 说明：该检查只用只读方式（导航 + `evaluate` 读取 + 同源 iframe 测量），未点击任何按钮。

### 安全边界（本轮严格遵守）

未修改任何 `.env`；未配置或调用真实 LLM（`chat` 仍为 `unconfigured`）；未下载模型；
未调用真实外部 API；未真实导入任何 academic 文件；未真实调用 `POST /api/academic/plan`；
未 seed、未上传、未删除任何文档；未修改后端；未修改 `PRODUCT_SPEC.md` / `UI_SPEC.md`；
未新增依赖；未硬编码任何学分、专业、版本或学生；全部完整结果场景使用 Mock API / Mock Store。

### 下一步

阶段 8 剩余端到端验收（`pnpm exec playwright test`，UI_SPEC 11.2 的 8 个场景与三档视口），
随后进入阶段 9 RAG 评测与安全测试。

## 阶段 8C-1 结论（学业规划前端接口、状态机与确定性展示辅助层）

阶段 8 = `in_progress`；8A / 8B-1 / 8B-2 = `completed`；**8C-1 = `completed`**；
**8C-2 尚未开始**（未实现结果卡、类别进度条、缺失课程表格、证据面板与浏览器视觉验收）。
本轮只建立前端数据基础：接口契约、选择恢复纯函数、学分与进度展示辅助纯函数、Pinia 状态机；
**未重写 `PlanningView.vue`**，未修改任何后端接口、`PRODUCT_SPEC.md` 或 `UI_SPEC.md`。

### 开始前基线

- `git status --short` 为空；`git rev-parse --short HEAD` = `1eb1a79`。
- `docker compose ps` → backend `Up (healthy)`、frontend `Up`。
- `GET /api/health` → `documents=ready`、`chat=unconfigured`、`planning=ready`（真实值，未伪造）。
- `GET /api/academic/options` → `{"record_sets":[],"rule_sets":[]}`（空数组是合法状态）。

### 实现前失败测试

- 命令：`docker compose exec frontend pnpm vitest run src/api/academic.spec.ts src/domain/academic.spec.ts src/stores/academic.spec.ts`
- 关键输出：`Test Files 3 failed (3)`、`Tests no tests`、
  `Error: Failed to resolve import "./academic" from "src/api/academic.spec.ts". Does the file exist?`
- 退出码：**1**

### API 契约（`frontend/src/api/academic.ts`）

- `GET /api/academic/options` 顶层**只有** `record_sets` / `rule_sets`：
  `RecordSetOption{id,name,source_doc_id,status,updated_at}`、
  `RuleSetOption{id,name,major,admission_year,rule_version,effective_from,source_doc_id,status}`；
  **不**增加默认选中项、学生身份、路径、哈希或 `source_key`。
- `POST /api/academic/records/import`：固定 `multipart/form-data`，`file` 必填、`name` 可选；
  `name` 去空白后为空时**完全不发送**该字段；客户端只允许 XLSX（`RECORD_IMPORT_EXTENSIONS=['xlsx']`）；
  必须调用 academic 端点，**不**走 `POST /api/documents`。
- `POST /api/academic/rules/import`：同样 multipart；规则允许 PDF / DOCX / XLSX
  （`RULE_IMPORT_EXTENSIONS=['pdf','docx','xlsx']`），不进入普通 RAG 上传流水线。
- 两者响应严格建模为 `ImportResult{id,status,warnings}`，不增删字段。
- `POST /api/academic/plan`：请求体**严格**只有 `{record_set_id, rule_set_id}`；
  即使调用方注入额外键也只发送这两个字段（禁止 name / major / rule_version / 文件信息）。
- `PlanningResult` 顶层**严格 8 项**；子结构逐字段对齐 PRODUCT_SPEC 5.2：
  `MissingRequiredCourse{course_code,course_name,credits,category,evidence_chunk_ids}`、
  `CategoryGap{category,required_credits,completed_credits,in_progress_credits,remaining_credits}`、
  `ConflictWarning{code,message,severity,evidence_chunk_ids}`、
  `PlanningEvidence{chunk_id,doc_id,file_name,document_version,effective_from,page_number,sheet_name,row_start,row_end,section_title,quote}`。
- 客户端**不**重算、修正或覆盖任何 `PlanningResult` 数字；结果原样透传并原样保存。

### URL 选择恢复规则（`frontend/src/domain/academic.ts::resolveAcademicSelection`）

| 输入 | 结果 |
|---|---|
| query ID 在对应 options 中存在 | 保留该 ID，`stale=false` |
| query ID 不存在 | 清除为 `null` 并置 `stale=true`（**不**自动改选其它项） |
| 无 query 且恰好只有 1 个 `ready` 选项 | 预选该唯一项 |
| 无 query 且 0 个或 ≥2 个候选 | 保持未选择（不选第一个 / 最后一个 / 最新版本） |

record 与 rule **独立判断**；纯函数不修改入参 options、不读写浏览器 URL（URL 同步留给 8C-2），
相同输入必然产生相同输出。

### 学分展示辅助（纯函数，不写回 `PlanningResult`）

- `summariseCredits(result)`：四个学分必须是**有限非负数**（负数 / `NaN` / `±Infinity` → `valid=false` + 说明）；
  `required=0` 且存在非零进度 → 数据错误；`completed + in_progress > required` **不算错误**，返回 `exceeded=true`。
- `buildProgressBreakdown(result)` 三段比例（`completed / in_progress / remaining`）：
  `completed` 段封顶 `required`（≤100%）；`in_progress` 段封顶剩余空间；
  `remaining` 段补足到 `required`；总宽恒 ≤ 100%；`required=0` 时三段全为 0。
  归一化比例**只用于展示**，绝不写回或改写服务端结果。

### Academic Store（`frontend/src/stores/academic.ts`）

状态：`options` / `optionsLoading` / `optionsError` / `selectedRecordSetId` / `selectedRuleSetId` /
`staleRecordSelection` / `staleRuleSelection` / `result` / `calculating` / `calculationError` /
`resultNotUpdated` / `importingRecords` / `importingRules` / `importRecordsError` / `importRulesError`。

- `loadOptions()`：调用真实 options API；新请求**中止**旧请求（`AbortController` + 序号守卫），
  旧响应**绝不**覆盖新状态；`cancel()` / 卸载可中止且**不算错误**；options 为空是合法 empty，不是错误。
- 选择：**不**自行选择「最新规则」；多选项时保持 `null` 等待用户显式选择；
  刷新后已消失的选择被清除并标记 stale；只有一个 `ready` 选项时可预选；
  `selectRecordSet` / `selectRuleSet` 清除对应 stale。
- `importRecords(file, name?)` / `importRules(file, name?)`：各自独立的并发闸门
  （重复并发提交直接返回 `null`）；成功后才 `loadOptions()` 刷新且**不**自动选择新项目；
  失败保留真实 `code` / `message` / `request_id`；不输出文件正文、路径或身份字段。
- `calculate()`：两个 ID 不齐全时**不发请求**；同一时间只允许一个计算请求；
  请求体严格只有两个 ID；成功时**原样**保存 `PlanningResult`；
  重算期间保留上一份成功结果；重算失败保留旧结果并置 `resultNotUpdated=true`；
  首次失败 `result` 仍为 `null`；新的成功结果才覆盖旧结果并清除旧错误与「未更新」标记；**不自动重试**。
- 全程**不调用** LLM / Chat / Embedding / Reranker，不在客户端做任何学分计算。

### 新增测试

| 文件 | 数量 | 覆盖 |
|---|---|---|
| `frontend/src/api/academic.spec.ts` | 10 | options 端点与空数组透传 / records multipart 且空白 name 不发送 / name 去空白 / rules multipart / 扩展名常量 / plan 严格两 key 且忽略注入键 / `PlanningResult` 原样透传 |
| `frontend/src/domain/academic.spec.ts` | 21 | 选择恢复 9 项（有效 / 无效 / 单选项预选 / 多选项不静默选择 / 非 ready 不预选 / record 与 rule 独立 / 缺失视为未提供 / 不改输入且可重复 / 空 options）+ 学分校验 6 项 + 进度比例 6 项 |
| `frontend/src/stores/academic.spec.ts` | 18 | options loading / success / empty / error / 旧响应不覆盖新响应 / 消失选择被清除 / 多选项不自动选择 / cancel 不产生未处理错误；import 成功刷新 options / 保留真实错误码与 request_id / 防重复并发 / records 与 rules 分离；calculate ID 不齐不发请求 / 请求严格 / 首次失败无结果 / 重算失败保留旧结果并标记未更新 / 成功后清除错误与标记 / 同时只跑一个且不自动重试 / cancel 中止计算 |

### 验收

- 实现前定向测试：退出码 **1**（`Test Files 3 failed (3)`、`Tests no tests`、`Failed to resolve import "./academic"`）。
- 实现后定向测试（同 3 个文件）→ **`Test Files 3 passed (3)`、`Tests 49 passed (49)`**，退出码 0。
- `docker compose exec frontend pnpm test` → **28 files / 322 passed**，退出码 0（上一轮 273，净 +49）。
- `docker compose exec frontend pnpm build` → `vue-tsc --noEmit` + `vite build` 成功，退出码 0。
- `docker compose exec backend pytest -q` → 退出码 0（**675 passed, 1 warning**，无回归；本轮未改后端）。
- `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `GET /api/health` → `documents=ready`、`chat=unconfigured`、`planning=ready`；
  `GET /api/academic/options`（只读）→ `{"record_sets":[],"rule_sets":[]}`；`git diff --check` 无输出。
- 说明：前端源码是**构建进镜像**的（`frontend` 服务没有源码挂载），因此本轮先
  `docker compose build frontend` + `docker compose up -d frontend` 让容器与仓库一致，
  再执行容器内测试与构建；未新增依赖，`pnpm-lock.yaml` 未变。

### 安全边界（本轮严格遵守）

未修改任何 `.env`；未配置或调用真实 LLM（`chat` 仍为 `unconfigured`）；未下载模型；
未调用真实外部 API；未真实导入任何 academic 文件；未 seed、未上传、未删除任何文档；
未修改后端接口、`PRODUCT_SPEC.md` 或 `UI_SPEC.md`；未在浏览器重算学分；
未新增 `v-html` / `innerHTML` / console 日志或任何新依赖；所有测试使用 mock fetch / mock API。
**未开始 8C-2**（无 `PlanningView.vue` 改动、无结果卡 / 类别进度条 / 缺失课程表格 / 证据面板）。

### 下一步

**8C-2 — 学业规划页面布局与结果展示**：读取 URL query 并用本轮纯函数恢复选择、
选择器与导入对话框、结果卡、类别进度条、缺失课程表格、冲突与证据面板、浏览器视觉验收。

## 阶段 8C-1 独立回归修复轮（BUG-8C1-01 / BUG-8C1-02）

阶段 8 = `in_progress`；8A / 8B-1 / 8B-2 / 8C-1 在本轮修复后仍为 `completed`；
**8C-2 仍未开始**。本轮只修复「规划结果与当前选择错位」与一处统计口径笔误，
未修改 `PlanningView.vue`、后端接口、`PRODUCT_SPEC.md` / `UI_SPEC.md`，未新增依赖，
未真实调用 `POST /api/academic/plan`。

### BUG-8C1-01｜规划结果与当前选择可能错位

- **现象**：`calculate()` 捕获两个 ID 后发起请求，请求期间切换选择既不中止也不作废旧请求；
  旧请求完成后仍会写入 `result`；Store 没有记录结果属于哪组 ID。
  于是可能出现「B 的选择配 A 的学分结果」，且切换选择后 `resultNotUpdated` 仍为 `false`。
- **竞态复现顺序**：
  1. 选择 `rs-a` / `ru-a` → `calculate()` 发起请求 A（在途，`calculating=true`）；
  2. 用户改选 `rs-b`（或 `ru-b`）；
  3. 修复前：A 既未被中止也未被作废，A resolve 后把 A 的结果写入，而当前选择已是 B；
  4. 修复前：A reject 时把 `calculationError` 展示在 B 的选择下；
  5. 修复前：已有 A 结果后切到 B，`resultNotUpdated` 仍为 `false`（无上下文可比）。
- **根因**：`selectRecordSet()` / `selectRuleSet()` / `applyOptions()` 只改选择值；
  `calculate()` 只比较请求序号，不比较选择上下文；Store 未保存 `result` 的归属。
- **修复**：
  1. 新增结果上下文 `resultRecordSetId` / `resultRuleSetId`，成功时与 `result` 同时写入；
  2. 新增 `hasResultContext()` / `resultMatchesSelection()` / `refreshResultNotUpdated()`：
     只有存在成功结果且上下文与当前选择不一致时 `resultNotUpdated` 才为 `true`；
     没有成功结果时恒为 `false`；
  3. 新增 `invalidateInFlightPlan()`：递增 `planSequence` + `abort()` + `planController = null`
     + `calculating = false`；
  4. `calculate()` 写入前必须**同时**满足：请求序号仍是最新、当前 `selectedRecordSetId`
     等于本次请求的 record ID、当前 `selectedRuleSetId` 等于本次请求的 rule ID；
     因此**忽略 AbortSignal 并最终 resolve/reject 的 mock** 也无法写入；
  5. `selectRecordSet()` / `selectRuleSet()`：ID 未变化时立即返回（重复选择不中止请求、不改状态）；
     变化时 `invalidateInFlightPlan()` + 清除属于旧选择的 `calculationError` + 刷新 `resultNotUpdated`；
  6. `applyOptions()`：仅当解析出的选择与当前选择不同才执行同样的作废与刷新；
     选择完全不变时不中止在途计算、也不改动 `resultNotUpdated`；
  7. `cancel()`：只中止请求，不清空已有成功结果及其上下文，不制造错误。
- **结果上下文的数据结构**：`result: PlanningResult | null` + `resultRecordSetId: string | null`
  + `resultRuleSetId: string | null`，三者同写同清，始终一致。
- **选择变化时的作废规则**（`selectRecordSet` / `selectRuleSet` / `applyOptions` 共用同一处实现）：
  选择变化 → 中止并作废在途规划请求 → `calculating = false`（被中止的请求不产生 `calculationError`）
  → 清除旧选择的 `calculationError` → 保留上一份成功结果
  → `resultNotUpdated = 有成功结果 && 上下文与当前选择不一致`。

### BUG-8C1-02｜8C-1 全量测试统计基线笔误

- 原文 `28 files / 322 passed（上一轮 256，净 +66）`；实测上一轮（8B-2 独立回归修复轮）全量为
  **273 passed**，8C-1 新增 **49** 项（10 + 21 + 18），已改为 `（上一轮 273，净 +49）`。
  只修正这处统计基线，未改动任何历史真实总数。

### 新增测试（`frontend/src/stores/academic.spec.ts` · `academic store result context`）

| # | 测试名 | 覆盖 |
|---|---|---|
| 1 | `aborts the in-flight calculation when the selection changes` | 计算 A 期间切换到 B 会中止 A |
| 2 | `discards a late response that ignores the abort signal` | mock 忽略 abort、A 最终 resolve 也不得写入结果 |
| 3 | `discards a late failure that arrives after the selection changed` | A 的失败在切换到 B 后不得写入 `calculationError` |
| 4 | `keeps the previous result but marks it as not updated after switching away` | A 成功后切到 B：旧结果保留、`resultNotUpdated=true`、不重新请求 |
| 5 | `restores the sync flag when the user selects the result context again without refetching` | 切回 A：`resultNotUpdated=false` 且不重新请求 |
| 6 | `clears the selection, flags it stale and invalidates the request when a refresh drops it` | 刷新后 A 消失：选择清除、stale=true、在途 A 作废、A 结果不得写入 |
| 7 | `does not abort or mark stale when the refresh keeps the same selection` | 刷新后选择未变：不中止计算、不标记未更新 |
| 8 | `keeps the earlier result and marks it not updated when the new selection fails` | B 计算失败：保留 A 结果并标记未更新、错误属于当前选择 |
| 9 | `rebinds the result context and clears the stale flags on a successful recalculation` | B 计算成功：上下文改为 B、`resultNotUpdated=false`、旧错误清除 |
| 10 | `ignores repeated selections of the same id` | 重复选择同一 ID 不中止请求、不改状态 |

### 修复前失败证据

- 命令：`docker compose exec frontend pnpm vitest run src/stores/academic.spec.ts`
- 关键输出：`Test Files 1 failed (1)`、`Tests 8 failed | 20 passed (28)`；
  典型断言：`expected false to be true`（未中止在途请求）、
  `expected { required_credits: 155, …(7) } to be null`（旧响应把结果写入了新选择下）、
  `expected ApiError: 规则集合不可用 { … } to be null`（旧失败写入了错误）、
  `expected undefined to be 'rs-a'`（Store 没有结果上下文）。
- 退出码：**1**

### 修复后验收

- 定向（3 个 academic spec）→ `Test Files 3 passed (3)`、`Tests 59 passed (59)`，退出码 0。
- `docker compose exec frontend pnpm test` → **28 files / 332 passed**，退出码 0（上一轮 322，净 +10）。
- `docker compose exec frontend pnpm build` → `vue-tsc --noEmit` + `vite build` 成功，退出码 0。
- `docker compose exec backend pytest -q` → 退出码 0；同轮 `docker compose exec backend pytest`
  （`pytest.ini` 的 `addopts` 已含 `-q`）记录 **675 passed, 1 warning** —— 后端未改动，无回归。
- `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `GET /api/health` → `documents=ready`、`chat=unconfigured`、`planning=ready`；
  `GET /api/academic/options`（只读）→ `{"record_sets":[],"rule_sets":[]}`；`git diff --check` 无输出。
- 前端源码构建进镜像，本轮同样先 `docker compose build frontend` + `docker compose up -d frontend`
  再执行容器内测试与构建；未新增依赖，`pnpm-lock.yaml` 未变。
- **未真实调用** `POST /api/academic/plan`：全部竞态用例使用 mock Promise 与 mock API。

### 下一步

**8C-2 — 学业规划页面布局与结果展示**（实施前必须读取 `docs/UI_SPEC.md` 第 7 节与
`docs/PRODUCT_SPEC.md` 6.4）；页面须直接使用 `resultNotUpdated` / `resultRecordSetId` /
`resultRuleSetId` 判断结果是否属于当前选择。

## 阶段 8B-2 结论（RAG 问答页面、证据面板与来源原文抽屉）

阶段 8 = `in_progress`；8A = `completed`；8B-1 = `completed`；**8B-2 = `completed`**；
**阶段 8B 整体 completed**；8C、8D 未开始。

**真实 LLM 仍未配置，真实回答链路未执行**：`LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`
保持为空，未修改任何 `.env`，未下载模型，未调用真实外部 API，未发出真实 `/api/chat/stream`
（浏览器与后端日志均零命中）。默认环境继续如实为 `status=degraded`、`documents=ready`、
**`chat=unconfigured`**、`planning=ready`，`counts.retrievable=0`（15 份演示资料仍为
`queued / candidate`）。**正常回答、拒答、冲突、错误与中断场景全部通过 Mock SSE
（Mock fetch + `ReadableStream`）验证**，页面未为了演示伪造 ready。

### 页面能力门控（UI_SPEC 6.3）

只有同时满足才允许发送：后端连接成功、`capabilities.chat === 'ready'`、
`documents.counts.retrievable > 0`、问题非空且 ≤ 4000 字符、没有进行中的请求、且已结束引导加载。

- `chat=unconfigured` → 中性配置提示（标题「大模型尚未配置」），说明需在后端 `.env`
  配置 `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` 并重启；**页面不提供、不保存、不展示任何 API Key**。
- `chat=unavailable` → 错误提示 + 「重新检测」（同时重读 health / documents / options）。
- 无可检索文档 → 禁用输入框并引导「前往知识库」（链接 `/knowledge`）；
  候选 / 处理中文档不计入，不会因此启用问答。
- 后端不可连接 → 页面级错误条 + 禁用输入，**不建立任何 SSE**。
- loading / empty / error / disabled 四态均有真实展示；未自动 seed、上传或配置模型。

### 页面布局与交互

- 标题「RAG 问答」，标题区显示真实「当前可检索文档：N」（来自 `counts.retrievable`）。
- 桌面主对话区最大宽度 820px + 证据面板 360px（`grid-template-columns: minmax(0,1fr) 360px`）；
  ≤1199px 单列上下布局，移动端单列；长文件名 / 长引用 / 长回答均安全换行。
- 无消息且能力可用时显示三个**纯功能型**建议（学分要求 / 考试安排 / 教学管理规定），
  点击只填入输入框、不自动发送、不写死任何课程、日期或学分。
- 输入区：多行、`maxlength` 与 Store 上限共用 `MAX_CHAT_MESSAGE_CHARS=4000`、真实字符计数、
  Enter 发送 / Shift+Enter 换行、请求期间按钮变「停止」（复用 `AbortController`）、防止重复发送。
- 自动滚动：`isNearBottom()` 纯函数判定；接近底部随 token 跟随，用户向上滚动后暂停，
  回到底部自动恢复（`data-auto-follow` 暴露状态，便于确定性测试）。

### 安全回答渲染

`frontend/src/domain/chatMarkdown.ts` 把回答正文解析为**自有**的结构节点
（段落 / 段内换行 / 有序无序列表 / 引用块 / 代码块 / 行内代码 / 加粗 / 斜体 / `[n]` 引用标记），
再由 `MessageContent.vue` + `MessageInline.vue` 用 Vue 文本节点输出：
解析器中**不存在**任何 HTML 解析、链接生成或事件属性处理，模型返回的 `<script>`、
`<a href>`、`onerror=` 一律作为普通文字显示，外部链接不会被自动创建或打开；
仓库新增源码级守卫禁止浏览器原生事件源、原始 HTML 注入与 console 输出。

### 引用与 SourceDrawer 数据流

- 正文中的 `[1]` / `[2]` 只是标记：只有当对应 `citation_index` 真的有 `citation` 事件时才渲染为
  证据色的可聚焦 `<button>`（`aria-label="查看引用 N"`），否则渲染为 `aria-disabled` 的禁用占位；
  **没有 citation 事件时即使正文出现 `[1]` 也不会生成任何来源**，更不会推断文件名或 chunk_id。
- 点击引用按钮 → `chat.selectCitation(index)` → 证据面板对应卡片高亮（乱序到达也按
  `citation_index` 对齐，面板内始终升序）。
- 证据卡只显示真实字段（编号 / 文件名 / 版本 / 生效日期 / 数据集版本 / 页码 / 工作表 /
  行范围 / 章节 / quote），缺失字段不出空标签；未选中时提示「点击回答中的引用查看原文」；
  冲突结果的全部版本**并列保留**，不自动隐藏旧版本、不替用户选择结论。
- `GET /api/sources/{chunk_id}` 只在用户点击证据卡「查看原文」时调用；抽屉展示文件名、类型、
  版本、生效日期、数据集版本与按 `file_type` 变化的定位（PDF 页码 / 章节，XLSX 工作表 / 行范围，
  DOCX 章节），原文以 `<pre>` 文本节点输出；loading / error / empty 状态完整，
  `SOURCE_NOT_FOUND` 显示服务端错误码与 `request_id` 并支持重试；
  关闭或切换来源时中止旧请求，**旧响应不会覆盖较新的来源**（序号守卫）。

### 终止状态与手动重试

- answered：完整回答 + 「复制回答」（只复制当前回答文本）+ 「检索详情」入口。
- refused：中性提示卡（非红色）+ 明确「当前知识库没有足够依据」+ 「调整检索范围」「前往知识库」，
  不生成引用，`reasonCode` 在检索详情中显示。
- conflict：警告卡并列全部真实冲突来源与版本，保留 `version_conflict`。
- 流内 error：保留已收到的部分回答与引用，`ErrorAlert` 显示错误码与真实 / 缺失 request_id，
  标记「回答中断」；`retryable=false` 不显示可执行重试按钮，`retryable=true` 才允许手动重试。
- 无终止 EOF：显示「连接中断」，不当作成功，提供用户主动重试入口，不伪造 request_id 或 retryable。
- 用户停止：状态为「已停止生成」（中性），不是红色错误。
- 手动重试：只有用户点击才触发；复用同一条问题（不追加第二条 user 消息，请求历史里去重）；
  `stopped / interrupted / error` 的不完整回答**不进入**下一轮问题改写上下文；
  重试期间原失败内容仍可见，成功后由新结果替代；全程不自动重试。

### 新增文件

| 文件 | 职责 |
|---|---|
| `frontend/src/domain/chatMarkdown.ts` | 回答正文安全结构化解析（纯函数，无 HTML 解析） |
| `frontend/src/domain/scroll.ts` | `isNearBottom()` 自动滚动判定（纯函数） |
| `frontend/src/components/chat/MessageInline.vue` | 行内节点渲染 + 引用标记可用性判定 |
| `frontend/src/components/chat/MessageContent.vue` | 块级结构渲染（段落 / 列表 / 代码 / 引用） |
| `frontend/src/components/chat/MessageBubble.vue` | 用户 / 助手消息语义与终止状态卡 |
| `frontend/src/components/chat/EvidencePanel.vue` | 证据卡列表与选中态 |
| `frontend/src/components/chat/RetrievalScopePanel.vue` | 折叠的检索范围筛选（选项全部来自接口） |
| `frontend/src/components/chat/ChatComposer.vue` | 输入区（计数 / Enter / 停止） |
| `frontend/src/components/chat/ChatDetailsDialog.vue` | 检索详情（结论 / 原因码 / 请求编号 / 引用） |
| `frontend/src/components/common/SourceDrawer.vue` | 共享来源原文抽屉（含序号守卫与中止） |
| `frontend/src/views/ChatView.vue` | 页面编排与能力门控（替换原占位实现） |

Store（`frontend/src/stores/chat.ts`）新增：`errorMessage` 字段、`canRetry`、
`activeFilters`、`updateFilter()`、`clearFilters()`、`retry()`、`runTurn()`；
请求历史改为剔除不完整助手回答；重试成功后替换原失败回答。

### 新增测试

| 文件 | 数量 | 覆盖 |
|---|---|---|
| `frontend/src/domain/chatMarkdown.spec.ts` | 12 | 段落 / 换行 / CRLF / 列表 / 代码块 / 行内代码 / 强调 / 引用标记 / 非数字方括号 / 代码内的 `[1]` / HTML 保持文本 / 引用块 / 空输入 |
| `frontend/src/domain/scroll.spec.ts` | 4 | 底部跟随 / 向上滚动暂停 / 阈值边界 / 内容不足一屏 |
| `frontend/src/components/chat/MessageContent.spec.ts` | 8 | 结构元素 / 引用按钮与点击 / 未到达占位 / 不生成来源与链接 / 选中态 / 脚本与事件属性只作文本 |
| `frontend/src/components/chat/EvidencePanel.spec.ts` | 6 | 空态提示 / 字段裁剪 / XLSX 定位 / 冲突多版本 / 选中与 emit / 只在点击时请求原文 |
| `frontend/src/components/chat/ChatComposer.spec.ts` | 7 | Enter / Shift+Enter / 计数 / maxlength / 停止 / 禁用原因 / 空问题 |
| `frontend/src/components/common/SourceDrawer.spec.ts` | 9 | PDF / XLSX / DOCX 定位 / 原文纯文本 / 关闭不请求 / SOURCE_NOT_FOUND + 重试 / 网络无编号 / 旧响应不覆盖 / 关闭中止 |
| `frontend/src/views/ChatView.spec.ts` | 31 | 能力门控 7 项 / 建议与筛选 6 项 / 回答流程 15 项 / 滚动与生命周期 3 项（含卸载中止流与来源请求） |
| `frontend/src/stores/chat.spec.ts` | +11 | 手动重试语义 8 项（不重复失败历史、失败内容保留与替换、不自动重试、canRetry 边界）+ 筛选 3 项（含请求携带 filters） |
| `frontend/src/tests/stream-guards.spec.ts` | +1 规则 | 新增禁止原始 HTML 注入（与事件源、console 输出并列） |

### 验收

- 实现前：上述定向测试 → **退出码 1**，`Test Files 8 failed | 1 passed (9)`、
  `Tests 42 failed | 35 passed (77)`（模块未创建 / `store.retry is not a function` 等）。
- 实现后定向（同样 9 个文件）→ **`Tests 123 passed (123)`、`Test Files 9 passed (9)`，退出码 0**。
- `docker compose exec frontend pnpm test` → **25 files / 256 passed**，退出码 0（上一轮 168，净 +88）。
- `docker compose exec frontend pnpm build` → `vue-tsc --noEmit` + `vite build` 成功，退出码 0。
- `docker compose exec backend pytest -q` → **675 tests（42 文件）全部通过**，退出码 0（无回归）。
- `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `git diff --check` 退出码 0（仅 LF/CRLF 提示）。
- 真实浏览器只读验收（未改 `.env`、未配置模型、未 seed / 上传 / 删除）：
  - `/chat` 正常打开，显示真实 `当前可检索文档：0` 与 `大模型尚未配置` 中性提示，
    输入框与发送按钮禁用且提示「大模型尚未配置：请在后端 .env 中配置后重启服务」；
  - 网络面板**零** `POST /api/chat/stream`，仅 `GET health / documents / demo/status / retrieval/options`；
  - 浏览器控制台**无未处理应用错误**；`/knowledge` 无回归；
  - 390×844 / 1024×768 / 1440×900 下 `documentElement.scrollWidth === clientWidth`
    （无整页横向溢出），`/knowledge` 同档位同样通过。

### 下一步

**8C — 学业规划页面**（实施前必须读取 `docs/UI_SPEC.md` 第 7 节与 `docs/PRODUCT_SPEC.md` 6.4）。

## 阶段 8B-1 独立回归修复轮（BUG-8B1-01 / 02 / 03）

阶段 8 = `in_progress`；8A = `completed`；**8B-1 = `completed`**；**8B-2 尚未开始**。
本轮只修复 8B-1 交付中「请求长度契约、终止元数据丢失」三个缺陷，
未实现 ChatView 页面、证据侧栏与来源抽屉，未开始 8C。

**未配置或调用任何真实 LLM**：`LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` 仍为空，
未修改任何 `.env`、未下载模型、未发出真实 `/api/chat/stream` 请求（后端日志零命中）、
未执行 seed / 上传 / 删除、未修改后端接口或 `PRODUCT_SPEC.md` / `UI_SPEC.md`。
默认环境仍如实为 `status=degraded`、`documents=ready`、**`chat=unconfigured`**、`planning=ready`；
`GET /api/documents` 仍为 `ready=0 / retrievable=0 / processing=15 / failed=0`，
`demo/status.last_job_id` 未变，`data/` 无新增运行时产物。
所有网络行为继续由 Mock fetch + `ReadableStream` 驱动。

### BUG-8B1-01｜请求历史没有满足字符上限

- 现象：`send()` 只做 `messages.slice(-MAX_CHAT_MESSAGES)`，既不管单条 4000 字符上限，
  也不管 12000 字符总上限；多轮对话或粘贴长文后会向后端发送**必然 422** 的请求。
- 根因：`frontend/src/stores/chat.ts:184`（修复前）用 `slice(-MAX_CHAT_MESSAGES)` 直接构造请求体，
  没有任何字符维度约束，也没有在前端拦截超长问题。
- 修复前证据：新增测试后
  `pnpm vitest run src/api/chat.spec.ts src/domain/chatStream.spec.ts src/stores/chat.spec.ts`
  → **`PRE_FIX_EXIT=1`**、`Test Files 3 failed`；其中
  `src/api/chat.spec.ts` 7 项失败（`→ buildChatRequestMessages is not a function`），
  `src/stores/chat.spec.ts` 15 项失败（`No "MAX_CHAT_MESSAGE_CHARS" export is defined on the "@/api/chat" mock`）。
- 修复：
  - `frontend/src/api/chat.ts:18-24` 增加与后端一致的常量
    `MAX_CHAT_MESSAGE_CHARS = 4000`、`MAX_CHAT_TOTAL_CHARS = 12000`、`CHAT_QUESTION_TOO_LONG`；
  - `frontend/src/api/chat.ts:79-105` 新增纯函数 `buildChatRequestMessages()`（见下节算法）；
  - `frontend/src/stores/chat.ts:155-162` 在追加消息前校验当前问题长度，
    超限时写入 `validationError = { code: CHAT_QUESTION_TOO_LONG, message }` 并**直接返回**：
    不清空输入框、不追加 user 消息、不进入 `streaming`、不发起 fetch；
  - `frontend/src/stores/chat.ts:220-225` 请求体改用 `buildChatRequestMessages()`；
  - `validationError` 是独立的本地校验结构（**没有 request_id 字段**），不使用 `ApiError`，
    因此不存在伪造服务端请求编号的可能。

### BUG-8B1-02｜`done.reason_code` 被丢弃

- 现象：解析器已正确解析 `done.reason_code`，但 Store 的 `apply(done)` 只保存 `outcome` 与
  `request_id`，拒绝原因（`no_evidence` / `planning_unavailable` / `version_conflict`）全部丢失，
  8B-2 无法区分「无依据拒答」与「规划能力未接入」。
- 根因：`frontend/src/stores/chat.ts:165-169`（修复前）的 `apply()` 在 `done` 分支中
  仅赋值 `doneOutcome` / `doneRequestId`，没有 `reason_code` 通道，`ChatTurnMessage` 也没有对应字段。
- 修复前证据：`chat store terminal metadata` 的 5 项测试全部失败
  （`store.reasonCode` 为 `undefined`，`store.messages[1].reasonCode` 为 `undefined`）。
- 修复：新增流状态 `reasonCode: string | null`（`frontend/src/stores/chat.ts:89`）与
  `ChatTurnMessage.reasonCode`（`:57`）；`apply(done)` 记录 `doneReasonCode`（`:203`）；
  终态落地时写入（`:279`）；`resetStreamState()` 清理（`:113`）；
  助手消息持久保存（`:292`）。**前端不推断、不补默认值**，只在 `done` 事件存在时保存真实值。

### BUG-8B1-03｜`error.retryable` 被丢弃

- 现象：流内 `error.retryable` 已被解析，但转换成 `ApiError` 时丢掉，Store 也没有该状态，
  8B-2 无法判断「回答中断」是否值得提供重试。
- 根因：`frontend/src/stores/chat.ts:171-176`（修复前）只把 `code` / `message` / `request_id`
  放进 `ApiError`，`retryable` 未被任何状态接收。
- 修复前证据：`chat store stream retryable` 的 6 项测试全部失败
  （`store.retryable` 为 `undefined`；`retryable=true/false` 均丢失）。
- 修复：新增流状态 `retryable: boolean | null`（`frontend/src/stores/chat.ts:91`）与
  `ChatTurnMessage.retryable`（`:59`）；**唯一数据来源**是流内 `error` 事件
  （`apply()` 中 `retryable.value = event.error.retryable`，`:213`）；
  终态落地后写入助手消息（`:293`）；`resetStreamState()` 恢复 `null`（`:114`）。
  HTTP 开流前错误、网络失败、协议错误、用户停止、无终止 EOF **一律保持 `null`**，
  不猜测服务端重试语义。
  （未改动 `ApiError`，避免出现「两处都存 retryable」的重复来源。）

### 请求历史选择算法（`buildChatRequestMessages`）

输入为**包含当前问题的完整会话**，输出满足后端契约的消息数组：

1. 丢弃内容超过 `MAX_CHAT_MESSAGE_CHARS`（4000）的消息 —— **整条丢弃，绝不截断或改写正文**；
2. 取最近的 `MAX_CHAT_MESSAGES`（10）条，保证数量上限，顺序不变；
3. 若字符总数超过 `MAX_CHAT_TOTAL_CHARS`（12000），从**最旧**的一条开始逐条删除，
   直到满足上限（始终保留最后一条，即当前问题）；
4. 输出保证：`1 <= 数量 <= 10`、每条 `<= 4000`、总计 `<= 12000`、顺序不变、
   最后一条仍是当前问题（其长度由 `send()` 在调用前校验）。

### 新增测试（24 项）

- `frontend/src/api/chat.spec.ts`（+7）：已合规会话原样保留、超总上限从最旧开始删除、
  数量上限 10 且顺序不变、超单条上限整条丢弃而不截断、当前问题保持在最后且正文不被改写、
  空会话返回空、任意长会话都满足四条后端契约（数量 / 单条 / 总量 / 末条为 user）。
- `frontend/src/domain/chatStream.spec.ts`（+2，契约守卫，修复前后均通过）：
  `error` 事件的 `retryable` 原样保留、`done.reason_code` 非 null 时原样保留。
- `frontend/src/stores/chat.spec.ts`（+15）：
  恰好 4000 字符可发送、4001 字符不发 fetch 且保留输入框 / 不追加消息 / 不进入 streaming /
  返回 `CHAT_QUESTION_TOO_LONG` / 不伪造 request_id、下一次有效发送清除校验错误、
  8 轮长会话每次请求都满足后端契约；`no_evidence` / `planning_unavailable` /
  `version_conflict` / `null` 四种 reason_code 的保存、新请求清理旧值、助手消息持久保存；
  `retryable=true` / `retryable=false` 的保存、新请求清理、
  HTTP 开流前错误 / 网络失败 / 协议错误 / 用户停止 / 无终止 EOF 均保持 `null`。

### 验收

- 定向（3 个文件）：修复前 **退出码 1**（`Test Files 3 failed`）→ 修复后
  **`Tests 68 passed (68)`、`Test Files 3 passed (3)`，退出码 0**。
- `docker compose exec frontend pnpm test` → **18 files / 168 passed**，退出码 0（上一轮 144，净 +24）。
- `docker compose exec frontend pnpm build` → `vue-tsc --noEmit` + `vite build` 成功，退出码 0。
- `docker compose exec backend pytest -q` → **675 tests（42 文件）全部通过**，退出码 0（无回归）。
- `docker compose config --quiet` 退出码 0；`docker compose ps` → backend `Up (healthy)`、frontend `Up`；
  `git diff --check` 退出码 0（仅 LF/CRLF 提示）。

### 下一步

**8B-2**：Chat 页面布局、消息样式、引用证据面板与来源抽屉（`GET /api/sources/{chunk_id}`），
实施前必须读取 `docs/UI_SPEC.md` 第 6 节。

## 阶段 8 前置独立修复轮（BUG-8-PRE-01：空知识库启动死锁）

阶段 7 仍为 `completed`，阶段 8 仍为 `not_started`；本轮只修复健康能力的启动死锁，
未实现任何 Vue 页面、未进入 8A、未修改 `PRODUCT_SPEC.md` / `UI_SPEC.md`。

**BUG-8-PRE-01｜`documents` 把「子系统可用性」与「已有可检索文档」当成同一状态**

- 原始要求：UI_SPEC 2.4 规定 `documents` 非 `ready` 时禁用上传、seed、删除与预览；
  UI_SPEC 5.3 规定空库（`state=empty`）必须以「加载演示资料」作为主要操作；
  PRODUCT_SPEC 6.1 的示例中 `documents` 为 `ready` 而 `chat` 为 `unconfigured`。
- 缺陷：`health.py` 用 `documents = "ready" if retrievable else "unavailable"` 判定，
  而 `_retrievable_documents()` 在**查询成功但为 0** 与**查询失败**两种情况下都返回 `0`。
  于是空库（数据库、文档 API、上传与 seed 全部正常）返回 `documents=unavailable`，
  前端严格遵守 UI_SPEC 时会同时禁用上传与 seed —— 用户永远无法添加第一份文档。
- 修复：
  1. `_retrievable_documents()` 返回 `int | None`：`0` = 查询成功但无检索语料，`None` = 查询失败；
  2. 新增 `_documents_capability()`：文档结构与文档查询可正常执行即 `ready`（**空库同样 ready**），
     仅当相关查询确实失败（`None`）或文档表探测抛错时才 `unavailable`；
  3. 可检索数量只用于 `chat`：`0` 或 `None` 均不允许发起 Chat；
  4. `planning` 的阶段 7 语义完全未改动（空库仍为 `ready`）。
- 新增/更新的测试：`backend/tests/test_health.py` 新增
  `test_empty_library_reports_documents_ready`、`test_documents_present_but_none_retrievable_still_ready`、
  `test_documents_ready_is_independent_of_llm_configuration`、
  `test_health_hides_failures_and_marks_documents_unavailable`；
  并更新 `test_health_reports_degraded_without_business_features`、
  `test_chat_health.py`（2 项）、`test_rerank_health.py`（1 项）中随本契约变化的 `documents` 期望值。
- 修复前：`pytest tests/test_health.py tests/test_chat_health.py tests/test_rerank_health.py -q`
  → **7 failed / 15 passed，退出码 1**；修复后 → **22 passed，退出码 0**。
- 真实 HTTP（空/无检索语料的开发卷）：`status=degraded`、
  `capabilities={'documents': 'ready', 'chat': 'unconfigured', 'planning': 'ready'}`；
  `chat` 依据真实 LLM 配置保持 `unconfigured`，未伪造 `ready`。
- 未做：不自动 seed、不向真实数据卷写入测试数据、未让前端特殊放行 `documents=unavailable`、
  未改动规划 / 检索 / 上传 / demo 业务逻辑与任何 Vue 页面。

## 阶段 7C 结论（确定性学业规划 API、真实证据与健康能力）

**阶段 7 已完成**：7A（持久化与纯计算引擎）、7B-1（demo 投影）、7B-2（导入与 options）、
7C（规划 API、真实证据、健康能力）全部验收通过。阶段 8 保持 `not_started`。

### 学业导入的真实证据锚点

学业导入文档只保存 `DocumentBlock`（7B-2），而 `PlanningEvidence` 必须引用真实 chunk。
本轮新增 `app/academic/evidence.py`：

- 复用正式确定性切片组件（`chunk_blocks` + `build_chunk_records` + `compute_chunk_id`），
  **绝不**使用随机 ID；证据切片使用**独立剖面版本** `1.0.0+academic-evidence-v1`，
  因此同一份文件即使同时存在于普通上传通道与学业导入通道，chunk_id 也**不会碰撞**。
- 只写 `document_chunks`：**不建向量、不写 FTS（`fts_rowid` 保持 NULL）、
  不创建 `DocumentPipelineState`、`retrievable` 仍为 `false`**；RAG worker 依旧不认领。
- `source_chunk_id` 回填到 `CourseRecordRow` / `AcademicRuleSet` / `DegreeRuleRow` /
  `DegreeRuleCourse`；映射来自**同一文档**的真实 locator（XLSX 按工作表/行，
  PDF/DOCX 按页/标题，块级覆盖），多候选沿用 7B-1 的稳定排序。
- 导入时在**同一事务**内建立证据并回填；对 7B-2 以前 `source_chunk_id` 为 NULL 的数据，
  规划入口会**幂等补建与回填**（重复执行零新增、chunk ID 不变）。
- 业务字段仍只来自 `DocumentBlock`，绝不从 chunk 正文重新提取。

### `POST /api/academic/plan`

- 请求体**只允许** `record_set_id` 与 `rule_set_id`（`extra="forbid"`，非法 UUID / 缺字段 /
  多余字段一律 422 统一错误体 + `request_id`）；两个 ID 必须由用户**显式选择**，
  后端绝不自动选择第一个、最新版本或默认规则。
- 可见性口径与 `GET /api/academic/options` **共用同一处定义**：demo 必须属于唯一 active 版本、
  `activation_state=active`、`status=ready`、来源有效；upload 必须 `status=ready` 且来源有效。
  不可见 / inactive / candidate / 旧版本 → `ACADEMIC_RECORD_SET_NOT_FOUND` /
  `ACADEMIC_RULE_SET_NOT_FOUND`（404）；来源文档已删除 → `ACADEMIC_SOURCE_INVALID`（409）。
- **唯一计算路径**是 7A 的纯函数 `compute_plan()`：`app/academic/planning.py` 只做
  「ID → 数据库行 → 7A 数据类 → 真实证据」的装配，**不实现**任何学分加减、缺口、去重或
  类别计算；LLM / Embedding / Reranker / 网络均不参与。
- 响应直接是 `PlanningResult`：顶层严格 8 个字段（不重新加入 `major` / `rule_version` /
  `record_set_id` / `rule_set_id`），数字一位小数且非负。

### 证据与冲突

- 每条 `PlanningEvidence` 严格 11 个字段；`chunk_id` 必须对应真实 `DocumentChunk` 行，
  `doc_id` 与 chunk 所属文档一致，`quote` 是该 chunk 的**真实文本**，
  定位字段来自 `chunk.locator`；不返回路径、`source_key`、哈希、向量分数或内部指纹。
- 证据按 `(doc_id, chunk_id)` 稳定排序并去重；所有 `missing_required_courses[*].evidence_chunk_ids`
  与 `conflict_warnings[*].evidence_chunk_ids` 都必须在顶层 `evidence` 中存在。
  跨文档 chunk、失效 chunk、不完整 locator 一律 `ACADEMIC_EVIDENCE_UNAVAILABLE` 安全失败。
- **版本冲突**：以所选 rule set 计算，检查当前同样合法的同专业其它版本，产生
  `DEGREE_PLAN_VERSION_CONFLICT`，证据同时覆盖所选版本与冲突版本的真实来源。
- **课程记录矛盾 / 类别不一致 / 目录外课程 / 未知必修**：继续由 7A 引擎产生既有稳定 code；
  证据取所选记录集合 / 所选规则的真实切片，确保覆盖相关行。
- **时间冲突**：先看所选记录自身 `schedule` 的确定性结构（星期 + 节次或时刻区间，
  同单位且区间真实重叠才算冲突）；对 active demo 再从正式**课表 `DocumentBlock`**
  按星期 / 节次确定性匹配真实重复排课。禁止从 chunk 正文或 LLM 猜测时间；
  证据覆盖冲突双方课程来源；没有足够证据时不产生冲突。

### 健康能力

- `GET /api/health` 的 `capabilities.planning` 改为 `ready`：规划路由已注册、确定性引擎可用、
  学业数据结构可读；**不依赖**库里是否已有可选集合（空库同样 `ready`）。
- 健康检查只做一次轻量结构探测，不运行任何规划计算、不加载数据集、不下载模型、不访问网络；
  `documents` / `chat` / `providers` 的真实语义未改动，整体 `status` 仍如实为 `degraded`。

### 验收

- 新增 `tests/test_academic_plan.py`（23 项）、`tests/test_academic_evidence_chunks.py`（8 项）、
  `tests/test_academic_plan_ground_truth.py`（2 项）：请求契约、可见性与错误码、显式选择、
  Student A/B 与两个规则版本、upload 与跨来源选择、重修/重复/在修/failed、类别优先级与 warning、
  总缺口 0 仍保留 missing、版本冲突双方证据、矛盾证据、时间冲突双方证据（含「不同单位不猜」）、
  证据真实性与严格字段、不泄漏内部字段、字节级稳定、重启一致、无模型/网络依赖、
  证据补建与幂等回填、以及 `ground_truth.jsonl` 的**全部 planning 条目**逐字段验收。
- ground truth 比对口径（已在测试内注明）：数值 / 缺失必修 / 类别缺口逐字段相等；
  oracle 的 `major` / `rule_version` / `admission_year` 不属于 `PlanningResult`，断言**不返回**；
  告警 code 以 oracle 为下界并要求顺序一致 —— oracle 生成于 7A BUG-7A-02 修复之前，
  未列出「正考不及格 + 重修通过」这一真实矛盾，而本轮规格（第七节）要求继续产生该告警，
  因此显式允许该项为**新增**告警，其余任何未预期告警都会失败。oracle 的 `evidence`
  `chunk_id` 生成时全为 `null`，因此改为校验**真实 chunk 关联**而不做逐字节比对。
- `docker compose exec backend pytest -q` → **659 passed**；
  前端 `pnpm test` → 11 passed、`pnpm build` 成功；`docker compose config --quiet`、`ps`
  符合预期；真实 HTTP：`GET /api/health` → `planning=ready`、`GET /api/academic/options` → 200、
  `POST /api/academic/plan` 对未知 ID → 404 + 非空 `request_id`、缺字段/多余字段 → 422。
- 契约更新（**不是**产品 Bug）：7B-2 曾断言「学业导入文档 `source_chunk_id` 为 NULL / 无切片」，
  7C 要求真实证据锚点，因此 `test_source_ids_are_real_and_same_document` 改为断言引用真实切片；
  `planning=unavailable` 与「plan 未实现」的旧断言改随本阶段契约更新。
- 未调用任何真实 API、未使用 LLM 参与数值计算、未下载或加载模型、未启动 GPU Profile。
- **已知遗留**：`frontend/src/views/PlanningView.vue` 仍写着「health 返回 planning=unavailable」
  的占位说明，已因本阶段而失效；按本轮范围（禁止 Vue 页面与阶段 8 功能）未改动，留待阶段 8 一并重写。

### 阶段 7C 独立回归修复轮（BUG-7C-01 / BUG-7C-02）

阶段 7 仍为 `completed`，本轮只修复两个已确认缺陷，未进入阶段 8、未改动任何 Vue 页面，
也未修改 `PRODUCT_SPEC.md` / `UI_SPEC.md` / `demo/ground_truth.jsonl` 来迁就实现。

**BUG-7C-01｜时间冲突范围未限定所选记录、区间边界判定错误**

- 缺陷：① `schedule_document_conflicts()` 扫描 active demo 的**全部**课表冲突，
  与本次显式选择的 record set 无关的冲突也会被附加到结果；
  ② `record_schedule_conflicts()` 处理所有带 `schedule` 的记录，既不限定
  `status=in_progress`，也不按 `semester` 隔离；
  ③ `_overlaps()` 对时钟区间用 `<=`，把首尾相接的 `09:00-10:00` 与 `10:00-11:00`
  误判为重叠。
- 修复：时钟区间改为**半开区间**（`left.start < right.end and right.start < left.end`），
  节次保持**端点包含**的离散区间（共享节次仍算冲突）；时间冲突只取 `status=in_progress`
  且学期可识别的记录，并按归一化学期（`2026-2027-1` 与 `2026-2027 学年第一学期` 归一）
  分组比较；课表冲突只有当某时间段的课程里至少有一门属于「所选记录中**同学期在修**课程」
  时才算相关（证据仍覆盖冲突**双方**来源），文档未声明适用学期时直接跳过而不猜测。
  课表适用学期取自该文档真实的 `DocumentBlock`（`说明项: 适用学期；内容: …`）。
- 新增测试：`backend/tests/test_academic_conflict_scope.py`（11 项）。
- 修复前：`pytest tests/test_academic_conflict_scope.py` + 下述 7C-02 测试 →
  **7 failed / 6 passed，退出码 1**（其中本文件为 6 failed / 5 passed）；
  修复后：与 plan / evidence / ground-truth 一起 **45 passed，退出码 0**。

**BUG-7C-02｜不完整证据定位仍被接受**

- 缺陷：`load_evidence()` 只判断 `locator` 是否为空字典，因此「只有 `block_start`/`block_end`」
  或「XLSX 缺 `sheet_name` / 缺行区间 / 行号非正 / `row_start > row_end`」或
  「PDF/DOCX 既无页码也无章节标题」的定位都会通过，前端无法实际展示与跳转。
- 修复：按文件类型校验定位**可展示性** —— XLSX 必须有非空 `sheet_name` 与
  `1 <= row_start <= row_end` 的正整数区间；PDF/DOCX 至少要有合法正整数 `page_number`
  或非空 `section_title`。不完整即返回 `ACADEMIC_EVIDENCE_UNAVAILABLE`，
  **不补默认页码或默认行号**。
- 新增测试：`test_load_evidence_rejects_non_displayable_locators`（8 组非法定位 + 2 组正例）。
- 修复前：该测试 `Failed: DID NOT RAISE`（退出码 1）；修复后通过。

**本轮验收**

- `docker compose exec backend pytest -q` → **671 passed**（上一轮 659，净 +12）；
  前端 `pnpm test` → 11 passed、`pnpm build` 成功；`docker compose config --quiet`、`ps`
  符合预期；`git diff --check` 无输出；`git status --short` 为空。
- 未破坏的契约已逐项复验：请求体仍严格两个 ID、`PlanningResult` 仍严格 8 字段、
  `PlanningEvidence` 仍严格 11 字段、所有 `evidence_chunk_ids` 均在顶层 evidence 中、
  证据切片仍不建检查点 / 不写 FTS / 不写向量 / `retrievable=false`、
  6 条 planning ground truth 全部通过、`health.planning` 仍为 `ready`、
  7A 数值规则与 `planning.py` 均未引入任何学分算法。

## 阶段 7A 结论（确定性学分规则引擎 · 持久化与纯计算）

阶段 7 为 `in_progress`：本轮只完成 7A（持久化模型 + 增量建表 + Decimal 确定性纯计算引擎 + 核心单测）。**7B / 7C 只设计接口，尚未实现**；阶段 8 保持 `not_started`。**学分完全由确定性规则计算，LLM 未参与任何数字计算。**

### 持久化模型与迁移方式

- 新增规范化 SQLite 表（全部挂在同一个 `Base` 上）：`academic_record_sets`、`course_records`、`academic_rule_sets`、`degree_rules`、`degree_rule_courses`、`academic_projections`。
- **迁移方式**：沿用既有 `app.db.init_database`（`Base.metadata.create_all` + 幂等 `ALTER TABLE ADD COLUMN`）**增量创建新表**；不引入 Alembic，不删除、不重建任何既有表，既有数据保持不变（有回归测试）。
- `credits` / `minimum_credits` 一律以**一位小数字符串**落库：SQLite 的 NUMERIC 走浮点会引入漂移，字符串往返后由 `Decimal` 精确解析，保证重启后计算结果逐字节一致。
- 追溯关系：`source_doc_id` 外键指向真实 `documents.id`（有 FK 约束测试），`source_chunk_id` 指向真实 `document_chunks.id`；无法建立真实来源时不得伪造 ID。
- 幂等：`academic_record_sets` 唯一键 `(source_type, source_key, content_hash)`；`academic_rule_sets` 唯一键 `(source_type, source_key, major, rule_version, content_hash)`；`degree_rules` 唯一键 `(rule_set_id, category)`；`degree_rule_courses` 唯一键 `(rule_set_id, course_code)`；`academic_projections` 唯一键 `(source_type, source_key, dataset_version)`。demo 与 upload 通过 `source_type` / `source_key` 保持独立所有权。
- 级联：删除规则集合会级联删除其类别与课程目录行（有测试）；`course_records` 随 `academic_record_sets` 级联删除。

### 确定性计算引擎（`app/academic/engine.py`）

纯函数 `compute_plan(records, rule, ...)`，只接收已规范化的 `CourseRecord` 与 `DegreeRuleSet`，**不访问数据库、文件、网络、LLM、Embedding 或 Reranker**（有源码级依赖守卫测试）。

- 内部全程 `Decimal`，对外统一量化到一位小数；拒绝 NaN / Infinity / 负学分 / 未知状态 / 空课程代码。
- `passed` 计入 `completed_credits`；`in_progress` 计入 `in_progress_credits`；`failed` 不计分。
- 同一 `course_code` 的正考 / 补考 / 重修**只计一次**；重复通过、重复在修同样只计一次。
- `passed` 与 `in_progress` 互斥，`passed` 优先；`COURSE_RECORD_CONTRADICTION` 覆盖三种矛盾组合（`failed`+`passed`、`failed`+`in_progress`、`passed`+`in_progress`），同一批矛盾只产生**一个**稳定 warning 并按课程代码排序。
- 学分与类别**优先取用户显式选择的 rule set 课程目录**，不混入其它版本；记录类别与规则不一致时按规则计分（不双重计分）并产生 `COURSE_CATEGORY_MISMATCH` warning。
- `remaining_credits = max(required - completed - in_progress, 0)`；每个 `CategoryGap.remaining_credits` 同样钳制在 0，**任何路径都不产生负数**。
- 必修课程：`passed` 或 `in_progress` 即视为已覆盖、不列入 missing；`failed` 仍列入；总学分缺口为 0 时仍保留未满足的 missing 列表。
- 未知必修课程不做猜测：以课程代码占位、学分 0，并产生 `REQUIRED_COURSE_UNKNOWN` warning。
- 冲突 warning（稳定顺序）：`DEGREE_PLAN_VERSION_CONFLICT`、`COURSE_TIME_CONFLICT`、`COURSE_CATEGORY_MISMATCH`、`COURSE_RECORD_CONTRADICTION`、`COURSE_NOT_IN_RULE_CATALOG`、`REQUIRED_COURSE_UNKNOWN`；`severity` 只取 `warning` / `blocking`。
- `PlanningEvidence` 严格 11 个白名单字段，按 `chunk_id` 去重后以 `(doc_id, chunk_id)` 稳定排序，不含路径、分数、`source_key` 或内部诊断。
- `planning_result_payload()` 输出顺序固定、数字一位小数，相同输入产生逐字节一致的结果。

### 数据结构（严格对齐 PRODUCT_SPEC 5.2）

`CourseRecord`、`DegreeRule`、`PlanningResult`、`MissingRequiredCourse`、`CategoryGap`、`ConflictWarning`、`PlanningEvidence` 字段与 `PRODUCT_SPEC.md` 5.2 逐一核对，**未增删任何字段**；`PlanningResult` 严格为 8 项，`planning_result_payload()` 顶层 key 亦严格为这 8 项（有回归测试断言字段名与 key 列表逐一相等）。所选培养方案的展示信息（专业 / 规则版本）**不属于** `PlanningResult`，后续由 options 数据或外层响应元数据承担。

### 投影职责边界（7A 只定义接口与纯函数）

- 业务字段**只从正式解析后的 `DocumentBlock`** 提取；`SourceBlock.block_type` 必须属于表格类，**传入 chunk 文本会直接报错**，杜绝「从带重叠的 chunk 重复生成课程记录导致重复计分」。
- `DocumentChunk` 仅用于建立 `source_chunk_id` 与 `PlanningEvidence` 定位。
- 提供 `project_course_records()`（表头别名 + 状态别名 + 空行跳过 + 非法取值报错）、`build_rule_set()`、`record_set_fingerprint()`、`rule_set_fingerprint()` 等纯函数。
- 真实演示资料的投影落库安排在 7B；`POST /api/academic/plan`、真实证据映射、冲突证据与 health planning 状态安排在 7C。

### 本轮验收

- 新增 `tests/test_academic_engine.py`（确定性引擎与投影纯函数）与 `tests/test_academic_models.py`（持久化与增量建表），共 **+49** 项用例：计分规则、重修 / 在修 / 重复记录、类别优先级、missing、缺口钳制、Decimal 精度、确定性、非法输入、投影纯函数、隔离性守卫，以及新表创建、增量迁移、唯一约束、级联、外键、精确小数往返与重启恢复。
- `docker compose exec backend pytest` → **519 passed**（阶段 6 为 470）；生成器 `--network none` → 72 passed；前端 `pnpm test` → 11 passed、`pnpm build` 成功；`docker compose config --quiet`、`ps`、`/api/health`（`degraded`、`planning=unavailable`）均符合预期。
- 在**真实运行数据卷**上执行 `init_database` 验证：6 张新表已增量创建，`documents` / `document_chunks` / `demo_active_dataset` / `document_pipeline_state` 等既有表全部保留。
- 提交内容扫描：8 个文件，无 `.env` / 数据库 / uploads / 日志 / 模型 / 缓存 / `__pycache__` / `dist`。
- 未调用任何真实 API、未下载或加载模型、未启动 GPU Profile；默认镜像仍无 torch / sentence-transformers。

### 阶段 7B-1 结论（active demo 学业资料确定性投影）

阶段 7 仍为 `in_progress`。本轮只完成 **7B-1**：active demo 学业资料的确定性投影落库。
**尚未实现** `POST /api/academic/records/import`、`POST /api/academic/rules/import`、
`GET /api/academic/options`、`POST /api/academic/plan`；`/api/health` 的 `planning`
仍为 `unavailable`（未改动）。

**投影来源与职责边界**

- 业务字段（专业、招生年份、规则版本、生效日期、毕业总学分、各类别最低学分、必修课程代码、课程目录、成绩记录）**只**从正式解析后的 `DocumentBlock` 提取；`DocumentChunk` **只**用于建立真实 `source_chunk_id`。
- 真实块形态：成绩 XLSX 为 `table_header` + `table_row`，行文本形如 `序号: 1；课程代码: QM-CS101；…；状态: 通过`（「汇总」表无 `课程代码` 标签，被确定性排除，不会重复计分）；培养方案 PDF 无 table 块，规则来自 `heading`/`paragraph` 中的 `专业名称：…`、`招生年份：2025`、`文档版本：2025.1 生效日期：2025-09-01`、`毕业总学分：155.0 学分。`、`· 专业必修：58.0 学分` 以及课程目录行 `QM-CS102 高等数学（一） 5.0 公共必修 第1学期 无`。
- 有回归测试证明：把全部 `document_chunks.text` 破坏后重新投影，业务字段逐项不变。

**投影结果（实测）**

- 2 个 record set：`匿名学生A · 课程记录`、`匿名学生B · 课程记录`；2 个 rule set：`2025.1`、`2026.1`（两个版本同时保留，**不静默选择最新**）。
- 匿名学生A：已修 20.5 学分、在修 9.0 学分（`QM-CS102` 正考不及格 + 重修通过只计一次）；培养方案 2025.1 毕业总学分 155.0、类别最低学分 公共必修 52.0 / 专业必修 58.0 / 专业选修 20.0 / 通识选修 15.0 / 实践环节 10.0，必修代码按代码排序、类别来自课程目录。
- 全部 `source_doc_id` / `source_chunk_id` 都是真实引用，且切片与文档同属一份文档。

**原子性与幂等**

- 先在内存完成并校验 4 份投影，全部通过后才在单事务内写入 6 张表；任一文档失败即整体回滚（有模拟失败回归测试证明零写入）。
- `source_chunk_id` 映射使用固定排序：完全匹配 locator → 覆盖行范围最窄 → `chunk_index` 升序 → `chunk_id` 升序；无合法候选即明确失败，绝不伪造 ID；跨文档引用被拒绝。
- 投影指纹覆盖「投影算法版本 + 来源文档 SHA-256 + 稳定顺序的 block 类型/文本/locator + 规范化投影内容」：指纹相同直接跳过（重复投影零新增行），指纹变化则原子替换旧投影，不继续提供陈旧规则。
- 触发点在 demo 任务完成且激活无错时执行**幂等对账**：即使本次 seed 全部 `skipped` 也会运行，可补建升级前已 active 数据集的缺失投影；重复 seed 后各表行数不变。

**隔离与隐私**

- 只投影唯一 active demo dataset 中 `ready` 且可检索的文档；`source_type`/`source_key` 保持 demo 与 upload 独立所有权，upload 集合不因 demo 切换被删除或失效。
- `source_key` 是模型内部的来源所有权字段，允许并必须落库；显示名只用安全文件名/真实提取字段推导，不含宿主绝对路径、uploads 存储路径、学号或姓名。

**外键删除语义与旧库迁移（回归修复 + BUG-7B-04）**

- 学业表的 `source_doc_id → documents.id` 使用 `ON DELETE CASCADE`（投影随来源文档消亡）；`source_chunk_id → document_chunks.id` 使用 `ON DELETE SET NULL`（切片是来源定位而非所有权）。
- 这是必需的：否则一旦存在学业投影，既有的文档删除 / 重新解析（会先删 `document_chunks`）就会被外键挡住，报 `FOREIGN KEY constraint failed`。已有阶段 1–7A 回归测试覆盖该路径。
- **旧库迁移**：SQLAlchemy 的 `create_all` **不会**修改既有表的外键，阶段 7A 建库时 `source_doc_id` / `source_chunk_id` 仍是 `NO ACTION`。`init_database` 现在会按 SQLite 官方推荐流程**幂等重建**这 6 张学业表（关闭外键 → 打开 `legacy_alter_table` → 改旧表名 → 按当前模型建表 → 拷数据 → 删旧表 → 重建索引），整个过程在**单个事务**内完成，先执行 `PRAGMA foreign_key_check`（必须为空）再提交，失败即回滚；不删除数据库、不要求重建数据卷、不丢任何 record / rule / projection 行。
- 迁移后 `PRAGMA foreign_key_list` 与全新数据库**逐列一致**，重复执行两次结果不变、行数不变。
- `source_chunk_id` 保存的是**真实存在的切片 ID**，切片被置空后由下一次投影对账重建，不伪造 ID。

### 阶段 7B-1 收尾修复轮（BUG-7B-04 / BUG-7B-05）

阶段 7 仍为 `in_progress`，`/api/health` 的 `planning` 仍为 `unavailable`；本轮只修复两个已复现缺陷，**未实现** `POST /api/academic/records/import`、`POST /api/academic/rules/import`、`GET /api/academic/options`、`POST /api/academic/plan`，未进入 7B-2。

- **BUG-7B-04（旧 SQLite 数据库外键未迁移）**：`init_database` 此前只有 `ALTER TABLE ADD COLUMN` 增量迁移，`create_all` 又不会改写既有外键，因此沿用阶段 7A 数据卷的实例中 `source_doc_id` / `source_chunk_id` 仍为 `NO ACTION`，文档删除 / 重新解析会被外键挡住。已新增上述幂等表重建迁移，并在**真实开发数据卷**上实测：迁移前五张表均为 `NO ACTION`，迁移后 `source_doc_id=CASCADE`、`source_chunk_id=SET NULL`，`PRAGMA foreign_key_check` 为空，各表行数不变（迁移前后均为 0）。
- **BUG-7B-05（demo 学业集合缺少 active / inactive 状态）**：投影落库时未写 `activation_state`，也没有退役旧 demo 版本，同一来源可能同时存在多个「可用」集合。现在投影落库与状态对账处于**同一事务**：唯一 active dataset 的 demo record / rule set 写为 `active`，其它 demo 版本统一为 `inactive`，`upload` 来源完全不参与；旧集合只退役**不删除**，不静默选择某个 rule set，且即使本次 seed 全部 `skipped` 也会执行状态对账。
- 两个缺陷均先补**修复前失败测试**（各 4 项失败、退出码 1）再修复，修复后定向与全量测试退出码 0。
- **测试编辑更正（非产品缺陷）**：新增迁移测试最初的期望表把 `record_set_id: CASCADE` 也套用到 `academic_projections`，而模型对投影的定义是 `ON DELETE SET NULL`；已改为按表声明期望值，并在修复前重新采集失败证据。

### 阶段 7B-2 结论（学业资料导入接口与可选上下文）

阶段 7 仍为 `in_progress`（7A、7B-1、7B-2 已完成，下一步 **7C**）。本轮只完成
`POST /api/academic/records/import`、`POST /api/academic/rules/import` 与
`GET /api/academic/options`；**未实现** `POST /api/academic/plan`，`/api/health` 的
`planning` 仍为 `unavailable`（未改动），也未开始阶段 8。

**接口契约**

- 两个导入接口固定 `multipart/form-data`（`file` 必填、`name` 可选），成功响应严格为
  `{"id": uuid, "status": "ready", "warnings": [...]}`，不含 `source_key`、路径、哈希、
  身份字段或内部诊断；记录只接受 XLSX，规则接受 PDF / DOCX / XLSX。
- `name` 经 `validate_display_name` + `safe_display_name` 双重处理（长度、控制字符、
  路径分隔符、伪装路径、保留设备名一律拒绝）；未提供时只用**安全文件名**或真实提取到的
  专业与版本生成显示名。
- 所有后端生成的 4xx/5xx 仍是统一错误体 `{code, message, details, request_id}`，
  新增稳定错误码：`ACADEMIC_FILE_TYPE_UNSUPPORTED`、`ACADEMIC_PARSE_FAILED`、
  `ACADEMIC_FIELD_MISSING`、`ACADEMIC_VALUE_INVALID`、`ACADEMIC_RULE_CONFLICT`、
  `ACADEMIC_SOURCE_UNAVAILABLE`、`ACADEMIC_PERSIST_FAILED`。

**安全与解析复用（不新写弱化版校验器）**

- 文件安全校验、临时落盘、原子提交与清理全部复用阶段 2B 的正式组件
  （`app.documents.upload` / `app.documents.container`）：原始 `Content-Disposition`
  文件名、扩展名、声明 MIME、文件头、OOXML 容器、`[Content_Types].xml`、ZIP 条目路径、
  压缩炸弹、宏与嵌入对象、外部引用。
- 解析复用 `app.documents.parsing.parse_document`；业务字段**只**从解析出的块（表格结构）
  提取，绝不从 `DocumentChunk` 正文提取。培养方案同时支持**段落形态**（PDF / DOCX：
  `专业名称：…`、`· 专业必修：58.0 学分`、`QM-CS102 高等数学（一） 5.0 公共必修 …`）与
  **表格形态**（XLSX：`课程类别: 专业必修；最低学分: 58.0`、
  `课程代码: QM-CS101；课程名称: …；学分: 4.0；课程类别: 专业必修`）。
- 缺字段、非法学分 / 状态、未知类别、重复但取值不同的类别或课程代码一律**明确失败**；
  只有「完全相同的重复声明 / 重复目录行」才降级为稳定 warning
  （`DUPLICATE_CATEGORY_DECLARATION` / `DUPLICATE_CATALOG_ENTRY`）。不使用 LLM、文件名、
  manifest、`ground_truth`、`facts.py` 或任何硬编码补齐字段。

**事务、幂等与并发**

- 顺序固定为：安全校验 → 解析与投影（全部通过）→ 提交文件 → **单个事务**写入
  Document / DocumentBlock / 集合与子项。任一环节失败都不产生可见集合、不留下部分子项，
  也不留下孤立文件（临时文件丢弃，已提交文件回滚时删除）。
- 幂等以**内容**为准（upload 来源空间 + 文件 SHA-256 + 与显示名无关的内容指纹）：
  同内容重复导入返回同一集合、同一 ID，不新增 Document / record set / course records；
  `name` 只影响首次导入的显示名，**改显示名不能绕过内容幂等**。
- 并发相同导入由 `academic_record_sets` / `academic_rule_sets` 的唯一约束兜底：
  失败事务先 `rollback`，再按内容重新读取既有合法结果并返回同一 ID（有双线程实测）。

**来源与 RAG 隔离**

- 导入建立真实 `Document` 与 `DocumentBlock`；`source_doc_id` 指向真实文档。
  学业导入不建立切片，因此 `source_chunk_id` 一律为 `NULL`（**不伪造** chunk_id）。
- 导入文档 `retrievable=false`、`status=queued`、`current_stage=null`、
  `activation_state=null`，不写任何向量 / FTS 完成标记，也不污染 active demo dataset；
  上传 worker 与通用上传去重都显式跳过学业类别（`course_records` / `degree_plan`），
  因此导入不会让文档进入 RAG 检索语料。
- 来源文档被删除后，集合本身保留（沿用已验证的 CASCADE / SET NULL 语义），
  但不会再出现在 options 中。

**`GET /api/academic/options`（严格对齐 PRODUCT_SPEC 6.4）**

- 顶层只有 `record_sets` 与 `rule_sets`；子项字段不得增删，`updated_at` 为规范 UTC ISO-8601。
- demo 选项必须同时满足 `source_type=demo`、`dataset_version` 等于**唯一** active 指针、
  `activation_state=active`、`status=ready`、来源文档仍有效；inactive / candidate / 旧版本
  demo 一律不返回。upload 选项只要求 `status=ready` 且来源文档有效，**不依赖** demo 指针，
  因此 demo 切换不影响 upload。
- 数组去重并稳定排序（record_sets 按 name / updated_at / id，rule_sets 按 major /
  admission_year / rule_version / id）；无数据返回两个空数组；不返回默认选中项，
  后端不静默选择规则版本，也不泄露 `source_key` / `activation_state` / `dataset_version`。

**BUG-7B2-01（本轮开发中发现并修复）**

- 现象：首次实现把「Document + DocumentBlock + 集合与子项」放进同一次 flush，全部导入
  返回 `ACADEMIC_PERSIST_FAILED`；实测该次 flush 只发出
  `INSERT INTO academic_record_sets`，`documents` 尚未插入，触发
  `FOREIGN KEY constraint failed`。最小复现显示同一 flush 中 `academic_record_sets`
  先于 `documents` 执行，且与注册顺序无关。
- 根因：跨 mapper 的插入顺序不能依赖 unit of work 自行推断（`AcademicRecordSet` 与
  `Document` 之间没有 relationship 边）。
- 修复：`app/academic/imports.py::_persist_import` 在加入父文档后先 `session.flush()`
  落 `Document`，再写块与集合 —— 与既有 `documents/service.register_upload` 的写法一致。
- 证据：修复前 `pytest tests/test_academic_imports.py tests/test_academic_options.py -q`
  → **33 failed / 26 passed，退出码 1**；修复后同一命令全部通过（退出码 0），
  最终两个文件共 **61** 项。

**本轮验收**

- 新增 `tests/test_academic_imports.py`（51 项）与 `tests/test_academic_options.py`（10 项），
  合计 **+61**：PDF / DOCX / XLSX 三种格式的真实解析导入、响应契约、危险文件名、
  MIME / 扩展名 / 签名不一致、ZIP 穿越 / 宏 / 压缩炸弹、超大文件、缺表头、非法状态与学分、
  重复与冲突规则、幂等（同内容 / 换 name）、双线程并发、失败零残留、来源真实性与同文档、
  RAG 隔离、身份列不外泄、options 全量口径与字段严格性、错误体 `request_id`、以及
  阶段 1—7B-1 的全量回归。
- `docker compose exec backend pytest -q` → **620 passed**（7B-1 收尾修复轮为 559）；
  前端 `pnpm test` → 11 passed、`pnpm build` 成功；`docker compose config --quiet`、`ps`
  均符合预期；真实 HTTP 冒烟：`GET /api/academic/options` → `{"record_sets":[],"rule_sets":[]}`、
  `GET /api/health` → `degraded`/`planning=unavailable`、非法文件导入 → 400 + 非空 `request_id`。
- 未调用任何真实 API、未使用 LLM 参与解析或计算、未下载或加载模型、未启动 GPU Profile；
  未向真实开发数据卷写入学业数据（迁移后 6 张学业表仍为 0 行，`PRAGMA foreign_key_check` 为空）。

### 阶段 7B-2 独立回归修复轮（BUG-7B2-02：上传所有权隔离）

阶段 7 仍为 `in_progress`，`/api/health` 的 `planning` 仍为 `unavailable`；**未实现**
`POST /api/academic/plan`，未开始 7C。本轮只修复学业导入隔离误伤普通知识库上传的问题。

**BUG-7B2-02｜使用 doc_category 隔离 academic import 导致普通上传去重和 worker 认领失效**

- **原始需求**：academic import 不得进入 RAG 检索语料；但普通知识库上传（解析 → 切片 →
  向量 → FTS → 可检索）的能力**不得受影响**。
- **AI 错误假设**：把 `degree_plan` / `course_records` 当成「academic import 的所有权标识」，
  用 `Document.doc_category.notin_(ACADEMIC_DOC_CATEGORIES)` 去排除学业导入文档。
- **实际语义**：`doc_category` 是 PRODUCT_SPEC 定义的**业务内容分类**（也是前端过滤字段与
  `/api/retrieval/options` 的返回值），普通上传的培养方案、成绩记录同样属于这些类别；
  它与「上传通道 / 流水线所有权」无关，不能用来区分来源。
- **诚实澄清（避免夸大）**：在 `dd69d89` 上，`POST /api/documents` 建立的文档
  `doc_category` 恒为 `unknown`（实测 `general_upload_has_pipeline_state=True`、
  `doc_category='unknown'`、`find_existing_upload=True`、`worker_claim_candidate=True`），
  因此该缺陷**不会**由当前 HTTP 路径自然触发。但「doc_category 不得影响普通上传的去重、
  认领、重试或索引」这一不变量在代码层面**已被违反**：只要文档带上业务分类，
  上述四项能力立刻失效（可用最小复现证明）。
- **最小复现（修复前）**：`docker compose exec backend pytest
  tests/test_academic_upload_isolation.py -q` → **5 failed / 2 passed，退出码 1**：
  普通 degree_plan 上传无法被 worker 认领；普通 course_records 上传无法被认领；
  同一文件重复上传产生第二个 Document；可重试文档无法被再次认领；
  普通上传与 academic import 的幂等被业务分类破坏。
- **根因（文件 / 函数 / 行号）**：
  - `backend/app/documents/service.py:352` · `find_existing_upload`：`doc_category` 排除
    使普通上传无法按 SHA-256 查回自己 → 重复上传新建 Document + 多余文件、失败重试分支不可达。
  - `backend/app/worker/runner.py:1341` · `Worker._run_upload_document`：同一排除使
    业务分类为学业类别的普通上传**永远不会**被认领，也就永远不会进入 RAG 流水线。
  - `backend/app/constants.py:18`：把业务分类打包成「学业导入所有权」常量。
- **最小修复（改用 DocumentPipelineState 判定所有权，不做任何字符串前缀/路径/文件名猜测）**：
  1. `find_existing_upload` 改为 `JOIN document_pipeline_state`：只在**具有检查点的普通上传
     文档**中按 SHA-256 查找；academic import 文档没有检查点，因此天然不被复用。
  2. `Worker._run_upload_document` 同样 `JOIN document_pipeline_state`：只认领普通上传文档；
     academic import 文档即使 `status=queued` 也不会被认领。
  3. 删除不再需要的 `constants.ACADEMIC_DOC_CATEGORIES`（保留
     `DOC_CATEGORY_COURSE_RECORDS` / `DOC_CATEGORY_DEGREE_PLAN` 并在注释中明确其业务分类语义）。
  4. 普通上传继续在 `register_upload` 中调用 `ensure_pipeline_state`；academic import 仍**不创建**
     检查点。demo 文档处理、academic options 过滤口径、RAG 资格 SQL 全部未改动。
- **新增回归测试**：`backend/tests/test_academic_upload_isolation.py`（7 项）——
  普通 degree_plan / course_records 上传仍可被 worker 认领；业务分类不影响去重；
  可重试文档仍可被再次认领；无检查点的学业导入文档不被认领且 `retrievable=false`；
  同一文件的普通上传与 academic import 保持独立所有权、各自幂等、互不删除文件。
- **修复后**：`docker compose exec backend pytest tests/test_academic_upload_isolation.py -q`
  → **7 passed，退出码 0**；定向回归
  （`test_documents_api.py` + `test_upload_security.py` + `test_academic_imports.py`
  + `test_academic_options.py` + 本轮新增）→ **125 passed，退出码 0**；
  `docker compose exec backend pytest -q` → **627 passed**（上一轮 620，+7）；
  前端 `pnpm test` → 11 passed、`pnpm build` 成功；`docker compose config --quiet`、`ps`、
  `GET /api/health`（`degraded` / `planning=unavailable`）、真实数据卷
  `PRAGMA foreign_key_check`（空）全部符合预期。

### 阶段 7A 修复轮（契约与冲突 warning）

阶段 7 仍为 `in_progress`；本轮只修复两个已复现的 7A 缺陷，**未开始 7B**（未实现导入、options API、plan API、health planning ready 与前端功能）。

- **BUG-7A-01（`PlanningResult` 固定字段契约漂移）**：7A 首版在 `PlanningResult` 上额外加了 `major` / `rule_version`，并在 `planning_result_payload()` 中输出，违反 PRODUCT_SPEC 5.2「字段固定」。已恢复为**严格 8 字段**，payload 顶层 key 亦严格为这 8 项；未修改 `docs/PRODUCT_SPEC.md`。新增回归测试断言 `dataclasses.fields()` 与 payload key 列表逐一相等（**不允许只从 payload 隐藏字段**）。
- **BUG-7A-02（`passed` 与 `in_progress` 并存漏报冲突）**：首版先删除被 `passed` 覆盖的 `in_progress`，再计算矛盾集合，导致该组合缺少 `COURSE_RECORD_CONTRADICTION`。已改为**在删除之前采集二者交集**，矛盾判定覆盖 `failed`+`passed`、`failed`+`in_progress`、`passed`+`in_progress` 三种组合；同一课程无论多少条矛盾记录只产生一个稳定 warning（按课程代码排序）；`passed` 优先、重复课程只计一次、Decimal 计算等既有行为未变。
- 修复前证据：新回归测试 **4 failed / 退出码 1**（字段契约 2 项 + 冲突 warning 2 项）；修复后 7A 定向测试与全量 `pytest` 全部通过，退出码 0。

## 阶段 6 结论（SSE 问答与引用）

阶段 6 为 `completed`；阶段 7 仍为 `not_started`。本轮**只实现后端问答能力**，未实现 Chat 前端页面、SSE 前端解析、学分规则引擎与 RAG 评测。

### API 与 SSE 契约

- 新增 `POST /api/chat/stream`（`text/event-stream`），请求体仅含 `messages`（1–10 条）与 `filters`（`major` / `grade_year` / `semester` / `doc_category`）。
- 严格校验：role 只允许 `user` / `assistant`；最后一条必须是非空 user；单条 ≤ 4000 字符、总计 ≤ 12000 字符；`messages` / `message` / `filters` 一律 `extra="forbid"`。校验失败在**开流前**返回统一 JSON 422（`{code,message,details,request_id}`），`details` 只含字段位置与错误类型，**不回显用户原文**。
- SSE 只允许四种事件：`token` / `citation` / `done` / `error`。标准帧 `event: <name>\ndata: <单行JSON>\n\n`，UTF-8，`Cache-Control: no-cache`、`X-Accel-Buffering: no`。
- `citation` 字段严格为 PRODUCT_SPEC 6.3 的 13 个字段（`citation_index` 从 1 连续、流内唯一），**不含**分数、路径或内部诊断；`citation_count` 等于实际 citation 事件数；每条流恰好一个 `done` 或 `error`，之后立即结束；拒答与冲突用 `done` 而**不是** `error`。
- `request_id` 在创建 StreamingResponse **之前**从 `request.state` 读取并显式传入流生成器（中间件会在 `call_next` 返回后重置 ContextVar），`X-Request-ID` 响应头与 `done`/`error.request_id` 完全一致。
- 开流前的已知错误（schema、Provider 未配置、生产环境 Fake）走统一 JSON 4xx/5xx；响应头发出后由流生成器自行收敛为唯一 SSE `error`，绝不泄漏 traceback、异常文本、请求正文或配置值。稳定错误码：`LLM_PROVIDER_UNAVAILABLE`、`LLM_PROVIDER_FORBIDDEN`、`MODEL_TIMEOUT`、`MODEL_RESPONSE_INVALID`、`MODEL_STREAM_INTERRUPTED`、`CHAT_QUERY_REWRITE_FAILED`。

### LLM Provider 与健康语义

- 新增 `app/llm/`：`base`（`LLMDescriptor` / `LLMProvider`）、`fake`、`api`（OpenAI 兼容，使用现有 httpx，**不引入 OpenAI SDK**）、`factory`、`prompts`。**不提供本地 LLM**。
- Fake：完全确定性（SHA-256/纯文本派生，不使用 `hash()`），跨进程与任意 `PYTHONHASHSEED` 一致，零网络、零模型、不读 `ground_truth`、不针对演示问题硬编码；`production` 由工厂拒绝。
- API：`POST {LLM_BASE_URL}/chat/completions` + Bearer + 显式 timeout + 有界响应体；Base URL / model / API Key 缺一即安全失败；构造与健康检查不联网；所有测试使用 `httpx.AsyncClient` 替身。
- `loaded` 为**证据式**语义：API Provider 首次成功且响应结构校验通过后才为 true，失败或 `close` 后恢复 false；Fake 可直接为 true。
- `capabilities.chat` 与 `providers.llm.loaded` **严格分离**：`chat` 表示前端能否发起请求（未配置 → `unconfigured`；无当前可检索文档 → `unavailable`；否则 `ready`），**不绑定** `loaded`，避免「chat != ready 就禁止建立 SSE，而没有第一次 SSE 就永远无法 ready」的死锁。可检索文档统计复用检索侧 `RetrievalScope` + eligibility 口径，candidate / inactive / 旧 pipeline 指纹文档都不计入。

### 问题改写、拒答、冲突与引用映射

- 单轮直接使用最后一条 user 消息；**多轮才**调用 LLM 改写为独立查询，历史只用于改写、**不作为事实证据**；改写结果必须非空且 ≤ `LLM_REWRITE_MAX_CHARS`，失败返回稳定错误（不静默使用可能改变语义的查询）；`filters` 直接映射为 `RetrievalFilters`，模型无法增删过滤条件。
- 检索固定走 `RerankingRetriever`，候选 ≤ 20、输出 ≤ 6；证据不足 6 条时只使用实际数量。
- 同步检索（Embedding / SQLite / Chroma / FTS / Reranker）统一放入线程池，线程内**自建短 Session 并立即关闭**，只把脱离 Session 的 `RerankedResult` 交给生成阶段；请求处理过程**不持有任何 Session**，也不使用 `Depends(get_session)`。
- 拒答：零结果 → `no_evidence`；显式 `RETRIEVAL_SCORE_THRESHOLD` 下优先比较 `rerank_score`，reranker 降级（`rerank_score` 缺失）时返回 `score_unavailable`，**绝不用 `fused_score` 顶替比较**；阈值默认为空，不自造默认值。以上三条路径**都不调用生成 LLM**，`citation_count=0`。
- 规划类问题（阶段 7 未实现）由通用意图守卫拒绝，`reason_code=planning_unavailable`，不让模型心算学分或生成规划数字。
- 冲突：`app/chat/conflict.py` 只依据**证据文本与文档版本**做确定性检测（跨版本同字段取值不一致；同一文档内重复槽位但内容不同），**不读取** `demo/ground_truth.jsonl`、`manifest.intentional_conflicts` 或演示问题 ID。命中后服务端强制 `outcome=conflict`、`reason_code=version_conflict`，并要求引用覆盖冲突双方（跨版本），citation 中并列 `document_version` / `effective_from`，**不得替用户选择版本**。
- 引用安全：模型只能引用服务端编号；`chunk_id` / `doc_id` / `file_name` / `page_number` / `sheet_name` / 行范围 / `section_title` / `quote` 一律由服务端从原始 `RerankedResult` 构造。`GroundedCompletion` 在**发送任何 token 之前**完整校验（outcome 合法、reason_code 白名单、answer 非空且有长度上限、编号为整数且唯一且在范围内、正文 `[n]` 与结构化引用一致），任何未知/越界/重复/缺失/不一致都返回 `MODEL_RESPONSE_INVALID`；非连续编号安全重映射为从 1 开始的连续 `citation_index` 并同步重写正文标记；`citation.quote` 使用**原始** `chunk.text`。

### Privacy v4 外发边界

- 所有发往外部 LLM 的文本（当前问题、历史、证据片段、冲突版本行）都在 Provider 边界调用共享的 `app/core/privacy.py`，当前策略 `external-privacy-v4`。
- 只发送回答所需的最少证据；**不发送**绝对路径、`storage_path`、`chunk_id`、`doc_id`、locator、文件系统路径、检索分数、API 配置或不必要的文件名与内部诊断（`doc_id` 仅用于服务端冲突检测，不进提示词）。
- 只清洗外发副本：原 `messages` / query / `RetrievedChunk` / SQLite / Chroma / FTS / `citation.quote` / locator 零改动。
- LLM descriptor 记录 `privacy_policy_version` / `prompt_version` / `response_schema_version` 并生成稳定 fingerprint，但**不进入** `pipeline_fingerprint`，也不触发任何索引重建。

### 取消与资源释放

- 使用异步 StreamingResponse 与异步 HTTP；客户端断开或 `asyncio.CancelledError` 时停止读取上游、不再发送任何事件（含 `done`/`error`）、继续向上传播取消。
- `finally` 中取消在途任务并标记资源释放；上游 response / `AsyncClient` 由 `async with` 保证关闭；进程级 Provider 由 lifespan 幂等 `aclose`。测试**直接驱动异步生成器**并断言 finally 执行、取消后零事件。
- 线程池中已开始的同步检索不虚假声称被杀死；断开后不再生成或发送任何 SSE。

### 测试与默认环境状态

- 新增 `tests/test_llm_provider.py`、`test_chat_contract.py`、`test_chat_flow.py`、`test_chat_resilience.py`、`test_chat_health.py`；覆盖请求边界、原始 SSE framing、引用压力、拒答、冲突、多轮改写、提示注入、Privacy v4 外发、上游错误、取消与资源释放、Fake 确定性与健康语义。
- 全量 `docker compose exec backend pytest` → **445 passed**；生成器镜像 `--network none` → **72 passed**；前端 `pnpm test` → **11 passed**、`pnpm build` 成功；`docker compose config --quiet`、`ps`、`/api/health`、日志泄漏扫描全部通过。
- 默认 backend 镜像仍**没有** torch / sentence-transformers / 本地 LLM / 模型权重 / Hugging Face 缓存；`./data/models` 仍为空；**未下载或运行任何真实模型，未调用真实外部 API**。
- 默认 Local 环境仍为 `degraded`：`embedding.ready=false`、`reranker.ready=false`、`llm=unconfigured`、`planning=unavailable`。

### 阶段 6 修复轮（BUG-6-05 与外部 LLM 配置接线）

阶段 6 继续保持 `completed`；阶段 7 保持 `not_started`。**本修复轮没有调用任何真实外部 API**（全部使用假配置与 MockTransport 验证）。

- **BUG-6-05（跨版本冲突判定反向）**：`app/chat/conflict.py::_cross_version_conflicts()` 原先按**取值**索引旧记录，导致「同字段、不同版本、不同取值」不被识别，而「同字段、不同版本、相同取值」反被判为冲突。实测探针：`different=None`（应为冲突）、`same=ConflictHint(...)`（应无冲突）。已改为按 **字段名 → 版本 → 取值** 归集：只有「规范化字段名相同 + `document_version` 不同 + 取值不同」才构成跨版本冲突；同一版本内（含同一 chunk 内）重复字段不制造伪冲突；多版本多取值时 indices 排序、去重且与证据顺序无关；元数据字段（文档版本 / 生效日期 / 文档类型 / 适用学期 …）按定义就会不同，永不判为冲突。同文档跨切片课表冲突检测**保持不变**。
- **冲突判定权归服务端**：模型自行返回 `outcome=conflict` 而服务端 `detect_conflicts()` 未发现冲突时，判为 `MODEL_RESPONSE_INVALID`（唯一 error，不向客户端输出 conflict）；服务端检测到冲突时强制 `outcome=conflict`、`reason_code=version_conflict`；冲突回答漏引任意一方的证据同样判为非法；`answered` 不允许携带 `reason_code`；`refused` 不允许携带 citation。BUG-6-02 的引用重映射修复未被破坏。
- **外部 LLM 配置接线**：`docker-compose.yml` 通过 Compose 环境变量插值把 `LLM_PROVIDER` / `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` / `LLM_TIMEOUT_SECONDS` / `LLM_ANSWER_MAX_CHARS` / `LLM_REWRITE_MAX_CHARS` 与 `RETRIEVAL_SCORE_THRESHOLD` 传入 backend，默认值均为空或安全默认，**默认环境不指向任何真实外部 API**；`.env.example` 补齐 `LLM_ANSWER_MAX_CHARS` / `LLM_REWRITE_MAX_CHARS`；未提交任何真实 `.env` 或 API Key。
- **阈值解析**：`RETRIEVAL_SCORE_THRESHOLD` 的空字符串（含纯空白）安全解析为 `None`（阶段 6 不创造默认阈值），非法值仍然报错、不静默回退；空值 / 合法浮点值 / 非法值三条路径均有测试。
- **CORS 与 SSE 回归**：CORS 显式 `expose_headers=["X-Request-ID"]`（`allow_headers` 不等于 `expose_headers`），带 Origin 的请求可读到 `Access-Control-Expose-Headers`；新增 SSE 注入回归 —— 正文或 `quote` 中含换行与伪造的 `event: error\ndata: {...}` 时只能作为 JSON 字符串内容，事件行仍只有 `citation` / `token` / `done`，每个事件恰好一行 `data`，终止后零字节。
- **验收**：新增 `tests/test_chat_conflict.py`、`tests/test_chat_config.py` 与 6 项 Chat 回归；`docker compose exec backend pytest` → **470 passed**；生成器 `--network none` → **72 passed**；前端 `pnpm test` → 11 passed、`pnpm build` 成功；`docker compose config --quiet` 使用假值通过且未回显密钥；默认环境 `GET /api/health` 仍为 `degraded`、`chat=unconfigured`、`llm.ready=false`；未下载模型、未访问真实 API、未启动 GPU Profile。

### 未实现范围

- 阶段 7 学分规则引擎、阶段 8 Vue Chat 页面与前端 SSE 解析、阶段 9 RAG 评测、问题改写之外的任何 LLM 能力（答案生成以外的引用流/多轮记忆持久化）；服务端**不保存**聊天历史，也没有新增数据库表。

## 阶段 0 结论

- 环境闸门通过（Overall status: PASS），详见 `ENVIRONMENT_REPORT.md`。
- Docker daemon 可连接（ServerVersion 29.5.3）；Compose v5.1.4；context `desktop-linux`。
- 端口 5173、8000 可用；磁盘空间满足（各盘可用 > 200 GB）。
- Git 仓库已初始化（分支 `main`），本仓库 identity 已配置，文档基线提交已完成。
- 保留 WARNING（不阻塞）：宿主机 Node/pnpm/uv 缺失（统一在容器内执行）、可选 GPU 容器验证未执行。

## 阶段 1 结论

- 输出：Docker 化的 Vue 3 + FastAPI 骨架、`.env.example`、`.gitignore`、`docker-compose.yml`、`docker-compose.gpu.yml`。
- 后端：集中式 `Settings` 校验、CORS、`GET /api/health`；阶段 1 如实返回 `degraded` 与 `documents=unavailable`、`chat=unconfigured`、`planning=unavailable`，未加载或下载任何真实模型。
- 前端：`AppLayout`（左导航 / 顶栏 / 响应式 224px→72px→抽屉）、四条路由（`/`→`/knowledge`、`/chat`、`/planning`、404）、UI_SPEC 设计 Token、`health` store 读取真实健康接口、`PageHeader` 组件。
- 三个页面仅为空壳，明确标注后续阶段实现，不显示任何虚构文档数、进度、回答或学分。
- Compose 长期服务只有 `frontend` 与 `backend`；默认不申请 GPU，`EMBEDDING_DEVICE`/`RERANK_DEVICE` 固定 `cpu`，批次 4 / 2。
- `docker-compose.gpu.yml` 只覆盖同名 `backend`（`profiles: [gpu]`、`gpus: all`、`EMBEDDING_DEVICE=cuda`、`EMBEDDING_BATCH_SIZE=8`、`RERANK_DEVICE=cuda`、`RERANK_BATCH_SIZE=4`），未创建 `backend-gpu` 与 GPU 专用 env 文件；本轮只做静态校验，未启动 `gpu` Profile。
- 验收：`docker compose config`、GPU 合并 `config`、`up --build -d`、`ps`、`/api/health`、`/knowledge`、`backend pytest`（9 passed）、`frontend pnpm test`（11 passed）、`frontend pnpm build`、`logs` 全部通过。
- 浏览器实测：`/knowledge`、`/chat`、`/planning`、未知路由（404）均无横向溢出，控制台无错误。

## 阶段 2A 结论（可复现的虚构模拟语料）

- 输出：`scripts/generate_demo_corpus.py`、`scripts/demo_corpus/`（事实模型、生成组件、路径安全策略、校验与隐私扫描）、`scripts/generator/`（固定依赖与字体）、`scripts/tests/`（72 项测试）、`demo/corpus/`（15 个固化文件）、`demo/manifest.json`、`demo/ground_truth.jsonl`。
- 固定环境：一次性镜像 `campus-rag-generator:1.0.0`（`python:3.12.7-slim-bookworm@sha256:60d9996b…8b50d` + 完全锁定依赖），未加入 `docker-compose.yml` 长期服务；生成阶段使用 `--network none`。
- 固定字体：`scripts/generator/fonts/NotoSansSC-VF.ttf`（Noto Sans SC，SIL OFL 1.1），SHA-256 `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`；`.gitattributes` 显式声明为二进制（`-text -diff !eol`），有过滤器与无过滤器的 blob 计算一致。
- 语料：恰好 15 个文件（5 PDF / 5 DOCX / 5 XLSX），每份均标注“仅供系统演示的虚构资料”；`dataset_sha256 = d4a7a44a…d0a3e`，`manifest_sha256 = 8d150940…d4bc6`，`ground_truth.jsonl` 55 条。
- 确定性：相同镜像、相同种子下两次独立生成，文件集合、逐文件字节、SHA-256、manifest 与 ground truth 全部一致（byte diff = 0）。
- 刻意冲突 4 处（稳定 `conflict_id`）：`degree_plan_total_credits`、`degree_plan_required_courses`、`course_schedule_overlap_2026_2027_1`、`credit_recognition_cap`；ground truth 覆盖版本冲突、无答案拒答、提示注入、考试日期、规则计算与学业规划，且每条来源路径都有同路径 locator。
- 培养方案正文按各版本 `required_course_codes` 渲染：2025 版不含 QM-CS303（专业必修 7 门），2026 修订版含 QM-CS303（专业必修 8 门）；QM-CS401 软件工程统一为专业选修，不再与必修列表矛盾。
- 安全性：生成器不对任何用户目录做递归删除；`--output` 仅允许仓库 `.tmp/` 子目录且非空即安全失败，`--publish` 仅允许仓库 `demo/`，发布前后各校验一次；五个 PDF 的正文、metadata 与原始字节均不含 `reportlab.com` 或任何网络域名。
- 学业规划期望值由 `demo_corpus.facts.compute_planning_result` 确定性计算，未手工填写。
- 校验命令：`python -m pytest scripts`（72 passed，`--network none`）、`docker compose run --rm --no-deps backend python -m pytest`（9 passed）、`docker compose run --rm --no-deps frontend pnpm test`（11 passed）。
- 本轮未实现用户上传、解析管线、SQLite、worker、演示 API、向量与 FTS、RAG/LLM 和前端加载按钮；语料**尚未进入知识库**，`loaded` 保持 `false`，未修改健康接口能力值。

## 阶段 2B 结论（安全上传、解析与可恢复异步初始化）

- 输出：`backend/app/constants.py`、`backend/app/models.py`、`backend/app/db.py`、`backend/app/core/`（错误码与请求上下文）、`backend/app/documents/`（上传安全、容器校验、文件名策略、三种解析器、指纹、文档服务）、`backend/app/demo/`（只读 manifest 校验与服务）、`backend/app/worker/`（进程锁与单 worker）、`backend/app/api/`（`documents.py`、`demo.py`、`deps.py`）、`backend/tests/`（112 项测试，含 `tests/integration/`）。
- 新增固定依赖：`python-multipart==0.0.20`、`pymupdf==1.28.2`、`pymupdf4llm==0.0.17`、`python-docx==1.1.2`、`openpyxl==3.1.5`、`filelock==3.16.1`（全部固定版本，构建可复现；运行时解析不访问网络、不下载模型）。
- SQLite：启用 WAL、`busy_timeout`、`foreign_keys`、短事务；表 `documents`、`document_blocks`、`document_pipeline_state`、`demo_seed_jobs`、`demo_seed_job_documents`、`demo_active_datasets`；部分唯一索引 `uq_demo_seed_jobs_single_active` 保证全局最多一个 queued/running 演示任务（不依赖进程内锁）。
- 上传安全：单文件 multipart；扩展名 + 声明 MIME + 文件头/OOXML 容器 + `[Content_Types].xml` + 真实解析格式五重校验；流式落盘并同步计算 SHA-256 与大小；服务端生成存储名；拒绝空文件、损坏文件、扩展名/MIME 伪造、加密 PDF、宏（DOCM/XLSM/VBA）、OLE 嵌入、`externalLinks`、外部关系、ZIP 炸弹、超量条目、ZIP 路径穿越；显示名阻止路径分隔符、盘符、UNC、控制字符、保留设备名、BiDi 与分隔符伪装字符（并单独检查原始 `Content-Disposition`，防止解析器静默归一化盘符/UNC）。
- 解析：PDF 用 PyMuPDF4LLM（1-based 页码 + 标题），DOCX 用 python-docx（按 `body.iterchildren()` 保序、标题路径、表格行），XLSX 用 openpyxl（`data_only=False` 不执行公式、`sheet_name`、1-based `row_start`/`row_end`、表头与完整行、空表与合并单元格）；15 份固化语料全部解析为可追溯 `DocumentBlock`。
- 文档 API：`POST /api/documents`（202 created / 202 attached / 200 existing_ready / 202 retry_started / 409 DOCUMENT_RETRY_NOT_ALLOWED）、`GET /api/documents`、`GET /api/documents/{id}`、`GET .../status`、`GET .../preview`、`DELETE /api/documents/{id}`；响应与日志均不含 `storage_path` 或宿主机路径；统一错误体 `{code, message, details, request_id}`。
- Demo API：`GET /api/demo/status`、`POST /api/demo/seed`（202 + `Location` + `Retry-After`，客户端不能提交 `target_stage`，服务端固定 `parsed`，不在请求线程内解析）、`GET /api/demo/jobs/{job_id}`。
- Worker：FastAPI lifespan 启停单 worker；SQLite 持久队列 + `lease_owner`/`lease_generation`/`lease_expires_at` 条件更新；数据卷独占 `filelock`；启动时把遗留 running 任务恢复为 queued 并从逐文档检查点继续；单文档最多尝试 3 次、失败不影响其它文件；manifest SHA-256 与流水线指纹在 claim/恢复/处理前重新核对。
- 实测：首次 seed 15 份全部 `imported`（`validated → stored → parsed`），第二次 seed 15 份全部 `skipped`（`imported=0/resumed=0/failed=0`，不重复写 block）；并发 POST 复用同一活动任务（`reused_active_job=true`）；模拟崩溃后重启 `worker_recovered jobs=1` 并完成任务。
- 验收命令：`docker compose build backend`、`docker compose up -d`、`docker compose exec backend pytest`（112 passed）、`docker run --rm --network none ... python -m pytest scripts`（72 passed）、`docker compose exec frontend pnpm test`（11 passed）、`docker compose exec frontend pnpm build`、`docker compose config`、`docker compose ps`、`Invoke-RestMethod http://localhost:8000/api/health`、`docker compose logs --no-color --tail 200`。
- **边界**：本阶段 `target_stage` 仅为 `parsed`。15 份资料**仅达到 parsed**，`loaded` 始终为 `false`，`active_dataset_version` 为 `null`，`ready_documents=0`，`retrievable=false`；**未建立向量或 FTS 索引**，**未进入可检索知识库**，未写入 active demo dataset 指针。`/api/health` 继续 `degraded`，embedding/reranker `ready=false`，`chat=unconfigured`，`planning=unavailable`。演示 job 的 `completed` 只表示达到本任务 `target_stage=parsed`。

## 阶段 5 结论（Reranker）

- 输出：`backend/app/rerank/`（`base.py` 描述符与统一接口、`fake.py` / `local.py` / `api.py` 三个 Provider、`factory.py` 工厂）、`backend/app/runtime/coordinator.py`（进程级本地模型协调器）、`backend/app/search/reranking.py`（`RerankingRetriever` 重排层）、`app/search/types.py` 的 `RerankedResult` 与 `RerankDiagnostics`；新增测试 `test_rerank_provider.py`、`test_reranking_pipeline.py`、`test_model_coordinator.py`、`test_rerank_health.py`。
- **无新增第三方依赖**：Local Reranker 复用阶段 3 已固定的可选依赖清单 `backend/requirements-embedding-local.txt`（sentence-transformers / transformers / torch），默认镜像继续保持轻量。
- **Provider 契约**：输入只有 `query` 与按稳定顺序排列的候选文本，输出必须是与输入一一对应的有限浮点分数；Provider **不得**生成或重建 `chunk_id`、引用、locator 或业务元数据，因此重排不会让分数与引用错位。
- **FakeReranker**：完全离线；分数由 `(query, candidate_text)` 的 SHA-256 派生（**不使用 `hash()`**），同一输入在同进程、跨进程与任意 `PYTHONHASHSEED` 下完全一致，逐条与批量结果一致；不访问网络、不读取模型缓存、不导入 torch。`production` / `prod` 由工厂拒绝（`RERANK_PROVIDER_FORBIDDEN`）。
- **LocalReranker**：`BAAI/bge-reranker-v2-m3`，revision 固定为 Hugging Face 快照 **`953dc6f6f85a1b2dbfca4c34a2796e7dde08d41e`**（2024-06-24，Apache-2.0，已核对官方模型 API），绝不跟随可变 `main`；构造与健康检查都不导入 torch / 不加载模型；首次真实调用才延迟导入、延迟加载；`local_files_only=true`、`trust_remote_code=false`、`cache_dir` 显式使用 `MODEL_CACHE_PATH`（`/app/data/models`，**不使用宿主机默认 Hugging Face 缓存**）、固定 `max_length=1024`、`eval()` + `torch.no_grad()`、默认 `device=cpu` / `batch_size=2`（GPU Profile 覆盖为 `cuda` / `4`）。缺依赖、缺权重、CUDA 不可用或推理 OOM 一律返回安全的 `RERANK_PROVIDER_UNAVAILABLE`，**绝不静默回退 CPU、API 或 Fake**。
- **ApiReranker**：内部约定的 `POST {RERANK_BASE_URL}/rerank`，请求 `{model, query, documents, top_n}`、响应 `{results:[{index, relevance_score}]}`；Bearer 认证与显式 `RERANK_TIMEOUT_SECONDS`；`index` 必须唯一、完整、在范围内，服务端乱序时按 `index` 正确映射回输入；`relevance_score` 必须有限；只发送 query 与候选片段，错误与日志不泄漏 API Key、Base URL、请求/响应正文或候选全文。**`loaded` 恒为 `false`**：未做连通性探测前不得仅凭配置声称远端可用。基础测试仅使用 httpx mock，不访问真实 API。
- **重排管线**：`HybridRetriever` 保持纯粹的 Dense + Keyword + RRF（阶段 4 的「不执行 Reranker」测试原样保留、未改写）；新增独立 `RerankingRetriever`：RRF 顺序 → 取最多 **`RERANK_MAX_CANDIDATES=20`** 条候选 → 打分 → 稳定排序 → 输出前 **`RERANK_TOP_K=6`** 条。空候选不调用 Provider；候选少于 6 条时只返回实际数量。排序固定为「`rerank_score` 降序 → `fused_score` 降序 → `chunk_id` 升序」，不使用 `hash()`、随机数、UUID、时间或不稳定遍历顺序。
- **非法输出与降级边界**：分数数量不一致、NaN / Infinity、非数值、API index 重复/缺失/越界、非法 JSON、非法结构一律抛出 `RERANK_RESPONSE_INVALID`（内部不变量错误，**不降级吞掉**）；只有「Provider 明确不可用 / API 超时 / 协调器忙」才安全降级为原 RRF 顺序前 6 条，且必须 `rerank_applied=false`、`rerank_score=null`、记录白名单化的稳定 `degraded_reason`，**绝不把 `fused_score` 冒充 `rerank_score`**，health 也不会因此把 Reranker 标记为 ready。
- **指纹边界**：`RerankDescriptor`（provider / model / revision / implementation_version / score_kind / max_length）生成稳定的 `reranker_fingerprint` 并进入安全诊断，但**不进入** `documents/fingerprint.py` 的 `pipeline_fingerprint`、**不增加** `DocumentPipelineState` 检查点、不触发 SQLite / Chroma / FTS 重建、不改变 active dataset、不改变 demo `loaded` 状态、不触发重新 seed（已有回归测试证明「只改 Reranker 配置不会改变文档流水线指纹」与「重排不写任何索引」）。
- **显存/内存协调**：新增进程级共享 `LocalModelCoordinator`，worker Embedding、Dense 查询 Embedding 与 Local Reranker 三者共用同一有界互斥（默认 30s 有界等待，超时抛安全错误，**不允许无限等待**）。任何时刻最多只有一个本地大模型驻留；每个使用窗口在 `finally` 中释放，异常/超时/取消路径同样释放；应用关闭时 `reranker.close()` + `coordinator.close()` 幂等释放。`close/release` 不会为了清理而导入 torch：`empty_cuda_cache` 只在 torch **已加载且确实使用 CUDA** 时才清理。并发测试证明 Embedding 与 Reranker 的最大同时驻留数为 1。
- **诊断与健康**：`RerankDiagnostics` 在阶段 4 安全统计之上增加 `rerank_input_candidates`、`reranked_candidates`、`rerank_elapsed_ms`、`rerank_applied`、`reranker_provider`、`reranker_revision`、`reranker_fingerprint`、`rerank_score_kind`、`degraded_reason`、`rrf_version`；不包含 API Key、Base URL、query 原文、chunk 正文、绝对路径或完整外部响应。`/api/health` 不再固定 `reranker.ready=false`，改为读取 Provider **真实**的 `loaded`：Fake 为 true（离线确实可用），默认 Local 在未安装依赖/未放置权重时为 false，API 在未探测时为 false；健康检查本身不加载模型、不访问网络、不下载权重。整体仍为 `degraded`，`chat=unconfigured`、`planning=unavailable`，`documents` 仍只由可检索文档决定。
- **验收**：`docker compose exec backend pytest` → **301 passed**（阶段 4 为 243）；Reranker Provider 定向离线执行 `docker run --rm --network none campus-rag-backend:0.1.0 python -m pytest tests/test_rerank_provider.py -q` → **25 passed**；生成器 `--network none` → **72 passed**；前端 `pnpm test` → **11 passed**、`pnpm build` 成功；`docker compose config --quiet`、GPU 合并 `config`（`EMBEDDING_DEVICE=cuda`、`RERANK_DEVICE=cuda`、批次 8/4、`gpus`、`profiles`）、`ps`、`/api/health`、`logs` 全部符合预期。
- **资源保护**：默认 backend 镜像**未**新增 torch / sentence-transformers（镜像内 `find_spec` 均为 `None`），镜像内**没有**模型权重、`/app/data`、`/app/models`，也**没有**产生 Hugging Face 缓存（`/root/.cache` 不存在）；本轮**未下载任何模型权重、未运行真实模型、未启动 GPU Profile**。`./data/models` 仍为空。
- **边界**：阶段 5 只实现 Reranker 与查询时重排层，不含 Chat / SSE、LLM 调用、问题改写、答案生成、引用流、学分计算、前端业务页面与阶段 9 评测；未新增规范外的公共搜索或调试 API。**代码路径与 mock 已验证，但真实权重未下载、真实 Local 模型未运行**，因此默认 Local 环境的 `reranker.ready` 仍为 `false`。

## 阶段 5 修复（本地 Reranker 兼容性与外部模型隐私边界）

阶段 5 仍为 `completed`；本小节只记录对阶段 5 的独立加固修复，**未开始阶段 6**。

- 输出：`backend/app/core/privacy.py`（外部模型隐私清洗，新增）、`backend/app/rerank/{local,api,base}.py`、`backend/app/embedding/{api,base}.py`、`backend/app/search/reranking.py`、`backend/tests/test_stage5_fixes.py`、`backend/tests/test_rerank_provider.py`（严格签名 Stub）。
- **BUG-5-01（CrossEncoder 兼容性）**：锁定的 `sentence-transformers==3.3.1` 中 `CrossEncoder.__init__` 的真实参数名是 **`cache_dir`**（已核对官方 v3.3.1 源码），而实现此前传的是 `cache_folder`，会抛 `TypeError: got an unexpected keyword argument 'cache_folder'` 并导致本地重排 100% 加载失败。已改为 `cache_dir=MODEL_CACHE_PATH`，`revision` / `local_files_only=true` / `trust_remote_code=false` / `device` / `max_length` 全部保留。**不升级依赖来迁就错误参数**；测试改用**严格复刻 3.3.1 签名的 Stub（不使用 `**kwargs`）**，任何拼错的关键字都会直接失败而不是被吞掉。
- **BUG-5-02（外部模型隐私边界）**：此前 API Reranker 与 API Embedding 会把 query / 候选文本**原样**发送给外部服务。新增确定性的 `app/core/privacy.py`：只清洗**外发副本**，绝不修改 `RetrievedChunk` / `citation` / `quote` / SQLite / Chroma / FTS。
- **清洗规则与版本**：`PRIVACY_POLICY_VERSION = "external-privacy-v1"`；覆盖带「姓名 / 学生姓名 / 真实姓名」标签的姓名 → `[REDACTED_NAME]`、带「学号 / 学生编号 / 学籍号 / 学生证号 / 个人编号 / 人员编号」标签的个人编号 → `[REDACTED_STUDENT_ID]`、邮箱 → `[REDACTED_EMAIL]`、中国大陆手机号 → `[REDACTED_PHONE]`、15/18 位身份证格式 → `[REDACTED_ID]`。完全确定性、**幂等**、离线、不调用模型；课程代码（如 `QM-CS201`）等非个人信息不会被误清洗；日志不记录清洗前内容。
- **指纹边界**：`EmbeddingDescriptor` 新增可选 `privacy_policy_version`，**只有 API Embedding** 会带上该版本，因此切换清洗策略即改变 `embedding_fingerprint` 并按既有机制触发 API 向量重建；**Local / Fake 的指纹与 `pipeline_fingerprint` 完全不变**（字段为 `None` 时不进入 `as_dict()`）。Reranker 描述符同样记录清洗版本，但其指纹**仍不进入** `pipeline_fingerprint`，不触发任何文档索引重建（已有回归测试）。
- **Top 6 硬上限**：新增 `RERANK_TOP_K_MAX = 6` 与唯一决定点 `resolve_rerank_limit()`：RRF 输入仍是最多 20 条；显式 `top_k` 优先于配置；**任何情况下输出都不得超过 6 条**；`top_k=0` 或负数稳定返回 0 条（且不调用 Provider）；调用方仍可请求少于 6 条。
- **API 配置校验**：`ApiReranker` 与 `ApiEmbeddingProvider` 的 API 模式均校验 **Base URL + model + API Key**，缺失时返回固定的安全原因（`api_rerank_not_configured` / `api_embedding_not_configured`），不泄漏任何配置值。
- **API readiness 语义**：两者统一为**证据式** readiness —— 只有一次真实请求且响应结构校验成功后才 `loaded=true`；失败或 `close()` 后恢复 `false`；健康检查本身不联网、不加载模型，仅凭配置绝不谎报。
- **计时**：`rerank_elapsed_ms` 改为**只统计 Reranker 阶段**（从调用 Provider 前开始计时），不再把 Dense / FTS / RRF 耗时算进去；Hybrid 耗时仍保留在 `RetrievalDiagnostics.elapsed_ms`（有确定性可重复测试）。
- **验收**：`docker compose exec backend pytest` → **324 passed**（修复前 301）；`docker run --rm --network none … pytest tests/test_stage5_fixes.py tests/test_rerank_provider.py -q` → **48 passed**；生成器 `--network none` → **72 passed**；前端 `pnpm test` → **11 passed**、`pnpm build` 成功；`docker compose config --quiet`、GPU 合并 `config`（仅静态）、`ps`、`/api/health`、`logs` 全部符合预期。
- **资源保护**：默认 backend 镜像仍**没有** torch / sentence-transformers，镜像内无模型权重、无 `/app/data`、无 Hugging Face 缓存；`./data/models` 仍为空；未下载任何模型、未安装重型依赖、未启动 GPU Profile。
- **边界**：**真实 Local 模型仍未下载、未运行**，默认 Local 环境 `embedding.ready=false`、`reranker.ready=false`，整体仍为 `degraded`（`chat=unconfigured`、`planning=unavailable`）。阶段 6 仍未开始。

### 阶段 5 最终边界修复（BUG-5-03 / BUG-5-04）

阶段 5 仍为 `completed`；**未开始阶段 6**。

- 输出：`backend/app/core/privacy.py`（当时策略 `external-privacy-v2`，**现为历史版本**）、`backend/app/embedding/api.py`（空输入 no-op）、`backend/tests/test_stage5_fixes.py`（新增 14 项回归）。未新增依赖、未改数据库 schema、未改 Compose 结构。
- **BUG-5-03（隐私清洗覆盖不足）**：v1 只覆盖 `标签 + 冒号 + 无空格值`，因此 `姓名 张三`、`姓名：张 三`（只遮掉「张」残留「三」）、`| 姓名 | 张三 |`、`姓名<TAB>张三`、`学号 20260001`、`| 学号 | 20260001 |`、`电话 010-12345678`、`电话：(010) 12345678` 都会把个人信息原样发给外部模型。已在**同一个共享模块**中扩展（不在两个 Provider 里复制规则）：分隔符覆盖**冒号 / 等号 / 空白 / TAB / Markdown 与表格竖线**；标签值允许**内部空格**并清洗到稳定字段边界（遇到下一个 PII 标签、竖线、换行或中文句读即停）；新增**中国大陆固定电话**（`0xx`/`0xxx` 区号，含 `(010)` 括号形式）与带标签的电话规则。课程代码（`QM-CS201`）、课程名称、学分、学期、日期、普通数字**不被误清洗**。仍保持确定性、幂等、完全离线、无 NER、无第三方服务；只清洗外发副本，原 query / candidates / SQLite / Chroma / FTS / citation / quote 零改动。
- **版本与指纹影响**：`PRIVACY_POLICY_VERSION` 由 `external-privacy-v1` 提升为 **`external-privacy-v2`**（值语义变化必须提升版本）。API Embedding descriptor 带上该版本 ⇒ `embedding_fingerprint` 改变并**按既有机制触发 API 向量重建**；Local / Fake Embedding 仍为 `None` 且**不进入** `as_dict()` ⇒ 指纹与 `pipeline_fingerprint` 逐字节不变；Reranker 描述符记录该版本但**仍不进入** `pipeline_fingerprint`，**不触发任何文档索引重建**。
- **BUG-5-04（空 Embedding 输入伪造 readiness）**：`embed_documents([])` 此前会构造 HTTP Client（无请求）并返回 `[]`，随后把 `loaded` 从 `false` 置为 `true`，属于「没有真实请求却谎报 ready」。已改为**空输入直接 no-op**：返回 `[]`、不创建 Client、不发送请求，且**既不能伪造成功、也不清除既有成功证据**；只有非空输入经过真实请求并成功校验响应结构后才 `false → true`，失败或 `close()` 后仍恢复 `false`。ApiReranker 的空候选 no-op 行为保持不变（有回归测试）。
- **验收**：`docker compose exec backend pytest` → **338 passed**（修复前 324，+14）；`docker run --rm --network none … pytest tests/test_stage5_fixes.py tests/test_rerank_provider.py` → **62 passed**；生成器 `--network none` → **72 passed**；前端 `pnpm test` → **11 passed**、`pnpm build` 成功；`docker compose config --quiet`、`ps`、`/api/health`、`logs` 全部符合预期，日志隐私泄漏扫描无命中。
- **资源保护**：默认 backend 镜像仍**没有** torch / sentence-transformers，镜像内无模型权重、无 `/app/data`、无 Hugging Face 缓存；`./data/models` 仍为空；**未下载模型、未运行真实模型、未安装重型依赖、未访问真实外部 API**。
- **边界**：默认 Local 环境仍为 `degraded`，`embedding.ready=false`、`reranker.ready=false`、`chat=unconfigured`、`planning=unavailable`。阶段 6 仍未开始。

### 阶段 5 混合字段边界修复（BUG-5-05 / external-privacy-v3）

阶段 5 仍为 `completed`；**未开始阶段 6**。

- 输出：`backend/app/core/privacy.py`（当时策略 `external-privacy-v3`，**现为历史版本**）、`backend/tests/test_stage5_fixes.py`（新增 11 项回归，移除 1 项被取代的 v2 版本断言）。未新增依赖、未改数据库 schema、未改 Compose 结构、未改动两个 API Provider 的调用点（继续共用同一个 `privacy.py`）。
- **BUG-5-05（隐私清洗误删同一行学术字段）**：v2 的字段值只把「下一个 PII 标签 / 竖线 / 换行 / 句读」当作终止边界，因此 `姓名 张三 课程编号 QM-CS201 学分 3 学期 2026-2027-1` 会把**整行**当作姓名值吞掉（输出直接变成 `姓名：[REDACTED_NAME]`），学号行同理；`姓名：张 三 课程名称：数据结构 学分：3` 还会连带删掉「课程名称」并留下孤立冒号。
- **修复方案（稳定的字段边界策略）**：新增 `_FIELD_BOUNDARY_LABELS`，把常见的普通字段名识别为边界 —— 课程编号 / 课程代码 / 课程名称 / 课程类别 / 课程性质、学分 / 学期 / 成绩 / 绩点、专业 / 年级 / 班级 / 学院 / 培养层次、日期 / 时间 / 地点 / 教室 / 校区、状态 / 类型 / 备注 / 说明；并新增 `_GENERIC_KEY_BOUNDARY`，把任意「字段名 + 冒号或等号」也视为边界。这些字段**只用于截断 PII 值，自身永不被清洗**。
- **真实长度上限**：`_VALUE` 由「无界重复」改为**双重硬上限**（单 token ≤ `_VALUE_TOKEN_MAX_CHARS`=48 字符，token 数 ≤ 1+`_VALUE_EXTRA_TOKENS`=5），并导出 `MAX_FIELD_VALUE_CHARS`=240 供测试校验，杜绝「名为有界、实为无界」。PII 值在下一个字段开始前停止，**不吞掉字段间空白**与后续字段。
- **版本与指纹影响**：`PRIVACY_POLICY_VERSION` 由 `external-privacy-v2` 提升为 **`external-privacy-v3`**（外发文本语义再次变化）。API Embedding descriptor 携带该版本 ⇒ `embedding_fingerprint` 变化并**按既有机制触发 API 向量重建**；Local / Fake Embedding 仍为 `None` 且不进入 `as_dict()` ⇒ 指纹与 `pipeline_fingerprint` 逐字节不变；Reranker 记录该版本但**仍不进入** `pipeline_fingerprint`，**不触发任何文档索引重建**。
- **兼容性**：上一轮 8 种键值格式、TAB / 表格竖线、带内部空格的姓名、固定电话、幂等性、确定性、离线与「只清洗外发副本」全部继续成立；`3d3710b` 的空 Embedding readiness 修复未被破坏（空输入仍为 no-op）。
- **验收**：`docker compose exec backend pytest` → **348 passed**（修复前 338）；生成器 `--network none` → **72 passed**；前端 `pnpm test` → **11 passed**、`pnpm build` 成功；`docker compose config --quiet`、`ps`、`/api/health`、日志隐私泄漏扫描全部符合预期。
- **资源保护**：默认 backend 镜像仍无 torch / sentence-transformers，镜像内无模型权重、无 `/app/data`、无 Hugging Face 缓存；`./data/models` 仍为空；未下载模型、未运行真实模型、未安装新依赖、未访问真实外部 API。
- **边界**：默认 Local 环境仍为 `degraded`（`embedding.ready=false`、`reranker.ready=false`、`chat=unconfigured`、`planning=unavailable`）。阶段 6 仍未开始。

### 阶段 5 Unicode 隐私格式收尾（BUG-5-06 / external-privacy-v4）

阶段 5 仍为 `completed`；**未开始阶段 6**。

- **隐私清洗策略版本状态**：`external-privacy-v1` / `v2` / `v3` 均为**历史版本**；**当前有效版本为 `external-privacy-v4`**（`PRIVACY_POLICY_VERSION`）。上文各修复小节中的 v2 / v3 均为当时的版本记录，不代表当前值。
- 输出：`backend/app/core/privacy.py`（策略 v4）、`backend/tests/test_stage5_fixes.py`（新增 8 项 Unicode 回归）。未新增依赖、未改数据库 schema、未改 Compose 结构、未改动两个 API Provider 的调用点（继续共用同一个 `privacy.py`）。
- **BUG-5-06（Unicode 横向空白 / 全角标点未覆盖）**：v3 的分隔符、字段值与电话规则只认 ASCII 空格 / TAB 与 ASCII 括号 / 连字符，因此 `姓名　张三`（U+3000 全角空格）、`姓名 张三`（U+00A0 NBSP）、`学号　20260001` 完全不生效；`电话：（010）12345678`（全角括号）、`电话：010－12345678`（全角连字符）、`电话：010–12345678`（en dash）与 `电话 010  12345678`（连续空格）也都不会被识别 —— 个人信息会原样发给外部模型。
- **修复方案**：新增 `_HSPACE_CHARS`（空格 / TAB / NBSP / Ogham 空格 / U+2000–U+200A / U+202F / U+205F / U+3000），并让**标签**（`姓…名`、`学…号`）、**键值分隔符**、**字段边界**、**`_GENERIC_KEY_BOUNDARY`** 与**值内连接符**统一使用它；`_HYPHEN_CHARS` 覆盖 ASCII 连字符 / 全角连字符 / en dash / em dash，`_OPEN_PAREN`/`_CLOSE_PAREN` 覆盖 ASCII 与全角括号，`_PHONE_GAP` 允许区号与号码之间**一个或多个横向空白或连接符**。
- **不跨行保证**：`_HSPACE_CHARS` 刻意**不含** CR、LF、VT、FF 与 U+2028 / U+2029，且字段值字符类排除 `\s`，因此 Unicode 空白匹配**绝不把下一行吞入当前字段**（有专门回归测试）。
- **版本与指纹影响**：版本提升为 **`external-privacy-v4`** ⇒ API Embedding `embedding_fingerprint` 改变（与 v1 / v2 / v3 均不同）并按既有机制**触发 API 向量重建**；Local / Fake Embedding 该字段为 `None` ⇒ 指纹与 `pipeline_fingerprint` **逐字节不变**；Reranker 仍**不进入** `pipeline_fingerprint`，**不触发任何文档索引重建**。
- **兼容性**：v2 的 8 种键值格式、v3 的混合字段边界与 `MAX_FIELD_VALUE_CHARS` 真实长度上限、`3d3710b` 的空 Embedding readiness no-op 全部无回归；确定性、幂等、离线、无 NER、无新依赖、只清洗外发副本全部继续成立。
- **验收**：`docker compose exec backend pytest` → **356 passed**（修复前 348）；生成器 `--network none` → **72 passed**；前端 `pnpm test` → **11 passed**、`pnpm build` 成功；`docker compose config --quiet`、`ps`、`/api/health`、日志隐私泄漏扫描全部符合预期。
- **资源保护**：默认 backend 镜像仍无 torch / sentence-transformers，镜像内无模型权重、无 `/app/data`、无 Hugging Face 缓存；`./data/models` 仍为空；未下载模型、未运行真实模型、未安装新依赖、未访问真实外部 API。
- **边界**：默认 Local 环境仍为 `degraded`（`embedding.ready=false`、`reranker.ready=false`、`chat=unconfigured`、`planning=unavailable`）。阶段 6 仍未开始。

## 阶段 4 结论（FTS5、混合检索与演示数据集原子激活）

- 输出：`backend/app/search/`（`schema.py` FTS5 结构、`text.py` 确定性中文规范化与安全 MATCH 构造、`fts.py` 索引写入与精确对账、`eligibility.py` 可检索资格、`hydrate.py` 候选补全、`keyword.py` / `dense.py` / `hybrid.py` 三路检索）、`backend/app/demo/activation.py`（原子激活与退役）、`backend/app/api/retrieval.py`（`/api/sources/{chunk_id}`、`/api/retrieval/options`）、`backend/app/documents/categories.py`（类别中文标签）；`document_chunks.fts_rowid`、`demo_active_dataset.active_marker`；新增测试 `test_fts_index.py`、`test_keyword_retriever.py`、`test_retrieval_hybrid.py`、`test_reconciliation.py`、`test_activation.py`、`test_sources_api.py`。
- 无新增第三方依赖：FTS5 为 SQLite 原生能力（sqlite 3.40.1），未引入外部搜索服务。
- **FTS5**：虚拟表 `chunk_fts`，`tokenize = 'unicode61 remove_diacritics 2'`；`chunk_id`/`doc_id`/`fts_fingerprint` 为 `UNINDEXED`（身份字段不被分词）；索引 `title`、`body`（原始正文）、`course_code`、`file_name`、`doc_category`、`source_type`、`source_key`、`dataset_version`、`document_version`、`effective_from`、`major`、`grade_year`、`semester`。
- **中文检索策略**：`unicode61` 把整段 CJK 当作**一个 token**（「学分认定」不会被切成「学分」「认定」），因此新增**确定性 CJK 二元组辅助列** `body_ngram`（`学分认定` → `学分 分认 认定`），查询侧使用同一套规范化逻辑（`FTS_NORMALIZATION_VERSION=1.0.0`、`FTS_NGRAM_VERSION=cjk-bigram-v1`，均进入 `fts_schema_fingerprint`）；**原始 chunk 正文不被修改**，不依赖网络或第三方在线服务。短中文词用 AND（精确）、长中文短语用 OR（召回），关键词命中即 OR；两类规则均为确定性常量。
- **MATCH 构造**：所有 token 一律引号包裹（含单 token 查询词），空查询安全返回空、超长查询拒绝（`RETRIEVAL_QUERY_INVALID`）；引号/括号/减号/星号/冒号/`AND`/`OR`/`NOT`/`NEAR` 等 FTS 语法字符只能作为普通文本，SQL 注入与语法注入均不可能。实测未加引号的 `QM-CS201` 会触发 `no such column: CS201`，因此该规则是必需的。
- **KeywordRetriever**（`keyword_top_k=12`）：SQLite FTS5 + BM25，`ORDER BY bm25 ASC, chunk_id ASC`，返回 `chunk_id`、`keyword_score(=-bm25)`、正文与完整引用元数据。
- **DenseRetriever**（`dense_top_k=12`）：`EmbeddingProvider` + Chroma，查询向量维度必须与 Collection 一致（不一致抛 `EMBEDDING_DIMENSION_MISMATCH`）；候选先过采样再交 SQLite 复核，`dense_score = 1/(1+distance)`。
- **HybridRetriever 与 RRF**：`score = Σ 1/(rrf_k + rank)`，`RRF_K=60`、`RRF_VERSION=rrf-v1`（版本化常量并进入诊断）；同一 `chunk_id` 只出现一次；排序固定为「fused_score 降序 → 最佳单路 rank → chunk_id 升序」。本阶段**不执行 Reranker**，输出即阶段 5 的候选输入。诊断只含安全统计（各路候选数、过滤器、耗时、provider/schema 版本、rrf_k、match_mode），不含密钥、绝对路径或整份正文。
- **统一可检索资格**（Dense 与 Keyword 共用同一 SQL）：upload = `completed` + `ready` + `retrievable` + 未删除 + `activation_state IS NULL`；demo 需在此基础上 `activation_state='active'` 且 `dataset_version` 等于唯一 active 指针，且该指针的 `pipeline_fingerprint` 必须等于**当前运行配置**的流水线指纹——否则整套 demo 索引视为另一条流水线，必须重建而不可复用（切换 Provider 后 Fake 索引自动不可检索）。过滤字段固定为 `major` / `grade_year` / `semester` / `doc_category`，未知字段拒绝（`RETRIEVAL_FILTER_INVALID`）。
- **三方对账与 completed**：`target_stage` 提升为 `completed`，路径为 `parsed → chunked → vector_indexed → keyword_indexed → 三方对账 → completed → demo 整体原子激活`。写 `completed` 前必须 **ID 集合**（SQLite chunk = Chroma 向量 = FTS 行）与三个计数（`expected_chunk_count` / `vector_record_count` / `fts_record_count`）全部一致；**仅计数相同但 ID 不同会判定失败**（`DOCUMENT_INDEX_FAILED`，`reason=fts_set_mismatch`）。`keyword_indexed` 的规范化写入、多余记录精确删除、ID 对账、计数与检查点在**同一个 SQLite 事务**内提交，不会出现「检查点成功但 FTS 记录不完整」。
- **差异精确修复**：缺少 FTS 记录只补缺失、多余/孤儿 FTS 行只删多余（部分唯一索引 `uq_document_chunks_fts_rowid` 兜底）、`fts_schema_fingerprint` 变化只重建受影响记录且**不重新调用 Embedding**、Chroma 正确向量继续复用；其它文档记录不受影响；不做整库清空。
- **数据集原子激活与退役**：`demo_active_dataset` 用 `active_marker` + 部分唯一索引保证**任何时刻只有一个 active 指针**；只有当前 manifest 的 15 个文档全部 `completed`、三方对账一致、无失败文档时才在**单个事务**内切换：写入/更新唯一指针，新版本 `status=ready` / `activation_state=active` / `retrievable=true`，旧版本立即 `inactive` / 不可检索。任何前置条件不满足都直接返回，旧指针不变、旧版本继续提供检索、新版本保持 `candidate`。
- **upload 独立 ready**：upload 文档不依赖 demo 整体激活，单文档达到 `completed` 并对账后即 `ready` / `retrievable=true` / `activation_state=null`。
- **公共 API**：`GET /api/sources/{chunk_id}` 只返回当前可检索 chunk，对 candidate / inactive / deleted / 未知 / 非法 ID 返回**完全一致**的 `SOURCE_NOT_FOUND`（不泄漏存在与否、路径或内部状态）；`GET /api/retrieval/options` 只从当前 ready 且 retrievable 的文档聚合，去重、稳定排序、空值不返回、无数据时为空数组，`doc_categories` 返回稳定 `value` 与中文 `label`。本阶段不新增规范外的公共调试搜索接口。
- **幂等初始化增量迁移**：`init_database` 在 `create_all` 之后对**可加列**做幂等 `ALTER TABLE ADD COLUMN`（`demo_active_dataset.active_marker`、`document_chunks.fts_rowid`）并创建索引，使沿用旧版本数据卷的实例能够平滑升级而非启动崩溃。
- **验收**：`docker compose exec backend pytest` → **243 passed**；生成器 `--network none` → **72 passed**；前端 `pnpm test` → **11 passed**、`pnpm build` 成功；`docker compose config --quiet`、`ps`、`/api/health`、`/api/demo/status` 全部符合预期。
- **隔离 Fake 验收（临时 SQLite/Chroma/uploads + `APP_ENV=test` + `EMBEDDING_PROVIDER=fake` + `--network none`）**：首次 seed `completed`、`imported=15`；15 份文档全部 `completed`，**91 个稳定 chunk = 91 条 Chroma 向量 = 91 行 FTS**，三方集合与计数完全一致；`loaded=true`、`ready_documents=15`、`active_dataset_version=2026.1`、`serving_previous_version=false`；`/api/health` 的 `documents` 能力为 `ready`（整体仍 `degraded`，`chat=unconfigured`、`planning=unavailable`）；第二次 seed `imported=resumed=failed=0`、`skipped=15`，切片与 FTS 记录数仍为 91/91，无任何重复写入。
- **默认 Local 轻量环境（项目默认数据卷）**：`EMBEDDING_PROVIDER=local` 且未安装 torch / sentence-transformers，**未下载任何模型**；`loaded=false`、`ready_documents=0`、`active_dataset_version=null`、`serving_previous_version=false`、`retrieval/options` 全为空数组、`/api/health` 的 `documents` 能力仍为 `unavailable`。阶段 3 遗留的 91 条 Fake 向量被正确识别为**指纹不匹配、不可检索的候选数据**（`documents` 中 `ready=0`、`retrievable=0`），**未被激活、未被当作 Local 向量使用、也未被删除**；切换到 Local/API Provider 后必须按新指纹重建向量与 FTS，不能复用 Fake 索引（已有回归测试覆盖）。
- **边界**：阶段 4 不含 Reranker、Chat / SSE、LLM 调用、学分规划与前端业务页面；所有测试使用 Fake Provider，不访问网络、GPU、外部 API 或真实模型。

## 阶段 3 结论（确定性语义切片与可恢复 Chroma 向量索引）

- 输出：`backend/app/embedding/`（Provider 抽象与 Fake/Local/API 实现、描述符、工厂）、`backend/app/documents/chunking/`（确定性 chunker 与稳定 chunk_id）、`backend/app/documents/metadata.py`（可选标量元数据派生）、`backend/app/vector/`（Chroma 封装 + 显式关闭遥测）、`document_chunks` 表、worker 的 `chunked` / `vector_indexed` 检查点、`backend/tests/test_chunking.py`、`test_embedding_provider.py`、`test_vector_store.py`、`test_vector_pipeline.py`、`test_vector_ownership.py`。
- 新增固定依赖：`chromadb==0.5.23`（Apache-2.0）、`numpy==2.1.3`（BSD-3-Clause）、`httpx==0.28.1`（BSD-3-Clause，OpenAI 兼容 Embedding 客户端）。
- 本地 BGE-M3 运行时依赖**不进默认镜像**，单独固定在 `backend/requirements-embedding-local.txt`（torch BSD-3-Clause / sentence-transformers Apache-2.0 / transformers、huggingface-hub Apache-2.0），需显式安装并提供权重后才可用。
- 切片：`DocumentChunker` 版本 `1.0.0`，目标 550 字 / 重叠 100 字，Unicode NFC + 固定空白折叠；优先按标题、段落、表格行、工作表、中文句读切分，最后才按安全字符边界切分；表格行原子不可拆且自动补表头；定位组 `(page_number, sheet_name, section_title)` 变化即断章，课程代码/学分/日期不会被切断。
- `chunk_id = SHA256(document_checksum + canonical_locator + chunk_index + parser_version + chunker_version)`，其中 `document_checksum = SHA256(source_type + source_key + 文件 SHA-256)`。**说明**：仅使用文件 SHA-256 会让「同一文件同时存在于 demo 与 upload」产生相同 chunk_id，与「demo / upload 即使 SHA 相同也必须完全独立」冲突并在 SQLite 主键上真实碰撞；绑定来源键后保持公式形状、确定性，并保证跨来源互不复用。公式不含时间、UUID、绝对路径或数据库自增 ID。
- Embedding：`EmbeddingProvider` 统一接口（`embed_documents` / `dimension` / `provider_name` / `model_name` / `revision` / `fingerprint` / `close|release`）。Fake 为 SHA-256 派生确定性单位向量（1024 维，离线）；Local 延迟导入 + 延迟加载 `BAAI/bge-m3`，revision 固定为 `5617a9f61b028005a4858fdac845db406aefb181`，默认 `local_files_only=true`（不隐式下载权重），`cuda` 仅由 GPU 覆盖启用且不可用时明确失败；API 走 OpenAI 兼容接口，错误与指纹均不含密钥。`APP_ENV=production` 拒绝 Fake。
- Chroma：`PersistentClient`（`CHROMA_PATH`）、Collection 固定 `campus_chunks_v1`、显式关闭遥测（`chroma_product_telemetry_impl=app.vector.telemetry.NoopTelemetry`，实测不再尝试上报）、始终显式传入向量（占位 Embedding 函数禁止隐式调用）、metadata 仅标量且无 null；启动/首次使用时校验 collection 名称、schema 版本、维度与 provider/model/revision，不一致安全失败。
- SQLite：新增 `document_chunks`（`id` = 稳定 chunk_id、`chunk_index` 唯一、`locator`/`citation` JSON、parser/chunker 版本与指纹）；`document_pipeline_state` 的分阶段指纹只在对应阶段**实际完成时**写入（此前若提前刷新会让定向重建静默失效）。
- worker：路径变为 `parsed → chunked → embedding（非检查点） → Chroma upsert → 对账 → vector_indexed`；服务端 `target_stage` 提升为 `vector_indexed`。跳过判定 = 分阶段指纹一致 **且** 切片集合/向量集合对账一致；对账不通过时把阶段下调到对应的重建起点并真正收敛（不会“报成功但索引缺失”）。
- 崩溃恢复：Chroma upsert 后、检查点前崩溃时，重启复用 `embedding_fingerprint` / `vector_schema_fingerprint` 正确的既有向量，不再调用 Embedding；只补缺失、只删多余、只重建版本不符的记录。
- 指纹定向重建：解析器/规范化变化 → 回退 `stored`（重新解析）；切片配置或 chunker 版本变化 → 回退 `parsed`（保留块，重新切片）；Embedding 身份或向量 schema 变化 → 回退 `chunked`（保留 chunk，仅重建向量）。
- 删除：`DELETE /api/documents/{id}` 同步清理该 `doc_id` 的 SQLite 切片与 Chroma 向量；upload 额外删除运行时可执行文件，demo 绝不修改只读 `/app/demo`；不提供整库清空接口。
- 实测（Chroma / demo 验收按约定使用 FakeEmbeddingProvider，容器内 `--network none`）：首次 seed `completed`、`imported=15`；15 份文档 `last_completed_stage=vector_indexed`，91 个 chunk = 91 条向量，0 个文档对账不一致；第二次 seed `skipped=15`、`imported=resumed=failed=0`，无重复记录。
- 验收命令：`docker compose build backend`、`docker compose up -d`、`docker compose exec backend pytest`（170 passed）、`docker run --rm --network none … python -m pytest scripts`（72 passed）、`docker compose exec frontend pnpm test`（11 passed）、`docker compose exec frontend pnpm build`、`docker compose config --quiet`、`docker compose ps`、`Invoke-RestMethod /api/health`、`docker compose logs --no-color --tail 200`。
- **边界**：15 份资料**仅达到 `vector_indexed`**；`loaded=false`、`ready_documents=0`、`active_dataset_version=null`、`retrievable=false`；**未建立 FTS5**、**未实现混合检索**、**未写入 active dataset 指针**、**未把文档标记为 ready**；公共文档状态继续安全投影为 `queued`。`/api/health` 继续 `degraded`（`documents=unavailable`、`chat=unconfigured`、`planning=unavailable`），`embedding.ready` 与 `reranker.ready` 均为 `false`（本地权重未加载时不谎报）。默认 Compose 仍为 `EMBEDDING_PROVIDER=local`；在未安装本地可选依赖前，容器内演示导入会在 embedding 阶段以 `EMBEDDING_PROVIDER_UNAVAILABLE` 安全失败，不会静默回退。

## 备注

- 本文件仅用于阶段状态跟踪；业务实现、构建与测试均在 Docker 容器内执行。
- 阶段 1 未实现任何 RAG、解析、检索、学分能力；阶段 2A 固化模拟语料；阶段 2B 完成上传、解析与异步初始化；阶段 3 完成切片与向量索引；阶段 4 完成 FTS5、Dense/Keyword/RRF 混合检索、`completed` 检查点、三方对账与 demo 数据集原子激活；阶段 5 完成 Reranker（fake / local / api 三条 Provider 路径）与查询时重排层。至此 15 份资料在**隔离 Fake 环境**中已进入可检索知识库（`loaded=true`），并可在其上执行 RRF → 重排 → 前 6 条引用结果。
- **默认 Local 环境仍未加载任何模型、未下载权重、未激活数据集**：`loaded=false`、`retrievable` 计数为 0、`embedding.ready=false`、`reranker.ready=false`。切换 Provider 必须按新 `pipeline_fingerprint` 重建向量与 FTS，**不得复用 Fake 索引**；Reranker 配置变化**不**影响该指纹。
- 语料生成/校验固定命令：在 `campus-rag-generator:1.0.0` 镜像内以 `--network none` 执行 `python scripts/generate_demo_corpus.py --output <dir> --seed 20260925`；固化到 `demo/` 必须显式追加 `--publish demo`。
- 阶段 6 须按 `docs/IMPLEMENTATION_PLAN.md` 与 `docs/PRODUCT_SPEC.md` 实现 SSE 问答与引用（本阶段未开始），其输入即本阶段重排后的前 4–6 条证据。
- 2026-12-11 四页 UI 优化（未提交）：导航改为路由名精确匹配（aria-current、focus-visible），首页改为「三步用途 + 两个入口 + 一行三列真实状态」，知识库 390px 统计卡 2×2、列表区头与表格容器内横向滚动，问答页消息区 clamp(200px,40vh,420px) 内部滚动使 1440×900 首屏可见输入区、≤767px 取消固定高度避免遮挡，学业规划增加任务卡与空态三步引导。验证：前端单测 40 文件/482 通过、vue-tsc、生产构建通过；隔离 E2E（stage8 8/8 + planning 3/3，含 390×844 窄屏）通过；1440/1024/390 无页面级横向溢出；截图存于 .tmp/ui/ui-20261211-1100/。未改后端、提示词、检索、SSE、评测或比赛材料。

## 2026-12-12 复核修复（打印生命周期、证据卡片 ID 与重复定位）

- 修复 `SourceEvidenceCard.vue` 用模块级计数器生成 quote id 导致同页重复的问题：改用 Vue 3.5 `useId()` 的实例唯一 ID；新增 2 个组件测试（多卡唯一、aria-controls 只关联本卡、展开互不影响）。
- 重写 `frontend/src/domain/reportPrint.ts`：字体等待 3s 上限、取消/超时后绝不补 print；`afterprint` / fallback / 异常 / 取消统一幂等清理；卸载时 `cancelActivePrint()`；连续点击复用同一任务；焦点仅在原按钮仍挂载时恢复；Promise 的 `'printed'` 仅表示已调用打印，不表示已保存 PDF。新增 8 个真实实现测试（字体 resolve/reject/永久等待、取消后不再打印、print 抛错、iframe error、afterprint 缺失、并发复用）。
- `PlanningEvidencePanel.vue` 增加 `focusNonce`，watch 同时观察 `(focusedChunkId, focusNonce)`；`PlanningView.vue` 每次点击“查看证据”自增 nonce，收起分组后再次点击仍会展开、滚动并高亮。补对应组件测试。
- `documents` 轮询补 3 个行为测试：queued + academic_ready 不轮询、混合列表只轮询真实 upload、状态变为 academic_ready 后停止并刷新权威计数；后端补 1 个测试：已关联 ready 学业集合但存在 `DocumentPipelineState` 时仍按真实流水线计为处理中（`academic_ready=false`）。
- `planning-report.spec.ts` 删除“iframe 存在才检查”的条件分支：在隔离浏览器中用 `addInitScript` 替换原生 `window.print`（记录调用并同步触发 `afterprint`），真实执行 reportPrint；断言 print 调用一次、内容含标题/固定说明/剩余学分、无新增 API 请求、无下载、iframe 已清理。
- 验证（2026-12-12，均针对当前未提交源码）：前端 `pnpm test` 43 文件 / 541 通过；`pnpm build` 通过；`git diff --check` 0（仅 CRLF 提示）；后端 `pytest tests/test_documents_api.py` 23 passed（含新增 1 项）；隔离 E2E RunId `report-closeout-20261212-2346`：stage8 8/8、planning 3/3、planning-report 3/3，共 14/14，fake Provider、空 env、独立数据目录。产物：`.tmp/e2e-plan/report-closeout-20261212-2346/test-results/report/`（HTML 20,817 B、390 HTML 21,767 B、Chromium PDF 5 页 372,580 B、桌面/390/规划截图）；PDF 第 1/5 页与 390 截图人工检查中文与分页正常。
- 未验证：浏览器原生打印对话框交互、用户实际另存路径、Safari/Firefox 打印差异、真机软键盘；Chromium `page.pdf` 仅作为排版证据，不等同原生打印验收。未操作 GitHub、未提交、未暂存；未改数据库/索引/规划计算/检索/模型/评测。
- 2026-12-12 收尾：修正 `reportPrint.ts` 顶部 Promise 契约注释（字体等待超时 reject，主动取消才 resolve `cancelled`，与实现及测试一致）；`documents.spec` 的 academic_ready 转就绪测试改为两次独立响应，断言 `processing 1→0`、`academic_ready 0→1`、处理列表清空、继续推进假计时器不再轮询；定向测试 `documents.spec.ts` + `reportPrint.spec.ts` 共 17 passed。仅重启预览前端后 `15173` 已加载当前模块（`reportPrint` 含 `activeJob`/`cancelActivePrint`，`PlanningView` 含 `focusRequest`，`SourceEvidenceCard` 含 `useId`），未改预览数据。原生打印对话框仍无法由当前工具操作，另存 PDF 需人工验收。用户已确认本机浏览器原生打印 / 另存 PDF 人工验收成功。

## 2026-12-13 LLM 故障分类与诊断计数修复

- 修复 `backend/app/llm/api.py`：复用 `app.core.http_errors.classify_http_error` / `prefixed_labels`，为 LLM 增加 `api_llm_auth_error`、`api_llm_rate_limited`、`api_llm_server_error`、`api_llm_http_error`、`api_llm_connect_error`、`api_llm_protocol_error`、`api_llm_transport_error`、`api_llm_unavailable` 分类；对外错误码仍为 `LLM_PROVIDER_UNAVAILABLE`，超时仍 `MODEL_TIMEOUT`，缺配置仍 `api_llm_not_configured`，`MODEL_RESPONSE_INVALID` 行为不变；异常链保留，不改变请求、隐私清洗、上限、ready 语义或调用次数，不重试/不降级/不关闭 TLS 校验。
- `backend/app/chat/service.py` 增加一次安全日志：只记录 `request_id`、白名单错误码与白名单 `llm_reason`（未知归 `other`），不输出异常文本/traceback/URL/Key/headers/正文；SSE 的 code/message/retryable/request_id 与 grounding reason 白名单未变。
- `backend/tests/test_llm_error_classification.py` 新增真实 Provider + `httpx.MockTransport` 覆盖 401/403、404、429、5xx、ConnectError、RemoteProtocolError、传输错误、超时、缺配置零请求、非法响应、无重试、日志脱敏与 unknown reason；修复测试中模块级 `httpx.AsyncClient` monkeypatch 递归问题。
- 诊断脚本 `llm_once_diagnose.py` 拆分 `provider_call_attempted` / `http_request_attempted`：缺配置时 HTTP 为 false，成功时两者 true，无法观测时为 null；兼容新 `api_llm_*` reason；保持 dry-run 默认、显式执行、独占空结果目录、不覆盖、不重试。对应测试 7 passed。
- 历史 `out/config-check.json` 因 PowerShell `2>&1` 混入 stderr 而非合法 JSON；保留原文件，提取唯一布尔对象生成 `out/config-check.normalized.json`（21 键、标准 JSON），并新增 notes 说明是格式整理而非重新执行配置检查。
- 验证：后端定向 `tests/test_llm_error_classification.py tests/test_llm_provider.py tests/test_chat_resilience.py` → 127 passed；扩展至 chat 契约/流程/健康、rerank provider 等 → 300 passed；诊断测试 7 passed；均在 `--network none`、源码只读、临时数据目录的一次性容器中完成。
- 未验证：真实接口失败根因仍待验证（本轮无任何真实 LLM/Rerank/Embedding 请求，未加载真实凭据，未操作现有服务、数据库或索引）。不得据此宣称真实 AI 已恢复或混合链路验收通过。
- 未提交、未推送、未暂存；前端 7 个聊天布局改动与 `frontend/e2e/chat-layout.spec.ts` 保持不变。

## 2026-12-13 连接分类与真实重排路径补测

- `backend/app/core/http_errors.py`：`classify_connect_failure` 支持 `BaseExceptionGroup` 子异常递归分类；沿用深度 8、节点上限 32 与 `id()` 环检测，只按异常类型与数字 errno 判断。所有可确定子异常一致时返回该类别；出现两个不同类别或只有未知证据时返回 `unknown`，不从异常文本猜测。
- `backend/app/chat/service.py`：重排降级日志白名单增加 `api_rerank_not_configured`；既有错误码、SSE 终止帧、重排降级与日志脱敏规则未变。
- `backend/tests/test_connect_diagnostics.py`：新增 `BaseExceptionGroup` 一致/冲突/文本不猜测用例；删除整体替换 `RerankingRetriever` 的测试替身，改为保留真实 `RerankingRetriever.search`，只替换 Hybrid 候选与 Rerank Provider / `ApiReranker._get_client`。覆盖缺配置零 HTTP、连接降级后 LLM 连接失败同一 `request_id`、无重试、SSE 原终止帧与敏感字段不泄漏。
- 验证：`--network none`、源码只读、临时数据目录的一次性容器中运行 `tests/test_connect_diagnostics.py tests/test_llm_error_classification.py tests/test_rerank_provider.py tests/test_llm_provider.py tests/test_chat_resilience.py` → **209 passed，退出码 0**；`git diff --check` 退出码 0（仅 CRLF 提示）。本轮真实 LLM / Rerank / Embedding 请求均为 0，未加载真实凭据、未操作现有服务、数据库或索引。
- 未解决：连接失败的真实根因仍未知；本轮只补测试与分类覆盖，不得据此宣称真实链路已修复。

## 2026-12-13 混合链路验收与 Rerank DNS 复核

- 20261213-2222：真实 LLM 正确回答数据结构课程为 4.0 学分，引用支持该结论，SSE 正常结束。真实 Rerank 因 DNS 解析返回 `EAI_NODATA`（errno=-5）而降级，严格混合链路验收未通过。产物：`.tmp/real-rag-hybrid/20261213-2222/`。
- 20261213-2235：同一配置下 bridge 和预览网络均解析成功。本轮未复现，历史故障根因仍未确定。产物：`.tmp/rerank-dns-diagnosis/20261213-2235/`。
- 若以后再次出现同类故障，先保留同一 request_id 的安全日志，再在失败容器中用现有探针检查解析，最后回滚。

## 2026-12-13 代码仓库评审交付核对

- README 保留团队、安装和运行说明，在首页增加评审体验路径、架构图、代码入口与依赖链接。环境变量模板标明无密钥演示方式、固定端口和容器内持久化路径。历史本机链接改用仓库相对路径。
- 本次交付前在无网络容器中复验当前源码：前端 43 文件 / 542 项通过，类型检查与生产构建通过；后端选取连接诊断、LLM/Rerank Provider、聊天契约与韧性、健康、重排流程、评测诊断、文档接口和规划共 11 个测试文件，383 项通过。仅使用公开环境模板完成 CPU/GPU Compose 静默配置校验。README 的 20 个相对链接已检查。
- 本轮验证未重新执行浏览器 E2E 或正式 9B；未调用真实 Provider。报告导出、聊天布局与单题混合链路使用各自注明的历史验收记录。
