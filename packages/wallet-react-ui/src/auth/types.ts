export type AuthMethod =
  | 'email'
  | 'google'
  | 'x'
  | 'passkey'
  | 'external-wallet'

export type AuthStep =
  | 'sign-up'
  | 'email-verification'
  | 'otp-input'
  | 'verifying-otp'
  | 'passkey-prompt'
  | 'wallet-connecting'
  | 'oauth-in-progress'
  | 'authenticated'
  | 'error'

export type EmailAuthMethod = 'magicLink' | 'otp'
