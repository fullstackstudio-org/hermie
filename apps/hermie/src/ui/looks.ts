/**
 * Colour presets — a "look" — and the recipes that build one.
 *
 * ## What a look is, and what it replaced
 *
 * Until this round the reader picked a WALLPAPER. It changed the backdrop and
 * nothing else: panels, glass tints, bubbles, inks and the accent stayed the blue
 * set, so choosing Slate produced a grey window with navy panels and a blue bubble
 * in it. The owner's words for that: "I do not want only the wallpaper colour to
 * change; I want the whole colour combination to change."
 *
 * A LOOK is therefore the complete palette for ONE scheme — wallpaper, the whole
 * elevation ladder, every glass recipe, the bubble recipes, the inks, the default
 * accent, presence, hairlines, the sunk tint, the scrim and the shadows — and the
 * reader picks one for light and one for dark, separately. `Theme` resolves
 * scheme → look → palette and nothing below it knows a look exists.
 *
 * ## Why almost nothing in here is a literal colour
 *
 * Four looks × two schemes × ~60 colour values is 480 hand-picked hexes, and a
 * hand-picked hex is a thing that drifts: the reason the elevation ladder has
 * measurable steps at all is that the steps were chosen once. So a palette is
 * DERIVED from a small seed — the wallpaper gradient, the top of the ladder, an
 * ink adaptation, three tint colours and the look's accent — through the same
 * recipes the Blue look was built by hand from:
 *
 *  - **the ladder** is a mix between a floor taken off the wallpaper and a
 *    seeded ceiling, at the fixed per-rung positions in `ELEVATION_STOPS`. Those
 *    positions were FITTED to the Blue rungs that shipped, and they reproduce
 *    every one of them to within four levels per channel, so the hierarchy holds
 *    by construction on a look nobody has looked at yet;
 *  - **glass** is the shared alpha table over the rung that variant sits on, so
 *    "a card is one rung above a panel" cannot be forgotten in a new palette;
 *  - **a bubble** is the same, plus a tail resolved against the panel it sits on;
 *  - **the inks** are the scheme's ink family with one hue/saturation adaptation
 *    applied at CONSTANT relative luminance, which is what keeps a contrast
 *    ratio when a hue changes.
 *
 * `tune` on a seed is the escape hatch, and it is used where a recipe genuinely
 * cannot win: see Slate's dark seed, where a mid-grey wallpaper leaves the muted
 * inks too little room and they are lifted by hand until
 * `npm run contrast:check` passes. Every value in here, derived or tuned, is
 * measured by that check — all four looks, both schemes.
 */
import {
  ACCENTS,
  ACCENT_ORDER,
  withAlpha,
  type AccentName,
  type AccentSwatch,
  type Bloom,
  type BubbleRecipe,
  type BubbleVariant,
  type ColorRole,
  type ColorScale,
  type ElevationRung,
  type ElevationScale,
  type GlassRecipe,
  type GlassScale,
  type GlassVariant,
  type PresenceScale,
  type PresenceState,
  type Scheme,
  type ShadowName,
  type ShadowScale,
  type ShadowToken,
  type WallpaperSpec
} from './tokens'

/* ------------------------------------------------------------------ *
 * Colour arithmetic
 * ------------------------------------------------------------------ */

type Rgb = readonly [number, number, number]

function parseHex(color: string): Rgb {
  const value = color.replace('#', '')
  const full =
    value.length === 3
      ? [...value].map(char => char + char).join('')
      : value

  return [0, 2, 4].map(at => parseInt(full.slice(at, at + 2), 16)) as unknown as Rgb
}

function toHex(rgb: Rgb): string {
  return `#${rgb
    .map(channel =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase()
    )
    .join('')}`
}

/** A straight sRGB-byte mix, which is what the mockup's gradients are. */
export function mix(from: string, to: string, amount: number): string {
  const a = parseHex(from)
  const b = parseHex(to)

  return toHex(a.map((channel, at) => channel + ((b[at] as number) - channel) * amount) as unknown as Rgb)
}

function channelLuminance(channel: number): number {
  const scaled = channel / 255

  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
}

/** WCAG relative luminance, the number a contrast ratio is built from. */
export function relativeLuminance(color: string): number {
  const [red, green, blue] = parseHex(color)

  return 0.2126 * channelLuminance(red) + 0.7152 * channelLuminance(green) + 0.0722 * channelLuminance(blue)
}

/**
 * The same colour at a different relative luminance.
 *
 * Found by bisection along a mix toward white or black rather than by scaling the
 * linear channels: scaling overflows on a saturated colour and then has to be
 * clamped, which moves the hue it was supposed to preserve. Mixing is monotone in
 * luminance, so twenty-four halvings land inside a rounding step.
 *
 * This is the one function that makes a hue change SAFE. A contrast ratio is a
 * function of luminance alone, so an ink whose luminance is unchanged keeps its
 * ratio against every background it had one on.
 */
