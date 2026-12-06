<script setup lang="ts">
// 僅由 acceptance-states.test.ts 的 pages:extend 註冊,不會進入正式路由或 SSG。
useHead({ title: '驗收測試入口' })
</script>

<template>
  <main>
    <NuxtLink to="/this-page-does-not-exist">失效網址</NuxtLink>
    <NuxtLink to="/projects/this-project-does-not-exist">失效作品</NuxtLink>
    <NuxtLink to="/__test/error">一般錯誤</NuxtLink>
    <NuxtLink to="/projects">作品列表</NuxtLink>
    <NuxtLink to="/wilson">履歷</NuxtLink>
  </main>
</template>
