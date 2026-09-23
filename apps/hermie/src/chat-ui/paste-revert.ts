/**
 * Undoing what UIKit's own Edit ▸ Paste already did, once a ⌘V turns out to
 * have been a file.
 *
 * `HermiePasteboard.swift` and `native-paste.ts` both say the same thing: a
 * plain-text ⌘V reaches the composer's `UITextView` through the ordinary
 * responder chain, and nothing on the keyboard seam ever intercepts it, because
 * `HermieMacModule`'s GameController handler sits BELOW that chain and only
 * reports — see its module comment. That was written on the assumption that a
 * file or an image has no string representation for `UITextView` to paste, so
 * the ordinary path would simply do nothing for one.
 *
 * The assumption fails for a file. `UIPasteboard.hasStrings` (and `.string`)
 * treats a URL-conforming item as string-representable and synthesises its
 * `absoluteString` on demand — Apple's own coercion between the two, not a
 * Hermie choice — so `canPerformAction(_:withSender:)` answers `true` for a
 * copied file exactly as it would for typed words, and the standard paste
 * inserts the file's path (or, under App Sandbox, its `file:///.file/id=…`
 * proxy) as ordinary text. That happens entirely inside UIKit, before
 * `readPasteboardAttachment` has even been asked anything, so there is no
 * moment at which JavaScript could have said no to it.
 *
 * What JavaScript CAN do is notice, once `readPasteboardAttachment` resolves
 * and says a file was there after all: compare the field against a snapshot
 * taken the instant ⌘V fired, and remove exactly the span that grew in
 * between. That span, whatever it says, is what UIKit's own paste put there —
 * nothing else runs between the snapshot and the pasteboard answering — so
 * subtracting it back out restores the field to what the reader was looking at
 * before they pressed ⌘V, with their own words on either side of the caret
 * left exactly alone.
 *
 * A pure function, and exported for the same reason `normaliseDroppedFiles`
 * is: it is the one half of this seam a test can check without a Mac and a
 * Finder. `Composer.tsx` is the other half — the snapshot, and the timing
 * this assumes: see the comment on its `paste` shortcut.
 */

/** The field exactly as it was the instant ⌘V fired. */
export interface PasteSnapshot {
  value: string
  /** The selection's start, which is where an insertion (or a replaced range) begins. */
  start: number
  /** The selection's end — equal to `start` when nothing was selected. */
  end: number
}

/** Where to put the field, and the caret, once the stray paste is undone. */
export interface PasteRevert {
  value: string
  caret: number
}

/**
 * What changed since `before`, if it looks like UIKit's own paste and nothing
 * else.
 *
 * `null` covers three cases on purpose, and they are told apart deliberately
 * rather than lumped into "no change": nothing changed at all (the common
 * case — most builds have no string representation to paste and the field is
 * untouched); the field grew or shrank in a shape a caret insertion cannot
 * produce (typing kept happening elsewhere in the meantime, which this must
 * not clobber); and the field is merely SHORTER or the same length (paste
 * never removes text, so that is somebody else's edit, not UIKit's). Only a
 * value that still starts with everything before the old selection and still
 * ends with everything after it, and that grew, is treated as the pasted span
 * — and only that span is removed, leaving whatever the reader had already
 * typed on both sides untouched.
 */
export function revertStrayPasteText(before: PasteSnapshot, current: string): PasteRevert | null {
  if (current === before.value) {
    return null
  }

  const prefix = before.value.slice(0, before.start)
  const suffix = before.value.slice(before.end)

  if (!current.startsWith(prefix) || !current.endsWith(suffix)) {
    return null
  }

  if (current.length <= prefix.length + suffix.length) {
    return null
  }

  return { caret: before.start, value: before.value }
}
