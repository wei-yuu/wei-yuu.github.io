# wei-yuu.github.io

Yura & Wilson 雙人前端作品集與個人品牌網站。技術規格見團隊內部 SRS v5(最終修訂版)。

## 開發

使用 Node 22.x 與 npm 10.9.8。

```bash
npm install
npm run dev        # http://localhost:3000
```

## 內容管線

四個 Notion 資料庫(Projects / Experiences / Skills / People)是內容主幹,`scripts/fetch-notion.ts`
在建置期抓取並正規化,失敗時逐資料庫降級讀取 `content/backup/*.json`(已提交至 git,
作為第一次建置或 Notion 完全不可用時的種子資料)。Owner/TargetUser/TechStack/TechUsed
採 Relation + Rollup 指向 People/TechStack 兩個共用主資料庫,詳見 SRS §3.1。

履歷透過 `utils/profileContent.ts` 在 async-data handler 回傳前選取本人資料,
SSG payload 僅保留該人物的 People／Experiences／Skills,以及相關作品卡片需要的
`id`／`title`／`slug`／`summary`／`order`。人物仍使用各自的快取 key;
公開 `/api/content` 與作品頁資料保持完整,首頁沿用同一人物選取邏輯。

```bash
cp .env.example .env   # 填入 NOTION_API_KEY 與四個資料庫 ID
npm run fetch:content  # 產出 .cache/active-content.json,並逆向覆寫 content/backup/*.json
```

## 驗證(對應 CI Stage 1-3.5)

```bash
npm run lint        # Stage 1
npm run typecheck   # Stage 1
npm run test        # Stage 2(coverage.thresholds ≥ 80%,scripts/**、utils/** 範圍)
npx playwright install --with-deps chromium # 整合／E2E 測試首次執行前安裝
npm run test:integration # Stage 2.5,動態案例、SSG、錯誤與空資料瀏覽器驗收
npm run generate    # Stage 3,產出 .output/public
npm run test:e2e    # Stage 3.5,對 .output/public 跑 Playwright
```

本機已有 Chrome 時，可在整合／E2E 指令前加上 `PLAYWRIGHT_CHANNEL=chrome`。
E2E 包含 7 條正式路由 × 320／390／768／1280px × light／dark 的圖片、版面與
axe WCAG AA 檢查，以及鍵盤、減少動態與靜態 404 復原。使用
`npm run test:e2e -- --reporter=line,html` 可保留含截圖及 axe 結果的報告。
通用案例、500、失效連結、空資料與照片失敗由整合測試的獨立路由驗證，
測試入口不會註冊到正式網站。Safari 與讀屏器仍需人工驗收。

`generate` 同時輸出公開 `/api/content` JSON，供沒有頁面 payload 的 404 fallback
判斷未知作品；靜態主機可能不提供 JSON Content-Type，因此用戶端明確指定 JSON 解析。

## 字型與海景載入

`utils/contentFontProvider.ts` 在建置時收集 UI、目前內容快取(無快取時讀備份)的字元，
將 Noto Sans TC 分為首頁、內頁內容與其餘 CJK 字集；Noto Serif TC 只收集章節與
專案標題，獨立 ASCII（U+0020–U+007E），中文仍依首頁交集分為兩組互斥字元，
避免故事頁帶入其他頁面的中文。純中文標題不下載 ASCII，中英混合標題按實際文字
選擇分片。全部標題字元保留，瀏覽器實際字體
檢查涵蓋拉丁文字。字重保留 400–700 variable font。
首屏只宣告已知內容字集；`full-fonts.css` 以 `Full` 別名保留同字體的完整 CJK 分片，
由 `fullFonts.client.ts` 在聚焦文字輸入時載入，供彈幕等訪客輸入使用。
Tailwind 透過 CSS 變數引用備援別名，並停用 Fonts 的變數掃描，避免完整宣告再混入首屏。
備援樣式請求失敗時，核心內容仍使用已知字集，其餘文字使用系統備援；字型解析失敗則中止建置。
Full 別名只註冊字型檔案，不產生未使用的度量備援 CSS，避免建置另抓遠端度量資料；
實際主字體的度量備援保留。
Tailwind 只注入 `assets/css/main.css`，避免重複產生樣式與字型宣告。

