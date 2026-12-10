<script setup lang="ts">
const props = withDefaults(defineProps<{ inner?: boolean }>(), { inner: false })

const eagerTheme = import.meta.client && props.inner && !matchMedia('(min-width: 768px)').matches
  ? document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  : undefined

const image = useImage()
const variants = (['light', 'dark'] as const).map((theme) => {
  const sources = [
    { path: `/images/horizon-${theme}.png`, widths: [1672], media: '(min-width: 768px)' },
    // 內頁橫幅以寬度決定 cover 比例;首頁長海景依內容高度保留原解析度。
    { path: `/images/horizon-${theme}-mobile.png`, widths: props.inner ? [480, 828, 1086] : [1086], media: undefined },
  ].flatMap(({ path, widths, media }) => ['avif', 'webp', 'png'].map((format) => {
    const urls = widths.map((width) => {
      // InnerPageHero 固定手機 160px / 桌機 208px;支援寬度下限 320 / 768px。
      // 先裁掉 cover 永遠不會顯示的上下區域,再由相同的 object-cover 取中央。
      // 桌機 455px >= 1672*208/768,且與母圖 941px 同為奇數,保持中心像素。
      const height = media ? 455 : Math.ceil(width / 4) * 2
      const modifiers = props.inner ? { width, height, fit: 'cover', format } : { width, format }
      return { src: image(path, modifiers), width }
    })
    return {
      src: urls.at(-1)!.src,
      srcset: urls.length > 1 ? urls.map(({ src, width }) => `${src} ${width}w`).join(', ') : urls[0]!.src,
      sizes: urls.length > 1 ? '100vw' : undefined,
      urls: urls.map(({ src }) => src),
      type: `image/${format}`,
      media,
    }
  }))
  return { theme, sources, fallback: `/images/horizon-${theme}-mobile.png` }
})

// 原生 picture 的 source 也必須預渲染,靜態主機沒有執行期 IPX。
prerenderRoutes(variants.flatMap(({ sources }) => sources.flatMap(({ urls }) => urls)))

// 沿用 theme-init 設定的 html class。首頁與桌機保持 head 預載;
// 手機內頁在 picture 出現時只啟用目前主題,
// 讓同一個原生 img 決定 srcset 與快取候選,避免 preload 先抓小圖、
// picture 卻沿用快取大圖。client 的 loading 值與這次 DOM 啟用一致。
useHead({
  script: [{
    key: 'wy-horizon-preload',
    innerHTML: `(function(){var d=document.documentElement.classList.contains('dark');var v=${JSON.stringify(variants.map(({ sources }) => [sources[0]!, sources[3]!].map(({ src, sizes }) => sizes ? { activate: true } : { href: src })))};var p=v[d?1:0][matchMedia('(min-width:768px)').matches?0:1];if(p.activate){var selector='picture[data-wy-horizon-theme="'+(d?'dark':'light')+'"] > img';function activate(){var img=document.querySelector(selector);if(!img)return false;img.loading='eager';return true;}if(!activate()){var observer=new MutationObserver(function(){if(activate())observer.disconnect();});observer.observe(document.documentElement,{childList:true,subtree:true});}return;}var l=document.createElement('link');l.rel='preload';l.as='image';l.type='image/avif';l.fetchPriority='high';l.href=p.href;document.head.appendChild(l);})();`,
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
      :data-wy-horizon-theme="variant.theme"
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
        :srcset="source.srcset"
        :sizes="source.sizes"
      >
      <img
        :src="variant.fallback"
        width="1086"
        height="1448"
        alt=""
        :loading="variant.theme === eagerTheme ? 'eager' : 'lazy'"
        fetchpriority="high"
        class="h-full w-full object-cover"
      >
    </picture>
  </div>
</template>
