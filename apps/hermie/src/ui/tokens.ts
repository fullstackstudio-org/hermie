// Design tokens: the VOCABULARY, and everything in it that a colour preset does
// not get a say in. Everything visual resolves through here so that the compact
// and regular shells cannot drift apart.
//
// The values are the Liquid Glass direction from `design/liquid-glass-tokens.md`
// and `design/liquid-glass.html`: floating glass panels over a coloured
// wallpaper, a dark elevation ladder whose rungs are measurably apart, and
// bubble shades deliberately deeper than the platform default so white body text
// keeps AA contrast.
//
// **The colours themselves are in `looks.ts`.** A palette is per PRESET and per
// scheme — four looks, light and dark — so a single `lightColors` table here
// would be a fifth palette that agrees with none of them. What stays here is the
// shape of a palette (the role names, the rung names, the variant names), the
// tokens no preset changes (spacing, radii, type, motion, geometry), and the
// accent table every preset resolves its swatches from.
//
// Two things in here are not decoration and should not be "tidied":
//
//  - The rung NAMES (`ElevationRung`) are shared by light and dark so a component
//    never branches on the theme to pick a surface, and each preset's ladder is
//    what its solid fallback falls back TO. A platform with no blur composites
//    the same hierarchy out of flat colours, so a card on a panel on a wallpaper
//    is still three distinguishable tones.
//  - `danger` is the FILL and `dangerText` is the readable one. They are not
//    interchangeable and a `Text` always wants the second: the fill is chosen to
//    carry white, so as ink on glass it fails AA in light mode. The Part-1
//    aliases that blurred the two (and eight other Messenger-era colour names,
//    and five older type names) are gone — see the CHANGELOG for the mapping.

export type Scheme = 'light' | 'dark'

export const SCHEMES: readonly Scheme[] = ['light', 'dark']

/**
 * The colour roles a `Text` can ask for by name.
 *
 * Exactly §1.1 of the token document, and nothing else. A surface colour is not
 * in here on purpose: it comes off the elevation ladder or a glass recipe, which
 * is what keeps a component from inventing a rung.
 */
export type ColorRole =
  | 'text'
  | 'textMuted'
  | 'textFaint'
  | 'onAccent'
  | 'accent'
  | 'accentText'
  | 'danger'
  | 'dangerText'
  | 'ok'
  | 'okText'
  | 'warnText'

export type ColorScale = Record<ColorRole, string>

/**
 * The elevation ladder's rungs, shared by every preset and both schemes.
 *
 * The first dark pass read as one flat black field. Every surface now sits on a
 * named rung of one ramp, each a measurable step away from the one below it — and
 * the names are shared so a component never branches on the theme, or on the
 * preset, to pick a surface. What each rung IS per preset is derived in
 * `looks.ts`; what it MEANS is here:
 *
 *  - `e0` the wallpaper's own rung, which is what `Screen` fills with at depth 0
 *  - `e1` a floating panel
 *  - `e2` a list row, an inset group
 *  - `e2s` a selected row — and a dark sheet
 *  - `e3` an incoming bubble, and a light sheet
 *  - `e3c` a machine card, one notch off the bubble
 *  - `e3f` the composer and the header float
 *  - `e4` a round control, a chip
 */
export type ElevationRung = 'e0' | 'e1' | 'e2' | 'e2s' | 'e3' | 'e3c' | 'e3f' | 'e4'

export type ElevationScale = Record<ElevationRung, string>

/** 4pt scale. `space.md` is the default gap between unrelated blocks. */
export const space = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  /** The mockup's `--s5`: panel padding, one step above `lg`. */
  panel: 20,
  xl: 24,
  xxl: 32,
  xxxl: 48
} as const

/**
 * The gap between a floating panel and the window edge, and between the two
 * panels. Deliberately off the 4pt scale — it is a window metric, not spacing
 * inside a surface.
 */
export const WINDOW_GAP = 14

