import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { TransactionsPage } from './transactions/TransactionsPage'
import { AccountPage } from './accounts/AccountPage'
import { AccountsPage } from './accounts/AccountsPage'
import { Layout } from './app/Layout'
import { Onboarding } from './app/Onboarding'
import { useBudget } from './app/useBudget'
import { BudgetPage } from './budget/BudgetPage'
import { SettingsPage } from './settings/SettingsPage'
import { ReportPage } from './reports/ReportPage'
import { QuickEntryPage } from './transactions/QuickEntryPage'
import { useIsPhone } from './app/useIsPhone'
import { useSync } from './sync/SyncProvider'
import { today } from './lib/months'
import { generateDue } from './schedules/schedules'
import { BLOCKED_EVENT, SYNCED_EVENT } from './storage/db'

export function AppRoutes() {
  const data = useBudget()
  const sync = useSync()
  useDueSchedules()
  const blocked = useBlocked()
  const phone = useIsPhone()
  if (!data.loaded) {
    return blocked ? (
      <p className="blocked-notice" role="alert">
        Die App ist noch in einem anderen Fenster oder Tab mit einer älteren Version geöffnet. Bitte schließe es, dann geht es hier weiter.
      </p>
    ) : null
  }
  // A device without accounts and without sync starts with the welcome screen.
  if (data.accounts.length === 0 && data.categories.length === 0 && !sync?.settings) return <Onboarding />

  return (
    <Layout data={data}>
      <Routes>
        <Route path="/" element={phone ? <QuickEntryPage data={data} /> : <Navigate to="/budget" replace />} />
        <Route path="/budget" element={<BudgetPage data={data} />} />
        <Route path="/konten" element={<AccountsPage data={data} />} />
        <Route path="/konten/:id" element={<AccountPage data={data} />} />
        <Route path="/buchungen" element={<TransactionsPage data={data} />} />
        <Route path="/bericht" element={<ReportPage data={data} />} />
        <Route path="/einstellungen" element={<SettingsPage data={data} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}

/** Enters repeating transactions that are due: on start, after a sync, and when the app comes back into view. */
function useDueSchedules() {
  useEffect(() => {
    const run = () => void generateDue(today())
    const onVisible = () => {
      if (document.visibilityState === 'visible') run()
    }
    run()
    window.addEventListener(SYNCED_EVENT, run)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener(SYNCED_EVENT, run)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
}

function useBlocked(): boolean {
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    const onBlocked = () => setBlocked(true)
    window.addEventListener(BLOCKED_EVENT, onBlocked)
    return () => window.removeEventListener(BLOCKED_EVENT, onBlocked)
  }, [])
  return blocked
}
