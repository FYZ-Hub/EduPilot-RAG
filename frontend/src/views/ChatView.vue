<script setup lang="ts">
/**
 * RAG 问答页面（UI_SPEC 6）。
 *
 * 能力门控：只有「后端连接成功 + ``capabilities.chat === 'ready'`` +
 * ``documents.counts.retrievable > 0`` + 问题合法 + 没有进行中的请求」才允许发送；
 * 任何情况下都不会为了演示伪造 ready、自动加载演示资料或调用真实模型。
 *
 * 回答正文、引用与原文全部通过 Vue 文本节点渲染，不做任何原始 HTML 注入。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'

import { MAX_CHAT_MESSAGE_CHARS, type ChatCitation } from '@/api/chat'
import { isNearBottom } from '@/domain/scroll'
import AcademicSelectionPanel from '@/components/academic/AcademicSelectionPanel.vue'
import ErrorAlert from '@/components/common/ErrorAlert.vue'
import SourceDrawer from '@/components/common/SourceDrawer.vue'
import ChatComposer from '@/components/chat/ChatComposer.vue'
import ChatDetailsDialog from '@/components/chat/ChatDetailsDialog.vue'
import MessageBubble from '@/components/chat/MessageBubble.vue'
import RetrievalScopePanel from '@/components/chat/RetrievalScopePanel.vue'
import { useAcademicStore } from '@/stores/academic'
import { useChatStore, type ChatFilterKey, type ChatTurnMessage } from '@/stores/chat'
import { useDocumentsStore } from '@/stores/documents'
import { useHealthStore } from '@/stores/health'

/** 只描述检索动作，不写死任何课程、日期或学分等事实。 */
const SUGGESTIONS = ['查询某门课程的学分要求', '查询某学期的考试安排', '查询某项教学管理规定']

interface Notice {
  tone: 'info' | 'warning' | 'error'
  title: string
  description: string
  action?: 'recheck' | 'knowledge'
}

const health = useHealthStore()
const documents = useDocumentsStore()
const chat = useChatStore()
const academic = useAcademicStore()

const scopePanel = ref<InstanceType<typeof RetrievalScopePanel> | null>(null)
const scrollElement = ref<HTMLElement | null>(null)
const autoFollow = ref(true)
const detailsOpen = ref(false)
const detailsMessage = ref<ChatTurnMessage | null>(null)
const sourceOpen = ref(false)
const sourceChunkId = ref<string | null>(null)
/** 学业规划选择面板默认收起：只有用户点开后才请求 options，避免聊天页默认多发请求。 */
const planningOpen = ref(false)

const connected = computed(() => health.connection === 'connected')
const backendDown = computed(() => health.connection === 'error')
const chatCapability = computed(() => health.capabilities?.chat ?? null)
const retrievable = computed(() => documents.counts.retrievable)
const bootstrapping = computed(
  () => health.connection === 'unknown' || health.connection === 'loading' || !documents.loaded,
)

const canAsk = computed(
  () => connected.value && chatCapability.value === 'ready' && retrievable.value > 0 && !bootstrapping.value,
)

/** 学业规划能力与问答能力相互独立：聊天模型未配置时，规则引擎计算仍然可用。 */
const planningCapability = computed(() => health.capabilities?.planning ?? null)
const canCalculate = computed(
  () =>
    planningCapability.value === 'ready' &&
    academic.selectedRecordSetId !== null &&
    academic.selectedRuleSetId !== null &&
    !chat.streaming &&
    !academic.calculating,
)
/** 答案下方「前往完整学业规划」入口；只在最近一条回答来自规则引擎时出现。 */
const planAnswerVisible = computed(() => {
  const last = chat.messages.at(-1)
  return last !== undefined && last.role === 'assistant' && last.answerSource === 'planning'
})

/**
 * 规划答案的跳转地址：必须携带本次计算使用的两个显式 ID，学业规划页才能恢复同一选择
 * （UI_SPEC 7.3 用 URL query 恢复选择）；缺失时退回不带参数的学业规划页。
 */
const planAnswerTarget = computed(() => {
  const selection = chat.messages.at(-1)?.planningSelection ?? null
  if (selection === null) {
    return { path: '/planning' }
  }
  return {
    path: '/planning',
    query: {
      record_set_id: selection.record_set_id,
      rule_set_id: selection.rule_set_id,
    },
  }
})

const disabledReason = computed(() => {
  if (backendDown.value) {
    return '后端服务不可连接，问答已禁用'
  }
  if (chatCapability.value === 'unconfigured') {
    return '大模型尚未配置：请在后端 .env 中配置后重启服务'
  }
  if (chatCapability.value === 'unavailable') {
    return '问答能力不可用，请重新检测后端状态'
  }
  if (retrievable.value === 0) {
    return '暂无可检索资料：请先前往知识库加载演示资料或上传文档'
  }
  return ''
})