export const radii = {
  none: 0,
  sm: 4,
  md: 8,
  /** Inset controls: a field, a segment, a tab slot. */
  inset: 12,
  lg: 12,
  thumb: 14,
  xl: 16,
  card: 18,
  /**
   * A speech bubble's outer corner.
   *
   * 16, not the 22 this was: WhatsApp's proportions are a small radius on a tight
   * bubble, and 22 on a bubble whose content box is 10pt tall leaves the corner
   * arc taller than the text it surrounds — a one-word message read as a lozenge
   * rather than as a bubble, which is what the owner was comparing against.
   */
  bubble: 16,
  sheet: 28,
  panel: 30,
  pill: 999,
  /**
   * The tail-side corner: where the tail meets the bubble, and where two bubbles
   * of one run meet each other.
   *
   * One number for both because they are the same corner seen from either end of
   * a run — see `Bubble`'s corner table.
   */
  tail: 4
} as const

export type TypeStyle = {
  fontSize: number
  lineHeight: number
  fontWeight: '400' | '500' | '600' | '700'
  letterSpacing?: number
}

/**
 * One scale, shared by phone and the wide layout.
 *
 * Body text is NOT scaled up on the wide layout — the same 17pt reads correctly
 * at both sizes and it is the same React Native code. Only the sidebar title has
 * a wide variant.
 *
 * Exactly §3 of the token document. The Part-1 aliases (`display`, `heading`,
 * `callout`, `caption`, `mono`) are gone: two names for one size is two names to
 * keep in step with the mockup, and `caption` in particular was being asked for
 * where `meta` and `micro` mean different things.
 */
export const type = {
  title: { fontSize: 28, lineHeight: 32, fontWeight: '700', letterSpacing: -0.62 },
  titleWide: { fontSize: 30, lineHeight: 34, fontWeight: '700', letterSpacing: -0.66 },
  sheetTitle: { fontSize: 21, lineHeight: 26, fontWeight: '700', letterSpacing: -0.34 },
  chatName: { fontSize: 18, lineHeight: 22, fontWeight: '600', letterSpacing: -0.25 },
  name: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.17 },
  body: { fontSize: 17, lineHeight: 25, fontWeight: '400' },
  bodyRead: { fontSize: 17, lineHeight: 27, fontWeight: '400' },
  preview: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  meta: { fontSize: 13, lineHeight: 17, fontWeight: '400' },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.6 },
  code: { fontSize: 13.5, lineHeight: 21, fontWeight: '400' }
} as const satisfies Record<string, TypeStyle>

export type TypeToken = keyof typeof type

/**
 * Presence: one bead, four states.
 *
 * Colour never carries the meaning alone — the SHAPE differs per state (filled,
 * filled with a still inner dot, filled with a notch, hollow ring) and the chat
 * header repeats the state in words.
 */
export type PresenceState = 'online' | 'working' | 'needsInput' | 'offline'

export type PresenceScale = Record<PresenceState, string>

/** Bead diameters. 14 on a 48pt avatar, 9 inline in a header or the gateway card. */
export const BEAD_SIZE = { avatar: 14, inline: 9, legend: 18 } as const

/**
 * Per-chat colour: eight curated swatches and Default.
 *
 * It tints exactly four things — the avatar ring, the selected row's glass, the
 * header accent and in-chat links, and the outgoing bubble gradient. The last
 * two are Part 2's; the gradient stops live here so Part 2 needs no second
 * table.
 *
 * `text` is a separate value per scheme because the fill is too dark to read on
 * glass in dark mode and too light in light mode. The dark variants are lighter
 * than they look like they need to be: they have to clear 4.5:1 on a reading
 * bubble, the lightest surface they ever sit on.
 */
export type AccentName =
  'default' | 'indigo' | 'violet' | 'magenta' | 'red' | 'orange' | 'teal' | 'green' | 'graphite' | 'slate'

export type AccentSwatch = {
  /** Solid fill: the avatar ring, the swatch itself. */
  fill: string
  /** Readable on glass. Scheme-dependent. */
  text: { light: string; dark: string }
  /** Outgoing bubble gradient, top → bottom. Part 2 draws it. */
  bubble: { top: string; bottom: string }
}

