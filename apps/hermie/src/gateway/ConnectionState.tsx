import type { TokenSet } from '@hermie/gateway-client'
import { useEffect, useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'

import { NativeSignInWebView } from '../features/onboarding/NativeSignInWebView'
import { strings } from '../i18n/strings'
import { Button, InsetGroup, InsetValueRow, Screen, Text } from '../ui/primitives'
import { useTheme } from '../ui/theme'
import { FORM_MAX_WIDTH } from '../ui/tokens'
import { connectionNotice, RESOLVED_STATUSES, type ConnectionNotice } from './connection-notice'
import { useGateway } from './GatewayProvider'

/**
 * The screen the app stops on when the stored gateway cannot be used.
 *
 * It exists because of an install that inherited a gateway address from an
 * earlier one: the app said the endpoint was not what it expected and stopped
 * there, naming no address, offering nothing to press, and leaving reinstalling
 * as the only way out. So this screen always prints the address it is talking
 * about — scheme, host and port, plus whoever the gateway last said you were —
 * and always offers the three ways forward: dial again, go to a different
 * gateway, drop the credentials.
 */

/** Statuses a re-check passes through; the screen stays up rather than flashing the app. */
const CHECKING_STATUSES = new Set(['probing', 'authenticating', 'connecting'])

/**
 * The current stop, or `null` while the app is usable.
 *
 * It holds on to the last stop through the statuses a dial passes through. A
 * re-check goes `disconnected → authenticating → connecting` and only then
 * either succeeds or fails again; without the hold, pressing Re-check would
 * uncover the app for as long as the dial takes and then bury it again, which
 * reads as a glitch rather than as an answer.
 */
export function useConnectionNotice(): ConnectionNotice | null {
  const { status, lastError, config } = useGateway()
  const canSignInInPlace = config?.authMode === 'native_pkce'

  const live = useMemo(
    () => connectionNotice({ status, error: lastError, config, canSignInInPlace }),
    [canSignInInPlace, config, lastError, status]
  )

  const [held, setHeld] = useState<ConnectionNotice | null>(live)
  const resolved = RESOLVED_STATUSES.has(status)

  useEffect(() => {
    if (live) {
      setHeld(live)
    } else if (resolved) {
      setHeld(null)
    }
  }, [live, resolved])

  return live ?? (resolved ? null : held)
}

export interface ConnectionStateScreenProps {
  notice: ConnectionNotice
}

export function ConnectionStateScreen({ notice }: ConnectionStateScreenProps) {
  const theme = useTheme()
  const { status, config, extraHeaders, adoptTokens, retryNow, signOut, changeGateway } = useGateway()
  const [signingIn, setSigningIn] = useState(false)
  const [busy, setBusy] = useState(false)

  const checking = CHECKING_STATUSES.has(status)
  const { address } = notice

  const onSuccess = (tokens: TokenSet) => {
    setSigningIn(false)
    setBusy(true)
    void adoptTokens(tokens).finally(() => setBusy(false))
  }

  return (
    <Screen padded={false} testID="connection-stopped">
      <ScrollView
        contentContainerStyle={{
          padding: theme.space.lg,
          gap: theme.space.xl,
          width: '100%',
          maxWidth: FORM_MAX_WIDTH,
          alignSelf: 'center'
        }}
      >
        <View accessibilityRole="alert" style={{ gap: theme.space.sm }}>
          <Text variant="display">{notice.title}</Text>
          <Text color="textMuted" testID="connection-sentence">
            {notice.sentence}
          </Text>
          {notice.hint ? (
            <Text variant="callout" color="textMuted" testID="connection-hint">
              {notice.hint}
            </Text>
          ) : null}
        </View>

        <InsetGroup header={strings.connection.stopped.gateway}>
          <InsetValueRow label={strings.connection.stopped.address} value={address.url} mono />
          <InsetValueRow label={strings.settings.host} value={address.host} />
          <InsetValueRow label={strings.settings.scheme} value={address.scheme} />
          <InsetValueRow label={strings.settings.port} value={address.port} />
          <InsetValueRow
            label={strings.settings.user}
            value={notice.identity ?? strings.connection.stopped.notSignedIn}
          />
        </InsetGroup>

        <View style={{ gap: theme.space.sm }}>
          {/* Labels rather than spinners while these are working. This screen
              exists to say what is going on, and a button that replaces its
              own wording with a spinner says less than it did before it was
              pressed. */}
          {notice.actions.includes('signIn') ? (
            <Button
              disabled={busy}
              onPress={() => setSigningIn(true)}
              testID="connection-sign-in"
              title={busy ? strings.connection.reauth.saving : strings.connection.reauth.action}
            />
          ) : null}

          <Button
            disabled={busy || checking}
            onPress={() => retryNow()}
            testID="connection-recheck"
            title={checking ? strings.connection.stopped.rechecking : strings.connection.stopped.recheck}
            variant={notice.actions.includes('signIn') ? 'secondary' : 'primary'}
          />

          <Button
            disabled={busy}
            onPress={() => void changeGateway()}
            testID="connection-change-gateway"
            title={strings.connection.stopped.changeGateway}
            variant="secondary"
          />

          <Text variant="caption" color="textMuted" style={{ marginHorizontal: theme.space.lg }}>
            {strings.connection.stopped.changeGatewayHint}
          </Text>

          {/* Signing out is not the destructive action on this screen — it
              keeps the address and only drops the credentials — so it is not
              dressed as one. The filled danger shade is reserved for Settings'
              "Forget this gateway". */}
          {notice.actions.includes('signOut') ? (
            <Button
              disabled={busy}
              onPress={() => void signOut()}
              testID="connection-sign-out"
              title={strings.connection.stopped.signOut}
              variant="secondary"
            />
          ) : null}
        </View>
      </ScrollView>

      {/* The same in-place sign-in the expired-session banner used to offer: a
          refresh token can run out while the app sits there, and that is no
          reason to walk back through setup. */}
      {config && notice.actions.includes('signIn') ? (
        <NativeSignInWebView
          baseUrl={config.baseUrl}
          extraHeaders={extraHeaders}
          onCancel={() => setSigningIn(false)}
          onSuccess={onSuccess}
          visible={signingIn}
          {...(config.provider ? { provider: config.provider } : {})}
        />
      ) : null}
    </Screen>
  )
}