const notice = computed<Notice | null>(() => {
  if (chat.validationError) {
    return { tone: 'warning', title: '无法提交问题', description: chat.validationError.message }
  }
  if (backendDown.value) {
    return {
      tone: 'error',
      title: '后端服务不可连接',
      description: '问答已禁用；请先在上方错误条中重新检测后端服务，本页不会尝试建立流式连接。',
      action: 'recheck',
    }
  }
  if (bootstrapping.value) {
    return null
  }
  if (chatCapability.value === 'unconfigured') {
    return {
      tone: 'info',
      title: '大模型尚未配置',
      description:
        '后端未配置大模型（capabilities.chat = unconfigured）。请在后端 .env 中配置 LLM_BASE_URL、LLM_API_KEY 与 LLM_MODEL 并重启服务；本页不会收集、保存或展示任何 API Key。',
    }
  }
  if (chatCapability.value === 'unavailable') {
    return {
      tone: 'error',
      title: '问答能力不可用',
      description: '后端返回 chat = unavailable，暂时无法发起问答。',
      action: 'recheck',
    }
  }
  if (retrievable.value === 0) {
    return {
      tone: 'warning',
      title: '暂无可检索资料',
      description: '知识库中还没有可检索（retrievable）的文档，问答已禁用；处理中或候选文档不计入。',
      action: 'knowledge',
    }
  }
  return null
})

/** 与消息气泡无关的失败（例如开流前的网络错误）在页面级展示。 */
const pageError = computed(() => {
  const last = chat.messages.at(-1)
  if (!chat.streamError) {
    return null
  }
  if (last && last.role === 'assistant' && last.errorCode !== null) {
    return null
  }
  return chat.streamError
})

/** 正在流式输出的助手消息；结束后由 messages 中的正式消息接管。 */
const liveMessage = computed<ChatTurnMessage | null>(() =>
  chat.streaming
    ? {
        id: 'live-answer',
        role: 'assistant',
        content: chat.streamingContent,
        outcome: null,
        citations: chat.citations,
        requestId: chat.requestId,
        reasonCode: chat.reasonCode,
        retryable: chat.retryable,
        errorCode: null,
        errorMessage: null,
        interrupted: false,
        stopped: false,
      }
    : null,
)

function onScroll(): void {
  const element = scrollElement.value
  if (!element) {
    return
  }
  autoFollow.value = isNearBottom({
    scrollTop: element.scrollTop,
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  })
}

async function scrollToBottom(): Promise<void> {
  await nextTick()
  const element = scrollElement.value
  if (element) {
    element.scrollTop = element.scrollHeight
  }
}

watch(
  () => chat.streamingContent,
  () => {
    if (autoFollow.value) {
      void scrollToBottom()
    }
  },
)

async function recheck(): Promise<void> {
  await Promise.all([health.load(), documents.load(), chat.loadOptions()])
}

async function onSubmit(): Promise<void> {
  autoFollow.value = true
  await chat.send()
}

/** 展开选择面板（首次展开才拉取 options）；不替用户做任何预选。 */
function openPlanning(): void {
  planningOpen.value = true
  if (academic.options === null && !academic.optionsLoading) {
    void academic.loadOptions()
  }
}

/**
 * 收起只隐藏面板：已选集合保留在 store，展开时不重复加载、不自动计算、不清空档案。
 */
function togglePlanning(): void {
  if (planningOpen.value) {
    planningOpen.value = false
    return
  }
  openPlanning()
}

async function onCalculate(): Promise<void> {
  const recordSetId = academic.selectedRecordSetId
  const ruleSetId = academic.selectedRuleSetId
  if (!recordSetId || !ruleSetId || !canCalculate.value) {
    return
  }
  autoFollow.value = true
  await chat.sendPlanning(recordSetId, ruleSetId)
}

async function onRetry(): Promise<void> {
  autoFollow.value = true
  await chat.retry()
}

function useSuggestion(text: string): void {
  chat.question = text
}

function onFilterUpdate(payload: { key: ChatFilterKey; value: string | number | null }): void {
  chat.updateFilter(payload.key, payload.value)
}

function openDetails(message: ChatTurnMessage): void {
  detailsMessage.value = message
  detailsOpen.value = true
}

function openSource(citation: ChatCitation): void {
  sourceChunkId.value = citation.chunk_id
  sourceOpen.value = true
}