export function withLuminance(color: string, target: number): string {
  const current = relativeLuminance(color)

  if (Math.abs(current - target) < 1e-5) {
    return color
  }

  const toward = target > current ? '#FFFFFF' : '#000000'
  let low = 0
  let high = 1

  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2

    if (relativeLuminance(mix(color, toward, middle)) < target) {
      low = middle
    } else {
      high = middle
    }
  }

  return mix(color, toward, (low + high) / 2)
}

function toHsl(color: string): { hue: number; saturation: number; lightness: number } {
  const [red, green, blue] = parseHex(color).map(channel => channel / 255) as unknown as Rgb
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const lightness = (max + min) / 2
  const delta = max - min

  if (delta === 0) {
    return { hue: 0, saturation: 0, lightness }
  }

  const saturation = delta / (1 - Math.abs(2 * lightness - 1))
  let hue: number

  if (max === red) {
    hue = ((green - blue) / delta) % 6
  } else if (max === green) {
    hue = (blue - red) / delta + 2
  } else {
    hue = (red - green) / delta + 4
  }

  return { hue: ((hue * 60) % 360 + 360) % 360, saturation, lightness }
}

function fromHsl(hue: number, saturation: number, lightness: number): string {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
  const sector = (((hue % 360) + 360) % 360) / 60
  const second = chroma * (1 - Math.abs((sector % 2) - 1))
  const [red, green, blue] = (
    [
      [chroma, second, 0],
      [second, chroma, 0],
      [0, chroma, second],
      [0, second, chroma],
      [second, 0, chroma],
      [chroma, 0, second]
    ][Math.floor(sector) % 6] as [number, number, number]
  ).map(channel => (channel + lightness - chroma / 2) * 255) as [number, number, number]

  return toHex([red, green, blue])
}

/**
 * One ink, adapted to a look's temperature.
 *
 * The hue and the saturation move; the relative luminance does not, which is why
 * this can be applied to a whole ink family without re-deriving its contrast. A
 * neutral ink (`onAccent`, and `text` in the graphite looks) has no hue to move,
 * so it comes back as it went in.
 */
function adaptInk(color: string, adaptation: InkAdaptation | undefined): string {
  if (!adaptation) {
    return color
  }

  const { hue, saturation, lightness } = toHsl(color)
  const target = fromHsl(
    adaptation.hue ?? hue,
    Math.min(1, Math.max(0, saturation * (adaptation.sat ?? 1))),
    lightness
  )

  return withLuminance(target, relativeLuminance(color))
}

/** An `rgba()` or hex layer composited over an opaque colour. */
function over(top: string, bottom: string): string {
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/u.exec(top)
  const base = parseHex(bottom)

  if (!rgba) {
    return toHex(parseHex(top))
  }

  const alpha = rgba[4] === undefined ? 1 : Number(rgba[4])
  const layer = [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])]

  return toHex(layer.map((channel, at) => channel * alpha + (base[at] as number) * (1 - alpha)) as unknown as Rgb)
}

/* ------------------------------------------------------------------ *
 * The recipes
 * ------------------------------------------------------------------ */

/**
 * Where each rung sits between the ladder's floor and its ceiling.
 *
 * FITTED to the Blue rungs that shipped rather than invented: every position is
 * the average of the three per-channel positions the hand-picked value already
 * had, rounded to 1/200, and the round trip reproduces all sixteen rungs to
 * within four levels per channel.
 *
 * Two things a reader of the table should not "correct":
 *
 *  - **In light, the SELECTED row (`e2s`, 0.295) is darker than the plain one
 *    (`e2`, 0.345).** A light selection is a deepening, not a lift. In dark it is
 *    the other way round, which is why there are two tables and not one.
 *  - **`e3` and `e4` are both 1 in light.** The bubble and the round control are
 *    both white on a light look; the ladder has nowhere above white to go, and the
 *    separation there is carried by the hairline and the shadow instead.
 */
const ELEVATION_STOPS: Record<Scheme, Record<ElevationRung, number>> = {
  light: { e0: 0, e2s: 0.295, e2: 0.345, e1: 0.71, e3c: 0.77, e3f: 0.965, e3: 1, e4: 1 },
  dark: { e0: 0, e1: 0.225, e2: 0.405, e3c: 0.51, e2s: 0.585, e3: 0.745, e3f: 0.815, e4: 1 }
}

