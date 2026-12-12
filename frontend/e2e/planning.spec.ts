import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { API_BASE, applicationIssues, corpusFile, expect, test } from './fixtures'

/**
 * 阶段 11（第一项国赛优化）端到端场景：聊天页的“显式调用确定性学业规划”。
 *
 * 运行前提（`scripts/run-planning-e2e.ps1`）：
 * - 唯一 Compose 项目、一次性数据目录 `.tmp/e2e-plan/<run-id>/`，默认 `./data` 不参与；
 * - Embedding / Reranker / LLM 全部 fake，不访问任何真实模型；
 * - 浏览器里的应用始终指向主 backend；`backend-nollm` 是同镜像、LLM 未配置的第二个实例，
 *   仅由测试进程的 `request` 上下文访问，用来验证“LLM 未配置时普通问答不可用、规划仍可用”。
 *
 * 断言口径（与代码一致，不在报告里夸大）：
 * - 导入的是仓库 `demo/corpus` 里的真实文件：课程记录 `.xlsx`、培养方案 `.pdf`；
 * - 聊天答案里的四个数字，逐项对比的是 `/api/academic/plan` 的 JSON 返回值（不是规划页卡片）；
 * - 场景 1 会遍历回答中**全部不同的引用编号**（正文 [n] 标记可以重复），逐条打开证据卡与原文抽屉；
 * - 场景 3 只验证窄屏 390×844 下入口、选择、计算、回答与“完整规划”链接可见可点且无横向溢出。
 *
 * 本文件只覆盖 UI_SPEC 7.1/6.3 新增入口的端到端行为；按钮门控的更多分支（未选齐、
 * 计算中禁用、普通问答不受影响）由 `ChatView.spec.ts` 的单元测试覆盖。
 */
test.describe.configure({ mode: 'serial' })

const RECORD_FILE = '14-课程记录-匿名学生B.xlsx'
const RULE_FILE = '02-培养方案-计算机科学与技术-2026修订版.pdf'
// 场景 1 的普通问答态前置：一份与学业导入无关的虚构课程大纲，仅用于让知识库出现可检索文档。
const OUTLINE_FILE = '03-课程大纲-QM-CS201-数据结构.docx'
const NOLLM_API = process.env.E2E_NOLLM_API_BASE ?? 'http://backend-nollm:8000/api'

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const PDF_MIME = 'application/pdf'
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const PLANNING_QUESTION = '请根据我选择的课程记录和培养方案，计算学分缺口，并给出每一条结论的依据。'

interface PlanPayload {
  required_credits: number
  completed_credits: number
  in_progress_credits: number
  remaining_credits: number
}

/** 通过学业规划页的真实 UI 导入一份课程记录或培养规则，返回服务端 ID。 */
async function importThroughPlanningPage(
  page: Page,
  options: { trigger: string; label: RegExp; endpoint: string; file: string },
): Promise<string> {
  await page.getByRole('button', { name: options.trigger }).click()
  await page.getByLabel(options.label).setInputFiles(corpusFile(options.file))
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.url().includes(options.endpoint) && candidate.request().method() === 'POST',
    ),
    page.getByRole('button', { name: '开始导入' }).click(),
  ])
  expect(response.status(), await response.text()).toBe(200)
  await expect(page.getByRole('button', { name: '开始导入' })).toBeHidden()
  return ((await response.json()) as { id: string }).id
}

/** 直接用测试进程的 request 上下文导入（窄屏场景只关心里程碑 UI，不重复测导入弹窗）。 */
async function importThroughApi(
  page: Page,
  endpoint: string,
  file: string,
  mimeType: string,
): Promise<string> {
  const response = await page.request.post(`${API_BASE}${endpoint}`, {
    multipart: { file: { name: file, mimeType, buffer: readFileSync(corpusFile(file)) } },
  })
  expect(response.status(), await response.text()).toBe(200)
  return ((await response.json()) as { id: string }).id
}

/**
 * 场景1 的正常问答态前置：自己上传一份虚构普通课程大纲（与学业导入无关），
 * 轮询真实文档状态至可检索，并核验健康接口的 chat 能力，不依赖 stage8 或 demo seed。
 */
