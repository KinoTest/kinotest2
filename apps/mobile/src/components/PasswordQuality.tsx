import { IonIcon } from '@ionic/react'
import { alertCircle, shieldCheckmark, warning } from 'ionicons/icons'
import type { Quality } from '../lib/passwordQuality.ts'

const LOOK = {
  weak: { icon: alertCircle, color: 'danger', title: 'Feble.', text: 'É moi doado de adiviñar. Engade dúas ou tres palabras.' },
  fair: { icon: warning, color: 'warning', title: 'Regular.', text: 'Poderíase adiviñar. Engade unha ou dúas palabras.' },
  good: { icon: shieldCheckmark, color: 'success', title: 'Bo contrasinal.', text: 'É difícil de adiviñar.' },
}

/** How good a password is: red, yellow or green, always with an icon and words (color alone is not enough). */
export default function PasswordQuality({ quality }: { quality: Quality }) {
  const { icon, color, title, text } = LOOK[quality]
  return (
    <div className={`password-quality ${quality}`}>
      <IonIcon icon={icon} color={color} aria-hidden="true" />
      <span>
        <strong>{title}</strong> {text}
      </span>
    </div>
  )
}
