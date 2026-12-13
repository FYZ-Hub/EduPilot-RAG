import type { APIRequestContext, Page } from '@playwright/test'

import { API_BASE, expect, test } from './fixtures'

/**
 * 聊天阅读区布局验收（真实浏览器 + 真实 backend + 隔离数据）。
 *
 * 只使用真实接口与真实 CSS 布局：
 * - 先独立 seed 演示语料，不依赖 stage8 恰好先执行；
 * - 以真实问答产生「正常回答态」，再测量 .ep-chat__scroll 的可见高度；
 * - 所有尺寸断言基于 boundingBox/clientHeight，不用 scrollHeight 冒充。
 */

async function ensureCorpus(request: APIRequestContext): Promise<void> {
  const seed = await request.post(`${API_BASE}/demo/seed`)
  expect([200, 202]).toContain(seed.status())
  const payload = (await seed.json()) as { job_id: string }
  await expect
    .poll(
      async () => {
        const response = await request.get(`${API_BASE}/demo/jobs/${payload.job_id}`)
        const job = (await response.json()) as { status: string }
        return job.status
      },
      { timeout: 280_000 },
    )
    .toMatch(/^completed/)
}

interface ChatMetrics {
  scrollHeight: number
  scrollVisible: number
  composerHeight: number
  toolsHeight: number
  sendVisible: boolean
  sendHit: boolean
  sendWidth: number
  answerInScroll: boolean
  documentHeight: number
  viewportHeight: number
  overflowX: number
}

