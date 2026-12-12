<script setup lang="ts">
/**
 * 首页（UI_SPEC 第 8 节）。
 *
 * 结构参照《EduPilot RAG｜晴蓝·学业工作台》：
 * 页头（kicker + 标题 + 一句话说明）、hero（左文案右流程）、三个任务入口、
 * 一行资料概况。没有背景光斑、连线和入场动画。
 *
 * 数据真实性：所有数字只读现有 Pinia store（``documents`` / ``health``）；
 * 加载中或读取失败时显示文字说明，绝不编造数量。本页不发起任何网络请求，
 * 加载由 AppLayout 统一负责，避免重复拉取。
 */
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { ChatDotRound, DataAnalysis, FolderOpened } from '@element-plus/icons-vue'

import { useDocumentsStore } from '@/stores/documents'
import { useHealthStore } from '@/stores/health'

type CapabilityKey = 'documents' | 'chat' | 'planning'

interface CapabilityCard {
  key: CapabilityKey
  route: 'knowledge' | 'chat' | 'planning'
  label: string
  description: string
  cta: string
  icon: typeof FolderOpened
}

const health = useHealthStore()
const documents = useDocumentsStore()

/** 三项核心能力，顺序与主导航一致（UI_SPEC 2.3）。 */
const cards: CapabilityCard[] = [
  {
    key: 'documents',
    route: 'knowledge',
    label: '知识库管理',
    description: '导入课程资料，统一解析、切片与索引；来源随时可预览。',
    cta: '打开知识库',
    icon: FolderOpened,
  },
  {
    key: 'chat',
    route: 'chat',
    label: 'RAG 问答',
    description: '只依据检索到的原文回答，引用可定位到页码、章节或工作表行。',
    cta: '开始问答',
    icon: ChatDotRound,
  },
  {
    key: 'planning',
    route: 'planning',
    label: '学业规划',
    description: '由确定性规则引擎计算学分缺口与冲突，多源资料交叉核对。',
    cta: '查看规划',
    icon: DataAnalysis,
  },
]

/** 能力状态文案：三态，不使用「故障」这类断言。 */
const CAPABILITY_TEXT: Record<string, string> = {
  ready: '可用',
  unconfigured: '未配置',
  unavailable: '不可用',
}

function capabilityText(key: CapabilityKey): string {
  if (health.connection === 'error') {
    return '后端不可连接'
  }
  const state = health.capabilities?.[key]
  if (!state) {
    return '正在检测'
  }
  return CAPABILITY_TEXT[state] ?? '状态未知'
}

function capabilityReady(key: CapabilityKey): boolean {
  return health.capabilities?.[key] === 'ready'
}

/** 资料数量只取真实文档列表；未就绪或查询失败时不给任何数字。 */
const libraryValue = computed(() =>
  documents.loaded ? `${documents.retrievableCount} / ${documents.total}` : '—',
)

const libraryNote = computed(() => {
  if (documents.loaded) {
    const base = `共 ${documents.total} 份资料，其中 ${documents.retrievableCount} 份可检索`
    return documents.academicReadyCount > 0
      ? `${base}，${documents.academicReadyCount} 份学业资料已就绪（仅用于规划）`
      : base
  }
  return documents.error ? '知识库概况暂不可用' : '正在读取知识库概况…'
})

const connectionText = computed(() => health.connectionText)
</script>

