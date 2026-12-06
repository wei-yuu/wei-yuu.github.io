<template>
  <main class="mx-auto max-w-4xl p-5">
    <h1>照片失敗驗收</h1>
    <StoryTimeline :stories="[{ year: '待確認', month: '', title: '測試事件', photo: '/images/__test-photo.png', photoAlt: '測試照片', majorEvent: false, color: 'gray' }]" />
  </main>
</template>
