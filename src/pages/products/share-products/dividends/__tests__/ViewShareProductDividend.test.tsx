/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import i18next from 'i18next'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import commonLocale from '@/locales/en-US/common.json'
import productsLocale from '@/locales/en-US/products.json'
import { routePermission } from '@/lib/route-permissions'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  granted: ['ALL_FUNCTIONS'],
}))

vi.mock('@/lib/axios', () => ({
  default: { get: mocks.get, put: mocks.put },
}))
vi.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({
    can: (permission: string) =>
      mocks.granted.includes('ALL_FUNCTIONS') ||
      mocks.granted.includes(permission),
  }),
}))

import ShareProductDividends from '../ShareProductDividends'
import ViewShareProductDividend from '../ViewShareProductDividend'

vi.setConfig({ testTimeout: 30000 })

const LIST = '/products/share-products/1/dividends'
const status = (name: string) => ({
  code: `shareAccountDividendStatusType.${name}`,
  value: `Dividend ${name}`,
})
const dividend = (id: number, name = 'initiated') => ({
  id,
  amount: 100,
  status: status(name),
  dividendPeriodStartDate: [2025, 2, 1],
  dividendPeriodEndDate: [2025, 3, 1],
})
// How Fineract split 100 between 20 and 10 shares
const account = (
  id: number,
  clientName: string,
  amount: number,
  name = 'initiated'
) => ({
  id,
  accountData: {
    id: id + 10,
    accountNo: `00000000${id}`,
    clientId: id + 20,
    clientName,
  },
  amount,
  status: status(name),
})

let dividends: ReturnType<typeof dividend>[]
let accounts: ReturnType<typeof account>[]

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/products/share-products/:id/dividends"
          element={<ShareProductDividends />}
        />
        <Route
          path="/products/share-products/:id/dividends/:dividendId"
          element={<ViewShareProductDividend />}
        />
      </Routes>
    </MemoryRouter>
  )

const rows = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map(row =>
      within(row)
        .getAllByRole('cell')
        .map(cell => cell.textContent)
    )
const button = (name: string) => screen.queryByRole('button', { name })
const openDialog = async () => {
  fireEvent.click(
    await screen.findByRole('button', { name: 'Approve Dividend' })
  )
  return screen.findByRole('alertdialog')
}
const confirm = () => fireEvent.click(button('Approve')!)

beforeAll(async () => {
  if (!i18next.isInitialized) await i18next.init({ lng: 'en-US' })
  i18next.addResourceBundle('en-US', 'products', productsLocale, true, true)
  i18next.addResourceBundle('en-US', 'common', commonLocale, true, true)
  await i18next.changeLanguage('en-US')
})