內頁正文再依 Wilson／Yura 履歷與作品內容的使用組合拆成互斥分片，瀏覽器透過
`unicode-range` 按實際文字下載。人物內容沿用公開 API 的 `mapXxx` 與 Rollup 人名
篩選；履歷只納入相關作品卡片，不納入案例正文。專用 UI 依現有頁面與元件路徑分類，
新元件及未分類字元預設放入共用分片。每個字元保留且只出現在一個內容分片，
所以新增頁面未更新分類時只影響下載量，不影響字元覆蓋。
字集與分組都使用同一份內容來源：有快取時不混入舊備份，無快取時才讀本地備份。

首頁與內頁共用 `HorizonPicture`，以原生 picture 的 media 選擇 768px 前後的原始構圖，
保留 AVIF／WebP／PNG 與手動明暗偏好。首頁及桌機的 head 預載腳本只選當下所需的 AVIF；
不支援 AVIF 的瀏覽器依 type 跳過預載。隱藏主題的圖片延遲載入，所有格式在 SSG 時輸出。

內頁手機橫幅另提供 480／828／1086px 的 `srcset`，以 `sizes="100vw"` 依視窗及
畫素密度選圖；首頁長海景保留原解析度，避免內容高度造成 cover 放大。手機內頁在
picture 出現時只提早啟用目前主題的圖片，由同一個原生 img 處理 srcset 與快取，
避免預載小圖但顯示快取大圖的重複請求。SSR 與 client 的 loading 值保持一致；
首頁及桌機維持 head AVIF 預載。

