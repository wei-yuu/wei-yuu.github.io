import { expect, test } from '@playwright/test'

for (const person of ['Wilson', 'Yura']) {
  test(`${person} 的靜態 payload 僅含本人履歷,停用 JavaScript 仍可閱讀與列印`, async ({ browser, request }) => {
    const route = `/${person.toLowerCase()}`
    const response = await request.get(`${route}/_payload.json`)
    expect(response.ok()).toBe(true)
    // Nuxt 的 devalue 格式以索引指向共享值;檢查真正的 async-data 根物件。
    const values = await response.json()
    const data = values[values[values[0].data][1]]
    const profile = values[data[`profile-content-${person}`]]
    expect(Object.keys(profile).sort()).toEqual(['experiences', 'people', 'projects', 'skills'])
    for (const ref of values[profile.people]) {
      expect(values[values[ref].name].toLowerCase()).toBe(person.toLowerCase())
    }
    for (const ref of values[profile.projects]) {
      expect(Object.keys(values[ref]).sort()).toEqual(['id', 'order', 'slug', 'summary', 'title'])
    }

    const context = await browser.newContext({ javaScriptEnabled: false })
    try {
      const page = await context.newPage()
      await page.goto(`http://localhost:4173${route}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(person)
      const mainText = await page.locator('main').innerText()
      const experiences = page.locator('section').filter({ has: page.getByRole('heading', { name: '工作經歷', exact: true }) })
      expect(await experiences.locator('ol > li').count()).toBe(values[profile.experiences].length)
      await page.emulateMedia({ media: 'print' })
      expect(await page.locator('main').innerText()).toContain('工作經歷')
      for (const ref of values[profile.experiences]) {
        const company = values[values[ref].company]
        if (company) {
          expect(mainText).toContain(company)
          await expect(experiences.getByText(company, { exact: true }).first()).toBeVisible()
        }
      }
    } finally {
      await context.close()
    }
  })
}

test('人物切換與返回後保留完整履歷,案例仍從完整資料載入', async ({ page, request }) => {
  await page.goto('/wilson')
  await page.waitForLoadState('networkidle')
  const original = await page.locator('main').innerText()
  await page.getByRole('link', { name: 'Yura', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Yura')
  await page.getByRole('link', { name: 'Wilson', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wilson')
  expect(await page.locator('main').innerText()).toBe(original)

  const response = await request.get('/api/content')
  const content = await response.json()
  expect(content).toHaveProperty('projectPages')
  const project = content.projects.find((item: { slug: string }) => item.slug === 'wedding')
  expect(project).toBeTruthy()
  await page.locator('main').getByRole('link', { name: new RegExp(project.title) }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${project.title} Case Study`)
  if (project.background) await expect(page.getByText(project.background, { exact: true })).toBeVisible()
})