async function ensureChatReady(page: Page): Promise<void> {
  const upload = await page.request.post(`${API_BASE}/documents`, {
    multipart: {
      file: {
        name: OUTLINE_FILE,
        mimeType: DOCX_MIME,
        buffer: readFileSync(corpusFile(OUTLINE_FILE)),
      },
    },
  })
  expect([200, 202], await upload.text()).toContain(upload.status())
  const { document_id: documentId } = (await upload.json()) as { document_id: string }
  expect(documentId).toBeTruthy()

  await expect
    .poll(
      async () => {
        const response = await page.request.get(`${API_BASE}/documents/${documentId}/status`)
        if (!response.ok()) {
          return `http-${response.status()}`
        }
        const status = (await response.json()) as { status: string; retrievable: boolean }
        return `${status.status}:${String(status.retrievable)}`
      },
      { timeout: 120_000, message: '课程大纲上传后未在时限内变为可检索' },
    )
    .toBe('ready:true')

  const health = await page.request.get(`${API_BASE}/health`)
  expect(health.status(), await health.text()).toBe(200)
  const payload = (await health.json()) as { capabilities: { chat: string } }
  expect(payload.capabilities.chat, '健康接口未报告 chat 可用').toBe('ready')
}

/** 页面根元素不得出现横向溢出（允许 1px 的亚像素舍入）；溢出的元素会打印到测试日志。 */
async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const report = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth
    const overflow = document.documentElement.scrollWidth - viewport
    const offenders =
      overflow <= 1
        ? []
        : [...document.querySelectorAll('body *')]
            .map((element) => ({ element, rect: element.getBoundingClientRect() }))
            .filter(({ rect }) => rect.width > 0 && (rect.right > viewport + 1 || rect.left < -1))
            .slice(0, 10)
            .map(({ element, rect }) => {
              const classes = String(element.className).split(' ').filter(Boolean).slice(0, 2)
              return `${element.tagName.toLowerCase()}.${classes.join('.')} left=${Math.round(rect.left)} right=${Math.round(rect.right)} width=${Math.round(rect.width)}`
            })
    return { overflow, offenders }
  })
  if (report.overflow > 1) {
    console.log(`OVERFLOW_DIAG ${JSON.stringify(report)}`)
  }
  expect(report.overflow, `页面横向溢出 ${report.overflow}px`).toBeLessThanOrEqual(1)
}

/**
 * 输入区可操作性：不仅“可见”，还要完整落在当前视口内，
 * 且发送按钮中心点的命中元素确实属于输入区（未被其它层遮挡）。
 */
async function expectComposerReachable(page: Page): Promise<void> {
  const viewport = page.viewportSize()
  expect(viewport).not.toBeNull()
  const composer = await page.locator('.ep-chat__composer').boundingBox()
  const send = await page.locator('.ep-chat__composer .el-button--primary').boundingBox()
  expect(composer).not.toBeNull()
  expect(send).not.toBeNull()
  expect(composer!.y + composer!.height, '输入框下沿超出视口').toBeLessThanOrEqual(viewport!.height + 1)
  expect(send!.y + send!.height, '发送按钮下沿超出视口').toBeLessThanOrEqual(viewport!.height + 1)
  const hit = await page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y)
      return el ? Boolean(el.closest('.ep-chat__composer')) : false
    },
    { x: send!.x + send!.width / 2, y: send!.y + send!.height / 2 },
  )
  expect(hit, '发送按钮被其它元素遮挡').toBe(true)
}

