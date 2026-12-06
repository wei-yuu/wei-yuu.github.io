<script setup lang="ts">
// 測試入口與 server status 均由整合測試提供,正式網站沒有觸發錯誤的測試路由。
throw createError({ statusCode: 500, statusMessage: 'Internal Server Error', fatal: true })
</script>

<template>
  <div />
</template>
