import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { API_BASE, applicationIssues, corpusFile, expect, test } from './fixtures'
import type { PlanningResult } from '../src/api/academic'

/**
 * 学业规划页“导出核对报告”端到端验收。
 *
 * 运行前提（`scripts/run-planning-e2e.ps1`）：
 * - 唯一 Compose 项目与一次性数据目录 `.tmp/e2e-plan/<run-id>/`，默认 `./data` 不参与；
 * - Embedding / Reranker / LLM 全部 fake；
 * - 课程记录与培养方案通过真实导入接口写入，不加载 demo；
 * - 产物（HTML / PDF / 截图）写入 Playwright 输出目录下的 `report/`。
 *
 * 断言口径：
 * - 下载的 HTML 内容逐项对比本次 `/api/academic/plan` 的 JSON（数字、类别、缺失课、提醒、证据）；
 * - 导出点击后不得再出现任何 `/api/` 请求；
 * - 报告在断网（所有 http(s) 请求被中止）时仍可完整打开；
 * - 报告自身无脚本、无外链、无 localhost 依赖；
 * - 桌面 1440 与窄屏 390 均无横向溢出，并生成 Chromium 打印 PDF 样例。
 *
 * 本文件只覆盖报告导出；规划入口与引用的既有权衡见 `e2e/planning.spec.ts`。
 */
test.describe.configure({ mode: 'serial' })

const RECORD_FILE = '14-课程记录-匿名学生B.xlsx'
const RULE_FILE = '02-培养方案-计算机科学与技术-2026修订版.pdf'
const RULE_FILE_2025 = '01-培养方案-计算机科学与技术-2025版.pdf'
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const PDF_MIME = 'application/pdf'

const OUTPUT_DIR = process.env.PLAYWRIGHT_OUTPUT_DIR ?? 'test-results'
const RUN_ID =
  process.env.E2E_RUN_ID ??
  new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19)
const ARTIFACT_DIR = join(OUTPUT_DIR, 'report')
mkdirSync(ARTIFACT_DIR, { recursive: true })

function artifact(name: string): string {
  return join(ARTIFACT_DIR, `${RUN_ID}-${name}`)
}

async function importCorpus(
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

async function openPlanning(page: Page, recordSetId: string, ruleSetId: string): Promise<void> {
  await page.goto(`/planning?record_set_id=${recordSetId}&rule_set_id=${ruleSetId}`)
  await expect(page.getByRole('heading', { name: '学业规划' })).toBeVisible()
  await expect(page.locator('#ep-record-set')).toHaveValue(recordSetId)
  await expect(page.locator('#ep-rule-set')).toHaveValue(ruleSetId)
}

async function calculate(page: Page): Promise<PlanningResult> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.url().includes('/api/academic/plan') && candidate.request().method() === 'POST',
    ),
    page.getByRole('button', { name: '开始计算' }).click(),
  ])
  expect(response.status(), await response.text()).toBe(200)
  return (await response.json()) as PlanningResult
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** 报告全文不得出现替换符或常见 UTF-8 双重编码乱码片段。 */
function expectNoMojibake(text: string): void {
  expect(text).not.toContain('\uFFFD')
  for (const token of ['瀛︿', '璁＄', '绠楁', '璇剧', '鏂囦', '锛', '銆', '锟']) {
    expect(text, `报告文本出现乱码片段：${token}`).not.toContain(token)
  }
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, `报告横向溢出 ${overflow}px`).toBeLessThanOrEqual(1)
}

/** 用下载到的 HTML 新建一页，并中止所有 http(s) 请求以证明报告自包含。 */
async function openOfflineReport(page: Page, html: string) {
  const report = await page.context().newPage()
  const blocked: string[] = []
  await report.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith('http://') || url.startsWith('https://')) {
      blocked.push(url)
      return route.abort()
    }
    return route.continue()
  })
  await report.setContent(html, { waitUntil: 'load' })
  return { report, blocked }
}

