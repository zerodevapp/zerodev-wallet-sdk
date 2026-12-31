# @zerodev/onramp-react-ui

Let users buy crypto with a card or a payment app. Use the ready-made form, or build your own UI
on the same plain functions.

> **Only `environment: 'sandbox'` works so far.** No real money moves, and test tokens arrive on a
> testnet.

## Installation

```bash
pnpm add @zerodev/onramp-react-ui
```

`react` and `react-dom` (18 or 19) are peer dependencies.

## The form

```tsx
import '@zerodev/onramp-react-ui/styles.css'
import { OnrampForm } from '@zerodev/onramp-react-ui'

<OnrampForm
  baseUrl={dataApiUrl}
  projectId="your-project-id"
  environment="sandbox"
  walletAddress="0x…"
/>
```

| Prop | Meaning |
| --- | --- |
| `baseUrl` | Origin of the ZeroDev Data API |
| `projectId` | From the [dashboard](https://dashboard.zerodev.app) |
| `environment` | `sandbox` or `production` (the default) |
| `walletAddress` | Where the crypto goes. Omit it to let the user paste an address |
| `tokens` | Limits the choice: `{ chainId, address }[]`. Native tokens have the zero address |

The form has no frame of its own, so put it inside a `Screen` from `@zerodev/react-ui`, or your own
dialog or page. It shows the amount to pay and to receive, the country, payment method and
destination, and the quote's rate, fees and provider. After the provider opened in a new tab, it
shows the purchase's progress until the crypto arrived, and offers a retry when the purchase failed.
The user can start over at any time; a payment already made at the provider is not cancelled by that.

`OnrampPicker` is the form's dropdown. The `pill` variant is the large trigger of the amount cards,
`inline` the small one of a detail row. Both take the lists from `getOnrampOptions` as they are.

## Your own UI

```ts
import {
  getOnrampOptions,
  getOnrampQuotes,
  getOnrampStatus,
  openOnramp,
} from '@zerodev/onramp-react-ui'

const config = { baseUrl, projectId, environment: 'sandbox' } as const

// What can be bought in a country, and how it can be paid for.
// Without a country, the one of the user's IP address is used.
const options = await getOnrampOptions({ ...config, country: 'US' })

const purchase = {
  country: options.country,
  fiatCurrency: 'USD',
  fiatAmount: 100,
  paymentMethod: 'CREDIT_DEBIT_CARD',
  token: 'USDC_ARBITRUM',
  walletAddress: '0x…',
}

// Every provider's offer, best first.
const [best] = await getOnrampQuotes({ ...config, ...purchase })
```

Open the provider directly from a click. If you await something first, browsers block the new tab:

```ts
const onClick = async () => {
  const { id } = await openOnramp({
    ...config,
    ...purchase,
    provider: best.provider,
  })
  // Poll until `status` is 'completed'.
  const { status, transaction } = await getOnrampStatus({ ...config, sessionId: id })
}
```

- To open the link yourself, call `createOnrampSession`. It returns `{ id, url }`. Links expire
  after a few minutes and work once, so create a new session for each attempt.
- `status` is `waiting`, `pending`, `completed` or `failed`. It stays `waiting` when the user gives
  up, and `failed` can still become `completed` when the user tries another card.
- `tokenAmount` is a decimal string such as `"93.93"`, not base units.

## Errors

All functions reject with an `OnrampError`. Its `message` can be shown to the user, and `reason` is
for code.

```ts
try {
  await getOnrampQuotes({ ...config, ...purchase, fiatAmount: 3 })
} catch (error) {
  if (error instanceof OnrampError && error.reason === 'amount_too_low') {
    // …
  }
}
```

| `reason` | Meaning |
| --- | --- |
| `onramp_not_enabled` | This project cannot use the environment |
| `amount_too_low`, `amount_too_high` | Outside the providers' limits. The message has the limit |
| `no_quotes` | Nobody sells this combination |
| `provider_unavailable` | Try again later |

A request that you cancel with `signal` rejects with the browser's `AbortError` instead.
