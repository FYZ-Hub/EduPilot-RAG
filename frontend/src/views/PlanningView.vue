<script setup lang="ts">
/**
 * 学业规划页面（UI_SPEC 7）。
 *
 * 能力门控：``capabilities.planning === 'ready'`` 且后端可连接时才允许导入与计算；
 * 选项为空是合法 empty。页面**不**自动导入、不自动计算、不自动加载演示资料。
 *
 * 全部学分数字、缺口、缺失课程、冲突与证据都直接来自服务端 ``PlanningResult``；
 * 结果的归属由 ``resultRecordSetId`` / ``resultRuleSetId`` 决定，绝不用当前选择冒充。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'

import type { PlanningEvidence } from '@/api/academic'
import { readSelectionQuery, resolvePlanResultContext } from '@/domain/academic'
import {
  buildReportFileName,
  downloadHtmlFile,
  renderPlanningReportHtml,
} from '@/domain/planningReport'
import { printReportHtml, cancelActivePrint } from '@/domain/reportPrint'
import ErrorAlert from '@/components/common/ErrorAlert.vue'
import SourceDrawer from '@/components/common/SourceDrawer.vue'
import AcademicImportDialog from '@/components/academic/AcademicImportDialog.vue'
import AcademicSelectionPanel from '@/components/academic/AcademicSelectionPanel.vue'
import CategoryGapList from '@/components/academic/CategoryGapList.vue'
import ConflictWarningPanel from '@/components/academic/ConflictWarningPanel.vue'
import CreditSummary from '@/components/academic/CreditSummary.vue'
import MissingCourseList from '@/components/academic/MissingCourseList.vue'
import PlanningEvidencePanel from '@/components/academic/PlanningEvidencePanel.vue'
import { useAcademicStore } from '@/stores/academic'
import { useHealthStore } from '@/stores/health'

const route = useRoute()
const router = useRouter()
const health = useHealthStore()
const academic = useAcademicStore()

const recordsOpen = ref(false)
const rulesOpen = ref(false)
const focusedChunkId = ref<string | null>(null)
/** 每次“查看证据”都自增：同一 chunk 再次点击也能重新展开、滚动与高亮。 */
const focusRequest = ref(0)
const printing = ref(false)
const sourceOpen = ref(false)
const sourceChunkId = ref<string | null>(null)

const connected = computed(() => health.connection === 'connected')
const backendDown = computed(() => health.connection === 'error')
const planningCapability = computed(() => health.capabilities?.planning ?? null)
const bootstrapping = computed(
  () =>
    health.connection === 'unknown' ||
    health.connection === 'loading' ||
    academic.optionsLoading,
)

const canImport = computed(
  () => connected.value && planningCapability.value === 'ready' && !bootstrapping.value,
)

const canCalculate = computed(
  () =>
    connected.value &&
    planningCapability.value === 'ready' &&
    !bootstrapping.value &&
    !academic.calculating &&
    academic.selectedRecordSetId !== null &&
    academic.selectedRuleSetId !== null,
)

const staleSelection = computed(
  () => academic.staleRecordSelection || academic.staleRuleSelection,
)

const resultContext = computed(() =>
  resolvePlanResultContext(academic.options, academic.resultRecordSetId, academic.resultRuleSetId),
)

const missingCourses = computed(() => academic.result?.missing_required_courses ?? [])
const categoryGaps = computed(() => academic.result?.category_gaps ?? [])
const conflictWarnings = computed(() => academic.result?.conflict_warnings ?? [])
const evidence = computed(() => academic.result?.evidence ?? [])
/** 成功结果（可能为 null）；模板中只通过它读取 ``PlanningResult`` 字段。 */
const result = computed(() => academic.result)
const exportError = ref<string | null>(null)

/**
 * 导出报告的门控：只有「成功结果 + 快照 + 选择一致 + 结果未过期」同时成立才可导出。
 * 返回 ``null`` 表示可导出，否则给出简短原因。 */
