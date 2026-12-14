import type { ProfileContent, ProjectItem } from '../types/notion'
import { isForPerson } from './notion'

export type ProfilePageContent = Pick<ProfileContent, 'people' | 'experiences' | 'skills'> & {
  projects: Pick<ProjectItem, 'id' | 'title' | 'slug' | 'summary' | 'order'>[]
}

// 在 useAsyncData handler 回傳前選取,SSG payload 只序列化此人物的履歷資料。
// 公開 /api/content 保持完整,其他人物與案例繼續使用各自的快取 key。
export function selectProfileContent(content: ProfileContent, person: 'Wilson' | 'Yura'): ProfilePageContent {
  return {
    people: content.people.filter((item) => item.name.toLowerCase() === person.toLowerCase()),
    experiences: content.experiences.filter((item) => isForPerson(item.targetUsers, person)),
    skills: content.skills.filter((item) => isForPerson(item.targetUsers, person)),
    projects: content.projects
      .filter((item) => item.slug && item.roleAttribution.some((role) => role.person.toLowerCase() === person.toLowerCase()))
      .map(({ id, title, slug, summary, order }) => ({ id, title, slug, summary, order })),
  }
}
