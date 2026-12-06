import { expect, test } from '@playwright/test'

// P1-14:以靜態主機真的送出的 404.html 驗證未知網址直達及 clearError 復原。
for (const width of [320, 1280]) for (const theme of ['light', 'dark'] as const) {
  test.describe(`錯誤頁 ${width}px ${theme}`, () => {
    test.use({ viewport: { width, height: 900 }, colorScheme: theme })
    test('未知網址與未知作品皆顯示 404,可返回首頁及作品集', async ({ page }) => {
      for (const [path, target, label] of [
        ['/this-page-does-not-exist', '/', '回首頁'],
        ['/projects/this-project-does-not-exist', '/projects', '作品集'],
      ]) {
        const response = await page.goto(path!)
        expect(response?.status()).toBe(404)
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('404 — 找不到頁面')
        await expect(page).toHaveTitle('404 — 找不到頁面 ｜ Wei Yu')
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
        await page.getByRole('main').getByRole('button', { name: label, exact: true }).click()
        await expect(page).toHaveURL(new RegExp(`${target === '/' ? '/$' : '/projects$'}`))
        await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(/404/)
      }
    })
  })
}

test('靜態公開內容 API 可供沒有頁面 payload 的 404 fallback 使用', async ({ request }) => {
  const response = await request.get('/api/content')
  expect(response.ok()).toBe(true)
  // GitHub Pages 可能把無副檔名的檔案當作 binary,應由用戶端明確解析 JSON。
  const content = await response.json()
  expect(content.projects.some((project: { slug: string }) => project.slug === 'wedding')).toBe(true)
  expect(content).not.toHaveProperty('blocks')
  expect(JSON.stringify(content)).not.toMatch(/ntn_|secret_|E2E 測試專案/)
})
