/**
 * @zerodev/onramp-react-ui
 * Buy crypto with a card or a payment app: plain functions, and a React form on top of them.
 */

export type {
  OnrampCountry,
  OnrampEnvironment,
  OnrampErrorReason,
  OnrampFees,
  OnrampFiatCurrency,
  OnrampOptions,
  OnrampPaymentMethod,
  OnrampProvider,
  OnrampQuote,
  OnrampSession,
  OnrampSessionStatus,
  OnrampStatus,
  OnrampToken,
  OnrampTransaction,
} from '@zerodev/data-api-contract'
export {
  type CreateOnrampSessionParameters,
  createOnrampSession,
  type GetOnrampOptionsParameters,
  type GetOnrampQuotesParameters,
  type GetOnrampStatusParameters,
  getOnrampOptions,
  getOnrampQuotes,
  getOnrampStatus,
  type OnrampConfig,
  OnrampError,
  openOnramp,
} from './client'
export { OnrampForm, type OnrampFormProps } from './components/OnrampForm'
export {
  OnrampPicker,
  type OnrampPickerItem,
  type OnrampPickerProps,
} from './components/OnrampPicker'
export {
  type Purchase,
  PurchaseStatus,
  type PurchaseStatusProps,
} from './components/PurchaseStatus'
