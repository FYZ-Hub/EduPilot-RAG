import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { ApiError } from '@/api/client'
import type { AcademicOptions, ImportResult, PlanningResult } from '@/api/academic'

const mocks = vi.hoisted(() => ({
  fetchAcademicOptions: vi.fn(),
  importAcademicRecords: vi.fn(),
  importAcademicRules: vi.fn(),
  calculateAcademicPlan: vi.fn(),
}))

vi.mock('@/api/academic', async () => {
  const actual = await vi.importActual<typeof import('@/api/academic')>('@/api/academic')
  return {
    ...actual,
    fetchAcademicOptions: mocks.fetchAcademicOptions,
    importAcademicRecords: mocks.importAcademicRecords,
    importAcademicRules: mocks.importAcademicRules,
    calculateAcademicPlan: mocks.calculateAcademicPlan,
  }
})

import { useAcademicStore } from './academic'

function optionsPayload(recordIds: string[], ruleIds: string[]): AcademicOptions {
  return {
    record_sets: recordIds.map((id) => ({
      id,
      name: `课程记录 ${id}`,
      source_doc_id: `doc-${id}`,
      status: 'ready',
      updated_at: '2026-09-01T00:00:00Z',
    })),
    rule_sets: ruleIds.map((id) => ({
      id,
      name: `培养方案 ${id}`,
      major: '计算机科学与技术',
      admission_year: 2026,
      rule_version: `v-${id}`,
      effective_from: '2026-09-01',
      source_doc_id: `doc-${id}`,
      status: 'ready',
    })),
  }
}

function planPayload(overrides: Partial<PlanningResult> = {}): PlanningResult {
  return {
    required_credits: 155.0,
    completed_credits: 100.0,
    in_progress_credits: 20.0,
    remaining_credits: 35.0,
    missing_required_courses: [],
    category_gaps: [],
    conflict_warnings: [],
    evidence: [],
    ...overrides,
  }
}

function importPayload(id: string): ImportResult {
  return { id, status: 'ready', warnings: [] }
}

function mountStore() {
  setActivePinia(createPinia())
  return useAcademicStore()
}

