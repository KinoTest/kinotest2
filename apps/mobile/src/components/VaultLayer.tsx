import { useLayoutEffect, useState, type ReactNode } from 'react'

/**
 * A layer over the Patients pages, not a page: Ionic keeps the section's pages mounted and must not swap their
 * IonPage, and the tab bar stays usable so the therapist can go to Therapies. The pages underneath are made inert
 * while it is mounted (no focus, no clicks, hidden from screen readers).
 */
export default function VaultLayer({ label, children }: { label: string; children: ReactNode }) {
  const [bottom, setBottom] = useState(0)

  // Leave the tab bar uncovered, and make the pages underneath inert.
  // After a reload the layer can mount before the tabs: wait for them (one check per frame).
  useLayoutEffect(() => {
    let frame = 0
    let bar: Element | null = null
    let outlet: Element | null = null
    const observer = new ResizeObserver(() => setBottom(bar?.getBoundingClientRect().height ?? 0))
    const attach = () => {
      bar = document.querySelector('ion-tab-bar')
      outlet = document.querySelector('ion-tabs ion-router-outlet')
      if (!bar || !outlet) {
        frame = requestAnimationFrame(attach)
        return
      }
      observer.observe(bar)
      outlet.setAttribute('inert', '')
    }
    attach()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      outlet?.removeAttribute('inert')
    }
  }, [])

  return (
    <div className="vault-gate" style={{ bottom }} role="dialog" aria-modal="true" aria-label={label}>
      {children}
    </div>
  )
}
