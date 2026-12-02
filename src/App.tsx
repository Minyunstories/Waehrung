import { Navigate, Route, Routes } from 'react-router-dom'
import { AccountPage } from './accounts/AccountPage'
import { AccountsPage } from './accounts/AccountsPage'
import { Layout } from './app/Layout'
import { Onboarding } from './app/Onboarding'
import { useBudget } from './app/useBudget'
import { BudgetPage } from './budget/BudgetPage'
import { SettingsPage } from './settings/SettingsPage'
import { useSync } from './sync/SyncProvider'

export function AppRoutes() {
  const data = useBudget()
  const sync = useSync()
  if (!data.loaded) return null
  // A device without accounts and without sync starts with the welcome screen.
  if (data.accounts.length === 0 && data.categories.length === 0 && !sync?.settings) return <Onboarding />

  return (
    <Layout data={data}>
      <Routes>
        <Route path="/" element={<BudgetPage data={data} />} />
        <Route path="/konten" element={<AccountsPage data={data} />} />
        <Route path="/konten/:id" element={<AccountPage data={data} />} />
        <Route path="/einstellungen" element={<SettingsPage data={data} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}
