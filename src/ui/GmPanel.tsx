import { useRef, useState } from 'react'
import { Container, Text, type FontFamilies } from '@react-three/uikit'
import type { TextInputRequest } from '@xrift/world-components'
import { parseCardCodeList } from '../game/cards'
import { MAX_DECKS, MAX_HAND_LIMIT, MIN_DECKS, MIN_HAND_LIMIT } from '../game/limits'
import type { Action } from '../game/types'
import type { CardSession } from '../sync/useCardSession'
import { PanelButton } from './PanelButton'
import {
  COLORS, HUD_PIXEL_SIZE, PANEL_HEIGHT, PANEL_WIDTH, compactCodeList, describeRejection,
} from './theme'

export type GmPanelProps = {
  session: CardSession
  fonts: FontFamilies
  confirm: (message: string) => Promise<boolean>
  requestTextInput: (request: TextInputRequest) => void
  depthTest?: boolean
  /** カメラ固定の HUD から開いたときに閉じるボタンを出す。 */
  onClose?: () => void
}

type Message = { text: string; tone: 'info' | 'error' }

/**
 * GM だけに表示する設定パネル。手札上限・組数・除外・追加と 2 つのリセット。
 * 組数・除外・追加は次のリセットから反映される。
 */
export function GmPanel({ session, fonts, confirm, requestTextInput, depthTest = true, onClose }: GmPanelProps) {
  const state = session.state
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)
  const busyRef = useRef(false)

  const ready = session.synced && session.gmOnline && !session.pending && !busy

  const run = async (action: Action): Promise<boolean> => {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy(true)
    setMessage(null)
    try {
      const reply = await session.dispatch(action)
      if (reply.status === 'applied') {
        setMessage({ text: '適用しました。', tone: 'info' })
        return true
      }
      if (reply.status === 'unconfirmed') {
        setMessage({ text: '送信を確認できませんでした。少し待ってからもう一度お試しください。', tone: 'error' })
      } else {
        setMessage({ text: describeRejection(reply.code), tone: 'error' })
      }
      return false
    } catch {
      setMessage({ text: '通信に失敗しました。もう一度お試しください。', tone: 'error' })
      return false
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  if (!state) {
    return (
      <Container
        sizeX={PANEL_WIDTH * HUD_PIXEL_SIZE}
        sizeY={220 * HUD_PIXEL_SIZE}
        pixelSize={HUD_PIXEL_SIZE}
        padding={12}
        gap={8}
        flexDirection="column"
        backgroundColor={COLORS.panel}
        fontFamilies={fonts}
        fontFamily="ja"
        depthTest={depthTest}
        {...{ '*': { color: COLORS.text, fontFamily: 'ja' } }}
      >
        <Text fontSize={18}>GM 設定</Text>
        <Text fontSize={12}>準備中です。GM の初期化を待っています。</Text>
      </Container>
    )
  }

  const editCodes = (field: 'excluded' | 'added') => {
    const current = field === 'excluded' ? state.config.excluded : state.config.added
    requestTextInput({
      id: `cardgame:${state.itemId}:gm:${field}`,
      placeholder: field === 'excluded' ? '例: AS, 10H, QD' : '例: JOKER',
      initialValue: current.join(', '),
      maxLength: 2048,
      onSubmit: value => {
        const parsed = parseCardCodeList(value)
        if (parsed.invalid.length > 0) {
          setMessage({ text: `解釈できない札: ${parsed.invalid.join(', ')}`, tone: 'error' })
          return
        }
        void run({
          kind: 'setDeckConfig',
          decks: state.config.decks,
          excluded: field === 'excluded' ? parsed.codes : state.config.excluded,
          added: field === 'added' ? parsed.codes : state.config.added,
        })
      },
    })
  }

  const reset = async (mode: 'keepHands' | 'clearHands') => {
    if (!ready || busyRef.current) return
    const ok = await confirm(mode === 'keepHands'
      ? '山札をリセットします。手札は残し、手札にある札を除いた山札を作り直します。よろしいですか？'
      : '全員の手札を配り直してリセットします。場・捨て札が消え、全カードで山札を作り直して全員に上限まで配ります。よろしいですか？')
    if (!ok) return
    await run({ kind: 'resetDeck', mode })
  }

  return (
    <Container
      sizeX={PANEL_WIDTH * HUD_PIXEL_SIZE}
      sizeY={PANEL_HEIGHT * HUD_PIXEL_SIZE}
      pixelSize={HUD_PIXEL_SIZE}
      depthTest={depthTest}
      overflow="hidden"
    >
      <Container
        fontFamilies={fonts}
        sizeX={PANEL_WIDTH}
        sizeY={PANEL_HEIGHT}
        flexShrink={0}
        padding={12}
        gap={8}
        flexDirection="column"
        backgroundColor={COLORS.panel}
        fontFamily="ja"
        depthTest={depthTest}
        {...{ '*': { color: COLORS.text, fontFamily: 'ja' } }}
      >
        <Container flexDirection="row" alignItems="center" gap={8}>
          <Text fontSize={18}>GM 設定</Text>
          {onClose ? (
            <PanelButton
              id={`cardgame:${state.itemId}:gm:close`}
              label="閉じる"
              width={76}
              height={26}
              fontSize={11}
              enabled
              onPress={onClose}
              pixelSize={HUD_PIXEL_SIZE}
              depthTest={depthTest}
            />
          ) : null}
        </Container>
        <Text fontSize={11} color={COLORS.muted}>
          {`同期 ${session.synced ? '済み' : '未同期'} / GM ${session.gmOnline ? 'オンライン' : '不在'}`
            + (session.pending || busy ? ' / 送信中' : '')}
        </Text>
        <Text fontSize={11} color={COLORS.accent}>
          {`参加 ${state.players.length} 人 / 山札 ${state.deck.length} 枚 / 捨て札 ${state.discard.length} 枚`}
        </Text>

        <Container flexDirection="row" alignItems="center" gap={6}>
          <Text fontSize={13} width={80}>手札上限</Text>
          <PanelButton
            id={`cardgame:${state.itemId}:gm:limit-down`}
            label="-"
            width={36}
            enabled={ready && state.limit > MIN_HAND_LIMIT}
            onPress={() => { void run({ kind: 'setHandLimit', limit: state.limit - 1 }) }}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
          <Text fontSize={16} width={40} textAlign="center">{String(state.limit)}</Text>
          <PanelButton
            id={`cardgame:${state.itemId}:gm:limit-up`}
            label="+"
            width={36}
            enabled={ready && state.limit < MAX_HAND_LIMIT}
            onPress={() => { void run({ kind: 'setHandLimit', limit: state.limit + 1 }) }}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
          <Text fontSize={11} color={COLORS.muted}>{`${MIN_HAND_LIMIT}〜${MAX_HAND_LIMIT}`}</Text>
        </Container>

        <Container flexDirection="row" alignItems="center" gap={6}>
          <Text fontSize={13} width={80}>組数</Text>
          <PanelButton
            id={`cardgame:${state.itemId}:gm:decks-down`}
            label="-"
            width={36}
            enabled={ready && state.config.decks > MIN_DECKS}
            onPress={() => {
              void run({
                kind: 'setDeckConfig',
                decks: state.config.decks - 1,
                excluded: state.config.excluded,
                added: state.config.added,
              })
            }}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
          <Text fontSize={16} width={40} textAlign="center">{String(state.config.decks)}</Text>
          <PanelButton
            id={`cardgame:${state.itemId}:gm:decks-up`}
            label="+"
            width={36}
            enabled={ready && state.config.decks < MAX_DECKS}
            onPress={() => {
              void run({
                kind: 'setDeckConfig',
                decks: state.config.decks + 1,
                excluded: state.config.excluded,
                added: state.config.added,
              })
            }}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
          <Text fontSize={11} color={COLORS.muted}>{`${MIN_DECKS}〜${MAX_DECKS} 組`}</Text>
        </Container>

        <PanelButton
          id={`cardgame:${state.itemId}:gm:excluded`}
          label={`除外: ${compactCodeList(state.config.excluded, 8)}`}
          width={PANEL_WIDTH - 24}
          height={38}
          fontSize={10}
          enabled={ready}
          onPress={() => editCodes('excluded')}
          pixelSize={HUD_PIXEL_SIZE}
          depthTest={depthTest}
        />
        <PanelButton
          id={`cardgame:${state.itemId}:gm:added`}
          label={`追加: ${compactCodeList(state.config.added, 8)}`}
          width={PANEL_WIDTH - 24}
          height={38}
          fontSize={10}
          enabled={ready}
          onPress={() => editCodes('added')}
          pixelSize={HUD_PIXEL_SIZE}
          depthTest={depthTest}
        />
        <Text fontSize={10} color={COLORS.muted}>
          除外・追加は札コードで入力します（例: AS, 10H, QD / JOKER）。組数・除外・追加の変更は、次のリセットから反映されます。
        </Text>

        <PanelButton
          id={`cardgame:${state.itemId}:gm:reset-keep`}
          label="山札をリセット（手札を残す）"
          width={PANEL_WIDTH - 24}
          height={36}
          enabled={ready}
          onPress={() => { void reset('keepHands') }}
          pixelSize={HUD_PIXEL_SIZE}
          depthTest={depthTest}
        />
        <PanelButton
          id={`cardgame:${state.itemId}:gm:reset-clear`}
          label="手札を配り直してリセット"
          width={PANEL_WIDTH - 24}
          height={36}
          enabled={ready}
          onPress={() => { void reset('clearHands') }}
          pixelSize={HUD_PIXEL_SIZE}
          depthTest={depthTest}
        />

        {message ? (
          <Text fontSize={11} color={message.tone === 'error' ? COLORS.danger : COLORS.success}>{message.text}</Text>
        ) : null}
      </Container>
    </Container>
  )
}