async function copyAnswer(message: ChatTurnMessage): Promise<void> {
  const clipboard = navigator.clipboard
  if (!clipboard || typeof clipboard.writeText !== 'function') {
    // 不能声称复制成功：只提示不可用，绝不写入成功文案
    ElMessage.warning('当前浏览器不支持写入剪贴板，请手动选择回答文本复制')
    return
  }
  try {
    // 只复制回答正文，不含引用元数据、request_id 或检索详情
    await clipboard.writeText(message.content)
    ElMessage.success('已复制回答')
  } catch {
    ElMessage.warning('复制失败：浏览器未允许写入剪贴板')
  }
}

onMounted(() => {
  if (health.connection === 'unknown') {
    void health.load()
  }
  void documents.load()
  void chat.loadOptions()
})

onBeforeUnmount(() => {
  chat.stop()
  documents.stop()
})
</script>

<template>
  <section class="ep-view ep-chat">
    <div class="ep-view-head ep-chat__head">
      <div class="ep-chat__head-copy">
        <p class="ep-kicker">GROUNDED ANSWERS</p>
        <h1 class="ep-view-head__title">问答助手</h1>
        <p class="ep-view-head__sub">让每个答案，都能回到原文核对。</p>
      </div>
      <span class="ep-chat__retrievable">当前可检索文档：{{ retrievable }}</span>
    </div>

    <p v-if="bootstrapping" class="ep-chat__loading">正在读取后端能力与知识库状态…</p>

    <ElAlert
      v-if="notice"
      class="ep-chat__notice"
      :type="notice.tone"
      :closable="false"
      show-icon
      :title="notice.title"
    >
      <p class="ep-chat__notice-text">{{ notice.description }}</p>
      <div v-if="notice.action" class="ep-chat__notice-actions">
        <ElButton
          v-if="notice.action === 'recheck'"
          class="ep-chat__recheck"
          size="small"
          @click="recheck"
        >
          重新检测
        </ElButton>
        <RouterLink
          v-if="notice.action === 'knowledge'"
          class="ep-chat__notice-link"
          to="/knowledge"
        >
          前往知识库
        </RouterLink>
      </div>
    </ElAlert>

    <ErrorAlert
      v-if="pageError"
      class="ep-chat__error"
      :error="pageError"
      title="问答请求失败"
    >
      <!-- 开流前失败（网络 / HTTP / 协议错误）同样必须能手动重试，且绝不自动重试 -->
      <ElButton
        v-if="chat.canRetry"
        class="ep-chat__retry"
        size="small"
        @click="onRetry"
      >
        重试
      </ElButton>
    </ErrorAlert>

    <div class="ep-chat__layout">
      <div class="ep-chat__main">
        <div class="ep-chat__tools">
          <RetrievalScopePanel
            ref="scopePanel"
            :options="chat.options"
            :loading="chat.optionsLoading"
            :error="chat.optionsError"
            :filters="chat.filters"
            :active-filters="chat.activeFilters"
            @update="onFilterUpdate"
            @remove="chat.updateFilter($event, null)"
            @clear="chat.clearFilters()"
            @retry="chat.loadOptions()"
          />

          <section class="ep-chat__planning" data-testid="chat-planning">
            <div class="ep-chat__planning-head">
              <div class="ep-chat__planning-copy">
                <p class="ep-chat__planning-title">确定性学业规划</p>
                <p
                  v-if="planningCapability === 'ready' && !planningOpen"
                  class="ep-chat__planning-hint"
                >
                  规则引擎计算，按需展开
                </p>
              </div>
              <ElButton
                v-if="planningCapability === 'ready'"
                class="ep-chat__planning-toggle"
                data-testid="chat-planning-toggle"
                size="small"
                :aria-expanded="planningOpen ? 'true' : 'false'"
                :aria-controls="planningOpen ? 'chat-planning-body' : undefined"
                @click="togglePlanning"
              >
                {{ planningOpen ? '收起' : '选择课程记录与培养方案' }}
              </ElButton>
            </div>

            <p
              v-if="planningCapability !== 'ready'"
              class="ep-chat__planning-unavailable"
              data-testid="chat-planning-unavailable"
            >
              学业规划能力不可用（capabilities.planning =
              {{ planningCapability ?? 'unknown' }}），暂时无法计算学分缺口。
            </p>

            <div
              v-if="planningCapability === 'ready' && planningOpen"
              id="chat-planning-body"
              class="ep-chat__planning-body"
            >
              <p class="ep-chat__planning-hint">
                学分缺口由后端规则引擎按你显式选择的课程记录与培养方案计算，数字不经过大模型；答案会带上来源证据。
              </p>
              <AcademicSelectionPanel
              :options="academic.options"
              :loading="academic.optionsLoading"
              :error="academic.optionsError"
              :selected-record-set-id="academic.selectedRecordSetId"
              :selected-rule-set-id="academic.selectedRuleSetId"
              :disabled="chat.streaming || academic.calculating"
              @select-record="academic.selectRecordSet($event)"
              @select-rule="academic.selectRuleSet($event)"
              @retry="academic.loadOptions()"
            />
            <div class="ep-chat__planning-actions">
              <ElButton
                class="ep-chat__planning-calculate"
                data-testid="chat-planning-calculate"
                type="primary"
                size="small"
                :disabled="!canCalculate"
                :loading="chat.streaming"
                @click="onCalculate"
              >
                计算学分缺口
              </ElButton>
              <RouterLink class="ep-chat__planning-link" to="/planning">
                前往完整学业规划
              </RouterLink>
            </div>
            <p v-if="!canCalculate && !chat.streaming" class="ep-chat__planning-hint">
              请分别选择课程记录集与培养方案，再点击「计算学分缺口」；未选择时不会自动挑选。
            </p>
            </div>
          </section>
        </div>

        <div
          ref="scrollElement"
          class="ep-chat__scroll"
          :data-auto-follow="autoFollow ? 'on' : 'off'"
          @scroll="onScroll"
        >
          <div v-if="chat.messages.length === 0 && !chat.streaming" class="ep-chat__empty">
            <p class="ep-chat__empty-title">还没有问答记录</p>
            <div v-if="canAsk" class="ep-chat__suggestions">
              <button
                v-for="suggestion in SUGGESTIONS"
                :key="suggestion"
                type="button"
                class="ep-suggestion"
                @click="useSuggestion(suggestion)"
              >
                {{ suggestion }}
              </button>
            </div>
            <p v-else class="ep-chat__empty-hint">
              问答能力可用后，可以从建议问题开始；点击建议只会填入输入框。
            </p>
          </div>

          <MessageBubble
            v-for="message in chat.messages"
            :key="message.id"
            :message="message"
            :can-retry="chat.canRetry && message.id === chat.messages.at(-1)?.id"
            @select-citation="chat.selectCitation($event)"
            @open-source="openSource"
            @copy="copyAnswer(message)"
            @details="openDetails(message)"
            @retry="onRetry"
            @adjust-scope="scopePanel?.open()"
          />

          <MessageBubble
            v-if="liveMessage"
            :message="liveMessage"
            streaming
            @select-citation="chat.selectCitation($event)"
            @open-source="openSource"
            @copy="copyAnswer(liveMessage)"
            @details="openDetails(liveMessage)"
          />

          <p
            v-if="planAnswerVisible"
            class="ep-chat__answer-plan"
            data-testid="chat-plan-answer-link"
          >
            <RouterLink :to="planAnswerTarget"
              >该答案由规则引擎计算，前往完整学业规划查看全部证据 →</RouterLink
            >
          </p>
        </div>

        <div class="ep-chat__composer">
          <ChatComposer
            v-model="chat.question"
            :disabled="!canAsk"
            :disabled-reason="disabledReason"
            :streaming="chat.streaming"
            :max-chars="MAX_CHAT_MESSAGE_CHARS"
            @submit="onSubmit"
            @stop="chat.stop()"
          />
        </div>
      </div>
    </div>

    <ChatDetailsDialog v-model="detailsOpen" :message="detailsMessage" />
    <SourceDrawer v-model="sourceOpen" :chunk-id="sourceChunkId" />
  </section>