test('场景1 导出报告：内容与本次规划结果一致、导出零请求、离线可打开、生成 PDF 与截图', async ({
  page,
  issues,
}) => {
  // 受控打印替身：真实 reportPrint 仍会创建 iframe、写入报告并调用 print；
  // 这里只替换原生 print 对话框，记录调用并触发 afterprint，避免无头浏览器挂起。
  await page.addInitScript(() => {
    const topWindow = window.top as unknown as {
      __epPrintCalls?: Array<{ title: string; text: string }>
    }
    topWindow.__epPrintCalls ??= []
    window.print = () => {
      topWindow.__epPrintCalls!.push({ title: document.title, text: document.body.innerText })
      window.dispatchEvent(new Event('afterprint'))
    }
  })

  const recordSetId = await importCorpus(
    page,
    '/academic/records/import',
    RECORD_FILE,
    XLSX_MIME,
  )
  const ruleSetId = await importCorpus(page, '/academic/rules/import', RULE_FILE, PDF_MIME)

  await openPlanning(page, recordSetId, ruleSetId)
  const plan = await calculate(page)

  // 证据在结果区域内按来源文件分组，默认只展开摘要，不再铺满右侧原文。
  await expect(
    page.getByRole('heading', { name: `计算依据（${plan.evidence.length} 条）` }),
  ).toBeVisible()
  const evidenceGroups = page.getByTestId('planning-evidence-group')
  await expect(evidenceGroups.first()).toBeVisible()
  await expect(evidenceGroups.first().locator('.ep-planning-evidence__file')).toHaveText(
    plan.evidence[0]!.file_name,
  )
  // 缺失课程的「查看证据」能自动展开所属分组并高亮对应卡片。
  const missingEvidence = page.locator('.ep-missing__row .ep-evidence-chip').first()
  if (await missingEvidence.count()) {
    const chunkId = await missingEvidence.getAttribute('data-chunk-id')
    await missingEvidence.click()
    await expect(
      page.locator(`.ep-evidence-card.is-focused[data-chunk-id="${chunkId}"]`),
    ).toBeVisible()
  }

  const exportButton = page.getByTestId('planning-export')
  const printButton = page.getByTestId('planning-print')
  await expect(exportButton).toBeVisible()
  await expect(exportButton).toBeEnabled()
  await expect(exportButton).toContainText('下载 HTML')
  await expect(printButton).toBeVisible()
  await expect(printButton).toBeEnabled()
  await expect(printButton).toContainText('打印 / 保存 PDF')
  await expect(page.getByTestId('planning-export-blocked')).toHaveCount(0)
  await expect(page.getByText('PDF 通过浏览器打印另存，保存位置由你选择。')).toBeVisible()
  await expect(page.getByText('下载 HTML 报告，可通过浏览器打印或另存为 PDF。')).toBeVisible()

  // 打印入口：复用同一份快照，不重算、不触发下载、不新增任何 API 请求。
  const printRequests: string[] = []
  const collectPrint = (request: { url(): string }) => {
    if (request.url().includes('/api/')) printRequests.push(request.url())
  }
  page.on('request', collectPrint)
  const printDownload = page.waitForEvent('download', { timeout: 1200 }).catch(() => null)
  await printButton.click()
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (window as unknown as { __epPrintCalls?: unknown[] }).__epPrintCalls?.length ?? 0,
      ),
    )
    .toBe(1)
  page.off('request', collectPrint)
  expect(printRequests, `打印触发了额外请求：${printRequests.join(', ')}`).toEqual([])
  expect(await printDownload, '打印入口不应直接下载文件').toBeNull()

  const printCalls = await page.evaluate(
    () =>
      (window as unknown as { __epPrintCalls?: Array<{ title: string; text: string }> })
        .__epPrintCalls ?? [],
  )
  expect(printCalls).toHaveLength(1)
  expect(printCalls[0]?.text).toContain('EduPilot RAG 学业核对报告')
  expect(printCalls[0]?.text).toContain('结果供学业核对参考。')
  expect(printCalls[0]?.text).toContain(plan.remaining_credits.toFixed(1))
  await expect(page.locator('iframe[title="学业核对报告打印视图"]')).toHaveCount(0)

  // 导出前后记录所有 API 请求：点击导出不得新增任何请求。
  const exportRequests: string[] = []
  const collect = (request: { url(): string }) => {
    if (request.url().includes('/api/')) exportRequests.push(request.url())
  }
  page.on('request', collect)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    exportButton.click(),
  ])
  await page.waitForTimeout(1500)
  page.off('request', collect)
  expect(exportRequests, `导出触发了额外请求：${exportRequests.join(', ')}`).toEqual([])

  expect(download.suggestedFilename()).toMatch(/^EduPilot-学业核对报告-\d{8}-\d{6}\.html$/)
  const htmlPath = artifact('report.html')
  await download.saveAs(htmlPath)
  const html = readFileSync(htmlPath, 'utf8')

  // 固定文案与章节编号。
  expect(html).toContain('EduPilot RAG 学业核对报告')
  expect(html).toContain('规则引擎计算')
  expect(html).toContain('结果供学业核对参考。')
  expect(html).toContain('客户端记录')
  expect(html).toContain('导出时间')
  for (const heading of ['一、结果来源', '二、学分数字', '三、类别缺口', '四、缺失必修课', '五、冲突与提醒', '六、完整计算证据']) {
    expect(html, `缺少章节：${heading}`).toContain(heading)
  }

  // 四个数字直接来自本次 API 结果。
  for (const value of [
    plan.required_credits,
    plan.completed_credits,
    plan.in_progress_credits,
    plan.remaining_credits,
  ]) {
    expect(html).toContain(value.toFixed(1))
  }
  // 全部类别缺口、缺失必修课、冲突提醒与证据。
  for (const gap of plan.category_gaps) {
    expect(html).toContain(gap.category)
  }
  for (const course of plan.missing_required_courses) {
    expect(html).toContain(course.course_code)
    expect(html).toContain(course.course_name)
  }
  const quoteCount = html.split('class="quote').length - 1
  expect(quoteCount, '报告没有完整列出全部证据').toBe(plan.evidence.length)
  expect(html).toContain('不套用聊天答案的引用预算')

  // 报告自包含：无脚本、无外链、无本地原文地址。
  expect(html).not.toContain('<script')
  expect(html).not.toContain('<link')
  expect(html).not.toContain('src="http')
  expect(html).not.toContain('@import')
  expect(html).not.toContain('localhost')
  expect(html).not.toContain('127.0.0.1')
  expectNoMojibake(html)

  // 离线打开：所有 http(s) 请求都被中止，报告仍完整。
  const { report, blocked } = await openOfflineReport(page, html)
  expect(blocked, `报告尝试访问外部资源：${blocked.join(', ')}`).toEqual([])
  await expect(
    report.getByRole('heading', { level: 1, name: 'EduPilot RAG 学业核对报告' }),
  ).toBeVisible()
  const bodyText = normalize(await report.locator('body').innerText())
  for (const course of plan.missing_required_courses) {
    expect(bodyText).toContain(normalize(course.course_name))
  }
  for (const warning of plan.conflict_warnings) {
    expect(bodyText).toContain(normalize(warning.message))
  }
  for (const evidence of plan.evidence) {
    expect(bodyText).toContain(normalize(evidence.quote).slice(0, 60))
    expect(bodyText).toContain(evidence.file_name)
  }
  expectNoMojibake(bodyText)

  await report.setViewportSize({ width: 1440, height: 900 })
  await expectNoHorizontalOverflow(report)
  await report.screenshot({ path: artifact('report-desktop.png'), fullPage: true })

  await report.setViewportSize({ width: 390, height: 844 })
  await expectNoHorizontalOverflow(report)
  await report.screenshot({ path: artifact('report-narrow.png'), fullPage: true })

  // Chromium 打印 PDF：A4，包含长中文与多页证据。
  await report.setViewportSize({ width: 1440, height: 900 })
  const pdfPath = artifact('report.pdf')
  await report.pdf({ path: pdfPath, format: 'A4', printBackground: true })
  expect(statSync(pdfPath).size, 'PDF 为空').toBeGreaterThan(20_000)
  await report.close()

  // 规划页自身也留一张结果区截图，便于人工核对入口。
  await page.getByTestId('planning-export').scrollIntoViewIfNeeded()
  await page.screenshot({ path: artifact('planning-export.png'), fullPage: true })

  expect(applicationIssues(issues)).toEqual([])
})

