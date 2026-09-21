import type {
  ConnectionStatus,
  GatewayConnection,
  GatewayError,
  GatewayHttp,
  RequestOptions,
  TokenCoordinator,
  TokenSet
} from '@hermie/gateway-client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { attachLifecycle, createGatewayConnection, createTokenCoordinator } from './client'
import { clearCredentials, clearGateway, type GatewaySetup, loadGatewaySetup, type StoredGatewayConfig } from './config'
import { useConnectionStore } from './store'

/**
 * `loading` is the disk read at startup, `onboarding` means there is no usable
 * gateway to connect to (never configured, or signed out), and `connected`
 * means one `GatewayConnection` exists and owns the socket for the rest of the
 * app's lifetime.
 */
export type GatewayPhase = 'loading' | 'onboarding' | 'connected'

/**
 * What the wizard should open on when `phase` is `onboarding`.
 *
 * `fresh` is a first run, `signin` is a sign-out with the address still stored,
 * and `address` is the way out of a gateway that cannot be used: setup reopens
 * on its address step with the stored address filled in, and nothing on disk
 * has been touched, so the trip is cancellable.
 */
export type OnboardingIntent = 'fresh' | 'signin' | 'address'

export interface GatewayContextValue {
  phase: GatewayPhase
  /** Set when the user signed out: the address survives, the credentials do not. */
  resumeConfig: StoredGatewayConfig | null
  /** Which step the wizard opens on, and whether it can be backed out of. */
  resumeIntent: OnboardingIntent
  connection: GatewayConnection | null
  status: ConnectionStatus
  lastError: GatewayError | null
  config: StoredGatewayConfig | null
  extraHeaders: Record<string, string>
  http: GatewayHttp | null
  /** One JSON-RPC call on the live connection. Throws while there is none. */
  request: GatewayConnection['request']
  /** Adopt tokens from an in-place sign-in and resume the dial loop. */
  adoptTokens: (tokens: TokenSet) => Promise<void>
  /** Re-read the configuration from disk and connect; the wizard calls this when it finishes. */
  reload: () => Promise<void>
  /** Dial now, without waiting out the ladder. The connection keeps its own semantics. */
  retryNow: () => void
  signOut: () => Promise<void>
  /** Reopen setup on the address step; nothing stored is dropped until a different gateway is saved. */
  changeGateway: () => Promise<void>
  /** Forget the address and the credentials, and start setup empty. */
  forgetGateway: () => Promise<void>
}

const GatewayContext = createContext<GatewayContextValue | null>(null)

function toGatewayConfig(setup: GatewaySetup) {
  const { config, extraHeaders } = setup

  return {
    baseUrl: config.baseUrl,
    authMode: config.authMode,
    ...(config.provider ? { provider: config.provider } : {}),
    extraHeaders
  }
}

/**
 * Owns the app's single `GatewayConnection` for as long as a gateway is
 * configured. One instance, never replaced while it lives: the vendored
 * JSON-RPC client keeps per-session sequence watermarks, and those are what make
 * replay work across a reconnect.
 */