</template>

<style scoped>
.ep-chat {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
  /* 桌面端高度由 AppLayout 的聊天专用 flex 链分配（见 .ep-main--chat）；
     页面自身不再重复扣减 topbar / 内边距，避免与页脚预算互相矛盾。 */
  flex: 1 1 auto;
  min-height: 0;
}

.ep-chat__retrievable {
  color: var(--ep-color-text-secondary);
  font-size: 13px;
}

.ep-chat__loading {
  margin: 0;
  color: var(--ep-color-text-muted);
  font-size: 13px;
}

.ep-chat__notice-text {
  margin: 0 0 var(--ep-space-2);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.ep-chat__notice-actions {
  display: flex;
  gap: var(--ep-space-3);
  align-items: center;
}

.ep-chat__layout {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--ep-space-4);
  flex: 1;
  min-height: 0;
}

.ep-chat__main {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
  width: 100%;
  max-width: 1040px;
  min-width: 0;
  min-height: 0;
  /* 作为 layout 的剩余空间承接者：head / 工具 / 输入区定高，消息区吃掉剩余高度 */
  flex: 1 1 auto;
  /* 状态提示、规划面板变高时只压缩消息区，不把输入区顶出桌面首屏 */
  overflow: hidden;
}

.ep-chat__scroll {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-4);
  flex: 1 1 0;
  /* 保留最小高度：错误提示与回答不能被压成一条缝；面板展开时优先让整页可滚 */
  min-height: 120px;
  padding-right: var(--ep-space-1);
  overflow-y: auto;
  overflow-wrap: anywhere;
  scroll-behavior: smooth;
}