const exportBlockedReason = computed<string | null>(() => {
  if (result.value === null) {
    return '请先选择两份资料并计算，成功后才能打印或导出报告。'
  }
  if (academic.calculating) {
    return '正在计算，完成后可导出。'
  }
  if (academic.optionsLoading) {
    return '正在刷新可选数据，稍后可导出。'
  }
  if (academic.resultNotUpdated) {
    return '当前结果未更新，导出已禁用。'
  }
  if (!resultContext.value.resolvable) {
    return '结果来源已失效，导出已禁用。'
  }
  const snapshot = academic.reportSnapshot
  if (snapshot === null) {
    return '缺少本次结果的档案信息，暂不能导出。'
  }
  if (
    snapshot.record.id !== academic.resultRecordSetId ||
    snapshot.rule.id !== academic.resultRuleSetId
  ) {
    return '报告快照与当前结果不一致，导出已禁用。'
  }
  if (
    academic.selectedRecordSetId !== academic.resultRecordSetId ||
    academic.selectedRuleSetId !== academic.resultRuleSetId
  ) {
    return '当前选择与结果不一致，请重新计算后再导出。'
  }
  return null
})

const canExportReport = computed(
  () => result.value !== null && exportBlockedReason.value === null,
)

const importDisabledReason = computed(() => {
  if (backendDown.value) {
    return '后端服务不可连接，导入已禁用。'
  }
  if (planningCapability.value !== 'ready') {
    return '规划能力不可用（capabilities.planning 不是 ready），导入已禁用。'
  }
  return '正在读取规划数据，稍后再试。'
})

/** 只有「缺失」或「单个非空字符串」才是规范 query 值；空串 / 数组 / null / 其它类型都必须清理。 */
function isCanonicalQueryValue(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && value.trim() !== '')
}

function canonicalQueryValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** 当前 URL 的两个选择字段都已经是规范形式。 */
function isCanonicalSelectionQuery(query: LocationQuery): boolean {
  return isCanonicalQueryValue(query.record_set_id) && isCanonicalQueryValue(query.rule_set_id)
}

function syncQuery(): void {
  const current = route.query
  const next: LocationQuery = { ...current }

  const record = academic.selectedRecordSetId
  const rule = academic.selectedRuleSetId

  if (record) {
    next.record_set_id = record
  } else {
    delete next.record_set_id
  }
  if (rule) {
    next.rule_set_id = rule
  } else {
    delete next.rule_set_id
  }

  // 非规范形式（数组 / 空串 / null）必须回写清理，不能因为「都归一化成没有」就跳过
  if (isCanonicalSelectionQuery(current) && sameSelectionQuery(current, next)) {
    return
  }
  void router.replace({ query: next })
}

function sameSelectionQuery(left: LocationQuery, right: LocationQuery): boolean {
  return (
    canonicalQueryValue(left.record_set_id) === canonicalQueryValue(right.record_set_id) &&
    canonicalQueryValue(left.rule_set_id) === canonicalQueryValue(right.rule_set_id)
  )
}

/** URL 与当前选择已经一致（含本页 replace 造成的回写），此时不得再次恢复或回写。 */
function queryMatchesSelection(): boolean {
  const input = readSelectionQuery(route.query)
  return (
    !input.record.malformed &&
    !input.rule.malformed &&
    input.record.value === academic.selectedRecordSetId &&
    input.rule.value === academic.selectedRuleSetId
  )
}

watch(
  () => [route.query.record_set_id, route.query.rule_set_id] as const,
  async () => {
    if (queryMatchesSelection()) {
      // 无关 query（如 tab）变化或本页回写：既不重新恢复选择，也不重复请求 options
      return
    }
    await academic.restoreSelection(route.query)
    syncQuery()
  },
)

watch(
  () => [academic.selectedRecordSetId, academic.selectedRuleSetId] as const,
  () => syncQuery(),
)

async function recheck(): Promise<void> {
  await health.load()
  await academic.loadOptions()
  syncQuery()
}

async function onCalculate(): Promise<void> {
  await academic.calculate()
}

