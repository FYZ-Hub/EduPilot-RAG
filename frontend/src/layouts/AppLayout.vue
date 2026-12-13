<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { ArrowDown, Reading } from '@element-plus/icons-vue'

import AppNav from '@/components/common/AppNav.vue'
import { describeDatasetState } from '@/domain/demoState'
import { useDemoStore } from '@/stores/demo'
import { useDocumentsStore } from '@/stores/documents'
import { useHealthStore } from '@/stores/health'

const route = useRoute()
const health = useHealthStore()
const documents = useDocumentsStore()
const demo = useDemoStore()

const pageTitle = computed(() => (route.meta.title as string | undefined) ?? 'EduPilot')
/** 聊天页需要把顶栏与页脚计入固定高度预算；其余页面保持自然文档流。 */
const isChatRoute = computed(() => route.name === 'chat')

/**
 * 只挂载一份导航：桌面用侧栏，手机用底栏。
 * 避免同一路由出现两个 aria-current="page"，也避免隐藏导航进入键盘焦点。
 */
const MOBILE_QUERY = '(max-width: 767px)'
const supportsMediaQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
const isMobile = ref(supportsMediaQuery && window.matchMedia(MOBILE_QUERY).matches)
const mobileMedia = supportsMediaQuery ? window.matchMedia(MOBILE_QUERY) : null
const onMobileChange = (event: MediaQueryListEvent) => {
  isMobile.value = event.matches
}

onMounted(() => {
  mobileMedia?.addEventListener('change', onMobileChange)
})

onBeforeUnmount(() => {
  mobileMedia?.removeEventListener('change', onMobileChange)
})

/**
 * 顶部状态弹层：自管理展开状态，保证 aria-expanded / aria-controls 与真实 DOM 一致，
 * 并支持 Esc 关闭、点击外部关闭与焦点回退。
 */
const statusOpen = ref(false)
const statusButton = ref<HTMLButtonElement | null>(null)
const healthPanel = ref<HTMLElement | null>(null)

const closeStatus = () => {
  if (!statusOpen.value) return
  statusOpen.value = false
  statusButton.value?.focus()
}

const toggleStatus = () => {
  statusOpen.value = !statusOpen.value
  if (statusOpen.value) {
    void nextTick(() => healthPanel.value?.focus())
  }
}

const onDocumentPointerDown = (event: PointerEvent) => {
  if (!statusOpen.value) return
  const target = event.target as Node | null
  if (!target) return
  if (statusButton.value?.contains(target) || healthPanel.value?.contains(target)) return
  statusOpen.value = false
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
})

/** 状态圆点语义（不只用颜色表达，同时提供文字）。 */
const statusKind = computed(() => {
  if (health.connection === 'connected') {
    return health.data?.status === 'healthy' ? 'ok' : 'degraded'
  }
  return health.connection === 'error' ? 'down' : 'pending'
})

/**
 * 手机端紧凑入口文案：断连时如实显示「状态未知」，
 * 其余状态保持中性入口措辞，避免把未知状态说成可用或故障。
 */
const statusCompactText = computed(() =>
  health.connection === 'error' ? '状态未知' : '服务状态',
)

/** 资料层：只用真实文档列表，未就绪或查询失败时不展示任何数字。 */
const libraryText = computed(() => {
  if (documents.loaded) {
    return `可检索 ${documents.retrievableCount} / 共 ${documents.total}`
  }
  return documents.error ? '知识库概况暂不可用' : '正在读取知识库概况…'
})

const datasetText = computed(() => {
  const state = demo.state
  if (state) {
    return describeDatasetState(state).label
  }
  return demo.statusError ? '演示数据状态不可用' : '正在读取演示数据状态…'
})

onMounted(() => {
  void health.load()
  if (!documents.loaded) {
    void documents.load()
  }
  if (!demo.status) {
    void demo.loadStatus()
  }
})
</script>

