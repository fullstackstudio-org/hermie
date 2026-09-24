/**
 * The push/pop slide for a Settings page, on the one platform that has no
 * native transition of its own to fall back on (HERM-69).
 *
 * ## Why only the web target
 *
 * `createNativeStackNavigator` already animates a push and its matching pop on
 * iOS and Android: the SAME native transition runs both ways, because it is
 * the operating system's own `UINavigationController`/Fragment transition
 * rather than anything this app drives. That is also what makes the iOS
 * edge-swipe work — it drives that exact transition interactively — and
 * nothing here should compete with it, so this hook does nothing at all on
 * native (`enabled` is `false`) and the existing `animation` screen option is
 * left to do what it already does.
 *
 * `react-native-web`'s screens fallback has no transition of its own: a
 * screen is either the one showing or `display: none`, swapped in the same
 * render the navigator's state changes. That is the whole of HERM-69 on the
 * web target — a Settings category page does not slide in, and going back is
 * exactly as instant — and this hook is what replaces it, with the same
 * `durationFor`/`easing` pair every other animated surface in this app uses,
 * collapsing to zero under Reduce Motion the same way `usePresence` does.
 *
 * ## The exit has to hold the pop, not chase it
 *
 * Once `react-native-screens` removes a popped route from the stack's state,
 * React unmounts it in the same commit — there is no "unmounting" left to
 * animate, only "already gone". So `beforeRemove` is used to hold the action
 * rather than let it run: the screen stays mounted and stays the one being
 * shown while it slides away, and the ORIGINAL action is replayed once the
 * slide finishes, whichever of the back button, Escape or Android's hardware
 * back dispatched it — all three call the same `navigation.goBack()`, so all
 * three are this one choke point.
 *
 * Only a `GO_BACK` is held. `SettingsStack` also resets the whole stack when
 * the reader picks a different category on the split layout, and that is a
 * jump between two unrelated stacks rather than a step back one page —
 * holding it here would put an unwanted slide on every category switch
 * instead of on the page this is for.
 *
 * `closing` is a ref checked synchronously inside the listener, which is the
 * whole of "a second back cannot pop two levels": a second `GO_BACK` for the
 * SAME page can only arrive while the first is still animating (the page has
 * not been removed yet), and it is answered with `preventDefault()` and
 * nothing else — the one action already queued is the only one that ever
 * reaches the navigator. `locked` turns off touches on the same frame, so a
 * row underneath a finger mid-exit cannot open a second page on top of the
 * one leaving.
 */
import { useNavigation } from '@react-navigation/native'
import { useEffect, useRef, useState } from 'react'
import { Animated, Platform, useWindowDimensions, type ViewStyle } from 'react-native'

import { durationFor, easing, NATIVE_DRIVER } from '../../../ui/motion'

/** `'fade'` inside a glass panel — see `SettingsStack`'s existing `inPanel` case. */
export type SettingsTransitionKind = 'slide' | 'fade'

export interface SettingsPageTransitionResult {
  /** `'none'` once the exit has been asked for — see the module note above. */
  pointerEvents: 'auto' | 'none'
  /** Spread onto the wrapping `Animated.View`, alongside `flex: 1`. */
  style: ViewStyle
}

const IDLE: SettingsPageTransitionResult = { pointerEvents: 'auto', style: {} }

/**
 * `hasBack` is `below !== undefined` from `useRouteBelow` — the bottom of a
 * stack neither arrives nor leaves, so it never animates.
 */
export function useSettingsPageTransition(
  hasBack: boolean,
  kind: SettingsTransitionKind,
  reduceMotion: boolean
): SettingsPageTransitionResult {
  const enabled = Platform.OS === 'web' && hasBack
  const navigation = useNavigation()
  const { width } = useWindowDimensions()
  const progress = useRef(new Animated.Value(enabled ? 0 : 1)).current
  const closing = useRef(false)
  const [locked, setLocked] = useState(false)

  // The arrival: an enabled page starts at 0 and animates up once, on the
  // mount that IS its push — see `usePresence`'s note on the same rule.
  useEffect(() => {
    if (!enabled) {
      return
    }

    const animation = Animated.timing(progress, {
      duration: durationFor('page', reduceMotion),
      easing: easing.enter,
      toValue: 1,
      useNativeDriver: NATIVE_DRIVER
    })

    animation.start()

    return () => animation.stop()
    // Intentionally mount-only: this is the page's ONE arrival, not something
    // to redo whenever `reduceMotion` happens to change while it sits open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!enabled) {
      return
    }

    return navigation.addListener('beforeRemove', event => {
      if (event.data.action.type !== 'GO_BACK') {
        // A stack reset (the split layout switching category) or anything
        // else that removes this route is not a reader stepping back — let
        // it happen exactly as it always has.
        return
      }

      if (closing.current) {
        event.preventDefault()

        return
      }

      event.preventDefault()
      closing.current = true
      setLocked(true)

      const action = event.data.action

      Animated.timing(progress, {
        duration: durationFor('page', reduceMotion),
        easing: easing.exit,
        toValue: 0,
        useNativeDriver: NATIVE_DRIVER
      }).start(({ finished }) => {
        if (finished) {
          navigation.dispatch(action)
        }
      })
    })
  }, [navigation, progress, reduceMotion, enabled])

  if (!enabled) {
    return IDLE
  }

  if (kind === 'fade') {
    return { pointerEvents: locked ? 'none' : 'auto', style: { opacity: progress } }
  }

  return {
    pointerEvents: locked ? 'none' : 'auto',
    style: {
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }) }]
    }
  }
}
