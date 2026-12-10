import { createRequire } from 'node:module'
import { expect, test } from '@playwright/test'
import type { AxeResults } from 'axe-core'
import { compositeContrastFailures } from './helpers/compositeContrast'
import { collectFontCorpora, collectFontGlyphs, partitionFontGlyphs } from '../../utils/contentFontProvider'

const require = createRequire(import.meta.url)
const routes = ['/', '/wilson', '/yura', '/projects', '/projects/wedding', '/projects/wedding/story-timeline', '/projects/wedding/bullet-engine']

// P1-12/13:驗證真正的 SSG 產物。320px、手機、平板與桌機均涵蓋兩個主題。
for (const width of [320, 390, 768, 1280]) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width}px ${theme}`, () => {
      test.use({ viewport: { width, height: 900 }, colorScheme: theme, contextOptions: { reducedMotion: 'reduce' } })
      for (const path of routes) {
        test(`${path} 內容完整、圖片穩定且符合 WCAG AA`, async ({ page }, info) => {
          await page.goto(path)
          await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
          await expect(page.getByRole('main')).toHaveCount(1)
          await page.evaluate(() => document.fonts.ready)
          const images = page.locator('img:visible')
          for (const img of await images.all()) {
            const before = await img.boundingBox()
            await img.scrollIntoViewIfNeeded()
            await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
            const after = await img.boundingBox()
            expect(Math.abs(after!.height - before!.height)).toBeLessThanOrEqual(1)
            expect(Math.abs(after!.width - before!.width)).toBeLessThanOrEqual(1)
          }
          await page.evaluate(() => window.scrollTo(0, 0))
          const layout = await page.evaluate(() => ({
            overflow: document.documentElement.scrollWidth - innerWidth,
            outside: [...document.querySelectorAll('h1,h2,h3,p,a,button,input,figcaption')].filter((el) => {
              const rect = el.getBoundingClientRect()
              return rect.width > 1 && rect.height > 1 && (rect.left < -1 || rect.right > innerWidth + 1)
            }).map((el) => el.textContent?.trim()),
          }))
          expect(layout.overflow).toBeLessThanOrEqual(0)
          expect(layout.outside).toEqual([])
          expect(await compositeContrastFailures(page)).toEqual([])
          await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
          const results = await page.evaluate(async () => {
            const axe = (window as unknown as { axe: { run: (context: Document, options: unknown) => Promise<AxeResults> } }).axe
            return axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })
          })
          await info.attach('axe-results', { body: JSON.stringify(results, null, 2), contentType: 'application/json' })
          expect(results.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) }))).toEqual([])
          if (width === 320 || width === 1280) {
            await info.attach('page', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
          }
        })
      }
    })
  }
}

test('海景 picture 提供 AVIF、WebP 與 PNG,且保留原始構圖', async ({ page, request }) => {
  for (const path of ['/', '/wilson']) {
    await page.goto(path)
    const pictures = page.locator('picture').filter({ has: page.locator('img[src*="horizon-"]') })
    await expect(pictures).toHaveCount(2)
    for (const picture of await pictures.all()) {
      await expect(picture.locator('source[type="image/avif"]')).toHaveCount(2)
      await expect(picture.locator('source[type="image/webp"]')).toHaveCount(2)
      await expect(picture.locator('img')).toHaveAttribute('src', /\.png/)
      const urls = await picture.evaluate((el) => [...el.querySelectorAll('source')].flatMap((source) => source.srcset.split(',').map((part) => part.trim().split(' ')[0])))
      for (const url of urls) expect((await request.get(url!)).ok()).toBe(true)
    }
  }
})

for (const width of [390, 1280]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${width}px ${theme} 只下載適用海景,並支援切換主題及斷點`, async ({ page }) => {
      const hydrationErrors: string[] = []
      page.on('console', (message) => {
        if (/hydration/i.test(message.text())) hydrationErrors.push(message.text())
      })
      // 儲存偏好故意與系統相反,避免只支援 prefers-color-scheme 的假陽性。
      await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' })
      await page.setViewportSize({ width, height: 900 })
      await page.addInitScript((theme) => localStorage.setItem('wy-theme', theme), theme)
      const requests: string[] = []
      page.on('request', (request) => {
        if (request.resourceType() === 'image' && request.url().includes('/horizon-')) requests.push(request.url())
      })
      const suffix = width < 768 ? '-mobile.png' : '.png'
      let innerSource: string | undefined
      for (const path of ['/', '/wilson', '/yura']) {
        requests.length = 0
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        const image = page.locator('picture img:visible').first()
        await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
        expect(requests).toHaveLength(1)
        expect(requests[0]).toContain(`horizon-${theme}${suffix}`)
        await expect(image).toHaveJSProperty('currentSrc', requests[0])
        if (path === '/wilson') innerSource = requests[0]
        if (path === '/yura') expect(requests[0]).toBe(innerSource)
      }
      const next = theme === 'light' ? 'dark' : 'light'
      await page.getByRole('button', { name: `切換為${next === 'dark' ? '深' : '淺'}色模式` }).filter({ visible: true }).click()
      const visible = page.locator('picture img:visible').first()
      await expect.poll(() => visible.evaluate((el: HTMLImageElement) => el.currentSrc)).toContain(`horizon-${next}${suffix}`)
      await expect.poll(() => visible.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
      await page.setViewportSize({ width: width < 768 ? 1280 : 390, height: 900 })
      await expect.poll(() => visible.evaluate((el: HTMLImageElement) => el.currentSrc)).toContain(`horizon-${next}${width < 768 ? '.png' : '-mobile.png'}`)
      expect(hydrationErrors).toEqual([])
    })
  }
}