export const ACCENTS: Record<AccentName, AccentSwatch> = {
  default: {
    fill: '#1668E3',
    text: { light: '#0B57C4', dark: '#B4D6FF' },
    bubble: { top: '#2A72DC', bottom: '#0F4FBE' }
  },
  indigo: {
    fill: '#4B4CC8',
    text: { light: '#3F3FB4', dark: '#CCCDFF' },
    bubble: { top: '#5556CE', bottom: '#33309F' }
  },
  violet: {
    fill: '#7B3FC4',
    text: { light: '#6A2FB4', dark: '#E0C8FF' },
    bubble: { top: '#8244CE', bottom: '#5B23A0' }
  },
  magenta: {
    fill: '#B62F81',
    text: { light: '#A22270', dark: '#FFC2E2' },
    bubble: { top: '#C0368A', bottom: '#8E1B64' }
  },
  red: {
    fill: '#C5303A',
    text: { light: '#AE2029', dark: '#FFC2C7' },
    bubble: { top: '#CF3B44', bottom: '#9C1A24' }
  },
  orange: {
    fill: '#B04C08',
    text: { light: '#9A4106', dark: '#FFD0A8' },
    bubble: { top: '#B8540C', bottom: '#8B3A05' }
  },
  teal: {
    fill: '#0E7A84',
    text: { light: '#0A6670', dark: '#A6E8EE' },
    bubble: { top: '#14828C', bottom: '#07606A' }
  },
  green: {
    fill: '#16783C',
    text: { light: '#12652F', dark: '#A8ECBE' },
    bubble: { top: '#1A8043', bottom: '#0E5C2E' }
  },
  graphite: {
    fill: '#485468',
    text: { light: '#3D4859', dark: '#D2DAE6' },
    bubble: { top: '#54607A', bottom: '#343E52' }
  },
  /**
   * Slate: the Slate wallpaper's own outgoing bubble.
   *
   * A desaturated BLUE, which is what makes it a different swatch from Graphite
   * rather than a second name for it: Graphite is grey with a hint of blue in it
   * (`#54607A`), and this is blue with most of the blue taken out (`#4F6B96`). Side
   * by side on the picker they read as two different answers to the same question,
   * which is the only reason to have both.
   *
   * The top stop IS the value the owner sampled, and it is the stop white has to be
   * readable on — so nothing lighter can be added above it without the contrast
   * check saying so.
   */
  slate: {
    fill: '#4F6B96',
    text: { light: '#3F5A83', dark: '#C6D8F2' },
    bubble: { top: '#4F6B96', bottom: '#3B5476' }
  }
}

/** Picker order: Default first, then the curated colours. */
export const ACCENT_ORDER: readonly AccentName[] = [
  'default',
  'indigo',
  'violet',
  'magenta',
  'red',
  'orange',
  'teal',
  'green',
  'graphite',
  'slate'
]

/**
 * A wallpaper: the diagonal ramp the whole window sits on, plus its blooms.
 *
 * No image files — an app that ships wallpaper PNGs ships them at every scale
 * factor for every device, and these are gradients. Dark wallpapers are deep but
 * COLOURED; `#000000` is not a wallpaper.
 *
 * `base` is the ramp. `blooms` are the soft corner fields the mockup builds from
 * radial gradients; React Native has no radial gradient, so each one is drawn as a
 * full-bleed wash from its own corner (see `src/ui/glass/Wallpaper.tsx`).
 *
 * The values per preset are in `looks.ts`. A wallpaper is the one part of a
 * palette that is hand-authored rather than derived: a gradient is a drawing.
 */
export type Bloom = {
  color: string
  /** Centre, as a fraction of the window. */
  x: number
  y: number
  /** Diameter, as a fraction of the window's larger side. */
  size: number
  opacity: number
}

export type WallpaperSpec = {
  base: readonly string[]
  blooms: readonly Bloom[]
}

/**
 * Glass, as a recipe rather than as a picture.
 *
 * A glass surface is a blur, one or two translucent gradients, a hairline and a
 * drop shadow. Alphas are what make it legible, so they are tokens. Each variant
 * also names the OPAQUE colour it collapses to where there is no blur —
 * Android, Reduce Transparency, and a test renderer — which is the reason the
 * elevation ladder exists.
 *
 * The recipe per variant is built in `looks.ts` from one shared alpha table over
 * the rung that variant sits on, so a new preset cannot forget that a card is a
 * step above a panel.
 */
export type GlassVariant = 'panel' | 'float' | 'sheet' | 'card' | 'row' | 'rowSelected' | 'control' | 'chip'

