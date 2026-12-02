import { useState } from 'react'
import { NewAccountDialog } from '../accounts/NewAccountDialog'
import { SyncSection } from '../settings/SyncSection'
import { seedStarter } from '../storage/records'
import '../settings/settings.css'

/** First start on a device: begin from scratch, or fetch the numbers from the data repository. */
export function Onboarding() {
  const [step, setStep] = useState<'choose' | 'new' | 'connect'>('choose')

  return (
    <div className="onboarding">
      <h1>Willkommen</h1>
      <p className="muted">Gib jedem Euro eine Aufgabe. Deine Zahlen bleiben auf deinen Geräten und in deinem privaten GitHub-Repository.</p>
      {step === 'choose' && (
        <div className="onboarding-choices">
          <button className="primary" onClick={() => setStep('new')}>
            Neu anfangen
          </button>
          <button onClick={() => setStep('connect')}>Mit meinem Daten-Repository verbinden</button>
          <p className="muted small">Hast du die App schon auf einem anderen Gerät benutzt? Dann verbinde dich, und deine Zahlen werden geholt.</p>
        </div>
      )}
      {step === 'new' && (
        <NewAccountDialog
          onClose={() => setStep('choose')}
          onCreated={() => {
            void seedStarter()
          }}
        />
      )}
      {step === 'connect' && (
        <div className="onboarding-connect">
          <SyncSection />
          <button className="ghost" onClick={() => setStep('choose')}>
            Zurück
          </button>
        </div>
      )}
    </div>
  )
}