async function settleUntil(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 25 && !predicate(); attempt += 1) {
    await Promise.resolve()
  }
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset()
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('academic store options', () => {
  it('loads options and preselects a lone ready set', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()

    const pending = store.loadOptions()
    expect(store.optionsLoading).toBe(true)
    await pending

    expect(store.optionsLoading).toBe(false)
    expect(store.optionsError).toBeNull()
    expect(store.options?.record_sets).toHaveLength(1)
    expect(store.selectedRecordSetId).toBe('rs-1')
    expect(store.selectedRuleSetId).toBe('ru-1')
  })

  it('treats empty options as a valid empty state rather than an error', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload([], []))
    const store = mountStore()

    await store.loadOptions()

    expect(store.optionsError).toBeNull()
    expect(store.options?.record_sets).toEqual([])
    expect(store.selectedRecordSetId).toBeNull()
    expect(store.selectedRuleSetId).toBeNull()
  })

  it('keeps the real server error when options fail to load', async () => {
    mocks.fetchAcademicOptions.mockRejectedValue(
      new ApiError('无法连接后端服务（网络错误或跨域被阻断）', { kind: 'network' }),
    )
    const store = mountStore()

    await store.loadOptions()

    expect(store.optionsError?.kind).toBe('network')
    expect(store.optionsLoading).toBe(false)
    expect(store.options).toBeNull()
  })

  it('never lets a stale options response overwrite a newer one', async () => {
    const resolvers: Array<(value: AcademicOptions) => void> = []
    mocks.fetchAcademicOptions.mockImplementation(
      (signal?: AbortSignal) =>
        new Promise<AcademicOptions>((resolve, reject) => {
          resolvers.push(resolve)
          signal?.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        }),
    )
    const store = mountStore()

    const first = store.loadOptions()
    const second = store.loadOptions()
    expect(mocks.fetchAcademicOptions).toHaveBeenCalledTimes(2)
    expect(mocks.fetchAcademicOptions.mock.calls[0][0]?.aborted).toBe(true)

    resolvers[1](optionsPayload(['rs-new'], ['ru-new']))
    await second
    expect(store.selectedRecordSetId).toBe('rs-new')

    resolvers[0](optionsPayload(['rs-old'], ['ru-old']))
    await first

    expect(store.options?.record_sets[0].id).toBe('rs-new')
    expect(store.selectedRecordSetId).toBe('rs-new')
  })

  it('clears a selection that disappeared and reports it as stale', async () => {
    mocks.fetchAcademicOptions.mockResolvedValueOnce(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()
    expect(store.selectedRecordSetId).toBe('rs-1')

    mocks.fetchAcademicOptions.mockResolvedValueOnce(optionsPayload(['rs-2'], ['ru-1']))
    await store.loadOptions()

    expect(store.selectedRecordSetId).toBeNull()
    expect(store.staleRecordSelection).toBe(true)
    expect(store.selectedRuleSetId).toBe('ru-1')
    expect(store.staleRuleSelection).toBe(false)
  })

  it('never auto-selects among several options', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1', 'rs-2'], ['ru-1', 'ru-2']))
    const store = mountStore()

    await store.loadOptions()

    expect(store.selectedRecordSetId).toBeNull()
    expect(store.selectedRuleSetId).toBeNull()
  })

  it('lets the user select explicitly, then aborts on cancel without unhandled errors', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1', 'rs-2'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    store.selectRecordSet('rs-2')
    expect(store.selectedRecordSetId).toBe('rs-2')

    mocks.fetchAcademicOptions.mockImplementation(
      (signal?: AbortSignal) =>
        new Promise<AcademicOptions>((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        }),
    )
    const pending = store.loadOptions()
    await settleUntil(() => store.optionsLoading)

    expect(() => store.cancel()).not.toThrow()
    expect(store.optionsLoading).toBe(false)
    expect(store.selectedRecordSetId).toBe('rs-2')

    await pending
    expect(store.optionsError).toBeNull()
  })
})

