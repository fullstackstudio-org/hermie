import Foundation
import HermieGateway
import HermieStore
import Synchronization
import Testing

@testable import HermieCore

/// The app's one live session: it follows the registry's active gateway, shuts the old session
/// down before it builds the next, and says when there is nothing to sign in with.
@MainActor
@Suite("Live gateway")
struct LiveGatewayTests {
  /// A registry in memory with two gateways, the first active.
  @MainActor
  struct Registry {
    let database: SQLiteStore
    let directory: GatewayDirectory
    let first = GatewayRecord(id: "gf1", name: "First", address: "http://127.0.0.1:1", authKind: .sessionToken, addedAt: 1)
    let second = GatewayRecord(id: "gf2", name: "Second", address: "http://127.0.0.1:2", authKind: .sessionToken, addedAt: 2)

    init() async throws {
      database = try SQLiteStore(.inMemory)
      directory = GatewayDirectory(store: GatewayRegistryStore(store: database), changes: KeyValueStore(store: database))
      _ = try await directory.store.add(first)
      _ = try await directory.store.add(second)
      await directory.load()
    }
  }

  /// Sessions over scripted links, one per gateway opened, in order.
  final class Built: Sendable {
    let sessions = Mutex<[(id: String, link: ScriptedLink)]>([])
  }

  static func connector(_ built: Built, signedOut: Set<String> = []) -> LiveGateway.Connector {
    { record in
      guard !signedOut.contains(record.id) else { return nil }
      let link = ScriptedLink()
      built.sessions.withLock { $0.append((record.id, link)) }
      return GatewaySession(gatewayID: record.id, link: link)
    }
  }

  @Test("follows the active gateway and shuts the old session down before the next one starts")
  func followsTheActiveGateway() async throws {
    let registry = try await Registry()
    let built = Built()
    let live = LiveGateway(directory: registry.directory, connector: Self.connector(built))

    live.start()
    try await eventually("the first session") { await MainActor.run { live.phase == .live } }
    let first = try #require(live.session)
    #expect(first.gatewayID == registry.first.id)

    try await registry.directory.activate(id: registry.second.id)
    try await eventually("the second session") {
      await MainActor.run { live.session?.gatewayID == registry.second.id }
    }

    #expect(await first.hasNoLiveTasks(), "the first session is shut down")
    #expect(built.sessions.withLock { $0.map(\.id) } == [registry.first.id, registry.second.id])

    await live.shutdown()
    #expect(live.session == nil)
    #expect(live.phase == .none)
  }

  @Test("a gateway with nothing to sign in with is signed out until reconnect finds credentials")
  func signedOutThenReconnect() async throws {
    let registry = try await Registry()
    let built = Built()
    let gate = Mutex(true)
    let live = LiveGateway(directory: registry.directory) { record in
      if gate.withLock({ $0 }) { return nil }
      return try await Self.connector(built)(record)
    }

    await live.follow(registry.first.id)
    #expect(live.phase == .signedOut)
    #expect(live.session == nil)

    gate.withLock { $0 = false }
    await live.reconnect()
    #expect(live.phase == .live)
    #expect(live.session?.gatewayID == registry.first.id)
    await live.shutdown()
  }

  @Test("following the same gateway twice keeps the session")
  func sameGatewayKeepsTheSession() async throws {
    let registry = try await Registry()
    let built = Built()
    let live = LiveGateway(directory: registry.directory, connector: Self.connector(built))

    await live.follow(registry.first.id)
    let session = try #require(live.session)
    await live.follow(registry.first.id)
    #expect(live.session === session)
    #expect(built.sessions.withLock { $0.count } == 1)
    await live.shutdown()
  }

  @Test("the keychain connector reads the Expo app's items and needs a credential")
  func keychainConnector() async throws {
    let registry = try await Registry()
    let secrets = InMemorySecretStorage()
    let connect = LiveGateway.keychainConnector(database: registry.database, secrets: secrets)

    #expect(try await connect(registry.first) == nil, "no session token stored")

    let keys = try GatewaySecretKeys(gatewayID: registry.first.id)
    try secrets.set(keys.sessionToken, "a-test-token")
    let session = try #require(try await connect(registry.first))
    #expect(session.gatewayID == registry.first.id)

    let cookie = GatewayRecord(id: "gc3", name: "", address: "http://127.0.0.1:3", authKind: .cookie, addedAt: 3)
    #expect(try await connect(cookie) == nil, "a cookie gateway cannot sign in outside a web page")
  }
}
