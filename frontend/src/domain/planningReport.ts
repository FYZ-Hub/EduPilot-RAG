/**
 * 学业核对报告快照与 HTML 生成（纯逻辑，无网络、无 DOM 依赖）。
 *
 * 职责边界：
 * - 快照在「成功响应被接受」的那一刻由 store 显式创建，包含本次 ``PlanningResult`` 的独立副本
 *   与两个来源档案的元信息副本；此后 options 刷新、选择变化都不改写它；
 * - 报告只消费快照里的数据：四个学分、类别缺口、缺失课程、提醒、全部证据，
 *   **不重算、不补齐、不推断毕业结论**；
 * - HTML 全部内嵌样式、无脚本、无外部资源，所有动态文本一律转义。
 */

import { formatCredit } from '@/domain/academic'
import type {
  CategoryGap,
  ConflictWarning,
  MissingRequiredCourse,
  PlanningEvidence,
  PlanningResult,
  RecordSetOption,
  RuleSetOption,
} from '@/api/academic'

/** 报告快照：一次成功计算的完整归属信息（均为当时副本）。 */
export interface PlanningReportSnapshot {
  result: PlanningResult
  record: RecordSetOption
  rule: RuleSetOption
  /** 客户端收到成功响应的时间（ISO 8601）；不是服务器计算时间。 */
  receivedAt: string
}

/** 报告缺失的元信息（用于门控提示，不参与渲染）。 */
export type ReportSnapshotIssue = 'missing-record' | 'missing-rule'

/**
 * 创建快照：任一来源元信息缺失时返回 ``null``（导出不可用），
 * 计算与结果展示不受影响。
 */
export function createPlanningReportSnapshot(
  result: PlanningResult,
  record: RecordSetOption | null | undefined,
  rule: RuleSetOption | null | undefined,
  receivedAt: string,
): PlanningReportSnapshot | null {
  if (!record || !rule) {
    return null
  }
  return {
    result: copyPlanningResult(result),
    record: copyRecordSet(record),
    rule: copyRuleSet(rule),
    receivedAt,
  }
}

/** ``PlanningResult`` 的显式深拷贝，避免 Vue 响应式代理与后续对象修改串入快照。 */
export function copyPlanningResult(result: PlanningResult): PlanningResult {
  return {
    required_credits: result.required_credits,
    completed_credits: result.completed_credits,
    in_progress_credits: result.in_progress_credits,
    remaining_credits: result.remaining_credits,
    missing_required_courses: result.missing_required_courses.map(copyMissingCourse),
    category_gaps: result.category_gaps.map(copyCategoryGap),
    conflict_warnings: result.conflict_warnings.map(copyWarning),
    evidence: result.evidence.map(copyEvidence),
  }
}

function copyRecordSet(item: RecordSetOption): RecordSetOption {
  return {
    id: item.id,
    name: item.name,
    source_doc_id: item.source_doc_id,
    status: item.status,
    updated_at: item.updated_at,
  }
}

function copyRuleSet(item: RuleSetOption): RuleSetOption {
  return {
    id: item.id,
    name: item.name,
    major: item.major,
    admission_year: item.admission_year,
    rule_version: item.rule_version,
    effective_from: item.effective_from,
    source_doc_id: item.source_doc_id,
    status: item.status,
  }
}

/**
 * 在发请求**之前**调用：把 options 里的对象引用立刻复制成独立元信息。
 * 请求期间 options 刷新或对象被原地修改时，本次结果仍归属于发起请求时的名称与版本。
 */
export function captureRecordSetOption(
  item: RecordSetOption | null | undefined,
): RecordSetOption | null {
  return item ? copyRecordSet(item) : null
}

/** 同 ``captureRecordSetOption``，用于培养方案元信息。 */
export function captureRuleSetOption(
  item: RuleSetOption | null | undefined,
): RuleSetOption | null {
  return item ? copyRuleSet(item) : null
}

function copyMissingCourse(item: MissingRequiredCourse): MissingRequiredCourse {
  return {
    course_code: item.course_code,
    course_name: item.course_name,
    credits: item.credits,
    category: item.category,
    evidence_chunk_ids: [...item.evidence_chunk_ids],
  }
}