describe('academic store imports', () => {
  it('imports course records, then refreshes options without auto-selecting', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1', 'rs-2'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    mocks.importAcademicRecords.mockResolvedValue(importPayload('rs-2'))
    const file = new File(['xlsx'], '记录.xlsx')

    const result = await store.importRecords(file, ' 2026 秋季 ')

    expect(result).toEqual(importPayload('rs-2'))
    expect(mocks.importAcademicRecords).toHaveBeenCalledWith(file, ' 2026 秋季 ')
    expect(mocks.fetchAcademicOptions).toHaveBeenCalledTimes(2)
    expect(store.importingRecords).toBe(false)
    expect(store.importRecordsError).toBeNull()
    expect(store.selectedRecordSetId).toBeNull()
  })

  it('keeps the real import error and never touches the records pipeline of rules', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload([], []))
    const store = mountStore()
    await store.loadOptions()

    mocks.importAcademicRecords.mockRejectedValue(
      new ApiError('仅支持 XLSX 课程记录', {
        kind: 'http',
        status: 400,
        code: 'ACADEMIC_FILE_TYPE_INVALID',
        requestId: 'req-import-1',
      }),
    )

    const result = await store.importRecords(new File(['x'], '记录.xlsx'))

    expect(result).toBeNull()
    expect(store.importRecordsError?.code).toBe('ACADEMIC_FILE_TYPE_INVALID')
    expect(store.importRecordsError?.requestId).toBe('req-import-1')
    expect(store.importRulesError).toBeNull()
  })

  it('blocks a second concurrent records import', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload([], []))
    const store = mountStore()
    await store.loadOptions()

    let release: ((value: ImportResult) => void) | null = null
    mocks.importAcademicRecords.mockImplementation(
      () => new Promise<ImportResult>((resolve) => (release = resolve)),
    )

    const first = store.importRecords(new File(['a'], 'a.xlsx'))
    await settleUntil(() => store.importingRecords)
    const second = await store.importRecords(new File(['b'], 'b.xlsx'))

    expect(second).toBeNull()
    expect(mocks.importAcademicRecords).toHaveBeenCalledTimes(1)

    release!(importPayload('rs-1'))
    await first
    expect(store.importingRecords).toBe(false)
  })

  it('imports degree rules through the dedicated endpoint', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload([], []))
    const store = mountStore()
    await store.loadOptions()

    mocks.importAcademicRules.mockResolvedValue(importPayload('ru-1'))
    const file = new File(['pdf'], '培养方案.pdf')

    const result = await store.importRules(file)

    expect(result).toEqual(importPayload('ru-1'))
    expect(mocks.importAcademicRules).toHaveBeenCalledWith(file, undefined)
    expect(mocks.importAcademicRecords).not.toHaveBeenCalled()
    expect(store.importingRules).toBe(false)
    expect(store.importRulesError).toBeNull()
  })

  it('blocks a second concurrent rules import', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload([], []))
    const store = mountStore()
    await store.loadOptions()

    let release: ((value: ImportResult) => void) | null = null
    mocks.importAcademicRules.mockImplementation(
      () => new Promise<ImportResult>((resolve) => (release = resolve)),
    )

    const first = store.importRules(new File(['a'], 'a.pdf'))
    await settleUntil(() => store.importingRules)
    const second = await store.importRules(new File(['b'], 'b.pdf'))

    expect(second).toBeNull()
    expect(mocks.importAcademicRules).toHaveBeenCalledTimes(1)

    release!(importPayload('ru-1'))
    await first
    expect(store.importingRules).toBe(false)
  })
})

describe('academic store calculation', () => {
  it('does not call the plan endpoint when a selection is missing', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1', 'ru-2']))
    const store = mountStore()
    await store.loadOptions()

    await store.calculate()

    expect(mocks.calculateAcademicPlan).not.toHaveBeenCalled()
    expect(store.calculating).toBe(false)
    expect(store.result).toBeNull()
  })

  it('sends exactly the two selected ids and stores the result untouched', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    const payload = planPayload()
    mocks.calculateAcademicPlan.mockResolvedValue(payload)

    await store.calculate()

    expect(mocks.calculateAcademicPlan).toHaveBeenCalledTimes(1)
    const [request] = mocks.calculateAcademicPlan.mock.calls[0]
    expect(Object.keys(request as object).sort()).toEqual(['record_set_id', 'rule_set_id'])
    expect(request).toEqual({ record_set_id: 'rs-1', rule_set_id: 'ru-1' })
    expect(store.result).toEqual(payload)
    expect(store.resultNotUpdated).toBe(false)
    expect(store.calculationError).toBeNull()
  })

  it('leaves no result behind when the very first calculation fails', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    mocks.calculateAcademicPlan.mockRejectedValue(
      new ApiError('规则集合不可用', {
        kind: 'http',
        status: 409,
        code: 'ACADEMIC_RULE_SET_UNAVAILABLE',
        requestId: 'req-plan-1',
      }),
    )

    await store.calculate()

    expect(store.result).toBeNull()
    expect(store.calculationError?.code).toBe('ACADEMIC_RULE_SET_UNAVAILABLE')
    expect(store.calculationError?.requestId).toBe('req-plan-1')
    expect(store.resultNotUpdated).toBe(false)
    expect(store.calculating).toBe(false)
  })

  it('keeps the previous result and marks it as not updated when recalculation fails', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    const first = planPayload({ completed_credits: 100.0 })
    mocks.calculateAcademicPlan.mockResolvedValueOnce(first)
    await store.calculate()

    mocks.calculateAcademicPlan.mockRejectedValueOnce(
      new ApiError('规则集合不可用', {
        kind: 'http',
        status: 409,
        code: 'ACADEMIC_RULE_SET_UNAVAILABLE',
        requestId: 'req-plan-2',
      }),
    )
    await store.calculate()

    expect(store.result).toEqual(first)
    expect(store.resultNotUpdated).toBe(true)
    expect(store.calculationError?.requestId).toBe('req-plan-2')

    const second = planPayload({ completed_credits: 120.0 })
    mocks.calculateAcademicPlan.mockResolvedValueOnce(second)
    await store.calculate()

    expect(store.result).toEqual(second)
    expect(store.resultNotUpdated).toBe(false)
    expect(store.calculationError).toBeNull()
  })

  it('runs only one calculation at a time and never retries automatically', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    let release: ((value: PlanningResult) => void) | null = null
    mocks.calculateAcademicPlan.mockImplementation(
      () => new Promise<PlanningResult>((resolve) => (release = resolve)),
    )

    const first = store.calculate()
    await settleUntil(() => store.calculating)
    await store.calculate()

    expect(mocks.calculateAcademicPlan).toHaveBeenCalledTimes(1)

    release!(planPayload())
    await first
    expect(mocks.calculateAcademicPlan).toHaveBeenCalledTimes(1)
  })

  it('cancels an in-flight calculation without reporting an error', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    mocks.calculateAcademicPlan.mockImplementation(
      (_request: unknown, signal?: AbortSignal) =>
        new Promise<PlanningResult>((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        }),
    )

    const pending = store.calculate()
    await settleUntil(() => store.calculating)

    store.cancel()
    await pending

    expect(store.calculating).toBe(false)
    expect(store.calculationError).toBeNull()
    expect(store.resultNotUpdated).toBe(false)
    expect(store.result).toBeNull()
  })
})

