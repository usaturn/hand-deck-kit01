/**
 * 開発用ハーネスの Provider 群。
 *
 * 本番は XRift が SDK の Context を注入するが、ローカルの `npm run dev` では
 * 何も注入されない。ここでは BroadcastChannel のトランスポートを
 * XRiftProvider に渡し、2 つのタブを別プレイヤーとして動かせるようにする。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ItemProvider,
  XRiftProvider,
  type ConfirmContextValue,
  type ConfirmOptions,
  type PlayerMovement,
  type TextInputContextValue,
  type TextInputRequest,
  type User,
  type UsersContextValue,
} from '@xrift/world-components'
import { createDevTransport } from './transport'

const query = new URLSearchParams(location.search)

/** 配置 ID（?item=、既定は dev-item） */
export const devItemId = query.get('item') ?? 'dev-item'

const devUserId = query.get('user') ?? 'gm'

/** このタブのプレイヤー（?user= と ?name=） */
export const devLocalUser: User = {
  id: devUserId,
  displayName: query.get('name') ?? devUserId,
  avatarUrl: null,
  isGuest: false,
}

/**
 * ?gm の指定。未指定（null）なら、ほかのタブが名乗る GM を引き継ぐ。
 * `?gm=null` と明示したタブだけ GM 不在として扱う。
 */
const rawGm = query.get('gm')
export const devAdoptGm = rawGm === null
export const devExplicitGmId = rawGm === null || rawGm === 'null' ? null : rawGm

export const devTransport = createDevTransport({
  itemId: devItemId,
  user: devLocalUser,
  gmId: devExplicitGmId,
  adoptGm: devAdoptGm,
})

/** 移動は固定位置にする（HUD の距離判定だけ満たせばよい） */
const devMovement: PlayerMovement = {
  position: { x: 0, y: 1.6, z: 4 },
  direction: { x: 0, z: 0 },
  horizontalSpeed: 0,
  verticalSpeed: 0,
  rotation: { yaw: 0, pitch: 0 },
  isGrounded: true,
  isJumping: false,
}

export function DevProviders({ children }: { children: ReactNode }) {
  const [booted, setBooted] = useState(false)
  const [presenceVersion, setPresenceVersion] = useState(0)
  const [input, setInput] = useState<TextInputRequest | null>(null)
  const [confirmation, setConfirmation] = useState<{
    options: ConfirmOptions
    resolve: (confirmed: boolean) => void
  } | null>(null)

  useEffect(() => {
    let alive = true
    void devTransport.ready.then(() => {
      if (alive) setBooted(true)
    })
    const unsubscribe = devTransport.subscribeUsers(() =>
      setPresenceVersion(version => version + 1),
    )
    const onPageHide = () => devTransport.close()
    window.addEventListener('pagehide', onPageHide)
    return () => {
      alive = false
      window.removeEventListener('pagehide', onPageHide)
      unsubscribe()
    }
  }, [])

  // setPresenceVersion で再描画されたタイミングで一覧を作り直す
  const users = useMemo<UsersContextValue>(() => {
    const known = devTransport.users()
    return {
      localUser: devLocalUser,
      remoteUsers: known.filter(user => user.id !== devLocalUser.id),
      getMovement: userId =>
        known.some(user => user.id === userId) ? devMovement : undefined,
      getLocalMovement: () => devMovement,
    }
  }, [presenceVersion])

  const confirmContext = useMemo<ConfirmContextValue>(
    () => ({
      requestConfirm: options =>
        new Promise<boolean>(resolve => setConfirmation({ options, resolve })),
    }),
    [],
  )

  const textInputContext = useMemo<TextInputContextValue>(
    () => ({
      requestTextInput: request => setInput(request),
      isActive: input !== null,
    }),
    [input],
  )

  // ほかのタブの presence が更新されたら GM の引き継ぎ結果も作り直す。
  const gmId = useMemo(() => devTransport.sharedGmId(), [presenceVersion])
  const placedBy = gmId
    ? {
        id: gmId,
        displayName: null,
        avatarUrl: null,
        isLocalUser: gmId === devLocalUser.id,
      }
    : null

  return (
    <>
      <div style={headingStyle}>
        開発用ハーネス / {devLocalUser.displayName}（{devLocalUser.id}）
        {gmId === null
          ? ' / GM 不在'
          : gmId === devLocalUser.id
            ? ' / GM'
            : ` / GM: ${gmId}`}
        {' / 配置: '}
        {devItemId}
        <br />
        WASD で移動 / 右ドラッグで視点 / F で飛行（Space 上・Shift 下）
      </div>
      {booted ? (
        <XRiftProvider
          baseUrl="/"
          instanceStateImplementation={devTransport.stateContext}
          instanceEventImplementation={devTransport.eventContext}
          usersImplementation={users}
          confirmImplementation={confirmContext}
          textInputImplementation={textInputContext}
        >
          <ItemProvider id={devItemId} placedBy={placedBy}>
            {children}
          </ItemProvider>
        </XRiftProvider>
      ) : (
        <div style={headingStyle}>接続中…</div>
      )}
      {input && (
        <TextInputDialog
          request={input}
          onClose={() => setInput(null)}
        />
      )}
      {confirmation && (
        <ConfirmDialog
          options={confirmation.options}
          onResolve={confirmed => {
            const resolve = confirmation.resolve
            setConfirmation(null)
            resolve(confirmed)
          }}
        />
      )}
    </>
  )
}

