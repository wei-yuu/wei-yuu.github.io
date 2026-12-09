import { fileURLToPath } from 'node:url'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  // server/api/content.get.ts 讀 .cache 與 content/backup 時用的專案根目錄。
  // 建置期固定成絕對路徑,不依賴 server bundle 的輸出位置(prerender 與
  // @nuxt/test-utils 的 node-server 產物目錄層級不同,用 __dirname 推回去會算錯)。
  runtimeConfig: {
    contentRoot: fileURLToPath(new URL('.', import.meta.url)),
  },

  // SRS §2.1:核心框架採 SSG 靜態導出
  ssr: true,
  // P1-15:閱讀首屏時保留頻寬;滑鼠移入或鍵盤聚焦連結後才準備下一頁。
  experimental: {
    defaults: {
      nuxtLink: { prefetchOn: { visibility: false, interaction: true } },
    },
  },
  nitro: {
    preset: 'github-pages',
    // P1-14:404 fallback 沒有頁面 payload,仍需讀公開內容判斷未知專案。
    // GitHub Pages 沒有執行期 API,必須把 JSON 一起輸出。
    prerender: { routes: ['/api/content'] },
  },

  // SRS §2.1:TypeScript 5.x Strict Mode
  typescript: {
    strict: true,
    typeCheck: false, // CI 另外跑 `vue-tsc --noEmit`(Stage 1),避免重複拖慢 dev/build
  },

  modules: ['@nuxt/eslint', '@nuxt/image', '@nuxtjs/tailwindcss', '@nuxtjs/sitemap', '@nuxt/fonts'],

  // Website 設計文件 §3.1:正文/導覽用 Noto Sans TC,中文標題可選 Noto Serif TC。
  // @nuxt/fonts 會自動掃描實際用到的 font-family 並自架(self-host),不用自
  // 己手動連 Google Fonts CDN,對 §2.2 的 LCP 門檻更友善。
  fonts: {
    throwOnError: true,
    processCSSVariables: false,
    providers: { content: fileURLToPath(new URL('./utils/contentFontProvider.ts', import.meta.url)) },
    defaults: {
      // 同一組 variable font 涵蓋既有字重,不重複輸出每個字重的 CJK 分片。
      weights: ['400 700'],
      styles: ['normal'],
      subsets: ['latin', 'chinese-traditional'],
      preload: false,
    },
    families: [
      { name: 'Noto Sans TC', provider: 'content' },
      { name: 'Noto Serif TC', provider: 'content', preload: false },
      { name: 'Noto Sans TC Full', provider: 'content', preload: false },
      { name: 'Noto Serif TC Full', provider: 'content', preload: false },
    ],
  },

  css: ['~/assets/css/main.css'],
  // main.css 已含三個 @tailwind 指令;避免模組再注入預設 CSS 與第二份字型宣告。
  tailwindcss: { cssPath: '~/assets/css/main.css' },

  image: {
    // SRS §2.1:建置期自動轉檔 WebP/AVIF
    format: ['avif', 'webp'],
  },

  // SRS §2.4:@nuxtjs/sitemap 需要知道網站正式網域才能產出正確的絕對網址
  site: {
    url: 'https://wei-yuu.github.io',
  },

  app: {
    head: {
      htmlAttrs: { lang: 'zh-Hant' },
      // Website 設計文件 §5(A12):品牌 favicon,取代 Nuxt 預設的 favicon.ico。
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
      // SRS §2.8/Website 設計文件 §3.4:防止首屏主題閃爍。這段必須在 Vue
      // 掛載前、瀏覽器解析到 <body> 之前同步執行完,所以用原生 inline script
      // 直接操作 DOM,不能等 composable/plugin 掛載後才處理。
      script: [
        {
          key: 'wy-theme-init',
          innerHTML: `(function(){try{var s=localStorage.getItem('wy-theme');var d=s?s==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`,
        },
      ],
    },
  },
})
