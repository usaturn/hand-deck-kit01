import type { CardCode, CardId } from './cards'

export type PlayerState = {
  id: string
  name: string
  hand: CardId[]
  revealed: boolean
  joinedAt: number
}

export type FieldState = {
  cardId: CardId
  actorId: string
  actorName: string
  at: number
  seq: number
}

export type LogKind = 'join' | 'play' | 'discard' | 'pass' | 'reveal' | 'limit' | 'config' | 'reset'

export type LogEntry = {
  seq: number
  at: number
  kind: LogKind
  actorId: string
  actorName: string
  cardId?: CardId
  cardIds?: CardId[]
  targetId?: string
  targetName?: string
  detail?: string
}

export type DeckConfig = {
  decks: number
  excluded: CardCode[]
  added: CardCode[]
}

export type GameState = {
  v: 1
  itemId: string
  gmId: string | null
  rev: number
  nextSeq: number
  nextCardId: number
  recent: string[]
  limit: number
  config: DeckConfig
  players: PlayerState[]
  deck: CardId[]
  discard: CardId[]
  field: FieldState | null
  log: LogEntry[]
}

export type Actor = { id: string; name: string }

export type Action =
  | { kind: 'join' }
  | { kind: 'play'; cardId: CardId }
  | { kind: 'discard'; cardId: CardId }
  | { kind: 'pass'; cardIds: CardId[]; targetId: string }
  | { kind: 'setReveal'; revealed: boolean }
  | { kind: 'setHandLimit'; limit: number }
  | { kind: 'setDeckConfig'; decks: number; excluded: CardCode[]; added: CardCode[] }
  | { kind: 'resetDeck'; mode: 'keepHands' | 'clearHands' }

export type ActionContext = {
  now: number
  actionId: string
  shuffle: <T>(items: T[]) => T[]
}

export type ActionResult = {
  state: GameState
  accepted: boolean
  code?: string
}

export type Reply = {
  actionId: string
  status: 'applied' | 'rejected' | 'unconfirmed'
  code?: string
}

export type IncomingEvent =
  | { kind: 'action'; actionId: string; action: Action }
  | { kind: 'commit'; rev: number; actionId?: string }
  | { kind: 'ack'; targetId: string; actionId: string; reply: Reply }
