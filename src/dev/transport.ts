/**
 * 開発用ハーネス: ブラウザの複数タブで同じアイテム状態を共有する。
 *
 * BroadcastChannel で状態とイベントを配るだけで、サーバーも永続化も持たない。
 * 本番のアイテム（Module Federation で公開する ./Item）からは読み込まれない。
 */
import type {
  InstanceEventContextValue,
  InstanceStateContextValue,
  User,
} from '@xrift/world-components'

/** 生存通知を送る間隔 */
const HEARTBEAT_MS = 1_000
/** この時間を超えて通知が来ないタブは閉じたものとして扱う */
const PEER_TIMEOUT_MS = 3_500
/** 他のタブが居ないときに起動を待ち続けないための猶予 */
const BOOTSTRAP_FALLBACK_MS = 300

type DevMessage =
  | { kind: 'hello'; clientId: string; user: User | null; gmId: string | null }
  | { kind: 'presence'; clientId: string; user: User | null; gmId: string | null }
  | { kind: 'bye'; clientId: string }
  | {
      kind: 'snapshot'
      clientId: string
      target: string
      booted: boolean
      states: [string, unknown][]
      users: [string, User | null][]
      gms: [string, string | null][]
    }
  | { kind: 'state'; clientId: string; key: string; value: unknown }
  | { kind: 'event'; clientId: string; name: string; data: unknown }

export type DevTransport = {
  /** 既存タブから snapshot を受けて起動できるようになったら解決する */
  ready: Promise<void>
  stateContext: InstanceStateContextValue
  eventContext: InstanceEventContextValue
  /** 共有チャンネル上に見えているユーザー（自分を含む） */
  users: () => User[]
  /**
   * 全タブで一致させる GM の ID。?gm を指定したタブがあればその値、
   * 無ければほかのタブから引き継ぐ。GM 不在なら null。
   */
  sharedGmId: () => string | null
  /** ユーザー一覧が変わったときの購読。戻り値は購読解除関数 */
  subscribeUsers: (listener: () => void) => () => void
  close: () => void
}