for (const [scale, width] of [[1, 480], [2, 828], [3, 1086]] as const) {
  test.describe(`手機 ${scale}x 海景`, () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale, colorScheme: 'light' })
    test('提早啟用原生 picture,只下載對應解析度', async ({ page }) => {
      const requests: string[] = []
      page.on('request', (request) => {
        if (request.resourceType() === 'image' && request.url().includes('horizon-light-mobile.png')) requests.push(request.url())
      })
      await page.goto('/wilson')
      await page.waitForLoadState('networkidle')
      await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(0)
      expect(requests).toHaveLength(1)
      expect(requests[0]).toContain(`s_${width}x${Math.ceil(width / 4) * 2}`)
      expect(requests[0]).toContain('f_avif')
      const image = page.locator('picture img:visible').first()
      await expect(image).toHaveAttribute('loading', 'eager')
      await expect(image).toHaveJSProperty('currentSrc', requests[0])
      await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
    })
  })
}

test('完整中文字型宣告延後載入,正文與襯線備援都支援網站字集以外的中文', async ({ page }) => {
  const response = await page.goto('/projects/wedding/bullet-engine')
  expect(await response!.text()).not.toMatch(/@font-face\s*\{[^}]*font-family:[^;}]*TC Full/)
  await page.waitForLoadState('networkidle')
  expect(await page.evaluate(() => [...document.fonts].some((face) => face.family.endsWith('TC Full')))).toBe(false)
  await page.getByRole('textbox', { name: '輸入祝福彈幕' }).focus()
  await expect.poll(() => page.evaluate(() => ['Noto Sans TC Full', 'Noto Serif TC Full'].every((family) => [...document.fonts].some((face) => face.family === family)))).toBe(true)
  const loaded = await page.evaluate(async () => {
    const results = await Promise.all(['Noto Sans TC Full', 'Noto Serif TC Full'].map((family) => document.fonts.load(`16px "${family}"`, '龜')))
    return results.every((faces) => faces.length > 0 && faces.every((face) => face.status === 'loaded'))
  })
  expect(loaded).toBe(true)
})

test('內容分片實際提供宣告的中文字元,不降級成系統字體', async ({ page }) => {
  const root = process.cwd()
  const groups = partitionFontGlyphs(collectFontGlyphs(root), collectFontGlyphs(root, 'home'), collectFontCorpora(root))
    .map((chars) => chars.filter((char) => /\p{Script=Han}/u.test(char)).join('')).filter(Boolean)
  await page.goto('/yura')
  await page.evaluate(async (groups) => {
    for (const [index, text] of groups.entries()) {
      const probe = document.createElement('span')
      probe.id = `font-probe-${index}`
      probe.textContent = text
      probe.style.fontFamily = '"Noto Sans TC", sans-serif'
      document.body.append(probe)
    }
    await document.fonts.ready
  }, groups)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root: rootNode } = await cdp.send('DOM.getDocument')
  for (const index of groups.keys()) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: rootNode.nodeId, selector: `#font-probe-${index}` })
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    expect(fonts.length).toBeGreaterThan(0)
    expect(fonts.every((font) => font.isCustomFont && font.familyName.includes('Noto Sans TC'))).toBe(true)
  }
  await cdp.detach()
})

test('完整字型樣式暫時載入失敗時,核心頁面仍可閱讀與操作', async ({ page }) => {
  const errors: string[] = []
  let blocked = false
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(/\/full-fonts\.[^/]+\.css/, (route) => {
    blocked = true
    return route.abort()
  })
  await page.goto('/projects/wedding/bullet-engine')
  await page.waitForLoadState('networkidle')
  await page.getByRole('textbox', { name: '輸入祝福彈幕' }).fill('龜')
  await expect.poll(() => blocked).toBe(true)
  await expect(page.getByRole('textbox', { name: '輸入祝福彈幕' })).toHaveValue('龜')
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
  await page.getByRole('button', { name: '切換為深色模式' }).filter({ visible: true }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  expect(errors).toEqual([])
})

test('320px 故事正文保有可閱讀寬度', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/projects/wedding/story-timeline')
  const titles = page.locator('main section h2')
  await expect(titles).toHaveCount(4)
  const before = await titles.first().boundingBox()
  await page.screenshot({ fullPage: true })
  for (const title of await titles.all()) expect((await title.boundingBox())!.width).toBeGreaterThan(140)
  expect(Math.abs((await titles.first().boundingBox())!.width - before!.width)).toBeLessThanOrEqual(1)
})

test('海景對比檢查會攔截低對比文字並還原取樣樣式', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const heading = page.getByRole('heading', { level: 1 })
  await heading.evaluate((el) => { el.style.color = 'rgb(244, 240, 232)' })
  const failures = await compositeContrastFailures(page)
  expect(failures.some(({ text }) => text === '各自的風景，共同的海平線。')).toBe(true)
  await expect(heading).toHaveCSS('color', 'rgb(244, 240, 232)')
  await expect(heading).toBeVisible()
  await expect(page.locator('[data-composite-contrast]')).toHaveCount(0)
})