<template>
  <div class="ep-shell">
    <a class="ep-skip-link" href="#main-content">跳到主要内容</a>

    <aside class="ep-sidebar">
      <RouterLink class="ep-brand" :to="{ name: 'home' }" aria-label="EduPilot 首页">
        <span class="ep-brand__mark" aria-hidden="true">
          <ElIcon :size="18"><Reading /></ElIcon>
        </span>
        <span class="ep-brand__text">
          <span class="ep-brand__name">EduPilot</span>
          <span class="ep-brand__subtitle">让学业规划有据可依</span>
        </span>
      </RouterLink>

      <p class="ep-sidebar__label">学习工作空间</p>
      <AppNav v-if="!isMobile" />

      <div class="ep-sidebar__footer" aria-label="资料与边界说明">
        <p class="ep-sidebar__footer-title">可信资料，清晰边界</p>
        <p class="ep-sidebar__footer-hint">演示资料均为虚构</p>
        <p class="ep-sidebar__footer-hint">回答可追溯至原文</p>
        <p class="ep-sidebar__footer-hint ep-sidebar__footer-hint--meta">
          {{ libraryText }} · {{ datasetText }}
        </p>
      </div>
    </aside>

    <div class="ep-main" :class="{ 'ep-main--chat': isChatRoute }">
      <header class="ep-topbar">
        <nav class="ep-breadcrumb" aria-label="当前位置">
          <span class="ep-breadcrumb__root">工作空间</span>
          <span class="ep-breadcrumb__sep" aria-hidden="true">/</span>
          <span class="ep-breadcrumb__current" aria-current="page">{{ pageTitle }}</span>
        </nav>

        <div class="ep-topbar__right">
          <div class="ep-status-wrap">
            <button
              ref="statusButton"
              type="button"
              class="ep-status"
              aria-label="后端状态详情"
              aria-haspopup="dialog"
              :aria-expanded="statusOpen ? 'true' : 'false'"
              aria-controls="ep-health-panel"
              @click="toggleStatus"
              @keydown.esc="closeStatus"
            >
                <span
                  class="ep-status__dot"
                  :class="`ep-status__dot--${statusKind}`"
                  aria-hidden="true"
                />
                <span class="ep-status__text">{{ health.connectionText }}</span>
                <span v-if="health.capabilitySummary" class="ep-status__hint">
                  {{ health.capabilitySummary }}
                </span>
                <!-- 手机端紧凑入口：断连显示「状态未知」，其余保持中性入口文案 -->
                <span class="ep-status__compact">{{ statusCompactText }}</span>
                <ElIcon class="ep-status__caret" :size="12"><ArrowDown /></ElIcon>
              </button>

            <div
              v-if="statusOpen"
              id="ep-health-panel"
              ref="healthPanel"
              class="ep-health-popover"
              role="dialog"
              aria-label="后端状态详情"
              tabindex="-1"
              @keydown.esc.stop="closeStatus"
            >
            <div class="ep-health" role="group" aria-label="后端状态分层详情">
              <p class="ep-health__title">后端状态详情</p>

              <section class="ep-health__layer">
                <p class="ep-health__layer-title">1. 连接</p>
                <p class="ep-health__row">
                  <span class="ep-health__label">后端进程</span>
                  <span class="ep-health__value">{{ health.connectionText }}</span>
                </p>
                <p v-if="health.data" class="ep-health__row">
                  <span class="ep-health__label">版本</span>
                  <span class="ep-health__value">{{ health.data.version }}</span>
                </p>
                <p v-if="health.serviceStatusText" class="ep-health__row">
                  <span class="ep-health__label">服务状态</span>
                  <span class="ep-health__value">{{ health.serviceStatusText }}</span>
                </p>
                <p v-if="health.connection === 'error'" class="ep-health__note">
                  {{ health.errorMessage ?? '无法读取后端状态。' }}
                </p>
                <ElButton v-if="health.connection === 'error'" size="small" @click="health.load()">
                  重新检测
                </ElButton>
              </section>

              <section v-if="health.capabilityRows.length" class="ep-health__layer">
                <p class="ep-health__layer-title">2. 能力</p>
                <p v-for="row in health.capabilityRows" :key="row.key" class="ep-health__row">
                  <span class="ep-health__label">{{ row.label }}</span>
                  <span class="ep-health__value" :data-state="row.state">{{ row.text }}</span>
                </p>
                <p v-if="health.chatHint" class="ep-health__note">{{ health.chatHint }}</p>
              </section>

              <section v-if="health.providerRows.length" class="ep-health__layer">
                <p class="ep-health__layer-title">3. Provider</p>
                <p v-for="row in health.providerRows" :key="row.key" class="ep-health__row">
                  <span class="ep-health__label">{{ row.label }}</span>
                  <span class="ep-health__value">
                    {{ row.text }}<span class="ep-health__detail">（{{ row.detail }}）</span>
                  </span>
                </p>
                <p class="ep-health__note">
                  「尚无成功调用证据」只表示还没发生成功调用，不代表 Provider 故障。
                </p>
              </section>

              <section class="ep-health__layer">
                <p class="ep-health__layer-title">4. 资料</p>
                <p class="ep-health__row">
                  <span class="ep-health__label">可检索文档</span>
                  <span class="ep-health__value">{{ libraryText }}</span>
                </p>
              </section>
            </div>
            </div>
          </div>
          <ElTag v-if="health.runModeLabel" size="small" effect="plain" disable-transitions>
            {{ health.runModeLabel }}
          </ElTag>
          <ElTag size="small" effect="plain" disable-transitions>演示数据均为虚构</ElTag>
        </div>
      </header>

      <main id="main-content" class="ep-content" tabindex="-1">
        <ElAlert
          v-if="health.connection === 'error'"
          class="ep-content__alert"
          type="error"
          :closable="false"
          show-icon
          title="后端服务不可连接"
        >
          <p class="ep-content__alert-text">写操作已禁用，只读页面仍可使用。</p>
          <ElButton size="small" @click="health.load()">重新检测</ElButton>
        </ElAlert>

        <div class="ep-content__inner">
          <RouterView />
        </div>

        <footer class="ep-footer">
          <span>EduPilot RAG · 智联栈</span>
          <span>虚构校园资料 · 证据驱动</span>
        </footer>
      </main>
    </div>

    <div v-if="isMobile" class="ep-bottom-nav">
      <AppNav />
    </div>
  </div>