.ep-chat__empty {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
  padding: var(--ep-space-6);
  border: 1px dashed var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  text-align: center;
}

.ep-chat__empty-title {
  margin: 0;
  font-weight: 600;
}

.ep-chat__empty-hint {
  margin: 0;
  color: var(--ep-color-text-muted);
  font-size: 13px;
}

.ep-chat__suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ep-space-2);
  justify-content: center;
}

.ep-suggestion {
  padding: var(--ep-space-2) var(--ep-space-4);
  border: 1px solid var(--ep-color-border);
  border-radius: 999px;
  background: #fff;
  color: var(--ep-color-text);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
}

.ep-suggestion:hover {
  border-color: var(--ep-color-primary);
  color: var(--ep-color-primary);
}

.ep-chat__tools {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: var(--ep-space-3);
  align-items: stretch;
}

.ep-chat__tools > :first-child {
  flex: 0 1 280px;
  min-width: 220px;
}

.ep-chat__composer {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
}

.ep-chat__planning {
  display: flex;
  flex: 1 1 340px;
  flex-direction: column;
  gap: var(--ep-space-2);
  min-width: 0;
  padding: var(--ep-space-3) var(--ep-space-4);
  border: 1px solid var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  background: #fff;
}

.ep-chat__planning-head {
  display: flex;
  gap: var(--ep-space-3);
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
}

.ep-chat__planning-copy {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-1);
  min-width: 0;
}

.ep-chat__planning-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.ep-chat__planning-hint,
.ep-chat__planning-unavailable {
  margin: 0;
  color: var(--ep-color-text-muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.ep-chat__planning-body {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
}

.ep-chat__planning-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ep-space-3);
  align-items: center;
}

.ep-chat__planning-link,
.ep-chat__answer-plan a {
  color: var(--ep-color-primary);
  font-size: 13px;
}

.ep-chat__answer-plan {
  margin: 0;
  font-size: 13px;
}

@media (max-width: 1199px) {
  .ep-chat__main {
    max-width: none;
  }
}

@media (max-width: 767px) {
  .ep-chat,
  .ep-chat__head,
  .ep-chat__layout,
  .ep-chat__main,
  .ep-chat__scroll,
  .ep-chat__composer {
    box-sizing: border-box;
    width: 100%;
    max-width: 100%;
  }

  .ep-chat {
    gap: var(--ep-space-3);
    height: auto;
    min-height: 0;
  }

  .ep-chat__scroll {
    /* 手机端让消息区随内容自然增高，避免长回答被内部滚动截断 */
    flex: none;
    max-height: none;
  }

  .ep-chat__planning {
    padding: var(--ep-space-3);
  }

  .ep-chat__planning-head {
    flex-wrap: wrap;
  }

  /* 手机端输入区回到正常文档流：吸底会压住正文、引用和“完整规划”链接 */
  .ep-chat__composer {
    padding-top: var(--ep-space-2);
    padding-bottom: var(--ep-space-2);
  }

  /* 给固定底部导航留出高度，保证最后一条消息、证据与链接都能滚到导航上方 */
  .ep-chat {
    padding-bottom: calc(58px + env(safe-area-inset-bottom, 0));
  }
}

/* 晴蓝设计：页头与单栏会话布局 */
.ep-chat__head {
  flex: 0 0 auto;
  flex-direction: row;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--ep-space-4);
  margin-bottom: 0;
}

.ep-chat__head-copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.ep-chat__retrievable {
  flex-shrink: 0;
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  color: var(--ep-color-text-muted);
}

@media (min-width: 1200px) {
  .ep-chat__main {
    max-width: 1040px;
  }
}

@media (max-width: 1199px) {
  .ep-chat__main {
    max-width: none;
  }
}

@media (max-width: 767px) {
  .ep-chat__head {
    flex-direction: column;
    align-items: stretch;
    gap: var(--ep-space-2);
  }

  .ep-chat__tools {
    flex-direction: column;
  }

  .ep-chat__tools > :first-child {
    flex: none;
    min-width: 0;
  }

  .ep-chat__planning {
    flex: none;
  }
}
</style>
