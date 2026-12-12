<script setup lang="ts">
/**
 * 主导航（UI_SPEC 2.3）。
 *
 * 选中态只由「当前路由名与导航项名完全相等」决定：
 * `router-link-active` 会把父级路由也算作激活，进入子页面后「首页」仍会高亮，
 * 因此这里不使用它，也不做路径包含判断。
 */
import { computed } from 'vue'
import { ChatDotRound, DataAnalysis, FolderOpened, HomeFilled } from '@element-plus/icons-vue'
import { RouterLink, useRoute } from 'vue-router'

/** 主导航顺序固定（UI_SPEC 2.3）。 */
const items = [
  { name: 'home', label: '首页', icon: HomeFilled },
  { name: 'knowledge', label: '知识库管理', icon: FolderOpened },
  { name: 'chat', label: 'RAG 问答', icon: ChatDotRound },
  { name: 'planning', label: '学业规划', icon: DataAnalysis },
]

const route = useRoute()
const currentName = computed(() => (typeof route.name === 'string' ? route.name : ''))
</script>

<template>
  <nav class="ep-nav" aria-label="主导航">
    <RouterLink
      v-for="item in items"
      :key="item.name"
      class="ep-nav__link"
      :class="{ 'ep-nav__link--active': item.name === currentName }"
      :to="{ name: item.name }"
      :aria-label="item.label"
      :aria-current="item.name === currentName ? 'page' : undefined"
    >
      <ElIcon :size="18"><component :is="item.icon" /></ElIcon>
      <span class="ep-nav__label">{{ item.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.ep-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 var(--ep-space-1);
}

.ep-nav__link {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--ep-space-3);
  min-height: 40px;
  padding: var(--ep-space-2) var(--ep-space-3);
  border-radius: var(--ep-radius-control);
  color: var(--ep-color-text-secondary);
  font-size: var(--ep-font-size-hint);
  line-height: var(--ep-line-height-hint);
  text-decoration: none;
}

.ep-nav__link:hover {
  background-color: var(--ep-color-surface-subtle);
  color: var(--ep-color-text);
}

.ep-nav__link:focus-visible {
  outline: none;
  box-shadow: var(--ep-focus-ring);
}

.ep-nav__link--active {
  background-color: var(--ep-color-primary-soft);
  color: var(--ep-color-primary);
  font-weight: 500;
}
</style>
