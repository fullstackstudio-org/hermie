/**
 * HERM-69: the Settings submenu's exit, on the web target.
 *
 * `useSettingsPageTransition` only does anything on `Platform.OS === 'web'` —
 * see its own module doc for why iOS and Android are left to their native
 * push/pop transition. Every test here runs with `Platform.OS` forced to
 * `'web'` for that reason, and restores it afterwards so it cannot leak into
 * another file's suite.
 */
import { NavigationContainer, useNavigation } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { useEffect, useRef } from 'react'
import { Animated, Platform, Pressable } from 'react-native'

import { SettingsScreen } from '../src/features/settings'
import { useBotsStore } from '../src/store/bots'
import { useSettingsStore } from '../src/store/settings'
import { useSettingsPageTransition } from '../src/features/settings/navigation/useSettingsPageTransition'
import { renderScreen, waitForGone } from './support/render'

const mockEscapeListeners = new Set<() => void>()

jest.mock('../src/platform/keyboard-modifiers', () => ({
  isShiftDown: jest.fn(() => false),
  hasHardwareKeyboard: jest.fn(() => false),
  subscribeToEscape: (handler: () => void) => {
    mockEscapeListeners.add(handler)

    return () => mockEscapeListeners.delete(handler)
  }
}))

const mockGateway = {
  canRefresh: true,
  changeGateway: jest.fn(),
  config: { authMode: 'session_token', baseUrl: 'https://gateway.example.com', version: '1.2.3' },
  connection: null,
  forgetGateway: jest.fn(),
  gatewayId: 'g1',
  http: null,
  refreshRegistry: jest.fn(async () => undefined),
  registry: {
    activeGatewayId: 'g1',
    gateways: [
      {
        addedAt: 1,
        address: 'https://gateway.example.com',
        authKind: 'session_token' as const,
        id: 'g1',
        name: 'Home',
        signedInUser: 'Sam'
      }
    ]
  },
  removeGateway: jest.fn(),
  renameGateway: jest.fn(),
  signOut: jest.fn(),
  signOutOf: jest.fn(),
  status: 'ready',
  switchGateway: jest.fn()
}