</template>

<style scoped>
.ep-shell {
  display: grid;
  grid-template-columns: var(--ep-sidebar-width) minmax(0, 1fr);
  min-height: 100vh;
  background-color: var(--ep-color-page);
}

.ep-skip-link {
  position: absolute;
  left: var(--ep-space-4);
  top: -48px;
  z-index: 30;
  padding: var(--ep-space-2) var(--ep-space-3);
  border-radius: var(--ep-radius-control);
  background-color: var(--ep-color-primary);
  color: #fff;
  font-size: var(--ep-font-size-body);
  text-decoration: none;
}

.ep-skip-link:focus-visible {
  top: var(--ep-space-2);
}

.ep-sidebar {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-5);
  height: 100vh;
  padding: var(--ep-space-5) var(--ep-space-3) var(--ep-space-4);
  border-right: 1px solid var(--ep-color-border);
  background-color: var(--ep-color-surface);
}

.ep-brand {
  display: flex;
  align-items: center;
  gap: var(--ep-space-3);
  padding: 0 var(--ep-space-2);
  color: inherit;
  text-decoration: none;
}

.ep-brand:focus-visible {
  outline: none;
  box-shadow: var(--ep-focus-ring);
  border-radius: var(--ep-radius-control);
}

.ep-brand__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background-color: var(--ep-color-primary);
  color: #fff;
}

.ep-brand__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ep-brand__name {
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.2px;
  color: var(--ep-color-text);
}

.ep-brand__subtitle {
  font-size: 11px;
  line-height: 16px;
  color: var(--ep-color-text-muted);
}

.ep-sidebar__label {
  margin: 0;
  padding: 0 var(--ep-space-3);
  font-size: 11px;
  line-height: 16px;
  letter-spacing: 0.12em;
  color: var(--ep-color-text-muted);
}

