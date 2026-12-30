import { IonApp, IonRouterOutlet } from '@ionic/react'
import { IonReactRouter } from '@ionic/react-router'
import { Route } from 'react-router-dom'
import DeepLinks from './components/DeepLinks.tsx'
import MainTabs from './components/MainTabs.tsx'
import RequireAuth from './components/RequireAuth.tsx'
import VaultGate from './components/VaultGate.tsx'
import VaultReminder from './components/VaultReminder.tsx'
import Login from './pages/Login.tsx'
import VaultResetConfirm from './pages/VaultResetConfirm.tsx'
import Verify from './pages/Verify.tsx'

export default function App() {
  return (
    <IonApp>
      <IonReactRouter>
        <DeepLinks />
        <VaultGate />
        <VaultReminder />
        <IonRouterOutlet>
          <Route path="/login" element={<Login />} />
          <Route path="/auth/verify" element={<Verify />} />
          <Route path="/vault/reset" element={<VaultResetConfirm />} />
          <Route
            path="/*"
            element={
              <RequireAuth>
                <MainTabs />
              </RequireAuth>
            }
          />
        </IonRouterOutlet>
      </IonReactRouter>
    </IonApp>
  )
}