內頁橫幅另在 IPX 建置期以 `fit: 'cover'` 置中裁切，輸出桌機 1672×455px，
手機 480×240／828×414／1086×544px。手機橫幅固定 160px，支援最小寬度 320px；
桌機橫幅固定 208px，斷點 768px，裁切後的長寬比仍小於這兩個邊界的橫幅比例，
因此瀏覽器仍以寬度縮放、顯示與母圖相同的中心區域。桌機母圖 941px 與輸出
455px 同為奇數，手機 1448px 與最大輸出 544px 同為偶數，保留整數中心裁切。
首頁沿用完整圖片；從首頁首次進入內頁會取得新的小型裁切圖，後續內頁共用快取。
無損 PNG 回歸檢查未縮放的中央像素完全一致，並涵蓋
320／390／767／768／1280／1920px 的顯示；轉碼工具沿用
[Nuxt Image IPX](https://image.nuxt.com/providers/ipx)。

全站 NuxtLink 採 `prefetchOn: { visibility: false, interaction: true }`，滑鼠移入或
鍵盤聚焦時才預載下一頁，避免閱讀首屏時抓取其他頁面的程式與 payload。手機仍可
直接點擊導航，無須先預載（[NuxtLink 文件](https://nuxt.com/docs/3.x/api/components/nuxt-link#custom-prefetch-triggers)）。

效能報告需對重新產生的 `.output/public` 量測，不能沿用舊產物。啟動
`npx serve .output/public -l 4173` 後，另開終端機執行(需要 Chromium／Chrome；
非預設安裝位置可設定 `CHROME_PATH`)：

```bash
mkdir -p .cache/performance
npx --yes lighthouse@13.5.0 http://localhost:4173 --chrome-flags="--headless --no-sandbox" --output=json --output-path=.cache/performance/home-mobile.json
npx --yes lighthouse@13.5.0 http://localhost:4173 --preset=desktop --chrome-flags="--headless --no-sandbox" --output=json --output-path=.cache/performance/home-desktop.json
```

Lighthouse 的 TBT 不能當作 INP；本機 Event Timing 互動樣本也不代表正式訪客的 INP。
P1-15 仍須依 SRS 逐頁檢查 LCP、CLS、四項分數，並於正式發布後複測。

2026-12-07 本機冷啟動量測(Node 22.23.2／npm 10.9.8、Lighthouse 13.5.0、
Chromium 151、預設 mobile／desktop 模擬節流、light、每個情境一次)：

| 路由 | 手機 Performance／LCP | 桌機 Performance／LCP |
| --- | --- | --- |
| `/` | 96／2.319s | 100／0.543s |
| `/wilson` | 88／3.606s | 99／0.767s |
| `/yura` | 82／3.757s | 100／0.770s |
| `/projects` | 81／3.758s | 99／0.767s |
| `/projects/wedding` | 81／3.984s | 99／0.832s |
| `/projects/wedding/bullet-engine` | 87／3.761s | 99／0.773s |
| `/projects/wedding/story-timeline` | 86／3.310s | 100／0.729s |

14 個情境的 Accessibility／Best Practices／SEO 均為 100，CLS 最大 0.0477。
首頁手機基準為 Performance 73／LCP 5.279s；HTML 由 1,854,882 bytes 減至
268,403 bytes。首頁首次載入只下載適用海景與 1 個字型。手機 LCP 與部分頁面
Performance 仍未達 SRS，P1-15 維持未完成；報告存於 `.cache/performance/`。
另以 4 倍 CPU 節流測量 390／1280px、light／dark 的主題、手機選單及彈幕操作，
各情境最大 Event Timing 為 48–80ms；這是本機互動樣本，正式 INP 仍待發布後驗證。

2026-12-08 以相同版本、節流、主題與冷啟動設定量測最新靜態產物，每個情境一次：

| 路由 | 手機 Performance／LCP | 桌機 Performance／LCP |
| --- | --- | --- |
| `/` | 98／2.107s | 100／0.488s |
| `/wilson` | 86／3.306s | 100／0.687s |
| `/yura` | 86／3.305s | 100／0.727s |
| `/projects` | 85／3.456s | 100／0.725s |
| `/projects/wedding` | 83／3.685s | 99／0.747s |
| `/projects/wedding/bullet-engine` | 86／3.306s | 100／0.727s |
| `/projects/wedding/story-timeline` | 88／3.154s | 100／0.645s |

首頁 HTML 為 51,736 bytes，比前次 268,403 bytes 減少約 81%；首屏 `@font-face`
由 216 則減至 12 則。閱讀頁面不請求完整 CJK 宣告，聚焦文字輸入後才載入。
Wilson 頁字型傳輸由 267,853 減至 247,137 bytes。14 情境的 Accessibility／
Best Practices／SEO 均為 100，CLS 最大 0.0477；LCP 較前次降低，但部分
Performance 分數仍有波動。首輪首頁 LCP 曾量到 1.964s，最終為 2.107s，不能視為穩定達標。
P1-15 仍未完成，後續優先拆分內頁共用的 153KB 正文字集，再於正式主機與實機複測。
lint、typecheck、94 項單元、22 項整合、generate、103 項 E2E 通過；測試涵蓋
任意中文的兩種原字體備援與備援樣式載入失敗時的閱讀、輸入及主題切換。
另以 4 倍 CPU 節流重測 390／1280px、light／dark 的主題、手機選單、首次聚焦、
中文輸入與彈幕發送，四組最大 Event Timing 均為 48ms；仍僅為本機互動樣本。
原始報告存於 `.cache/performance/2026-12-08-final/`（不納入 Git）。

2026-12-09 完成內頁正文分片，以相同 Lighthouse／Chromium 版本、節流、主題與
冷啟動設定量測最終靜態產物，每個情境一次：

| 路由 | 手機 Performance／LCP | 桌機 Performance／LCP |
| --- | --- | --- |
| `/` | 98／2.107s | 100／0.488s |
| `/wilson` | 88／3.156s | 100／0.654s |
| `/yura` | 92／2.857s | 100／0.570s |
| `/projects` | 87／3.309s | 100／0.688s |
| `/projects/wedding` | 85／3.533s | 100／0.729s |
| `/projects/wedding/bullet-engine` | 86／3.463s | 100／0.689s |
| `/projects/wedding/story-timeline` | 91／2.860s | 100／0.610s |

這次內容產生 5 個互斥的內頁正文分片，首頁 HTML 為 52,784 bytes、16 則
`@font-face`，比前輪多 1,048 bytes 的宣告。Wilson 字型傳輸由 247,137 降至
200,404 bytes（約少 19%），Yura 降至 129,482 bytes（約少 48%），作品列表／婚禮
總覽／彈幕頁降至 208,778 bytes。故事頁由 216,510 降至 178,151 bytes。
14 情境的 Accessibility／Best Practices／SEO 均為 100，CLS 最大 0.0477。
彈幕頁本次 LCP 為 3.463s，較前輪 3.306s 高，TBT 為 37ms；這是單次量測，
不能將下載量降低等同於各頁 LCP 都改善。P1-15 保持未完成，後續續查首屏字型
完成與 hydration／彈幕初始化的主執行緒時序，並以重複量測確認改善。

lint、typecheck、97 項單元、22 項整合、generate、104 項 E2E 驗證通過。
整合測試首輪有 5 項因外部字型下載逾時未啟動，使用環境既有代理後重跑通過；
沒有變更專案網路設定或略過測試。另修正空白彈幕測試的時序競爭：在減弱動態
模式完成掛載後才量測佇列，避免正常播放取出訊息影響「空白送出不入列」的斷言。
新增 Chromium 實際字體檢查，確認各分片中文字元使用 Noto Sans TC，而非系統字體。
4 倍 CPU 節流下，390／1280px × light／dark 的主題、手機選單、首次聚焦、中文輸入
與彈幕發送，最大 Event Timing 為 40–48ms；這仍不是正式 INP。Safari、讀屏器、
正式主機與實機驗證尚待完成。原始報告存於 `.cache/performance/2026-12-09-final/`。

2026-12-09 後續載入調整，使用相同版本、節流、主題與冷啟動設定，對最終靜態產物
量測 7 路由 × mobile／desktop，每個情境一次：

| 路由 | 手機 Performance／LCP | 桌機 Performance／LCP |
| --- | --- | --- |
| `/` | 98／2.104s | 100／0.445s |
| `/wilson` | 88／3.160s | 100／0.651s |
| `/yura` | 92／2.709s | 100／0.608s |
| `/projects` | 91／3.161s | 100／0.691s |
| `/projects/wedding` | 87／3.384s | 100／0.730s |
| `/projects/wedding/bullet-engine` | 91／3.160s | 100／0.690s |
| `/projects/wedding/story-timeline` | 89／3.008s | 100／0.651s |

首頁 Script 傳輸由 106,105 降至 93,840 bytes，Fetch 由 18,427 降至 559 bytes；
七條路由首次閱讀均只請求目前頁面的 payload，互動預載與手機直接導航已通過驗證。
手機模擬環境的內頁海景選用 828px AVIF，由 37,700 降至 26,323 bytes（約少 30%）；
首頁保持原解析度。冷啟動與跨頁快取均只下載適用海景，DPR 1／2／3 與明暗偏好、
斷點切換及 hydration 已驗證。首頁 HTML 為 53,211 bytes，16 則字型宣告；
字型傳輸量與前輪分片結果相同。Full 別名停用未使用的度量備援 CSS 後，
不再為這份宣告額外下載遠端度量資料，主字體備援與完整 CJK 字型保留。

14 情境的 Accessibility／Best Practices／SEO 均 100，CLS 最大 0.0477。
Wilson 手機 LCP 為 3.160s，與前輪 3.156s 接近；部分路由變快，
仍不能將單次量測或下載量減少視為穩定達標。P1-15 保持未完成，後續優先檢查
內頁字型完成與 hydration／彈幕初始化的主執行緒時序，並重複量測。

lint、typecheck、98 項單元、22 項整合、generate、110 項 E2E 全部通過；
靜態 HTML、公開內容 JSON、24 個海景 source 與 218 個字型檔案已檢查。
4 倍 CPU 節流下，390／1280px × light／dark 的主題、選單、首次聚焦、中文輸入
與彈幕發送，最大 Event Timing 為 48–96ms；仍僅為本機互動樣本。
正式主機、實機、正式 INP、Safari 與讀屏器仍待驗證。原始報告存於
`.cache/performance/2026-12-09-loading-final/`（不納入 Git）。

2026-12-10 完成內頁海景預裁切，維持 Node 22.23.2／npm 10.9.8、Lighthouse 13.5.0／
Chromium 151、light、預設 mobile／desktop 模擬節流與冷啟動設定。
先重建已提交版本，對 Wilson、彈幕頁各測 3 次；再對裁切版相同頁面各測 3 次：

| 路由 | 裁切前手機 LCP 中位數 | 裁切後手機 LCP 中位數 |
| --- | --- | --- |
| `/wilson` | 3.164s | 3.011s |
| `/projects/wedding/bullet-engine` | 3.164s | 3.160s |

Wilson 中位數降低約 153ms；彈幕頁僅差 4ms，沒有明顯改善。

最終 7 路由 × mobile／desktop 的首輪結果如下，未挑選分數最高的報告：

| 路由 | 手機 Performance／LCP | 桌機 Performance／LCP |
| --- | --- | --- |
| `/` | 98／1.955s | 100／0.460s |
| `/wilson` | 88／3.011s | 100／0.616s |
| `/yura` | 93／2.560s | 100／0.572s |
| `/projects` | 88／3.160s | 100／0.690s |
| `/projects/wedding` | 86／3.388s | 100／0.717s |
| `/projects/wedding/bullet-engine` | 88／3.167s | 100／0.688s |
| `/projects/wedding/story-timeline` | 90／2.864s | 100／0.610s |

手機內頁海景傳輸由 26,323 降至 6,869 bytes（約少 74%）；這是 828px AVIF 的
HTTP 傳輸量，檔案本身為 6,581 bytes。首頁圖片與 HTML 保持原樣，這次首頁
單次 LCP 1.955s 不能歸因於裁切，也不能視為穩定達標。
字型傳輸未變，Wilson 仍為 200,404 bytes，仍需處理首屏資源競爭。
14 情境的 Accessibility／Best Practices／SEO 均 100，CLS 最大 0.0477；
手機 LCP 與多頁 Performance 尚未達 SRS，P1-15 保持未完成。

lint、typecheck、98 項單元、22 項整合、generate、113 項 E2E 全數通過；
靜態 HTML、公開內容 JSON、36 個海景 source 及 218 個字型檔案已檢查。
新增裁切中央像素與斷點邊界回歸，並驗證首頁 → Wilson → Yura 的圖片選擇與快取。
4 倍 CPU 下，390／1280px × light／dark 的主題、選單、首次聚焦、中文輸入與
彈幕發送，最大 Event Timing 為 48–96ms，僅為本機樣本，並非正式 INP。
Safari、讀屏器、正式主機／實機與正式 INP 仍待驗證。基準報告存於
`.cache/performance/2026-12-10-before/`，裁切版存於
`.cache/performance/2026-12-10-crop-final/`（均不納入 Git）。

2026-12-10 後續襯線字型分片，將 168 個既有標題字元改分為 95 個 ASCII，
其餘中文保留原首頁交集的 21／52 字元分組，三組覆蓋互斥且完整。
維持 Noto Serif TC、400–700 variable font、無襯線分片與完整 CJK 輸入備援。
Chromium 確認純中文標題的 ASCII face 未載入，
渲染英文後才載入，實際 platform font 為自架 Noto Serif TC（內部名稱含 ExtraLight）。

同一環境下，調整前後對三種代表頁面各冷啟動 3 次，手機 LCP 中位數如下。
版本、主題與節流沿用前輪；不挑選 Performance 最高的報告：

| 路由 | 調整前 LCP 中位數 | 調整後 LCP 中位數 |
| --- | --- | --- |
| `/wilson` | 3.012s | 2.862s |
| `/projects/wedding/bullet-engine` | 3.164s | 3.008s |
| `/projects/wedding` | 3.387s | 3.386s |

最終 7 路由 × mobile／desktop 首輪結果與字型 HTTP 傳輸量（bytes）：

| 路由 | 字型傳輸調整前 → 後 | 手機 Performance／LCP | 桌機 Performance／LCP |
| --- | --- | --- | --- |
| `/` | 37,407 → 37,407 | 98／2.104s | 100／0.445s |
| `/wilson` | 200,404 → 180,472 | 89／2.862s | 100／0.611s |
| `/yura` | 129,482 → 109,550 | 95／2.411s | 100／0.569s |
| `/projects` | 208,778 → 188,846 | 89／3.013s | 100／0.651s |
| `/projects/wedding` | 208,778 → 210,393 | 87／3.386s | 100／0.710s |
| `/projects/wedding/bullet-engine` | 208,778 → 188,846 | 89／3.008s | 100／0.655s |
| `/projects/wedding/story-timeline` | 178,151 → 178,151 | 90／2.861s | 100／0.610s |

Wilson、Yura、作品列表與彈幕頁的字型傳輸減少 19,932 bytes，Wilson 約少 10%、
Yura 約少 15%；故事頁保留原中文分片，傳輸量不變。中英混合的婚禮總覽使用
三份襯線分片，比原先多一個請求，增加 1,615 bytes（約 0.8%），
需保留在後續效能比較中。首頁不使用中文襯線字，字型傳輸仍為 37,407 bytes。
14 情境的 Accessibility／Best Practices／SEO 均 100，CLS 最大 0.0477；
手機 LCP 與多頁 Performance 尚未達 SRS，P1-15 仍未完成。後續續查無襯線字型
與主執行緒時序，再於正式主機／實機複測。

lint、typecheck、98 項單元、22 項整合、generate、115 項 E2E 全數通過；
靜態 HTML、公開內容 JSON、36 個海景 source 與 219 個字型檔案均已檢查，
首頁 HTML 為 53,477 bytes、17 則字型宣告（前輪 53,211 bytes／16 則，多 266 bytes）。
4 倍 CPU 下，390／1280px × light／dark 的主題、選單、首次聚焦、中文輸入與彈幕發送，最大 Event Timing 為
40–72ms，僅本機樣本，並非正式 INP。Safari、讀屏器與正式 INP 仍待驗證。
報告存於 `.cache/performance/2026-12-10-serif-before/` 與
`.cache/performance/2026-12-10-serif-final/`（不納入 Git）。

2026-12-14 完成履歷 payload 選取：`useProfileContent` 在 async-data handler
回傳前保留當前人物的 People／Experiences／Skills 與相關作品入口，作品卡片只保留
`id`／`title`／`slug`／`summary`／`order`。人名大小寫、共用經歷／技能、未發布作品
篩選、排序與人物獨立快取延續既有規則。公開 `/api/content` 與作品頁仍使用完整資料；
首頁沿用兩位人物的選取邏輯。

下表區分未壓縮 JSON 檔案大小與本機伺服器壓縮後的 HTTP 傳輸量（bytes，含回應標頭）。
壓縮後的節省比例不等於原始 JSON，正式 GitHub Pages 的結果仍須發布後確認：

| 路由 | 原始 JSON 前 → 後 | JSON 減少 | 本機 HTTP 前 → 後 |
| --- | --- | --- | --- |
| `/` | 17,482 → 12,868 | 26.4% | 6,723 → 6,439 |
| `/wilson` | 10,751 → 5,479 | 49.0% | 5,955 → 3,398 |
| `/yura` | 10,749 → 949 | 91.2% | 5,957 → 1,270 |

七條正式路由的可見文字與 metadata 均與調整前一致；HTML 大小、17 則字型宣告、
字型下載量與海景來源不變。其他四條作品路由的 payload 仍各為 10,750 bytes。

維持 Node 22.23.2／npm 10.9.8、Lighthouse 13.5.0／Chromium 151、light、
預設 mobile／desktop 模擬節流；同一內容快取與本機靜態伺服器，調整前後對首頁與
兩份履歷各冷啟動三次。手機 LCP 中位數如下：

| 路由 | 調整前 LCP | 調整後 LCP | TBT 中位數前 → 後 |
| --- | --- | --- | --- |
| `/` | 2.108s | 2.002s | 47.5 → 47.5ms |
| `/wilson` | 2.876s | 2.865s | 100 → 121ms |
| `/yura` | 2.415s | 2.409s | 53.5 → 45.5ms |

本輪可確認 payload 變小，LCP 尚無穩定改善證據。Wilson 的 TBT 中位數由
100 上升至 121ms，另兩頁持平或下降；此為觀測結果，尚未釐清因果，
列入後續主執行緒調查，不能宣稱本輪改善了主執行緒耗時。
最終七路由 × mobile／desktop 首輪如下，未挑選最高分報告：

| 路由 | 手機 Performance／LCP | 桌機 Performance／LCP |
| --- | --- | --- |
| `/` | 98／2.002s | 100／0.459s |
| `/wilson` | 89／2.871s | 100／0.620s |
| `/yura` | 96／2.414s | 100／0.573s |
| `/projects` | 89／3.015s | 100／0.653s |
| `/projects/wedding` | 87／3.386s | 100／0.713s |
| `/projects/wedding/bullet-engine` | 93／3.013s | 100／0.650s |
| `/projects/wedding/story-timeline` | 94／2.860s | 100／0.612s |

14 情境的 Accessibility／Best Practices／SEO 均 100，CLS 最大 0.0477。
手機 LCP 與多頁 Performance 仍未達 SRS，P1-15 維持未完成；
後續仍須調查首屏資源與主執行緒耗時，並於正式主機／實機複測。

lint、typecheck、101 項單元、22 項整合、generate 與 118 項 E2E 全數通過。
新增回歸涵蓋人物／共用資料選取、作品卡片欄位、來源不被排序修改、空資料、
靜態 payload、停用 JavaScript 的履歷與列印樣式、人物切換與案例正文。
靜態產物的公開 JSON、36 個海景 source、219 個字型檔與測試資料排除均已確認。
Safari、讀屏器、正式主機／實機與正式 INP 仍待驗證。
基準與最終報告分別存於 `.cache/performance/2026-12-14-payload-before/`、
`.cache/performance/2026-12-14-payload-final/`（不納入 Git）。

2026-12-17 P1-15 婚禮案例預覽圖：保留原圖寬高、`object-contain` 與
AVIF／WebP／PNG 備援，依預覽框顯示寬度產生有限的 1x／2x 候選圖。
手機網站截圖在 500px 視窗以下提供 260／520px、較寬手機提供
375／750px；桌機網站截圖提供 600／1200px；彈幕預覽在 `sm` 以下
提供 375／750px，以上提供 600／1200px。390px、DPR 2 的 Chromium
實際選到 520px 手機截圖與 750px 彈幕圖，兩張 AVIF 的本機 HTTP
傳輸量相較 2026-12-14 報告由 88,260 降至 41,552 bytes（少 46,708 bytes，
約 53%）。這是跨次量測的傳輸量比較，不能據此判斷 LCP 因果。

2026-12-17 複查量測方式：前一輪 77／83／77、LCP 4.210／3.904／4.206s
使用 Python `http.server`，未沿用此前報告的 `serve` 壓縮回應；這組數字
不得與舊基準直接比較。改用 Node 22、`npx serve .output/public -p 4173`、
相同 `/projects/wedding` URL、Lighthouse 13.5.0／Chromium 151 與預設
手機模擬節流，三次 Performance 為 90／90／86、LCP 3.031／3.012／3.315s
（中位數 3.031s），仍未達 SRS 的手機 Performance ≥95 與 LCP ≤2.0s。
LCP 元素是首屏內頁海景；本輪縮小的預覽圖片主要位於頁面下方。

診斷性實驗以 Lighthouse `--blocked-url-patterns='**/_fonts/**'` 暫時阻擋
字型下載，三次 Performance 96／97／96、LCP 2.263／2.264／2.272s
（中位數 2.264s）。這會改變正式字體渲染，不能直接當作修正；
但相較正常量測約 767ms 的中位數差距，支持下一步優先減少首屏字型請求，
並保留 Noto Sans／Serif TC 與完整中文字元備援。正常量測在首屏期間下載
7 個字型分片，後續須確認哪些字元確實需要在首屏立即載入。
lint、typecheck、101 單元、22 整合、generate 與 122 項 E2E 通過。
初次與可比量測分別存於 `.cache/performance/2026-12-17-preview/`、
`.cache/performance/2026-12-17-serve/`（均不納入 Git），
Safari、讀屏器、正式主機／實機及正式 INP 仍待驗證。

2026-12-18 P1-15 字型診斷：沿用上段相同的 `serve`／Lighthouse 手機設定與既有
靜態產物，暫時封鎖婚禮頁四個已快取的 Noto Sans TC 請求，三次 Performance
均為 95、LCP 2.491／2.490／2.490s（中位數 2.490s）；封鎖三個 Noto Serif TC
請求的一次測試則為 90、3.017s。單獨封鎖最大的 63KB Sans 分片時為
90、2.954s。與正常載入的 LCP 中位數 3.031s 相比，應優先查 Sans 的多個
首屏請求，而非只處理單一最大分片或 Serif。這些封鎖測試會改變字體顯示，
只能用來定位瓶頸，不能視為達標方案；原始報告存於
`.cache/performance/2026-12-18-font-diagnostic/`（不納入 Git）。
嘗試合併 Sans 字元分片時發現字集收集器會讀取 Notion 快取的完整 JSON，
可能包含未公開 metadata；取得新 Google Fonts 子集的建置因此未執行，
候選程式碼已撤回。後續應先把字集來源限制為實際公開渲染內容，再驗證
合併後的下載量、字元完整性與七條路由的 Lighthouse 指標。P1-15 仍未完成。

## 部署

`.github/workflows/ci.yml`:PR 跑 Stage 1-2.5;push main / `workflow_dispatch` /
每週一 04:00(UTC+8)排程,才會跑到會打 Notion API 與部署 GitHub Pages 的 Stage 3-4。

Secrets(`NOTION_API_KEY`、`NOTION_DB_PROJECTS`、`NOTION_DB_EXP`、`NOTION_DB_SKILLS`、
`NOTION_DB_PEOPLE`)存於 GitHub Organization Secrets,見 SRS §3.4。
