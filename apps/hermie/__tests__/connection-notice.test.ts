/**
 * Which failures stop the app, and what the screen that reports one says.
 *
 * The rule under test is the one the inherited-gateway bug broke: a stop always
 * names the address it is about, and always offers a way off it.
 */
import { GatewayError, type ConnectionStatus } from '@hermie/gateway-client'

import type { StoredGatewayConfig } from '../src/gateway/config'
import { connectionNotice, describeGatewayAddress } from '../src/gateway/connection-notice'

const CONFIG: StoredGatewayConfig = {
  baseUrl: 'https://hermes.example.com:8443',
  authMode: 'native_pkce',
  provider: 'self-hosted',
  providerDisplayName: 'Self-Hosted OIDC',
  version: '2026.9.14',
  userDisplayName: 'tester@example.invalid'
}

const notice = (status: ConnectionStatus, error: GatewayError | null, canSignInInPlace = true) =>
  connectionNotice({ status, error, config: CONFIG, canSignInInPlace })

describe('describeGatewayAddress', () => {
  it('fills the port in from the scheme when the address leaves it out', () => {
    expect(describeGatewayAddress('https://hermes.example.com')).toEqual({
      url: 'https://hermes.example.com',
      scheme: 'https',
      host: 'hermes.example.com',
      port: '443'
    })

    expect(describeGatewayAddress('http://10.0.0.4').port).toBe('80')
  })

  it('keeps an explicit port and a path prefix', () => {
    const address = describeGatewayAddress('https://hermes.example.com:8443/gateway')

    expect(address.port).toBe('8443')
    expect(address.url).toBe('https://hermes.example.com:8443/gateway')
  })

  it('still shows an address that no longer parses, rather than hiding it', () => {
    expect(describeGatewayAddress('hermes.example.com').url).toBe('hermes.example.com')
    expect(describeGatewayAddress('').url).toBe('Unknown')
  })
})

describe('the stopped-connection notice', () => {
  it.each([
    ['a refused address', 'disconnected', new GatewayError('config', 'raw', { closeCode: 4403 })],
    ['a takeover', 'disconnected', new GatewayError('config', 'raw', { closeCode: 4408 })],
    ['chat switched off', 'disconnected', new GatewayError('config', 'raw', { closeCode: 4404 })],
    ['a rejected certificate', 'disconnected', new GatewayError('tls', 'raw')],
    ['a broken contract', 'disconnected', new GatewayError('protocol', 'raw')],
    ['something that is not a gateway', 'disconnected', new GatewayError('not_hermes', 'raw')],
    ['a gateway that is too old', 'incompatible', new GatewayError('incompatible', 'raw')],
    ['credentials that are gone', 'needs_signin', new GatewayError('auth', 'raw')]
  ] as [string, ConnectionStatus, GatewayError][])(
    'names the address and the ways out after %s',
    (_label, status, error) => {
      const result = notice(status, error)

      expect(result).not.toBeNull()
      expect(result?.address).toEqual({
        url: 'https://hermes.example.com:8443',
        scheme: 'https',
        host: 'hermes.example.com',
        port: '8443'
      })
      expect(result?.identity).toBe('tester@example.invalid')
      expect(result?.title).toBeTruthy()
      // Never the raw message the transport threw.
      expect(result?.sentence).not.toBe('raw')
      expect(result?.actions).toEqual(expect.arrayContaining(['recheck', 'changeGateway', 'signOut']))
    }
  )

  it('titles a takeover and a switched-off chat as themselves', () => {
    expect(notice('disconnected', new GatewayError('config', 'raw', { closeCode: 4408 }))?.title).toBe(
      'Another client took this connection over'
    )
    expect(notice('disconnected', new GatewayError('config', 'raw', { closeCode: 4404 }))?.title).toBe(
      'Chat is switched off on this gateway'
    )
  })

  it('adds a hint only where there is something left to do', () => {
    expect(notice('disconnected', new GatewayError('config', 'raw', { closeCode: 4403 }))?.hint).toMatch(
      /change the address stored here/
    )
    expect(notice('disconnected', new GatewayError('tls', 'raw'))?.hint).toMatch(/trusted on this device/)
    expect(notice('disconnected', new GatewayError('config', 'raw', { closeCode: 4404 }))?.hint).toBeNull()
    expect(notice('disconnected', new GatewayError('protocol', 'raw'))?.hint).toBeNull()
    expect(notice('incompatible', new GatewayError('incompatible', 'raw'))?.hint).toBeNull()
  })

  it('offers signing in where you stand only when the gateway signs in that way', () => {
    expect(notice('needs_signin', new GatewayError('auth', 'raw'), true)?.actions).toEqual([
      'signIn',
      'recheck',
      'changeGateway',
      'signOut'
    ])
    expect(notice('needs_signin', new GatewayError('auth', 'raw'), false)?.actions).toEqual([
      'recheck',
      'changeGateway',
      'signOut'
    ])
  })

  it('keeps out of the way of failures that come back on their own', () => {
    expect(notice('reconnecting', new GatewayError('network', 'dropped'))).toBeNull()
    expect(notice('offline', new GatewayError('network', 'dropped'))).toBeNull()
    expect(notice('paused', null)).toBeNull()
    expect(notice('ready', null)).toBeNull()
    expect(notice('connecting', null)).toBeNull()
    expect(notice('disconnected', new GatewayError('timeout', 'slow'))).toBeNull()
    expect(notice('disconnected', new GatewayError('server', 'unhappy', { status: 502 }))).toBeNull()
  })

  it('says nothing when no gateway is stored, because the wizard owns that screen', () => {
    expect(connectionNotice({ status: 'disconnected', error: new GatewayError('tls', 'raw'), config: null })).toBeNull()
  })
})