<template>
  <div class="ep-home">
    <header class="ep-view-head">
      <p class="ep-kicker">学业工作台</p>
      <h1 class="ep-view-head__title">把资料读懂，把学业理清。</h1>
      <p class="ep-view-head__sub">从可信资料出发，找到答案，再核对你的学业进度。</p>
    </header>

    <section class="ep-home__hero" aria-labelledby="ep-home-hero-title">
      <div class="ep-home__hero-copy">
        <h2 id="ep-home-hero-title" class="ep-home__hero-title">
          先选资料，再问问题，最后核对学业。
        </h2>
        <p class="ep-home__hero-text">
          知识库负责解析与切片，问答只依据检索到的原文作答，学分缺口由确定性规则引擎计算。
        </p>
        <div class="ep-home__actions">
          <RouterLink class="ep-btn ep-btn--primary" :to="{ name: 'knowledge' }">
            进入知识库
          </RouterLink>
          <RouterLink class="ep-btn" :to="{ name: 'chat' }">开始问答</RouterLink>
        </div>
      </div>

      <ol class="ep-home__flow" aria-label="使用流程">
        <li class="ep-home__flow-step">
          <span class="ep-home__flow-index" aria-hidden="true">01</span>
          <span class="ep-home__flow-body">
            <span class="ep-home__flow-title">导入资料</span>
            <span class="ep-home__flow-note">PDF / DOCX / XLSX 统一解析切片</span>
          </span>
        </li>
        <li class="ep-home__flow-step">
          <span class="ep-home__flow-index" aria-hidden="true">02</span>
          <span class="ep-home__flow-body">
            <span class="ep-home__flow-title">依据证据问答</span>
            <span class="ep-home__flow-note">回答带引用，可回到原文定位</span>
          </span>
        </li>
        <li class="ep-home__flow-step">
          <span class="ep-home__flow-index" aria-hidden="true">03</span>
          <span class="ep-home__flow-body">
            <span class="ep-home__flow-title">计算学业缺口</span>
            <span class="ep-home__flow-note">规则引擎确定性计算，不经大模型心算</span>
          </span>
        </li>
      </ol>
    </section>

    <section class="ep-home__section" aria-labelledby="ep-home-tasks-title">
      <div class="ep-home__section-head">
        <h2 id="ep-home-tasks-title">选择你要完成的任务</h2>
        <p>三个入口，各司其职。</p>
      </div>

      <div class="ep-home__tasks">
        <article v-for="card in cards" :key="card.key" class="ep-home__task">
          <span class="ep-home__task-icon" aria-hidden="true">
            <ElIcon :size="20"><component :is="card.icon" /></ElIcon>
          </span>
          <div class="ep-home__task-body">
            <h3 class="ep-home__task-title">{{ card.label }}</h3>
            <p class="ep-home__task-text">{{ card.description }}</p>
          </div>
          <span class="ep-home__task-state" :data-state="health.capabilities?.[card.key] ?? 'unknown'">
            {{ capabilityText(card.key) }}
          </span>
          <RouterLink
            class="ep-home__task-link"
            :to="{ name: card.route }"
            :data-ready="capabilityReady(card.key)"
          >
            {{ card.cta }}
            <span aria-hidden="true">→</span>
          </RouterLink>
        </article>
      </div>
    </section>

    <section class="ep-home__overview" aria-label="资料概况">
      <div class="ep-home__overview-head">
        <span class="ep-home__overview-dot" aria-hidden="true" />
        <span>资料概况</span>
        <span class="ep-home__overview-connection">{{ connectionText }}</span>
      </div>
      <dl class="ep-home__stats">
        <div class="ep-home__stat">
          <dt>已就绪</dt>
          <dd v-if="documents.loaded">{{ documents.counts.ready }}</dd>
          <dd v-else>—</dd>
        </div>
        <div class="ep-home__stat">
          <dt>学业资料已就绪</dt>
          <dd v-if="documents.loaded">{{ documents.counts.academic_ready }}</dd>
          <dd v-else>—</dd>
        </div>
        <div class="ep-home__stat">
          <dt>处理中</dt>
          <dd v-if="documents.loaded">{{ documents.counts.processing }}</dd>
          <dd v-else>—</dd>
        </div>
        <div class="ep-home__stat">
          <dt>处理失败</dt>
          <dd v-if="documents.loaded">{{ documents.counts.failed }}</dd>
          <dd v-else>—</dd>
        </div>
        <div class="ep-home__stat">
          <dt>可检索切片文档</dt>
          <dd>{{ libraryValue }}</dd>
        </div>
      </dl>
      <p class="ep-home__overview-note">
        {{ libraryNote }}；问答能力：{{ capabilityText('chat') }}。
      </p>
    </section>
  </div>
</template>

<style scoped>
.ep-home {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-6);
}

.ep-home__hero {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: var(--ep-space-7);
  align-items: center;
  padding: var(--ep-space-7);
  border: 1px solid var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  background-color: var(--ep-color-surface);
}

.ep-home__hero-copy {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
  min-width: 0;
}

.ep-home__hero-title {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
  font-weight: 600;
  letter-spacing: -0.2px;
  color: var(--ep-color-text);
}

.ep-home__hero-text {
  margin: 0;
  max-width: 46ch;
  font-size: var(--ep-font-size-body);
  line-height: var(--ep-line-height-body);
  color: var(--ep-color-text-secondary);
}

.ep-home__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ep-space-3);
  margin-top: var(--ep-space-2);
}

