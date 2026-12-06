import type { Page } from '@playwright/test'

// axe 無法判定圖片背景的對比。隱藏文字後擷取實際背景像素,以整個文字矩形的
// 最低對比作保守判定;只測首屏海景文字,不取樣容器外被裁掉的捲動內容。
export async function compositeContrastFailures(page: Page) {
  await page.evaluate(async () => {
    window.scrollTo(0, 0)
    await document.fonts.ready
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  })
  const samples = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main > section:first-child p, main > section:first-child h1')]
    .filter((el) => !el.closest('[aria-hidden="true"]') && el.checkVisibility())
    .map((el) => {
      const style = getComputedStyle(el)
      const range = document.createRange()
      range.selectNodeContents(el)
      el.dataset.compositeContrast = ''
      return {
        text: el.textContent?.trim(),
        originalStyle: el.getAttribute('style'),
        color: style.color.match(/[\d.]+/g)!.slice(0, 3).map(Number),
        threshold: parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && parseInt(style.fontWeight) >= 700) ? 3 : 4.5,
        boxes: [...range.getClientRects()].map((rect) => ({ x: rect.x, y: rect.y, width: rect.width, height: rect.height })),
      }
    }))
  try {
    // 這些 Hero 文字容器沒有背景或邊框。直接隱藏並等候實際繪製,
    // 避免截圖重試或色彩 transition 把仍可見的字形誤當背景。
    await page.evaluate(async () => {
      document.querySelectorAll<HTMLElement>('[data-composite-contrast]').forEach((el) => el.style.setProperty('visibility', 'hidden', 'important'))
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    })
    const png = (await page.screenshot()).toString('base64')
    return await page.evaluate(async ({ png, samples }) => {
      const img = new Image()
      img.src = `data:image/png;base64,${png}`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      const pixels = ctx.getImageData(0, 0, img.width, img.height).data
      function luminance(rgb: number[]) {
        return rgb.map((v) => {
          v /= 255
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
        }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0)
      }
      return samples.map((sample) => {
        let minimum = Infinity
        const foreground = luminance(sample.color)
        for (const rect of sample.boxes) {
          for (let y = Math.max(0, Math.ceil(rect.y)); y < Math.min(img.height, rect.y + rect.height); y += 2) {
            for (let x = Math.max(0, Math.ceil(rect.x)); x < Math.min(img.width, rect.x + rect.width); x += 2) {
              const i = (y * img.width + x) * 4
              const background = luminance([pixels[i]!, pixels[i + 1]!, pixels[i + 2]!])
              minimum = Math.min(minimum, (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05))
            }
          }
        }
        return { text: sample.text, minimum, threshold: sample.threshold }
      }).filter(({ minimum, threshold }) => minimum < threshold)
    }, { png, samples })
  } finally {
    await page.evaluate((samples) => document.querySelectorAll<HTMLElement>('[data-composite-contrast]').forEach((el, i) => {
      const original = samples[i]!.originalStyle
      if (original === null) el.removeAttribute('style')
      else el.setAttribute('style', original)
      delete el.dataset.compositeContrast
    }), samples)
  }
}
