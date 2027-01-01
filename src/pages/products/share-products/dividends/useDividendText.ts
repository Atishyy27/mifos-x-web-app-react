/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { useTranslation } from 'react-i18next'

import type { Dividend, DividendProduct } from './dividendsApi'

const STATUSES = ['initiated', 'approved', 'posted'] as const

/** A dividend's amount and status, as both dividend pages show them */
export const useDividendText = (currency: DividendProduct['currency']) => {
  const { t, i18n } = useTranslation('products')
  return {
    amount: (value?: number) => {
      if (value === undefined) return '—'
      const digits = currency?.decimalPlaces
      const number = new Intl.NumberFormat(i18n.language, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits ?? 6,
      }).format(value)
      return `${number} ${currency?.code ?? ''}`.trim()
    },
    status: (status: Dividend['status']) => {
      const code = status?.code?.split('.').pop()
      const known = STATUSES.find(name => name === code)
      return known
        ? t(`shareDividends.status.${known}`)
        : (status?.value ?? '—')
    },
  }
}
