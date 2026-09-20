/**
 * Contrast on the COMPOSITED surface, as a check rather than as a paragraph.
 *
 * A glass surface is never the colour of a token: it is an alpha gradient over a
 * rung of the elevation ladder, or over a blurred wallpaper, and the ink sits on
 * whatever that composites to. So measuring a token against a token proves
 * nothing, and the previous rounds' numbers lived in a scratchpad script and a
 * table in docs/platform-notes.md that nothing kept honest.
 *
 * Everything here is READ FROM `apps/hermie/src/ui/looks.ts`. That is the whole
 * point: a copy of the palette in a checker is a second palette, and the first
 * thing a second palette does is disagree.
 *
 *   npm run contrast            # the table
 *   npm run contrast:check      # fails under the thresholds below
 *
 * The thresholds are WCAG AA: 4.5 : 1 for anything that has to be read as text,
 * 3 : 1 for a mark that only has to be seen — a status dot, a hairline that
 * carries meaning. Which ink is which is `TEXT_ROLES` below, and a role that is
 * used as ink has to be in it.
 *
 * ## Every preset, both schemes, and why the table is GENERATED
 *
 * Since colour presets landed there are eight palettes rather than two, and each
 * one has its own ladder, its own glass and its own inks. Hand-listing the pairs
 * would mean forty surfaces named in this file, and a ninth palette would be
 * green on a check that never looked at it. So the loop is over
 * `PALETTES` — add a preset in `looks.ts` and it is measured on the next run,
 * whether or not anybody remembered this script.
 *
 * The accent swatches are in the table for the same reason. A swatch's fill and
 * its bubble gradient do not depend on the palette, but the INK form of it does:
 * `accents[name].text` sits on that palette's panel and on its incoming bubble,
 * and a light-ish dark preset is exactly where a light accent ink stops reading.
 */
import { PALETTES, type Palette } from '../apps/hermie/src/ui/looks'
import {
  ACCENT_ORDER,
  SCHEMES,
  type BubbleVariant,
  type ColorRole,
  type GlassVariant,
  type Scheme
} from '../apps/hermie/src/ui/tokens'

type Rgb = [number, number, number]

const AA_TEXT = 4.5
const AA_MARK = 3

/**
 * Inks that carry words. `ok` is NOT here: it is the status DOT's fill, and the
 * readable variant beside it is `okText` — the same split `danger` has had all
 * along, and the one §1.1 was missing.
 */
const TEXT_ROLES: readonly ColorRole[] = [
  'text',
  'textMuted',
  'textFaint',
  'accentText',
  'dangerText',
  'okText',
  'warnText'
]

/**
 * Inks that only have to be SEEN: today that is the cron status dot's fill.
 *
 * `accent` and `danger` are deliberately absent. They are FILLS — a button, a
 * badge — and what has to be readable on one is `onAccent`, which is checked
 * against the accent gradient at the bottom of this file. Measuring a fill
 * against the surface it sits on answers a question nobody asked; where either
 * is used as INK the readable variant to reach for is `accentText` / `dangerText`.
 */
const MARK_ROLES: readonly ColorRole[] = ['ok']

function parse(color: string): { rgb: Rgb; alpha: number } {
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/u.exec(color)

  if (rgba) {
    return {
      rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])],
      alpha: rgba[4] === undefined ? 1 : Number(rgba[4])
    }
  }

  const hex = color.replace('#', '')
  const full = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex

  return { rgb: [0, 2, 4].map(at => parseInt(full.slice(at, at + 2), 16)) as Rgb, alpha: 1 }
}

function over(top: string, bottom: Rgb): Rgb {
  const { rgb, alpha } = parse(top)

  return rgb.map((channel, at) => channel * alpha + bottom[at] * (1 - alpha)) as Rgb
}

function channelLuminance(channel: number): number {
  const scaled = channel / 255

  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
}

function luminance([red, green, blue]: Rgb): number {
  return 0.2126 * channelLuminance(red) + 0.7152 * channelLuminance(green) + 0.0722 * channelLuminance(blue)
}

function contrast(ink: string, background: Rgb): number {
  const [lighter, darker] = [luminance(parse(ink).rgb), luminance(background)].sort((a, b) => b - a) as [number, number]

  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100
}

/**
 * The worst point of this palette's wallpaper: the darkest bloom in light, the
 * BRIGHTEST in dark.
 *
 * Not the base colour. A wallpaper is a base plus coloured blooms, and a panel
 * can land on any of them — so the number that has to clear AA is the one over
 * the bloom that hurts most, not the average.
 *
 * One wallpaper per palette now, rather than the worst of four: a preset's inks
 * are only ever seen over that preset's own wallpaper, and measuring Blue's ink
 * against Slate's backdrop was a pair that cannot happen.
 */
function wallpaperExtreme(palette: Palette): Rgb {
  const spec = palette.wallpaper
  const candidates = [...spec.base, ...spec.blooms.map(bloom => bloom.color)].map(color => parse(color).rgb)
  const pick = candidates.sort((a, b) => luminance(b) - luminance(a))

  return (palette.scheme === 'dark' ? pick[0] : pick.at(-1)) as Rgb
}

interface Surface {
  name: string
  /** The composited background this surface's ink actually sits on. */
  background: Rgb
}

/** The least opaque stop is the one the wallpaper shows through most. */
const thinnest = (stops: readonly string[]) => [...stops].sort((a, b) => parse(a).alpha - parse(b).alpha)[0] as string