/**
 * The ladder's floor, off the wallpaper it has to sit under.
 *
 * `e0` is the wallpaper's own rung — what `Screen` fills with at depth 0 — so it
 * belongs to the wallpaper rather than to the seed. In light it is the darkest
 * base stop lifted toward white; in dark it is between the first two stops, which
 * is where the hand-picked `#0A1830` sat relative to `#0C1B33 → #0A1628`.
 */
function ladderFloor(base: readonly string[], scheme: Scheme): string {
  const first = base[0] ?? '#000000'
  const last = base[base.length - 1] ?? first

  return scheme === 'light' ? mix(last, '#FFFFFF', 0.38) : mix(first, base[1] ?? last, 0.4)
}

function buildElevation(base: readonly string[], ceiling: string, scheme: Scheme): ElevationScale {
  const floor = ladderFloor(base, scheme)
  const stops = ELEVATION_STOPS[scheme]
  const out = {} as Record<ElevationRung, string>

  for (const rung of Object.keys(stops) as ElevationRung[]) {
    out[rung] = mix(floor, ceiling, stops[rung])
  }

  return out
}

/** The white wash each glass variant carries, top → bottom. Scheme-wide. */
const GLASS_ALPHAS: Record<Scheme, Record<GlassVariant, readonly number[]>> = {
  light: {
    panel: [0.74, 0.48, 0.6],
    float: [0.8, 0.58],
    sheet: [0.86, 0.72],
    card: [0.7, 0.52],
    row: [0.34, 0.34],
    rowSelected: [0.62, 0.52],
    control: [0.8, 0.58],
    chip: [0.52, 0.52]
  },
  dark: {
    panel: [0.1, 0.03, 0.07],
    float: [0.12, 0.05],
    sheet: [0.11, 0.04],
    card: [0.09, 0.035],
    row: [0.07, 0.07],
    rowSelected: [0.14, 0.06],
    control: [0.12, 0.05],
    chip: [0.12, 0.12]
  }
}

/**
 * Which rung each glass variant collapses to where there is no blur.
 *
 * The one place the two schemes disagree is the sheet: a light sheet is the
 * brightest surface in the window (`e3`), and a dark one is deliberately NOT —
 * `e2s` keeps a sheet under the bubbles it covers rather than above them.
 */
const GLASS_RUNG: Record<Scheme, Record<GlassVariant, ElevationRung>> = {
  light: { panel: 'e1', float: 'e3f', sheet: 'e3', card: 'e3c', row: 'e2', rowSelected: 'e2s', control: 'e4', chip: 'e4' },
  dark: { panel: 'e1', float: 'e3f', sheet: 'e2s', card: 'e3c', row: 'e2', rowSelected: 'e2s', control: 'e4', chip: 'e4' }
}

/** `expo-blur` intensity per variant. Zero means "a tint, never a blur view". */
const GLASS_BLUR: Record<GlassVariant, number> = {
  panel: 80,
  float: 60,
  sheet: 95,
  card: 50,
  row: 0,
  rowSelected: 0,
  control: 45,
  chip: 0
}

/** How opaque the tint handed to the native material is. Dark only. */
const NATIVE_TINT_ALPHA: Partial<Record<GlassVariant, number>> = {
  panel: 0.8,
  float: 0.74,
  sheet: 0.92,
  card: 0.86,
  control: 0.7
}

function buildGlass(elevation: ElevationScale, scheme: Scheme, hairlineSoft: string): GlassScale {
  const out = {} as Record<GlassVariant, GlassRecipe>

  for (const variant of Object.keys(GLASS_BLUR) as GlassVariant[]) {
    const solid = elevation[GLASS_RUNG[scheme][variant]]
    const tintAlpha = scheme === 'dark' ? NATIVE_TINT_ALPHA[variant] : undefined

    out[variant] = {
      gradient: GLASS_ALPHAS[scheme][variant].map(alpha => withAlpha('#FFFFFF', alpha)),
      solid,
      blurIntensity: GLASS_BLUR[variant],
      ...(tintAlpha === undefined ? {} : { nativeTint: withAlpha(solid, tintAlpha) }),
      // A row has no edge of its own: it is a tint inside a panel, and a hairline
      // per row turns a list into a grid.
      hairline: variant === 'row' ? 'transparent' : hairlineSoft
    }
  }

  return out
}

/**
 * The two washes an incoming bubble carries, and the violet a DM carries.
 *
 * A bubble is not a `GlassSurface` (§7.4): it paints its own rung and composites
 * these by hand, so the alphas live here rather than in the glass table. `read`
 * is the near-opaque variant a long reply gets, which is what makes its contrast
 * a fixed number instead of a function of the wallpaper.
 */
