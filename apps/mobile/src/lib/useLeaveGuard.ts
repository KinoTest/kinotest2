import { useEffect } from 'react'

/**
 * While `dirty`, the browser asks before reloading or closing the page (the app runs as a web page, so a draft
 * would be lost). In-app navigation and the browser's back button are not covered here.
 */
export function useLeaveGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = '' // older browsers need it to show the prompt
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])
}
