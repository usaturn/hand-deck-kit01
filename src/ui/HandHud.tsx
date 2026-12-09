import { useEffect, useRef, useState } from 'react'
import { Container, Text, type FontFamilies } from '@react-three/uikit'
import { cardCodeOf } from '../game/cards'
import { MAX_PLAYERS } from '../game/limits'
import type { Action } from '../game/types'
import type { CardSession } from '../sync/useCardSession'
import { CardFace } from './CardFace'
import { PanelButton } from './PanelButton'
import {
  COLORS, HUD_PIXEL_SIZE, PANEL_HEIGHT, PANEL_WIDTH, describeRejection,
} from './theme'

type HandBodyProps = {
  session: CardSession
  depthTest?: boolean
  gmOpen?: boolean
  onToggleGm?: () => void
}

/**
 * 全員の手札。自分のカードを選んで、場に出す・捨てる・渡す・公開を切り替える。
 * 上限を超えた人は捨てる操作だけを有効にする。
 */
/** 画面に一度に出す参加者の行数。スクロールに頼らず、前へ／次へで全員に届くようにする。 */
const PLAYERS_PER_PAGE = 2

export function HandBody({ session, depthTest = false, gmOpen = false, onToggleGm }: HandBodyProps) {
  const state = session.state
  const local = session.localUser
  const own = state && local ? state.players.find(player => player.id === local.id) : undefined
  const ownHand = own?.hand ?? []
  const ownHandKey = ownHand.join('|')
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [passMode, setPassMode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [page, setPage] = useState(0)
  const busyRef = useRef(false)

  const players = state?.players ?? []
  const ownIndex = local ? players.findIndex(player => player.id === local.id) : -1
  const pageCount = Math.max(1, Math.ceil(players.length / PLAYERS_PER_PAGE))
  const safePage = Math.min(page, pageCount - 1)

  // 自分が加わったら自分の行を含むページへ移す（XRift ではスクロールで届かないため）。
  useEffect(() => {
    if (ownIndex >= 0) setPage(Math.floor(ownIndex / PLAYERS_PER_PAGE))
  }, [ownIndex])

  // 場に出す・渡すなどで手札から消えたカードを選択から外す。
  useEffect(() => {
    setSelected(previous => {
      const next = new Set([...previous].filter(cardId => ownHand.includes(cardId)))
      return next.size === previous.size ? previous : next
    })
  }, [ownHandKey])

  const selectedIds = [...selected].filter(cardId => ownHand.includes(cardId))
  const selectedCount = selectedIds.length
  const ready = session.synced && session.gmOnline && !session.pending && !busy
  const canAct = ready && !!local && !!state
  const totalHand = state ? state.players.reduce((sum, player) => sum + player.hand.length, 0) : 0

  const finish = (reply: { status: string; code?: string }): boolean => {
    if (reply.status === 'applied') return true
    if (reply.status === 'unconfirmed') {
      setMessage('送信を確認できませんでした。少し待ってからもう一度お試しください。')
    } else {
      setMessage(describeRejection(reply.code))
    }
    return false
  }

  const runSequential = async (actions: Action[]): Promise<boolean> => {
    if (busyRef.current || actions.length === 0) return false
    busyRef.current = true
    setBusy(true)
    setMessage('')
    try {
      for (const action of actions) {
        if (!finish(await session.dispatch(action))) return false
      }
      return true
    } catch {
      setMessage('通信に失敗しました。もう一度お試しください。')
      return false
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const forget = (cardIds: readonly string[]) => {
    setSelected(previous => {
      const next = new Set(previous)
      for (const cardId of cardIds) next.delete(cardId)
      return next
    })
  }

  const toggleSelect = (cardId: string) => {
    setSelected(previous => {
      const next = new Set(previous)
      if (next.has(cardId)) next.delete(cardId)
      else next.add(cardId)
      return next
    })
  }

  const join = () => {
    void runSequential([{ kind: 'join' }])
  }

  const play = () => {
    if (selectedIds.length !== 1) return
    const ids = selectedIds
    void runSequential([{ kind: 'play', cardId: ids[0] }]).then(accepted => {
      if (accepted) forget(ids)
    })
  }

  const discard = () => {
    const ids = selectedIds
    if (ids.length === 0) return
    void runSequential(ids.map(cardId => ({ kind: 'discard', cardId }))).then(accepted => {
      if (accepted) forget(ids)
    })
  }

  const passTo = (targetId: string) => {
    const ids = selectedIds
    if (ids.length === 0) return
    void runSequential([{ kind: 'pass', cardIds: ids, targetId }]).then(accepted => {
      if (accepted) {
        forget(ids)
        setPassMode(false)
      }
    })
  }

  const toggleReveal = () => {
    if (!own) return
    void runSequential([{ kind: 'setReveal', revealed: !own.revealed }])
  }

  const prefix = `cardgame:${state?.itemId ?? 'local'}:hand`

  return (
    <Container flexDirection="column" gap={6} flexGrow={1} overflow="hidden">
      <Text fontSize={12} color={COLORS.accent}>
        {state
          ? `手札 ${totalHand} / 上限 ${state.limit} / 山札 ${state.deck.length} / 捨て札 ${state.discard.length}`
          : '状態を待っています'}
      </Text>
      <Text fontSize={11} color={COLORS.muted}>
        {`参加 ${state?.players.length ?? 0} 人`
          + (session.synced ? '' : ' / 同期中')
          + (session.synced && !session.gmOnline ? ' / GM 不在: 操作できません' : '')
          + (session.pending || busy ? ' / 送信中' : '')}
      </Text>
      {message ? <Text fontSize={11} color={COLORS.danger}>{message}</Text> : null}

      {session.isGm && onToggleGm ? (
        <PanelButton
          id={`${prefix}:gm-toggle`}
          label={gmOpen ? 'GM設定を閉じる' : 'GM設定'}
          width={140}
          height={28}
          enabled={!!state}
          onPress={onToggleGm}
          pixelSize={HUD_PIXEL_SIZE}
          depthTest={depthTest}
        />
      ) : null}

      {!state ? (
        <Container flexDirection="column" gap={6}>
          <Text fontSize={13}>準備中です。GM の初期化を待っています。</Text>
          <PanelButton
            id={`${prefix}:sync`}
            label="再読み込み"
            width={110}
            enabled={!session.pending}
            onPress={() => session.requestSync()}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
        </Container>
      ) : null}

      {!local ? <Text fontSize={12} color={COLORS.muted}>ユーザー情報を取得しています。</Text> : null}

      {state && local && !own ? (
        <PanelButton
          id={`${prefix}:join`}
          label={state.players.length >= MAX_PLAYERS ? '満員です' : '参加する'}
          width={140}
          enabled={canAct && state.players.length < MAX_PLAYERS}
          onPress={join}
          pixelSize={HUD_PIXEL_SIZE}
          depthTest={depthTest}
        />
      ) : null}

      {state && pageCount > 1 ? (
        <Container flexDirection="row" alignItems="center" gap={6}>
          <PanelButton
            id={`${prefix}:page-prev`}
            label="前へ"
            width={64}
            height={26}
            fontSize={11}
            enabled={safePage > 0}
            onPress={() => setPage(Math.max(0, safePage - 1))}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
          <Text fontSize={11} color={COLORS.muted}>{`${safePage + 1} / ${pageCount}`}</Text>
          <PanelButton
            id={`${prefix}:page-next`}
            label="次へ"
            width={64}
            height={26}
            fontSize={11}
            enabled={safePage < pageCount - 1}
            onPress={() => setPage(Math.min(pageCount - 1, safePage + 1))}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
        </Container>
      ) : null}

      {state ? (
        <Container flexDirection="column" gap={8} flexGrow={1} overflow="hidden">
          {state.players.length === 0 ? <Text fontSize={12}>まだ参加者がいません。</Text> : null}
          {players.slice(safePage * PLAYERS_PER_PAGE, (safePage + 1) * PLAYERS_PER_PAGE).map(player => {
            const isOwn = local?.id === player.id
            const faceUp = isOwn || player.revealed
            const over = Math.max(0, player.hand.length - state.limit)
            return (
              <Container
                key={player.id}
                flexDirection="column"
                gap={4}
                padding={6}
                borderRadius={6}
                backgroundColor={isOwn ? COLORS.rowOwn : COLORS.row}
                depthTest={depthTest}
              >
                <Container flexDirection="row" alignItems="center" gap={6}>
                  <Text fontSize={14}>{`${player.name}${isOwn ? '（自分）' : ''}`}</Text>
                  <Text fontSize={11} color={COLORS.muted}>{`${player.hand.length} 枚`}</Text>
                  <Text fontSize={11} color={player.revealed ? COLORS.success : COLORS.muted}>
                    {player.revealed ? '公開' : '非公開'}
                  </Text>
                </Container>
                <Container flexDirection="row" flexWrap="wrap" gap={3}>
                  {player.hand.length === 0 ? <Text fontSize={11} color={COLORS.muted}>手札なし</Text> : null}
                  {player.hand.map(cardId => (
                    <CardFace
                      key={cardId}
                      code={cardCodeOf(cardId)}
                      hidden={!faceUp}
                      selected={isOwn && selected.has(cardId)}
                      id={`${prefix}:${player.id}:${cardId}`}
                      enabled={isOwn && canAct}
                      onPress={isOwn ? () => toggleSelect(cardId) : undefined}
                      pixelSize={HUD_PIXEL_SIZE}
                      depthTest={depthTest}
                    />
                  ))}
                </Container>
                {over > 0 ? (
                  <Text fontSize={12} color={COLORS.danger}>{`上限超過: あと ${over} 枚捨ててください`}</Text>
                ) : null}
                {isOwn ? (
                  <Container flexDirection="column" gap={4}>
                    {passMode ? (
                      <Container flexDirection="column" gap={4}>
                        <Text fontSize={11} color={COLORS.accent}>{`渡す相手を選んでください（選択 ${selectedCount} 枚）`}</Text>
                        <Container flexDirection="row" flexWrap="wrap" gap={4}>
                          {state.players.filter(target => target.id !== player.id).map(target => (
                            <PanelButton
                              key={target.id}
                              id={`${prefix}:pass:${target.id}`}
                              label={target.name}
                              width={100}
                              height={30}
                              fontSize={11}
                              enabled={ready && selectedCount > 0}
                              onPress={() => passTo(target.id)}
                              pixelSize={HUD_PIXEL_SIZE}
                              depthTest={depthTest}
                            />
                          ))}
                          <PanelButton
                            id={`${prefix}:pass-cancel`}
                            label="キャンセル"
                            width={100}
                            height={30}
                            fontSize={11}
                            enabled
                            onPress={() => setPassMode(false)}
                            pixelSize={HUD_PIXEL_SIZE}
                            depthTest={depthTest}
                          />
                        </Container>
                      </Container>
                    ) : (
                      <>
                        <Container flexDirection="row" flexWrap="wrap" gap={4}>
                          <PanelButton
                            id={`${prefix}:play`}
                            label="場に出す"
                            width={90}
                            height={30}
                            fontSize={11}
                            enabled={canAct && over === 0 && selectedCount === 1}
                            onPress={play}
                            pixelSize={HUD_PIXEL_SIZE}
                            depthTest={depthTest}
                          />
                          <PanelButton
                            id={`${prefix}:discard`}
                            label="捨てる"
                            width={90}
                            height={30}
                            fontSize={11}
                            enabled={ready && selectedCount > 0}
                            onPress={discard}
                            pixelSize={HUD_PIXEL_SIZE}
                            depthTest={depthTest}
                          />
                          <PanelButton
                            id={`${prefix}:pass`}
                            label="渡す"
                            width={90}
                            height={30}
                            fontSize={11}
                            enabled={canAct && over === 0 && selectedCount > 0 && state.players.length > 1}
                            onPress={() => setPassMode(true)}
                            pixelSize={HUD_PIXEL_SIZE}
                            depthTest={depthTest}
                          />
                          <PanelButton
                            id={`${prefix}:reveal`}
                            label={player.revealed ? '非公開にする' : '公開する'}
                            width={110}
                            height={30}
                            fontSize={11}
                            enabled={canAct && over === 0}
                            onPress={toggleReveal}
                            pixelSize={HUD_PIXEL_SIZE}
                            depthTest={depthTest}
                          />
                        </Container>
                        <Text fontSize={10} color={COLORS.muted}>{`カードをタップして選択（選択 ${selectedCount} 枚）`}</Text>
                      </>
                    )}
                  </Container>
                ) : null}
              </Container>
            )
          })}
        </Container>
      ) : null}
    </Container>
  )
}

/** 左パネル。手札の見出しと全員分の手札をまとめた 1 枚。 */
export function HandHud({ session, fonts, depthTest = false, gmOpen = false, onToggleGm }: {
  session: CardSession
  fonts: FontFamilies
  depthTest?: boolean
  gmOpen?: boolean
  onToggleGm?: () => void
}) {
  return (
    <Container
      sizeX={PANEL_WIDTH * HUD_PIXEL_SIZE}
      sizeY={PANEL_HEIGHT * HUD_PIXEL_SIZE}
      pixelSize={HUD_PIXEL_SIZE}
      depthTest={depthTest}
      renderOrder={1000}
      overflow="hidden"
    >
      <Container
        fontFamilies={fonts}
        sizeX={PANEL_WIDTH}
        sizeY={PANEL_HEIGHT}
        flexShrink={0}
        padding={10}
        gap={8}
        flexDirection="column"
        backgroundColor={COLORS.panel}
        fontFamily="ja"
        depthTest={depthTest}
        renderOrder={1000}
        {...{ '*': { color: COLORS.text, fontFamily: 'ja' } }}
      >
        <Text fontSize={18}>手札</Text>
        <HandBody session={session} depthTest={depthTest} gmOpen={gmOpen} onToggleGm={onToggleGm} />
      </Container>
    </Container>
  )
}