export function createDevTransport(options: {
  itemId: string
  user: User | null
  /** ?gm で指定した GM。未指定なら null。 */
  gmId: string | null
  /** true なら ?gm の無いタブとして、ほかのタブが名乗る GM を引き継ぐ。 */
  adoptGm: boolean
}): DevTransport {
  const channel = new BroadcastChannel(`xrift-hand-deck-dev:${options.itemId}`)
  const clientId = crypto.randomUUID()
  const states = new Map<string, unknown>()
  const peers = new Map<string, { user: User | null; gmId: string | null; seen: number }>()
  const eventListeners = new Map<string, Set<(data: unknown) => void>>()
  const userListeners = new Set<() => void>()

  let closed = false
  let booted = false
  let readyResolved = false
  let resolveReady!: () => void
  const ready = new Promise<void>(resolve => {
    resolveReady = resolve
  })

  peers.set(clientId, { user: options.user, gmId: options.gmId, seen: Date.now() })

  const notifyUsers = () => {
    if (closed) return
    for (const listener of [...userListeners]) listener()
  }

  const finishReady = () => {
    if (readyResolved) return
    readyResolved = true
    booted = true
    resolveReady()
  }

  const notePeer = (id: string, user: User | null, gmId: string | null) => {
    const previous = peers.get(id)
    const changed =
      !previous ||
      previous.user?.id !== user?.id ||
      previous.user?.displayName !== user?.displayName ||
      previous.gmId !== gmId
    peers.set(id, { user, gmId, seen: Date.now() })
    if (changed) notifyUsers()
  }

  const dispatch = (name: string, data: unknown) => {
    const listeners = eventListeners.get(name)
    if (!listeners) return
    const value = structuredClone(data)
    for (const listener of [...listeners]) listener(value)
  }

  const post = (message: DevMessage) => {
    if (closed) return
    channel.postMessage(message)
  }

  const receive = (message: DevMessage) => {
    if (closed) return
    switch (message.kind) {
      case 'state':
        states.set(message.key, structuredClone(message.value))
        return
      case 'event':
        dispatch(message.name, message.data)
        return
      case 'hello':
      case 'presence': {
        notePeer(message.clientId, message.user, message.gmId)
        if (message.kind === 'hello') {
          post({
            kind: 'snapshot',
            clientId,
            target: message.clientId,
            booted: readyResolved,
            states: [...states],
            users: [...peers].map(([id, peer]) => [id, peer.user]),
            gms: [...peers].map(([id, peer]) => [id, peer.gmId]),
          })
        }
        return
      }
      case 'snapshot': {
        if (message.target !== clientId) return
        const gmById = new Map(message.gms)
        for (const [id, user] of message.users) notePeer(id, user, gmById.get(id) ?? null)
        // 起動後に届いた snapshot でも、まだ持っていないキーだけは取り込む。
        // 既にある状態は、より新しい state メッセージを上書きしない。
        if (message.booted) {
          for (const [key, value] of message.states) {
            if (!states.has(key)) states.set(key, structuredClone(value))
          }
          if (!readyResolved) finishReady()
        }
        return
      }
      case 'bye': {
        peers.delete(message.clientId)
        notifyUsers()
        return
      }
    }
  }

  channel.onmessage = event => receive(event.data as DevMessage)

  // 新しいタブ: 既存タブへ現在の状態を尋ねる
  post({ kind: 'hello', clientId, user: options.user, gmId: options.gmId })
  const fallback = setTimeout(finishReady, BOOTSTRAP_FALLBACK_MS)

  const heartbeat = setInterval(() => {
    if (closed) return
    post({ kind: booted ? 'presence' : 'hello', clientId, user: options.user, gmId: options.gmId })
    const now = Date.now()
    let changed = false
    for (const [id, peer] of [...peers]) {
      if (id === clientId) continue
      if (now - peer.seen > PEER_TIMEOUT_MS) {
        peers.delete(id)
        changed = true
      }
    }
    if (changed) notifyUsers()
  }, HEARTBEAT_MS)

  return {
    ready,
    stateContext: {
      states,
      sendState: (key, value) => {
        if (closed) return
        const snapshot = structuredClone(value)
        states.set(key, snapshot)
        post({ kind: 'state', clientId, key, value: snapshot })
      },
    },
    eventContext: {
      subscribe: (name, listener) => {
        let listeners = eventListeners.get(name)
        if (!listeners) {
          listeners = new Set()
          eventListeners.set(name, listeners)
        }
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
      emit: (name, data) => {
        if (closed) return
        // 開発用なので送信者にも届ける。本番の SDK では送信者には届かない想定。
        dispatch(name, data)
        post({ kind: 'event', clientId, name, data: structuredClone(data) })
      },
    },
    users: () => {
      const byId = new Map<string, User>()
      for (const peer of peers.values()) {
        if (peer.user) byId.set(peer.user.id, peer.user)
      }
      return [...byId.values()]
    },
    sharedGmId: () => {
      // ?gm を指定したタブはその値をそのまま使う（null 指定なら GM 不在）。
      if (!options.adoptGm) return options.gmId
      // 未指定のタブは、ほかのタブが名乗っている GM を引き継ぐ。
      // 複数あるときはタブごとに同じ結果になるよう ID の辞書順で選ぶ。
      const candidates = new Set<string>()
      for (const peer of peers.values()) {
        if (peer.gmId !== null) candidates.add(peer.gmId)
      }
      if (candidates.size > 0) return [...candidates].sort()[0] ?? null
      // どのタブも名乗っていなければ、辞書順で先頭のユーザーを GM にする。
      // 1 タブだけで開いたときも GM が決まり、複数タブでも全員が同じ結果になる。
      const userIds: string[] = []
      for (const peer of peers.values()) {
        if (peer.user) userIds.push(peer.user.id)
      }
      return userIds.sort()[0] ?? null
    },
    subscribeUsers: listener => {
      userListeners.add(listener)
      return () => {
        userListeners.delete(listener)
      }
    },
    close: () => {
      if (closed) return
      post({ kind: 'bye', clientId })
      closed = true
      clearTimeout(fallback)
      clearInterval(heartbeat)
      channel.close()
      eventListeners.clear()
      userListeners.clear()
    },
  }
}
