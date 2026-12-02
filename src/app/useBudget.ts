import { useEffect, useState } from 'react'
import { CHANGED_EVENT, listLive, SYNCED_EVENT } from '../storage/db'
import type { Account, Assignment, Category, CategoryGroup, Schedule, Transaction } from '../model/types'

export interface BudgetSnapshot {
  loaded: boolean
  accounts: Account[]
  groups: CategoryGroup[]
  categories: Category[]
  assignments: Assignment[]
  transactions: Transaction[]
  schedules: Schedule[]
}

const EMPTY: BudgetSnapshot = { loaded: false, accounts: [], groups: [], categories: [], assignments: [], transactions: [], schedules: [] }

async function load(): Promise<BudgetSnapshot> {
  const [accounts, groups, categories, assignments, transactions, schedules] = await Promise.all([
    listLive('accounts'),
    listLive('groups'),
    listLive('categories'),
    listLive('assignments'),
    listLive('transactions'),
    listLive('schedules'),
  ])
  const byOrder = <T extends { order: number; name: string }>(a: T, b: T) => a.order - b.order || a.name.localeCompare(b.name, 'de')
  return {
    loaded: true,
    accounts: accounts.sort(byOrder),
    groups: groups.sort(byOrder),
    categories: categories.sort(byOrder),
    assignments,
    transactions,
    schedules,
  }
}

/** Everything that is not deleted, fresh after every change here or from another device. */
export function useBudget(): BudgetSnapshot {
  const [data, setData] = useState<BudgetSnapshot>(EMPTY)
  useEffect(() => {
    let alive = true
    let version = 0
    const refresh = () => {
      const mine = ++version
      void load().then((next) => {
        if (alive && mine === version) setData(next)
      })
    }
    refresh()
    window.addEventListener(CHANGED_EVENT, refresh)
    window.addEventListener(SYNCED_EVENT, refresh)
    return () => {
      alive = false
      window.removeEventListener(CHANGED_EVENT, refresh)
      window.removeEventListener(SYNCED_EVENT, refresh)
    }
  }, [])
  return data
}