export function GatewayProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<GatewayPhase>('loading')
  const [setup, setSetup] = useState<GatewaySetup | null>(null)
  const [resumeConfig, setResumeConfig] = useState<StoredGatewayConfig | null>(null)
  const [resumeIntent, setResumeIntent] = useState<OnboardingIntent>('fresh')

  const connectionRef = useRef<GatewayConnection | null>(null)
  const coordinatorRef = useRef<TokenCoordinator | null>(null)
  const detachRef = useRef<(() => void) | null>(null)
  const unsubscribeRef = useRef<(() => void) | null>(null)

  const status = useConnectionStore(state => state.status)
  const lastError = useConnectionStore(state => state.lastError)
  const setStatus = useConnectionStore(state => state.setStatus)
  const setStoredConfig = useConnectionStore(state => state.setConfig)
  const resetStore = useConnectionStore(state => state.reset)

  const teardown = useCallback(() => {
    unsubscribeRef.current?.()
    detachRef.current?.()
    connectionRef.current?.stop()
    unsubscribeRef.current = null
    detachRef.current = null
    connectionRef.current = null
    coordinatorRef.current = null
    resetStore()
  }, [resetStore])

  const connect = useCallback(
    (loaded: GatewaySetup) => {
      teardown()

      const coordinator =
        loaded.config.authMode === 'session_token'
          ? null
          : createTokenCoordinator({ baseUrl: loaded.config.baseUrl, extraHeaders: loaded.extraHeaders })

      const connection = createGatewayConnection({
        config: toGatewayConfig(loaded),
        ...(loaded.sessionToken ? { sessionToken: loaded.sessionToken } : {}),
        ...(coordinator ? { coordinator } : {})
      })

      connectionRef.current = connection
      coordinatorRef.current = coordinator
      unsubscribeRef.current = connection.onStatus((next, error) => setStatus(next, error))
      detachRef.current = attachLifecycle(connection)
      setStoredConfig(loaded.config)
      setSetup(loaded)
      setResumeConfig(null)
      setResumeIntent('fresh')
      setPhase('connected')
      connection.start()
    },
    [setStatus, setStoredConfig, teardown]
  )

  const reload = useCallback(async () => {
    const loaded = await loadGatewaySetup()

    if (!loaded || !loaded.hasCredentials) {
      teardown()
      setSetup(loaded)
      setResumeConfig(loaded?.config ?? null)
      setResumeIntent(loaded ? 'signin' : 'fresh')
      setPhase('onboarding')

      return
    }

    connect(loaded)
  }, [connect, teardown])

  useEffect(() => {
    void reload()

    return () => {
      teardown()
    }
    // Startup and teardown only: `reload` is stable and re-running this on a
    // later render would drop the live socket.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Dial now instead of waiting.
   *
   * `resume()` is what the connection offers for this: it clears the pause,
   * resets the ladder to its first rung and dials straight away. It is also the
   * way back from a stop, because the failures that set `running = false` leave
   * the object intact and only a fresh dial can prove them wrong. Without a
   * connection at all — the gateway was configured but never dialled — the
   * equivalent is to read the configuration again and start one.
   */
  const retryNow = useCallback(() => {
    const connection = connectionRef.current

    if (connection) {
      connection.resume()

      return
    }

    void reload()
  }, [reload])

  const signOut = useCallback(async () => {
    const keep = setup?.config ?? null
    teardown()
    await clearCredentials()
    setSetup(null)
    setResumeConfig(keep)
    setResumeIntent('signin')
    setPhase('onboarding')
  }, [setup, teardown])

  /**
   * Take the user back to the address step with what is stored still on disk.
   *
   * Nothing is cleared here on purpose. The user may be checking a typo against
   * the gateway rather than moving to another one, and a wizard that wiped the
   * credentials on the way in would charge them a sign-in for looking. The
   * wizard clears them itself at the moment a different address is saved.
   */
  const changeGateway = useCallback(async () => {
    const keep = setup?.config ?? resumeConfig
    teardown()
    setSetup(null)
    setResumeConfig(keep)
    setResumeIntent('address')
    setPhase('onboarding')
  }, [resumeConfig, setup, teardown])

  const forgetGateway = useCallback(async () => {
    teardown()
    await clearGateway()
    setSetup(null)
    setResumeConfig(null)
    setResumeIntent('fresh')
    setPhase('onboarding')
  }, [teardown])

  const adoptTokens = useCallback(async (tokens: TokenSet) => {
    // Through the coordinator rather than straight into the secret store: it
    // caches the token set and fences any refresh that is in flight, so a write
    // behind its back would leave it serving the signed-out state.
    await coordinatorRef.current?.save(tokens)
    connectionRef.current?.resume()
  }, [])

  const request = useCallback(
    (<M extends Parameters<GatewayConnection['request']>[0]>(
      method: M,
      params?: Parameters<GatewayConnection['request']>[1],
      options?: RequestOptions
    ) => {
      const connection = connectionRef.current

      if (!connection) {
        return Promise.reject(new Error('There is no gateway connection yet.'))
      }

      return connection.request(method, params, options)
    }) as GatewayConnection['request'],
    []
  )

  const value = useMemo<GatewayContextValue>(
    () => ({
      phase,
      resumeConfig,
      resumeIntent,
      connection: connectionRef.current,
      status,
      lastError,
      config: setup?.config ?? null,
      extraHeaders: setup?.extraHeaders ?? {},
      http: connectionRef.current?.http ?? null,
      request,
      adoptTokens,
      reload,
      retryNow,
      signOut,
      changeGateway,
      forgetGateway
    }),
    [
      adoptTokens,
      changeGateway,
      forgetGateway,
      lastError,
      phase,
      reload,
      request,
      resumeConfig,
      resumeIntent,
      retryNow,
      setup,
      signOut,
      status
    ]
  )

  return <GatewayContext.Provider value={value}>{children}</GatewayContext.Provider>
}

export function useGateway(): GatewayContextValue {
  const value = useContext(GatewayContext)

  if (!value) {
    throw new Error('useGateway() was called outside a <GatewayProvider>.')
  }

  return value
}
