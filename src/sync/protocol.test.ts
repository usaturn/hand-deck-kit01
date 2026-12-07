import { describe, expect, it } from 'vitest'
import { jsonBytes } from '../game/validation'
import {
  isAction, isReply, MAX_EVENT_BYTES, resolveActorName, unwrapEvent, validateIncomingEvent,
} from './protocol'

const ITEM = 'item-1'
const ACTION_ID = 'abcdefghijkl'

const actionEvent = (extra: Record<string, unknown> = {}) => ({
  itemId: ITEM, kind: 'action', actionId: ACTION_ID, action: { kind: 'join' }, ...extra,
})

describe('validateIncomingEvent', () => {
  it('形の正しいイベントだけを受け付け、別アイテム宛ては拒否する', () => {
    expect(validateIncomingEvent(actionEvent(), ITEM)).toEqual({
      kind: 'action', actionId: ACTION_ID, action: { kind: 'join' },
    })
    expect(validateIncomingEvent(actionEvent())).not.toBeNull()
    expect(validateIncomingEvent(actionEvent(), 'other-item')).toBeNull()
  })

  it('壊れたイベントと未知の操作を拒否する', () => {
    const broken: unknown[] = [
      null, undefined, 1, 'action', [], {},
      { itemId: ITEM, kind: 'action', actionId: '', action: { kind: 'join' } },
      { itemId: ITEM, kind: 'action', actionId: ACTION_ID },
      { itemId: ITEM, kind: 'action', actionId: ACTION_ID, action: { kind: 'deal', cardId: 'AS#1' } },
      { itemId: '', kind: 'commit', rev: 1 },
      { itemId: ITEM, kind: 'commit', rev: -1 },
      { itemId: ITEM, kind: 'commit', rev: 1.5 },
      { itemId: ITEM, kind: 'ack', targetId: 'user', actionId: ACTION_ID,
        reply: { actionId: 'different', status: 'applied' } },
      { itemId: ITEM, kind: 'unknown' },
    ]
    for (const value of broken) expect(validateIncomingEvent(value, ITEM)).toBeNull()
  })

  it('JSON サイズが 16 KiB を超えるイベントを拒否する', () => {
    const oversized = actionEvent({ blob: 'x'.repeat(MAX_EVENT_BYTES) })
    expect(jsonBytes(oversized)).toBeGreaterThan(MAX_EVENT_BYTES)
    expect(validateIncomingEvent(oversized, ITEM)).toBeNull()
  })

  it('commit と ack を検証して返す', () => {
    expect(validateIncomingEvent({ itemId: ITEM, kind: 'commit', rev: 3, actionId: ACTION_ID }, ITEM))
      .toEqual({ kind: 'commit', rev: 3, actionId: ACTION_ID })
    expect(validateIncomingEvent({
      itemId: ITEM, kind: 'ack', targetId: 'user', actionId: ACTION_ID,
      reply: { actionId: ACTION_ID, status: 'unconfirmed' },
    }, ITEM)).toEqual({
      kind: 'ack', targetId: 'user', actionId: ACTION_ID,
      reply: { actionId: ACTION_ID, status: 'unconfirmed' },
    })
  })
})

describe('unwrapEvent', () => {
  it('ホストの包みから送信者を取り出し、直接の payload では送信者なしとする', () => {
    const payload = { itemId: ITEM, kind: 'commit', rev: 1 }
    expect(unwrapEvent({ payload, senderId: 'user-1', timestamp: 1 }))
      .toEqual({ payload, senderId: 'user-1' })
    expect(unwrapEvent(payload)).toEqual({ payload, senderId: null })
    expect(unwrapEvent({ payload })).toEqual({ payload, senderId: null })
    expect(unwrapEvent(null)).toBeNull()
  })
})

describe('resolveActorName', () => {
  it('既に参加している名前を presence より優先し、presence が無ければ payload で補う', () => {
    expect(resolveActorName({
      known: '一郎', presence: '別の名前', payload: '操作者の名前', fallback: 'p1',
    })).toBe('一郎')
    expect(resolveActorName({ presence: null, payload: '操作者の名前', fallback: 'p1' }))
      .toBe('操作者の名前')
    expect(resolveActorName({ fallback: 'p1' })).toBe('p1')
  })
})

describe('isAction と isReply', () => {
  it('操作と応答の形を検証する', () => {
    expect(isAction({ kind: 'join' })).toBe(true)
    expect(isAction({ kind: 'play' })).toBe(false)
    expect(isReply({ actionId: ACTION_ID, status: 'applied' })).toBe(true)
    expect(isReply({ actionId: ACTION_ID, status: 'unknown' })).toBe(false)
    expect(isReply({ actionId: ACTION_ID })).toBe(false)
  })
})
