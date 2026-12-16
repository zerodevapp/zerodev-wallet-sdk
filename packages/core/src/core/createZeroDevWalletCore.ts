import type { LocalAccount } from 'viem/accounts'
import { toViemAccount } from '../adapters/viem.js'
import {
  type CreateTransportOptions,
  createClient,
  type ZeroDevWalletClient,
  zeroDevWalletTransport,
} from '../client/index.js'
import { DEFAULT_ORGANIZATION_ID, KMS_SERVER_URL } from '../constants.js'
import { RestRequestError } from '../errors/request.js'
import { createNoopPasskeyStamper } from '../stampers/noopPasskeyStamper.js'
import type { ApiKeyStamper, PasskeyStamper } from '../stampers/types.js'
import {
  createStorageManager,
  type StorageAdapter,
} from '../storage/manager.js'
import { SessionType, type ZeroDevWalletSession } from '../types/session.js'
import { withCrossTabLock } from '../utils/crossTabLock.js'
import { encryptOtpAttempt } from '../utils/encryptOtpAttempt.js'
import { createOrganizationIdResolver } from '../utils/resolveOrganizationId.js'
import {
  humanReadableDateTime,
  normalizeTimestamp,
  parseSession,
} from '../utils/utils.js'
export interface ZeroDevWalletConfigCore {
  organizationId?: string
  proxyBaseUrl?: string
  projectId: string
  sessionStorage: StorageAdapter
  rpId: string
  apiKeyStamper: ApiKeyStamper
  passkeyStamper?: PasskeyStamper
  fetchOptions?: CreateTransportOptions['fetchOptions']
  /**
   * @internal The package reported in the `X-SDK-Version` header. Wrapper
   * packages set their own name and version; apps should not set it.
   */
  sdkVersion?: string
}

export type { StorageAdapter, StorageManager } from '../storage/manager.js'
// Re-export new session types
export type { StamperType, ZeroDevWalletSession } from '../types/session.js'

export type AuthParams =
  | {
      type: 'oauth'
      provider: string
      sessionId: string
    }
  | {
      type: 'passkey'
      mode: 'register' | 'login'
    }
  | {
      type: 'otp'
      mode: 'sendOtp'
      email: string
      contact: {
        type: 'email' | 'sms'
        contact: string
      }
    }
  | {
      type: 'otp'
      mode: 'verifyOtp'
      otpId: string
      otpCode: string
      /**
       * The encryption target bundle returned by the matching `sendOtp` call.
       * Required — used to HPKE-encrypt the OTP attempt to the enclave.
       */
      otpEncryptionTargetBundle: string
    }
  | {
      type: 'magicLink'
      mode: 'send'
      email: string
    }
  | {
      type: 'magicLink'
      mode: 'verify'
      otpId: string
      code: string
      /**
       * The encryption target bundle returned by the matching `sendMagicLink`
       * (a.k.a. magicLink `send`) call. Required for the encrypted-OTP flow.
       */
      otpEncryptionTargetBundle: string
    }

export interface ZeroDevWalletSDK {
  /**
   * The raw API client. Each call stamps with the key this instance loaded and
   * the token the caller passes, so it is not kept in step with other tabs;
   * for requests that must be, use `toAccount()`.
   */
  client: ZeroDevWalletClient
  auth: (params: AuthParams) => Promise<any>

  getPublicKey: () => Promise<string | null>

  getSession: () => Promise<ZeroDevWalletSession | undefined>
  getAllSessions: () => Promise<Record<string, ZeroDevWalletSession>>
  switchSession: (
    sessionId: string,
  ) => Promise<ZeroDevWalletSession | undefined>
  clearSession: (sessionId: string) => Promise<void>
  clearAllSessions: () => Promise<void>
  refreshSession: (
    sessionId?: string,
  ) => Promise<ZeroDevWalletSession | undefined>

