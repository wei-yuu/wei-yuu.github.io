// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import provider, { collectFontGlyphs } from '../../utils/contentFontProvider'

const { resolveFont } = vi.hoisted(() => ({ resolveFont: vi.fn() }))
vi.mock('unifont', async (original) => {
  const actual = await original<typeof import('unifont')>()
  return { ...actual, providers: { google: () => async () => ({ resolveFont }) } }
})

const roots: string[] = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  resolveFont.mockReset()
})

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'content-font-'))
  roots.push(root)
  mkdirSync(join(root, 'pages'))
  mkdirSync(join(root, 'content/backup'), { recursive: true })
  writeFileSync(join(root, 'pages/index.vue'), '<!-- 秘 --><template>海🌊</template>')
  writeFileSync(join(root, 'content/backup/people.json'), '{"bio":"潮"}')
  writeFileSync(join(root, '.env'), 'NOTION_API_KEY=不應出現')
  return root
}

describe('建置內容字型', () => {
  it('收集完整 Unicode 字元與備份內容,排除註解、環境檔並去重', () => {
    const glyphs = collectFontGlyphs(fixture())
    expect(glyphs).toEqual(expect.arrayContaining(['海', '🌊', '潮', '0', '9', '&']))
    expect(glyphs).not.toContain('秘')
    expect(glyphs).not.toContain('應')
    expect(new Set(glyphs).size).toBe(glyphs.length)
  })

  it('已有有效快取時採用目前公開內容,不混入舊備份', () => {
    const root = fixture()
    mkdirSync(join(root, '.cache'))
    writeFileSync(join(root, '.cache/active-content.json'), '{"bio":"\\u5cb8"}')
    const glyphs = collectFontGlyphs(root)
    expect(glyphs).toContain('岸')
    expect(glyphs).not.toContain('潮')
  })

  it('襯線字集只收集標題及專案動態標題,不包含正文', () => {
    const root = fixture()
    writeFileSync(join(root, 'pages/index.vue'), '<template><h2 class="font-serif-tc">章節</h2><p>正文</p></template>')
    writeFileSync(join(root, 'content/backup/projects.json'), '{"properties":{"Title":{"title":[{"plain_text":"婚禮"}]}},"description":"敘述"}')
    const glyphs = collectFontGlyphs(root, 'serif')
    expect(glyphs).toEqual(expect.arrayContaining(['章', '節', '婚', '禮']))
    expect(glyphs).not.toContain('正')
    expect(glyphs).not.toContain('敘')
  })

  it('首屏只提供互斥的首頁與內容字集,不混入完整 CJK', async () => {
    resolveFont.mockResolvedValueOnce({ fonts: [{ src: [{ url: 'subset.woff2' }] }] })
      .mockResolvedValueOnce({ fonts: [{ src: [{ url: 'home.woff2' }] }] })
    const font = await provider()({ storage: { getItem: vi.fn(), setItem: vi.fn() } })
    const result = await font!.resolveFont('Noto Sans TC', { weights: ['400 700'], styles: ['normal'], subsets: ['latin'], formats: ['woff2'] })
    expect(result!.fonts.map((font) => font.src)).toEqual([[{ url: 'subset.woff2' }], [{ url: 'home.woff2' }]])
    expect(result!.fonts[1]!.unicodeRange).toContain('U+6d77')
    expect(result!.fonts[0]!.unicodeRange).not.toContain('U+6d77')
    expect(resolveFont).toHaveBeenCalledTimes(2)
  })

  it('Full 別名提供原字體的完整 CJK,不混用不同字體', async () => {
    resolveFont.mockResolvedValue({ fonts: [{ src: [{ url: 'full.woff2' }] }] })
    const font = await provider()({ storage: { getItem: vi.fn(), setItem: vi.fn() } })
    const options = { weights: ['400 700'], styles: ['normal' as const], subsets: ['latin'], formats: ['woff2' as const] }
    await font!.resolveFont('Noto Serif TC Full', options)
    expect(resolveFont).toHaveBeenCalledWith('Noto Serif TC', options)
    expect(resolveFont).toHaveBeenCalledTimes(1)
  })

  it('襯線首頁分片不包含只用於正文的首頁文字', async () => {
    resolveFont.mockResolvedValue({ fonts: [{ src: [{ url: 'serif.woff2' }] }] })
    const font = await provider()({ storage: { getItem: vi.fn(), setItem: vi.fn() } })
    await font!.resolveFont('Noto Serif TC', { weights: ['400 700'], styles: ['normal'], subsets: ['latin'], formats: ['woff2'] })
    const primary = resolveFont.mock.calls[1]![1].options.experimental.glyphs as string[]
    const titles = new Set(collectFontGlyphs(join(import.meta.dirname, '../..'), 'serif'))
    expect(primary.every((char) => titles.has(char))).toBe(true)
    expect(primary).toContain('A')
  })

  it('內容字型解析失敗時中止,不輸出缺字的成功建置', async () => {
    resolveFont.mockResolvedValue({ fonts: [] })
    const font = await provider()({ storage: { getItem: vi.fn(), setItem: vi.fn() } })
    await expect(font!.resolveFont('Noto Serif TC', { weights: ['400 700'], styles: ['normal'], subsets: ['latin'], formats: ['woff2'] })).rejects.toThrow('無法建立')
  })
})
