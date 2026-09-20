import { StatusBar } from 'expo-status-bar'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AccessibilityInfo, Appearance, useColorScheme } from 'react-native'

import { useSettingsStore } from '../store/settings'
import {
  DEFAULT_LOOK,
  paletteFor,
  type LookName,
  type Palette,
  type PaletteAccent
} from './looks'
import {
  motion,
  radii,
  space,
  type,
  type AccentName,
  type BubbleRecipe,
  type BubbleVariant,
  type ColorScale,
  type ElevationScale,
  type GlassScale,
  type PresenceScale,
  type Scheme,
  type ShadowScale,
  type WallpaperSpec
} from './tokens'

/**
 * An accent, resolved for the palette that is on.
 *
 * A name rather than only colours because the picker marks the current one, and
 * because `default` has to be able to say which swatch it landed on.
 */
export type ResolvedAccent = PaletteAccent & { name: AccentName }

export type Theme = {
  scheme: Scheme
  /** Which colour preset this scheme resolved to. */
  look: LookName
  colors: ColorScale
  elevation: ElevationScale
  glass: GlassScale
  /** Incoming bubbles: a hand-composited recipe, never a blur view per row. */
  bubbles: Record<BubbleVariant, BubbleRecipe>
  presence: PresenceScale
  shadows: ShadowScale
  wallpaper: WallpaperSpec
  space: typeof space
  radii: typeof radii
  type: typeof type
  motion: typeof motion
  hairline: string
  hairlineSoft: string
  edge: string
  edgeSoft: string
  tintSunk: string
  /** The soft destructive fill; `colors.dangerText` is the ink that goes on it. */
  dangerSoft: string
  /** Its counterpart, for a confirmed or locked state. `colors.okText` reads on it. */
  okSoft: string
  /** The dim an overlay panel or a sheet lays over what it covers. */
  scrim: string
  /**
   * VoiceOver's "Reduce Transparency". Every glass surface swaps for its solid
   * tint and keeps the identical token set.
   */
  reduceTransparency: boolean
  /** "Reduce Motion". Durations collapse and the amber pulse goes static. */
  reduceMotion: boolean
  /** Resolve a chat's accent for this palette. `undefined` means Default. */
  accent: (name?: AccentName) => ResolvedAccent
}

function buildTheme(palette: Palette, reduceTransparency: boolean, reduceMotion: boolean): Theme {
  return {
    scheme: palette.scheme,
    look: palette.look,
    colors: palette.colors,
    elevation: palette.elevation,
    glass: palette.glass,
    bubbles: palette.bubbles,
    presence: palette.presence,
    shadows: palette.shadows,
    wallpaper: palette.wallpaper,
    space,
    radii,
    type,
    motion,
    hairline: palette.hairline,
    hairlineSoft: palette.hairlineSoft,
    edge: palette.edge,
    edgeSoft: palette.edgeSoft,
    tintSunk: palette.tintSunk,
    dangerSoft: palette.dangerSoft,
    okSoft: palette.okSoft,
    scrim: palette.scrim,
    reduceTransparency,
    reduceMotion,
    /*
      "Default" is the PRESET's accent, and every other swatch is itself.

      A preset is the one setting a reader picks that is meant to change the whole
      composition, and the outgoing bubble is the largest saturated area in it — so a
      desaturated preset under the stock blue bubble is a grey window with a blue
      stripe down one side, which is not the thing that was chosen. A chat whose
      colour the reader picked is untouched: that choice is about the conversation,
      not about the window it is in, and `name` arriving here at all is what says so.
    */
    accent: name => ({ name: name ?? 'default', ...palette.accents[name ?? 'default'] })
  }
}

const ThemeContext = createContext<Theme>(buildTheme(paletteFor(DEFAULT_LOOK, 'light'), false, false))

/**
 * Both accessibility flags, as one subscription each.
 *
 * They are read here rather than per surface: a list of forty rows must not open
 * forty native subscriptions, and both settings change so rarely that a context
 * re-render is the cheapest possible delivery.
 */
function useAccessibilityPreferences(): { reduceTransparency: boolean; reduceMotion: boolean } {
  const [reduceTransparency, setReduceTransparency] = useState(false)
  const [reduceMotion, setReduceMotion] = useState(false)

  useEffect(() => {
    let alive = true

    // Both getters reject on a platform that does not implement them, and a
    // missing accessibility setting is not a reason to fail to render.
    AccessibilityInfo.isReduceTransparencyEnabled?.()
      .then(value => {
        if (alive) {
          setReduceTransparency(Boolean(value))
        }
      })
      .catch(() => {})

    AccessibilityInfo.isReduceMotionEnabled?.()
      .then(value => {
        if (alive) {
          setReduceMotion(Boolean(value))
        }
      })
      .catch(() => {})

    const transparency = AccessibilityInfo.addEventListener('reduceTransparencyChanged', value =>
      setReduceTransparency(Boolean(value))
    )
    const reduced = AccessibilityInfo.addEventListener('reduceMotionChanged', value => setReduceMotion(Boolean(value)))

    return () => {
      alive = false
      transparency?.remove()
      reduced?.remove()
    }
  }, [])

  return { reduceTransparency, reduceMotion }
}