.ep-sidebar__footer {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: auto;
  padding: var(--ep-space-4) var(--ep-space-3) 0;
  border-top: 1px solid var(--ep-color-border-light);
}

.ep-sidebar__footer-title {
  margin: 0 0 2px;
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  color: var(--ep-color-text-secondary);
}

.ep-sidebar__footer-hint {
  margin: 0;
  font-size: 11px;
  line-height: 18px;
  color: var(--ep-color-text-muted);
}

.ep-sidebar__footer-hint--meta {
  margin-top: var(--ep-space-2);
}

.ep-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 100vh;
}

.ep-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ep-space-4);
  min-height: var(--ep-topbar-height);
  padding: 0 var(--ep-content-padding);
  border-bottom: 1px solid var(--ep-color-border);
  background-color: var(--ep-color-page);
}

.ep-breadcrumb {
  display: flex;
  align-items: center;
  gap: var(--ep-space-2);
  font-size: var(--ep-font-size-hint);
  line-height: var(--ep-line-height-hint);
  color: var(--ep-color-text-muted);
}

.ep-breadcrumb__root {
  color: var(--ep-color-text-muted);
}

.ep-breadcrumb__current {
  color: var(--ep-color-text);
  font-weight: 500;
}

.ep-topbar__right {
  display: flex;
  align-items: center;
  gap: var(--ep-space-2);
  min-width: 0;
}

/* 状态入口与弹层：相对定位锚点，弹层展开时保持按钮可回焦 */
.ep-status-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.ep-health-popover {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 40;
  width: min(340px, calc(100vw - 32px));
  max-height: min(70vh, 560px);
  overflow-y: auto;
  padding: 18px;
  border: 1px solid var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  background-color: var(--ep-color-surface);
  box-shadow: 0 16px 40px rgba(24, 35, 52, 0.14);
  outline: none;
}

.ep-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 320px;
  min-height: 30px;
  padding: 4px 10px;
  border: 1px solid var(--ep-color-border);
  border-radius: 999px;
  background-color: var(--ep-color-surface);
  color: var(--ep-color-text-secondary);
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  cursor: pointer;
}

.ep-status:hover {
  border-color: #cbd6e8;
}

.ep-status:focus-visible {
  outline: none;
  box-shadow: var(--ep-focus-ring);
}

.ep-status__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: var(--ep-color-text-muted);
  flex-shrink: 0;
}

.ep-status__dot--ok {
  background-color: var(--ep-color-success);
}

.ep-status__dot--degraded {
  background-color: var(--ep-color-warning);
}

.ep-status__dot--down {
  background-color: var(--ep-color-danger);
}

.ep-status__dot--pending {
  background-color: var(--ep-color-text-muted);
}

.ep-status__compact {
  display: none;
}

.ep-status__text {
  color: var(--ep-color-text);
  white-space: nowrap;
}

.ep-status__hint {
  color: var(--ep-color-text-muted);
  white-space: nowrap;
}

.ep-status__caret {
  color: var(--ep-color-text-muted);
}

.ep-content {
  flex: 1;
  width: 100%;
  max-width: var(--ep-content-max-width);
  margin: 0 auto;
  padding: var(--ep-space-7) var(--ep-content-padding) var(--ep-space-4);
  outline: none;
}

.ep-content__alert {
  margin-bottom: var(--ep-space-4);
}

.ep-content__alert-text {
  margin: 0 0 var(--ep-space-2);
  font-size: var(--ep-font-size-hint);
}

.ep-content__inner {
  width: 100%;
}

/**
 * 聊天路由专用高度预算：顶栏 + 页脚都计入，内容区只负责分配剩余高度。
 * 其他路由不匹配 .ep-main--chat，保持自然文档流。
 */
