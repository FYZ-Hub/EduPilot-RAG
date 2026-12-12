import { afterEach, describe, expect, it, vi } from 'vitest'

import type {
  CategoryGap,
  ConflictWarning,
  MissingRequiredCourse,
  PlanningEvidence,
  PlanningResult,
  RecordSetOption,
  RuleSetOption,
} from '@/api/academic'
import {
  buildReportFileName,
  captureRecordSetOption,
  captureRuleSetOption,
  copyPlanningResult,
  createPlanningReportSnapshot,
  downloadHtmlFile,
  escapeHtml,
  formatLocalTime,
  renderPlanningReportHtml,
} from './planningReport'

function record(overrides: Partial<RecordSetOption> = {}): RecordSetOption {
  return {
    id: 'rs-1',
    name: '2026 级课程记录',
    source_doc_id: 'doc-record-1',
    status: 'ready',
    updated_at: '2026-10-01T08:00:00Z',
    ...overrides,
  }
}

function rule(overrides: Partial<RuleSetOption> = {}): RuleSetOption {
  return {
    id: 'ru-1',
    name: '计算机科学与技术培养方案',
    major: '计算机科学与技术',
    admission_year: 2026,
    rule_version: 'v2026.1',
    effective_from: '2026-09-01',
    source_doc_id: 'doc-rule-1',
    status: 'ready',
    ...overrides,
  }
}

function course(overrides: Partial<MissingRequiredCourse> = {}): MissingRequiredCourse {
  return {
    course_code: 'CS401',
    course_name: '毕业设计',
    credits: 8,
    category: '专业必修',
    evidence_chunk_ids: ['chunk-1'],
    ...overrides,
  }
}

function gap(overrides: Partial<CategoryGap> = {}): CategoryGap {
  return {
    category: '专业必修',
    required_credits: 60,
    completed_credits: 40,
    in_progress_credits: 4,
    remaining_credits: 16,
    ...overrides,
  }
}

function warning(overrides: Partial<ConflictWarning> = {}): ConflictWarning {
  return {
    code: 'COURSE_TIME_CONFLICT',
    message: '同一学期存在时间冲突的课程',
    severity: 'warning',
    evidence_chunk_ids: ['chunk-1'],
    ...overrides,
  }
}

function evidence(overrides: Partial<PlanningEvidence> = {}): PlanningEvidence {
  return {
    chunk_id: 'chunk-1',
    doc_id: 'doc-rule-1',
    file_name: '培养方案.pdf',
    document_version: '2026.1',
    effective_from: '2026-09-01',
    page_number: 12,
    sheet_name: null,
    row_start: null,
    row_end: null,
    section_title: '二、课程设置',
    quote: '毕业设计为必修课，8 学分。',
    ...overrides,
  }
}

function result(overrides: Partial<PlanningResult> = {}): PlanningResult {
  return {
    required_credits: 155,
    completed_credits: 100,
    in_progress_credits: 20,
    remaining_credits: 35,
    missing_required_courses: [course()],
    category_gaps: [gap()],
    conflict_warnings: [warning()],
    evidence: [evidence()],
    ...overrides,
  }
}

function snapshot(overrides: Partial<PlanningResult> = {}) {
  const created = createPlanningReportSnapshot(
    result(overrides),
    record(),
    rule(),
    '2026-12-12T12:00:00.000Z',
  )
  if (created === null) {
    throw new Error('fixture 应生成快照')
  }
  return created
}

const EXPORTED_AT = new Date(2026, 11, 12, 20, 30, 5)