jest.mock('../src/gateway', () => ({
  createGatewayConnection: () => ({
    http: { get: jest.fn(), post: jest.fn() },
    onStatus: () => () => undefined,
    start: jest.fn(),
    stop: jest.fn()
  }),
  hostOf: (url: string) => url.replace(/^https?:\/\//u, ''),
  useGateway: () => mockGateway
}))

const mockPush = {
  disable: jest.fn(async () => undefined),
  enable: jest.fn(async () => undefined),
  needsSystemSettings: false,
  openSystemSettings: jest.fn(async () => false),
  permission: jest.fn(async () => 'granted'),
  retry: jest.fn(async () => undefined)
}

jest.mock('../src/features/chats/ChatRuntime', () => ({ useChatRuntime: () => ({ push: mockPush }) }))

/**
 * How many times the Root screen's own component has been mounted — the
 * direct, environment-independent proof behind "the returning parent keeps
 * its restored scroll position" (HERM-70). Scroll position lives inside the
 * Root screen's own `ScrollView`; that survives a round trip through a pushed
 * page if, and only if, `SettingsRoot` itself is never unmounted along the
 * way. Counting real remounts is the honest way to prove that, rather than
 * querying for the screen while it is hidden underneath another one — this
 * test environment's `react-native-screens` stand-in does not keep a hidden
 * screen's subtree queryable the way the real native and web ones do, so that
 * query would tell this suite nothing either way.
 */
let rootMounts = 0

jest.mock('../src/features/settings/navigation/SettingsRoot', () => {
  const actual = jest.requireActual('../src/features/settings/navigation/SettingsRoot')
  const ReactActual = jest.requireActual('react')

  function CountedRoot(props: object) {
    ReactActual.useEffect(() => {
      rootMounts += 1
    }, [])

    return ReactActual.createElement(actual.SettingsRoot, props)
  }

  return { ...actual, SettingsRoot: CountedRoot }
})

const page = (name: string) => screen.getByTestId(`settings-page-${name}`)

const ORIGINAL_OS = Platform.OS

beforeEach(() => {
  Platform.OS = 'web'
  mockEscapeListeners.clear()
  rootMounts = 0
  useBotsStore.getState().reset()
  useSettingsStore.getState().reset()
})

afterEach(() => {
  Platform.OS = ORIGINAL_OS
})

/**
 * A minimal two-screen stack for exercising `useSettingsPageTransition` on
 * its own, without the whole Settings tree's route registry, gateway and
 * store dependencies — those are already proved reachable by the suites above
 * that open real Settings pages. `reduceMotion` is a plain prop here rather
 * than routed through `ThemeProvider`/`AccessibilityInfo` (a promise, and
 * racing it is a different, already-covered concern —
 * `reduce-motion-audit.test.tsx` owns that race): the hook takes
 * `reduceMotion` as a plain argument, and that argument is the one thing this
 * test needs to hold still.
 */
const HarnessStack = createNativeStackNavigator()

function HarnessLeaf({ reduceMotion }: { reduceMotion: boolean }) {
  const navigation = useNavigation()
  const { pointerEvents, style } = useSettingsPageTransition(true, 'slide', reduceMotion)

  return (
    <Animated.View pointerEvents={pointerEvents} style={[{ flex: 1 }, style]} testID="harness-leaf">
      <Pressable onPress={() => navigation.goBack()} testID="harness-back" />
    </Animated.View>
  )
}

/**
 * Mounts on Root, then pushes Leaf once — a genuine push, not a seeded reset.
 * `pushed` guards against firing twice: `navigation` from `useNavigation()` is
 * not guaranteed referentially stable across every re-render this harness
 * causes (going back re-renders this very screen), and a second `navigate`
 * would be a second push this test never asked for.
 */
function HarnessRoot() {
  const navigation = useNavigation()
  const pushed = useRef(false)

  useEffect(() => {
    if (pushed.current) {
      return
    }

    pushed.current = true
    navigation.navigate('Leaf' as never)
  }, [navigation])

  return <Animated.View testID="harness-root" />
}

function Harness({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <NavigationContainer>
      <HarnessStack.Navigator screenOptions={{ animation: 'none', headerShown: false }}>
        <HarnessStack.Screen name="Root" component={HarnessRoot} />
        <HarnessStack.Screen name="Leaf">{() => <HarnessLeaf reduceMotion={reduceMotion} />}</HarnessStack.Screen>
      </HarnessStack.Navigator>
    </NavigationContainer>
  )
}

describe('going back off a Settings category page (web)', () => {
  it('keeps the leaving page mounted while it slides out, and only removes it once the exit finishes', async () => {
    renderScreen(<SettingsScreen initialRoute="Appearance" />)

    await waitFor(() => expect(page('Appearance')).toBeTruthy())

    fireEvent.press(screen.getByTestId('page-back'))

    // The exit has been asked for but has not finished: the page that is
    // leaving is still the one on screen, not gone and not replaced.
    expect(page('Appearance')).toBeTruthy()
    expect(screen.queryByTestId('settings-page-Root')).toBeNull()

    await waitForGone(() => screen.queryByTestId('settings-page-Appearance'), 'the Appearance page')
    expect(page('Root')).toBeTruthy()
  })

  it('answers Escape the same way — held, then replayed once the slide finishes', async () => {
    renderScreen(<SettingsScreen initialRoute="Appearance" />)

    await waitFor(() => expect(page('Appearance')).toBeTruthy())

    act(() => {
      for (const listener of [...mockEscapeListeners]) {
        listener()
      }
    })

    expect(page('Appearance')).toBeTruthy()

    await waitForGone(() => screen.queryByTestId('settings-page-Appearance'), 'the Appearance page')
    expect(page('Root')).toBeTruthy()
  })

  it('does not pop two levels when back is pressed twice while the first exit is still running', async () => {
    // Three deep, so a double pop is distinguishable from a single one:
    // one back from Theme lands on Appearance, two would land on Root.
    renderScreen(<SettingsScreen initialRoute="Theme" />)

    await waitFor(() => expect(page('Theme')).toBeTruthy())

    const back = screen.getByTestId('page-back')

    fireEvent.press(back)
    fireEvent.press(back)

    await waitForGone(() => screen.queryByTestId('settings-page-Theme'), 'the Theme page')

    // Landed one level up, not two: Appearance is showing and Root never was.
    expect(page('Appearance')).toBeTruthy()
    expect(screen.queryByTestId('settings-page-Root')).toBeNull()
  })

  it('collapses to zero under Reduce Motion, the same way the arrival does', async () => {
    const timing = jest.spyOn(Animated, 'timing')

    renderScreen(<Harness reduceMotion />)

    await waitFor(() => expect(screen.getByTestId('harness-leaf')).toBeTruthy())

    fireEvent.press(screen.getByTestId('harness-back'))

    // A zero-duration animation still completes on a real frame rather than
    // being skipped (see `durationFor`'s own note on why), so this is a real
    // wait rather than one flushed act() — `waitForGone` polls until it has.
    await waitForGone(() => screen.queryByTestId('harness-leaf'), 'the harness leaf')

    expect(screen.getByTestId('harness-root')).toBeTruthy()

    const durations = timing.mock.calls.map(([, config]) => config.duration)

    expect(durations.length).toBeGreaterThan(0)
    expect(durations.every(duration => duration === 0)).toBe(true)

    timing.mockRestore()
  })

  it('never remounts the returning parent — the HERM-70 scroll-restore guarantee', async () => {
    renderScreen(<SettingsScreen initialRoute="Root" />)

    await waitFor(() => expect(page('Root')).toBeTruthy())
    expect(rootMounts).toBe(1)

    fireEvent.press(screen.getByTestId('settings-cat-Appearance'))
    await waitFor(() => expect(page('Appearance')).toBeTruthy())

    fireEvent.press(screen.getByTestId('page-back'))
    await waitForGone(() => screen.queryByTestId('settings-page-Appearance'), 'the Appearance page')
    expect(page('Root')).toBeTruthy()

    // The same mount throughout the whole round trip: a scroll offset held in
    // Root's own ScrollView was never at risk of being reset, because Root
    // was never taken apart to make room for the page pushed over it.
    expect(rootMounts).toBe(1)
  })
})
