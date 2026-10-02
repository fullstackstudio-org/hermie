import Foundation
import HermieGateway
import HermieStore
import Observation

/// Where the live gateway's session stands, as the chat list says it.
public enum LiveGatewayPhase: Sendable, Equatable {
  /// No gateway is configured, or none is active.
  case none
  /// The session is being built and started.
  case connecting
  /// A session is running; its own `status` says whether the socket is up.
  case live
  /// Nothing to sign in with is stored for this gateway.
  case signedOut
  /// The session could not be built (an unreadable keychain, a malformed address).
  case failed(String)
}

/**
 The one live `GatewaySession` of the app (ADR-0024): the session of the registry's active gateway,
 built when that gateway becomes active and shut down before the next one starts.

 It reads the registry and never writes it. Which gateway is active is `GatewayDirectory`'s value;
 adding a gateway, changing its address or switching are other screens' business, and this follows
 whatever they leave in the registry.

 How a session is built is the `Connector`'s: the app's reads the keychain
 (`keychainConnector(database:secrets:)`); a test hands in one over a scripted link. A connector that
 returns nil found nothing to sign in with, and the phase says `signedOut` until `reconnect()` is
 called after a sign-in.
 */
@MainActor
@Observable
public final class LiveGateway {
  public typealias Connector = @MainActor (GatewayRecord) async throws -> GatewaySession?

  public private(set) var session: GatewaySession?
  /// The gateway `session` belongs to, or the one that could not be opened.
  public private(set) var gatewayID: String?
  public private(set) var phase = LiveGatewayPhase.none

  @ObservationIgnored public let directory: GatewayDirectory
  @ObservationIgnored private let connector: Connector
  @ObservationIgnored private var following: Task<Void, Never>?
  /// Transitions run one after another: the old session is shut down before the next one starts.
  @ObservationIgnored private var queue: Task<Void, Never>?
  @ObservationIgnored private var background = false

  public init(directory: GatewayDirectory, connector: @escaping Connector) {
    self.directory = directory
    self.connector = connector
  }

  /// Follow the registry's active gateway from now on. Idempotent; the first window calls it.
  public func start() {
    guard following == nil else {
      return
    }

    let directory = self.directory
    let changes = Observations { directory.loaded ? directory.activeId : nil }

    following = Task { [weak self] in
      for await id in changes {
        guard let self else {
          return
        }

        await self.follow(id)
      }
    }
  }

  /// Make `id` the live gateway: nothing when it already is, otherwise the old session is shut
  /// down first. nil shuts everything down.
  public func follow(_ id: String?) async {
    await enqueue { live in
      guard id != live.gatewayID || live.phase == .none else {
        return
      }

      await live.open(id)
    }
  }

  /// Build the session again for the same gateway: after a sign-in stored new credentials, or
  /// after the keychain could not be read.
  public func reconnect() async {
    await enqueue { live in
      await live.open(live.gatewayID ?? live.directory.activeId)
    }
  }

  /// The app went to the background: the session writes its chats and closes its socket.
  public func enterBackground() async {
    background = true
    await session?.enterBackground()
  }

  public func enterForeground() async {
    background = false
    await session?.enterForeground()
  }

  /// Stop following and shut the session down.
  public func shutdown() async {
    following?.cancel()
    following = nil
    await enqueue { live in await live.open(nil) }
  }

  private func enqueue(_ work: @escaping @MainActor (LiveGateway) async -> Void) async {
    let previous = queue
    let task = Task { @MainActor [weak self] in
      await previous?.value

      if let self {
        await work(self)
      }
    }

    queue = task
    await task.value
  }

  private func open(_ id: String?) async {
    if let old = session {
      session = nil
      await old.shutdown()
    }

    gatewayID = id

    guard let id else {
      phase = .none
      return
    }

    phase = .connecting

    do {
      guard let record = try await directory.store.load().gateway(id: id) else {
        phase = .none
        return
      }

      guard let session = try await connector(record) else {
        phase = .signedOut
        return
      }

      // Published before it starts, so the chat list paints the cached roster while it dials.
      self.session = session
      phase = .live
      await session.start()

      if background {
        await session.enterBackground()
      }
    } catch {
      phase = .failed(ChatResolver.describe(error))
    }
  }
}

extension LiveGateway {
  /**
   The app's connector: the gateway's secrets from `secrets` (the keychain), in the formats the Expo
   app wrote them, and its chats cached in `database` under the gateway's id.

   Returns nil when the gateway has nothing to sign in with: no session token, no access token, or
   an auth mode this build cannot use outside a web page (`cookie`).
   */
  public static func keychainConnector(
    database: SQLiteStore?,
    secrets: any GatewaySecretStorage,
    reachability: (any Reachability)? = nil
  ) -> Connector {
    { record in
      guard let mode = authMode(record.authKind), mode != .cookie else {
        return nil
      }

      let keys = try GatewaySecretKeys(gatewayID: record.id)
      let stored = try GatewaySecrets.load(storage: secrets, keys: keys, baseURL: record.address, mode: mode)

      guard stored.hasCredentials else {
        return nil
      }

      var coordinator: TokenCoordinator?

      if mode == .nativePKCE {
        let baseURL = record.address
        let headers = stored.extraHeaders

        coordinator = TokenCoordinator(
          store: SecretTokenStore(storage: secrets, keys: keys),
          refresh: { tokens in
            try await NativeAuth.refreshTokens(
              baseURL: baseURL,
              refreshToken: tokens.refreshToken,
              provider: tokens.provider,
              options: NativeAuth.Options(extraHeaders: headers)
            )
          },
          nowSeconds: { Date().timeIntervalSince1970 }
        )
      }

      let credentials = GatewayCredentials.provider(
        mode: mode,
        baseURL: record.address,
        sessionToken: stored.sessionToken,
        coordinator: coordinator,
        extraHeaders: stored.extraHeaders
      )

      return try GatewaySession(
        record: record,
        credentials: credentials,
        extraHeaders: stored.extraHeaders.isEmpty ? nil : stored.extraHeaders,
        database: database,
        reachability: reachability
      )
    }
  }

  static func authMode(_ kind: GatewayAuthKind) -> GatewayAuthMode? {
    switch kind {
    case .nativePKCE: .nativePKCE
    case .sessionToken: .sessionToken
    case .cookie: .cookie
    case .other: nil
    }
  }
}

/// A `SecretStore` (the keychain) seen as the gateway target's `GatewaySecretStorage`. A wrapper
/// rather than a conformance, so no other file can declare the same conformance twice.
public struct SecretStoreStorage: GatewaySecretStorage {
  public let store: any SecretStore

  public init(_ store: any SecretStore) {
    self.store = store
  }

  public func get(_ key: String) throws -> String? { try store.get(key) }
  public func set(_ key: String, _ value: String) throws { try store.set(key, value) }
  public func delete(_ key: String) throws { try store.delete(key) }
}
