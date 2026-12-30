import { useState } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { downloadBackup } from '../sync/backup'
import { RestartDialog } from './RestartDialog'
import { CategoriesSection } from './CategoriesSection'
import { RestoreBackup } from './RestoreBackup'
import { SyncSection } from './SyncSection'
import './settings.css'

export function SettingsPage({ data }: { data: BudgetSnapshot }) {
  const [backup, setBackup] = useState<'idle' | 'packing' | 'failed'>('idle')
  const [restarting, setRestarting] = useState(false)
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
      <section className="settings-section" aria-labelledby="backup-heading">
        <h2 id="backup-heading">Sicherung</h2>
        <p className="muted small">Alle Zahlen als ZIP-Datei zum Aufbewahren, in derselben Form wie im Repository. Ohne Zugangsschlüssel.</p>
        <div className="button-row">
          <button onClick={() => void download()} disabled={backup === 'packing'}>
            {backup === 'packing' ? 'Wird gepackt …' : 'Sicherung herunterladen'}
          </button>
          <RestoreBackup />
        </div>
        {backup === 'failed' && (
          <p className="status-error" role="alert">
            Die Sicherung konnte nicht erstellt werden.
          </p>
        )}
      </section>
      <section className="settings-section" aria-labelledby="restart-heading">
        <h2 id="restart-heading">Neustart</h2>
        <p className="muted small">
          Mit einem leeren Budget neu beginnen. Konten, Kategorien, Ziele, Wiederkehrendes und Buchungen in der Zukunft bleiben.
        </p>
        <div className="button-row">
          <button onClick={() => setRestarting(true)}>Neu starten …</button>
        </div>
      </section>
      {restarting && <RestartDialog data={data} onClose={() => setRestarting(false)} />}
    </div>
  )
}