  /**
   * Revoke the active remote key, then erase local state. `force` still tries
   * remote revocation first but permits local recovery if that attempt fails;
   * use it only when accepting that the remote key may remain until expiry.
   */
  logout: (options?: {
    force?: boolean
    /**
     * Only log out while the active session belongs to this account; otherwise
     * resolve `true` and change nothing, e.g. when another tab signed in someone else.
     */
    account?: { organizationId: string; userId: string }
    /**
     * Only log out while this is the active session, e.g. one the server
     * rejected; otherwise resolve `true` and change nothing.
     */
    sessionId?: string
  }) => Promise<boolean>

  /**
   * An account whose every request reads the stored token and stamps with its
   * key under the cross-tab lock, so it follows another tab's refresh, and
   * refuses once another tab signed in to a different owner.
   */
  toAccount: () => Promise<LocalAccount>
}

// The browser/native key vault is a single physical slot shared by SDK
// instances, so key transitions must be serialized across projects.
let keyTransitionTail = Promise.resolve()

export async function createZeroDevWalletCore(
  config: ZeroDevWalletConfigCore,
): Promise<ZeroDevWalletSDK> {
  const { projectId, sessionStorage, rpId, apiKeyStamper, organizationId } =
    config
  const passkeyStamper = config.passkeyStamper ?? createNoopPasskeyStamper()

  const sessionStorageManager = createStorageManager(sessionStorage)

  const client = createClient({
    apiKeyStamper,
    passkeyStamper,
    transport: zeroDevWalletTransport({
      baseUrl: config.proxyBaseUrl || `${KMS_SERVER_URL}/api/v1`,
      ...(config.fetchOptions && { fetchOptions: config.fetchOptions }),
      ...(config.sdkVersion && { sdkVersion: config.sdkVersion }),
    }),
  })

  // Resolve the Turnkey parent org that stamp-login is signed against: explicit
  // override → backend fetch (/server-info/parent-org-id, cached) → hardcoded
  // fallback if the endpoint is unavailable (older backends). This is why the
  // org no longer needs to be hardcoded/overridden per environment.
  const resolveOrganizationId = createOrganizationIdResolver({
    organizationId,
    fetchParentOrgId: async () => (await client.getParentOrgId()).parentOrgId,
    fallback: DEFAULT_ORGANIZATION_ID,
  })

  let preparedOAuthPublicKey: string | undefined

  const prepareFreshKeyRotation = async () => {
    if (preparedOAuthPublicKey) {
      await client.apiKeyStamper.discardKeyRotation()
      preparedOAuthPublicKey = undefined
    }
    return client.apiKeyStamper.prepareKeyRotation()
  }

  const withKeyTransition = async <T>(transition: () => Promise<T>) => {
    const result = keyTransitionTail.then(transition)
    keyTransitionTail = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  const normalizeKey = (key: string) => key.replace(/^0x/, '').toLowerCase()
  // A key this tab reloaded because another tab committed it, so a refresh can
  // still adopt that tab's session; cleared when this tab commits its own key.
  let keyFromAnotherTab: string | null = null
  // This tab's key commits that succeeded and those still running, so a reload
  // that overlapped one, possible only without Web Locks, never labels this
  // tab's key as another tab's, while a failed attempt doesn't count.
  const ownCommits = { committed: 0, inFlight: 0 }

  // Another tab may have rotated the shared key since this tab's stamper loaded
  // it. Callers hold the cross-tab lock and pass a stored session, so reload()
  // never runs on an empty vault, where it would generate a key.
  const reconcileApiKey = async (session: ZeroDevWalletSession) => {
    if (session.stamperType !== 'apiKey' || !client.apiKeyStamper.reload) return
    const expected = session.publicKey ?? parseSession(session.token).publicKey
    const commitsBefore = ownCommits.committed
    const loaded = await client.apiKeyStamper.getPublicKey()
    if (
      expected &&
      (!loaded || normalizeKey(loaded) !== normalizeKey(expected))
    ) {
      await client.apiKeyStamper.reload()
      const reloaded = await client.apiKeyStamper.getPublicKey()
      // Without Web Locks the vault can hold a third tab's half-committed key;
      // pairing the session's token with it would stamp as that tab.
      if (!reloaded || normalizeKey(reloaded) !== normalizeKey(expected)) {
        throw new Error(
          "The key vault doesn't hold the stored session's key; another tab may be replacing it.",
        )
      }
      // Only a key the reload changed, with no commit of this tab's own around
      // it, came from another tab.
      if (
        normalizeKey(reloaded) !== normalizeKey(loaded ?? '') &&
        ownCommits.committed === commitsBefore &&
        ownCommits.inFlight === 0
      ) {
        keyFromAnotherTab = reloaded
      }
    }
  }

  // Reads the token and stamps with its key under one shared hold, so no tab
  // can rotate them in between, and refuses to act for another account than
  // the one the caller started with.
  const withActiveCredentials = <T>(
    account: { organizationId: string; userId: string },
    request: (token: string) => Promise<T>,
  ) =>
    withCrossTabLock(
      async () => {
        const active = await sessionStorageManager.getActiveSession()
        if (!active?.token) {
          throw new Error(
            'No active session token; refusing to make a request without authentication.',
          )
        }
        if (
          active.organizationId !== account.organizationId ||
          active.userId !== account.userId
        ) {
          throw new Error(
            'Refusing to sign: the active session belongs to another owner than this account.',
          )
        }
        await reconcileApiKey(active)
        return request(active.token)
      },
      { mode: 'shared' },
    )

  const createReplacementSession = (
    token: string,
    expectedPublicKey: string,
    idPrefix: 'indexedDb' | 'oauth' | 'otp',
    sessionType?: SessionType,
  ): ZeroDevWalletSession => {
    const parsed = parseSession(token)
    if (
      !parsed.publicKey ||
      normalizeKey(parsed.publicKey) !== normalizeKey(expectedPublicKey)
    ) {
      throw new Error(
        'Session public key does not match the locally prepared signing key',
      )
    }
    const now = Date.now()
    return {
      id: `session_${idPrefix}_${now}`,
      userId: parsed.userId,
      organizationId: parsed.organizationId,
      stamperType: 'apiKey',
      sessionType: sessionType ?? parsed.sessionType ?? SessionType.READ_WRITE,
      token,
      publicKey: expectedPublicKey,
      expiry: parsed.expiry,
      createdAt: now,
    }
  }

  // Callers must hold the cross-tab lock; see commitReplacementSession.
  const commitReplacementSessionLocked = async (
    session: ZeroDevWalletSession,
    targetPublicKey: string,
  ) => {
    await sessionStorageManager.stageSessionTransition(session, targetPublicKey)
    ownCommits.inFlight++
    try {
      await commitOwnKeyAndSession(targetPublicKey)
    } finally {
      ownCommits.inFlight--
    }
  }

  const commitOwnKeyAndSession = async (targetPublicKey: string) => {
    try {
      await client.apiKeyStamper.commitKeyRotation()
      // This tab's own key is active now, not one taken over from another tab.
      keyFromAnotherTab = null
      ownCommits.committed++
    } catch (error) {
      await client.apiKeyStamper.discardKeyRotation()
      const activePublicKey = await client.apiKeyStamper.getPublicKey()
      const recovered =
        await sessionStorageManager.recoverSessionTransition(activePublicKey)
      if (
        !activePublicKey ||
        normalizeKey(activePublicKey) !== normalizeKey(targetPublicKey) ||
        !recovered
      ) {
        throw error
      }
      keyFromAnotherTab = null
      ownCommits.committed++
      return
    }

    try {
      const committed = await sessionStorageManager.commitSessionTransition()
      if (!committed) {
        throw new Error('Session transition journal disappeared before commit')
      }
    } catch (error) {
      const recovered = await sessionStorageManager.recoverSessionTransition(
        await client.apiKeyStamper.getPublicKey(),
      )
      if (!recovered) throw error
    }
  }
  const commitReplacementSession = (
    session: ZeroDevWalletSession,
    targetPublicKey: string,
  ) =>
    withCrossTabLock(() =>
      commitReplacementSessionLocked(session, targetPublicKey),
    )

  await withKeyTransition(() =>
    withCrossTabLock(async () => {
      // The stamper read the vault before this tab got the lock; another tab
      // may have committed a new key since. A stale key here would look like a
      // mismatch and clear that tab's valid session.
      await client.apiKeyStamper.reload?.()
      const activePublicKey = await client.apiKeyStamper.getPublicKey()
      await sessionStorageManager.recoverSessionTransition(activePublicKey)
      const restoredSession = await sessionStorageManager.getActiveSession()
      if (restoredSession) {
        try {
          const restoredPublicKey = parseSession(
            restoredSession.token,
          ).publicKey
          if (
            !activePublicKey ||
            !restoredPublicKey ||
            normalizeKey(activePublicKey) !== normalizeKey(restoredPublicKey)
          ) {
            await sessionStorageManager.clearAllSessions()
          }
        } catch {
          await sessionStorageManager.clearAllSessions()
        }
      }
    }),
  )

  return {
    client,
    async getPublicKey() {
      return withKeyTransition(async () => {
        if (preparedOAuthPublicKey) return preparedOAuthPublicKey
        preparedOAuthPublicKey = await client.apiKeyStamper.prepareKeyRotation()
        return preparedOAuthPublicKey
      })
    },

    async getSession() {
      return sessionStorageManager.getActiveSession()
    },

    async getAllSessions() {
      const sessions = await sessionStorageManager.listSessions()
      const sessionMap: Record<string, ZeroDevWalletSession> = {}
      for (const session of sessions) {
        sessionMap[session.id] = session
      }
      return sessionMap
    },

    async switchSession(sessionId: string) {
      const activeSessionKey = await sessionStorageManager.getActiveSessionKey()
      if (sessionId !== activeSessionKey) {
        throw new Error(
          'Session switching is not supported with a single active key vault',
        )
      }
      return sessionStorageManager.getActiveSession()
    },

    async clearSession(sessionId: string) {
      if ((await sessionStorageManager.getActiveSessionKey()) === sessionId) {
        throw new Error(
          'Refusing to clear the active session locally; use logout() to revoke its remote key first.',
        )
      }
      await sessionStorageManager.clearSession(sessionId)
    },

    async clearAllSessions() {
      // Under the lock, so it cannot remove another tab's in-flight journal.
      return withKeyTransition(() =>
        withCrossTabLock(async () => {
          if (await sessionStorageManager.getActiveSession()) {
            throw new Error(
              'Refusing to clear the active session locally; use logout() to revoke its remote key first.',
            )
          }
          await sessionStorageManager.clearAllSessions()
        }),
      )
    },

    async refreshSession(sessionId?: string) {
      // Without an id, refresh the session active when called, so a tab that
      // then waits behind another tab's refresh adopts it instead of rotating
      // again. Read now but awaited inside, so the call keeps its queue place.
      const expected =
        sessionId === undefined
          ? sessionStorageManager.getActiveSessionKey()
          : Promise.resolve(sessionId)
      expected.catch(() => undefined)
      return withKeyTransition(() =>
        withCrossTabLock(async () => {
          const expectedId = await expected
          const activeSessionKey =
            await sessionStorageManager.getActiveSessionKey()
          const activeSession = await sessionStorageManager.getActiveSession()
          if (!activeSession) {
            throw new Error('No active session')
          }
          if (expectedId && expectedId !== activeSessionKey) {
            // Another tab replaced the session while this one waited. Adopt it
            // only when that tab also replaced the key under this one, now or
            // earlier, when a request reloaded it. Within one tab, a call
            // without an id refreshes the current session and an inactive id
            // stays an error. Callers should still compare the identity: the
            // other tab may have signed in to a different account.
            if (activeSession.stamperType === 'apiKey') {
              const keyBefore = await client.apiKeyStamper.getPublicKey()
              await client.apiKeyStamper.reload?.()
              const activePublicKey = await client.apiKeyStamper.getPublicKey()
              const replacedByAnotherTab =
                normalizeKey(activePublicKey ?? '') !==
                  normalizeKey(keyBefore ?? '') ||
                normalizeKey(activePublicKey ?? '') ===
                  normalizeKey(keyFromAnotherTab ?? '')
              if (
                activePublicKey &&
                replacedByAnotherTab &&
                normalizeKey(activePublicKey) ===
                  normalizeKey(activeSession.publicKey ?? '') &&
                normalizeTimestamp(activeSession.expiry) > Date.now()
              ) {
                return activeSession
              }
            }
            if (sessionId !== undefined) {
              throw new Error(
                'Refreshing an inactive session is not supported with a single active key vault',
              )
            }
          }
          if (activeSession.stamperType !== 'apiKey') {
            throw new Error('Invalid session type')
          }

          // The login is stamped with the current key, which another tab may
          // have rotated in since this tab loaded it.
          await reconcileApiKey(activeSession)
          const targetPublicKey = await prepareFreshKeyRotation()
          try {
            const data = await client.loginWithStamp({
              targetPublicKey,
              projectId,
              // A session-key login names the Turnkey parent org, which the
              // backend resolves to the sub-org of the stamped credential; the
              // org is signed into the stamp and sent in the body, and the two
              // must match. Only an OTP login names the sub-org.
              organizationId: await resolveOrganizationId(),
              stampWith: 'apiKey',
            })
            const session = createReplacementSession(
              data.session,
              targetPublicKey,
              'indexedDb',
              SessionType.READ_WRITE,
            )
            await commitReplacementSessionLocked(session, targetPublicKey)
            return session
          } catch (error) {
            await client.apiKeyStamper.discardKeyRotation()
            throw error
          }
        }),
      )
    },

    // [TODO] refactor to smaller utils/actions
    async auth(params: AuthParams) {
      switch (params.type) {
        case 'oauth': {
          return withKeyTransition(async () => {
            const targetPublicKey =
              preparedOAuthPublicKey ??
              (await client.apiKeyStamper.prepareKeyRotation())
            preparedOAuthPublicKey = undefined
            try {
              const popSignature = await client.apiKeyStamper.signPending(
                params.sessionId,
              )
              const data = await client.authenticateWithOAuth({
                provider: params.provider,
                projectId,
                sessionId: params.sessionId,
                popSignature,
              })

              if (!data.session) {
                await client.apiKeyStamper.discardKeyRotation()
                return data
              }
              const session = createReplacementSession(
                data.session,
                targetPublicKey,
                'oauth',
              )
              await commitReplacementSession(session, targetPublicKey)
              return data
            } catch (error) {
              await client.apiKeyStamper.discardKeyRotation()
              throw error
            }
          })
        }
        case 'passkey': {
          const { type } = params
          if (
            type === 'passkey' &&
            'mode' in params &&
            params.mode === 'register'
          ) {
            return withKeyTransition(async () => {
              if (await sessionStorageManager.getActiveSession()) {
                throw new Error(
                  'Passkey registration requires an unauthenticated wallet; logout before registering a new wallet.',
                )
              }
              const registrationPublicKey = await prepareFreshKeyRotation()
              try {
                const name = `ZeroDevWallet-${humanReadableDateTime()}`
                const { attestation, encodedChallenge } =
                  await passkeyStamper.register({
                    rp: { id: rpId, name: 'ZeroDev Wallet' },
                    userName: name,
                  })
                const data = await client.registerWithPasskey({
                  attestation,
                  challenge: encodedChallenge,
                  projectId,
                  encodedPublicKey: registrationPublicKey,
                })

                // From here the shared vault changes, so hold the cross-tab
                // lock; the passkey prompt above stays outside it.
                return await withCrossTabLock(async () => {
                  // Registration proves the temporary key exists remotely. Make
                  // it active so it can authorize the durable replacement key.
                  await client.apiKeyStamper.commitKeyRotation()
                  const targetPublicKey = await prepareFreshKeyRotation()
                  const loginData = await client.loginWithStamp({
                    projectId,
                    targetPublicKey,
                    // Name the parent org (see the refreshSession note); the
                    // backend resolves the sub-org from the stamped credential.
                    organizationId: await resolveOrganizationId(),
                  })
                  const session = createReplacementSession(
                    loginData.session,
                    targetPublicKey,
                    'indexedDb',
                  )
                  await commitReplacementSessionLocked(session, targetPublicKey)
                  return data
                })
              } catch (error) {
                await client.apiKeyStamper.discardKeyRotation()
                throw error
              }
            })
          }
          if (
            type === 'passkey' &&
            'mode' in params &&
            params.mode === 'login'
          ) {
            return withKeyTransition(async () => {
              const targetPublicKey = await prepareFreshKeyRotation()
              try {
                const loginData = await client.loginWithStamp({
                  targetPublicKey,
                  projectId,
                  // Name the parent org, not the user's sub-org (see the
                  // refreshSession note); the backend resolves the sub-org from
                  // the stamped passkey credential.
                  organizationId: await resolveOrganizationId(),
                  stampWith: 'passkey',
                })
                const session = createReplacementSession(
                  loginData.session,
                  targetPublicKey,
                  'indexedDb',
                )
                await commitReplacementSession(session, targetPublicKey)
                return loginData
              } catch (error) {
                await client.apiKeyStamper.discardKeyRotation()
                throw error
              }
            })
          }
          throw new Error('Passkey authentication requires passkey parameter')
        }
        case 'otp':
        case 'magicLink': {
          // Normalize magicLink params into OTP params
          let otpParams: Extract<AuthParams, { type: 'otp' }>
          if (params.type === 'magicLink') {
            if (params.mode === 'send') {
              // Magic-link vs plain-OTP delivery and the link URL template are
              // configured per-project on the backend (`wallet.otp_configs`);
              // the client just initiates OTP and the backend decides.
              otpParams = {
                type: 'otp',
                mode: 'sendOtp',
                email: params.email,
                contact: { type: 'email', contact: params.email },
              }
            } else {
              otpParams = {
                type: 'otp',
                mode: 'verifyOtp',
                otpId: params.otpId,
                otpCode: params.code,
                otpEncryptionTargetBundle: params.otpEncryptionTargetBundle,
              }
            }
          } else {
            otpParams = params
          }

          if (otpParams.mode === 'sendOtp') {
            const { email, contact } = otpParams

            const data = await client.registerWithOTP({
              email,
              contact,
              projectId,
            })

            return data
          }

          if (otpParams.mode === 'verifyOtp') {
            return withKeyTransition(async () => {
              const { otpId, otpCode, otpEncryptionTargetBundle } = otpParams
              const targetPublicKey = await prepareFreshKeyRotation()

              try {
                // HPKE-seal the OTP attempt to the enclave's per-session target
                // key, with the pending key as the session key the verification
                // binds. Only Turnkey's enclave sees the plaintext OTP code.
                const encryptedOtpBundle = await encryptOtpAttempt({
                  otpCode,
                  publicKey: targetPublicKey,
                  encryptionTargetBundle: otpEncryptionTargetBundle,
                })

                // The backend verifies on Turnkey and keeps the verification
                // token. The alias it returns stands for the token only through
                // the backend, in this project, so it is neither stored nor
                // returned.
                const { verificationToken: alias, ...registration } =
                  await client.verifyOTP({
                    otpId,
                    encryptedOtpBundle,
                    projectId,
                  })

                // A sub-org stamp login, like refreshSession: Turnkey fails two
                // that overlap in one sub-org, so hold the cross-tab lock from
                // the login through the commit.
                return await withCrossTabLock(async () => {
                  const data = await client.loginWithStamp({
                    projectId,
                    // Name the sub-org verify/otp returned: the backend then
                    // skips the Turnkey lookup that fails when the email is in
                    // more than one sub-org.
                    organizationId: registration.subOrganizationId,
                    targetPublicKey,
                    // The pending key is both the key the token attests and
                    // the session key, as in Turnkey's own OTP login.
                    stamper: {
                      stamp: (payload) =>
                        client.apiKeyStamper.stampPending(payload),
                    },
                    sessionToken: alias,
                  })
                  if (!data.session) {
                    throw new Error('Stamp login returned no session')
                  }
                  const session = createReplacementSession(
                    data.session,
                    targetPublicKey,
                    'otp',
                  )
                  await commitReplacementSessionLocked(session, targetPublicKey)
                  return { ...registration, session: data.session }
                })
              } catch (error) {
                await client.apiKeyStamper.discardKeyRotation()
                throw error
              }
            })
          }

          throw new Error('OTP authentication requires mode parameter')
        }
        default:
          throw new Error(`Unknown auth type: ${(params as any).type}`)
      }
    },

    async logout(options) {
      // Exclusive for the whole logout, so the key it revokes is the one it
      // clears, and no tab signs in between the check and the revoke.
      return withKeyTransition(() =>
        withCrossTabLock(async () => {
          const session = await sessionStorageManager.getActiveSession()
          if (
            options?.account &&
            (!session ||
              session.organizationId !== options.account.organizationId ||
              session.userId !== options.account.userId)
          ) {
            return true
          }
          if (
            options?.sessionId !== undefined &&
            session?.id !== options.sessionId
          ) {
            return true
          }
          // A session whose key can't be read is an ambiguous failure like the
          // revoke's below: it stays unless forced, and logout reports false.
          if (session) {
            const reconciled = await reconcileApiKey(session).then(
              () => true,
              () => false,
            )
            if (!reconciled && !options?.force) return false
          }
          if (session) {
            const publicKey = await client.apiKeyStamper.getPublicKey()
            if (publicKey) {
              try {
                const authenticators = await client.getAuthenticators({
                  subOrganizationId: session.organizationId,
                  projectId,
                  token: session.token,
                })
                const sessionKey = authenticators.sessionKeys?.find((key) => {
                  const candidate = key.ApiKey ?? key.apiKey
                  return (
                    candidate !== undefined &&
                    normalizeKey(candidate) === normalizeKey(publicKey)
                  )
                })
                const apiKeyId = sessionKey?.TurnkeyId ?? sessionKey?.turnkeyId
                if (!apiKeyId) {
                  throw new Error(
                    'Current session key was not found in the authenticated key list; refusing to erase local credentials without confirmed remote revocation.',
                  )
                }
                await client.logout({
                  projectId,
                  organizationId: session.organizationId,
                  userId: session.userId,
                  apiKeyId,
                })
              } catch (error) {
                // Only a confirmed rejection (401) or an explicit `force` clears
                // local credentials below. Any other failure (403, 5xx, network)
                // is ambiguous — erasing the only key on an inconclusive signal
                // could lock the user out unrecoverably — so preserve it and
                // return without throwing, so callers (e.g. a logout button)
                // don't crash. Pass `logout({ force: true })` to clear locally
                // regardless when the caller knows the remote is gone.
                const credentialIsRejected =
                  error instanceof RestRequestError && error.status === 401
                if (!options?.force && !credentialIsRejected) return false
              }
            }
          }

          preparedOAuthPublicKey = undefined
          let cleanupError: unknown
          try {
            await client.apiKeyStamper.clear()
          } catch (error) {
            cleanupError = error
          }
          try {
            await sessionStorageManager.clearAllSessions()
          } catch (error) {
            cleanupError ??= error
          }
          if (cleanupError) throw cleanupError
          return true
        }),
      )
    },

    async toAccount(): Promise<LocalAccount> {
      const session = await sessionStorageManager.getActiveSession()
      if (!session) {
        throw new Error('No active session')
      }

      // Each request reads the token and stamps with its key at that moment,
      // which another tab may have refreshed since this account was built.
      const withToken =
        <P extends { token: string }, R>(request: (params: P) => Promise<R>) =>
        (params: P) =>
          withActiveCredentials(session, (token) =>
            request({ ...params, token }),
          )
      return toViemAccount({
        client: {
          ...client,
          getUserWallet: withToken(client.getUserWallet),
          signMessage: withToken(client.signMessage),
          signTransaction: withToken(client.signTransaction),
          signTypedDataV4: withToken(client.signTypedDataV4),
          sign7702Authorization: withToken(client.sign7702Authorization),
        },
        organizationId: session.organizationId,
        projectId,
        // Every request above replaces this token with the one it reads under
        // the lock; toViemAccount still requires a getter.
        getToken: async () => {
          const activeSession = await sessionStorageManager.getActiveSession()
          if (!activeSession?.token) {
            throw new Error(
              'No active session token; refusing to build an account without authentication.',
            )
          }
          return activeSession.token
        },
      })
    },
  }
}
