/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { AppBreadCrumbs } from '@/components/custom/breadcrumbs/AppBreadCrumbs'
import { HasPermission } from '@/components/custom/permissions/PermissionGuard'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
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
import { datatableErrorMessage } from '@/lib/datatables-api'
import { formatDate } from '@/lib/date-utils'
import {
  captureTarget,
  isCurrentTarget,
  type RequestTarget,
} from '@/lib/http-client'
import DividendPager from './DividendPager'
import {
  approveDividend,
  findDividend,
  getDividendProduct,
  listAccountDividends,
  PAGE_SIZES,
  type AccountDividend,
  type Dividend,
  type DividendProduct,
} from './dividendsApi'
import { useDividendText } from './useDividendText'

type Loaded = {
  key?: string
  product?: DividendProduct
  /** null when the product has no such dividend */
  dividend?: Dividend | null
  accounts?: AccountDividend[]
  total?: number
  /** Where the dividend was loaded from, the only place to approve it */
  target?: RequestTarget
  failed?: boolean
}

const DividendDetails = ({
  productId,
  dividendId,
}: {
  productId: number
  dividendId: number
}) => {
  const { t, i18n } = useTranslation('products')
  const { t: tc } = useTranslation('common')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0])
  const [attempt, setAttempt] = useState(0)
  // Kept with the page it was loaded for, so old rows never pass for the next
  const key = `${page}/${pageSize}/${attempt}`
  const [loaded, setLoaded] = useState<Loaded>({})
  const [confirming, setConfirming] = useState(false)
  const [approving, setApproving] = useState(false)
  const [result, setResult] = useState<{ text: string; error?: boolean }>()
  const resultRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const target = captureTarget()
    Promise.all([
      getDividendProduct(productId, signal),
      findDividend(productId, dividendId, signal),
      listAccountDividends(productId, dividendId, page, pageSize, signal),
    ])
      .then(([product, dividend, { accounts, total }]) => {
        if (!signal.aborted)
          setLoaded({ key, product, dividend, accounts, total, target })
      })
      .catch(() => {
        if (signal.aborted) return
        console.error('Failed to load the share dividend')
        setLoaded(previous => ({ ...previous, key, failed: true }))
      })
    return () => controller.abort()
  }, [productId, dividendId, page, pageSize, key])

  const current = loaded.key === key
  const failed = current && loaded.failed
  const { product, dividend, total = 0 } = loaded
  const text = useDividendText(product?.currency)
  const ready = current && !failed && !!dividend
  const accounts = ready ? (loaded.accounts ?? []) : []
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const productPath = `/products/share-products/${productId}`
  const canApprove = ready && dividend.status?.code?.endsWith('.initiated')

  const approve = async () => {
    // Another tab signed in to another tenant, where the id is another dividend
    if (!loaded.target || !isCurrentTarget(loaded.target)) {
      setResult({ text: t('breachConfigurations.tenantChanged'), error: true })
      setConfirming(false)
      return
    }
    setApproving(true)
    try {
      const approved = await approveDividend(productId, dividendId)
      setResult({
        text: t(approved ? 'shareDividends.approved' : 'shareDividends.queued'),
      })
    } catch (error) {
      console.error('Failed to approve the share dividend')
      setResult({
        text: datatableErrorMessage(error) ?? t('shareDividends.approveFailed'),
        error: true,
      })
    } finally {
      setApproving(false)
      setConfirming(false)
      // A refusal can mean someone else has approved it, so reload then too
      setAttempt(previous => previous + 1)
    }
  }

  const period = {
    start: formatDate(dividend?.dividendPeriodStartDate, i18n.language),
    end: formatDate(dividend?.dividendPeriodEndDate, i18n.language),
  }

  return (
    <div className="min-h-screen px-6 py-10 max-w-7xl mx-auto text-[15px]">
      <AppBreadCrumbs
        showTitle
        items={[
          { label: tc('nav.home'), href: '/home' },
          { label: t('title'), href: '/products' },
          { label: t('shareProducts'), href: '/products/share-products' },
          { label: product?.name ?? String(productId), href: productPath },
          {
            label: t('shareDividends.title'),
            href: `${productPath}/dividends`,
          },
          {
            label: dividend
              ? t('shareDividends.period', period)
              : String(dividendId),
            current: true,
          },
        ]}
      />

      {result && (
        <p
          ref={resultRef}
          tabIndex={-1}
          role={result.error ? 'alert' : 'status'}
          className={`mb-4 text-sm outline-none ${result.error ? 'text-red-600' : 'text-green-700 dark:text-green-300'}`}
        >
          {result.text}
        </p>
      )}
      {failed && (
        <div className="mb-4 flex items-center gap-4">
          <p role="alert" className="text-sm text-red-600">
            {t('shareDividends.viewFailed')}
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
      {current && dividend === null && (
        <p role="alert" className="mb-4 text-sm text-red-600">
          {t('shareDividends.notFound')}
        </p>
      )}

      {dividend && (
        <dl className="mb-6 grid gap-4 sm:grid-cols-3 bg-white dark:bg-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-700 shadow-sm p-6">
          {(
            [
              ['period', t('shareDividends.period', period)],
              ['amount', text.amount(dividend.amount)],
              ['status', text.status(dividend.status)],
            ] as const
          ).map(([field, value]) => (
            <div key={field}>
              <dt className="text-sm text-zinc-500 dark:text-zinc-400">
                {t(`shareDividends.fields.${field}`)}
              </dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {dividend !== null && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <HasPermission permission="APPROVE_DIVIDEND_SHAREPRODUCT">
              <AlertDialog
                open={confirming}
                onOpenChange={open => {
                  if (!approving) setConfirming(open)
                }}
              >
                {(canApprove || confirming) && (
                  <AlertDialogTrigger asChild>
                    <Button
                      className="bg-[#1074b9] hover:bg-[#1074c9] px-6 py-3 text-base text-white"
                      onClick={() => setResult(undefined)}
                    >
                      {t('shareDividends.approve')}
                    </Button>
                  </AlertDialogTrigger>
                )}
                <AlertDialogContent
                  onCloseAutoFocus={event => {
                    // After an approval the button is gone, so focus the result
                    if (!resultRef.current) return
                    event.preventDefault()
                    resultRef.current.focus()
                  }}
                >
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {t('shareDividends.approve')}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {t('shareDividends.approveConfirm', {
                        amount: text.amount(dividend?.amount),
                      })}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={approving}>
                      {tc('actions.cancel')}
                    </AlertDialogCancel>
                    <AlertDialogAction
                      disabled={approving}
                      onClick={event => {
                        // Keeps the dialog open until the request finishes
                        event.preventDefault()
                        void approve()
                      }}
                    >
                      {tc('actions.approve')}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </HasPermission>
            <DividendPager
              page={page}
              pageSize={pageSize}
              hasNext={ready && page < pages}
              onPage={setPage}
              onPageSize={setPageSize}
            />
          </div>

          <div className="bg-white dark:bg-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-700 shadow-sm">
            <Table>
              <TableCaption className="text-sm text-gray-500 dark:text-gray-400 pt-6 pb-2">
                {ready
                  ? tc('pagination.showing', {
                      current: accounts.length,
                      total,
                      page,
                      pages,
                    })
                  : !failed && tc('status.loading')}
              </TableCaption>
              <TableHeader>
                <TableRow className="text-base">
                  {(['client', 'account', 'amount', 'status'] as const).map(
                    field => (
                      <TableHead key={field} className="px-6 py-4">
                        {t(`shareDividends.fields.${field}`)}
                      </TableHead>
                    )
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {accounts.map(({ id, accountData, amount, status }) => (
                  <TableRow key={id} className="text-base">
                    <TableCell className="px-6 py-4">
                      {accountData?.clientName ?? '—'}
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      {accountData?.id && accountData.clientId ? (
                        <Link
                          className="text-blue-600 hover:underline"
                          to={`/clients/${accountData.clientId}/shares-accounts/${accountData.id}/general`}
                        >
                          {accountData.accountNo}
                        </Link>
                      ) : (
                        (accountData?.accountNo ?? '—')
                      )}
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      {text.amount(amount)}
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      {text.status(status)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  )
}

/** The dividend in the URL, with the amount of each share account */
const ViewShareProductDividend = () => {
  const { id, dividendId } = useParams()
  return (
    <DividendDetails
      key={`${id}/${dividendId}`}
      productId={Number(id)}
      dividendId={Number(dividendId)}
    />
  )
}

export default ViewShareProductDividend