async function measure(page: Page): Promise<ChatMetrics> {
  return page.evaluate(() => {
    const scroll = document.querySelector<HTMLElement>('.ep-chat__scroll')
    const composer = document.querySelector<HTMLElement>('.ep-chat__composer')
    const tools = document.querySelector<HTMLElement>('.ep-chat__tools')
    const send = document.querySelector<HTMLElement>('.ep-composer__action')
    if (!scroll || !composer || !tools || !send) {
      throw new Error('聊天布局节点缺失')
    }
    const sendBox = send.getBoundingClientRect()
    const centerX = sendBox.left + sendBox.width / 2
    const centerY = sendBox.top + sendBox.height / 2
    const hit = document.elementFromPoint(centerX, centerY)
    const answer = [...document.querySelectorAll<HTMLElement>('.ep-msg--assistant')].at(-1)
    const scrollBox = scroll.getBoundingClientRect()
    const answerBox = answer?.getBoundingClientRect()
    return {
      scrollHeight: scrollBox.height,
      scrollVisible: scroll.clientHeight,
      composerHeight: composer.getBoundingClientRect().height,
      toolsHeight: tools.getBoundingClientRect().height,
      sendVisible: sendBox.width > 0 && sendBox.height > 0 && sendBox.bottom <= window.innerHeight + 1,
      sendHit: hit === send || send.contains(hit),
      sendWidth: sendBox.width,
      answerInScroll: !!answerBox && answerBox.top < scrollBox.bottom && answerBox.bottom > scrollBox.top,
      documentHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })
}

test('桌面阅读区达到目标高度，输入区紧凑且首屏可达', async ({ page }) => {
  await ensureCorpus(page.request)
  await page.goto('/chat')
  await expect(page.getByLabel('输入问题')).toBeEnabled()

  // 默认工具区收起，产生一次真实回答
  const scope = page.locator('details.ep-scope')
  await expect(scope).not.toHaveAttribute('open', '')
  await expect(page.getByTestId('chat-planning-toggle')).toHaveAttribute('aria-expanded', 'false')

  await page.getByLabel('输入问题').fill('课程代码 QM-CS201 的学分是多少？')
  await page.getByRole('button', { name: '发送' }).click()
  await expect(page.getByRole('button', { name: '复制回答' })).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.ep-msg--assistant').last()).toContainText('学分')

  const report: Record<string, ChatMetrics> = {}
  const cases: Array<[string, number, number, number]> = [
    ['1440x900', 1440, 900, 360],
    ['1417x836', 1417, 836, 320],
    ['1280x720', 1280, 720, 240],
  ]

  for (const [name, width, height, minimum] of cases) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(150)
    const metrics = await measure(page)
    report[name] = metrics
    expect(metrics.scrollVisible, `${name} 消息阅读区高度：${JSON.stringify(metrics)}`).toBeGreaterThanOrEqual(minimum)
    expect(metrics.composerHeight, `${name} 输入区过高`).toBeGreaterThanOrEqual(130)
    expect(metrics.composerHeight, `${name} 输入区过低`).toBeLessThanOrEqual(175)
    expect(metrics.sendVisible, `${name} 发送按钮不在首屏`).toBe(true)
    expect(metrics.sendHit, `${name} 发送按钮中心被遮挡`).toBe(true)
    expect(metrics.answerInScroll, `${name} 回答未出现在阅读区内`).toBe(true)
    expect(metrics.overflowX, `${name} 存在横向溢出`).toBeLessThanOrEqual(1)
    expect(metrics.documentHeight, `${name} 页面高度超过视口`).toBeLessThanOrEqual(metrics.viewportHeight + 1)
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({ path: test.info().outputPath('chat-layout-1440.png'), fullPage: true })

  // 工具区展开后仍然保留可读的消息区，而不是压成一条缝
  await page.locator('details.ep-scope summary').click()
  await expect(page.getByLabel('文档类型')).toBeVisible()
  await page.getByTestId('chat-planning-toggle').click()
  await expect(page.getByTestId('chat-planning-toggle')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#chat-planning-body')).toBeVisible()
  const expanded = await measure(page)
  expect(expanded.scrollVisible, `工具展开后消息区：${JSON.stringify(expanded)}`).toBeGreaterThanOrEqual(120)
  await page.screenshot({ path: test.info().outputPath('chat-layout-tools-expanded.png'), fullPage: true })

  // 收起规划面板：保留入口与已加载选项状态，不触发计算
  await page.getByTestId('chat-planning-toggle').click()
  await expect(page.getByTestId('chat-planning-toggle')).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#chat-planning-body')).toBeHidden()

  await test.info().attach('layout-metrics', {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  })
})

test('1024 与 390 宽度下工具、消息和输入区可用且无横向溢出', async ({ page }) => {
  await ensureCorpus(page.request)
  await page.goto('/chat')
  await expect(page.getByLabel('输入问题')).toBeEnabled()
  await page.getByLabel('输入问题').fill('课程代码 QM-CS201 的学分是多少？')
  await page.getByRole('button', { name: '发送' }).click()
  await expect(page.getByRole('button', { name: '复制回答' })).toBeVisible({ timeout: 60_000 })

  for (const [name, width, height] of [
    ['1024x768', 1024, 768],
    ['390x844', 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(150)
    const metrics = await measure(page)
    expect(metrics.overflowX, `${name} 存在横向溢出：${JSON.stringify(metrics)}`).toBeLessThanOrEqual(1)
    expect(metrics.scrollVisible, `${name} 消息区不可见`).toBeGreaterThan(0)
    expect(metrics.sendWidth, `${name} 发送按钮不可见`).toBeGreaterThan(0)
    expect(metrics.answerInScroll, `${name} 回答未出现在阅读区内`).toBe(true)
    if (width > 390) {
      expect(metrics.sendVisible, `${name} 发送按钮不可达`).toBe(true)
      expect(metrics.sendHit, `${name} 发送按钮被遮挡`).toBe(true)
    }
    await page.screenshot({ path: test.info().outputPath(`chat-layout-${name}.png`), fullPage: true })
  }

  // 390 下滚到页面底部，底部导航不得覆盖输入区
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(150)
  const overlap = await page.evaluate(() => {
    const composer = document.querySelector<HTMLElement>('.ep-chat__composer')
    const nav = document.querySelector<HTMLElement>('.ep-bottom-nav')
    if (!composer || !nav) return 0
    const composerBox = composer.getBoundingClientRect()
    const navBox = nav.getBoundingClientRect()
    return Math.max(0, composerBox.bottom - navBox.top)
  })
  expect(overlap).toBe(0)
  await page.screenshot({ path: test.info().outputPath('chat-layout-390x844-bottom.png'), fullPage: false })
})
