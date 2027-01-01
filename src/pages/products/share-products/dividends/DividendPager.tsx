/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { PAGE_SIZES } from './dividendsApi'

const DividendPager = ({
  page,
  pageSize,
  hasNext,
  onPage,
  onPageSize,
}: {
  page: number
  pageSize: number
  hasNext: boolean
  onPage: (page: number) => void
  onPageSize: (pageSize: number) => void
}) => {
  const { t } = useTranslation('common')
  return (
    <div className="flex items-center gap-2 ml-auto">
      <Select
        value={String(pageSize)}
        onValueChange={value => {
          onPageSize(Number(value))
          onPage(1)
        }}
      >
        <SelectTrigger
          aria-label={t('pagination.itemsPerPage')}
          className="w-[140px] h-11 text-base"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PAGE_SIZES.map(size => (
            <SelectItem key={size} value={String(size)}>
              {size}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="outline"
        size="sm"
        disabled={page === 1}
        onClick={() => onPage(page - 1)}
      >
        {t('actions.prev')}
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={!hasNext}
        onClick={() => onPage(page + 1)}
      >
        {t('actions.next')}
      </Button>
    </div>
  )
}

export default DividendPager
