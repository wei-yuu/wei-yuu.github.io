<script setup lang="ts">
withDefaults(defineProps<{ inner?: boolean }>(), { inner: false })

const image = useImage()
const variants = (['light', 'dark'] as const).map((theme) => {
  const sources = [
    { path: `/images/horizon-${theme}.png`, width: 1672, media: '(min-width: 768px)' },
    { path: `/images/horizon-${theme}-mobile.png`, width: 1086, media: undefined },
  ].flatMap(({ path, width, media }) => ['avif', 'webp', 'png'].map((format) => ({
    src: image(path, { width, format }),
    type: `image/${format}`,
    media,
  })))
  return { theme, sources, fallback: `/images/horizon-${theme}-mobile.png` }
})

// 原生 picture 的 source 也必須預渲染,靜態主機沒有執行期 IPX。
prerenderRoutes(variants.flatMap(({ sources }) => sources.map(({ src }) => src)))

// 先讀取與主題初始化相同的偏好,只預載當下所需的 AVIF。type 讓不支援
// AVIF 的瀏覽器跳過預載,仍由 picture 選 WebP/PNG。另一主題維持 lazy,
// 避免四張圖搶首屏頻寬;這段在 head 執行,不必等待 Vue hydration。
useHead({
  script: [{
    key: 'wy-horizon-preload',
    innerHTML: `(function(){var d=matchMedia('(prefers-color-scheme:dark)').matches;try{var s=localStorage.getItem('wy-theme');if(s)d=s==='dark';}catch(e){}var v=${JSON.stringify(variants.map(({ sources }) => [sources[0]!.src, sources[3]!.src]))};var l=document.createElement('link');l.rel='preload';l.as='image';l.type='image/avif';l.fetchPriority='high';l.href=v[d?1:0][matchMedia('(min-width:768px)').matches?0:1];document.head.appendChild(l);})();`,
  }],
})
</script>

<template>
  <div aria-hidden="true" class="pointer-events-none absolute inset-0">
    <!-- P1-15:media 選桌機/手機構圖;lazy 讓 display:none 的另一主題不搶頻寬。
         CSS 依預先設定的 dark class 選主題,不依賴 hydration 或系統偏好,
         因此手動儲存的明暗設定仍優先。幾何、內頁透明度沿用 P1-03。 -->
    <picture
      v-for="variant in variants"
      :key="variant.theme"
      class="h-full w-full"
      :class="[
        variant.theme === 'light' ? 'block dark:hidden' : 'hidden dark:block',
        inner && (variant.theme === 'light' ? 'opacity-[0.8]' : 'opacity-[0.5]'),
      ]"
    >
      <source
        v-for="source in variant.sources"
        :key="source.src"
        :media="source.media"
        :type="source.type"
        :srcset="source.src"
      >
      <img
        :src="variant.fallback"
        width="1086"
        height="1448"
        alt=""
        loading="lazy"
        fetchpriority="high"
        class="h-full w-full object-cover"
      >
    </picture>
  </div>
</template>
