import type { BudgetSnapshot } from '../app/useBudget'
import type { Balance } from '../storage/records'

/**
 * Balances from the loaded data (same rule as accountBalances in storage/records.ts). With `asOf`,
 * open transactions dated later are left out of the total: they are still to come („In Zukunft“).
 */
export function balancesOf(data: Pick<BudgetSnapshot, 'accounts' | 'transactions'>, asOf?: string): Map<string, Balance> {
  const balances = new Map<string, Balance>()
  for (const account of data.accounts) balances.set(account.id, { cleared: 0, total: 0 })
  for (const t of data.transactions) {
    const balance = balances.get(t.accountId)
    if (!balance) continue
    if (asOf && t.date > asOf && t.cleared === 'open') continue
    balance.total += t.amount
    if (t.cleared !== 'open') balance.cleared += t.amount
  }
  return balances
}