function onFocusEvidence(chunkId: string): void {
  focusedChunkId.value = chunkId
  focusRequest.value += 1
}

/** 仅使用已接受的快照生成并下载 HTML；不重新计算、不发请求、不调用模型。 */
function onExportReport(): void {
  exportError.value = null
  const snapshot = academic.reportSnapshot
  if (snapshot === null || exportBlockedReason.value !== null) {
    return
  }
  try {
    const exportedAt = new Date()
    const html = renderPlanningReportHtml(snapshot, exportedAt)
    downloadHtmlFile(html, buildReportFileName(exportedAt))
  } catch {
    exportError.value = '报告下载失败，请重试；当前结果与选择不会丢失。'
  }
}

/** 浏览器打印另存 PDF：复用同一份报告 HTML，不重新计算、不请求规划接口。 */
async function onPrintReport(): Promise<void> {
  if (printing.value) {
    return
  }
  exportError.value = null
  const snapshot = academic.reportSnapshot
  if (snapshot === null || exportBlockedReason.value !== null) {
    return
  }
  printing.value = true
  try {
    const html = renderPlanningReportHtml(snapshot, new Date())
    await printReportHtml(html)
  } catch {
    exportError.value = '无法打开打印视图，请检查浏览器是否拦截了打印窗口后重试。'
  } finally {
    printing.value = false
  }
}

function onOpenSource(item: PlanningEvidence): void {
  sourceChunkId.value = item.chunk_id
  sourceOpen.value = true
}

async function bootstrap(): Promise<void> {
  const healthTask = health.connection === 'unknown' ? health.load() : Promise.resolve()
  await Promise.all([healthTask, academic.restoreSelection(route.query)])
  // 失效的 URL 字段必须被移除，即使两个选择都保持未选中
  syncQuery()
}

onMounted(() => {
  void bootstrap()
})

onBeforeUnmount(() => {
  cancelActivePrint()
  academic.cancel()
})
</script>