test('场景1 聊天页显式规划：四数字与 /api/academic/plan 一致、全部引用可打开、跳转保留同一组 ID', async ({
  page,
  issues,
}) => {
  await page.goto('/planning')
  await expect(page.getByRole('heading', { name: '学业规划' })).toBeVisible()

  const recordSetId = await importThroughPlanningPage(page, {
    trigger: '导入课程记录',
    label: /选择要导入的课程记录文件/,
    endpoint: '/api/academic/records/import',
    file: RECORD_FILE,
  })
  const ruleSetId = await importThroughPlanningPage(page, {
    trigger: '导入培养规则',
    label: /选择要导入的培养方案规则文件/,
    endpoint: '/api/academic/rules/import',
    file: RULE_FILE,
  })

  // 基准：直接调用规划接口，聊天答案的四个数字必须与之逐项一致
  const planResponse = await page.request.post(`${API_BASE}/academic/plan`, {
    data: { record_set_id: recordSetId, rule_set_id: ruleSetId },
  })
  expect(planResponse.status()).toBe(200)
  const plan = (await planResponse.json()) as PlanPayload

  // 普通问答态的前置条件由本场景自己准备：仅 academic 导入不会产生可检索文档。
  await ensureChatReady(page)

  await page.goto('/chat')
  const planning = page.getByTestId('chat-planning')
  await expect(planning).toBeVisible()

  // 入口默认收起：展开后才加载档案选项
  await page.getByTestId('chat-planning-toggle').click()
  await page.locator('#ep-record-set').selectOption(recordSetId)
  await page.locator('#ep-rule-set').selectOption(ruleSetId)
  const calculate = page.getByTestId('chat-planning-calculate')
  await expect(calculate).toBeEnabled()
  await calculate.click()

  // 规划答案：来源徽标 + 四个数字（对比 /api/academic/plan 的 JSON）
  const badge = page.locator('[data-answer-source="planning"]')
  await expect(badge).toHaveText('规则引擎计算', { timeout: 60_000 })
  const answer = page.locator('.ep-msg').filter({ has: badge })
  await expect(answer).toHaveCount(1)
  await expect(answer).toContainText(`毕业要求 ${plan.required_credits.toFixed(1)} 学分`)
  await expect(answer).toContainText(`已获得 ${plan.completed_credits.toFixed(1)} 学分`)
  await expect(answer).toContainText(`在修 ${plan.in_progress_credits.toFixed(1)} 学分`)
  await expect(answer).toContainText(`剩余 ${plan.remaining_credits.toFixed(1)} 学分`)

  // 引用 → 证据卡 → 真实原文：遍历回答中**全部不同的引用编号**，逐条验证。
  // 正文里的 [n] 标记允许重复（同一份证据支撑多行结论），证据卡按唯一编号去重。
  const citationButtons = answer.getByRole('button', { name: /^查看引用 \d+$/ })
  const markerCount = await citationButtons.count()
  expect(markerCount, '规划答案应至少包含一条引用').toBeGreaterThan(0)

  const indexes = new Set<number>()
  for (let position = 0; position < markerCount; position += 1) {
    const label = (await citationButtons.nth(position).getAttribute('aria-label')) ?? ''
    const match = label.match(/\d+$/)
    expect(match, `引用按钮缺少有效编号：${label}`).not.toBeNull()
    indexes.add(Number((match as RegExpMatchArray)[0]))
  }
  const uniqueIndexes = [...indexes].sort((left, right) => left - right)
  expect(uniqueIndexes.length).toBeGreaterThan(0)
  await expect(page.locator('.ep-evidence-card')).toHaveCount(uniqueIndexes.length)

  for (const index of uniqueIndexes) {
    const citation = answer
      .getByRole('button', { name: `查看引用 ${index}`, exact: true })
      .first()

    await citation.click()
    const selectedCard = page.locator('.ep-evidence-card.is-selected')
    await expect(selectedCard).toHaveCount(1)
    await expect(selectedCard.locator('.ep-evidence-card__index')).toHaveText(`[${index}]`)
    await expect(selectedCard).toHaveAttribute('data-chunk-id', /\S+/)
    const cardFile = (await selectedCard.locator('.ep-evidence-card__file').textContent())?.trim()
    expect(cardFile).toBeTruthy()

    await selectedCard.getByRole('button', { name: '查看原文' }).click()
    const drawerFile = page.locator('.ep-source__file')
    await expect(drawerFile).toBeVisible({ timeout: 30_000 })
    await expect(drawerFile).toHaveText(cardFile ?? '')
    await expect(page.locator('.ep-source__locator .el-tag').first()).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(drawerFile).toBeHidden()
  }

  // 前往完整学业规划：链接携带本次计算的两个 ID，落地页恢复同一组选择
  await expectComposerReachable(page)
  const link = page.getByTestId('chat-plan-answer-link').getByRole('link')
  await expect(link).toHaveAttribute('href', new RegExp(`record_set_id=${recordSetId}`))
  await expect(link).toHaveAttribute('href', new RegExp(`rule_set_id=${ruleSetId}`))
  await link.click()
  await expect(page).toHaveURL(new RegExp(`/planning\\?record_set_id=${recordSetId}`))
  await expect(page.locator('#ep-record-set')).toHaveValue(recordSetId)
  await expect(page.locator('#ep-rule-set')).toHaveValue(ruleSetId)

  expect(applicationIssues(issues)).toEqual([])
})

