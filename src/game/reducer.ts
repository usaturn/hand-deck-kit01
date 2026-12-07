import { cardCodeOf } from './cards'
import { buildDeck } from './deck'
import { MAX_LOG_ENTRIES, MAX_PLAYERS, MAX_RECENT_ACTIONS, MAX_STATE_BYTES } from './limits'
import type {
  Action, ActionContext, ActionResult, Actor, GameState, LogEntry, PlayerState,
} from './types'
import { jsonBytes, totalCards, validateAction, validateDeckConfig } from './validation'

export function initialState(itemId: string, gmId: string | null): GameState {
  return {
    v: 1,
    itemId,
    gmId,
    rev: 0,
    nextSeq: 1,
    nextCardId: 1,
    recent: [],
    limit: 4,
    config: { decks: 1, excluded: [], added: [] },
    players: [],
    deck: [],
    discard: [],
    field: null,
    log: [],
  }
}

function appendLog(state: GameState, entry: Omit<LogEntry, 'seq'>): GameState {
  const log = [...state.log, { ...entry, seq: state.nextSeq }].slice(-MAX_LOG_ENTRIES)
  return { ...state, log, nextSeq: state.nextSeq + 1 }
}

function drawTo(hand: string[], deck: string[], limit: number): { hand: string[]; deck: string[]; drawn: number } {
  const need = Math.max(0, limit - hand.length)
  const drawn = deck.slice(0, need)
  return { hand: [...hand, ...drawn], deck: deck.slice(drawn.length), drawn: drawn.length }
}

/**
 * 状態が上限バイト数を超えないよう、古い履歴から捨てる。
 * 履歴をすべて捨てても収まらない場合だけ null を返す。
 */
function fitWithinLimit(candidate: GameState): GameState | null {
  let trimmed = candidate
  while (jsonBytes(trimmed) > MAX_STATE_BYTES && trimmed.log.length > 0) {
    trimmed = { ...trimmed, log: trimmed.log.slice(1) }
  }
  return jsonBytes(trimmed) <= MAX_STATE_BYTES ? trimmed : null
}

function withPlayer(state: GameState, player: PlayerState): GameState {
  return { ...state, players: state.players.map(current => current.id === player.id ? player : current) }
}

/**
 * GM のクライアントで操作を適用する純粋関数。乱数は context.shuffle から受け取る。
 * 適用できなかった場合は state をそのまま返し、code に理由を入れる。
 */
