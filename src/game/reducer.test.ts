import { describe, expect, it } from 'vitest'
import { cardCodeOf, STANDARD_DECK } from './cards'
import { MAX_STATE_BYTES } from './limits'
import { applyAction, initialState } from './reducer'
import type { Action, ActionContext, Actor, GameState } from './types'
import { jsonBytes, totalCards, validateGameState } from './validation'

const gm: Actor = { id: 'gm', name: 'GM' }
const player1: Actor = { id: 'p1', name: '一郎' }
const player2: Actor = { id: 'p2', name: '二郎' }

let sequence = 0
function context(): ActionContext {
  sequence += 1
  return { now: 1_000 + sequence, actionId: `a${sequence}`, shuffle: items => [...items] }
}

function run(state: GameState, actor: Actor, action: Action): GameState {
  const result = applyAction(state, actor, action, context())
  if (!result.accepted) throw new Error(`action rejected: ${result.code ?? 'unknown'}`)
  return result.state
}

function joined(players: Actor[]): GameState {
  return players.reduce((state, actor) => run(state, actor, { kind: 'join' }), initialState('item', 'gm'))
}

describe('card game reducer', () => {
  it('deals the hand limit on join and conserves the deck', () => {
    const state = joined([player1])
    expect(state.players).toHaveLength(1)
    expect(state.players[0].hand).toHaveLength(4)
    expect(state.deck).toHaveLength(48)
    expect(totalCards(state)).toBe(52)
  })

  it('plays a card to the field and discard, then refills the hand', () => {
    const initial = joined([player1])
    const card = initial.players[0].hand[0]
    const state = run(initial, player1, { kind: 'play', cardId: card })
    expect(state.players[0].hand).toHaveLength(4)
    expect(state.players[0].hand).not.toContain(card)
    expect(state.discard).toEqual([card])
    expect(state.field).toMatchObject({ cardId: card, actorId: 'p1', actorName: '一郎' })
    expect(totalCards(state)).toBe(52)
  })

  it('rejects a play with an old card id', () => {
    const state = joined([player1])
    const result = applyAction(state, player1, { kind: 'play', cardId: 'AS#999' }, context())
    expect(result.accepted).toBe(false)
    expect(result.code).toBe('staleCard')
  })

  it('lets a receiver exceed the limit, blocks play until they discard down, and does not refill while over', () => {
    let state = joined([player1, player2])
    const moving = state.players[1].hand.slice(0, 3)
    state = run(state, player2, { kind: 'pass', cardIds: moving, targetId: 'p1' })
    expect(state.players[0].hand).toHaveLength(7)
    expect(state.players[1].hand).toHaveLength(1)
    expect(totalCards(state)).toBe(52)

    const blocked = applyAction(state, player1, { kind: 'play', cardId: state.players[0].hand[0] }, context())
    expect(blocked.accepted).toBe(false)
    expect(blocked.code).toBe('overLimit')

    const deckBefore = state.deck.length
    state = run(state, player1, { kind: 'discard', cardId: state.players[0].hand[0] })
    expect(state.players[0].hand).toHaveLength(6)
    expect(state.deck).toHaveLength(deckBefore)

    while (state.players[0].hand.length > state.limit) {
      state = run(state, player1, { kind: 'discard', cardId: state.players[0].hand[0] })
    }
    expect(state.players[0].hand).toHaveLength(4)
    expect(state.deck).toHaveLength(deckBefore)

    const refilled = run(state, player1, { kind: 'play', cardId: state.players[0].hand[0] })
    expect(refilled.players[0].hand).toHaveLength(4)
    expect(refilled.deck).toHaveLength(deckBefore - 1)
  })

  it('moves exactly the selected cards on pass and does not refill the sender', () => {
    let state = joined([player1, player2])
    const senderBefore = state.players[1].hand.length
    const moving = state.players[1].hand.slice(0, 2)
    state = run(state, player2, { kind: 'pass', cardIds: moving, targetId: 'p1' })
    expect(state.players[1].hand).toHaveLength(senderBefore - 2)
    expect(state.players[0].hand).toEqual(expect.arrayContaining(moving))
    expect(totalCards(state)).toBe(52)
  })

  it('records the pass count without exposing the passed cards in the history', () => {
    let state = joined([player1, player2])
    const moving = state.players[1].hand.slice(0, 2)
    state = run(state, player2, { kind: 'pass', cardIds: moving, targetId: 'p1' })
    const entry = state.log[state.log.length - 1]
    expect(entry.detail).toBe('2 枚')
    expect(entry.cardIds).toBeUndefined()
  })

  it('recycles the discard pile and keeps the total number of cards when a player joins after the deck ran out', () => {
    let state = joined([player1])
    while (state.deck.length > 0) {
      state = run(state, player1, { kind: 'play', cardId: state.players[0].hand[0] })
    }
    expect(state.deck).toHaveLength(0)
    expect(state.discard.length).toBeGreaterThan(0)
    const before = totalCards(state)

    state = run(state, player2, { kind: 'join' })
    expect(state.players[1].hand).toHaveLength(state.limit)
    expect(totalCards(state)).toBe(before)
    expect(state.discard).toHaveLength(0)
  })

  it('rejects a join when the configuration cannot deal any card', () => {
    let state = initialState('item', 'gm')
    state = run(state, gm, {
      kind: 'setDeckConfig', decks: 1, excluded: [...STANDARD_DECK], added: [],
    })
    const result = applyAction(state, player1, { kind: 'join' }, context())
    expect(result.accepted).toBe(false)
    expect(result.code).toBe('deckExhausted')
    expect(result.state).toBe(state)
  })

  it('drops old log entries instead of rejecting actions once the state size limit is reached', () => {
    let state = joined([player1])
    for (let index = 0; index < 400; index += 1) {
      const result = applyAction(state, player1, { kind: 'setReveal', revealed: index % 2 === 0 }, context())
      expect(result.accepted).toBe(true)
      state = result.state
      expect(jsonBytes(state)).toBeLessThanOrEqual(MAX_STATE_BYTES)
    }
    expect(validateGameState(state, 'item', 'gm')).not.toBeNull()
  })

  it('rejects GM actions from a non-GM player', () => {
    const state = joined([player1])
    const actions: Action[] = [
      { kind: 'setHandLimit', limit: 6 },
      { kind: 'setDeckConfig', decks: 2, excluded: [], added: [] },
      { kind: 'resetDeck', mode: 'clearHands' },
    ]
    for (const action of actions) {
      const result = applyAction(state, player1, action, context())
      expect(result.accepted).toBe(false)
      expect(result.code).toBe('gmOnly')
    }
  })

  it('resets the deck while keeping hands, returning discarded cards and excluding hand cards', () => {
    let state = initialState('item', 'gm')
    state = joined([player1])
    const hand = [...state.players[0].hand]
    state = run(state, player1, { kind: 'play', cardId: hand[0] })
    const handBeforeReset = [...state.players[0].hand]
    state = run(state, gm, { kind: 'resetDeck', mode: 'keepHands' })
    expect(state.players[0].hand).toEqual(handBeforeReset)
    expect(state.discard).toHaveLength(0)
    expect(state.field).toBeNull()
    expect(state.deck).toHaveLength(48)
    expect(totalCards(state)).toBe(52)
    const handCodes = new Set(state.players[0].hand.map(cardCodeOf))
    expect(state.deck.map(cardCodeOf).filter(code => handCodes.has(code))).toHaveLength(0)
  })

  it('rebuilds the full deck and deals a fresh hand to every player on clearHands', () => {
    let state = joined([player1, player2])
    state = run(state, gm, { kind: 'resetDeck', mode: 'clearHands' })
    expect(state.players.every(player => player.hand.length === state.limit)).toBe(true)
    expect(state.deck).toHaveLength(52 - state.players.length * state.limit)
    expect(state.discard).toHaveLength(0)
    expect(totalCards(state)).toBe(52)
  })

  it('builds multiple decks with exclusions and additions and keeps card ids unique', () => {
    let state = initialState('item', 'gm')
    state = run(state, gm, { kind: 'setDeckConfig', decks: 2, excluded: ['AS'], added: ['JOKER'] })
    state = run(state, gm, { kind: 'resetDeck', mode: 'clearHands' })
    expect(state.deck).toHaveLength(104)
    expect(state.deck.map(cardCodeOf).filter(code => code === 'AS')).toHaveLength(1)
    expect(state.deck.map(cardCodeOf).filter(code => code === 'JOKER')).toHaveLength(1)
    expect(new Set(state.deck).size).toBe(state.deck.length)
  })
})
