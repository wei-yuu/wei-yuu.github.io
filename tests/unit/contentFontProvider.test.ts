// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import provider, { collectFontCorpora, collectFontGlyphs, partitionFontGlyphs } from '../../utils/contentFontProvider'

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
    resolveFont.mockResolvedValue({ fonts: [{ src: [{ url: 'subset.woff2' }] }] })
    const font = await provider()({ storage: { getItem: vi.fn(), setItem: vi.fn() } })
    const result = await font!.resolveFont('Noto Sans TC', { weights: ['400 700'], styles: ['normal'], subsets: ['latin'], formats: ['woff2'] })
    expect(result!.fonts.at(-1)!.unicodeRange).toContain('U+6d77')
    const ranges = result!.fonts.flatMap((font) => font.unicodeRange!)
    const expected = collectFontGlyphs(join(import.meta.dirname, '../..')).map((char) => `U+${char.codePointAt(0)!.toString(16)}`)
    expect(new Set(ranges).size).toBe(ranges.length)
    expect(new Set(ranges)).toEqual(new Set(expected))
    expect(resolveFont.mock.calls.length).toBeGreaterThan(2)
  })

  it('依使用組合分片,首頁、共享與未分類字元都不重複或遺失', () => {
    const groups = partitionFontGlyphs(['海', '岸', '潮', '汐', '龜', '🌊'], ['海'], [new Set('海岸潮'), new Set('海潮汐')])
    expect(groups).toEqual([['汐'], ['岸'], ['潮', '龜', '🌊']])
    expect(groups.flat()).not.toContain('海')
    expect(new Set(groups.flat()).size).toBe(5)
  })

  it('以 Rollup 人名分類履歷,備份與有效快取保持相同內容來源', () => {
    const root = fixture()
    const experience = {
      id: 'experience', properties: {
        Company: { type: 'title', title: [{ plain_text: '獨屬經歷' }] },
        TargetUserName: { type: 'rollup', rollup: { type: 'array', array: [{ type: 'title', title: [{ plain_text: 'Wilson' }] }] } },
      },
    }
    writeFileSync(join(root, 'content/backup/experiences.json'), JSON.stringify([experience]))
    mkdirSync(join(root, 'content/backup/project-pages'))
    writeFileSync(join(root, 'content/backup/project-pages/project.json'), '{"content":{"title":"鯨"}}')
    const backup = collectFontCorpora(root)
    expect(backup[0]!.has('獨')).toBe(true)
    expect(backup[1]!.has('獨')).toBe(false)
    expect(backup[2]!.has('獨')).toBe(false)
    expect(backup[2]!.has('鯨')).toBe(true)
    expect(backup.every((corpus) => corpus.has('海'))).toBe(true)
    mkdirSync(join(root, '.cache'))
    writeFileSync(join(root, '.cache/active-content.json'), JSON.stringify({ experiences: [] }))
    expect(collectFontCorpora(root).some((corpus) => corpus.has('獨'))).toBe(false)
    expect(collectFontCorpora(root).some((corpus) => corpus.has('鯨'))).toBe(false)
  })

  it('專用 UI 不混入另一組,新元件預設共用且整體字元完整保留', () => {
    const root = fixture()
    mkdirSync(join(root, 'pages/projects'))
    mkdirSync(join(root, 'components'))
    writeFileSync(join(root, 'pages/projects/index.vue'), '<template>婚禮</template>')
    writeFileSync(join(root, 'components/ResumeProfile.vue'), '<template>履歷</template>')
    writeFileSync(join(root, 'components/Future.vue'), '<template>未來</template>')
    const resume = collectFontGlyphs(root, 'resume-ui')
    const project = collectFontGlyphs(root, 'project-ui')
    expect(resume).toContain('履')
    expect(resume).not.toContain('婚')
    expect(project).toContain('婚')
    expect(project).not.toContain('履')
    expect(resume).toContain('未')
    expect(project).toContain('未')
    expect(collectFontGlyphs(root)).toEqual(expect.arrayContaining(['婚', '履', '未']))
  })

  it('Full 別名提供原字體的完整 CJK,不混用不同字體', async () => {
    resolveFont.mockResolvedValue({ fonts: [{ src: [{ url: 'full.woff2' }] }], fallbacks: ['serif'] })
    const font = await provider()({ storage: { getItem: vi.fn(), setItem: vi.fn() } })
    const options = { weights: ['400 700'], styles: ['normal' as const], subsets: ['latin'], formats: ['woff2' as const] }
    const result = await font!.resolveFont('Noto Serif TC Full', options)
    expect(resolveFont).toHaveBeenCalledWith('Noto Serif TC', options)
    expect(resolveFont).toHaveBeenCalledTimes(1)
    expect(result!.fonts[0]!.src).toEqual([{ url: 'full.woff2' }])
    expect(result!.fallbacks).toEqual([])
  })

  it('完整 CJK 解析失敗時中止,不輸出缺少任意中文備援的成功建置', async () => {
    resolveFont.mockResolvedValue({ fonts: [] })
    const font = await provider()({ storage: { getItem: vi.fn(), setItem: vi.fn() } })
    await expect(font!.resolveFont('Noto Sans TC Full', { weights: ['400 700'], styles: ['normal'], subsets: ['latin'], formats: ['woff2'] })).rejects.toThrow('完整字型')
  })

  it('襯線 ASCII 與其餘標題字元分開,全部字元互斥保留', async () => {
    resolveFont.mockResolvedValue({ fonts: [{ src: [{ url: 'serif.woff2' }] }] })
    const font = await provider()({ storage: { getItem: vi.fn(), setItem: vi.fn() } })
    const result = await font!.resolveFont('Noto Serif TC', { weights: ['400 700'], styles: ['normal'], subsets: ['latin'], formats: ['woff2'] })
    const chinese = resolveFont.mock.calls.slice(0, -1).flatMap((call) => call[1].options.experimental.glyphs as string[])
    const primary = resolveFont.mock.calls.at(-1)![1].options.experimental.glyphs as string[]
    const titles = new Set(collectFontGlyphs(join(import.meta.dirname, '../..'), 'serif'))
    expect(primary.every((char) => titles.has(char))).toBe(true)
    expect(primary).toContain('A')
    expect(primary.every((char) => char.codePointAt(0)! <= 127)).toBe(true)
    expect(chinese.every((char) => char.codePointAt(0)! > 127)).toBe(true)
    expect(chinese).toContain('關')
    const home = new Set(collectFontGlyphs(join(import.meta.dirname, '../..'), 'home'))
    expect(resolveFont.mock.calls[1]![1].options.experimental.glyphs).toEqual([...titles].filter((char) => !home.has(char)))
    const ranges = result!.fonts.flatMap((face) => face.unicodeRange!)
    expect(new Set(ranges).size).toBe(ranges.length)
    expect(new Set(ranges)).toEqual(new Set([...titles].map((char) => `U+${char.codePointAt(0)!.toString(16)}`)))
  })

  it('內容字型解析失敗時中止,不輸出缺字的成功建置', async () => {
    resolveFont.mockResolvedValue({ fonts: [] })
    const font = await provider()({ storage: { getItem: vi.fn(), setItem: vi.fn() } })
    await expect(font!.resolveFont('Noto Serif TC', { weights: ['400 700'], styles: ['normal'], subsets: ['latin'], formats: ['woff2'] })).rejects.toThrow('無法建立')
  })
})
