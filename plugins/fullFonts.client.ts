export default defineNuxtPlugin(() => {
  onNuxtReady(() => {
    // 已知網站文字由主字集覆蓋;訪客聚焦文字輸入時才註冊完整中文字集。
    // 讓唯讀頁面省下完整 CJK 宣告,輸入期間則由同字體備援支援其他中文。
    let started = false
    function load(event?: FocusEvent) {
      const target = event?.target ?? document.activeElement
      if (!(target instanceof HTMLElement) || !target.closest('input, textarea, [contenteditable="true"]')) return
      if (started) return
      started = true
      document.removeEventListener('focusin', load)
      void import('~/assets/css/full-fonts.css').catch(() => {
        // 網路失敗時保留主字集與系統備援,不讓背景樣式請求中斷頁面。
      })
    }
    document.addEventListener('focusin', load)
    load()
  })
})
