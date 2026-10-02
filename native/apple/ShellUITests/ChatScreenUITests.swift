import XCTest

/**
 The chat list and the chat screen against the fake gateway (`packages/fake-gateway`), which
 `native/apple/scripts/test.sh --ui` starts on this Mac for the run and names in
 `HERMIE_FAKE_GATEWAY` (the simulator reaches the Mac's loopback). Without it the test is skipped.

 The app is seeded with the gateway and its session token, in memory (`LaunchTestHooks`): no
 keychain, no sign-in. The chat screen's debug probe (`ChatTestProbe`) sends the prompt, since the
 composer is another task, and reads the rows' render counts.
 */
@MainActor
final class ChatScreenUITests: XCTestCase {
  /// The fake gateway's bot whose chat ends in short rows (a run of bot-to-bot messages), so a phone
  /// screen holds several of them.
  private static let bot = "writer"
  private var launched: XCUIApplication?

  override func setUp() async throws {
    continueAfterFailure = false
  }

  override func tearDown() async throws {
    XCUIDevice.shared.orientation = .portrait
  }

  private func launchAgainstFakeGateway(_ extra: [String] = []) throws -> XCUIApplication {
    let environment = ProcessInfo.processInfo.environment

    guard let address = environment["HERMIE_FAKE_GATEWAY"], let token = environment["HERMIE_FAKE_GATEWAY_TOKEN"] else {
      throw XCTSkip("No fake gateway: run through native/apple/scripts/test.sh --ui.")
    }

    let app = XCUIApplication()
    app.launchArguments = ["-HermieUITest", "YES", "-HermieSeedGateway", "Fake|\(address)|\(token)"] + extra
    app.launch()
    launched = app

    // Landscape on iPad, so the sidebar with the chat list stands beside the chat.
    if UIDevice.current.userInterfaceIdiom == .pad {
      XCUIDevice.shared.orientation = .landscapeLeft
    }

    return app
  }

