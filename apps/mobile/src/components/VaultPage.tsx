import { IonPage } from '@ionic/react'
import type { ReactNode } from 'react'
import { useMasterKey } from '../lib/vaultKey.ts'

/**
 * A page of the Patients section. Ionic keeps the pages mounted, so while the data is locked the content is taken out
 * (with everything it had decrypted in its state) and loads again after unlocking. The IonPage itself is never
 * swapped, or Ionic would leave a blank screen. The content has to be a component: its state must live below this one.
 */
export default function VaultPage({ children }: { children: ReactNode }) {
  const key = useMasterKey()
  return <IonPage>{key && children}</IonPage>
}