<template>
  <section class="ep-view ep-planning">
    <div class="ep-view-head ep-planning__head">
      <div class="ep-planning__head-copy">
        <p class="ep-kicker">ACADEMIC PLANNING</p>
        <h1 class="ep-view-head__title">学业规划</h1>
        <p class="ep-view-head__sub">核对已修学分，明确距离毕业还差什么。</p>
      </div>
      <div class="ep-view-head__actions">
        <ElButton
          class="ep-planning__import-records"
          :disabled="!canImport"
          @click="recordsOpen = true"
        >
          导入课程记录
        </ElButton>
        <ElButton
          class="ep-planning__import-rules"
          :disabled="!canImport"
          @click="rulesOpen = true"
        >
          导入培养规则
        </ElButton>
      </div>
    </div>

    <p class="ep-planning__badge">结果由确定性规则引擎计算；AI 仅负责解释</p>

    <p v-if="bootstrapping" class="ep-planning__loading" role="status" aria-live="polite">
      正在读取后端能力与规划选项…
    </p>

    <ElAlert
      v-if="backendDown"
      class="ep-planning__backend-error"
      type="error"
      :closable="false"
      show-icon
      title="后端服务不可连接"
    >
      <p class="ep-planning__notice-text">
        规划数据无法读取，导入与计算已禁用；请重新检测后端服务。
      </p>
      <ElButton class="ep-planning__recheck" size="small" @click="recheck">重新检测</ElButton>
    </ElAlert>

    <ElAlert
      v-else-if="!bootstrapping && planningCapability !== 'ready'"
      class="ep-planning__capability"
      type="error"
      :closable="false"
      show-icon
      title="规划能力不可用"
    >
      <p class="ep-planning__notice-text">
        后端返回 capabilities.planning =
        {{ planningCapability ?? '未知' }}，导入与计算已禁用。
      </p>
      <ElButton class="ep-planning__recheck" size="small" @click="recheck">重新检测</ElButton>
    </ElAlert>

    <p v-if="staleSelection" class="ep-planning__stale-notice" role="status" aria-live="polite">
      之前选择的数据已失效，请重新选择
    </p>

    <div class="ep-planning__workspace">
      <div class="ep-planning__stack">
    <div class="ep-card ep-planning__task">
      <div class="ep-planning__task-head">
        <div>
          <h2 class="ep-planning__task-title">选择数据并计算</h2>
          <p class="ep-planning__task-hint">
            先选课程记录集，再选培养方案；两者都显式选中后才能计算，页面不会自动挑选或自动计算。
          </p>
        </div>
        <span class="ep-planning__task-step">第 1 步</span>
      </div>

      <AcademicSelectionPanel
        :options="academic.options"
        :loading="academic.optionsLoading"
        :error="academic.optionsError"
        :selected-record-set-id="academic.selectedRecordSetId"
        :selected-rule-set-id="academic.selectedRuleSetId"
        :disabled="!canImport"
        @select-record="academic.selectRecordSet($event)"
        @select-rule="academic.selectRuleSet($event)"
        @retry="academic.loadOptions()"
      />

      <div class="ep-planning__actions">
        <ElButton
          class="ep-planning__calculate"
          type="primary"
          :loading="academic.calculating"
          :disabled="!canCalculate"
          @click="onCalculate"
        >
          开始计算
        </ElButton>
        <span v-if="bootstrapping" class="ep-planning__actions-hint">正在读取规划数据…</span>
        <span v-else-if="planningCapability !== 'ready'" class="ep-planning__actions-hint">
          规划能力不可用，暂时无法计算。
        </span>
        <span
          v-else-if="academic.selectedRecordSetId === null || academic.selectedRuleSetId === null"
          class="ep-planning__actions-hint"
        >
          请先选择课程记录集与培养方案规则。
        </span>
        <span v-else class="ep-planning__actions-hint">已就绪，点击「开始计算」。</span>
      </div>
    </div>

    <ErrorAlert
      v-if="academic.calculationError"
      class="ep-planning__calc-error"
      :error="academic.calculationError"
      title="计算失败"
    >
      <ElButton
        v-if="canCalculate"
        class="ep-planning__recalculate"
        size="small"
        @click="onCalculate"
      >
        重新计算
      </ElButton>
    </ErrorAlert>

    <p
      v-if="result && academic.resultNotUpdated"
      class="ep-planning__stale-result"
      aria-live="polite"
    >
      {{
        academic.calculationError
          ? '本次计算失败，当前结果未更新'
          : '当前结果未更新：所选数据与展示结果不一致'
      }}
    </p>

    <div
      v-if="!result && !bootstrapping"
      class="ep-card ep-planning__empty"
      data-testid="planning-empty"
    >
      <h2 class="ep-planning__empty-title">还没有计算结果</h2>
      <p class="ep-planning__empty-text">
        学分、缺口与缺失课程全部由确定性规则引擎计算；未点击计算前，这里不会显示任何数字。
      </p>
      <ol class="ep-planning__empty-steps">
        <li><span class="ep-planning__empty-index" aria-hidden="true">1</span>选择课程记录集</li>
        <li><span class="ep-planning__empty-index" aria-hidden="true">2</span>选择培养方案规则</li>
        <li><span class="ep-planning__empty-index" aria-hidden="true">3</span>点击「开始计算」，查看学分缺口与对应证据</li>
      </ol>
    </div>

    <section
      class="ep-card ep-planning__report"
      data-testid="planning-report-actions"
      aria-labelledby="planning-report-actions-title"
    >
      <div class="ep-planning__report-head">
        <div>
          <h2 id="planning-report-actions-title" class="ep-planning__report-title">核对报告</h2>
          <p class="ep-planning__report-hint">PDF 通过浏览器打印另存，保存位置由你选择。</p>
          <p class="ep-planning__report-hint">下载 HTML 报告，可通过浏览器打印或另存为 PDF。</p>
        </div>
        <div class="ep-planning__report-buttons">
          <ElButton
            type="primary"
            data-testid="planning-print"
            :loading="printing"
            :disabled="!canExportReport"
            @click="onPrintReport"
          >
            打印 / 保存 PDF
          </ElButton>
          <ElButton
            data-testid="planning-export"
            :disabled="!canExportReport"
            @click="onExportReport"
          >
            下载 HTML
          </ElButton>
        </div>
      </div>
      <p
        v-if="!canExportReport && exportBlockedReason"
        class="ep-planning__report-blocked"
        data-testid="planning-export-blocked"
      >
        {{ exportBlockedReason }}
      </p>
      <p v-if="exportError" class="ep-planning__report-error" role="alert">
        {{ exportError }}
      </p>
    </section>

    <template v-if="result">
      <header class="ep-planning__result-head">
        <h2 class="ep-planning__task-title">计算结果</h2>
        <span class="ep-planning__task-step">第 2 步</span>
      </header>

      <header class="ep-planning__result-context" aria-label="结果来源">
        <p class="ep-planning__result-record">
          课程记录：{{ resultContext.recordSet ? resultContext.recordSet.name : '数据来源已失效' }}
        </p>
        <p class="ep-planning__result-rule">
          培养方案：{{
            resultContext.ruleSet
              ? `${resultContext.ruleSet.name}（${resultContext.ruleSet.rule_version}）`
              : '数据来源已失效'
          }}
        </p>
        <p v-if="resultContext.resolvable" class="ep-planning__result-meta">
          专业 {{ resultContext.ruleSet?.major }} · 入学年份
          {{ resultContext.ruleSet?.admission_year }} · 规则版本
          {{ resultContext.ruleSet?.rule_version }}
        </p>
        <p v-else class="ep-planning__result-invalid">上一份结果的数据来源已失效</p>
      </header>

      <CreditSummary :result="result" />

      <ConflictWarningPanel
        :warnings="conflictWarnings"
        :evidence="evidence"
        @focus-evidence="onFocusEvidence"
      />

      <CategoryGapList :gaps="categoryGaps" />

      <MissingCourseList
        :courses="missingCourses"
        :evidence="evidence"
        @focus-evidence="onFocusEvidence"
      />

      <PlanningEvidencePanel
        :evidence="evidence"
        :focused-chunk-id="focusedChunkId"
        :focus-nonce="focusRequest"
        @open-source="onOpenSource"
      />
    </template>
      </div>

      <aside class="ep-planning__help" aria-label="计算前核对清单">
        <details class="ep-planning__help-details" :open="!result">
          <summary class="ep-planning__help-summary">计算前，先核对</summary>
          <p class="ep-planning__help-text">课程记录与培养方案共同决定计算结果。</p>
          <ol class="ep-planning__help-list">
            <li>
              <span class="ep-planning__help-index" aria-hidden="true">01</span>
              <div>
                <p class="ep-planning__help-item">记录是否完整</p>
                <p class="ep-planning__help-hint">确认已通过、在修与未通过课程均已记录。</p>
              </div>
            </li>
            <li>
              <span class="ep-planning__help-index" aria-hidden="true">02</span>
              <div>
                <p class="ep-planning__help-item">规则是否适用</p>
                <p class="ep-planning__help-hint">确认专业、入学年份与方案版本。</p>
              </div>
            </li>
            <li>
              <span class="ep-planning__help-index" aria-hidden="true">03</span>
              <div>
                <p class="ep-planning__help-item">结果需要核对</p>
                <p class="ep-planning__help-hint">查看原文证据，留意冲突与待确认提醒。</p>
              </div>
            </li>
          </ol>
          <p class="ep-planning__help-note">
            学分由确定性规则引擎计算，来源证据可追溯。结果供学业核对参考。
          </p>
        </details>
      </aside>
    </div>

    <AcademicImportDialog
      v-model="recordsOpen"
      kind="records"
      :disabled="!canImport"
      :disabled-reason="importDisabledReason"
    />
    <AcademicImportDialog
      v-model="rulesOpen"
      kind="rules"
      :disabled="!canImport"
      :disabled-reason="importDisabledReason"
    />

    <SourceDrawer v-model="sourceOpen" :chunk-id="sourceChunkId" />
  </section>