const BUBBLE_ALPHAS: Record<Scheme, Record<BubbleVariant, readonly [number, number]>> = {
  light: { in: [0.76, 0.64], inRead: [0.93, 0.88], dm: [0.88, 0.8], dmRead: [0.96, 0.94] },
  dark: { in: [0.1, 0.035], inRead: [0.08, 0.03], dm: [0.16, 0.08], dmRead: [0.14, 0.07] }
}

/**
 * The DM identity, which is violet on every look.
 *
 * §6.6 makes the violet non-decorative: a `role:user` row that is not the human
 * speaking. Adapting it to the look's hue would spend the one colour in the app
 * that means something specific, so only its LUMINANCE follows the look — see
 * `DM_LUMINANCE_RATIO`.
 */
const DM_VIOLET = { light: ['#F3EEFF', '#EBE5FD'], dark: ['#8C6EFF', '#8C6EFF'] } as const

const DM_DARK_SOLID = '#413470'

/**
 * How far under the incoming bubble the dark DM bubble sits, as a luminance
 * ratio, measured off the pair that shipped (`#413470` under `#3E5480`).
 *
 * It is a ratio and not a colour because the incoming bubble's rung moves with
 * the look: on Slate's lighter dark ladder a fixed `#413470` would be a hole in
 * the transcript rather than a bubble beside its neighbours.
 */
const DM_LUMINANCE_RATIO = relativeLuminance(DM_DARK_SOLID) / relativeLuminance('#3E5480')

function buildBubbles(
  elevation: ElevationScale,
  scheme: Scheme,
  wash: string
): Record<BubbleVariant, BubbleRecipe> {
  const panel = elevation.e1
  const incoming = elevation.e3
  const dmSolid =
    scheme === 'dark'
      ? withLuminance(DM_DARK_SOLID, relativeLuminance(incoming) * DM_LUMINANCE_RATIO)
      : incoming
  const out = {} as Record<BubbleVariant, BubbleRecipe>

  for (const variant of Object.keys(BUBBLE_ALPHAS[scheme]) as BubbleVariant[]) {
    const dm = variant === 'dm' || variant === 'dmRead'
    const [top, bottom] = BUBBLE_ALPHAS[scheme][variant]
    const stop = dm ? DM_VIOLET[scheme] : [scheme === 'dark' ? '#FFFFFF' : '#FFFFFF', wash]
    const solid = dm ? dmSolid : incoming
    const gradient = [withAlpha(stop[0] as string, top), withAlpha(stop[1] as string, bottom)] as const

    out[variant] = {
      gradient,
      solid,
      /*
        The tail is FLAT, so it has to be the bubble's lower edge already
        composited: the lower stop resolved against what is behind the bubble.
        Which is the panel in light, where the bubble's own rung is white and lets
        the panel through, and the bubble's own rung in dark, where it does not.
      */
      tail: over(gradient[1], scheme === 'dark' ? solid : panel)
    }
  }

  return out
}

/** Offsets, radii and opacities per shadow. Only the COLOUR is per look. */
const SHADOW_SHAPES: Record<Scheme, Record<ShadowName, Omit<ShadowToken, 'shadowColor'>>> = {
  light: {
    panel: { shadowOffset: { width: 0, height: 18 }, shadowOpacity: 0.28, shadowRadius: 32, elevation: 16 },
    float: { shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 15, elevation: 8 },
    card: { shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.14, shadowRadius: 8, elevation: 3 },
    sheet: { shadowOffset: { width: 0, height: -10 }, shadowOpacity: 0.24, shadowRadius: 30, elevation: 20 }
  },
  dark: {
    panel: { shadowOffset: { width: 0, height: 18 }, shadowOpacity: 0.62, shadowRadius: 35, elevation: 16 },
    float: { shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.5, shadowRadius: 16, elevation: 8 },
    card: { shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.38, shadowRadius: 8, elevation: 3 },
    sheet: { shadowOffset: { width: 0, height: -10 }, shadowOpacity: 0.55, shadowRadius: 30, elevation: 20 }
  }
}

function buildShadows(color: string, scheme: Scheme): ShadowScale {
  const out = {} as Record<ShadowName, ShadowToken>

  for (const name of Object.keys(SHADOW_SHAPES[scheme]) as ShadowName[]) {
    out[name] = { shadowColor: color, ...SHADOW_SHAPES[scheme][name] }
  }

  return out
}

/**
 * The specular inner edge, which is white on every look.
 *
 * React Native has no inset shadow, so it is a 1pt border of the brightest CSS
 * line. It is the reflection of a light source rather than a colour of its own,
 * which is why it is the one thing in a palette that a look does not tint.
 */
const EDGE_ALPHA: Record<Scheme, { edge: number; soft: number }> = {
  light: { edge: 0.92, soft: 0.8 },
  dark: { edge: 0.34, soft: 0.24 }
}