describe('academic store result context', () => {
  interface DeferredPlan {
    signals: AbortSignal[]
    resolve: (value: PlanningResult) => void
    reject: (reason?: unknown) => void
  }

  /** 可控的在途规划请求；``honourAbort=false`` 模拟忽略 AbortSignal 的响应。 */
  function deferredPlan(honourAbort = true): DeferredPlan {
    const signals: AbortSignal[] = []
    const resolvers: Array<(value: PlanningResult) => void> = []
    const rejecters: Array<(reason?: unknown) => void> = []
    mocks.calculateAcademicPlan.mockImplementation(
      (_request: unknown, signal?: AbortSignal) =>
        new Promise<PlanningResult>((resolve, reject) => {
          if (signal) {
            signals.push(signal)
          }
          resolvers.push(resolve)
          rejecters.push(reject)
          if (honourAbort) {
            signal?.addEventListener('abort', () => {
              const error = new Error('aborted')
              error.name = 'AbortError'
              reject(error)
            })
          }
        }),
    )
    return {
      signals,
      resolve: (value) => resolvers[resolvers.length - 1](value),
      reject: (reason) => rejecters[rejecters.length - 1](reason),
    }
  }

  async function mountWithOptions(recordIds: string[], ruleIds: string[]) {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(recordIds, ruleIds))
    const store = mountStore()
    await store.loadOptions()
    return store
  }

  function select(store: ReturnType<typeof mountStore>, record: string, rule: string): void {
    store.selectRecordSet(record)
    store.selectRuleSet(rule)
  }

  it('aborts the in-flight calculation when the selection changes', async () => {
    const store = await mountWithOptions(['rs-a', 'rs-b'], ['ru-a', 'ru-b'])
    select(store, 'rs-a', 'ru-a')
    const plan = deferredPlan()

    const pending = store.calculate()
    await settleUntil(() => store.calculating)
    store.selectRecordSet('rs-b')

    expect(plan.signals[0].aborted).toBe(true)
    expect(store.calculating).toBe(false)

    await pending
    expect(store.calculationError).toBeNull()
    expect(store.result).toBeNull()
  })

  it('discards a late response that ignores the abort signal', async () => {
    const store = await mountWithOptions(['rs-a', 'rs-b'], ['ru-a', 'ru-b'])
    select(store, 'rs-a', 'ru-a')
    const plan = deferredPlan(false)

    const pending = store.calculate()
    await settleUntil(() => store.calculating)
    store.selectRuleSet('ru-b')

    plan.resolve(planPayload({ completed_credits: 111.0 }))
    await pending

    expect(store.result).toBeNull()
    expect(store.resultRecordSetId).toBeNull()
    expect(store.resultRuleSetId).toBeNull()
    expect(store.resultNotUpdated).toBe(false)
  })

  it('discards a late failure that arrives after the selection changed', async () => {
    const store = await mountWithOptions(['rs-a', 'rs-b'], ['ru-a', 'ru-b'])
    select(store, 'rs-a', 'ru-a')
    const plan = deferredPlan(false)

    const pending = store.calculate()
    await settleUntil(() => store.calculating)
    store.selectRecordSet('rs-b')

    plan.reject(
      new ApiError('规则集合不可用', {
        kind: 'http',
        status: 409,
        code: 'ACADEMIC_RULE_SET_UNAVAILABLE',
        requestId: 'req-plan-old',
      }),
    )
    await pending

    expect(store.calculationError).toBeNull()
    expect(store.result).toBeNull()
  })

  it('keeps the previous result but marks it as not updated after switching away', async () => {
    const store = await mountWithOptions(['rs-a', 'rs-b'], ['ru-a', 'ru-b'])
    select(store, 'rs-a', 'ru-a')
    const first = planPayload({ completed_credits: 100.0 })
    mocks.calculateAcademicPlan.mockResolvedValueOnce(first)
    await store.calculate()

    expect(store.resultRecordSetId).toBe('rs-a')
    expect(store.resultRuleSetId).toBe('ru-a')

    store.selectRecordSet('rs-b')

    expect(store.result).toEqual(first)
    expect(store.resultRecordSetId).toBe('rs-a')
    expect(store.resultNotUpdated).toBe(true)
    expect(mocks.calculateAcademicPlan).toHaveBeenCalledTimes(1)
  })

  it('restores the sync flag when the user selects the result context again without refetching', async () => {
    const store = await mountWithOptions(['rs-a', 'rs-b'], ['ru-a', 'ru-b'])
    select(store, 'rs-a', 'ru-a')
    const first = planPayload({ completed_credits: 100.0 })
    mocks.calculateAcademicPlan.mockResolvedValueOnce(first)
    await store.calculate()

    store.selectRuleSet('ru-b')
    expect(store.resultNotUpdated).toBe(true)

    store.selectRuleSet('ru-a')

    expect(store.result).toEqual(first)
    expect(store.resultNotUpdated).toBe(false)
    expect(mocks.calculateAcademicPlan).toHaveBeenCalledTimes(1)
  })

  it('clears the selection, flags it stale and invalidates the request when a refresh drops it', async () => {
    const store = await mountWithOptions(['rs-a', 'rs-b'], ['ru-a', 'ru-b'])
    select(store, 'rs-a', 'ru-a')
    const plan = deferredPlan(false)

    const pending = store.calculate()
    await settleUntil(() => store.calculating)

    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-b'], ['ru-b']))
    await store.loadOptions()

    expect(store.selectedRecordSetId).toBeNull()
    expect(store.staleRecordSelection).toBe(true)
    expect(plan.signals[0].aborted).toBe(true)
    expect(store.calculating).toBe(false)

    plan.resolve(planPayload())
    await pending

    expect(store.result).toBeNull()
  })

  it('does not abort or mark stale when the refresh keeps the same selection', async () => {
    const store = await mountWithOptions(['rs-a'], ['ru-a'])
    const plan = deferredPlan()

    const pending = store.calculate()
    await settleUntil(() => store.calculating)

    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-a'], ['ru-a']))
    await store.loadOptions()

    expect(plan.signals[0].aborted).toBe(false)
    expect(store.calculating).toBe(true)
    expect(store.resultNotUpdated).toBe(false)

    const payload = planPayload({ completed_credits: 120.0 })
    plan.resolve(payload)
    await pending

    expect(store.result).toEqual(payload)
    expect(store.resultNotUpdated).toBe(false)
  })

  it('keeps the earlier result and marks it not updated when the new selection fails', async () => {
    const store = await mountWithOptions(['rs-a', 'rs-b'], ['ru-a', 'ru-b'])
    select(store, 'rs-a', 'ru-a')
    const first = planPayload({ completed_credits: 100.0 })
    mocks.calculateAcademicPlan.mockResolvedValueOnce(first)
    await store.calculate()

    store.selectRecordSet('rs-b')
    mocks.calculateAcademicPlan.mockRejectedValueOnce(
      new ApiError('规则集合不可用', {
        kind: 'http',
        status: 409,
        code: 'ACADEMIC_RULE_SET_UNAVAILABLE',
        requestId: 'req-plan-b',
      }),
    )
    await store.calculate()

    expect(store.result).toEqual(first)
    expect(store.resultRecordSetId).toBe('rs-a')
    expect(store.resultNotUpdated).toBe(true)
    expect(store.calculationError?.requestId).toBe('req-plan-b')
  })

  it('rebinds the result context and clears the stale flags on a successful recalculation', async () => {
    const store = await mountWithOptions(['rs-a', 'rs-b'], ['ru-a', 'ru-b'])
    select(store, 'rs-a', 'ru-a')
    mocks.calculateAcademicPlan.mockResolvedValueOnce(planPayload({ completed_credits: 100.0 }))
    await store.calculate()

    select(store, 'rs-b', 'ru-b')
    mocks.calculateAcademicPlan.mockRejectedValueOnce(
      new ApiError('规则集合不可用', {
        kind: 'http',
        status: 409,
        code: 'ACADEMIC_RULE_SET_UNAVAILABLE',
        requestId: 'req-plan-b',
      }),
    )
    await store.calculate()
    expect(store.calculationError).not.toBeNull()
    expect(store.resultNotUpdated).toBe(true)

    const second = planPayload({ completed_credits: 130.0 })
    mocks.calculateAcademicPlan.mockResolvedValueOnce(second)
    await store.calculate()

    expect(store.result).toEqual(second)
    expect(store.resultRecordSetId).toBe('rs-b')
    expect(store.resultRuleSetId).toBe('ru-b')
    expect(store.resultNotUpdated).toBe(false)
    expect(store.calculationError).toBeNull()
  })

  it('ignores repeated selections of the same id', async () => {
    const store = await mountWithOptions(['rs-a', 'rs-b'], ['ru-a', 'ru-b'])
    select(store, 'rs-a', 'ru-a')
    const plan = deferredPlan()

    const pending = store.calculate()
    await settleUntil(() => store.calculating)

    store.selectRecordSet('rs-a')
    store.selectRuleSet('ru-a')

    expect(plan.signals[0].aborted).toBe(false)
    expect(store.calculating).toBe(true)

    plan.resolve(planPayload())
    await pending
    expect(store.result).not.toBeNull()
  })
})

