<script setup lang="ts">
/**
 * 计算证据面板（UI_SPEC 7.5）：与 RAG 引用面板共用 :class:`SourceEvidenceCard`。
 *
 * 只展示 ``PlanningResult.evidence`` 的真实字段；按来源文件分组，默认折叠原文，
 * 全部证据仍可访问（不套用聊天的 10 条引用预算）。``focusedChunkId`` 由缺失必修课 /
 * 冲突提醒的「查看证据」按钮给出，用于展开所属分组、高亮并滚动到对应卡片 ——
 * **不**根据文本推断来源。
 */
import { computed, nextTick, ref, watch } from 'vue'

import type { PlanningEvidence } from '@/api/academic'
import SourceEvidenceCard from '@/components/common/SourceEvidenceCard.vue'

interface EvidenceGroup {
  key: string
  fileName: string
  documentVersion: string | null
  effectiveFrom: string | null
  items: PlanningEvidence[]
}

const props = withDefaults(
  defineProps<{
    evidence: PlanningEvidence[]
    focusedChunkId?: string | null
    /** 每次点击“查看证据”自增；同一 chunk 重复点击也重新展开/滚动。 */
    focusNonce?: number
  }>(),
  { focusedChunkId: null, focusNonce: 0 },
)

const emit = defineEmits<{ 'open-source': [item: PlanningEvidence] }>()

const rootRef = ref<HTMLElement | null>(null)

/** 按文件名 + 版本分组，保留后端返回的原始顺序。 */
const groups = computed<EvidenceGroup[]>(() => {
  const map = new Map<string, EvidenceGroup>()
  for (const item of props.evidence) {
    const key = `${item.file_name}\u0000${item.document_version ?? ''}`
    const group = map.get(key)
    if (group) {
      group.items.push(item)
    } else {
      map.set(key, {
        key,
        fileName: item.file_name,
        documentVersion: item.document_version,
        effectiveFrom: item.effective_from,
        items: [item],
      })
    }
  }
  return [...map.values()]
})

/**
 * 只在**本人**的卡片集合内查找（不依赖 document，也不依赖卡片是否已挂到 body）；
 * 找到后先展开所属分组，再滚动到可见区域。空 ID 或找不到对应卡片时什么都不做。
 */
async function revealFocused(chunkId: string | null | undefined): Promise<void> {
  if (!chunkId) {
    return
  }
  await nextTick()
  const selector = `[data-chunk-id="${chunkId.replace(/"/g, '\\"')}"]`
  const card = rootRef.value?.querySelector<HTMLElement>(selector)
  if (!card) {
    return
  }
  const details = card.closest('details')
  if (details) {
    details.open = true
  }
  if (typeof card.scrollIntoView === 'function') {
    card.scrollIntoView({ block: 'nearest' })
  }
}

// immediate：窄屏抽屉首次打开时 focusedChunkId 可能已经存在，挂载后也必须定位
watch(
  () => [props.focusedChunkId, props.focusNonce] as const,
  ([chunkId]) => void revealFocused(chunkId),
  { immediate: true },
)
</script>

<template>
  <section ref="rootRef" class="ep-planning-evidence" aria-label="计算证据" aria-live="polite">
    <h2 class="ep-planning-evidence__title">计算依据（{{ evidence.length }} 条）</h2>

    <p v-if="evidence.length === 0" class="ep-planning-evidence__empty">
      本次计算没有可展示的证据
    </p>

    <div v-else class="ep-planning-evidence__groups">
      <details
        v-for="group in groups"
        :key="group.key"
        class="ep-planning-evidence__group"
        data-testid="planning-evidence-group"
        open
      >
        <summary class="ep-planning-evidence__summary">
          <span class="ep-planning-evidence__file">{{ group.fileName }}</span>
          <span class="ep-planning-evidence__meta">
            <template v-if="group.documentVersion">版本 {{ group.documentVersion }} · </template>
            <template v-else>版本未标注 · </template>
            {{ group.items.length }} 条
          </span>
        </summary>

        <div class="ep-planning-evidence__cards">
          <SourceEvidenceCard
            v-for="item in group.items"
            :key="item.chunk_id"
            collapsible
            :chunk-id="item.chunk_id"
            :focused="focusedChunkId === item.chunk_id"
            :file-name="item.file_name"
            :document-version="item.document_version"
            :effective-from="item.effective_from"
            :page-number="item.page_number"
            :sheet-name="item.sheet_name"
            :row-start="item.row_start"
            :row-end="item.row_end"
            :section-title="item.section_title"
            :quote="item.quote"
            @open="emit('open-source', item)"
          />
        </div>
      </details>
    </div>
  </section>
</template>

<style scoped>
.ep-planning-evidence {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
  min-width: 0;
}

.ep-planning-evidence__title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ep-color-text-secondary);
}

.ep-planning-evidence__empty {
  margin: 0;
  padding: var(--ep-space-4);
  border: 1px dashed var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  color: var(--ep-color-text-muted);
  font-size: 13px;
  text-align: center;
}

.ep-planning-evidence__groups {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
}

.ep-planning-evidence__group {
  border: 1px solid var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  background: var(--ep-color-surface);
}

.ep-planning-evidence__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--ep-space-1) var(--ep-space-3);
  min-height: 44px;
  padding: var(--ep-space-2) var(--ep-space-4);
  cursor: pointer;
  list-style: none;
}

.ep-planning-evidence__summary::-webkit-details-marker {
  display: none;
}

.ep-planning-evidence__summary:focus-visible {
  outline: 2px solid var(--ep-color-primary);
  outline-offset: 2px;
}

.ep-planning-evidence__file {
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--ep-color-text-secondary);
  overflow-wrap: anywhere;
}

.ep-planning-evidence__meta {
  flex-shrink: 0;
  color: var(--ep-color-text-muted);
  font-size: 12px;
}

.ep-planning-evidence__cards {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-2);
  padding: 0 var(--ep-space-3) var(--ep-space-3);
}
</style>
