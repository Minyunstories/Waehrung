import type { BudgetSnapshot } from '../app/useBudget'
import type { Balance } from '../storage/records'

/** Balances from the loaded data (same rule as accountBalances in storage/records.ts). */
export function balancesOf(data: Pick<BudgetSnapshot, 'accounts' | 'transactions'>): Map<string, Balance> {
  const balances = new Map<string, Balance>()
  for (const account of data.accounts) balances.set(account.id, { cleared: 0, total: 0 })
  for (const t of data.transactions) {
    const balance = balances.get(t.accountId)
    if (!balance) continue
    balance.total += t.amount
    if (t.cleared !== 'open') balance.cleared += t.amount
  }
  return balances
}
