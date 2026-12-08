import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { join } from 'node:path'
import { defineFontProvider, providers } from 'unifont'

export function collectFontGlyphs(root: string, scope: 'site' | 'home' | 'serif' = 'site') {
  // 只讀網站公開內容及 UI 原始碼,不讀 .env 或原始 Notion blocks。
  const files: string[] = []
  function walk(dir: string) {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (/\.(vue|ts|json)$/.test(entry.name)) files.push(path)
    }
  }
  if (scope === 'home') {
    files.push(...['pages/index.vue', 'components/ContextualHeader.vue', 'components/ThemeToggle.vue'].map((path) => join(root, path)))
  } else {
    for (const dir of ['pages', 'components', 'composables']) walk(join(root, dir))
    files.push(join(root, 'error.vue'))
    const cache = join(root, '.cache/active-content.json')
    if (existsSync(cache)) files.push(cache)
    else walk(join(root, 'content/backup'))
  }

  // 純 ASCII 保留標點與輸入計數;其餘依本次建置內容收集,不硬編碼正式文案。
  let text = Array.from({ length: 95 }, (_, i) => String.fromCodePoint(i + 32)).join('')
  function titles(value: unknown): string {
    if (!value || typeof value !== 'object') return ''
    if (Array.isArray(value)) return value.map(titles).join('')
    return Object.entries(value).map(([key, item]) => {
      if (key === 'title' && typeof item === 'string') return item
      if (key === 'title' && Array.isArray(item)) return item.map((part) => part.plain_text ?? part.text?.content ?? '').join('')
      return titles(item)
    }).join('')
  }
  for (const path of files) {
    if (!existsSync(path)) continue
    const raw = readFileSync(path, 'utf8')
    if (path.endsWith('.json')) {
      text += scope === 'serif' ? titles(JSON.parse(raw)) : JSON.stringify(JSON.parse(raw))
    } else {
      const source = raw.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
      text += scope === 'serif'
        ? [...source.matchAll(/<([\w-]+)\b[^>]*\bclass="[^"]*\bfont-serif-tc\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/g)].map((match) => match[2]).join('')
        : source
    }
  }
  return [...new Set([...text].filter((char) => char.codePointAt(0)! >= 32))].sort()
}

export function excludeGlyphs(ranges: string[], glyphs: string[]) {
  const points = glyphs.map((char) => char.codePointAt(0)!).sort((a, b) => a - b)
  const result: string[] = []
  const emit = (start: number, end: number) => {
    if (start <= end) result.push(`U+${start.toString(16)}${start === end ? '' : `-${end.toString(16)}`}`)
  }
  for (const range of ranges) {
    const match = /^U\+([\da-f?]+)(?:-([\da-f]+))?$/i.exec(range.trim())
    if (!match) throw new Error(`無效字型 unicode-range: ${range}`)
    let start = parseInt(match[1]!.replace(/\?/g, '0'), 16)
    const end = parseInt(match[2] ?? match[1]!.replace(/\?/g, 'f'), 16)
    for (const point of points) {
      if (point < start) continue
      if (point > end) break
      emit(start, point - 1)
      start = point + 1
    }
    emit(start, end)
  }
  return result
}

export default defineFontProvider('content', async (_options, context) => {
  const google = await providers.google()(context)
  const root = fileURLToPath(new URL('../', import.meta.url))
  const glyphs = collectFontGlyphs(root)
  const serif = collectFontGlyphs(root, 'serif')
  const home = collectFontGlyphs(root, 'home')
  const homeSet = new Set(home)
  return {
    async resolveFont(family, options) {
      if (!google || !['Noto Sans TC', 'Noto Serif TC'].includes(family)) return
      const content = family === 'Noto Serif TC' ? serif : glyphs
      const remaining = content.filter((char) => !homeSet.has(char))
      const full = await google.resolveFont(family, options)
      const subset = await google.resolveFont(family, {
        ...options,
        options: { experimental: { glyphs: remaining } },
      })
      const primary = await google.resolveFont(family, {
        ...options,
        options: { experimental: { glyphs: home } },
      })
      if (!full || !subset?.fonts.length || !primary?.fonts.length) throw new Error(`無法建立 ${family} 內容字型`)
      return {
        ...full,
        // 字集互斥,避免瀏覽器為相同字元下載內容字型與原始分片。任意新輸入
        // 中文仍由其餘完整 CJK 分片提供,不犧牲彈幕的字元支援。
        fonts: [...full.fonts.flatMap((font) => {
          const unicodeRange = excludeGlyphs(font.unicodeRange ?? ['U+0-10ffff'], [...content, ...home])
          return unicodeRange.length ? [{ ...font, unicodeRange }] : []
        }), ...subset.fonts.map((font) => ({
          ...font,
          unicodeRange: remaining.map((char) => `U+${char.codePointAt(0)!.toString(16)}`),
        })), ...primary.fonts.map((font) => ({
          ...font,
          unicodeRange: home.map((char) => `U+${char.codePointAt(0)!.toString(16)}`),
        }))],
      }
    },
  }
})