.ep-home__flow {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.ep-home__flow-step {
  display: flex;
  align-items: flex-start;
  gap: var(--ep-space-3);
  padding: var(--ep-space-3);
  border: 1px solid var(--ep-color-border-light);
  border-radius: var(--ep-radius-control);
  background-color: var(--ep-color-surface-subtle);
}

.ep-home__flow-index {
  flex-shrink: 0;
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  font-weight: 600;
  color: var(--ep-color-primary);
  padding-top: 1px;
}

.ep-home__flow-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ep-home__flow-title {
  font-size: var(--ep-font-size-body);
  line-height: var(--ep-line-height-body);
  font-weight: 500;
  color: var(--ep-color-text);
}

.ep-home__flow-note {
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  color: var(--ep-color-text-muted);
}

.ep-home__section {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
}

.ep-home__section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--ep-space-3);
}

.ep-home__section-head h2 {
  margin: 0;
  font-size: var(--ep-font-size-section);
  line-height: var(--ep-line-height-section);
  font-weight: 600;
  color: var(--ep-color-text);
}

.ep-home__section-head p {
  margin: 0;
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  color: var(--ep-color-text-muted);
}

.ep-home__tasks {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ep-space-4);
}

.ep-home__task {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-2);
  padding: var(--ep-space-5);
  border: 1px solid var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  background-color: var(--ep-color-surface);
}

.ep-home__task-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background-color: var(--ep-color-primary-soft);
  color: var(--ep-color-primary);
}

.ep-home__task-body {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-1);
  min-width: 0;
}

.ep-home__task-title {
  margin: 0;
  font-size: var(--ep-font-size-body);
  line-height: var(--ep-line-height-body);
  font-weight: 600;
  color: var(--ep-color-text);
}

.ep-home__task-text {
  margin: 0;
  font-size: var(--ep-font-size-hint);
  line-height: var(--ep-line-height-hint);
  color: var(--ep-color-text-secondary);
}

.ep-home__task-state {
  align-self: flex-start;
  padding: 1px 8px;
  border-radius: 999px;
  background-color: var(--ep-color-surface-subtle);
  color: var(--ep-color-text-muted);
  font-size: 11px;
  line-height: 18px;
}

.ep-home__task-state[data-state='ready'] {
  background-color: var(--ep-color-evidence-soft);
  color: var(--ep-color-evidence);
}

.ep-home__task-state[data-state='unavailable'] {
  background-color: var(--ep-color-danger-soft);
  color: var(--ep-color-danger);
}

.ep-home__task-link {
  margin-top: auto;
  padding-top: var(--ep-space-2);
  font-size: var(--ep-font-size-hint);
  line-height: var(--ep-line-height-hint);
  font-weight: 500;
  color: var(--ep-color-primary);
  text-decoration: none;
}

.ep-home__task-link:hover {
  text-decoration: underline;
}

.ep-home__task-link:focus-visible {
  outline: none;
  box-shadow: var(--ep-focus-ring);
  border-radius: 4px;
}

.ep-home__overview {
  display: flex;
  flex-direction: column;
  gap: var(--ep-space-3);
  padding: var(--ep-space-4) var(--ep-space-5);
  border: 1px solid var(--ep-color-border);
  border-radius: var(--ep-radius-card);
  background-color: var(--ep-color-surface);
}

.ep-home__overview-head {
  display: flex;
  align-items: center;
  gap: var(--ep-space-2);
  font-size: var(--ep-font-size-hint);
  line-height: var(--ep-line-height-hint);
  color: var(--ep-color-text-secondary);
}

.ep-home__overview-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background-color: var(--ep-color-evidence);
}

.ep-home__overview-connection {
  margin-left: auto;
  font-size: var(--ep-font-size-meta);
  color: var(--ep-color-text-muted);
}

.ep-home__stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--ep-space-4);
  margin: 0;
}

.ep-home__stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ep-home__stat dt {
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  color: var(--ep-color-text-muted);
}

.ep-home__stat dd {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
  font-weight: 600;
  color: var(--ep-color-text);
}

.ep-home__overview-note {
  margin: 0;
  font-size: var(--ep-font-size-meta);
  line-height: var(--ep-line-height-meta);
  color: var(--ep-color-text-muted);
}

@media (max-width: 1023px) {
  .ep-home__hero {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ep-space-5);
    padding: var(--ep-space-5);
  }

  .ep-home__tasks {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .ep-home {
    gap: var(--ep-space-5);
  }

  .ep-home__hero {
    padding: var(--ep-space-4);
  }

  .ep-home__hero-title {
    font-size: 20px;
    line-height: 28px;
  }

  .ep-home__tasks {
    grid-template-columns: minmax(0, 1fr);
  }

  .ep-home__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ep-space-3);
  }

  .ep-home__overview {
    padding: var(--ep-space-4);
  }
}
</style>
