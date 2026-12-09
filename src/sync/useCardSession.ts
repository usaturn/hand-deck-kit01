import { useEffect, useMemo, useRef, useState } from 'react'
import {
  useInstanceEventContext,
  useInstanceStateContext,
  useItem,
  useServerClock,
  useUsers,
} from '@xrift/world-components'
import { shuffleWithRandom } from '../game/deck'
import { applyAction, initialState } from '../game/reducer'
import type { Action, GameState, IncomingEvent, Reply } from '../game/types'
import { isRecord, validateAction, validateGameState } from '../game/validation'
import { resolveActorName, unwrapEvent, validateIncomingEvent } from './protocol'

/** 非 GM の操作が ack を待つ時間。過ぎたら未確認として返し、状態は変えない。 */
const ACK_TIMEOUT_MS = 8_000

const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz'

/** 12 文字の base36 を作る。同じ操作の再送を識別するための ID。 */
export function newActionId(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  let id = ''
  for (const byte of bytes) id += BASE36[byte % 36]
  return id
}

export type CardSession = {
  itemId: string
  state: GameState | null
  localUser: { id: string; displayName: string } | null
  gmId: string | null
  isGm: boolean
  gmOnline: boolean
  synced: boolean
  pending: boolean
  dispatch: (action: Action) => Promise<Reply>
  requestSync: () => void
}

type LocalUser = { id: string; displayName: string }

type PendingEntry = {
  resolve: (reply: Reply) => void
  timer: ReturnType<typeof setTimeout>
}

/**
 * カードゲームの同期。GM（アイテムの設置者）だけが状態を書き、
 * ほかのプレイヤーはイベントで操作を送って ack を待つ。
 */