test('场景2 LLM 未配置：普通问答 503，规划分支仍可用', async ({ request }) => {
  const recordImport = await request.post(`${NOLLM_API}/academic/records/import`, {
    multipart: {
      file: { name: RECORD_FILE, mimeType: XLSX_MIME, buffer: readFileSync(corpusFile(RECORD_FILE)) },
    },
  })
  expect(recordImport.status(), await recordImport.text()).toBe(200)
  const recordSetId = ((await recordImport.json()) as { id: string }).id

  const ruleImport = await request.post(`${NOLLM_API}/academic/rules/import`, {
    multipart: {
      file: { name: RULE_FILE, mimeType: PDF_MIME, buffer: readFileSync(corpusFile(RULE_FILE)) },
    },
  })
  expect(ruleImport.status(), await ruleImport.text()).toBe(200)
  const ruleSetId = ((await ruleImport.json()) as { id: string }).id

  // 普通问答：LLM 未配置，开流前即 503
  const rag = await request.post(`${NOLLM_API}/chat/stream`, {
    data: {
      messages: [{ role: 'user', content: '课程代码 QM-CS201 的学分是多少？' }],
    },
  })
  expect(rag.status()).toBe(503)
  const ragBody = (await rag.json()) as { code: string }
  expect(ragBody.code).toBe('LLM_PROVIDER_UNAVAILABLE')

  // 规划分支在 LLM 检查之前分流：同一实例、同一数据，仍然成功
  const planning = await request.post(`${NOLLM_API}/chat/stream`, {
    data: {
      mode: 'planning',
      academic: { record_set_id: recordSetId, rule_set_id: ruleSetId },
      messages: [{ role: 'user', content: PLANNING_QUESTION }],
    },
  })
  expect(planning.status()).toBe(200)
  expect(planning.headers()['content-type']).toContain('text/event-stream')
  const sse = await planning.text()
  expect(sse).toContain('"answer_source":"planning"')
  expect(sse).toContain('event: citation')
  expect(sse).toContain('毕业要求')
})

test.describe('窄屏 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('场景3 窄屏：选择器、计算按钮、回答与“完整规划”链接可见可点且无横向溢出', async ({
    page,
    issues,
  }) => {
    const recordSetId = await importThroughApi(
      page,
      '/academic/records/import',
      RECORD_FILE,
      XLSX_MIME,
    )
    const ruleSetId = await importThroughApi(page, '/academic/rules/import', RULE_FILE, PDF_MIME)

    await page.goto('/chat')
    await expect(page.getByTestId('chat-planning')).toBeVisible()
    await expectNoHorizontalOverflow(page)

    await page.getByTestId('chat-planning-toggle').click()
    const recordSelect = page.locator('#ep-record-set')
    const ruleSelect = page.locator('#ep-rule-set')
    await expect(recordSelect).toBeVisible()
    await expect(ruleSelect).toBeVisible()
    await recordSelect.selectOption(recordSetId)
    await ruleSelect.selectOption(ruleSetId)
    await expect(recordSelect).toHaveValue(recordSetId)

    const calculate = page.getByTestId('chat-planning-calculate')
    await calculate.scrollIntoViewIfNeeded()
    await expect(calculate).toBeVisible()
    await expect(calculate).toBeInViewport()
    await expect(calculate).toBeEnabled()
    await expectNoHorizontalOverflow(page)

    await calculate.click()
    const badge = page.locator('[data-answer-source="planning"]')
    await expect(badge).toHaveText('规则引擎计算', { timeout: 60_000 })
    const answer = page.locator('.ep-msg').filter({ has: badge })
    await expect(answer).toBeVisible()
    await expect(answer).toContainText('毕业要求')
    // 窄屏下规划答案可能比一屏还高：先确认能滚动到回答顶部（徽标所在处），不要求自动停在顶部。
    await badge.evaluate((element) => element.scrollIntoView({ block: 'start', behavior: 'instant' }))
    await expect(badge).toBeInViewport()
    await expectNoHorizontalOverflow(page)

    const link = page.getByTestId('chat-plan-answer-link').getByRole('link')
    await link.scrollIntoViewIfNeeded()
    await expect(link).toBeVisible()
    await expect(link).toBeInViewport()
    await expectNoHorizontalOverflow(page)

    await link.click()
    await expect(page).toHaveURL(new RegExp(`record_set_id=${recordSetId}`))
    await expect(page.getByRole('heading', { name: '学业规划' })).toBeVisible()
    await expectNoHorizontalOverflow(page)

    expect(applicationIssues(issues)).toEqual([])
  })
})
