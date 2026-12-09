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
將 Noto Sans TC／Noto Serif TC 分為首頁、內頁內容與其餘 CJK 字集；襯線內容字集
只含章節與專案標題，首頁襯線分片也只保留標題字元。字重保留 400–700 variable font。
首屏只宣告已知內容字集；`full-fonts.css` 以 `Full` 別名保留同字體的完整 CJK 分片，
由 `fullFonts.client.ts` 在聚焦文字輸入時載入，供彈幕等訪客輸入使用。
Tailwind 透過 CSS 變數引用備援別名，並停用 Fonts 的變數掃描，避免完整宣告再混入首屏。
備援樣式請求失敗時，核心內容仍使用已知字集，其餘文字使用系統備援；字型解析失敗則中止建置。
Tailwind 只注入 `assets/css/main.css`，避免重複產生樣式與字型宣告。

首頁與內頁共用 `HorizonPicture`，以原生 picture 的 media 選擇 768px 前後的原始構圖，
保留 AVIF／WebP／PNG 與手動明暗偏好。head 預載腳本只選當下所需的 AVIF；
不支援 AVIF 的瀏覽器依 type 跳過預載。隱藏主題的圖片延遲載入，所有格式在 SSG 時輸出。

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

## 部署

`.github/workflows/ci.yml`:PR 跑 Stage 1-2.5;push main / `workflow_dispatch` /
每週一 04:00(UTC+8)排程,才會跑到會打 Notion API 與部署 GitHub Pages 的 Stage 3-4。

Secrets(`NOTION_API_KEY`、`NOTION_DB_PROJECTS`、`NOTION_DB_EXP`、`NOTION_DB_SKILLS`、
`NOTION_DB_PEOPLE`)存於 GitHub Organization Secrets,見 SRS §3.4。