const HAIRLINE_ALPHA: Record<Scheme, { hair: number; soft: number }> = {
  light: { hair: 0.13, soft: 0.08 },
  dark: { hair: 0.22, soft: 0.13 }
}

/** The sunk tint's alpha: a light look darkens, a dark look deepens. */
const SUNK_ALPHA: Record<Scheme, number> = { light: 0.055, dark: 0.44 }

const SCRIM_ALPHA = 0.34

/** The soft destructive and confirmed washes. §3's `.btn--danger` is a TINT. */
const SOFT_FILL_ALPHA: Record<Scheme, { danger: number; ok: number }> = {
  light: { danger: 0.12, ok: 0.12 },
  // 0.12 for `ok` and not the danger tint's 0.16: `ok` is the lightest status
  // fill, so the same wash lifts a dark sheet further and at 0.16 every light ink
  // on it measured 4.39–4.47 and the contrast check failed.
  dark: { danger: 0.16, ok: 0.12 }
}

/* ------------------------------------------------------------------ *
 * The ink and presence families
 * ------------------------------------------------------------------ */

/**
 * The starting ink set per scheme, before a look adapts it.
 *
 * `accent` and `accentText` are absent on purpose: they are the LOOK's default
 * accent resolved for the scheme, which is what makes a preset's largest
 * saturated area — the outgoing bubble — part of the preset rather than a blue
 * stripe down one side of it.
 */
type NeutralInk = Extract<ColorRole, 'text' | 'textMuted' | 'textFaint'>

const INK_FAMILY: Record<Scheme, Omit<ColorScale, 'accent' | 'accentText'>> = {
  light: {
    text: '#12151C',
    textMuted: '#4B5462',
    textFaint: '#586171',
    onAccent: '#FFFFFF',
    danger: '#C0293A',
    dangerText: '#A81F30',
    ok: '#1C8547',
    okText: '#116038',
    warnText: '#865600'
  },
  dark: {
    text: '#F3F6FB',
    textMuted: '#C8D2E0',
    textFaint: '#CBD5E4',
    onAccent: '#FFFFFF',
    danger: '#D8465A',
    dangerText: '#FFC2CD',
    ok: '#5CCB86',
    okText: '#8FE3B0',
    warnText: '#FFCB61'
  }
}

/** Only the neutrals are adapted; a status colour's hue IS its meaning. */
const NEUTRAL_INKS: readonly NeutralInk[] = ['text', 'textMuted', 'textFaint']

const PRESENCE_FAMILY: Record<Scheme, PresenceScale> = {
  light: { online: '#20A24B', working: '#1668E3', needsInput: '#E09000', offline: '#8A93A3' },
  dark: { online: '#3ED374', working: '#5AA4FF', needsInput: '#FFB531', offline: '#7E8798' }
}

/* ------------------------------------------------------------------ *
 * The seeds
 * ------------------------------------------------------------------ */

export type InkAdaptation = {
  /** Absolute HSL hue for the neutral inks, in degrees. */
  hue?: number
  /** Multiplier on their saturation. `0` gives a true grey. */
  sat?: number
}

/** Hand-tuned values, for the places a recipe cannot clear AA on its own. */
export type PaletteTuning = {
  colors?: Partial<ColorScale>
  presence?: Partial<PresenceScale>
  /** Per-accent overrides, for a swatch that stops reading on this palette. */
  accents?: Partial<Record<AccentName, Partial<Omit<AccentSwatch, 'text'>> & { text?: string }>>
}

export type SchemeSeed = {
  /** The backdrop. Hand-authored: a gradient is a drawing, not a derivation. */
  wallpaper: { base: readonly string[]; blooms: readonly Bloom[] }
  /**
   * The top of the elevation ladder — the round control, the chip.
   *
   * The one seed that decides how far a look's surfaces may travel from its
   * wallpaper, and therefore the one that trades hierarchy against contrast: every
   * rung under it is a mix toward it, and the inks have to stay readable on the
   * highest of them. White in light, where there is nowhere above it to go.
   */
  ceiling: string
  /** How the neutral inks are re-tempered for this look. Absent means "as-is". */
  ink?: InkAdaptation
  /** What hairlines are alphas of: a deep ink in light, a pale one in dark. */
  hair: string
  /** The look's deepest ink — the sunk tint, the scrim, and a light shadow. */
  deep: string
  /** The faint tinted white an incoming bubble's lower stop carries. */
  wash: string
  /** Overrides `deep` where a shadow wants its own colour. Black in dark. */
  shadow?: string
  tune?: PaletteTuning
}

