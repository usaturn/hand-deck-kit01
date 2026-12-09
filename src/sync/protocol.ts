import { MAX_STATE_BYTES } from '../game/limits'
import type { Action, IncomingEvent, Reply } from '../game/types'
import { isRecord, jsonBytes, validateAction } from '../game/validation'

/** 受信イベント 1 件の JSON サイズ上限。インスタンス状態の 1 値と同じ 16 KiB。 */
export const MAX_EVENT_BYTES = MAX_STATE_BYTES

const MAX_ACTION_ID_LENGTH = 64
const MAX_ID_LENGTH = 128

function isId(value: unknown, maxLength = MAX_ID_LENGTH): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength
}

/** 操作の形を検証する。未知の kind や欠けた項目は false。 */
export function isAction(value: unknown): value is Action {
  return validateAction(value) !== null
}

/**
 * 操作者の表示名を決める。presence（remoteUsers）は更新が遅れることがあるため補助にだけ使い、
 * 状態に残っている参加者名を最優先する。どれも無ければ送信者 ID を名前として扱う。
 */
export function resolveActorName(candidates: {
  known?: string
  presence?: string | null
  payload?: string | null
  fallback: string
}): string {
  return candidates.known
    ?? (candidates.presence && candidates.presence.length > 0 ? candidates.presence : null)
    ?? (candidates.payload && candidates.payload.length > 0 ? candidates.payload : null)
    ?? candidates.fallback
}

/** ack に載せる応答の形を検証する。 */
export function isReply(value: unknown): value is Reply {
  return isRecord(value)
    && isId(value.actionId, MAX_ACTION_ID_LENGTH)
    && (value.status === 'applied' || value.status === 'rejected' || value.status === 'unconfirmed')
    && (value.code === undefined || (typeof value.code === 'string' && value.code.length <= MAX_ID_LENGTH))
}

export type UnwrappedEvent = {
  payload: unknown
  /** サーバーが確定した送信者。開発用の直接 emit では付かないので null。 */
  senderId: string | null
}

/**
 * 受信データからイベント本体と送信者を取り出す。
 * ホストは `{ payload, senderId, timestamp }` で包み、開発用トランスポートは本体をそのまま渡す。
 */
export function unwrapEvent(data: unknown): UnwrappedEvent | null {
  if (data === null || data === undefined) return null
  if (isRecord(data) && 'payload' in data) {
    return { payload: data.payload, senderId: isId(data.senderId) ? data.senderId : null }
  }
  return { payload: data, senderId: null }
}

/**
 * イベント本体を検証する。itemId を渡すと、別のアイテム宛てのイベントを拒否する。
 * JSON にできない値や 16 KiB を超える値も拒否する。
 */
export function validateIncomingEvent(value: unknown, itemId?: string): IncomingEvent | null {
  if (!isRecord(value)) return null
  if (!isId(value.itemId)) return null
  if (itemId !== undefined && value.itemId !== itemId) return null
  if (jsonBytes(value) > MAX_EVENT_BYTES) return null

  switch (value.kind) {
    case 'action': {
      if (!isId(value.actionId, MAX_ACTION_ID_LENGTH)) return null
      const action = validateAction(value.action)
      return action ? { kind: 'action', actionId: value.actionId, action } : null
    }
    case 'commit': {
      if (!Number.isSafeInteger(value.rev) || (value.rev as number) < 0) return null
      if (value.actionId !== undefined && !isId(value.actionId, MAX_ACTION_ID_LENGTH)) return null
      return {
        kind: 'commit',
        rev: value.rev as number,
        ...(value.actionId !== undefined ? { actionId: value.actionId as string } : {}),
      }
    }
    case 'ack': {
      if (!isId(value.targetId) || !isId(value.actionId, MAX_ACTION_ID_LENGTH)) return null
      const reply = value.reply
      if (!isReply(reply) || reply.actionId !== value.actionId) return null
      return { kind: 'ack', targetId: value.targetId, actionId: value.actionId, reply: { ...reply } }
    }
    default:
      return null
  }
}
