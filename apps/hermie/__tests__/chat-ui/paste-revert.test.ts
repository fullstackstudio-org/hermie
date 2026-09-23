/**
 * `revertStrayPasteText` in isolation — see its own module comment for why this
 * is the one half of the stray-paste-text bug a test can check without a Mac
 * and a Finder.
 */
import { revertStrayPasteText } from '../../src/chat-ui/paste-revert'

describe('revertStrayPasteText', () => {
  it('removes a file path UIKit pasted at the end of an empty field', () => {
    const before = { end: 0, start: 0, value: '' }

    expect(revertStrayPasteText(before, 'file:///.file/id=6571367.77787307')).toEqual({
      caret: 0,
      value: ''
    })
  })

  it('leaves what the reader had already typed on both sides of the caret', () => {
    // "check this " | caret | " before you send" — a file pasted mid-sentence.
    const before = { end: 11, start: 11, value: 'check this  before you send' }

    const pasted = 'check this file:///tmp/a.pdf before you send'

    expect(revertStrayPasteText(before, pasted)).toEqual({
      caret: 11,
      value: 'check this  before you send'
    })
  })

  it('replaces a selected range the same way the paste itself would have', () => {
    // "TODO" selected in "TODO: ship it".
    const before = { end: 4, start: 0, value: 'TODO: ship it' }

    expect(revertStrayPasteText(before, 'file:///tmp/a.pdf: ship it')).toEqual({
      caret: 0,
      value: 'TODO: ship it'
    })
  })

  it('does nothing when the field never changed — the common case, nothing to paste as text', () => {
    const before = { end: 5, start: 5, value: 'hello' }

    expect(revertStrayPasteText(before, 'hello')).toBeNull()
  })

  it('does nothing when the field only shrank — paste never removes text', () => {
    const before = { end: 5, start: 5, value: 'hello' }

    expect(revertStrayPasteText(before, 'hell')).toBeNull()
  })

  it('does nothing when the change does not bracket the old selection — a concurrent edit, not a paste', () => {
    const before = { end: 5, start: 5, value: 'hello' }

    // Typed at the FRONT while the paste was in flight, not around the caret.
    expect(revertStrayPasteText(before, 'zzhello')).toBeNull()
  })
})