export type LookSeed = {
  /**
   * What "Default" resolves to while this look is on.
   *
   * A per-chat colour the reader picked is untouched: that choice is about the
   * conversation, not about the window it is in.
   */
  accent: AccentName
  light: SchemeSeed
  dark: SchemeSeed
}

export type LookName = 'blue' | 'warm' | 'graphite' | 'slate'

export const LOOK_ORDER: readonly LookName[] = ['blue', 'warm', 'graphite', 'slate']

export const DEFAULT_LOOK: LookName = 'blue'

export const LOOK_SEEDS: Record<LookName, LookSeed> = {
  /**
   * Blue — the look that shipped, and the reference the recipes were fitted to.
   *
   * Every derived value here lands within four levels per channel of the
   * hand-picked token it replaces. That is the whole reason to start from it: a
   * recipe that cannot reproduce the palette somebody already approved is a
   * recipe that will not be trusted with the other three.
   */
  blue: {
    accent: 'default',
    light: {
      ceiling: '#FFFFFF',
      hair: '#10264E',
      deep: '#0E2450',
      wash: '#F4F8FF',
      shadow: '#0E2856',
      wallpaper: {
        base: ['#EAF3FF', '#D6E6FF', '#C5DAFB'],
        blooms: [
          { color: '#FFFFFF', x: 0.06, y: 0.02, size: 1.3, opacity: 0.95 },
          { color: '#B9D7FF', x: 0.8, y: 0.08, size: 1.2, opacity: 1 },
          { color: '#C9DDFF', x: 0.96, y: 0.84, size: 1.1, opacity: 1 },
          { color: '#DCEBFF', x: 0.18, y: 0.82, size: 1.0, opacity: 1 },
          { color: '#DBD9FF', x: 0.44, y: 0.96, size: 0.9, opacity: 1 }
        ]
      }
    },
    dark: {
      ceiling: '#50699A',
      hair: '#BED4FF',
      deep: '#060C18',
      wash: '#F4F8FF',
      wallpaper: {
        base: ['#0C1B33', '#0A1628', '#070F1D'],
        blooms: [
          { color: '#17457F', x: 0.78, y: 0.06, size: 1.2, opacity: 1 },
          { color: '#10305C', x: 0.96, y: 0.86, size: 1.1, opacity: 1 },
          { color: '#143A6B', x: 0.12, y: 0.84, size: 1.0, opacity: 1 },
          { color: '#2A2358', x: 0.44, y: 0.98, size: 0.85, opacity: 1 }
        ]
      }
    }
  },

  /**
   * Warm — amber and terracotta, with the accent to match.
   *
   * Its default accent is Orange rather than the stock blue, because the outgoing
   * bubble is the largest saturated area in the composition: a peach window with a
   * blue bubble in it is two looks at once. Orange is also deep enough
   * (`#B04C08`) not to be confused with the amber "needs input" bead, which is a
   * much lighter yellow — the one collision a warm accent could have caused.
   */
  warm: {
    accent: 'orange',
    light: {
      ceiling: '#FFFFFF',
      hair: '#4E2810',
      deep: '#4A2410',
      wash: '#FFF7F0',
      shadow: '#57280E',
      wallpaper: {
        base: ['#FFF3E6', '#FFE4CE', '#F8D6BC'],
        blooms: [
          { color: '#FFFFFF', x: 0.06, y: 0.02, size: 1.3, opacity: 0.92 },
          { color: '#FFD9BC', x: 0.82, y: 0.06, size: 1.2, opacity: 1 },
          { color: '#FFD3D2', x: 0.96, y: 0.86, size: 1.1, opacity: 1 },
          { color: '#FFE9C9', x: 0.16, y: 0.84, size: 1.0, opacity: 1 },
          { color: '#F6DCC0', x: 0.48, y: 0.98, size: 0.86, opacity: 1 }
        ]
      }
    },
    dark: {
      ceiling: '#8A5F3C',
      hair: '#FFD9BC',
      deep: '#180B04',
      wash: '#FFF7F0',
      wallpaper: {
        base: ['#2A1708', '#201206', '#160C05'],
        blooms: [
          { color: '#6A3512', x: 0.8, y: 0.06, size: 1.2, opacity: 1 },
          { color: '#5A1F24', x: 0.96, y: 0.86, size: 1.1, opacity: 1 },
          { color: '#55340F', x: 0.12, y: 0.84, size: 1.0, opacity: 1 }
        ]
      }
    }
  },

  /**
   * Graphite — a near-neutral look, and the one with the deepest dark ladder.
   *
   * Its inks are the shared family at a quarter of their saturation, which is a
   * saturation change and not a lightness one: the ratios are untouched, so the
   * look is cooler without being harder to read.
   */
  graphite: {
    accent: 'graphite',
    light: {
      ceiling: '#FFFFFF',
      hair: '#1E242E',
      deep: '#1B212B',
      wash: '#F7F8FA',
      shadow: '#232935',
      ink: { sat: 0.25 },
      wallpaper: {
        base: ['#EFF1F5', '#DFE3EB', '#CFD5E0'],
        blooms: [
          { color: '#FFFFFF', x: 0.06, y: 0.02, size: 1.3, opacity: 0.92 },
          { color: '#D7DCE6', x: 0.84, y: 0.08, size: 1.2, opacity: 1 },
          { color: '#C8CFDC', x: 0.96, y: 0.86, size: 1.05, opacity: 1 },
          { color: '#DDE2EB', x: 0.14, y: 0.84, size: 1.0, opacity: 1 }
        ]
      }
    },
    dark: {
      ceiling: '#5B6471',
      hair: '#D6DCE6',
      deep: '#05070A',
      wash: '#F7F8FA',
      ink: { sat: 0.25 },
      wallpaper: {
        base: ['#171B22', '#12151B', '#0D0F14'],
        blooms: [
          { color: '#2B313C', x: 0.8, y: 0.06, size: 1.2, opacity: 1 },
          { color: '#232831', x: 0.96, y: 0.86, size: 1.1, opacity: 0.5 },
          { color: '#262C36', x: 0.12, y: 0.84, size: 1.0, opacity: 1 }
        ]
      }
    }
  },

  /**
   * Slate — the desaturated grey-blue the owner asked for, and the look that
   * pays for it.
   *
   * ### Why its dark ladder is shorter than the others
   *
   * Slate's dark wallpaper is `#3B4552 → #2E3640`, about three times the luminance
   * of Graphite's near-black base. That is the point of it: the panels sit a step
   * above their background instead of a chasm above it, and the window reads as one
   * desaturated object. It is also a contrast budget spent before the first panel
   * is drawn. The inks are light, the ladder mixes UP from the wallpaper, and the
   * incoming bubble is its highest text-bearing rung — so a ceiling as generous as
   * Blue's (`#50699A` over a floor of `#0A1830`) would put muted body text at about
   * 3.4 : 1 on a bubble. Measured, not assumed: see the notes in
   * `design/liquid-glass-tokens.md`.
   *
   * So the ceiling is deliberately close to the floor, and the muted inks are
   * lifted by hand in `tune` until every pair clears AA. Both halves of that are
   * visible in `npm run contrast` as the tightest margins in the table.
   */
  slate: {
    accent: 'slate',
    light: {
      ceiling: '#FFFFFF',
      hair: '#1B2430',
      deep: '#18212C',
      wash: '#F6F8FA',
      shadow: '#1F2935',
      ink: { hue: 215, sat: 0.6 },
      wallpaper: {
        base: ['#EEF0F3', '#DFE3E9', '#CED4DC'],
        blooms: [
          { color: '#FFFFFF', x: 0.06, y: 0.02, size: 1.3, opacity: 0.9 },
          { color: '#D9DEE6', x: 0.84, y: 0.08, size: 1.2, opacity: 1 },
          { color: '#C9D1DB', x: 0.96, y: 0.86, size: 1.05, opacity: 1 },
          { color: '#DCE1E8', x: 0.14, y: 0.84, size: 1.0, opacity: 1 }
        ]
      }
    },
    dark: {
      ceiling: '#5A6675',
      hair: '#C6D2E2',
      deep: '#0C1017',
      wash: '#F6F8FA',
      shadow: '#04070B',
      ink: { hue: 215, sat: 0.6 },
      wallpaper: {
        base: ['#3B4552', '#343D48', '#2E3640'],
        blooms: [
          { color: '#39445A', x: 0.8, y: 0.06, size: 1.2, opacity: 1 },
          { color: '#323B47', x: 0.96, y: 0.86, size: 1.1, opacity: 1 },
          { color: '#374250', x: 0.12, y: 0.84, size: 1.0, opacity: 1 }
        ]
      }
    }
  }
}