export function useCardSession(): CardSession {
  const { id: itemId, placedBy } = useItem()
  const gmId = placedBy?.id ?? null
  const stateContext = useInstanceStateContext()
  const eventContext = useInstanceEventContext()
  const { localUser: rawLocalUser, remoteUsers } = useUsers()
  const { now } = useServerClock()

  const stateKey = `cardgame:${encodeURIComponent(itemId)}:state`
  const eventName = `cardgame:${encodeURIComponent(itemId)}:events`

  const localUser = useMemo<LocalUser | null>(
    () => (rawLocalUser ? { id: rawLocalUser.id, displayName: rawLocalUser.displayName } : null),
    [rawLocalUser],
  )
  const isGm = localUser !== null && gmId !== null && localUser.id === gmId
  const users = useMemo(() => {
    const map = new Map<string, LocalUser>()
    if (localUser) map.set(localUser.id, localUser)
    for (const user of remoteUsers) map.set(user.id, { id: user.id, displayName: user.displayName })
    return [...map.values()]
  }, [localUser, remoteUsers])
  const gmOnline = isGm || (gmId !== null && users.some(user => user.id === gmId))

  const [state, setState] = useState<GameState | null>(null)
  const [synced, setSynced] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)
  const stateRef = useRef<GameState | null>(null)
  const syncedRef = useRef(false)
  const pendingRef = useRef(new Map<string, PendingEntry>())

  // イベントハンドラは登録したまま最新の Context とユーザーを見たいので、描画ごとに差し替える。
  const latest = useRef({
    stateContext, eventContext, users, localUser, now, itemId, gmId, isGm, stateKey, eventName,
  })
  latest.current = { stateContext, eventContext, users, localUser, now, itemId, gmId, isGm, stateKey, eventName }

  const storeState = (next: GameState | null) => {
    stateRef.current = next
    setState(next)
  }
  const storeSynced = (next: boolean) => {
    syncedRef.current = next
    setSynced(next)
  }

  /**
   * 状態キーを読み直す。壊れた値や別アイテム・別 GM の状態は採用しない。
   * 状態が無い、または検証できない値のときは、GM だけが初期状態で置き直す
   * （旧形式や設置者の変更で全員が「準備中」のまま戻れなくなるのを防ぐ）。
   */
  const refreshState = () => {
    const current = latest.current
    const raw = current.stateContext.states.get(current.stateKey)
    const stored = raw === undefined ? null : validateGameState(raw, current.itemId, current.gmId)
    if (stored) {
      storeState(stored)
      storeSynced(true)
      return
    }
    if (!current.isGm) return
    const initial = initialState(current.itemId, current.gmId)
    try {
      current.stateContext.sendState(current.stateKey, initial)
    } catch {
      storeSynced(false)
      return
    }
    storeState(initial)
    storeSynced(true)
    // 初期状態を書いただけでは非 GM は気付けない。先に待機していたタブへ commit を出す。
    try {
      current.eventContext.emit(current.eventName, {
        itemId: current.itemId, kind: 'commit', rev: initial.rev,
      })
    } catch {
      // commit が届かなくても、次の読み直しで追いつく。
    }
  }

  const ensureState = (): GameState | null => {
    if (stateRef.current) return stateRef.current
    refreshState()
    return stateRef.current
  }

  // 遅れてインスタンス状態が届く環境（開発用の snapshot や、参加直後の同期）に備え、
  // 同期できるまでの間だけ 1 秒ごとに読み直す。
  const refreshRef = useRef(refreshState)
  refreshRef.current = refreshState
  useEffect(() => {
    if (synced) return
    const timer = setInterval(() => {
      if (!syncedRef.current) refreshRef.current()
    }, 1000)
    return () => clearInterval(timer)
  }, [synced])

  const settle = (actionId: string, reply: Reply) => {
    const entry = pendingRef.current.get(actionId)
    if (!entry) return
    pendingRef.current.delete(actionId)
    clearTimeout(entry.timer)
    setPendingCount(pendingRef.current.size)
    entry.resolve(reply)
  }

  const ackReply = (targetId: string, actionId: string, reply: Reply) => {
    const current = latest.current
    try {
      current.eventContext.emit(current.eventName, {
        itemId: current.itemId, kind: 'ack', targetId, actionId, reply,
      })
    } catch {
      // ack を送れなくても GM の状態は変えない。操作者はタイムアウトで未確認を受け取る。
    }
  }

  /** GM: 受信した操作を検証して適用する。イベントハンドラ内で await しない。 */
  const handleIncomingAction = (
    event: Extract<IncomingEvent, { kind: 'action' }>,
    senderId: string | null,
    payload: unknown,
  ) => {
    const current = latest.current
    if (!current.isGm) return
    // 送信者はサーバー設定を優先する。開発用トランスポートは payload.actorId に載せる。
    const fallback = isRecord(payload) && typeof payload.actorId === 'string' && payload.actorId.length <= 128
      ? payload.actorId
      : null
    const actorId = senderId ?? fallback
    if (!actorId) return

    const existing = ensureState()
    if (!existing) {
      ackReply(actorId, event.actionId, { actionId: event.actionId, status: 'rejected', code: 'notSynced' })
      return
    }
    // ホストの再配信で同じ操作が届いても二重に適用しない。
    if (existing.recent.includes(event.actionId)) {
      ackReply(actorId, event.actionId, { actionId: event.actionId, status: 'applied' })
      return
    }
    // 送信者 ID が分かっていれば、presence の反映待ちで正規の操作を拒否しない。
    // 名前は状態の参加者名を最優先し、presence や payload は補助にだけ使う。
    const known = existing.players.find(player => player.id === actorId)
    const presence = current.users.find(user => user.id === actorId)
    const payloadName = isRecord(payload) && typeof payload.actorName === 'string'
      && payload.actorName.length <= 128
      ? payload.actorName
      : null
    const name = resolveActorName({
      known: known?.name,
      presence: presence?.displayName ?? null,
      payload: payloadName,
      fallback: actorId,
    })
    const result = applyAction(existing, { id: actorId, name }, event.action, {
      now: current.now(), actionId: event.actionId, shuffle: shuffleWithRandom,
    })
    if (!result.accepted) {
      ackReply(actorId, event.actionId, {
        actionId: event.actionId, status: 'rejected', ...(result.code ? { code: result.code } : {}),
      })
      return
    }
    try {
      current.stateContext.sendState(current.stateKey, result.state)
    } catch {
      // 送信に失敗した状態は確定として扱わない。以前の状態をそのまま残す。
      ackReply(actorId, event.actionId, { actionId: event.actionId, status: 'unconfirmed', code: 'writeFailed' })
      return
    }
    storeState(result.state)
    storeSynced(true)
    try {
      current.eventContext.emit(current.eventName, {
        itemId: current.itemId, kind: 'commit', rev: result.state.rev, actionId: event.actionId,
      })
    } catch {
      // commit が届かなくても、状態キーは更新済みなので次の読み直しで追いつく。
    }
    ackReply(actorId, event.actionId, { actionId: event.actionId, status: 'applied' })
  }

  /** 非 GM: commit を受けたら状態キーを読み直す。 */
  const handleCommit = () => {
    if (latest.current.isGm) return
    refreshState()
  }

  /** 非 GM: 自分宛ての ack で待っている操作を解決する。 */
  const handleAck = (event: Extract<IncomingEvent, { kind: 'ack' }>) => {
    const current = latest.current
    if (!current.localUser) return
    if (event.targetId !== current.localUser.id) return
    settle(event.actionId, event.reply)
  }

  const handlerRef = useRef<(data: unknown) => void>(() => {})
  handlerRef.current = (data: unknown) => {
    const unwrapped = unwrapEvent(data)
    if (!unwrapped) return
    const event = validateIncomingEvent(unwrapped.payload, latest.current.itemId)
    if (!event) return
    switch (event.kind) {
      case 'action':
        handleIncomingAction(event, unwrapped.senderId, unwrapped.payload)
        break
      case 'commit':
        // commit は GM だけが出す。送信者が分かる場合は GM 以外を無視する。
        if (unwrapped.senderId !== null && unwrapped.senderId !== latest.current.gmId) break
        handleCommit()
        break
      case 'ack':
        // ack も GM だけが出す。他人の ack で待機中の操作を解決しない。
        if (unwrapped.senderId !== null && unwrapped.senderId !== latest.current.gmId) break
        handleAck(event)
        break
    }
  }

  useEffect(
    () => eventContext.subscribe(eventName, data => handlerRef.current(data)),
    [eventContext, eventName],
  )

  // マウント時とアイテム・GM の変化時に読み直す。GM で状態が無ければ初期状態を書く。
  useEffect(() => {
    storeState(null)
    storeSynced(false)
    refreshState()
    // refreshState は latest.current を読む。Context の同一性で再実行し続けないよう依存から外す。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, gmId, isGm, stateKey])

  // アンマウント時に待機中の操作を未確認で返し、タイマーを残さない。
  useEffect(() => () => {
    for (const [actionId, entry] of pendingRef.current) {
      clearTimeout(entry.timer)
      entry.resolve({ actionId, status: 'unconfirmed', code: 'disposed' })
    }
    pendingRef.current.clear()
  }, [])

  const dispatch = (action: Action): Promise<Reply> => {
    const actionId = newActionId()
    if (!localUser) return Promise.resolve({ actionId, status: 'rejected', code: 'unknownIdentity' })
    const validated = validateAction(action)
    if (!validated) return Promise.resolve({ actionId, status: 'rejected', code: 'invalidAction' })

    if (isGm) {
      const existing = ensureState()
      if (!existing) return Promise.resolve({ actionId, status: 'rejected', code: 'notSynced' })
      const result = applyAction(existing, { id: localUser.id, name: localUser.displayName }, validated, {
        now: now(), actionId, shuffle: shuffleWithRandom,
      })
      if (!result.accepted) {
        return Promise.resolve({
          actionId, status: 'rejected', ...(result.code ? { code: result.code } : {}),
        })
      }
      try {
        stateContext.sendState(stateKey, result.state)
      } catch {
        return Promise.resolve({ actionId, status: 'unconfirmed', code: 'writeFailed' })
      }
      storeState(result.state)
      storeSynced(true)
      try {
        eventContext.emit(eventName, { itemId, kind: 'commit', rev: result.state.rev, actionId })
      } catch {
        // 状態キーは更新済み。ほかのプレイヤーは次の読み直しで追いつく。
      }
      return Promise.resolve({ actionId, status: 'applied' })
    }

    if (gmId === null) return Promise.resolve({ actionId, status: 'rejected', code: 'gmUnknown' })
    if (!gmOnline) return Promise.resolve({ actionId, status: 'rejected', code: 'gmOffline' })
    if (!syncedRef.current) return Promise.resolve({ actionId, status: 'rejected', code: 'notSynced' })

    return new Promise<Reply>(resolve => {
      const timer = setTimeout(() => settle(actionId, { actionId, status: 'unconfirmed' }), ACK_TIMEOUT_MS)
      pendingRef.current.set(actionId, { resolve, timer })
      setPendingCount(pendingRef.current.size)
      try {
        eventContext.emit(eventName, {
          itemId, actorId: localUser.id, actorName: localUser.displayName,
          kind: 'action', actionId, action: validated,
        })
      } catch {
        settle(actionId, { actionId, status: 'unconfirmed', code: 'sendFailed' })
      }
    })
  }

  return {
    itemId,
    state,
    localUser,
    gmId,
    isGm,
    gmOnline,
    synced,
    pending: pendingCount > 0,
    dispatch,
    requestSync: refreshState,
  }
}