function copyCategoryGap(item: CategoryGap): CategoryGap {
  return {
    category: item.category,
    required_credits: item.required_credits,
    completed_credits: item.completed_credits,
    in_progress_credits: item.in_progress_credits,
    remaining_credits: item.remaining_credits,
  }
}

function copyWarning(item: ConflictWarning): ConflictWarning {
  return {
    code: item.code,
    message: item.message,
    severity: item.severity,
    evidence_chunk_ids: [...item.evidence_chunk_ids],
  }
}

function copyEvidence(item: PlanningEvidence): PlanningEvidence {
  return {
    chunk_id: item.chunk_id,
    doc_id: item.doc_id,
    file_name: item.file_name,
    document_version: item.document_version,
    effective_from: item.effective_from,
    page_number: item.page_number,
    sheet_name: item.sheet_name,
    row_start: item.row_start,
    row_end: item.row_end,
    section_title: item.section_title,
    quote: item.quote,
  }
}

/** 文件名固定前缀 + 本地时间，绝不使用上传文件名或档案名。 */
export function buildReportFileName(exportedAt: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  const stamp =
    `${exportedAt.getFullYear()}${pad(exportedAt.getMonth() + 1)}${pad(exportedAt.getDate())}` +
    `-${pad(exportedAt.getHours())}${pad(exportedAt.getMinutes())}${pad(exportedAt.getSeconds())}`
  return `EduPilot-学业核对报告-${stamp}.html`
}

/** 本地时间展示；无法解析时如实给出「时间未知」。 */
export function formatLocalTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return '时间未知'
  }
  const pad = (value: number): string => String(value).padStart(2, '0')
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  )
}