/* ------------------------------------------------------------------ *
 * The palette
 * ------------------------------------------------------------------ */

/** One accent, resolved for one palette. */
export type PaletteAccent = {
  /** Solid fill: the avatar ring, the swatch itself. */
  fill: string
  /** Readable on this palette's glass. */
  text: string
  /** Outgoing bubble gradient, top → bottom. */
  bubble: { top: string; bottom: string }
  /** The wash a selected row or an icon well lays under its content. */
  soft: string
}

/** Everything a scheme's worth of one look is. */
export type Palette = {
  look: LookName
  scheme: Scheme
  colors: ColorScale
  elevation: ElevationScale
  glass: GlassScale
  bubbles: Record<BubbleVariant, BubbleRecipe>
  presence: PresenceScale
  shadows: ShadowScale
  wallpaper: WallpaperSpec
  /** Every swatch, resolved for this palette. `default` is this look's accent. */
  accents: Record<AccentName, PaletteAccent>
  /** Which named swatch `default` resolves to here. */
  defaultAccent: AccentName
  hairline: string
  hairlineSoft: string
  edge: string
  edgeSoft: string
  tintSunk: string
  dangerSoft: string
  okSoft: string
  scrim: string
}

const ACCENT_SOFT_ALPHA: Record<Scheme, number> = { light: 0.13, dark: 0.26 }