</template>

<style scoped>
.ep-planning {
  gap: var(--ep-space-4);
}

/* 结果主体单列全宽；帮助区在下方，不挤窄数字与证据 */
.ep-planning__workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--ep-space-5);
  align-items: start;
}

.ep-planning__stack {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-4);
  min-width: 0;
}

.ep-planning__help {
  padding: 0;
  border: 1px solid var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  background-color: var(--ep-color-surface);
}

.ep-planning__help-details {
  padding: var(--ep-space-4);
}

.ep-planning__help-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ep-space-2);
  cursor: pointer;
  font-size: var(--ep-font-size-section);
  line-height: var(--ep-line-height-section);
  font-weight: 600;
  list-style: none;
}

.ep-planning__help-summary::-webkit-details-marker {
  display: none;
}

.ep-planning__help-summary::after {
  content: '展开';
  flex-shrink: 0;
  font-size: var(--ep-font-size-meta);
  font-weight: 400;
  color: var(--ep-color-text-muted);
}

.ep-planning__help-details[open] > .ep-planning__help-summary::after {
  content: '收起';
}

.ep-planning__help-details:focus-visible {
  outline: 2px solid var(--ep-color-primary);
  outline-offset: 2px;
}

.ep-planning__help-title {
  margin: 0;
  font-size: var(--ep-font-size-section);
  line-height: var(--ep-line-height-section);
  font-weight: 600;
}