function render(overrides: Partial<PlanningResult> = {}): string {
  return renderPlanningReportHtml(snapshot(overrides), EXPORTED_AT)
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('createPlanningReportSnapshot', () => {
  it('copies the result and both source archives instead of keeping references', () => {
    const source = result()
    const recordSet = record()
    const ruleSet = rule()
    const created = createPlanningReportSnapshot(
      source,
      recordSet,
      ruleSet,
      '2026-12-12T12:00:00.000Z',
    )

    expect(created).not.toBeNull()
    expect(created!.result).not.toBe(source)
    expect(created!.result.missing_required_courses[0]).not.toBe(
      source.missing_required_courses[0],
    )
    expect(created!.result.evidence[0]).not.toBe(source.evidence[0])
    expect(created!.record).not.toBe(recordSet)
    expect(created!.rule).not.toBe(ruleSet)
    expect(created!.receivedAt).toBe('2026-12-12T12:00:00.000Z')
  })

  it('is not polluted by later in-place mutations of the result or archives', () => {
    const source = result()
    const recordSet = record()
    const ruleSet = rule()
    const created = createPlanningReportSnapshot(source, recordSet, ruleSet, '2026-12-12T12:00:00Z')!

    source.required_credits = 999
    source.missing_required_courses[0].course_name = '被篡改的课程'
    source.missing_required_courses[0].evidence_chunk_ids.push('chunk-x')
    source.category_gaps[0].remaining_credits = 0
    source.conflict_warnings[0].message = '被篡改的提醒'
    source.evidence[0].quote = '被篡改的原文'
    recordSet.name = '被篡改的记录集'
    ruleSet.rule_version = 'v999'

    const html = renderPlanningReportHtml(created, EXPORTED_AT)
    expect(created.result.required_credits).toBe(155)
    expect(html).toContain('2026 级课程记录')
    expect(html).toContain('v2026.1')
    expect(html).toContain('毕业设计')
    expect(html).not.toContain('被篡改')
  })

  it('returns null when either source archive is missing, without touching the result', () => {
    const source = result()
    expect(createPlanningReportSnapshot(source, null, rule(), 't')).toBeNull()
    expect(createPlanningReportSnapshot(source, record(), undefined, 't')).toBeNull()
    expect(source.required_credits).toBe(155)
  })

  it('captures standalone meta copies for use before the request resolves', () => {
    const recordSet = record()
    const ruleSet = rule()
    const recordCopy = captureRecordSetOption(recordSet)
    const ruleCopy = captureRuleSetOption(ruleSet)
    recordSet.name = '请求期间被改'
    ruleSet.name = '请求期间被改'

    expect(recordCopy).toEqual({
      id: 'rs-1',
      name: '2026 级课程记录',
      source_doc_id: 'doc-record-1',
      status: 'ready',
      updated_at: '2026-10-01T08:00:00Z',
    })
    expect(ruleCopy?.name).toBe('计算机科学与技术培养方案')
    expect(captureRecordSetOption(null)).toBeNull()
    expect(captureRuleSetOption(undefined)).toBeNull()
  })

  it('copies every result field explicitly', () => {
    const source = result()
    expect(copyPlanningResult(source)).toEqual(source)
  })
})

describe('renderPlanningReportHtml', () => {
  it('includes the fixed title, notices, source identity and client-recorded times', () => {
    const html = render()

    expect(html).toContain('<!doctype html>')
    expect(html).toContain('<html lang="zh-CN">')
    expect(html).toContain('<meta charset="utf-8" />')
    expect(html).toContain('EduPilot RAG 学业核对报告')
    expect(html).toContain('规则引擎计算')
    expect(html).toContain('结果供学业核对参考。')
    expect(html).toContain('一、结果来源')
    expect(html).toContain('2026 级课程记录')
    expect(html).toContain('rs-1')
    expect(html).toContain('计算机科学与技术培养方案')
    expect(html).toContain('ru-1')
    expect(html).toContain('计算机科学与技术')
    expect(html).toContain('2026')
    expect(html).toContain('v2026.1')
    expect(html).toContain('2026-09-01')
    expect(html).toContain('（客户端记录）')
    expect(html).toContain(formatLocalTime('2026-12-12T12:00:00.000Z'))
    expect(html).toContain('2026-12-12 20:30:05')
    expect(html).toContain('不构成毕业资格审核结论')
  })

  it('numbers sections continuously from one to six', () => {
    const html = render()
    const headings = ['一、结果来源', '二、学分数字', '三、类别缺口', '四、缺失必修课', '五、冲突与提醒', '六、完整计算证据']

    for (const heading of headings) {
      expect(html).toContain(heading)
    }
    expect(html).not.toContain('七、')
    expect(html).not.toContain('八、')
  })

  it('renders the four backend credit numbers verbatim through formatCredit', () => {
    const html = render({
      required_credits: 155,
      completed_credits: 100.5,
      in_progress_credits: 20,
      remaining_credits: 34.5,
    })

    expect(html).toContain('155.0')
    expect(html).toContain('100.5')
    expect(html).toContain('20.0')
    expect(html).toContain('34.5')
    expect(html).toContain('数值直接取自本次规则引擎结果，报告不重新计算。')
  })

  it('keeps every category gap, missing course and warning', () => {
    const html = render({
      category_gaps: [
        gap({ category: '通识必修', remaining_credits: 6 }),
        gap({ category: '专业选修', remaining_credits: 0 }),
      ],
      missing_required_courses: [
        course({ course_code: 'CS401', course_name: '毕业设计' }),
        course({ course_code: 'CS402', course_name: '专业实习', credits: 4 }),
      ],
      conflict_warnings: [
        warning({ code: 'DEGREE_PLAN_VERSION_CONFLICT', message: '版本不一致' }),
        warning({ code: 'COURSE_RECORD_CONTRADICTION', message: '成绩记录矛盾' }),
      ],
    })

    expect(html).toContain('通识必修')
    expect(html).toContain('专业选修')
    expect(html).toContain('CS401')
    expect(html).toContain('毕业设计')
    expect(html).toContain('CS402')
    expect(html).toContain('专业实习')
    expect(html).toContain('版本不一致')
    expect(html).toContain('成绩记录矛盾')
    expect(html).toContain('规则版本冲突')
    expect(html).toContain('课程记录冲突')
  })

  it('does not infer graduation when remaining credits are zero and courses are still missing', () => {
    const html = render({
      required_credits: 155,
      completed_credits: 155,
      in_progress_credits: 0,
      remaining_credits: 0,
      missing_required_courses: [course({ course_code: 'CS401', course_name: '毕业设计' })],
    })

    expect(html).toContain('0.0')
    expect(html).toContain('CS401')
    expect(html).toContain('毕业设计')
    expect(html).toContain('剩余学分为 0 也不代表已满足全部毕业要求')
    expect(html).not.toContain('已满足毕业')
    expect(html).not.toContain('毕业通过')
  })

  it('lists every evidence item beyond the chat citation budget of ten', () => {
    const evidenceRows = Array.from({ length: 13 }, (_, index) =>
      evidence({
        chunk_id: `chunk-${index + 1}`,
        file_name: `证据文件-${index + 1}.pdf`,
        quote: `第 ${index + 1} 条证据原文`,
      }),
    )
    const html = render({
      evidence: evidenceRows,
      missing_required_courses: [],
      conflict_warnings: [],
    })

    expect(html).toContain('六、完整计算证据（13 条）')
    expect(html).toContain('按后端返回顺序完整列出，不套用聊天答案的引用预算。')
    for (let index = 1; index <= 13; index += 1) {
      expect(html).toContain(`证据 ${index}</h3>`)
      expect(html).toContain(`证据文件-${index}.pdf`)
      expect(html).toContain(`第 ${index} 条证据原文`)
      expect(html).toContain(`id="evidence-${index}"`)
    }
    expect(html).toContain('id="evidence-13"')
  })

  it('creates internal anchors only for evidence that is really present', () => {
    const html = render({
      missing_required_courses: [
        course({ evidence_chunk_ids: ['chunk-1', 'chunk-missing'] }),
      ],
      conflict_warnings: [warning({ evidence_chunk_ids: [] })],
      evidence: [evidence({ chunk_id: 'chunk-1' })],
    })

    expect(html).toContain('href="#evidence-1"')
    expect(html).toContain('关联证据不可用（1 条）')
    expect(html).toContain('未提供证据关联')
    expect(html).not.toContain('#evidence-2')
  })

  it('links duplicate chunk ids to the first evidence occurrence', () => {
    const html = render({
      missing_required_courses: [course({ evidence_chunk_ids: ['chunk-1'] })],
      conflict_warnings: [],
      evidence: [
        evidence({ chunk_id: 'chunk-1' }),
        evidence({ chunk_id: 'chunk-1', quote: '重复证据' }),
      ],
    })

    expect(html).toContain('href="#evidence-1"')
    expect(html).not.toContain('href="#evidence-2"')
    expect(html).toContain('重复证据')
    expect(html).toContain('id="evidence-2"')
  })

  it('shows honest empty states for empty result collections', () => {
    const html = render({
      missing_required_courses: [],
      category_gaps: [],
      conflict_warnings: [],
      evidence: [],
    })

    expect(html).toContain('本次结果没有类别缺口数据。')
    expect(html).toContain('本次结果没有缺失必修课。')
    expect(html).toContain('本次结果没有冲突或提醒。')
    expect(html).toContain('本次结果没有证据记录。')
    expect(html).toContain('六、完整计算证据（0 条）')
  })

  it('marks missing locator fields as 未提供 instead of guessing', () => {
    const html = render({
      evidence: [
        evidence({
          page_number: null,
          sheet_name: null,
          row_start: null,
          row_end: null,
          section_title: null,
          document_version: null,
          effective_from: null,
        }),
      ],
    })

    expect(html).toContain('页码：未提供')
    expect(html).toContain('工作表：未提供')
    expect(html).toContain('行范围：未提供')
    expect(html).toContain('章节：未提供')
    expect(html).toContain('未提供')
  })

  it('renders xlsx locators with rows and sheet names', () => {
    const html = render({
      evidence: [
        evidence({
          page_number: null,
          sheet_name: '课程计划',
          row_start: 12,
          row_end: 18,
          section_title: null,
        }),
      ],
    })

    expect(html).toContain('工作表：课程计划')
    expect(html).toContain('行范围：第 12–18 行')
    expect(html).toContain('页码：未提供')
  })

  it('escapes malicious names, messages and quotes as text only', () => {
    const html = render({
      missing_required_courses: [
        course({
          course_code: '<script>alert(1)</script>',
          course_name: '<img src=x onerror=alert(2)>',
        }),
      ],
      category_gaps: [gap({ category: '<b>类别</b>' })],
      conflict_warnings: [
        warning({
          code: 'CUSTOM',
          message: '<iframe src="https://evil.example"></iframe>',
        }),
      ],
      evidence: [
        evidence({
          file_name: '<svg onload=alert(3)>.pdf',
          quote: '<script>alert(4)</script> "引号" & \'单引号\'',
        }),
      ],
    })

    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<iframe')
    expect(html).not.toContain('<svg')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&lt;img src=x onerror=alert(2)&gt;')
    expect(html).toContain('&quot;引号&quot;')
    expect(html).toContain('&#39;单引号&#39;')
    expect(html).toContain('&amp;')
  })

  it('never references external resources, scripts, CDNs or localhost links', () => {
    const html = render()

    expect(html).not.toContain('<script')
    expect(html).not.toMatch(/https?:\/\//)
    expect(html).not.toContain('src=')
    expect(html).not.toContain('@import')
    expect(html).not.toContain('<link')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('localhost')
    expect(html).not.toContain('<base')
  })

  it('contains responsive and A4 print styles for long content', () => {
    const html = render()

    expect(html).toContain('overflow-wrap: anywhere')
    expect(html).toContain('@media (max-width: 600px)')
    expect(html).toContain('@page { size: A4; margin: 14mm; }')
    expect(html).toContain('thead { display: table-header-group; }')
    expect(html).toContain('.evidence { break-inside: auto; }')
    expect(html).toContain('.quote { break-inside: auto; }')
    expect(html).toContain('table-layout: fixed')
  })

  it('preserves long Chinese text and long unbroken codes in one piece', () => {
    const longChinese = '很长的中文课程名称'.repeat(20)
    const longCode = `CODE-${'9'.repeat(120)}`
    const html = render({
      missing_required_courses: [
        course({ course_code: longCode, course_name: longChinese }),
      ],
    })

    expect(html).toContain(longChinese)
    expect(html).toContain(longCode)
  })
})

describe('report file name and time formatting', () => {
  it('uses a fixed controlled prefix plus local time, never archive names', () => {
    const name = buildReportFileName(new Date(2026, 0, 2, 3, 4, 5))
    expect(name).toBe('EduPilot-学业核对报告-20260102-030405.html')
    expect(name).not.toContain('培养方案')
  })

  it('formats client times and falls back honestly on invalid input', () => {
    const local = new Date('2026-12-12T12:00:00.000Z')
    const pad = (value: number) => String(value).padStart(2, '0')
    const expected =
      `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())} ` +
      `${pad(local.getHours())}:${pad(local.getMinutes())}:${pad(local.getSeconds())}`
    expect(formatLocalTime('2026-12-12T12:00:00.000Z')).toBe(expected)
    expect(formatLocalTime('not-a-date')).toBe('时间未知')
  })
})

describe('escapeHtml', () => {
  it('escapes every HTML-significant character and tolerates null', () => {
    expect(escapeHtml('<>&"\'')).toBe('&lt;&gt;&amp;&quot;&#39;')
    expect(escapeHtml(null)).toBe('')
    expect(escapeHtml(undefined)).toBe('')
    expect(escapeHtml(12.5)).toBe('12.5')
  })
})

describe('downloadHtmlFile', () => {
  it('creates a blob URL, clicks a temporary anchor and revokes after a delay', () => {
    vi.useFakeTimers()
    const urlApi = {
      createObjectURL: vi.fn(() => 'blob:report-1'),
      revokeObjectURL: vi.fn(),
    }
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('EduPilot-学业核对报告-20260102-030405.html')
        expect(this.href).toBe('blob:report-1')
      })

    downloadHtmlFile('<html></html>', 'EduPilot-学业核对报告-20260102-030405.html', {
      doc: document,
      urlApi,
    })

    expect(urlApi.createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    expect(document.querySelector('a[download]')).toBeNull()
    expect(urlApi.revokeObjectURL).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)
    expect(urlApi.revokeObjectURL).toHaveBeenCalledWith('blob:report-1')
  })

  it('cleans up the anchor and object URL when the click throws', () => {
    const urlApi = {
      createObjectURL: vi.fn(() => 'blob:report-2'),
      revokeObjectURL: vi.fn(),
    }
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('download blocked')
    })

    expect(() => downloadHtmlFile('<html></html>', 'report.html', { doc: document, urlApi })).toThrow(
      'download blocked',
    )
    expect(document.querySelector('a[download]')).toBeNull()
    expect(urlApi.revokeObjectURL).toHaveBeenCalledWith('blob:report-2')
  })
})