export interface ThemeProviderProps {
  children: ReactNode
  /**
   * Pin the scheme, whatever the system and the stored preference say.
   *
   * Development only (`--hermieTheme dark`). A simulator's appearance is
   * Simulator.app state and this machine has none, so without this the dark
   * theme could not be photographed at all — see docs/platform-notes.md.
   */
  forceScheme?: Scheme
  /**
   * Pin either look, for the same reason (`--hermieLook light=slate dark=graphite`).
   *
   * Per SCHEME rather than one value, because that is how the setting is stored:
   * pinning "slate" without saying which scheme it belongs to would have to guess,
   * and the guess is wrong exactly when a screenshot pass walks both.
   */
  forceLooks?: { light?: LookName; dark?: LookName }
}

export function ThemeProvider({ children, forceScheme, forceLooks }: ThemeProviderProps) {
  // `useColorScheme` follows the system appearance on every platform, a Mac
  // window included. The stored appearance overrides it when the user pinned
  // one, which is why the preference is read here rather than in Settings: the
  // theme is what every screen resolves through.
  const system = useColorScheme() === 'dark' ? 'dark' : 'light'
  const appearance = useSettingsStore(state => state.appearance)
  const lightLook = useSettingsStore(state => state.lightLook)
  const darkLook = useSettingsStore(state => state.darkLook)
  const loaded = useSettingsStore(state => state.loaded)
  const { reduceTransparency, reduceMotion } = useAccessibilityPreferences()

  useEffect(() => {
    // Hydrating here rather than further down the tree keeps the very first
    // paint from flashing the system scheme before the stored one arrives.
    if (!loaded) {
      void useSettingsStore.getState().hydrate()
    }
  }, [loaded])

  // `null` means "let the system decide", which is also what releases a pin.
  const pinned = forceScheme ?? (appearance === 'system' ? null : appearance)
  const scheme = pinned ?? system
  /*
    Two stored looks, one per scheme, and the scheme that won picks which is on.

    That is the whole of "a theme per type": a reader on System crosses from one
    palette to the other when the phone does, and there is no second setting to
    keep in step with the first.
  */
  const look = (scheme === 'dark' ? (forceLooks?.dark ?? darkLook) : (forceLooks?.light ?? lightLook)) ?? DEFAULT_LOOK

  /**
   * Tell UIKit which scheme won, because half the app is not ours to colour.
   *
   * The token set only reaches what JavaScript draws. A native material takes its
   * appearance from the window's trait collection, so with the theme pinned to
   * Light while macOS was in Dark, every glass panel on the Mac build rendered as
   * murky dark glass under light ink — `expo-glass-effect`'s `UIGlassEffect`
   * asked the window, and the window was still saying dark.
   *
   * `Appearance.setColorScheme` is the one lever React Native offers: it walks
   * `UIApplication.connectedScenes` and sets `overrideUserInterfaceStyle` on every
   * window in them (`RCTAppearance.mm`), which is the whole app — the root window,
   * a `Modal`'s presented controller, and any native view that reads the trait.
   * Passing `null` clears the override rather than pinning the current value, so
   * "System" really goes back to following the system.
   *
   * It lives here for the same reason the status bar does: this is the one
   * component that knows which of the pinned and the system scheme won.
   *
   * **The pin comes from the store, never from `useColorScheme()`.** Once the
   * override is in place UIKit reports the pinned scheme back as the system one,
   * so deriving the pin from what `useColorScheme()` says would be a loop with
   * nothing to break it. `system` is only ever READ when nothing is pinned, which
   * is exactly when no override is in place and the value is honest again.
   */
  useEffect(() => {
    Appearance.setColorScheme(pinned)
  }, [pinned])

  const theme = useMemo(
    () => buildTheme(paletteFor(look, scheme), reduceTransparency, reduceMotion),
    [look, scheme, reduceTransparency, reduceMotion]
  )

  // The status bar follows the PINNED appearance, not the system's, and it is
  // rendered here because this is the one component that knows which of the two
  // won and the one that sits above every screen, so the setting survives
  // navigation. Android needs it said out loud: the window starts with
  // `windowLightStatusBar` unset — white icons — and edge-to-edge makes the bar
  // transparent, so on a light wallpaper the clock, the battery and the signal
  // bars simply disappear. `style` is the INK, not the background, so a dark app
  // needs light icons. On a Mac there is no status bar to paint and the call is
  // inert.
  return (
    <ThemeContext.Provider value={theme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): Theme {
  return useContext(ThemeContext)
}