describe('academic store selection restore', () => {
  it('restores a valid url query after loading the options', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1', 'rs-2'], ['ru-1', 'ru-2']))
    const store = mountStore()

    const resolution = await store.restoreSelection({ record_set_id: 'rs-2', rule_set_id: 'ru-1' })

    expect(resolution.recordSetId).toBe('rs-2')
    expect(resolution.ruleSetId).toBe('ru-1')
    expect(resolution.staleRecordSelection).toBe(false)
    expect(store.selectedRecordSetId).toBe('rs-2')
    expect(store.selectedRuleSetId).toBe('ru-1')
  })

  it('clears an invalid url id and reports it as stale', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1', 'rs-2'], ['ru-1', 'ru-2']))
    const store = mountStore()

    const resolution = await store.restoreSelection({ record_set_id: 'gone', rule_set_id: 'ru-2' })

    expect(resolution.staleRecordSelection).toBe(true)
    expect(store.selectedRecordSetId).toBeNull()
    expect(store.staleRecordSelection).toBe(true)
    expect(store.selectedRuleSetId).toBe('ru-2')
    expect(store.staleRuleSelection).toBe(false)
  })

  it('treats arrays, empty strings and unknown types as invalid', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()

    await store.restoreSelection({ record_set_id: ['rs-1'], rule_set_id: '' })

    expect(store.staleRecordSelection).toBe(true)
    expect(store.staleRuleSelection).toBe(true)
  })

  it('preselects a lone ready option when the url carries no query', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()

    const resolution = await store.restoreSelection({})

    expect(resolution.staleRecordSelection).toBe(false)
    expect(store.selectedRecordSetId).toBe('rs-1')
    expect(store.selectedRuleSetId).toBe('ru-1')
  })

  it('never auto-selects when several options exist and the url is empty', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1', 'rs-2'], ['ru-1', 'ru-2']))
    const store = mountStore()

    await store.restoreSelection({})

    expect(store.selectedRecordSetId).toBeNull()
    expect(store.selectedRuleSetId).toBeNull()
  })

  it('reuses already loaded options without another request', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1', 'rs-2'], ['ru-1', 'ru-2']))
    const store = mountStore()
    await store.loadOptions()

    const resolution = await store.restoreSelection({ record_set_id: 'rs-1' })

    expect(mocks.fetchAcademicOptions).toHaveBeenCalledTimes(1)
    expect(resolution.recordSetId).toBe('rs-1')
  })
})

