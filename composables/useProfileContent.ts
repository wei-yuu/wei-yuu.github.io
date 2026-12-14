import type { ProfileContent } from '~/types/notion'
import { selectProfileContent } from '~/utils/profileContent'

export function useProfileContent(person: 'Yura' | 'Wilson') {
  // key 一定要帶 person——否則 SPA 導航在 /yura 與 /wilson 之間切換時,
  // useAsyncData 會共用同一份 cache,導致換頁後資料沒更新還顯示上一個人的內容。
  const { data, status, error } = useAsyncData(`profile-content-${person}`, async () =>
    selectProfileContent(await $fetch<ProfileContent>('/api/content', { responseType: 'json' }), person),
  )

  const experiences = computed(() =>
    (data.value?.experiences ?? [])
      .slice()
      .sort((a, b) => (b.period?.start ?? '').localeCompare(a.period?.start ?? '')),
  )

  const skills = computed(() =>
    (data.value?.skills ?? [])
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
  )

  // People 資料庫的 Name 就是單一人名(不是 Owner/TargetUser 那種多人 Relation),
  // 直接用大小寫無關比對取那一筆,不需要 isForPerson 的陣列比對邏輯。
  const profile = computed(() =>
    (data.value?.people ?? []).find((item) => item.name.toLowerCase() === person.toLowerCase()),
  )

  // §4.2:selectProfileContent 已依 RoleAttribution 與 Slug 篩選作品入口。
  // 排序前複製陣列,不修改共享的 async-data 快取。
  const relatedProjects = computed(() =>
    (data.value?.projects ?? [])
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
  )

  return { experiences, skills, profile, relatedProjects, status, error }
}