beforeEach(() => {
  mocks.granted = ['ALL_FUNCTIONS']
  dividends = [dividend(1)]
  accounts = [account(1, 'Bela Zed', 66.67), account(2, 'Asha Holder', 33.33)]
  mocks.get.mockImplementation(
    async (url: string, config?: { params?: Record<string, number> }) => {
      if (url === 'v1/products/share/1')
        return {
          data: {
            id: 1,
            name: 'Member Shares',
            currency: { code: 'USD', decimalPlaces: 2 },
          },
        }
      const all = url.endsWith('/dividend') ? dividends : accounts
      const { offset = 0, limit = 10 } = config?.params ?? {}
      return {
        data: {
          totalFilteredRecords: all.length,
          // Newer Fineract versions send 100 at most
          pageItems: all.slice(offset, offset + Math.min(limit, 100)),
        },
      }
    }
  )
  mocks.put.mockImplementation(async () => {
    dividends = [dividend(1, 'approved')]
    return { data: { resourceId: 1 } }
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.resetAllMocks()
})

describe('share product dividend', () => {
  it('opens from the list and shows what each account gets', async () => {
    renderAt(LIST)
    fireEvent.click(await screen.findByText('100.00 USD'))
    await screen.findByText('Bela Zed')
    expect(rows()).toEqual([
      ['Bela Zed', '000000001', '66.67 USD', 'Initiated'],
      ['Asha Holder', '000000002', '33.33 USD', 'Initiated'],
    ])
    expect(screen.getByText('000000001').getAttribute('href')).toBe(
      '/clients/21/shares-accounts/11/general'
    )
  })

  it('finds a dividend that is not on the first page', async () => {
    dividends = Array.from({ length: 101 }, (_, i) => dividend(i + 100))
    renderAt(`${LIST}/200`)
    await screen.findByText('Bela Zed')
    expect(screen.getByText('100.00 USD')).toBeTruthy()
  })

  it('does not show the accounts of another product', async () => {
    // Fineract answers for dividend 7 whatever the product in the URL
    renderAt(`${LIST}/7`)
    await screen.findByText('This share product has no such dividend.')
    expect(screen.queryByText('Bela Zed')).toBeNull()
    expect(button('Approve Dividend')).toBeNull()
  })

  it('approves only once it is confirmed, then shows the new status', async () => {
    renderAt(`${LIST}/1`)
    const dialog = await openDialog()
    expect(dialog.textContent).toContain('100.00 USD will be paid')
    expect(mocks.put).not.toHaveBeenCalled()

    confirm()
    const result = await screen.findByText(/^Dividend approved\./)
    expect(mocks.put.mock.calls).toEqual([
      ['v1/shareproduct/1/dividend/1', {}, { params: { command: 'approve' } }],
    ])
    await screen.findByText('Approved')
    // The accounts are only paid when the job runs
    expect(rows().map(row => row[3])).toEqual(['Initiated', 'Initiated'])
    expect(button('Approve Dividend')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(result))
  })

  it('does nothing when the confirmation is cancelled', async () => {
    renderAt(`${LIST}/1`)
    await openDialog()
    fireEvent.click(button('Cancel')!)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(mocks.put).not.toHaveBeenCalled()
    expect(button('Approve Dividend')).toBeTruthy()
  })

  it('says so when maker-checker only queued the approval', async () => {
    mocks.put.mockResolvedValue({
      data: { commandId: 31, resourceId: 1, rollbackTransaction: true },
    })
    renderAt(`${LIST}/1`)
    await openDialog()
    confirm()
    await screen.findByText('Dividend sent for approval.')
    expect(screen.queryByText('Approved')).toBeNull()
  })

  it('reloads when someone else has approved it already', async () => {
    mocks.put.mockImplementation(async () => {
      dividends = [dividend(1, 'approved')]
      throw {
        response: {
          data: {
            errors: [{ defaultUserMessage: 'Already approved elsewhere' }],
          },
        },
      }
    })
    renderAt(`${LIST}/1`)
    await openDialog()
    confirm()
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Already approved elsewhere'
    )
    await screen.findByText('Approved')
    expect(button('Approve Dividend')).toBeNull()
  })

  it('shows the accounts as posted after the job, with nothing to approve', async () => {
    dividends = [dividend(1, 'approved')]
    accounts = [account(1, 'Bela Zed', 100, 'posted')]
    renderAt(`${LIST}/1`)
    await screen.findByText('Posted')
    expect(button('Approve Dividend')).toBeNull()
  })

  it('offers the approval only to a role that may approve', async () => {
    mocks.granted = ['READ_DIVIDEND_SHAREPRODUCT']
    renderAt(`${LIST}/1`)
    await screen.findByText('Bela Zed')
    expect(button('Approve Dividend')).toBeNull()
    expect(routePermission(`${LIST}/1`)).toBe('READ_DIVIDEND_SHAREPRODUCT')
    expect(routePermission(`${LIST}/create`)).toBe(
      'CREATE_DIVIDEND_SHAREPRODUCT'
    )
  })

  it('offers a retry when it failed to load', async () => {
    mocks.get.mockRejectedValueOnce(new Error('Network Error'))
    renderAt(`${LIST}/1`)
    await screen.findByText('The dividend could not be loaded.')
    fireEvent.click(button('Try again')!)
    await screen.findByText('Bela Zed')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