.ep-planning__help-text {
  margin: var(--ep-space-1) 0 var(--ep-space-3);
  font-size: var(--ep-font-size-hint);
  line-height: var(--ep-line-height-hint);
  color: var(--ep-color-text-muted);
}

.ep-planning__help-list {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.ep-planning__help-list li {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: var(--ep-space-2);
}

.ep-planning__help-index {
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  font-weight: 600;
  color: var(--ep-color-primary);
}

.ep-planning__help-item {
  margin: 0;
  font-size: var(--ep-font-size-body);
  line-height: var(--ep-line-height-body);
  font-weight: 600;
}

.ep-planning__help-hint {
  margin: 2px 0 0;
  font-size: var(--ep-font-size-hint);
  line-height: var(--ep-line-height-hint);
  color: var(--ep-color-text-muted);
}

.ep-planning__help-note {
  margin: var(--ep-space-3) 0 0;
  padding-top: var(--ep-space-3);
  border-top: 1px solid var(--ep-color-border-light);
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  color: var(--ep-color-text-muted);
}

@media (max-width: 1023px) {
  .ep-planning__empty-steps {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* 任务区：选择 + 计算合成一个明确步骤 */
.ep-planning__task {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-4);
}

.ep-planning__task-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--ep-space-3);
}

.ep-planning__task-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 600;
}

.ep-planning__task-hint {
  margin: 2px 0 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--ep-color-text-muted);
  overflow-wrap: anywhere;
}

.ep-planning__task-step {
  flex-shrink: 0;
  padding: 2px var(--ep-space-2);
  border-radius: 999px;
  background-color: var(--ep-color-primary-soft);
  color: var(--ep-color-primary);
  font-size: 12px;
  font-weight: 600;
}

.ep-planning__result-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ep-space-3);
}

/* 报告操作区：始终可见；无结果时按钮禁用并说明原因 */
.ep-planning__report {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-2);
}

.ep-planning__report-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--ep-space-3);
  flex-wrap: wrap;
}

.ep-planning__report-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 600;
}

.ep-planning__report-hint {
  margin: 2px 0 0;
  color: var(--ep-color-text-muted);
  font-size: 13px;
  line-height: 20px;
}

.ep-planning__report-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ep-space-2);
}

.ep-planning__report-blocked {
  margin: 0;
  color: var(--ep-color-warning);
  font-size: 13px;
  line-height: 20px;
}

