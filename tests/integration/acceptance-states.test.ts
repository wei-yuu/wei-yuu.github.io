import { resolve } from 'node:path'
import { createPage, fetch, getBrowser, setup, url } from '@nuxt/test-utils/e2e'
import { expect as browserExpect } from '@playwright/test'
import { describe, expect, it } from 'vitest'

// 失效 NuxtLink、一般 500、空資料及圖片失敗只在獨立測試 server 注入。
// 正式的 SSG/E2E 與部署產物不包含這些 fixture 路由或資料。
describe('P1-13/14 異常與空資料瀏覽器驗收', async () => {
  await setup({
    rootDir: '.',
    server: true,
    browser: true,
    env: { E2E_FIXTURE_PROJECTS: '1' },
    browserOptions: { type: 'chromium', launch: process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {} },
    setupTimeout: 120_000,
    nuxtConfig: {
      nitro: { preset: 'node-server', prerender: { ignore: ['/api/content'] } },
      hooks: {
        'pages:extend': (pages) => {
          for (const [name, file] of [['navigation', 'navigation'], ['error', 'error'], ['photo', 'photo']]) {
            pages.push({ name: `acceptance-${name}`, path: `/__test/${name}`, file: resolve(`tests/fixtures/pages/acceptance-${file}.vue`) })
          }
        },
      },
    },
  })

  for (const width of [320, 1280]) for (const theme of ['light', 'dark'] as const) {
    it(`${width}px ${theme}:通用案例頁保留正文、占位與返回路徑`, async () => {
      const page = await createPage('/projects/e2e-fixture-project', { viewport: { width, height: 900 }, colorScheme: theme })
      try {
        await browserExpect(page.getByRole('heading', { level: 1 })).toHaveText('E2E 測試專案 Case Study')
        await browserExpect(page.getByText('E2E 測試用背景文字。', { exact: true })).toBeVisible()
        const overview = page.getByTestId('case-overview')
        const [body, section] = await Promise.all([overview.boundingBox(), overview.locator('..').boundingBox()])
        expect(Math.abs(body!.width - section!.width)).toBeLessThanOrEqual(1)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
        await page.screenshot({ path: `test-results/generic-${width}-${theme}.png`, fullPage: true })
        await page.getByRole('link', { name: /回作品集/ }).click()
        await browserExpect(page).toHaveURL(/\/projects$/)
      } finally { await page.close() }
    })

    it(`${width}px ${theme}:SPA 失效連結、未知作品及一般錯誤均可復原`, async () => {
      const page = await createPage('/__test/navigation', { viewport: { width, height: 900 }, colorScheme: theme })
      try {
        for (const [label, code, target] of [['失效網址', '404', '回首頁'], ['失效作品', '404', '作品集'], ['一般錯誤', '500', '回首頁']]) {
          await page.goto(url('/__test/navigation'), { waitUntil: 'hydration' })
          await page.getByRole('link', { name: label, exact: true }).click()
          await browserExpect(page.getByRole('heading', { level: 1 })).toHaveText(`${code} — ${code === '404' ? '找不到頁面' : '發生錯誤'}`)
          await browserExpect(page).toHaveTitle(`${code} — ${code === '404' ? '找不到頁面' : '發生錯誤'} ｜ Wei Yu`)
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
          await page.getByRole('main').getByRole('button', { name: target, exact: true }).click()
          await browserExpect(page).toHaveURL(target === '回首頁' ? /\/$/ : /\/projects$/)
          await browserExpect(page.getByRole('heading', { level: 1 })).not.toHaveText(/404|500/)
        }
      } finally { await page.close() }
    })
  }

  it('SSR 一般錯誤保留 HTTP 500 與返回入口', async () => {
    const response = await fetch('/__test/error', { headers: { accept: 'text/html' } })
    expect(response.status).toBe(500)
    const html = await response.text()
    expect(html).toContain('發生錯誤')
    expect(html).toContain('回首頁')
    expect(html).toContain('作品集')
  })

  for (const fail of [false, true]) {
    it(`作品列表${fail ? '載入失敗' : '空資料'}有清楚狀態與返回入口`, async () => {
      const page = await createPage('/__test/navigation')
      try {
        await page.route('**/api/content', (route) => route.fulfill({
          status: fail ? 500 : 200,
          json: fail ? { statusCode: 500, message: 'Test failure' } : { projects: [], projectPages: {}, experiences: [], skills: [], people: [] },
        }))
        await page.getByRole('link', { name: '作品列表', exact: true }).click()
        await browserExpect(page.getByText(fail ? '作品載入失敗，請稍後再試。' : '作品整理中,敬請期待。')).toBeVisible()
        await page.getByRole('main').getByRole('link', { name: '回首頁' }).click()
        await browserExpect(page).toHaveURL(/\/$/)
      } finally { await page.close() }
    })
  }

  it('案例內容請求失敗顯示 500,不誤報 404', async () => {
    const page = await createPage('/__test/navigation')
    try {
      await page.route('**/api/content', (route) => route.fulfill({ status: 500, json: { statusCode: 500 } }))
      await page.getByRole('link', { name: '失效作品', exact: true }).click()
      await browserExpect(page.getByRole('heading', { level: 1 })).toHaveText('500 — 發生錯誤')
      await page.getByRole('main').getByRole('button', { name: '作品集', exact: true }).click()
      await browserExpect(page.getByRole('alert')).toHaveText('作品載入失敗，請稍後再試。')
    } finally { await page.close() }
  })

  it('履歷空資料與請求失敗不產生空連結或誤導訊息', async () => {
    for (const fail of [false, true]) {
      const page = await createPage('/__test/navigation')
      try {
        await page.route('**/api/content', (route) => route.fulfill({ status: fail ? 500 : 200, json: { projects: [], projectPages: {}, experiences: [], skills: [], people: [] } }))
        await page.getByRole('link', { name: '履歷', exact: true }).click()
        await browserExpect(page.getByText(fail ? '經歷載入失敗,請稍後再試。' : '尚無經歷資料。')).toBeVisible()
        await browserExpect(page.getByText(fail ? '技能載入失敗,請稍後再試。' : '尚無技能資料。')).toBeVisible()
        await browserExpect(page.getByRole('button', { name: '聯絡我(尚未開放)' })).toBeDisabled()
        await browserExpect(page.locator('a[href=""], a[href="mailto:"]')).toHaveCount(0)
      } finally { await page.close() }
    }
  })

  it('照片載入失敗降級成固定比例占位,不造成跳動', async () => {
    const browser = await getBrowser()
    const page = await browser.newPage({ viewport: { width: 320, height: 900 } })
    try {
      let release!: () => void
      const pending = new Promise<void>((resolve) => { release = resolve })
      await page.route('**/images/__test-photo.png', async (route) => { await pending; await route.abort() })
      await page.goto(url('/__test/photo'), { waitUntil: 'domcontentloaded' })
      const img = page.getByAltText('測試照片')
      await browserExpect(img).toBeVisible()
      const before = await img.boundingBox()
      release()
      const placeholder = page.getByText('照片待補', { exact: true })
      await browserExpect(placeholder).toBeVisible()
      await browserExpect(img).toHaveCount(0)
      const after = await placeholder.boundingBox()
      expect(Math.abs(before!.height - after!.height)).toBeLessThanOrEqual(1)
      expect(Math.abs(before!.width - after!.width)).toBeLessThanOrEqual(1)
    } finally { await page.close() }
  })
})
