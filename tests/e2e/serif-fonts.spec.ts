import { expect, test, type Page } from '@playwright/test'

function serifStatus(page: Page) {
  return page.evaluate(() => {
    const faces = [...document.fonts].filter((face) => face.family.replaceAll('"', '') === 'Noto Serif TC')
    function covers(face: FontFace, char: string) {
      const code = char.codePointAt(0)!
      return face.unicodeRange.split(',').some((range) => {
        const [start, end] = range.trim().slice(2).split('-').map((hex) => Number.parseInt(hex, 16))
        return code >= start! && code <= (end ?? start)!
      })
    }
    return {
      count: faces.length,
      ascii: faces.find((face) => covers(face, 'A'))?.status,
      sharedChinese: faces.find((face) => covers(face, '關'))?.status,
      otherChinese: faces.find((face) => covers(face, '故'))?.status,
    }
  })
}

test('純中文標題不下載襯線 ASCII,中英標題仍使用原 Noto Serif TC', async ({ page }) => {
  await page.goto('/wilson')
  await page.waitForLoadState('networkidle')
  const status = () => serifStatus(page)
  expect(await status()).toEqual({ count: 3, ascii: 'unloaded', sharedChinese: 'loaded', otherChinese: 'loaded' })

  // 真正渲染拉丁字元,確認按字元觸發下載且使用原字體,不是系統備援。
  await page.evaluate(() => {
    const sample = document.createElement('p')
    sample.id = 'serif-latin-sample'
    sample.style.cssText = 'position:fixed;top:0;left:0;font-family:"Noto Serif TC";font-size:24px;font-weight:600'
    sample.textContent = 'Case Study'
    document.body.append(sample)
  })
  await expect.poll(status).toEqual({ count: 3, ascii: 'loaded', sharedChinese: 'loaded', otherChinese: 'loaded' })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#serif-latin-sample' })
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  expect(fonts.length).toBeGreaterThan(0)
  // 可變字體的內部 familyName 帶 ExtraLight,仍是 CSS 指定的原 Noto Serif TC。
  expect(fonts.every((font) => font.familyName.startsWith('Noto Serif TC') && font.isCustomFont)).toBe(true)
  await page.evaluate(() => document.getElementById('serif-latin-sample')?.remove())
})

test('故事頁只下載原本需要的中文襯線分片', async ({ page }) => {
  await page.goto('/projects/wedding/story-timeline')
  await page.waitForLoadState('networkidle')
  expect(await serifStatus(page)).toEqual({ count: 3, ascii: 'unloaded', sharedChinese: 'unloaded', otherChinese: 'loaded' })
})