.ep-planning__report-error {
  margin: 0;
  color: var(--ep-color-danger);
  font-size: 13px;
  line-height: 20px;
}

@media (max-width: 767px) {
  .ep-planning__report-head {
    flex-direction: column;
  }

  .ep-planning__report-buttons {
    width: 100%;
  }

  .ep-planning__report-buttons :deep(.el-button) {
    flex: 1 1 0;
    margin-left: 0;
  }
}

/* 计算前空态：只给步骤，不展示任何数字 */
.ep-planning__empty {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-2);
  border-style: dashed;
}

.ep-planning__empty-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 600;
}

.ep-planning__empty-text {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--ep-color-text-muted);
}

.ep-planning__empty-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ep-space-2);
  margin: var(--ep-space-1) 0 0;
  padding: 0;
  list-style: none;
}

.ep-planning__empty-steps li {
  display: flex;
  align-items: flex-start;
  gap: var(--ep-space-2);
  font-size: 13px;
  line-height: 20px;
  color: var(--ep-color-text-secondary);
  overflow-wrap: anywhere;
}

.ep-planning__empty-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  margin-top: 1px;
  border-radius: 50%;
  background-color: var(--ep-color-surface-subtle);
  border: 1px solid var(--ep-color-border);
  color: var(--ep-color-text-muted);
  font-size: 11px;
  font-weight: 700;
}

/* 固定标签：强调结果来自确定性规则引擎（UI_SPEC 7.5） */
.ep-planning__badge {
  display: inline-block;
  align-self: flex-start;
  margin: 0;
  padding: var(--ep-space-1) var(--ep-space-3);
  border: 1px solid var(--ep-color-evidence);
  border-radius: 999px;
  background: var(--ep-color-evidence-soft);
  color: var(--ep-color-evidence);
  font-size: 12px;
  font-weight: 600;
}

.ep-planning__loading,
.ep-planning__actions-hint,
.ep-planning__notice-text {
  margin: 0;
  color: var(--ep-color-text-muted);
  font-size: 13px;
}

.ep-planning__stale-notice {
  margin: 0;
  padding: var(--ep-space-2) var(--ep-space-3);
  border: 1px solid var(--ep-color-warning, #f59e0b);
  border-radius: var(--ep-radius-card);
  background: var(--ep-color-warning-soft, #fffbeb);
  color: var(--ep-color-warning-text, #b45309);
  font-size: 13px;
}

.ep-planning__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ep-space-3);
}

.ep-planning__stale-result {
  margin: 0;
  padding: var(--ep-space-2) var(--ep-space-3);
  border: 1px solid var(--ep-color-warning, #f59e0b);
  border-radius: var(--ep-radius-card);
  background: var(--ep-color-warning-soft, #fffbeb);
  color: var(--ep-color-warning-text, #b45309);
  font-size: 13px;
}

.ep-planning__result-context {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-1);
  padding: var(--ep-space-3) var(--ep-space-4);
  border: 1px solid var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  background: var(--ep-color-surface-subtle);
}

.ep-planning__result-context p {
  margin: 0;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.ep-planning__result-meta {
  color: var(--ep-color-text-muted);
  font-size: 12px;
}

.ep-planning__result-invalid {
  color: var(--ep-color-warning-text, #b45309);
  font-weight: 600;
}

@media (max-width: 767px) {
  .ep-planning__actions {
    align-items: stretch;
  }

  .ep-planning__actions .el-button {
    width: 100%;
  }
}

/* 晴蓝设计：页头与操作区 */
.ep-planning__head {
  flex-direction: row;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--ep-space-4);
}

.ep-planning__head-copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.ep-view-head__actions {
  display: flex;
  align-items: center;
  gap: var(--ep-space-2);
  flex-shrink: 0;
}

@media (max-width: 767px) {
  .ep-planning__head {
    flex-direction: column;
    align-items: stretch;
    gap: var(--ep-space-3);
  }

  .ep-view-head__actions {
    flex-wrap: wrap;
  }
}
</style>