export type GlassRecipe = {
  /** Overlay gradient stops, top-left → bottom-right. Drawn over `solid`. */
  gradient: readonly string[]
  /** What the surface is where no blur is possible. A rung of the ladder. */
  solid: string
  /** `expo-blur` intensity, 0–100, mapped from the CSS blur radius. */
  blurIntensity: number
  /** Tint handed to the native Liquid Glass material, or none. */
  nativeTint?: string
  hairline: string
}

export type GlassScale = Record<GlassVariant, GlassRecipe>

/**
 * Bubbles.
 *
 * A bubble is NOT a `GlassSurface`. §7.4 of the token document is explicit: a
 * virtualised list with a blur view per row is the fastest way to make a long
 * report scroll badly, and on Android there are no per-bubble blur views at all.
 * So an incoming bubble is the glass RECIPE composited by hand — gradient over a
 * rung — and a long reply drops the gradient for the near-opaque `read` wash so
 * its contrast is a fixed number rather than a function of the wallpaper.
 *
 * `tail` is the flat colour the SVG tail is filled with. It has to match the
 * bubble's LOWER edge, which for a translucent gradient means the composite
 * rather than the stop: these are the stops resolved against the panel they sit
 * on, so the tail meets the bubble with no visible seam. `looks.ts` composites it
 * rather than listing it, which is the only way four presets keep that promise.
 */
export type BubbleVariant = 'in' | 'inRead' | 'dm' | 'dmRead'

export type BubbleRecipe = {
  gradient: readonly [string, string]
  /** What the gradient composites onto where nothing behind it shows through. */
  solid: string
  tail: string
}

/**
 * The tail, as ONE path that belongs to the bubble.
 *
 * 13 × 17, drawn for the sender's side and mirrored with `scaleX(-1)` for the
 * other. It is offset `TAIL_OVERLAP` into the bubble so it covers the 6pt
 * sender-side bottom corner rather than sitting beside it. There is deliberately
 * no separately positioned tail VIEW: the previous build drew the tail as an
 * absolutely positioned square with one rounded corner, and at certain bubble
 * heights the square's straight corners escaped the bubble's own rounding and
 * painted the stray block the owner reported. A path cannot do that.
 */
export const TAIL = { width: 13, height: 17, path: 'M0 0 L5 0 C5 7 7.6 13.4 13 16 C8.4 17.7 3 16 0 12.4 Z' } as const

export const TAIL_OVERLAP = 6

/**
 * Max bubble width — the rule that fixes edge-to-edge text walls.
 *
 * 68 % is too narrow to read at phone width, hence the override; the 640pt cap
 * is what keeps a long report from spanning a Mac window.
 *
 * **`widePoints` is a second ceiling, for a column wide enough that the first one
 * looks mean.** 640pt is a comfortable measure, and on a 13" iPad in landscape or
 * a full-screen Mac window the content column is around 1500pt — so a capped
 * bubble uses under half of it and the transcript reads as a narrow strip with a
 * large empty margin, which is what the owner reported. Above `wideColumnFrom`
 * the ceiling steps to 760: still a measure rather than a wall (about 85
 * characters at the reading size), and still far short of the column. The step is
 * deliberately a step and not a curve — a bubble that grows continuously with the
 * window changes width every time the sidebar is collapsed, and a measure that
 * moves while you read is worse than one that is slightly wrong.
 */
export const BUBBLE_MAX = {
  regular: { percent: 68, points: 640, widePoints: 760, wideColumnFrom: 1100 },
  compact: { percent: 78, points: 320 }
} as const

export type ResolvedBubbleWidth = (typeof BUBBLE_MAX)[keyof typeof BUBBLE_MAX]

/**
 * Where a long reply folds.
 *
 * Fourteen lines at the reading leading, which is the number the mockup folds
 * at. Expressed in POINTS because that is what `maxHeight` takes, and derived
 * from the leading so the two cannot drift: 14 × 27 ≈ 378 on the wide layout,
 * and the phone folds sooner because its bubble is narrower and therefore its
 * fourteen lines hold less.
 */
export const FOLD_HEIGHT = { regular: 378, compact: 300 } as const

/**
 * The same fold, as a LINE COUNT — which is the number that actually matters.
 *
 * A fold clipped to a height lands wherever that height falls, and half a line
 * of x-height under a gradient reads as a sliced row rather than as a fade. So
 * the clip is `lines × leading` and the leading is the one the caller is really
 * rendering at, which only the caller knows. `FOLD_HEIGHT` stays the fallback
 * for a body whose leading nobody has told us.
 */
