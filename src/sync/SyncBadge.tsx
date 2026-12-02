import { Link } from 'react-router-dom'
import { useSync, type SyncState } from './SyncProvider'
import './sync.css'

export const SYNC_LABEL: Record<SyncState, string> = {
  unconfigured: 'Sync nicht eingerichtet',
  idle: 'Synchronisiert',
  pending: 'Änderungen ausstehend',
  running: 'Wird synchronisiert …',
  offline: 'Offline',
  error: 'Sync-Fehler',
}

/** A small dot with the sync state; leads to the settings. */
export function SyncBadge() {
  const sync = useSync()
  if (!sync) return null
  return (
    <Link to="/einstellungen" className={`sync-status sync-${sync.state}`} aria-label={`Sync: ${SYNC_LABEL[sync.state]}`} title={SYNC_LABEL[sync.state]}>
      <span className="sync-dot" aria-hidden="true" />
      <span className="sync-label">{SYNC_LABEL[sync.state]}</span>
    </Link>
  )
}
