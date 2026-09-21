/**
 * The screen the app stops on, driven through the real provider and the real
 * wizard.
 *
 * What is mocked is the socket underneath and the app above: the point of these
 * tests is the seam between a connection that has given up, the screen that
 * explains it, and the way out of it.
 */
import { GatewayError, type ConnectionStatus, type ProbeResult } from '@hermie/gateway-client'
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import { Root } from '../src/app/Root'
import { GatewayProvider } from '../src/gateway'
import { renderScreen } from './support/render'

const mockStatusHandlers: ((status: ConnectionStatus, error: GatewayError | null) => void)[] = []
const mockResume = jest.fn()
const mockStart = jest.fn()

jest.mock('../src/gateway/client', () => ({
  attachLifecycle: () => () => undefined,
  createTokenCoordinator: () => ({ save: jest.fn(async () => undefined) }),
  createGatewayConnection: () => ({
    http: {},
    start: () => mockStart(),
    stop: jest.fn(),
    resume: () => mockResume(),
    onStatus: (handler: (status: ConnectionStatus, error: GatewayError | null) => void) => {
      mockStatusHandlers.push(handler)
      handler('disconnected', null)

      return () => undefined
    }
  })
}))

jest.mock('../src/app/Shell', () => ({
  Shell: () => {
    const { Text } = require('react-native')

    return require('react').createElement(Text, { testID: 'app-shell' }, 'the app')
  }
}))

jest.mock('../src/features/chats', () => ({
  ChatRuntimeProvider: ({ children }: { children: unknown }) => children
}))

jest.mock('@hermie/gateway-client', () => ({
  ...jest.requireActual('@hermie/gateway-client'),
  probeGateway: jest.fn()
}))

jest.mock('../src/platform/key-value-store', () => ({
  keyValueStore: {
    get: jest.fn(async () => null),
    set: jest.fn(async () => undefined),
    delete: jest.fn(async () => undefined),
    getJson: jest.fn(async () => ({
      baseUrl: 'https://hermes.example.com:8443',
      authMode: 'native_pkce',
      provider: 'self-hosted',
      providerDisplayName: 'Self-Hosted OIDC',
      version: '2026.9.14',
      userDisplayName: 'tester@example.invalid'
    })),
    setJson: jest.fn(async () => undefined)
  }
}))

jest.mock('../src/platform/secret-store', () => ({
  secretStore: {
    get: jest.fn(async (key: string) => (key === 'hermie.auth.access_token' ? 'access-1' : null)),
    set: jest.fn(async () => undefined),
    delete: jest.fn(async () => undefined)
  }
}))

const { probeGateway } = require('@hermie/gateway-client') as { probeGateway: jest.Mock }
const { secretStore } = require('../src/platform/secret-store') as {
  secretStore: { delete: jest.Mock }
}

const GATED: ProbeResult = {
  version: '2026.9.14',
  authRequired: true,
  authFlows: ['native_pkce'],
  providers: [{ name: 'self-hosted', displayName: 'Self-Hosted OIDC', supportsPassword: false }],
  supportsNativePkce: true
}

const pushStatus = (status: ConnectionStatus, error: GatewayError | null = null) =>
  act(() => {
    for (const handler of mockStatusHandlers) {
      handler(status, error)
    }
  })

async function renderApp() {
  renderScreen(
    <GatewayProvider>
      <Root />
    </GatewayProvider>
  )

  await waitFor(() => expect(mockStatusHandlers.length).toBeGreaterThan(0))
}

beforeEach(() => {
  mockStatusHandlers.length = 0
  jest.clearAllMocks()
  probeGateway.mockResolvedValue(GATED)
})

const KINDS: [string, ConnectionStatus, GatewayError, string, RegExp][] = [
  [
    'an address the gateway does not trust',
    'disconnected',
    new GatewayError('config', 'endpoint is not what it expects', { closeCode: 4403 }),
    'This gateway refused the connection',
    /dashboard\.public_url/
  ],
  [
    'a takeover',
    'disconnected',
    new GatewayError('config', 'endpoint is not what it expects', { closeCode: 4408 }),
    'Another client took this connection over',
    /Another client took this connection over/
  ],
  [
    'chat switched off',
    'disconnected',
    new GatewayError('config', 'endpoint is not what it expects', { closeCode: 4404 }),
    'Chat is switched off on this gateway',
    /Chat is switched off/
  ],
  [
    'a rejected certificate',
    'disconnected',
    new GatewayError('tls', 'endpoint is not what it expects'),
    'This gateway’s certificate was rejected',
    /certificate for hermes\.example\.com:8443 was rejected/
  ],
  [
    'a broken contract',
    'disconnected',
    new GatewayError('protocol', 'endpoint is not what it expects'),
    'This gateway answered in a way Hermie cannot read',
    /did not follow the protocol/
  ],
  [
    'an address that is not a gateway',
    'disconnected',
    new GatewayError('not_hermes', 'endpoint is not what it expects'),
    'This address is not a Hermes gateway',
    /not like a Hermes gateway/
  ],
  [
    'a gateway that is too old',
    'incompatible',
    new GatewayError('incompatible', 'endpoint is not what it expects'),
    'This gateway is too old',
    /too old for Hermie/
  ],
  [
    'credentials that are gone',
    'needs_signin',
    new GatewayError('auth', 'endpoint is not what it expects'),
    'Signed out of this gateway',
    /rejected the credentials/
  ]
]