function surfaces(palette: Palette): Surface[] {
  const wallpaper = wallpaperExtreme(palette)
  const out: Surface[] = []

  for (const variant of ['panel', 'sheet', 'card', 'control'] as GlassVariant[]) {
    const recipe = palette.glass[variant]

    out.push({
      name: variant,
      // Blurred: the gradient over the wallpaper itself. That is the real case
      // on iOS and the harsher of the two; the opaque fallback is strictly
      // easier to read on, so it cannot be what fails.
      background: over(thinnest(recipe.gradient), wallpaper)
    })
  }

  for (const variant of ['in', 'inRead', 'dm', 'dmRead'] as BubbleVariant[]) {
    const recipe = palette.bubbles[variant]

    out.push({
      // A bubble is NOT glass (§7.4): it paints its own opaque rung and
      // composites the recipe onto that, so the wallpaper never reaches the ink.
      name: `bubble ${variant}`,
      background: over(thinnest(recipe.gradient), parse(recipe.solid).rgb)
    })
  }

  const panel = over(thinnest(palette.glass.panel.gradient), wallpaper)
  const sheet = over(thinnest(palette.glass.sheet.gradient), wallpaper)

  out.push({ name: 'sunk tint', background: over(palette.tintSunk, panel) })

  /**
   * The two soft fills, on the surface they are actually used on.
   *
   * A `Deny` button, a scheduler-down banner, a locked-answer chip: each is a
   * low-alpha wash over a SHEET, with `dangerText` / `okText` on it. That is a
   * composite nothing else in this table covers — the ink is measured against
   * the sheet, and the wash shifts the sheet toward the ink's own hue, which is
   * the direction that costs contrast.
   */
  out.push({ name: 'danger tint', background: over(palette.dangerSoft, sheet) })
  out.push({ name: 'ok tint', background: over(palette.okSoft, sheet) })

  return out
}

interface Row {
  look: string
  scheme: Scheme
  surface: string
  role: string
  ratio: number
  floor: number
}

function measure(palette: Palette): Row[] {
  const rows: Row[] = []

  for (const surface of surfaces(palette)) {
    for (const role of [...TEXT_ROLES, ...MARK_ROLES]) {
      rows.push({
        look: palette.look,
        scheme: palette.scheme,
        surface: surface.name,
        role,
        ratio: contrast(palette.colors[role], surface.background),
        floor: (TEXT_ROLES as readonly string[]).includes(role) ? AA_TEXT : AA_MARK
      })
    }
  }

  return rows
}

/**
 * Every accent, twice over.
 *
 * `onAccent` on the outgoing bubble's LIGHTER stop is the one place a fill's own
 * readability is the question: the bubble is the chat's accent, the body on it is
 * white, and the top stop is the harder of the two. And the accent AS INK — the
 * header accent, an in-chat link — is measured on this palette's panel and on its
 * incoming bubble, which is where a swatch stops reading on a preset whose
 * surfaces sit higher than Blue's.
 */
function accentRows(palette: Palette): Row[] {
  const wallpaper = wallpaperExtreme(palette)
  const panel = over(thinnest(palette.glass.panel.gradient), wallpaper)
  const bubble = over(thinnest(palette.bubbles.in.gradient), parse(palette.bubbles.in.solid).rgb)

  return ACCENT_ORDER.flatMap(name => {
    const swatch = palette.accents[name]

    return [
      {
        look: palette.look,
        scheme: palette.scheme,
        surface: 'accent bubble',
        role: `onAccent/${name}`,
        ratio: contrast(palette.colors.onAccent, parse(swatch.bubble.top).rgb),
        floor: AA_TEXT
      },
      {
        look: palette.look,
        scheme: palette.scheme,
        surface: 'panel',
        role: `accent/${name}`,
        ratio: contrast(swatch.text, panel),
        floor: AA_TEXT
      },
      {
        look: palette.look,
        scheme: palette.scheme,
        surface: 'bubble in',
        role: `accent/${name}`,
        ratio: contrast(swatch.text, bubble),
        floor: AA_TEXT
      }
    ]
  })
}

function main(): void {
  const check = process.argv.includes('--check')
  const rows: Row[] = []

  for (const look of Object.keys(PALETTES) as (keyof typeof PALETTES)[]) {
    for (const scheme of SCHEMES) {
      const palette = PALETTES[look][scheme]

      rows.push(...measure(palette), ...accentRows(palette))
    }
  }

  const failures = rows.filter(row => row.ratio < row.floor)

  if (!check) {
    for (const look of Object.keys(PALETTES)) {
      for (const scheme of SCHEMES) {
        const group = rows.filter(row => row.look === look && row.scheme === scheme)
        const tightest = [...group].sort((a, b) => a.ratio / a.floor - b.ratio / b.floor)[0] as Row

        process.stdout.write(`\n## ${look} / ${scheme}   (tightest: ${tightest.surface}/${tightest.role} at ${tightest.ratio})\n`)

        for (const row of group) {
          const mark = row.ratio < row.floor ? `   <-- below ${row.floor}` : ''

          process.stdout.write(`${`${row.surface}/${row.role}`.padEnd(30)}${String(row.ratio).padStart(7)} : 1${mark}\n`)
        }
      }
    }
  }

  if (!failures.length) {
    process.stdout.write(`\n${rows.length} pairs checked across ${Object.keys(PALETTES).length * 2} palettes, all at or above their floor.\n`)

    return
  }

  process.stderr.write(`\n${failures.length} pair(s) below the floor:\n`)

  for (const row of failures) {
    process.stderr.write(
      `  ${row.look} ${row.scheme} ${row.surface} / ${row.role}: ${row.ratio} : 1 (needs ${row.floor})\n`
    )
  }

  if (check) {
    process.exitCode = 1
  }
}

main()
