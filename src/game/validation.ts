import { isCardCode, isCardId, type CardCode } from './cards'
import {
  MAX_ADDED, MAX_CARD_COUNT, MAX_DECKS, MAX_EXCLUDED, MAX_HAND_LIMIT, MAX_LOG_ENTRIES,
  MAX_PLAYERS, MAX_RECENT_ACTIONS, MAX_STATE_BYTES, MIN_DECKS, MIN_HAND_LIMIT,
} from './limits'
import type {
  Action, DeckConfig, FieldState, GameState, LogEntry, LogKind, PlayerState,
} from './types'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

export function jsonBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength
  } catch {
    return Number.POSITIVE_INFINITY
  }
}

function isText(value: unknown, maxLength = 256): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength
}

function isCodeArray(value: unknown, maxLength: number): value is CardCode[] {
  return Array.isArray(value) && value.length <= maxLength && value.every(isCardCode)
}

export function validateDeckConfig(value: unknown): DeckConfig | null {
  if (!isRecord(value)) return null
  if (!isInteger(value.decks, MIN_DECKS, MAX_DECKS)) return null
  if (!isCodeArray(value.excluded, MAX_EXCLUDED)) return null
  if (!isCodeArray(value.added, MAX_ADDED)) return null
  return { decks: value.decks, excluded: [...value.excluded], added: [...value.added] }
}

export function validateAction(value: unknown): Action | null {
  if (!isRecord(value)) return null
  switch (value.kind) {
    case 'join':
      return { kind: 'join' }
    case 'play':
    case 'discard':
      return isCardId(value.cardId) ? { kind: value.kind, cardId: value.cardId } : null
    case 'pass':
      return Array.isArray(value.cardIds) && value.cardIds.length > 0 && value.cardIds.length <= 64
        && value.cardIds.every(isCardId) && isText(value.targetId)
        ? { kind: 'pass', cardIds: [...value.cardIds], targetId: value.targetId }
        : null
    case 'setReveal':
      return typeof value.revealed === 'boolean' ? { kind: 'setReveal', revealed: value.revealed } : null
    case 'setHandLimit': {
      const limit = value.limit
      return isInteger(limit, MIN_HAND_LIMIT, MAX_HAND_LIMIT)
        ? { kind: 'setHandLimit', limit }
        : null
    }
    case 'setDeckConfig': {
      const config = validateDeckConfig(value)
      return config ? { kind: 'setDeckConfig', ...config } : null
    }
    case 'resetDeck':
      return value.mode === 'keepHands' || value.mode === 'clearHands'
        ? { kind: 'resetDeck', mode: value.mode }
        : null
    default:
      return null
  }
}

function validatePlayer(value: unknown): PlayerState | null {
  if (!isRecord(value)) return null
  const joinedAt = value.joinedAt
  if (!isText(value.id, 128) || typeof value.name !== 'string' || value.name.length > 128) return null
  if (!Array.isArray(value.hand) || value.hand.length > MAX_CARD_COUNT || !value.hand.every(isCardId)) return null
  if (typeof value.revealed !== 'boolean' || typeof joinedAt !== 'number' || !Number.isFinite(joinedAt)) return null
  return {
    id: value.id, name: value.name, hand: [...value.hand], revealed: value.revealed, joinedAt,
  }
}

const LOG_KINDS = new Set<LogKind>(['join', 'play', 'discard', 'pass', 'reveal', 'limit', 'config', 'reset'])

function validateLogEntry(value: unknown): LogEntry | null {
  if (!isRecord(value)) return null
  const seq = value.seq
  const at = value.at
  if (!isInteger(seq, 1, Number.MAX_SAFE_INTEGER) || typeof at !== 'number' || !Number.isFinite(at)) return null
  if (typeof value.kind !== 'string' || !LOG_KINDS.has(value.kind as LogKind)) return null
  if (!isText(value.actorId, 128) || typeof value.actorName !== 'string') return null
  if (value.cardId !== undefined && !isCardId(value.cardId)) return null
  if (value.cardIds !== undefined && (!Array.isArray(value.cardIds) || value.cardIds.length > 64 || !value.cardIds.every(isCardId))) return null
  if (value.targetId !== undefined && !isText(value.targetId, 128)) return null
  if (value.targetName !== undefined && typeof value.targetName !== 'string') return null
  if (value.detail !== undefined && typeof value.detail !== 'string') return null
  return {
    seq, at, kind: value.kind as LogKind,
    actorId: value.actorId, actorName: value.actorName,
    ...(value.cardId !== undefined ? { cardId: value.cardId } : {}),
    ...(value.cardIds !== undefined ? { cardIds: [...value.cardIds] } : {}),
    ...(value.targetId !== undefined ? { targetId: value.targetId } : {}),
    ...(value.targetName !== undefined ? { targetName: value.targetName } : {}),
    ...(value.detail !== undefined ? { detail: value.detail } : {}),
  }
}