test('场景2 切换培养方案后禁止错档导出，且不会触发下载', async ({ page, issues }) => {
  const recordSetId = await importCorpus(
    page,
    '/academic/records/import',
    RECORD_FILE,
    XLSX_MIME,
  )
  const ruleSetId = await importCorpus(page, '/academic/rules/import', RULE_FILE, PDF_MIME)
  const otherRuleSetId = await importCorpus(
    page,
    '/academic/rules/import',
    RULE_FILE_2025,
    PDF_MIME,
  )
  expect(otherRuleSetId).not.toBe(ruleSetId)

  await openPlanning(page, recordSetId, ruleSetId)
  await calculate(page)
  const exportButton = page.getByTestId('planning-export')
  await expect(exportButton).toBeEnabled()

  await page.locator('#ep-rule-set').selectOption(otherRuleSetId)
  await expect(page.locator('#ep-rule-set')).toHaveValue(otherRuleSetId)

  await expect(exportButton).toBeDisabled()
  await expect(page.getByTestId('planning-export-blocked')).toContainText(
    '当前结果未更新，导出已禁用。',
  )

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 1500 }).catch(() => null),
    exportButton.click({ force: true }),
  ])
  expect(download, '选择与结果不一致时仍触发了下载').toBeNull()

  expect(applicationIssues(issues)).toEqual([])
})

test.describe('窄屏 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('场景3 窄屏：导出入口可见可点、报告无横向溢出且无乱码', async ({ page, issues }) => {
    const recordSetId = await importCorpus(
      page,
      '/academic/records/import',
      RECORD_FILE,
      XLSX_MIME,
    )
    const ruleSetId = await importCorpus(page, '/academic/rules/import', RULE_FILE, PDF_MIME)

    await openPlanning(page, recordSetId, ruleSetId)
    const plan = await calculate(page)

    const exportButton = page.getByTestId('planning-export')
    await exportButton.scrollIntoViewIfNeeded()
    await expect(exportButton).toBeVisible()
    await expect(exportButton).toBeInViewport()
    await expect(exportButton).toBeEnabled()
    await expectNoHorizontalOverflow(page)

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      exportButton.click(),
    ])
    const htmlPath = artifact('report-390.html')
    await download.saveAs(htmlPath)
    const html = readFileSync(htmlPath, 'utf8')
    expectNoMojibake(html)

    const { report } = await openOfflineReport(page, html)
    await expect(report.getByRole('heading', { level: 1 })).toBeVisible()
    await expectNoHorizontalOverflow(report)
    const bodyText = normalize(await report.locator('body').innerText())
    expect(bodyText).toContain(plan.required_credits.toFixed(1))
    for (const evidence of plan.evidence) {
      expect(bodyText).toContain(evidence.file_name)
    }
    await report.screenshot({ path: artifact('report-390.png'), fullPage: true })
    await report.close()

    expect(applicationIssues(issues)).toEqual([])
  })
})
