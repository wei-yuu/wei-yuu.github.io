import { describe, expect, it } from 'vitest'
import { mapExperience, mapPerson, mapProject, mapSkill } from '../../utils/notion'
import { selectProfileContent } from '../../utils/profileContent'
import type { ProfileContent } from '../../types/notion'

function fixture(): ProfileContent {
  const person = mapPerson({ id: 'person', properties: {} })
  const experience = mapExperience({ id: 'experience', properties: {} })
  const skill = mapSkill({ id: 'skill', properties: {} })
  const project = { ...mapProject({ id: 'project', properties: {} }), title: 'Case', slug: 'case', summary: 'Summary' }
  return {
    people: [{ ...person, name: 'WILSON' }, { ...person, name: 'Yura' }],
    experiences: [
      { ...experience, id: 'wilson', targetUsers: ['wilson'] },
      { ...experience, id: 'yura', targetUsers: ['Yura'] },
      { ...experience, id: 'shared', targetUsers: ['Yura', 'Wilson'] },
      { ...experience, id: 'unassigned', targetUsers: [] },
    ],
    skills: [{ ...skill, targetUsers: ['Wilson'] }],
    projects: [
      { ...project, id: 'wilson', roleAttribution: [{ person: 'WILSON', role: 'Dev' }] },
      { ...project, id: 'yura', roleAttribution: [{ person: 'Yura', role: 'Dev' }] },
      { ...project, id: 'shared', roleAttribution: [{ person: 'Wilson', role: 'Dev' }, { person: 'Yura', role: 'Design' }] },
      { ...project, id: 'unpublished', slug: '', roleAttribution: [{ person: 'Wilson', role: 'Dev' }] },
    ],
    projectPages: {},
    updatedAt: '2026-12-14',
  }
}

describe('履歷 payload', () => {
  it('以不分大小寫的人名保留所屬與共用資料,排除其他人及未發布作品', () => {
    const content = fixture()
    const wilson = selectProfileContent(content, 'Wilson')
    const yura = selectProfileContent(content, 'Yura')
    expect(wilson.people.map((item) => item.name)).toEqual(['WILSON'])
    expect(yura.people.map((item) => item.name)).toEqual(['Yura'])
    expect(wilson.experiences.map((item) => item.id)).toEqual(['wilson', 'shared'])
    expect(yura.experiences.map((item) => item.id)).toEqual(['yura', 'shared'])
    expect(wilson.skills).toHaveLength(1)
    expect(yura.skills).toEqual([])
    expect(wilson.projects.map((item) => item.id)).toEqual(['wilson', 'shared'])
    expect(yura.projects.map((item) => item.id)).toEqual(['yura', 'shared'])
  })

  it('只序列化履歷與作品入口所需欄位,不修改完整來源', () => {
    const content = fixture()
    const before = structuredClone(content)
    const result = selectProfileContent(content, 'Wilson')
    expect(Object.keys(result).sort()).toEqual(['experiences', 'people', 'projects', 'skills'])
    expect(result.projects[0]).toEqual({ id: 'wilson', title: 'Case', slug: 'case', summary: 'Summary', order: null })
    result.experiences.reverse()
    result.projects.reverse()
    expect(content).toEqual(before)
  })

  it('空資料維持可渲染的空陣列', () => {
    expect(selectProfileContent({ people: [], experiences: [], skills: [], projects: [], projectPages: {}, updatedAt: '' }, 'Yura'))
      .toEqual({ people: [], experiences: [], skills: [], projects: [] })
  })
})
