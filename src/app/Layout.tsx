import { useCallback, useState, type ReactNode } from 'react'
import { NavLink, useMatch } from 'react-router-dom'
import { TransactionForm } from '../transactions/TransactionForm'
import { SyncBadge } from '../sync/SyncBadge'
import { Icon } from '../ui/Icon'
import { SideEntry } from '../transactions/SideEntry'
import { useIsWide } from './useIsPhone'
import { TransactionFormContext, type FormRequest } from './TransactionFormContext'
import type { BudgetSnapshot } from './useBudget'
import './layout.css'

export function Layout({ data, children }: { data: BudgetSnapshot; children: ReactNode }) {
  const [form, setForm] = useState<FormRequest | null>(null)
  const open = useCallback((request: FormRequest = {}) => setForm(request), [])
  const inAccount = useMatch('/konten/:id')?.params.id
  const inSettings = useMatch('/einstellungen')
  const onEntry = useMatch('/')
  const wide = useIsWide()
  const side = wide && data.accounts.length > 0

  return (
    <TransactionFormContext.Provider value={open}>
      <div className="layout">
        <nav className="nav" aria-label="Bereiche">
          <span className="brand">Budget</span>
          <NavLink to="/" end className="nav-entry">
            <Icon name="plus" size={22} />
            <span>Eintragen</span>
          </NavLink>
          <NavLink to="/budget">
            <Icon name="pie" size={22} />
            <span>Budget</span>
          </NavLink>
          <NavLink to="/konten">
            <Icon name="card" size={22} />
            <span>Konten</span>
          </NavLink>
          <NavLink to="/buchungen">
            <Icon name="castle" size={22} />
            <span>Buchungen</span>
          </NavLink>
          <NavLink to="/einstellungen">
            <Icon name="gear" size={22} />
            <span>Einstellungen</span>
          </NavLink>
          <SyncBadge />
        </nav>
        <main className={side ? 'main with-side' : 'main'}>{children}</main>
        {side && <SideEntry data={data} accountId={inAccount} />}
        {data.accounts.length > 0 && !inSettings && !onEntry && !side && (
          <button className="fab primary" aria-label="Neue Buchung" onClick={() => open({ accountId: inAccount })}>
            <Icon name="plus" size={26} />
          </button>
        )}
      </div>
      {form && <TransactionForm data={data} initial={form.transaction} accountId={form.accountId} repeat={form.repeat} onClose={() => setForm(null)} />}
    </TransactionFormContext.Provider>
  )
}