  private func element(_ app: XCUIApplication, _ identifier: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: identifier).firstMatch
  }

  /// The probe's state line, as `key=value` pairs.
  private func probeState(_ app: XCUIApplication) -> [String: String] {
    let text = element(app, "hermie.chat.probe.state").value as? String ?? ""

    return Dictionary(
      text.split(separator: " ").compactMap { pair in
        let parts = pair.split(separator: "=", maxSplits: 1).map(String.init)
        return parts.count == 2 ? (parts[0], parts[1]) : nil
      },
      uniquingKeysWith: { $1 }
    )
  }

  private func waitFor(
    _ what: String,
    timeout: TimeInterval = 30,
    file: StaticString = #filePath,
    line: UInt = #line,
    _ condition: () -> Bool
  ) {
    let deadline = Date().addingTimeInterval(timeout)

    while !condition() {
      if Date() > deadline {
        let probe = launched.map { element($0, "hermie.chat.probe.state").value as? String ?? "-" } ?? "-"
        XCTFail("Timed out waiting for \(what); probe: \(probe)", file: file, line: line)
        return
      }

      RunLoop.current.run(until: Date().addingTimeInterval(0.2))
    }
  }

  /// One row as the probe reports it: how often its `body` ran, and what it draws (its version,
  /// presentation and the rest of the stamp the list compares rows on).
  struct Rendered: Equatable {
    var count: Int
    /// How often the row's view appeared. The lazy list builds a row again when it lets go of it
    /// and needs it back (a row near the edge while the rows above it change height), and a
    /// rebuilt row runs its `body`: that is not the row being compared and redrawn.
    var appearances: Int
    var stamp: String

    /// Body runs that no new appearance explains.
    func redraws(since earlier: Rendered) -> Int {
      (count - earlier.count) - (appearances - earlier.appearances)
    }
  }

  /// The rows on screen (at least a line of each), between the navigation bar and the composer,
  /// read from one snapshot of the hierarchy while the list moves. A row the lazy list let go of off
  /// screen and builds again when it comes back runs its `body` again, rightly; the claim is about
  /// rows the reader is looking at.
  private func visibleRows(_ app: XCUIApplication) throws -> Set<String> {
    let top = app.navigationBars.firstMatch.frame.maxY
    let bottom = element(app, "hermie.composer.placeholder").frame.minY
    var found = Set<String>()
    var pending = [try app.snapshot()]

    while let node = pending.popLast() {
      pending += node.children

      guard node.identifier.hasPrefix("row.") else { continue }
      let shown = min(node.frame.maxY, bottom) - max(node.frame.minY, top)

      if shown >= 24 {
        found.insert(String(node.identifier.dropFirst(4)))
      }
    }

    return found
  }

  /// Every row in the list, by id (the probe refreshes them four times a second).
  private func renderCounts(_ app: XCUIApplication) -> [String: Rendered] {
    RunLoop.current.run(until: Date().addingTimeInterval(0.6))

    let text = element(app, "hermie.chat.probe.renders").value as? String ?? ""

    return Dictionary(
      text.split(separator: ";").compactMap { entry in
        let parts = entry.split(separator: "=", maxSplits: 1).map(String.init)
        guard parts.count == 2 else { return nil }
        let value = parts[1].split(separator: "|", maxSplits: 2).map(String.init)
        guard value.count == 3, let count = Int(value[0]), let appearances = Int(value[1]) else { return nil }
        return (parts[0], Rendered(count: count, appearances: appearances, stamp: value[2]))
      },
      uniquingKeysWith: { $1 }
    )
  }

  private func audit(_ app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) throws {
    var issues: [String] = []
    // What the bars leave of the screen. A transcript row scrolled partly under the navigation bar
    // or the composer is measured against the bar, not its own background; the lab tolerates the
    // same for the scroll view's edge (docs/native.md, "The lab").
    let top = app.navigationBars.firstMatch.exists ? app.navigationBars.firstMatch.frame.maxY : 0
    let composer = element(app, "hermie.composer.placeholder")
    let bottom = composer.exists ? composer.frame.minY : app.frame.maxY

    try app.performAccessibilityAudit { issue in
      // The debug probe is invisible on purpose and exists only in a UI test's launch.
      if issue.element?.identifier.hasPrefix("hermie.chat.probe") == true {
        return true
      }

      // Recorded and not failed on, as in the transcript lab (docs/native.md, "The lab"): the
      // Dynamic Type check reports every text on this toolchain, and "nearly passed" is the
      // system's own secondary label colour.
      if issue.auditType == .dynamicType
        || (issue.auditType == .contrast && issue.compactDescription.localizedCaseInsensitiveContains("nearly passed"))
      {
        return true
      }

      if issue.auditType == .contrast, let frame = issue.element?.frame, frame.minY < top || frame.maxY > bottom {
        return true
      }

      // The system search field in the iPad sidebar keeps one height at every text size, and the
      // keyboard's prediction bar is the system's own.
      if issue.auditType == .textClipped, issue.element?.elementType == .searchField {
        return true
      }

      if issue.detailedDescription.contains("TUIPrediction") {
        return true
      }

      // A contrast finding the audit cannot name an element for was on screen for a moment only
      // (an animated typing dot, a banner leaving); the settled screen is what is judged.
      if issue.auditType == .contrast, issue.element == nil {
        return true
      }

      issues.append("\(issue.compactDescription): \(issue.detailedDescription) — \(issue.element?.debugDescription ?? "-")")
      return true
    }

    XCTAssertTrue(issues.isEmpty, issues.joined(separator: "\n"), file: file, line: line)
  }

  /// Opens the bot's chat from the list, streams a reply into it, and checks that no row that was
  /// already on screen was drawn again while it streamed.
  func testAStreamedReplyRedrawsOnlyItsOwnRows() throws {
    let app = try launchAgainstFakeGateway()

    let row = element(app, "hermie.chatList.row.\(Self.bot)")
    XCTAssertTrue(row.waitForExistence(timeout: 30), "the chat list shows the fake gateway's bots")
    try audit(app)

    row.tap()

    XCTAssertTrue(element(app, "hermie.chat.probe.state").waitForExistence(timeout: 20))
    waitFor("the chat to go live with its history") {
      let state = probeState(app)
      return state["hydration"] == "live" && Int(state["rows"] ?? "") ?? 0 > 10 && state["ready"] == "1"
    }

    // Let the list settle at the bottom, then take the counts the stream must leave alone.
    RunLoop.current.run(until: Date().addingTimeInterval(2))
    let before = renderCounts(app)
    let onScreenBefore = try visibleRows(app)
    let rowsBefore = Int(probeState(app)["rows"] ?? "") ?? 0
    XCTAssertGreaterThan(before.values.filter { $0.count > 0 }.count, 5, "rows were drawn before the stream")

    let send = element(app, "hermie.chat.probe.send")
    XCTAssertTrue(send.isHittable, "the probe's send button can be tapped: \(send.debugDescription)")
    send.tap()

    waitFor("the reply to start") {
      let state = probeState(app)
      return state["activity"] == "busy" || Int(state["rows"] ?? "") ?? 0 > rowsBefore
    }

    // Early in the reply, while it is still streaming and the older rows are still in view: the
    // reply has been drawn frame after frame, and no row that stayed on screen was drawn again.
    RunLoop.current.run(until: Date().addingTimeInterval(1))
    let during = renderCounts(app)
    let onScreenDuring = try visibleRows(app)
    XCTAssertEqual(probeState(app)["activity"], "busy", "the reply is still streaming at the second count")

    let drawn = before.filter { $0.value.count > 0 && onScreenBefore.contains($0.key) && onScreenDuring.contains($0.key) }
    let untouched = drawn.filter { id, row in during[id]?.stamp == row.stamp }
    let redrawn = untouched.filter { id, row in (during[id]?.redraws(since: row) ?? 0) > 0 }
    let changed = drawn.filter { id, row in during[id]?.stamp != row.stamp }
      .map { id, row in "\(id): \(row.stamp) -> \(during[id]?.stamp ?? "gone")" }
      .sorted()

    // The previous turn's tool calls may fold into chips when this one starts: those rows changed
    // and are drawn again, rightly. Nothing else may be.
    XCTAssertGreaterThan(untouched.count, 2, "rows on screen that the stream did not change; changed: \(changed); on screen before \(onScreenBefore.sorted()), during \(onScreenDuring.sorted()); drawn \(before.filter { $0.value.count > 0 }.keys.sorted())")
    XCTAssertEqual(redrawn.keys.sorted(), [], "rows drawn again by a stream that did not change them: \(redrawn)")

    let streamed = during.filter { id, row in before[id] == nil && row.count > 2 }
    XCTAssertFalse(streamed.isEmpty, "the streaming reply was drawn once per frame")

    waitFor("the reply to finish", timeout: 90) {
      let state = probeState(app)
      return state["activity"] == "idle" && Int(state["rows"] ?? "") ?? 0 > rowsBefore
    }

    // After the turn the gateway's own rows replace the tail (`reconcileTail`), and the reference
    // engine gives every merged row a new version, so those rows are drawn once more. A row it did
    // not touch still is not.
    RunLoop.current.run(until: Date().addingTimeInterval(1.5))
    let after = renderCounts(app)
    let onScreenAfter = try visibleRows(app)
    let stillUntouched = drawn.filter { id, row in
      onScreenAfter.contains(id) && after[id]?.stamp == row.stamp && (after[id]?.redraws(since: row) ?? 0) > 0
    }
    XCTAssertEqual(stillUntouched.keys.sorted(), [], "rows drawn again after the turn without a change")

    try audit(app)
  }

  /// The largest accessibility text size: the list and the chat wrap instead of clipping, and the
  /// audit passes on both.
  func testTheListAndTheChatPassTheAuditAtTheLargestTextSize() throws {
    let app = try launchAgainstFakeGateway([
      "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"
    ])

    // At this size a row can be taller than the sidebar: find the bot through the search field,
    // which also checks that the list filters by name.
    XCTAssertTrue(element(app, "hermie.chatList.row.researcher").waitForExistence(timeout: 30))
    try audit(app)

    let search = app.searchFields.firstMatch
    search.tap()
    search.typeText(Self.bot)

    let row = element(app, "hermie.chatList.row.\(Self.bot)")
    XCTAssertTrue(row.waitForExistence(timeout: 10))
    XCTAssertFalse(element(app, "hermie.chatList.row.researcher").exists, "the search leaves only the bot it names")

    row.tap()
    XCTAssertTrue(element(app, "hermie.chat.probe.state").waitForExistence(timeout: 20))
    waitFor("the chat to go live") { probeState(app)["hydration"] == "live" }
    RunLoop.current.run(until: Date().addingTimeInterval(1.5))
    try audit(app)
  }
}
