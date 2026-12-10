import { createApp } from 'vue'
import { createPinia } from 'pinia'
import {
  ElAlert,
  ElButton,
  ElCollapse,
  ElCollapseItem,
  ElDialog,
  ElDrawer,
  ElIcon,
  ElInput,
  ElOption,
  ElPopover,
  ElProgress,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus'
import 'element-plus/dist/index.css'

import App from './App.vue'
import { createAppRouter } from './router'
import './styles/tokens.css'
import './styles/global.css'

/**
 * 按需注册实际用到的 Element Plus 组件。
 *
 * 之前 `app.use(ElementPlus)` 会把整套组件库打进首屏 chunk（实测约 763 kB / gzip 242 kB），
 * 而项目只用到下面 15 个组件。这里改成显式注册，未用到的组件会被 Rollup 摇掉；
 * 组件库样式仍整体引入（`element-plus/dist/index.css`），避免逐组件 CSS 漏引导致外观回退。
 * 语言包通过 `App.vue` 里的 `ElConfigProvider` 注入，保持中文文案。
 */
const components = [
  ElAlert,
  ElButton,
  ElCollapse,
  ElCollapseItem,
  ElDialog,
  ElDrawer,
  ElIcon,
  ElInput,
  ElOption,
  ElPopover,
  ElProgress,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag,
]

const app = createApp(App)

app.use(createPinia())
app.use(createAppRouter())

for (const component of components) {
  app.component(component.name as string, component)
}

app.mount('#app')
