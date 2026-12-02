import { useState } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { downloadBackup } from '../sync/backup'
import { CategoriesSection } from './CategoriesSection'
import { SchedulesSection } from './SchedulesSection'
import { SyncSection } from './SyncSection'
import './settings.css'

export function SettingsPage({ data }: { data: BudgetSnapshot }) {
  const [backup, setBackup] = useState<'idle' | 'packing' | 'failed'>('idle')
  const download = async () => {
    setBackup('packing')
    try {
      await downloadBackup()
      setBackup('idle')
    } catch {
      setBackup('failed')
    }
  }

  return (
    <div className="page settings-page">
      <header className="page-head">
        <h1>Einstellungen</h1>
      </header>
      <SyncSection />
      <CategoriesSection data={data} />
      <SchedulesSection data={data} />
      <section className="settings-section" aria-labelledby="backup-heading">
        <h2 id="backup-heading">Sicherung</h2>
        <p className="muted small">Alle Zahlen als ZIP-Datei zum Aufbewahren, in derselben Form wie im Repository. Ohne Zugangsschlüssel.</p>
        <div className="button-row">
          <button onClick={() => void download()} disabled={backup === 'packing'}>
            {backup === 'packing' ? 'Wird gepackt …' : 'Sicherung herunterladen'}
          </button>
        </div>
        {backup === 'failed' && (
          <p className="status-error" role="alert">
            Die Sicherung konnte nicht erstellt werden.
          </p>
        )}
      </section>
    </div>
  )
}