function TextInputDialog({
  request,
  onClose,
}: {
  request: TextInputRequest
  onClose: () => void
}) {
  return (
    <div role="dialog" aria-label="テキスト入力" style={overlayStyle}>
      <form
        key={request.id}
        onSubmit={event => {
          event.preventDefault()
          const value = new FormData(event.currentTarget).get('value')
          onClose()
          if (typeof value === 'string') request.onSubmit(value)
        }}
      >
        <p style={labelStyle}>{request.placeholder ?? 'テキストを入力'}</p>
        <textarea
          autoFocus
          aria-label="入力"
          name="value"
          defaultValue={request.initialValue ?? ''}
          maxLength={request.maxLength}
          rows={5}
          style={textAreaStyle}
        />
        <div style={buttonRowStyle}>
          <button type="submit">送信</button>
          <button
            type="button"
            onClick={() => {
              onClose()
              request.onCancel?.()
            }}
          >
            キャンセル
          </button>
        </div>
      </form>
    </div>
  )
}

function ConfirmDialog({
  options,
  onResolve,
}: {
  options: ConfirmOptions
  onResolve: (confirmed: boolean) => void
}) {
  return (
    <div role="dialog" aria-label="確認" style={overlayStyle}>
      {options.title && <h2 style={labelStyle}>{options.title}</h2>}
      <p style={{ marginBottom: 16, whiteSpace: 'pre-wrap' }}>{options.message}</p>
      <div style={buttonRowStyle}>
        <button onClick={() => onResolve(true)}>
          {options.confirmLabel ?? '確認する'}
        </button>
        <button onClick={() => onResolve(false)}>
          {options.cancelLabel ?? 'キャンセル'}
        </button>
      </div>
    </div>
  )
}

const headingStyle = {
  position: 'absolute' as const,
  top: 8,
  left: 8,
  zIndex: 5,
  padding: '8px 12px',
  borderRadius: 6,
  background: 'rgba(10, 16, 24, 0.78)',
  color: '#e8eef5',
  fontFamily: 'system-ui, sans-serif',
  fontSize: 14,
  lineHeight: 1.4,
  pointerEvents: 'none' as const,
}

const overlayStyle = {
  position: 'fixed' as const,
  left: '50%',
  top: '22%',
  transform: 'translateX(-50%)',
  zIndex: 10,
  width: 'min(560px, 88vw)',
  padding: 24,
  borderRadius: 10,
  background: '#ffffff',
  color: '#111827',
  fontFamily: 'system-ui, sans-serif',
  boxShadow: '0 18px 48px rgba(0, 0, 0, 0.35)',
}

const labelStyle = { marginBottom: 8, fontWeight: 600 }

const textAreaStyle = {
  width: '100%',
  padding: 8,
  font: 'inherit',
  color: '#111827',
  background: '#f9fafb',
  border: '1px solid #cbd5e1',
  borderRadius: 6,
}

const buttonRowStyle = {
  display: 'flex',
  gap: 8,
  marginTop: 12,
  justifyContent: 'flex-end',
}