describe('the stopped-connection screen', () => {
  it.each(KINDS)('reports %s with the stored address and a way out', async (_label, status, error, title, sentence) => {
    await renderApp()
    pushStatus(status, error)

    expect(screen.getByTestId('connection-stopped')).toBeTruthy()
    expect(screen.queryByTestId('app-shell')).toBeNull()
    expect(screen.getByText(title)).toBeTruthy()
    expect(screen.getByTestId('connection-sentence')).toHaveTextContent(sentence)

    // The address the app is stuck on, in the parts a reader checks it by.
    expect(screen.getByText('https://hermes.example.com:8443')).toBeTruthy()
    expect(screen.getByText('hermes.example.com')).toBeTruthy()
    expect(screen.getByText('8443')).toBeTruthy()
    expect(screen.getByText('https')).toBeTruthy()
    expect(screen.getByText('tester@example.invalid')).toBeTruthy()

    expect(screen.getByTestId('connection-recheck')).toBeTruthy()
    expect(screen.getByTestId('connection-change-gateway')).toBeTruthy()
    expect(screen.getByTestId('connection-sign-out')).toBeTruthy()

    // Never the bare sentence the transport threw.
    expect(screen.queryByText('endpoint is not what it expects')).toBeNull()
  })

  it('offers signing in where you stand once the credentials are gone', async () => {
    await renderApp()
    pushStatus('needs_signin', new GatewayError('auth', 'expired'))

    expect(screen.getByTestId('connection-sign-in')).toBeTruthy()
  })

  it('keeps the app out of sight while a re-check runs, instead of flashing it', async () => {
    await renderApp()
    pushStatus('disconnected', new GatewayError('tls', 'rejected'))

    fireEvent.press(screen.getByTestId('connection-recheck'))
    expect(mockResume).toHaveBeenCalled()

    pushStatus('authenticating')
    expect(screen.getByTestId('connection-stopped')).toBeTruthy()
    expect(screen.getByTestId('connection-recheck')).toHaveTextContent('Checking…')

    pushStatus('connecting')
    expect(screen.getByTestId('connection-stopped')).toBeTruthy()

    pushStatus('ready', null)
    expect(screen.getByTestId('app-shell')).toBeTruthy()
    expect(screen.queryByTestId('connection-stopped')).toBeNull()
  })

  it('stays out of the way of a failure that reconnects itself', async () => {
    await renderApp()
    pushStatus('reconnecting', new GatewayError('network', 'dropped'))

    expect(screen.getByTestId('app-shell')).toBeTruthy()
    expect(screen.queryByTestId('connection-stopped')).toBeNull()
  })

  it('opens setup on the address step with the stored address filled in', async () => {
    await renderApp()
    pushStatus('disconnected', new GatewayError('config', 'refused', { closeCode: 4403 }))

    fireEvent.press(screen.getByTestId('connection-change-gateway'))

    await waitFor(() => expect(screen.getByTestId('gateway-address')).toBeTruthy())
    expect(screen.getByTestId('gateway-address').props.value).toBe('https://hermes.example.com:8443')
    expect(screen.getByText('Gateway address')).toBeTruthy()

    // Nothing is thrown away on the way in, so the trip is cancellable.
    expect(secretStore.delete).not.toHaveBeenCalled()
    expect(screen.getByTestId('onboarding-cancel')).toBeTruthy()
  })

  it('signs out without forgetting the address', async () => {
    await renderApp()
    pushStatus('needs_signin', new GatewayError('auth', 'expired'))

    fireEvent.press(screen.getByTestId('connection-sign-out'))

    await waitFor(() => expect(secretStore.delete).toHaveBeenCalledWith('hermie.auth.access_token'))
    const { keyValueStore } = require('../src/platform/key-value-store') as {
      keyValueStore: { delete: jest.Mock }
    }
    expect(keyValueStore.delete).not.toHaveBeenCalled()
  })
})
