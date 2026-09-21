export {
  attachLifecycle,
  createGatewayConnection,
  createMemoryTokenStore,
  createSecretTokenStore,
  createTokenCoordinator,
  type CreateConnectionOptions,
  type CreateTokenCoordinatorOptions
} from './client'
export {
  clearCredentials,
  clearGateway,
  CONFIG_KEY,
  type GatewaySetup,
  loadGatewaySetup,
  saveGatewaySetup,
  type SaveGatewaySetupInput,
  SECRET_KEYS,
  type StoredGatewayConfig
} from './config'
export { ConnectionStateScreen, type ConnectionStateScreenProps, useConnectionNotice } from './ConnectionState'
export {
  type ConnectionAction,
  type ConnectionNotice,
  connectionNotice,
  type ConnectionNoticeInput,
  type ConnectionNoticeKind,
  describeGatewayAddress,
  type GatewayAddressParts,
  RESOLVED_STATUSES
} from './connection-notice'
export { describeConnectionError, describeProbeError, describeSignInError, hostOf } from './errors'
export {
  GatewayProvider,
  type GatewayContextValue,
  type GatewayPhase,
  type OnboardingIntent,
  useGateway
} from './GatewayProvider'
export { type ConnectionStoreState, useConnectionStore } from './store'
export { chatGatewayFor, type ChatGateway, type RestMessagesOptions } from './link'