describe('academic store report snapshot', () => {
  interface DeferredPlan {
    promise: Promise<PlanningResult>
    resolve: (value: PlanningResult) => void
  }

  function deferredPlan(): DeferredPlan {
    let resolve!: (value: PlanningResult) => void
    const promise = new Promise<PlanningResult>((done) => {
      resolve = done
    })
    return { promise, resolve }
  }

  it('creates a snapshot for the accepted result with both source archives', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    const payload = planPayload()
    mocks.calculateAcademicPlan.mockResolvedValue(payload)
    await store.calculate()

    const snapshot = store.reportSnapshot
    expect(snapshot).not.toBeNull()
    expect(snapshot!.result).toEqual(payload)
    expect(snapshot!.result).not.toBe(payload)
    expect(snapshot!.record.id).toBe('rs-1')
    expect(snapshot!.record.name).toBe('课程记录 rs-1')
    expect(snapshot!.record.source_doc_id).toBe('doc-rs-1')
    expect(snapshot!.rule.id).toBe('ru-1')
    expect(snapshot!.rule.rule_version).toBe('v-ru-1')
    expect(snapshot!.rule.effective_from).toBe('2026-09-01')
    expect(snapshot!.record.id).toBe(store.resultRecordSetId)
    expect(snapshot!.rule.id).toBe(store.resultRuleSetId)
    expect(Number.isNaN(Date.parse(snapshot!.receivedAt))).toBe(false)
  })

  it('captures source metadata before awaiting the request and ignores in-place changes', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    const pending = deferredPlan()
    mocks.calculateAcademicPlan.mockReturnValue(pending.promise)
    const calculation = store.calculate()
    await settleUntil(() => store.calculating)

    // 请求仍在途：直接原地修改 options 里的同一个对象，模拟刷新/编辑污染。
    store.options!.record_sets[0].name = '请求期间被改名的记录'
    store.options!.rule_sets[0].rule_version = 'v-dirty'
    store.options!.rule_sets[0].major = '被改专业'

    pending.resolve(planPayload())
    await calculation

    expect(store.reportSnapshot).not.toBeNull()
    expect(store.reportSnapshot!.record.name).toBe('课程记录 rs-1')
    expect(store.reportSnapshot!.rule.rule_version).toBe('v-ru-1')
    expect(store.reportSnapshot!.rule.major).toBe('计算机科学与技术')
  })

  it('keeps the snapshot immutable after later options and result mutations', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    const payload = planPayload()
    mocks.calculateAcademicPlan.mockResolvedValue(payload)
    await store.calculate()

    expect(store.reportSnapshot).not.toBeNull()
    store.options!.record_sets[0].name = '刷新后的新名字'
    store.options!.rule_sets[0].rule_version = 'v-next'
    payload.required_credits = 999

    expect(store.reportSnapshot!.record.name).toBe('课程记录 rs-1')
    expect(store.reportSnapshot!.rule.rule_version).toBe('v-ru-1')
    expect(store.reportSnapshot!.result.required_credits).toBe(155)
  })

  it('does not let a stale response overwrite the previous snapshot', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1', 'rs-2'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()
    store.selectRecordSet('rs-1')

    const first = planPayload({ required_credits: 155 })
    mocks.calculateAcademicPlan.mockResolvedValueOnce(first)
    await store.calculate()
    const accepted = store.reportSnapshot
    expect(accepted).not.toBeNull()

    store.selectRecordSet('rs-2')
    const pending = deferredPlan()
    mocks.calculateAcademicPlan.mockReturnValueOnce(pending.promise)
    const stale = store.calculate()
    await settleUntil(() => store.calculating)

    // 响应返回前又切回 rs-1：本次请求属于 rs-2，不得写入结果或快照。
    store.selectRecordSet('rs-1')
    pending.resolve(planPayload({ required_credits: 999 }))
    await stale

    expect(store.reportSnapshot).toBe(accepted)
    expect(store.reportSnapshot!.result.required_credits).toBe(155)
    expect(store.result!.required_credits).toBe(155)
  })

  it('keeps the previous snapshot when recalculation fails', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    mocks.calculateAcademicPlan.mockResolvedValueOnce(planPayload())
    await store.calculate()
    const accepted = store.reportSnapshot

    mocks.calculateAcademicPlan.mockRejectedValueOnce(
      new ApiError('规则集合不可用', {
        kind: 'http',
        status: 409,
        code: 'ACADEMIC_RULE_SET_UNAVAILABLE',
        requestId: 'req-plan-report',
      }),
    )
    await store.calculate()

    expect(store.resultNotUpdated).toBe(true)
    expect(store.reportSnapshot).toBe(accepted)
    expect(store.reportSnapshot!.result.required_credits).toBe(155)
  })

  it('keeps the previous snapshot when the in-flight recalculation is cancelled', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    mocks.calculateAcademicPlan.mockResolvedValueOnce(planPayload())
    await store.calculate()
    const accepted = store.reportSnapshot

    const pending = deferredPlan()
    mocks.calculateAcademicPlan.mockReturnValueOnce(pending.promise)
    const calculation = store.calculate()
    await settleUntil(() => store.calculating)
    store.cancel()
    pending.resolve(planPayload({ required_credits: 999 }))
    await calculation

    expect(store.reportSnapshot).toBe(accepted)
    expect(store.reportSnapshot!.result.required_credits).toBe(155)
  })

  it('still shows the result but creates no snapshot when source metadata is missing', async () => {
    mocks.fetchAcademicOptions.mockResolvedValue(optionsPayload(['rs-1'], ['ru-1']))
    const store = mountStore()
    await store.loadOptions()

    // 选择了一个不在当前 options 里的 ID：计算本身可成功，但来源元信息缺失。
    store.selectedRecordSetId = 'rs-ghost'
    store.selectedRuleSetId = 'ru-1'
    mocks.calculateAcademicPlan.mockResolvedValue(planPayload())
    await store.calculate()

    expect(store.result).not.toBeNull()
    expect(store.resultRecordSetId).toBe('rs-ghost')
    expect(store.reportSnapshot).toBeNull()
  })
})
