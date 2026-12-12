import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import AppNav from './AppNav.vue'

/** 顶层 `<ElIcon>` 由 main.ts 全局注册；单测里给一个最小替身即可。 */
const ElIconStub = defineComponent({ name: 'ElIcon', template: '<i><slot /></i>' })

const PageStub = defineComponent({ template: '<div />' })

function createTestRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: PageStub },
      { path: '/knowledge', name: 'knowledge', component: PageStub },
      { path: '/chat', name: 'chat', component: PageStub },
      { path: '/planning', name: 'planning', component: PageStub },
    ],
  })
}

async function mountAt(path: string) {
  const router = createTestRouter()
  await router.push(path)
  await router.isReady()
  const wrapper = mount(AppNav, {
    global: { plugins: [router], components: { ElIcon: ElIconStub } },
  })
  return { router, wrapper }
}

/** 当前高亮的导航项（按可见文案）。 */
function activeLabels(wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']): string[] {
  return wrapper
    .findAll('.ep-nav__link')
    .filter((link) => link.classes().includes('ep-nav__link--active'))
    .map((link) => link.text())
}

describe('AppNav 唯一高亮', () => {
  it('在首页只高亮「首页」', async () => {
    const { wrapper } = await mountAt('/')
    expect(activeLabels(wrapper)).toEqual(['首页'])
  })

  it('进入知识库后不再残留「首页」高亮', async () => {
    const { wrapper } = await mountAt('/knowledge')
    const active = activeLabels(wrapper)
    expect(active).toEqual(['知识库管理'])
    expect(active).not.toContain('首页')
  })

  it.each([
    ['/', '首页'],
    ['/knowledge', '知识库管理'],
    ['/chat', 'RAG 问答'],
    ['/planning', '学业规划'],
  ])('%s 只高亮 %s，且 aria-current 唯一', async (path, label) => {
    const { wrapper } = await mountAt(path)
    expect(activeLabels(wrapper)).toEqual([label])
    const current = wrapper
      .findAll('[aria-current="page"]')
      .map((link) => link.text())
    expect(current).toEqual([label])
  })

  it('四个导航项都带可访问名称', async () => {
    const { wrapper } = await mountAt('/')
    const labels = wrapper.findAll('.ep-nav__link').map((link) => link.attributes('aria-label'))
    expect(labels).toEqual(['首页', '知识库管理', 'RAG 问答', '学业规划'])
  })
})
