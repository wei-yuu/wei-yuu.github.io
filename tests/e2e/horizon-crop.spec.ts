import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} 橫幅裁切保留 320–1920px 的原始 cover 中心與像素`, async ({ page }) => {
    await page.goto('/wilson')
    const results = await page.evaluate(async (theme) => {
      const picture = document.querySelector(`picture[data-wy-horizon-theme="${theme}"]`)!
      const pngSources = [...picture.querySelectorAll('source[type="image/png"]')]
      const desktop = pngSources.find((source) => source.hasAttribute('media'))!.getAttribute('srcset')!
      const mobile = pngSources.find((source) => !source.hasAttribute('media'))!.getAttribute('srcset')!.split(',').at(-1)!.trim().split(' ')[0]!
      async function load(src: string) {
        const image = new Image()
        image.src = src
        await image.decode()
        return image
      }
      const [fullDesktop, fullMobile, cropDesktop, cropMobile] = await Promise.all([
        load(`/images/horizon-${theme}.png`),
        load(`/images/horizon-${theme}-mobile.png`),
        load(desktop),
        load(mobile),
      ])
      function pixels(image: HTMLImageElement, width: number, height: number) {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')!
        const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
        const w = image.naturalWidth * scale
        const h = image.naturalHeight * scale
        context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h)
        return context.getImageData(0, 0, width, height).data
      }
      return [320, 390, 767, 768, 1280, 1920].map((width) => {
        const full = width < 768 ? fullMobile : fullDesktop
        const cropped = width < 768 ? cropMobile : cropDesktop
        const height = width < 768 ? 160 : 208
        const original = pixels(full, width, height)
        const actual = pixels(cropped, width, height)
        const error = original.reduce((sum, value, index) => sum + Math.abs(value - actual[index]!), 0) / original.length
        const rawOriginal = pixels(full, cropped.naturalWidth, cropped.naturalHeight)
        const rawCropped = pixels(cropped, cropped.naturalWidth, cropped.naturalHeight)
        const rawError = rawOriginal.reduce((sum, value, index) => sum + Math.abs(value - rawCropped[index]!), 0)
        return { width, error, rawError, sourceHeight: cropped.naturalHeight }
      })
    }, theme)
    for (const result of results) {
      expect(result.sourceHeight).toBe(result.width < 768 ? 544 : 455)
      expect(result.rawError, '未縮放的中央像素完全一致').toBe(0)
      // PNG 排除有損轉碼;瀏覽器對不同高度圖像降採樣時允許平均 2/255 階差。
      expect(result.error, `${result.width}px cover 像素差`).toBeLessThanOrEqual(2)
    }
  })
}

test('首頁保留完整構圖,內頁三種格式的裁切資源皆可靜態存取', async ({ page, request }) => {
  await page.goto('/')
  const homeSources = await page.locator('picture source').evaluateAll((sources) => sources.map((s) => s.getAttribute('srcset')!))
  expect(homeSources).toHaveLength(12)
  expect(homeSources.every((source) => !source.includes('fit_cover'))).toBe(true)
  await page.goto('/wilson')
  const sources = await page.locator('picture source').evaluateAll((items) => items.flatMap((s) => s.getAttribute('srcset')!.split(',').map((part) => part.trim().split(' ')[0]!)))
  expect(new Set(sources).size).toBe(24)
  for (const source of sources) {
    expect(source).toContain('fit_cover')
    expect((await request.get(source)).ok()).toBe(true)
  }
})

for (const [scale, width] of [[1, 480], [2, 828], [3, 1086]] as const) {
  test.describe(`首頁手機 ${scale}x 海景`, () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale, colorScheme: 'light' })
    test('依裝置像素比只下載一張完整構圖圖片', async ({ page }) => {
      const requests: string[] = []
      page.on('request', (request) => {
        if (request.resourceType() === 'image' && request.url().includes('horizon-light-mobile.png')) requests.push(request.url())
      })
      await page.goto('/')
      await page.waitForLoadState('networkidle')
      expect(requests).toHaveLength(1)
      expect(requests[0]).toContain(`w_${width}`)
      expect(requests[0]).toContain('f_avif')
      await expect(page.locator('picture img:visible').first()).toHaveJSProperty('currentSrc', requests[0])
    })
  })
}
