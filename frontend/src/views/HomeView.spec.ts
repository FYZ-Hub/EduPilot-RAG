import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'

import HomeView from './HomeView.vue'
import { ApiError } from '@/api/client'
import type { HealthResponse } from '@/api/health'
import { createAppRouter } from '@/router'
import { useDocumentsStore } from '@/stores/documents'
import { useHealthStore } from '@/stores/health'

const healthReady: HealthResponse = {
  status: 'healthy',
  version: '0.1.0',
  capabilities: { documents: 'ready', chat: 'ready', planning: 'ready' },
  providers: {
    embedding: { provider: 'api', device: 'cpu', ready: true },
    reranker: { provider: 'api', device: 'cpu', ready: true },
    llm: { provider: 'openai_compatible', device: null, ready: true },
  },
}

function healthWith(capabilities: HealthResponse['capabilities']): HealthResponse {
  return { ...healthReady, capabilities }
}

interface Stores {
  documents: ReturnType<typeof useDocumentsStore>
  health: ReturnType<typeof useHealthStore>
}

/** 直接构造 store 状态，验证首页只读现有 store、不自行发起请求。 */
async function mountHome(
  configure?: (stores: Stores) => void,
): Promise<{ wrapper: VueWrapper; stores: Stores }> {
  const pinia = createPinia()
  setActivePinia(pinia)
  const stores: Stores = { documents: useDocumentsStore(), health: useHealthStore() }
  configure?.(stores)

  const router = createAppRouter(createMemoryHistory())
  await router.push('/')
  await router.isReady()

  const wrapper = mount(HomeView, {
    global: { plugins: [pinia, router, ElementPlus] },
  })
  await flushPromises()
  return { wrapper, stores }
}

function loadedStores(stores: Stores, capabilities?: HealthResponse['capabilities']) {
  stores.documents.$patch({
    loaded: true,
    total: 15,
    counts: { ready: 15, retrievable: 15, processing: 0, failed: 0, academic_ready: 2 },
  })
  stores.health.$patch({
    connection: 'connected',
    data: capabilities ? healthWith(capabilities) : healthReady,
  })
}

function sourceOf(relative: string): string {
  return readFileSync(resolve(process.cwd(), relative), 'utf8')
}

function styleBlock(): string {
  return /<style scoped>([\s\S]*?)<\/style>/.exec(sourceOf('src/views/HomeView.vue'))?.[1] ?? ''
}

describe('HomeView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('introduces the product and links the three core capabilities', async () => {
    const { wrapper } = await mountHome((stores) => loadedStores(stores))

    expect(wrapper.find('.ep-view-head__title').text()).toBe('把资料读懂，把学业理清。')

    const tasks = wrapper.findAll('.ep-home__task')
    expect(tasks).toHaveLength(3)
    expect(tasks.map((card) => card.find('.ep-home__task-title').text())).toEqual([
      '知识库管理',
      'RAG 问答',
      '学业规划',
    ])
    expect(tasks.map((card) => card.find('.ep-home__task-link').attributes('href'))).toEqual([
      '/knowledge',
      '/chat',
      '/planning',
    ])

    // 两个入口：主按钮进知识库，次按钮直接提问
    const actions = wrapper.findAll('.ep-home__actions a')
    expect(actions.map((link) => link.text())).toEqual(['进入知识库', '开始问答'])
    expect(actions.map((link) => link.attributes('href'))).toEqual(['/knowledge', '/chat'])
  })

  it('shows the real library numbers taken from the documents store', async () => {
    const { wrapper } = await mountHome((stores) => loadedStores(stores))

    const stats = wrapper.findAll('.ep-home__stat')
    expect(stats).toHaveLength(5)
    expect(stats[0]?.text()).toContain('已就绪')
    expect(stats[0]?.text()).toContain('15')
    expect(stats[1]?.text()).toContain('学业资料已就绪')
    expect(stats[1]?.text()).toContain('2')
    expect(stats[4]?.text()).toContain('15 / 15')
    expect(wrapper.find('.ep-home__overview-note').text()).toContain(
      '共 15 份资料，其中 15 份可检索，2 份学业资料已就绪（仅用于规划）',
    )
    expect(wrapper.find('.ep-home__overview-connection').text()).toBe('后端已连接')
  })

  it('never fabricates a count when the document list is unreachable', async () => {
    const { wrapper } = await mountHome((stores) => {
      stores.documents.$patch({ loaded: false })
      stores.documents.error = new ApiError('无法连接后端服务（网络错误或跨域被阻断）', {
        kind: 'network',
      })
      stores.health.$patch({ connection: 'error' })
    })

    const note = wrapper.find('.ep-home__overview-note')
    expect(note.text()).toContain('知识库概况暂不可用')
    expect(note.text()).not.toMatch(/\d+\s*\/\s*\d+/)
    expect(wrapper.findAll('.ep-home__stat dd').map((value) => value.text())).toEqual([
      '—',
      '—',
      '—',
      '—',
      '—',
    ])
  })

  it('reports each capability status without inventing a failure', async () => {
    const { wrapper } = await mountHome((stores) =>
      loadedStores(stores, { documents: 'ready', chat: 'unavailable', planning: 'ready' }),
    )

    const states = wrapper.findAll('.ep-home__task-state')
    expect(states.map((state) => state.text())).toEqual(['可用', '不可用', '可用'])
    expect(wrapper.text()).not.toContain('故障')
  })

  it('issues no network request of its own while rendering', async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error('HomeView must not fetch')
    })
    vi.stubGlobal('fetch', fetchSpy)

    const { wrapper } = await mountHome((stores) => loadedStores(stores))

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(wrapper.findAll('.ep-home__task')).toHaveLength(3)
  })

  it('keeps the page free of ambient motion and hard-coded colours', async () => {
    const css = styleBlock()

    // 晴蓝设计：去掉背景光斑、连线与入场动画
    expect(css).not.toContain('@keyframes')
    expect(css).not.toContain('ep-home__glow')
    expect(css).not.toContain('ep-home__network')
    expect(css).not.toContain('ep-home__reveal')

    // 组件内不散落十六进制颜色（UI_SPEC 3.1）
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
  })

  it('declares 38px controls on desktop and 44px tap targets on mobile', async () => {
    const tokens = sourceOf('src/styles/tokens.css')

    expect(tokens).toContain('--ep-control-height: 38px')
    expect(tokens).toContain('--ep-control-height-mobile: 44px')
  })
})