export const FOLD_LINES = { regular: 14, compact: 11 } as const

/**
 * How many lines the fade covers.
 *
 * One line is not a fade, it is an edge; four is a wash that hides a paragraph
 * the reader could have read. Two and a half lines is long enough to be plainly
 * a gradient at both leadings.
 */
export const FOLD_FADE_LINES = 2.5

/**
 * How far apart two bubbles sit: within one sender's run, and between two turns.
 *
 * The ratio is what makes a run read as one block rather than as four separate
 * rounded rectangles — the small gap is "the same person, still talking" and the
 * separate one is "somebody else now".
 *
 * Both numbers moved this round, to the proportions the owner was comparing
 * against. 3pt was too tight to be a gap at all: two bubbles 3pt apart with a
 * 4pt tucked corner between them read as one bubble with a scratch across it, so
 * the run lost the thing the gap was for. And 12pt between two TURNS is the same
 * order of magnitude as the gap inside a run, which is why the grouping was hard
 * to see at a glance — 6 against 24 is a ratio a reader can resolve without
 * measuring, and 24 is what an author change needs to read as a paragraph break.
 */
export const BUBBLE_GAP = { grouped: 6, separate: 24 } as const

/**
 * The gap between a bubble's last text line and the time that sits on it.
 *
 * `space.sm`'s number, but its own token: this is a gap between two RUNS OF TEXT
 * sharing a line, not spacing between blocks, and the two have no reason to move
 * together. It is also the number a test has to be able to name.
 */
export const INLINE_META_GAP = 8

/**
 * Consecutive bot-to-bot lines, from §6.6.
 *
 * Deliberately its own number rather than a reuse of `BUBBLE_GAP.separate`. A
 * dispatch is a ledger line, not speech (§6.4): it has no tail and no corner to
 * tuck, so it neither groups like a bubble nor deserves the gap that separates
 * two turns of conversation. Nine is what sits between two of them.
 */
export const DM_LINE_GAP = 9

/**
 * A drop shadow. Only its COLOUR is a preset's business; the offsets, radii and
 * opacities are the same on every look (`SHADOW_SHAPES` in `looks.ts`).
 */
export type ShadowToken = {
  shadowColor: string
  shadowOffset: { width: number; height: number }
  shadowOpacity: number
  shadowRadius: number
  /** Android has one number for all of it. */
  elevation: number
}

export type ShadowName = 'panel' | 'float' | 'card' | 'sheet'

export type ShadowScale = Record<ShadowName, ShadowToken>

/**
 * Motion.
 *
 * The rule that matters more than the numbers: **animation is reserved for
 * things that need the reader.** The only presence state that animates is
 * "needs input" — a 2s, low-amplitude amber ring pulse. Working is static; a bot
 * being busy is information, not a request. Under Reduce Motion every duration
 * collapses to zero and the pulse resolves to a static ring.
 */
export const motion = {
  micro: 120,
  fast: 180,
  base: 260,
  sheet: 420,
  /** The "needs input" pulse, the one loop in the app. */
  pulse: 2000
} as const

/** Main controls are 44pt or taller, per the design board's touch-target rule. */
export const CONTROL_MIN_HEIGHT = 44

/** Round glass control: 38 on the wide layout, 40 on phone. */
export const CONTROL_SIZE = { regular: 38, compact: 40 } as const

export const AVATAR_SIZE = { list: 48, header: 38, inline: 26 } as const

/** List row height: 74 on the wide layout, 72 on phone. */
export const ROW_HEIGHT = { regular: 74, compact: 72 } as const

/**
 * The slop that brings a small inline control up to a 44pt target.
 *
 * A caption-sized "Show more" or "Stop" is roughly 17pt tall. Growing the box
 * would push the card's layout around, so the touchable area is grown instead
 * — which is what `hitSlop` is for, and the only way these rows reach the
 * touch-target rule without being redrawn.
 */
export const TAP_SLOP = { bottom: 14, left: 12, right: 12, top: 14 } as const

/** The width at and above which the regular (sidebar + detail) shell is used. */
export const REGULAR_LAYOUT_MIN_WIDTH = 700

