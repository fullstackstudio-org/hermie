import type { ConnectionStatus, GatewayError, GatewayErrorKind } from '@hermie/gateway-client'

import { strings } from '../i18n/strings'
import type { StoredGatewayConfig } from './config'
import { describeConnectionError } from './errors'

/**
 * Which failures stop the app rather than interrupt it, and what the screen
 * that reports one has to say.
 *
 * The distinction is not severity, it is whether waiting helps. A dropped
 * socket, a radio that went away, a backgrounded app: those come back on their
 * own, the cached chats stay readable, and a full-screen apology would be in
 * the way. A rejected certificate, a gateway that does not trust this address,
 * a version the client cannot speak, credentials that are gone — those never
 * recover by themselves, and the connection state machine has already given up
 * on them (`running = false`). From there the only ways forward are a fresh
 * attempt, a different address, or different credentials, so the screen that
 * announces one carries all three.
 *
 * It also carries the address. The bug that produced this module was a fresh
 * install that inherited a stored gateway from an earlier one and reported that
 * the endpoint was not what it expected — without ever saying which endpoint.
 */

/** The failure families this screen speaks about, collapsed from kind + close code. */
export type ConnectionNoticeKind = 'config' | 'tls' | 'incompatible' | 'protocol' | 'not_hermes' | 'auth'

/** What the screen offers. `signIn` only appears where signing in where you stand is possible. */
export type ConnectionAction = 'signIn' | 'recheck' | 'changeGateway' | 'signOut'

export interface GatewayAddressParts {
  /** The address exactly as it is stored, path prefix and all. */
  url: string
  scheme: string
  host: string
  /** The explicit port, or the scheme's default when the address leaves it out. */
  port: string
}

export interface ConnectionNotice {
  kind: ConnectionNoticeKind
  title: string
  /** One sentence, in the app's voice, about what went wrong. */
  sentence: string
  /** What to change, when that is something other than what the sentence already says. */
  hint: string | null
  address: GatewayAddressParts
  /** The signed-in identity, when the gateway ever told us one. */
  identity: string | null
  actions: ConnectionAction[]
}

export interface ConnectionNoticeInput {
  status: ConnectionStatus
  error: GatewayError | null
  config: StoredGatewayConfig | null
  /** False for a session-token gateway, where signing in again is a trip through setup. */
  canSignInInPlace?: boolean
}

/** Kinds the state machine stops on. Anything else is a blip and reconnects itself. */
const STOPPING_KINDS: ReadonlySet<GatewayErrorKind> = new Set<GatewayErrorKind>([
  'config',
  'tls',
  'incompatible',
  'protocol',
  'not_hermes'
])

/**
 * Statuses that mean the app is usable again — either connected, or in one of
 * the states that keep the cached conversations readable while the connection
 * sorts itself out.
 */
export const RESOLVED_STATUSES: ReadonlySet<ConnectionStatus> = new Set<ConnectionStatus>([
  'ready',
  'reconnecting',
  'offline',
  'paused'
])

const DEFAULT_PORTS: Record<string, string> = { 'http:': '80', 'https:': '443' }

/**
 * Break a stored address into the parts a reader checks it by.
 *
 * The port is filled in from the scheme when the address leaves it out: "is it
 * talking to 443 or to the 8443 I set up?" is exactly the question this screen
 * exists to answer, and an empty row answers nothing.
 */
export function describeGatewayAddress(baseUrl: string | null | undefined): GatewayAddressParts {
  const raw = (baseUrl ?? '').trim()
  const unknown = strings.settings.unknown

  if (!raw) {
    return { url: unknown, scheme: unknown, host: unknown, port: unknown }
  }

  try {
    const url = new URL(raw)

    return {
      url: raw,
      scheme: url.protocol.replace(':', ''),
      host: url.hostname || unknown,
      port: url.port || DEFAULT_PORTS[url.protocol] || unknown
    }
  } catch {
    // An address that no longer parses is still the address the app is stuck
    // on, so it is shown as it stands rather than replaced with "Unknown".
    return { url: raw, scheme: unknown, host: raw, port: unknown }
  }
}

function kindOf(status: ConnectionStatus, error: GatewayError | null): ConnectionNoticeKind | null {
  if (status === 'needs_signin') {
    return 'auth'
  }

  if (error && STOPPING_KINDS.has(error.kind)) {
    return error.kind as ConnectionNoticeKind
  }

  // `incompatible` is a terminal status in its own right; the client may have
  // set it without an error object alongside.
  if (status === 'incompatible') {
    return 'incompatible'
  }

  return null
}

function titleFor(kind: ConnectionNoticeKind, closeCode: number | undefined): string {
  const titles = strings.connection.stopped.titles

  if (closeCode === 4408) {
    return titles.takenOver
  }

  if (closeCode === 4404) {
    return titles.chatOff
  }

  return titles[kind]
}

function hintFor(kind: ConnectionNoticeKind, closeCode: number | undefined): string | null {
  const hints = strings.connection.stopped.hints

  if (closeCode === 4408) {
    return hints.takenOver
  }

  // Chat being switched off is a gateway setting with nothing to add to it, and
  // a protocol mismatch has no fix the user can carry out; both are left with
  // the sentence alone rather than padded with advice.
  if (closeCode === 4404 || kind === 'protocol' || kind === 'incompatible') {
    return null
  }

  return kind === 'config' ? hints.config : kind === 'tls' ? hints.tls : kind === 'auth' ? hints.auth : hints.not_hermes
}

/**
 * The screen's content, or `null` while the app is fine — or fine enough that
 * the cached conversations are worth more than an explanation.
 *
 * A gateway that was never configured returns `null` too: with nothing stored
 * there is nothing to explain, and the wizard already owns the screen.
 */
export function connectionNotice({
  status,
  error,
  config,
  canSignInInPlace = false
}: ConnectionNoticeInput): ConnectionNotice | null {
  if (!config || RESOLVED_STATUSES.has(status)) {
    return null
  }

  const kind = kindOf(status, error)

  if (!kind) {
    return null
  }

  const closeCode = error?.closeCode
  const signIn: ConnectionAction[] = kind === 'auth' && canSignInInPlace ? ['signIn'] : []

  return {
    kind,
    title: titleFor(kind, closeCode),
    sentence: error ? describeConnectionError(error, config.baseUrl) : strings.errors.signedOut,
    hint: hintFor(kind, closeCode),
    address: describeGatewayAddress(config.baseUrl),
    identity: config.userDisplayName?.trim() ? config.userDisplayName : null,
    actions: [...signIn, 'recheck', 'changeGateway', 'signOut']
  }
}
