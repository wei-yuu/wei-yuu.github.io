import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 } })

test('手機選單支援 Space、Tab、Escape 及焦點返回', async ({ page }) => {
  await page.goto('/wilson')
  await page.keyboard.press('Tab') // 字標
  await page.keyboard.press('Tab') // 主題
  await page.keyboard.press('Tab') // 選單
  const trigger = page.locator('button[aria-controls="mobile-nav"]')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveCSS('outline-style', 'solid')
  await trigger.press('Space')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await trigger.press('Escape') // 焦點尚未進入 nav 也能關閉。
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await trigger.press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.locator('#mobile-nav').getByRole('link', { name: '首頁' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(page.locator('#mobile-nav')).toHaveCount(0)
  await trigger.press('Enter')
  await page.locator('#mobile-nav').getByRole('link', { name: '作品集' }).press('Enter')
  await expect(page).toHaveURL(/\/projects$/)
  await expect(page.locator('#mobile-nav')).toHaveCount(0)
})

test('主題與案例收合可用鍵盤操作並維持路由', async ({ page }) => {
  await page.goto('/projects')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const theme = page.getByRole('button', { name: '切換為深色模式' })
  await expect(theme).toBeFocused()
  await theme.press('Space')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page).toHaveURL(/\/projects$/)
  const collapse = page.locator('button[aria-controls^="case-preview-"]')
  // Tab 到收合鈕,而不是用 click 模擬鍵盤焦點。
  for (let i = 0; i < 20 && !(await collapse.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(collapse).toBeFocused()
  await collapse.press('Enter')
  await expect(collapse).toHaveAttribute('aria-expanded', 'false')
  const controlledId = await collapse.getAttribute('aria-controls')
  await expect(page.locator(`#${controlledId}`)).toBeHidden()
  await collapse.press('Space')
  await expect(page.locator(`#${controlledId}`)).toBeVisible()
})

test('減少動態可即時切換,靜態祝福可用鍵盤捲動', async ({ page }) => {
  await page.goto('/projects/wedding/bullet-engine')
  await expect(page.getByTestId('bullet-stage')).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByTestId('bullet-stage')).toHaveCount(0)
  const list = page.getByTestId('bullet-static-list')
  await expect(list).toHaveAttribute('tabindex', '0')
  // 用 Tab 遍歷實際焦點順序。
  for (let i = 0; i < 25 && !(await list.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(list).toBeFocused()
  await expect(list).toHaveCSS('outline-style', 'solid')
  await list.press('End')
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await page.getByLabel('輸入祝福彈幕').fill('')
  await page.getByLabel('輸入祝福彈幕').press('Enter')
  await expect(page.getByRole('alert')).not.toBeEmpty()
  await expect(page.getByLabel('輸入祝福彈幕')).toHaveAttribute('aria-invalid', 'true')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(page.getByTestId('bullet-stage')).toBeVisible()
  await expect(list).not.toHaveAttribute('tabindex', '0')
})