@media (min-width: 768px) {
  .ep-main--chat {
    height: 100dvh;
    min-height: 0;
  }

  .ep-main--chat .ep-content {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
    padding-top: var(--ep-space-5);
    padding-bottom: 0;
    overflow-y: auto;
  }

  .ep-main--chat .ep-content__alert {
    flex: 0 0 auto;
  }

  .ep-main--chat .ep-content__inner {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
  }

  .ep-main--chat .ep-footer {
    flex: 0 0 auto;
    margin-top: var(--ep-space-3);
    padding: var(--ep-space-2) 0;
  }
}

.ep-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ep-space-4);
  margin-top: var(--ep-space-7);
  padding: var(--ep-space-3) 0 0;
  border-top: 1px solid var(--ep-color-border-light);
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  color: var(--ep-color-text-muted);
}

.ep-health {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
  font-size: var(--ep-font-size-hint);
}

.ep-health__title {
  margin: 0;
  font-size: var(--ep-font-size-body);
  font-weight: 600;
  color: var(--ep-color-text);
}

.ep-health__layer {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ep-health__layer-title {
  margin: 0 0 2px;
  font-size: var(--ep-font-size-meta);
  color: var(--ep-color-text-muted);
}

.ep-health__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--ep-space-3);
  margin: 0;
}

.ep-health__label {
  color: var(--ep-color-text-muted);
}

.ep-health__value {
  color: var(--ep-color-text);
  text-align: right;
}

.ep-health__value[data-state='unavailable'] {
  color: var(--ep-color-danger);
}

.ep-health__detail {
  color: var(--ep-color-text-muted);
}

.ep-health__note {
  margin: 0;
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  color: var(--ep-color-text-muted);
}

.ep-bottom-nav {
  display: none;
}

@media (max-width: 1199px) {
  .ep-sidebar {
    width: var(--ep-sidebar-width);
  }
}

@media (max-width: 1023px) {
  .ep-content {
    padding: var(--ep-space-6) var(--ep-content-padding-tablet) var(--ep-space-4);
  }

  .ep-topbar {
    padding: 0 var(--ep-content-padding-tablet);
  }
}

@media (max-width: 767px) {
  .ep-shell {
    display: block;
    overflow-x: clip;
    padding-bottom: calc(58px + env(safe-area-inset-bottom, 0));
  }

  .ep-sidebar {
    display: none;
  }

  .ep-topbar {
    position: sticky;
    top: 0;
    z-index: 10;
    min-height: 44px;
    padding: 0 var(--ep-content-padding-mobile);
    background-color: var(--ep-color-page);
  }

  .ep-topbar__right :deep(.el-tag) {
    display: none;
  }

  /* 手机端压缩状态入口宽度；完整分层详情仍由弹层承载 */
  .ep-topbar__right {
    flex-shrink: 1;
    min-width: 0;
    margin-left: auto;
  }

  .ep-status {
    max-width: 100%;
    padding: 4px 8px;
  }

  .ep-status__text,
  .ep-status__hint,
  .ep-status__caret {
    display: none;
  }

  .ep-status__compact {
    display: inline;
    font-size: 12px;
    color: var(--ep-color-text);
    white-space: nowrap;
  }

  .ep-status {
    max-width: 200px;
  }

  .ep-status__hint {
    display: none;
  }

  .ep-content {
    padding: var(--ep-space-4) var(--ep-content-padding-mobile) var(--ep-space-2);
  }

  .ep-footer {
    margin-top: var(--ep-space-5);
    padding-bottom: var(--ep-space-2);
  }

  .ep-bottom-nav {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 20;
    display: block;
    padding: 4px 6px calc(4px + env(safe-area-inset-bottom, 0));
    border-top: 1px solid var(--ep-color-border);
    background-color: var(--ep-color-surface);
  }

  .ep-bottom-nav :deep(.ep-nav) {
    flex-direction: row;
    gap: 2px;
    padding: 0;
  }

  .ep-bottom-nav :deep(.ep-nav__link) {
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-height: 44px;
    padding: 4px 0;
    border-radius: var(--ep-radius-control);
    font-size: 11px;
    line-height: 16px;
    text-align: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ep-status {
    transition: none;
  }
}
</style>
