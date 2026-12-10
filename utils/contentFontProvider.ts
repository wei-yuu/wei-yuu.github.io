import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { join, relative } from 'node:path'
import { defineFontProvider, providers } from 'unifont'
import { isForPerson, mapExperience, mapPerson, mapProject, mapSkill } from './notion'
import type { NotionPage } from '../types/notion'

export function collectFontGlyphs(root: string, scope: 'site' | 'home' | 'serif' | 'resume-ui' | 'project-ui' = 'site') {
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
    if (!scope.endsWith('-ui')) {
      const cache = join(root, '.cache/active-content.json')
      if (existsSync(cache)) files.push(cache)
      else walk(join(root, 'content/backup'))
    }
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
    const name = relative(root, path).replaceAll('\\', '/')
    // 只排除已知另一組專用的 UI;新元件預設共用,不會因分類未更新而缺字。
    const projectOnly = /^(pages\/projects\/|components\/(bullet\/|story\/|ui\/timeline\/|GlassCover\.vue|HighlightIcon\.vue)|composables\/use(?:WeddingContent|Projects)\.ts$)/.test(name)
    const resumeOnly = /^(pages\/(?:wilson|yura)\.vue|components\/(?:ResumeProfile|PersonTabs|ExperienceTimeline|SkillMatrix)\.vue|composables\/useProfileContent\.ts$)/.test(name)
    if ((scope === 'resume-ui' && projectOnly) || (scope === 'project-ui' && resumeOnly)) continue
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

export function collectFontCorpora(root: string): Set<string>[] {
  const cache = join(root, '.cache/active-content.json')
  const raw = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : undefined
  function rows(key: string): NotionPage[] {
    const backup = join(root, `content/backup/${key}.json`)
    const value = raw ? raw[key] : existsSync(backup) ? JSON.parse(readFileSync(backup, 'utf8')) : []
    return Array.isArray(value) ? value : []
  }
  const projects = rows('projects').map(mapProject)
  const people = rows('people').map(mapPerson)
  const experiences = rows('experiences').map(mapExperience)
  const skills = rows('skills').map(mapSkill)
  const profiles = ['Wilson', 'Yura'].map((person) => ({
    people: people.filter((item) => item.name.toLowerCase() === person.toLowerCase()),
    experiences: experiences.filter((item) => isForPerson(item.targetUsers, person)),
    skills: skills.filter((item) => isForPerson(item.targetUsers, person)),
    // 履歷只顯示相關作品的卡片,不包含案例正文。
    projects: projects.filter((item) => item.slug && item.roleAttribution.some((role) => role.person.toLowerCase() === person.toLowerCase()))
      .map(({ title, summary, techStack }) => ({ title, summary, techStack })),
  }))
  const pageDir = join(root, 'content/backup/project-pages')
  const projectPages = raw ? raw.projectPages ?? {} : (existsSync(pageDir)
    ? readdirSync(pageDir).filter((name) => name.endsWith('.json')).map((name) => JSON.parse(readFileSync(join(pageDir, name), 'utf8')))
    : [])
  return [...profiles, { projects, projectPages }].map((content, index) =>
    new Set(collectFontGlyphs(root, index < profiles.length ? 'resume-ui' : 'project-ui').join('') + JSON.stringify(content)),
  )
}

export function partitionFontGlyphs(glyphs: string[], primary: string[], corpora: Set<string>[]) {
  const pinned = new Set(primary)
  const partitions = new Map<string, string[]>()
  for (const char of glyphs) {
    if (pinned.has(char)) continue
    // 依 Wilson/Yura/作品頁的使用組合分組;每個字元只屬於一個分片。
    // 尚未分類的字元也保留,新增頁面或內容不會因此缺字。
    const membership = corpora.map((corpus) => corpus.has(char) ? '1' : '0').join('')
    const key = membership.includes('1') ? membership : '1'.repeat(corpora.length)
    const group = partitions.get(key) ?? []
    group.push(char)
    partitions.set(key, group)
  }
  return [...partitions.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, chars]) => chars)
}

export default defineFontProvider('content', async (_options, context) => {
  const google = await providers.google()(context)
  const root = fileURLToPath(new URL('../', import.meta.url))
  const glyphs = collectFontGlyphs(root)
  const serif = collectFontGlyphs(root, 'serif')
  const home = collectFontGlyphs(root, 'home')
  const homeSet = new Set(home)
  const corpora = collectFontCorpora(root)
  return {
    async resolveFont(family, options) {
      if (!google) return
      if (family === 'Noto Sans TC Full' || family === 'Noto Serif TC Full') {
        const full = await google.resolveFont(family.replace(/ Full$/, ''), options)
        if (!full?.fonts.length) throw new Error(`無法建立 ${family} 完整字型`)
        // 別名只註冊字型;實際頁面已有主字體的度量備援。不要替未使用的
        // .wy-full-* 宣告再產生備援 CSS,避免建置每次另抓遠端字型度量。
        return { ...full, fallbacks: [] }
      }
      if (!['Noto Sans TC', 'Noto Serif TC'].includes(family)) return
      const content = family === 'Noto Serif TC' ? serif : glyphs
      // 襯線中文標題不應因共用首頁字元而連帶下載整份 ASCII。
      // 純中文與中英混合標題各依實際字元選檔,完整字集仍互斥保留。
      const primaryGlyphs = family === 'Noto Serif TC' ? content.filter((char) => char.codePointAt(0)! <= 127) : home
      const primarySet = family === 'Noto Serif TC' ? new Set(primaryGlyphs) : homeSet
      const remaining = content.filter((char) => !primarySet.has(char))
      // 中文仍沿用原先的首頁交集分組,避免故事頁為少量標題帶入其他頁的中文。
      const groups = family === 'Noto Sans TC'
        ? partitionFontGlyphs(content, home, corpora)
        : [remaining.filter((char) => homeSet.has(char)), remaining.filter((char) => !homeSet.has(char))].filter((chars) => chars.length)
      const subsets = await Promise.all(groups.map((chars) => google.resolveFont(family, {
        ...options,
        options: { experimental: { glyphs: chars } },
      })))
      const primary = await google.resolveFont(family, {
        ...options,
        options: { experimental: { glyphs: primaryGlyphs } },
      })
      if (subsets.some((subset) => !subset?.fonts.length) || !primary?.fonts.length) throw new Error(`無法建立 ${family} 內容字型`)
      return {
        // 首屏只宣告已知字集;完整 CJK 由獨立 CSS 的 Full 家族提供。
        fonts: [...subsets.flatMap((subset, index) => subset!.fonts.map((font) => ({
          ...font,
          unicodeRange: groups[index]!.map((char) => `U+${char.codePointAt(0)!.toString(16)}`),
        }))), ...primary.fonts.map((font) => ({
          ...font,
          unicodeRange: primaryGlyphs.map((char) => `U+${char.codePointAt(0)!.toString(16)}`),
        }))],
      }
    },
  }
})
