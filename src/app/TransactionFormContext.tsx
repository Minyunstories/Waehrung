import { createContext, useContext } from 'react'
import type { Transaction } from '../model/types'

export interface FormRequest {
  transaction?: Transaction
  accountId?: string
}

export const TransactionFormContext = createContext<(request?: FormRequest) => void>(() => {})

/** Opens the transaction form from anywhere. */
export function useTransactionForm() {
  return useContext(TransactionFormContext)
}
