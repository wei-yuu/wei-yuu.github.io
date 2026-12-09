import { expect, test } from '@playwright/test'

for (const interaction of ['pointer', 'keyboard'] as const) {
  test(`${interaction}: 閱讀首屏不預抓其他頁面,有導航意圖才預載`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    const payloads: string[] = []
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (path.endsWith('/_payload.json') && path !== '/_payload.json') payloads.push(path)
    })
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    expect(payloads).toEqual([])

    const link = page.getByRole('navigation', { name: '主要導覽' }).getByRole('link', { name: '履歷' })
    if (interaction === 'pointer') await link.hover()
    else {
      await page.keyboard.press('Tab') // 字標
      await page.keyboard.press('Tab') // 首頁
      await page.keyboard.press('Tab') // 履歷
      await expect(link).toBeFocused()
    }
    await expect.poll(() => payloads).toContain('/wilson/_payload.json')
    expect(new Set(payloads)).toEqual(new Set(['/wilson/_payload.json']))
    await expect(page).toHaveURL(/\/$/)
    if (interaction === 'pointer') await link.click()
    else await link.press('Enter')
    await expect(page).toHaveURL(/\/wilson$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wilson')
  })
}

test('手機可直接點擊導覽,不依賴滑鼠預載', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: '開啟選單' }).click()
  await page.locator('#mobile-nav').getByRole('link', { name: '作品集' }).click()
  await expect(page).toHaveURL(/\/projects$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('一起完成的作品')
})