/**
 * Sidebar width in the regular shell, on a window wide enough to spare it.
 *
 * §4's number was 344 flat, which is a landscape number wearing no label. In
 * portrait it is a THIRD of an iPad Pro 13" (344 of 1032) and two fifths of an
 * 11" (344 of 834), and what it takes comes out of the one column that has to
 * hold prose.
 */
export const SIDEBAR_WIDTH = 340

/**
 * The same sidebar on a window that cannot spare it.
 *
 * A list row is an avatar, two lines of text and a stamp; at 300 the preview
 * loses a couple of words and nothing else, which is the cheapest 40pt the
 * layout has to give.
 */
export const SIDEBAR_WIDTH_NARROW = 300

/** Above this window width the sidebar takes `SIDEBAR_WIDTH`, below it the narrow one. */
export const SIDEBAR_WIDE_MIN_WIDTH = 1100

/**
 * The width band that decides whether the sidebar STARTS hidden.
 *
 * A THIRD breakpoint, and the reason it is its own number rather than a reuse of
 * either of the other two: 700 is "do two panels fit at all" and 1100 is "can the
 * wider sidebar be afforded", while this one is "is a 300pt list worth what it
 * costs the prose beside it". Measured, in the 2026-09-20 portrait pass: at 834pt
 * portrait the chat column keeps 492pt and the bubble cap lands around 335pt,
 * which is about 38 characters — short of a comfortable measure and the finding
 * that asked for a collapse in the first place. Above 900 there is enough left
 * over that starting hidden would be taking something away for nothing.
 *
 * It only ever answers for a window the owner has expressed NO opinion about; an
 * explicit Hide or Show wins at every width. See `resolveSidebarCollapsed`.
 */
export const SIDEBAR_AUTO_COLLAPSE_MAX_WIDTH = 900

/**
 * The slim rail the collapsed sidebar leaves behind.
 *
 * Not zero, and that is the decision rather than an oversight: the rail keeps the
 * Show control and the three tab-strip destinations one tap away, so collapsing
 * the list costs the reader the list and nothing else. 56 is a 38pt round control
 * plus the panel's own hairline and breathing room on each side — narrow enough
 * that the swap is worth about 250pt of prose at the 834pt window this exists for.
 */
export const SIDEBAR_RAIL_WIDTH = 56

/**
 * Which of the two applies, as a function of the WINDOW.
 *
 * A function rather than a second constant at each call site: the shell, the
 * gallery's mimic of the shell and anything that parks itself beside the sidebar
 * have to agree, and three copies of one comparison is how they stop agreeing.
 */
export function sidebarWidth(windowWidth: number): number {
  return windowWidth >= SIDEBAR_WIDE_MIN_WIDTH ? SIDEBAR_WIDTH : SIDEBAR_WIDTH_NARROW
}

/** How wide the overlay panel grows before it starts leaving the sidebar room. */
export const OVERLAY_MAX_WIDTH = 520

/**
 * How wide a bottom sheet grows on the wide layout.
 *
 * A sheet spanning a 1366pt window puts "Allow once" and "Deny" a hand's width
 * apart, and lays its scrim over the chat list the reader is still using. It is
 * capped and parked over the content column instead — see `sheetBox` in
 * `src/ui/BottomSheet.tsx`.
 */
export const SHEET_MAX_WIDTH = 560

/**
 * An onboarding form never grows past this; a centred column reads better than
 * a full-width field on an iPad or a Mac window.
 */
export const FORM_MAX_WIDTH = 480

/**
 * How wide the onboarding card grows before it stops.
 *
 * Wider than `FORM_MAX_WIDTH` because the card carries its own padding, its
 * status lines and its actions rather than only a field: at 480 the same content
 * wrapped one line more on every step. It is the wizard's whole width on a
 * phone, where the card spans the window minus the gap instead.
 */
export const ONBOARDING_CARD_MAX_WIDTH = 520

/**
 * `#RRGGBB` plus an alpha, as `rgba()`.
 *
 * React Native accepts `#RRGGBBAA` on both platforms, but a token that is read
 * back and compared in a test is easier to reason about as an `rgba()` string,
 * and the mockup writes them that way too.
 */
export function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '')
  const full =
    value.length === 3
      ? value
          .split('')
          .map(char => char + char)
          .join('')
      : value
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)

  return `rgba(${r},${g},${b},${alpha})`
}
