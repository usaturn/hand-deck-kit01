export const DEFAULT_HAND_LIMIT = 4
export const MIN_HAND_LIMIT = 1
export const MAX_HAND_LIMIT = 12

export const MIN_DECKS = 1
export const MAX_DECKS = 8
export const MAX_EXCLUDED = 256
export const MAX_ADDED = 64

export const MAX_PLAYERS = 8
export const MAX_LOG_ENTRIES = 120
export const MAX_RECENT_ACTIONS = 48
export const MAX_STATE_BYTES = 16_384

/** 場に大きく出すカードの表示時間。 */
export const FIELD_DISPLAY_MS = 5_000

/** 疑似画面固定 UI を出す、アイテムからの距離（メートル）。 */
export const HUD_RANGE = 12

export const MAX_CARD_COUNT = MAX_DECKS * 52 + MAX_ADDED
