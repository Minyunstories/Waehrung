import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HashRouter } from 'react-router-dom'
import { beforeEach, expect, test } from 'vitest'
import { AppRoutes } from '../App'
import { clearAll, listLive } from '../storage/db'
import { createAccount } from '../storage/records'
import { runSync } from './engine'
import { createFakeGitHub } from './fakeGitHub'
import { loadSettings } from './settings'
import { SyncProvider } from './SyncProvider'

let repo: ReturnType<typeof createFakeGitHub>

beforeEach(async () => {
  await clearAll()
  localStorage.clear()
  repo = createFakeGitHub()
})

test('a new device connects from the welcome screen and fetches the numbers', async () => {
  // Another device filled the repository before.
  await createAccount('Girokonto', 50000, '2026-12-01')
  await runSync(repo)
  await clearAll()

  const user = userEvent.setup()
  window.location.hash = '/'
  render(
    <SyncProvider createApi={() => repo} changeDelay={20} retryDelay={50}>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </SyncProvider>,
  )
  await user.click(await screen.findByRole('button', { name: 'Mit meinem Daten-Repository verbinden' }))
  await user.type(screen.getByLabelText('Repository'), 'Minyunstories/MeineZahlen')
  await user.type(screen.getByLabelText('Zugangsschlüssel'), 'github_pat_test1234')
  await user.click(screen.getByRole('button', { name: 'Speichern' }))
  await waitFor(async () => expect((await listLive('accounts')).map((a) => a.name)).toEqual(['Girokonto']))
  expect(loadSettings()).toEqual({ owner: 'Minyunstories', repo: 'MeineZahlen', token: 'github_pat_test1234' })
  expect(await screen.findByText('500,00 €')).toBeInTheDocument()
})

test('a change on this device reaches the repository by itself', async () => {
  localStorage.setItem('mb.sync', JSON.stringify({ owner: 'o', repo: 'r', token: 't' }))
  window.location.hash = '/'
  render(
    <SyncProvider createApi={() => repo} changeDelay={20} retryDelay={50}>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </SyncProvider>,
  )
  await screen.findByRole('link', { name: /Sync:/ })
  await createAccount('Bargeld', 1000, '2026-12-01')
  await waitFor(async () => expect((await repo.files()).get('budget/accounts.json')).toContain('Bargeld'), { timeout: 3000 })
  expect(await screen.findByRole('link', { name: 'Sync: Synchronisiert' })).toBeInTheDocument()
})
