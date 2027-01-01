/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'

import { AppBreadCrumbs } from '@/components/custom/breadcrumbs/AppBreadCrumbs'
import { HasPermission } from '@/components/custom/permissions/PermissionGuard'
import RouteSuccessMessage from '@/components/custom/route-success-message/RouteSuccessMessage'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDate } from '@/lib/date-utils'
import DividendPager from './DividendPager'
import {
  getDividendProduct,
  listDividends,
  PAGE_SIZES,
  type Dividend,
  type DividendProduct,
} from './dividendsApi'
import { useDividendText } from './useDividendText'

type Loaded = {
  key?: string
  product?: DividendProduct
  dividends?: Dividend[]
  total?: number
  failed?: boolean
}

const DividendList = ({ productId }: { productId: number }) => {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('products')
  const { t: tc } = useTranslation('common')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0])
  const [attempt, setAttempt] = useState(0)
  // Kept with the page it was loaded for, so old rows never pass for the next
  const key = `${page}/${pageSize}/${attempt}`
  const [loaded, setLoaded] = useState<Loaded>({})

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      getDividendProduct(productId, controller.signal),
      listDividends(productId, page, pageSize, controller.signal),
    ])
      .then(([product, { dividends, total }]) => {
        if (!controller.signal.aborted)
          setLoaded({ key, product, dividends, total })
      })
      .catch(() => {
        if (controller.signal.aborted) return
        console.error('Failed to load the share product dividends')
        setLoaded(previous => ({ ...previous, key, failed: true }))
      })
    return () => controller.abort()
  }, [productId, page, pageSize, key])

  const ready = loaded.key === key && !loaded.failed
  const failed = loaded.key === key && loaded.failed
  const { product, total = 0 } = loaded
  const text = useDividendText(product?.currency)
  const dividends = ready ? (loaded.dividends ?? []) : []
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const productPath = `/products/share-products/${productId}`

  return (
    <div className="min-h-screen px-6 py-10 max-w-7xl mx-auto text-[15px]">
      <AppBreadCrumbs
        showTitle
        items={[
          { label: tc('nav.home'), href: '/home' },
          { label: t('title'), href: '/products' },
          { label: t('shareProducts'), href: '/products/share-products' },
          { label: product?.name ?? String(productId), href: productPath },
          { label: t('shareDividends.title'), current: true },
        ]}
      />

      <RouteSuccessMessage className="mb-4" />

      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <HasPermission permission="CREATE_DIVIDEND_SHAREPRODUCT">
          <Button
            asChild
            className="bg-[#1074b9] hover:bg-[#1074c9] px-6 py-3 text-base text-white"
          >
            <Link to={`${productPath}/dividends/create`}>
              <Plus /> {t('shareDividends.create')}
            </Link>
          </Button>
        </HasPermission>
        <DividendPager
          page={page}
          pageSize={pageSize}
          hasNext={ready && page < pages}
          onPage={setPage}
          onPageSize={setPageSize}
        />
      </div>

      {failed && (
        <div className="mb-4 flex items-center gap-4">
          <p role="alert" className="text-sm text-red-600">
            {t('shareDividends.loadFailed')}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAttempt(attempt + 1)}
          >
            {tc('dashboard.retry')}
          </Button>
        </div>
      )}

      <div className="bg-white dark:bg-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-700 shadow-sm">
        <Table>
          <TableCaption className="text-sm text-gray-500 dark:text-gray-400 pt-6 pb-2">
            {ready
              ? total === 0
                ? t('shareDividends.none')
                : tc('pagination.showing', {
                    current: dividends.length,
                    total,
                    page,
                    pages,
                  })
              : !failed && tc('status.loading')}
          </TableCaption>
          <TableHeader>
            <TableRow className="text-base">
              {(['startDate', 'endDate', 'amount', 'status'] as const).map(
                field => (
                  <TableHead key={field} className="px-6 py-4">
                    {t(`shareDividends.fields.${field}`)}
                  </TableHead>
                )
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {dividends.map(dividend => (
              <TableRow
                key={dividend.id}
                onClick={() =>
                  navigate(`${productPath}/dividends/${dividend.id}`)
                }
                className="cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors text-base"
              >
                <TableCell className="px-6 py-4">
                  {/* The row's own click would open the page a second time */}
                  <Link
                    to={`${productPath}/dividends/${dividend.id}`}
                    onClick={e => e.stopPropagation()}
                  >
                    {formatDate(
                      dividend.dividendPeriodStartDate,
                      i18n.language
                    )}
                  </Link>
                </TableCell>
                <TableCell className="px-6 py-4">
                  {formatDate(dividend.dividendPeriodEndDate, i18n.language)}
                </TableCell>
                <TableCell className="px-6 py-4">
                  {text.amount(dividend.amount)}
                </TableCell>
                <TableCell className="px-6 py-4">
                  {text.status(dividend.status)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

/** The dividends of the share product in the URL */
const ShareProductDividends = () => {
  const { id } = useParams()
  return <DividendList key={id} productId={Number(id)} />
}

export default ShareProductDividends
