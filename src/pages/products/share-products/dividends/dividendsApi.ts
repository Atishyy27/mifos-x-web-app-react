/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import fineract from '@/lib/axios'

/**
 * Typed calls to Fineract's share dividend API. The generated client has them
 * too, but types every request and response as a string.
 */

/** Newer Fineract versions send 100 rows at most */
const MAX_PAGE_SIZE = 100
export const PAGE_SIZES = [10, 25, 50, MAX_PAGE_SIZE]

type Status = { id?: number; code?: string; value?: string }

export type Dividend = {
  id: number
  amount?: number
  /** `...initiated` until it is approved; a scheduler job then pays it out */
  status?: Status
  dividendPeriodStartDate?: number[]
  dividendPeriodEndDate?: number[]
}

export type DividendProduct = {
  id: number
  name?: string
  currency?: {
    code?: string
    decimalPlaces?: number
    inMultiplesOf?: number
  }
}

/** What one share account gets from a dividend */
export type AccountDividend = {
  id: number
  accountData?: {
    id?: number
    accountNo?: string
    clientId?: number
    clientName?: string
  }
  amount?: number
  /** `...posted` once the job has paid it into the savings account */
  status?: Status
}

export type DividendPayload = {
  dividendPeriodStartDate: string
  dividendPeriodEndDate: string
  /** Sent as text, since a JS number can't hold Fineract's DECIMAL(19,6) */
  dividendAmount: string
}

const path = (productId: number) => `v1/shareproduct/${productId}/dividend`

export const getDividendProduct = async (
  productId: number,
  signal?: AbortSignal
) =>
  (
    await fineract.get<DividendProduct>(`v1/products/share/${productId}`, {
      signal,
    })
  ).data

/** One page of a product's dividends, the newest first */
export const listDividends = async (
  productId: number,
  page: number,
  pageSize: number,
  signal?: AbortSignal
) => {
  const { data } = await fineract.get<{
    totalFilteredRecords?: number
    pageItems?: Dividend[]
  }>(path(productId), {
    signal,
    // Without a limit newer Fineract versions send the first 10 only
    params: {
      offset: (page - 1) * pageSize,
      limit: pageSize,
      orderBy: 'id',
      sortOrder: 'DESC',
    },
  })
  return {
    total: data?.totalFilteredRecords ?? 0,
    dividends: data?.pageItems ?? [],
  }
}

/**
 * One dividend, or null when the product has no such dividend. Fineract has no
 * request for it: GET .../dividend/:id returns the amount of each account, and
 * does so for a dividend of another product too.
 */
export const findDividend = async (
  productId: number,
  dividendId: number,
  signal?: AbortSignal
): Promise<Dividend | null> => {
  for (let page = 1; ; page++) {
    const { dividends, total } = await listDividends(
      productId,
      page,
      MAX_PAGE_SIZE,
      signal
    )
    const found = dividends.find(({ id }) => id === dividendId)
    if (found) return found
    if (dividends.length === 0 || page * MAX_PAGE_SIZE >= total) return null
  }
}

/** One page of the amounts a dividend gives each share account */
export const listAccountDividends = async (
  productId: number,
  dividendId: number,
  page: number,
  pageSize: number,
  signal?: AbortSignal
) => {
  const { data } = await fineract.get<{
    totalFilteredRecords?: number
    pageItems?: AccountDividend[]
  }>(`${path(productId)}/${dividendId}`, {
    signal,
    params: {
      offset: (page - 1) * pageSize,
      limit: pageSize,
      orderBy: 'id',
      sortOrder: 'ASC',
    },
  })
  return {
    total: data?.totalFilteredRecords ?? 0,
    accounts: data?.pageItems ?? [],
  }
}

/** Resolves to false when maker-checker only queued the approval */
export const approveDividend = async (
  productId: number,
  dividendId: number
): Promise<boolean> => {
  const { data } = await fineract.put<{ rollbackTransaction?: boolean }>(
    `${path(productId)}/${dividendId}`,
    {},
    { params: { command: 'approve' } }
  )
  return !data?.rollbackTransaction
}

/** Resolves to false when maker-checker only queued it for approval */
export const createDividend = async (
  productId: number,
  payload: DividendPayload
): Promise<boolean> => {
  const { data } = await fineract.post<{ rollbackTransaction?: boolean }>(
    path(productId),
    { ...payload, dateFormat: 'yyyy-MM-dd', locale: 'en' }
  )
  return !data?.rollbackTransaction
}

/**
 * Whether Fineract refused a dividend because nobody held shares in the
 * period, which its own text doesn't say clearly.
 */
export const hasNoEligibleShares = (error: unknown): boolean => {
  const errors = (
    error as {
      response?: {
        data?: { errors?: { userMessageGlobalisationCode?: string }[] }
      }
    }
  )?.response?.data?.errors
  return (errors ?? []).some(
    ({ userMessageGlobalisationCode: code }) =>
      code === 'error.msg.shareproduct.shareaccounts.not.defined' ||
      code === 'error.msg.divident.processing.eligible.shares.not.found'
  )
}