export function applyAction(rawState: GameState, actor: Actor, rawAction: Action, context: ActionContext): ActionResult {
  const state = rawState
  const reject = (code: string): ActionResult => ({ state, accepted: false, code })
  const action = validateAction(rawAction)
  if (!action) return reject('invalidAction')
  if (!actor.id || typeof actor.name !== 'string' || actor.name.length > 128) return reject('unknownIdentity')

  const finish = (next: GameState): ActionResult => {
    const updated: GameState = {
      ...next,
      rev: state.rev + 1,
      recent: [...state.recent, context.actionId].slice(-MAX_RECENT_ACTIONS),
    }
    // 件数上限より先に状態サイズ上限へ達しても、古い履歴を捨てて操作を受け付ける。
    const fitted = fitWithinLimit(updated)
    return fitted ? { state: fitted, accepted: true } : reject('stateTooLarge')
  }

  const isGm = state.gmId !== null && actor.id === state.gmId
  const playerIndex = state.players.findIndex(player => player.id === actor.id)

  switch (action.kind) {
    case 'join': {
      if (playerIndex >= 0) return reject('alreadyJoined')
      if (state.players.length >= MAX_PLAYERS) return reject('playerLimit')
      let deck = state.deck
      let discard = state.discard
      let nextCardId = state.nextCardId
      if (totalCards(state) === 0) {
        // まだ 1 枚も配っていない卓。構成から山札を作る。
        const built = buildDeck(state.config, nextCardId, context.shuffle)
        deck = built.cards
        nextCardId = built.nextCardId
      } else if (deck.length < state.limit && discard.length > 0) {
        // 山札が尽きたら捨て札を戻して配る。カードを増やさず、総数を保つ。
        deck = context.shuffle([...deck, ...discard])
        discard = []
      }
      const drawn = drawTo([], deck, state.limit)
      // 山札にも捨て札にも札が無い（すべて誰かの手札にある）場合は参加させない。
      if (drawn.drawn === 0) return reject('deckExhausted')
      const player: PlayerState = {
        id: actor.id, name: actor.name, hand: drawn.hand, revealed: false, joinedAt: context.now,
      }
      const next = appendLog(
        { ...state, players: [...state.players, player], deck: drawn.deck, discard, nextCardId },
        {
          at: context.now, kind: 'join', actorId: actor.id, actorName: actor.name,
          detail: `${drawn.drawn} 枚配布`,
        },
      )
      return finish(next)
    }

    case 'play':
    case 'discard': {
      if (playerIndex < 0) return reject('notJoined')
      const player = state.players[playerIndex]
      const overLimit = player.hand.length > state.limit
      if (action.kind === 'play' && overLimit) return reject('overLimit')
      const cardIndex = player.hand.indexOf(action.cardId)
      if (cardIndex < 0) return reject('staleCard')
      const hand = player.hand.filter(card => card !== action.cardId)
      const discard = [...state.discard, action.cardId]
      let deck = state.deck
      let drawn = 0
      if (action.kind === 'play' || !overLimit) {
        const refill = drawTo(hand, deck, state.limit)
        hand.splice(0, hand.length, ...refill.hand)
        deck = refill.deck
        drawn = refill.drawn
      }
      const nextState = withPlayer({ ...state, discard, deck }, { ...player, hand })
      const next = action.kind === 'play'
        ? appendLog({ ...nextState, field: {
          cardId: action.cardId, actorId: actor.id, actorName: actor.name, at: context.now, seq: state.nextSeq,
        } }, {
          at: context.now, kind: 'play', actorId: actor.id, actorName: actor.name, cardId: action.cardId,
          detail: drawn > 0 ? `補充 ${drawn} 枚` : '補充なし',
        })
        : appendLog(nextState, {
          at: context.now, kind: 'discard', actorId: actor.id, actorName: actor.name, cardId: action.cardId,
          detail: overLimit ? '上限超過のため補充なし' : drawn > 0 ? `補充 ${drawn} 枚` : '補充なし',
        })
      return finish(next)
    }

    case 'pass': {
      if (playerIndex < 0) return reject('notJoined')
      const player = state.players[playerIndex]
      if (player.hand.length > state.limit) return reject('overLimit')
      const target = state.players.find(current => current.id === action.targetId)
      if (!target || target.id === actor.id) return reject('unknownTarget')
      const unique = new Set(action.cardIds)
      if (unique.size !== action.cardIds.length) return reject('duplicateCard')
      if (!action.cardIds.every(card => player.hand.includes(card))) return reject('staleCard')
      const moving = player.hand.filter(card => unique.has(card))
      const sender: PlayerState = { ...player, hand: player.hand.filter(card => !unique.has(card)) }
      const receiver: PlayerState = { ...target, hand: [...target.hand, ...moving] }
      let players = state.players.map(current => {        if (current.id === sender.id) return sender
        if (current.id === receiver.id) return receiver
        return current
      })
      const next = appendLog({ ...state, players }, {
        at: context.now, kind: 'pass', actorId: actor.id, actorName: actor.name,
        targetId: target.id, targetName: target.name, detail: `${moving.length} 枚`,
      })
      return finish(next)
    }

    case 'setReveal': {
      if (playerIndex < 0) return reject('notJoined')
      const player = { ...state.players[playerIndex], revealed: action.revealed }
      const next = appendLog(withPlayer(state, player), {
        at: context.now, kind: 'reveal', actorId: actor.id, actorName: actor.name,
        detail: action.revealed ? '公開' : '非公開',
      })
      return finish(next)
    }

    case 'setHandLimit': {
      if (!isGm) return reject('gmOnly')
      const next = appendLog({ ...state, limit: action.limit }, {
        at: context.now, kind: 'limit', actorId: actor.id, actorName: actor.name, detail: String(action.limit),
      })
      return finish(next)
    }

    case 'setDeckConfig': {
      if (!isGm) return reject('gmOnly')
      const config = validateDeckConfig({ decks: action.decks, excluded: action.excluded, added: action.added })
      if (!config) return reject('invalidConfig')
      const next = appendLog({ ...state, config }, {
        at: context.now, kind: 'config', actorId: actor.id, actorName: actor.name,
        detail: `${config.decks} 組 / 除外 ${config.excluded.length} 枚 / 追加 ${config.added.length} 枚`,
      })
      return finish(next)
    }

    case 'resetDeck': {
      if (!isGm) return reject('gmOnly')
      const omit = action.mode === 'keepHands'
        ? state.players.flatMap(player => player.hand.map(cardCodeOf))
        : []
      const built = buildDeck(state.config, state.nextCardId, context.shuffle, omit)
      let deck = built.cards
      // 全員の手札を空にするリセットでは、そのままだと誰もカードを引けなくなる。
      // 作り直した山札から、参加者全員に上限まで配り直す。
      const players = action.mode === 'clearHands'
        ? state.players.map(player => {
          const dealt = drawTo([], deck, state.limit)
          deck = dealt.deck
          return { ...player, hand: dealt.hand }
        })
        : state.players
      const next = appendLog(
        { ...state, players, deck, discard: [], field: null, nextCardId: built.nextCardId },
        {
          at: context.now, kind: 'reset', actorId: actor.id, actorName: actor.name,
          detail: action.mode === 'keepHands'
            ? `山札をリセット（手札を残す・山札 ${built.cards.length} 枚）`
            : `手札を配り直してリセット（山札 ${deck.length} 枚）`,
        },
      )
      return finish(next)
    }
  }
}
