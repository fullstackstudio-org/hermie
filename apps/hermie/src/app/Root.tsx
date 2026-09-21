import { ActivityIndicator, View } from 'react-native'

import { ChatRuntimeProvider } from '../features/chats'
import { OnboardingNavigator } from '../features/onboarding'
import { ConnectionStateScreen, useConnectionNotice, useGateway } from '../gateway'
import { strings } from '../i18n/strings'
import { Screen, Text } from '../ui/primitives'
import { useTheme } from '../ui/theme'
import { Shell } from './Shell'

/**
 * What the app shows, decided by whether a gateway is configured, whether its
 * credentials are still there, and whether it can be used at all: the startup
 * read, the wizard, the app — and, in front of the app, the screen that
 * explains a gateway the connection has given up on.
 *
 * It lives apart from `App` so that this decision can be rendered on its own in
 * a test, without a query client, a navigator and a live chat runtime under it.
 */
export function Root() {
  const { phase, resumeConfig, resumeIntent, reload } = useGateway()

  if (phase === 'loading') {
    return <Booting />
  }

  if (phase === 'onboarding') {
    return (
      <OnboardingNavigator
        onComplete={reload}
        resumeConfig={resumeConfig}
        // Coming from "Change gateway" the stored gateway is still on disk, so
        // the wizard opens on the address step and closing it puts the app back
        // the way it was.
        {...(resumeIntent === 'address' ? { initialStep: 'address' as const, onCancel: reload } : {})}
      />
    )
  }

  return <Connected />
}

/**
 * The chat runtime sits inside the `connected` branch on purpose: it owns the
 * subscriptions to the live connection, and there is no connection to subscribe
 * to until the gateway is configured. It stays mounted behind the stopped
 * screen so that a gateway that comes back does not cost a rebuild of every
 * conversation.
 */
function Connected() {
  const notice = useConnectionNotice()

  return (
    <ChatRuntimeProvider>
      <View style={{ flex: 1 }}>{notice ? <ConnectionStateScreen notice={notice} /> : <Shell />}</View>
    </ChatRuntimeProvider>
  )
}

function Booting() {
  const theme = useTheme()

  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.space.md }}>
        <ActivityIndicator />
        <Text color="textMuted">{strings.app.loading}</Text>
      </View>
    </Screen>
  )
}