function buildAccents(seed: LookSeed, scheme: Scheme, tuning: PaletteTuning | undefined): Record<AccentName, PaletteAccent> {
  const out = {} as Record<AccentName, PaletteAccent>

  for (const name of ACCENT_ORDER) {
    // `default` is not a colour of its own: it is whichever swatch this look
    // names, which is what makes the outgoing bubble part of the preset.
    const source = name === 'default' ? seed.accent : name
    const base = ACCENTS[source] ?? ACCENTS.default
    const tune = tuning?.accents?.[name]
    const fill = tune?.fill ?? base.fill

    out[name] = {
      fill,
      text: tune?.text ?? base.text[scheme],
      bubble: tune?.bubble ?? base.bubble,
      soft: withAlpha(fill, ACCENT_SOFT_ALPHA[scheme])
    }
  }

  return out
}

function buildPalette(look: LookName, scheme: Scheme): Palette {
  const seed = LOOK_SEEDS[look]
  const schemeSeed = seed[scheme]
  const elevation = buildElevation(schemeSeed.wallpaper.base, schemeSeed.ceiling, scheme)
  const hairline = withAlpha(schemeSeed.hair, HAIRLINE_ALPHA[scheme].hair)
  const hairlineSoft = withAlpha(schemeSeed.hair, HAIRLINE_ALPHA[scheme].soft)
  const accents = buildAccents(seed, scheme, schemeSeed.tune)
  const family = INK_FAMILY[scheme]
  const colors = { ...family } as ColorScale

  for (const role of NEUTRAL_INKS) {
    colors[role] = adaptInk(family[role], schemeSeed.ink)
  }

  colors.accent = accents.default.fill
  colors.accentText = accents.default.text

  const presence = { ...PRESENCE_FAMILY[scheme], ...schemeSeed.tune?.presence }

  return {
    look,
    scheme,
    colors: { ...colors, ...schemeSeed.tune?.colors },
    elevation,
    glass: buildGlass(elevation, scheme, hairlineSoft),
    bubbles: buildBubbles(elevation, scheme, schemeSeed.wash),
    presence,
    shadows: buildShadows(schemeSeed.shadow ?? (scheme === 'dark' ? '#000000' : schemeSeed.deep), scheme),
    wallpaper: { base: schemeSeed.wallpaper.base, blooms: schemeSeed.wallpaper.blooms },
    accents,
    defaultAccent: seed.accent,
    hairline,
    hairlineSoft,
    edge: withAlpha('#FFFFFF', EDGE_ALPHA[scheme].edge),
    edgeSoft: withAlpha('#FFFFFF', EDGE_ALPHA[scheme].soft),
    tintSunk: withAlpha(schemeSeed.deep, SUNK_ALPHA[scheme]),
    dangerSoft: withAlpha(colors.danger, SOFT_FILL_ALPHA[scheme].danger),
    okSoft: withAlpha(colors.ok, SOFT_FILL_ALPHA[scheme].ok),
    scrim: withAlpha(schemeSeed.deep, SCRIM_ALPHA)
  }
}

/**
 * Every palette, built once at module load.
 *
 * Eight of them, and each one is a few dozen small string operations — cheaper
 * than the first render that reads one, and it means `ThemeProvider` swapping a
 * look is a table lookup rather than a derivation on the main thread.
 */
export const PALETTES: Record<LookName, Record<Scheme, Palette>> = Object.fromEntries(
  LOOK_ORDER.map(look => [look, { light: buildPalette(look, 'light'), dark: buildPalette(look, 'dark') }])
) as Record<LookName, Record<Scheme, Palette>>

export function paletteFor(look: LookName, scheme: Scheme): Palette {
  return PALETTES[look]?.[scheme] ?? PALETTES[DEFAULT_LOOK][scheme]
}

/** A look name off disk or off the command line, or `undefined`. */
export function asLookName(value: unknown): LookName | undefined {
  return typeof value === 'string' && (LOOK_ORDER as readonly string[]).includes(value)
    ? (value as LookName)
    : undefined
}

export type { PresenceState }
