import { createContext, useContext } from 'react'
import type { Transaction } from '../model/types'

export interface FormRequest {
  transaction?: Transaction
  accountId?: string
  /** A new transaction that repeats: „Wiederholen“ starts at monthly. */
  repeat?: boolean
}

export const TransactionFormContext = createContext<(request?: FormRequest) => void>(() => {})

/** Opens the transaction form from anywhere. */
export function useTransactionForm() {
  return useContext(TransactionFormContext)
}