function validateField(value: unknown): FieldState | null {
  if (value === null) return null
  if (!isRecord(value) || !isCardId(value.cardId) || !isText(value.actorId, 128)) return null
  const at = value.at
  const seq = value.seq
  if (typeof value.actorName !== 'string' || typeof at !== 'number' || !Number.isFinite(at) || !isInteger(seq, 0, Number.MAX_SAFE_INTEGER)) return null
  return { cardId: value.cardId, actorId: value.actorId, actorName: value.actorName, at, seq }
}

/**
 * インスタンス状態から読んだ値を検証する。カードが 2 か所に同時に存在する状態や、
 * 上限を超える件数は不正として null を返す。
 */
export function validateGameState(value: unknown, itemId: string, gmId: string | null): GameState | null {
  if (!isRecord(value)) return null
  if (value.v !== 1 || value.itemId !== itemId) return null
  if (gmId === null ? value.gmId !== null : value.gmId !== gmId) return null
  if (!isInteger(value.rev, 0, Number.MAX_SAFE_INTEGER)) return null
  if (!isInteger(value.nextSeq, 1, Number.MAX_SAFE_INTEGER)) return null
  if (!isInteger(value.nextCardId, 1, Number.MAX_SAFE_INTEGER)) return null
  if (!Array.isArray(value.recent) || value.recent.length > MAX_RECENT_ACTIONS
    || !value.recent.every(entry => typeof entry === 'string' && entry.length <= 64)) return null
  if (!isInteger(value.limit, MIN_HAND_LIMIT, MAX_HAND_LIMIT)) return null
  const config = validateDeckConfig(value.config)
  if (!config) return null
  if (!Array.isArray(value.players) || value.players.length > MAX_PLAYERS) return null
  const players = value.players.map(validatePlayer)
  if (players.some(player => player === null)) return null
  const ids = new Set(players.map(player => player!.id))
  if (ids.size !== players.length) return null
  if (!Array.isArray(value.deck) || !value.deck.every(isCardId) || value.deck.length > MAX_CARD_COUNT) return null
  if (!Array.isArray(value.discard) || !value.discard.every(isCardId) || value.discard.length > MAX_CARD_COUNT) return null
  const field = validateField(value.field)
  if (!Array.isArray(value.log) || value.log.length > MAX_LOG_ENTRIES) return null
  const log = value.log.map(validateLogEntry)
  if (log.some(entry => entry === null)) return null

  const seen = new Set<string>()
  for (const card of [...players.flatMap(player => player!.hand), ...value.deck, ...value.discard]) {
    if (seen.has(card)) return null
    seen.add(card)
  }
  if (seen.size > MAX_CARD_COUNT) return null

  let highestCard = 0
  for (const card of seen) {
    const index = Number(card.slice(card.lastIndexOf('#') + 1))
    if (index > highestCard) highestCard = index
  }
  if (highestCard >= value.nextCardId) return null
  const highestSeq = (log as LogEntry[]).reduce((max, entry) => Math.max(max, entry.seq), 0)
  if (highestSeq >= value.nextSeq) return null
  if (field && !(value.discard as string[]).includes(field.cardId)) return null

  const state: GameState = {
    v: 1, itemId, gmId, rev: value.rev, nextSeq: value.nextSeq, nextCardId: value.nextCardId,
    recent: [...value.recent] as string[], limit: value.limit, config,
    players: players as PlayerState[], deck: [...value.deck], discard: [...value.discard],
    field, log: log as LogEntry[],
  }
  return jsonBytes(state) <= MAX_STATE_BYTES ? state : null
}

export function totalCards(state: Pick<GameState, 'players' | 'deck' | 'discard'>): number {
  return state.deck.length + state.discard.length
    + state.players.reduce((sum, player) => sum + player.hand.length, 0)
}