/** HTML 文本转义：只允许作为文本出现，绝不解释为标签或属性。 */
export function escapeHtml(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function text(value: unknown): string {
  const escaped = escapeHtml(value)
  return escaped === '' ? '未提供' : escaped
}

function credit(value: number): string {
  return formatCredit(value)
}

function locatorParts(item: PlanningEvidence): string {
  const parts: string[] = []
  parts.push(item.page_number === null ? '页码：未提供' : `页码：第 ${item.page_number} 页`)
  parts.push(item.sheet_name === null ? '工作表：未提供' : `工作表：${escapeHtml(item.sheet_name)}`)
  if (item.row_start === null || item.row_end === null) {
    parts.push('行范围：未提供')
  } else {
    parts.push(`行范围：第 ${item.row_start}–${item.row_end} 行`)
  }
  parts.push(
    item.section_title === null
      ? '章节：未提供'
      : `章节：${escapeHtml(item.section_title)}`,
  )
  return parts.join('；')
}

function evidenceLinks(chunkIds: readonly string[], anchors: Map<string, number>): string {
  if (chunkIds.length === 0) {
    return '<span class="muted">未提供证据关联</span>'
  }
  const links: string[] = []
  const missing: string[] = []
  for (const id of chunkIds) {
    const anchor = anchors.get(id)
    if (anchor === undefined) {
      missing.push(id)
      continue
    }
    links.push(`<a href="#evidence-${anchor}">证据 ${anchor}</a>`)
  }
  const pieces: string[] = []
  if (links.length > 0) {
    pieces.push(links.join('、'))
  }
  if (missing.length > 0) {
    pieces.push(`<span class="muted">关联证据不可用（${missing.length} 条）</span>`)
  }
  return pieces.join('；')
}

const SEVERITY_LABELS: Record<string, string> = {
  blocking: '阻断',
  warning: '提醒',
  info: '提示',
}

function severityLabel(severity: string): string {
  return SEVERITY_LABELS[severity] ?? `未识别类型（${escapeHtml(severity)}）`
}

const WARNING_TYPE_LABELS: Record<string, string> = {
  DEGREE_PLAN_VERSION_CONFLICT: '规则版本冲突',
  COURSE_TIME_CONFLICT: '课表冲突',
  COURSE_RECORD_CONTRADICTION: '课程记录冲突',
}

function warningType(code: string): string {
  const label = WARNING_TYPE_LABELS[code]
  return label ? `${escapeHtml(label)}（${escapeHtml(code)}）` : escapeHtml(code)
}

function emptyRow(columns: number, message: string): string {
  return `<tr><td colspan="${columns}" class="empty">${escapeHtml(message)}</td></tr>`
}

function creditsSection(snapshot: PlanningReportSnapshot): string {
  const result = snapshot.result
  const rows = [
    ['要求学分', result.required_credits],
    ['已修学分', result.completed_credits],
    ['在修学分', result.in_progress_credits],
    ['剩余学分', result.remaining_credits],
  ] as const
  return `
    <section class="section" aria-labelledby="credits-title">
      <h2 id="credits-title">二、学分数字</h2>
      <table class="credits">
        <caption class="visually-hidden">四个学分数字，直接取自后端结果</caption>
        <thead><tr><th scope="col">项目</th><th scope="col">学分</th></tr></thead>
        <tbody>
          ${rows
            .map(
              ([label, value]) =>
                `<tr><th scope="row">${label}</th><td class="num">${credit(value)}</td></tr>`,
            )
            .join('')}
        </tbody>
      </table>
      <p class="muted">数值直接取自本次规则引擎结果，报告不重新计算。</p>
    </section>`
}

function categorySection(snapshot: PlanningReportSnapshot): string {
  const rows = snapshot.result.category_gaps
  return `
    <section class="section" aria-labelledby="categories-title">
      <h2 id="categories-title">三、类别缺口</h2>
      <table>
        <caption class="visually-hidden">各类别学分缺口</caption>
        <thead>
          <tr>
            <th scope="col">类别</th><th scope="col">要求</th><th scope="col">已修</th>
            <th scope="col">在修</th><th scope="col">剩余</th>
          </tr>
        </thead>
        <tbody>
          ${
            rows.length === 0
              ? emptyRow(5, '本次结果没有类别缺口数据。')
              : rows
                  .map(
                    (gap) => `<tr>
                      <th scope="row">${text(gap.category)}</th>
                      <td class="num">${credit(gap.required_credits)}</td>
                      <td class="num">${credit(gap.completed_credits)}</td>
                      <td class="num">${credit(gap.in_progress_credits)}</td>
                      <td class="num">${credit(gap.remaining_credits)}</td>
                    </tr>`,
                  )
                  .join('')
          }
        </tbody>
      </table>
    </section>`
}

function missingSection(snapshot: PlanningReportSnapshot, anchors: Map<string, number>): string {
  const rows = snapshot.result.missing_required_courses
  return `
    <section class="section" aria-labelledby="missing-title">
      <h2 id="missing-title">四、缺失必修课</h2>
      <table>
        <caption class="visually-hidden">缺失必修课与证据关联</caption>
        <thead>
          <tr>
            <th scope="col">课程代码</th><th scope="col">课程名称</th>
            <th scope="col">学分</th><th scope="col">类别</th><th scope="col">证据</th>
          </tr>
        </thead>
        <tbody>
          ${
            rows.length === 0
              ? emptyRow(5, '本次结果没有缺失必修课。')
              : rows
                  .map(
                    (course) => `<tr>
                      <td class="code">${text(course.course_code)}</td>
                      <td>${text(course.course_name)}</td>
                      <td class="num">${credit(course.credits)}</td>
                      <td>${text(course.category)}</td>
                      <td class="links">${evidenceLinks(course.evidence_chunk_ids, anchors)}</td>
                    </tr>`,
                  )
                  .join('')
          }
        </tbody>
      </table>
    </section>`
}

function warningsSection(snapshot: PlanningReportSnapshot, anchors: Map<string, number>): string {
  const rows = snapshot.result.conflict_warnings
  const body =
    rows.length === 0
      ? '<p class="empty">本次结果没有冲突或提醒。</p>'
      : `<ul class="warnings">
          ${rows
            .map(
              (warning) => `<li>
                <p class="warn-head">
                  <span class="tag">${warningType(warning.code)}</span>
                  <span class="sev">${severityLabel(warning.severity)}</span>
                </p>
                <p class="warn-text">${text(warning.message)}</p>
                <p class="links">${evidenceLinks(warning.evidence_chunk_ids, anchors)}</p>
              </li>`,
            )
            .join('')}
        </ul>`
  return `
    <section class="section" aria-labelledby="warnings-title">
      <h2 id="warnings-title">五、冲突与提醒</h2>
      ${body}
    </section>`
}

function evidenceSection(snapshot: PlanningReportSnapshot): string {
  const rows = snapshot.result.evidence
  const body =
    rows.length === 0
      ? '<p class="empty">本次结果没有证据记录。</p>'
      : rows
          .map(
            (item, index) => `<article class="evidence" id="evidence-${index + 1}">
              <h3>证据 ${index + 1}</h3>
              <dl>
                <dt>文件名</dt><dd class="break">${text(item.file_name)}</dd>
                <dt>文档版本</dt><dd>${text(item.document_version)}</dd>
                <dt>生效日期</dt><dd>${text(item.effective_from)}</dd>
                <dt>定位</dt><dd>${locatorParts(item)}</dd>
                <dt>原文</dt><dd class="quote break">${text(item.quote)}</dd>
              </dl>
            </article>`,
          )
          .join('')
  return `
    <section class="section" aria-labelledby="evidence-title">
      <h2 id="evidence-title">六、完整计算证据（${rows.length} 条）</h2>
      <p class="muted">按后端返回顺序完整列出，不套用聊天答案的引用预算。</p>
      ${body}
    </section>`
}

function sourceSection(snapshot: PlanningReportSnapshot, exportedAt: Date): string {
  const { record, rule } = snapshot
  return `
    <section class="section" aria-labelledby="source-title">
      <h2 id="source-title">一、结果来源</h2>
      <table>
        <caption class="visually-hidden">本次结果的两个来源档案</caption>
        <tbody>
          <tr><th scope="row">课程记录集</th><td class="break">${text(record.name)}</td></tr>
          <tr><th scope="row">课程记录集 ID</th><td class="code break">${text(record.id)}</td></tr>
          <tr><th scope="row">培养方案</th><td class="break">${text(rule.name)}</td></tr>
          <tr><th scope="row">培养方案 ID</th><td class="code break">${text(rule.id)}</td></tr>
          <tr><th scope="row">专业</th><td>${text(rule.major)}</td></tr>
          <tr><th scope="row">入学年份</th><td>${text(rule.admission_year)}</td></tr>
          <tr><th scope="row">规则版本</th><td>${text(rule.rule_version)}</td></tr>
          <tr><th scope="row">生效日期</th><td>${text(rule.effective_from)}</td></tr>
          <tr><th scope="row">来源文档</th><td class="code break">记录 ${text(record.source_doc_id)}<br />规则 ${text(rule.source_doc_id)}</td></tr>
          <tr><th scope="row">结果接收时间</th><td>${formatLocalTime(snapshot.receivedAt)}（客户端记录）</td></tr>
          <tr><th scope="row">导出时间</th><td>${formatLocalTime(exportedAt.toISOString())}（客户端记录）</td></tr>
        </tbody>
      </table>
      <p class="muted">时间为客户端记录的接收与导出时刻，不代表服务器权威计算时间。</p>
    </section>`
}

const REPORT_STYLE = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    margin: 0; padding: 24px;
    font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
    color: #182334; background: #ffffff; line-height: 1.7; font-size: 14px;
  }
  .page { max-width: 900px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 4px; letter-spacing: 0.01em; }
  h2 { font-size: 17px; margin: 28px 0 10px; padding-bottom: 6px; border-bottom: 1px solid #e5eaf2; }
  h3 { font-size: 14px; margin: 0 0 6px; }
  p { margin: 6px 0; }
  .subtitle { color: #64748b; margin: 0 0 2px; }
  .meta { color: #64748b; font-size: 12px; margin-bottom: 18px; }
  .muted { color: #64748b; font-size: 12px; }
  .empty { color: #64748b; font-size: 13px; padding: 10px 0; margin: 0; }
  table { width: 100%; table-layout: fixed; border-collapse: collapse; margin: 8px 0 4px; font-size: 13px; }
  caption.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  th, td { border: 1px solid #e5eaf2; padding: 7px 9px; text-align: left; vertical-align: top; overflow-wrap: anywhere; word-break: break-word; }
  thead th { background: #f8fafc; font-weight: 600; }
  tbody th { background: #fbfcfe; font-weight: 600; width: 30%; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; }
  .credits tbody th { width: auto; }
  .credits td.num { font-size: 16px; font-weight: 600; }
  .code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; word-break: break-word; }
  .break, .quote { overflow-wrap: anywhere; word-break: break-word; }
  .links a { color: #3157d5; text-decoration: none; }
  .warnings { list-style: none; padding: 0; margin: 6px 0 0; }
  .warnings li { border: 1px solid #e5eaf2; border-radius: 8px; padding: 10px 12px; margin: 0 0 10px; }
  .warn-head { display: flex; gap: 8px; align-items: center; margin: 0 0 4px; }
  .tag { background: #edf2ff; color: #3157d5; border-radius: 999px; padding: 1px 8px; font-size: 12px; }
  .sev { background: #fff7e6; color: #8a5a00; border-radius: 999px; padding: 1px 8px; font-size: 12px; }
  .evidence { border: 1px solid #e5eaf2; border-radius: 8px; padding: 10px 12px; margin: 0 0 12px; }
  dl { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 2px 10px; margin: 0; }
  dt { color: #64748b; }
  dd { margin: 0; }
  .footer { margin-top: 26px; padding-top: 10px; border-top: 1px solid #e5eaf2; color: #64748b; font-size: 12px; }
  @media (max-width: 600px) {
    body { padding: 14px; }
    table { font-size: 12px; }
    th, td { padding: 6px; }
    dl { grid-template-columns: 1fr; }
    dt { margin-top: 4px; }
  }
  @page { size: A4; margin: 14mm; }
  @media print {
    body { padding: 0; font-size: 12px; }
    .page { max-width: none; }
    h2 { break-after: avoid; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    .evidence { break-inside: auto; }
    .quote { break-inside: auto; }
    .footer { break-inside: avoid; }
  }
`

/** 生成可独立打开的完整 HTML 报告；不含脚本、外部资源或实时数据。 */
export function renderPlanningReportHtml(
  snapshot: PlanningReportSnapshot,
  exportedAt: Date,
): string {
  const anchors = new Map<string, number>()
  snapshot.result.evidence.forEach((item, index) => {
    if (!anchors.has(item.chunk_id)) {
      anchors.set(item.chunk_id, index + 1)
    }
  })

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>EduPilot RAG 学业核对报告</title>
<style>${REPORT_STYLE}</style>
</head>
<body>
<main class="page">
  <header>
    <h1>EduPilot RAG 学业核对报告</h1>
    <p class="subtitle">规则引擎计算</p>
    <p class="subtitle">结果供学业核对参考。</p>
    <p class="meta">本报告为注明时间的结果快照，不随数据实时刷新；可通过浏览器打印或另存为 PDF。</p>
  </header>
  ${sourceSection(snapshot, exportedAt)}
  ${creditsSection(snapshot)}
  ${categorySection(snapshot)}
  ${missingSection(snapshot, anchors)}
  ${warningsSection(snapshot, anchors)}
  ${evidenceSection(snapshot)}
  <footer class="footer">
    <p>本报告依据上述课程记录与培养方案由确定性规则引擎计算，不构成毕业资格审核结论；剩余学分为 0 也不代表已满足全部毕业要求。</p>
    <p>报告由 EduPilot RAG 在本地生成，未重新计算、未请求后端接口。</p>
  </footer>
</main>
</body>
</html>
`
}

/**
 * 触发浏览器下载。
 *
 * 之所以注入 ``doc`` 与 ``urlApi``：单测可断言创建/释放顺序，而无需真实浏览器。
 * Object URL 必须等到点击之后再释放；过早释放会让部分浏览器下载到空文件。
 */
export function downloadHtmlFile(
  html: string,
  fileName: string,
  options: {
    doc?: Document
    urlApi?: { createObjectURL: (blob: Blob) => string; revokeObjectURL: (url: string) => void }
  } = {},
): void {
  const doc = options.doc ?? document
  const urlApi = options.urlApi ?? URL
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = urlApi.createObjectURL(blob)
  let anchor: HTMLAnchorElement | null = null
  let clicked = false
  try {
    anchor = doc.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.rel = 'noopener'
    anchor.style.display = 'none'
    doc.body.appendChild(anchor)
    anchor.click()
    clicked = true
  } finally {
    // 无论点击是否抛错都要移除临时节点，且绝不能留下未回收的 Object URL。
    if (anchor && anchor.parentNode) {
      anchor.remove()
    }
    if (clicked && typeof setTimeout === 'function') {
      // 延迟释放，避免 Safari 等在点击与读取之间丢失 Blob。
      setTimeout(() => urlApi.revokeObjectURL(url), 1000)
    } else {
      urlApi.revokeObjectURL(url)
    }
  }
}
