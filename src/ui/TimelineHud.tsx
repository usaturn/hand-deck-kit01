import { useState } from 'react'
import { Container, Text, type FontFamilies } from '@react-three/uikit'
import { cardCodeOf } from '../game/cards'
import type { LogEntry } from '../game/types'
import type { CardSession } from '../sync/useCardSession'
import { CardFace } from './CardFace'
import { PanelButton } from './PanelButton'
import {
  COLORS, HUD_PIXEL_SIZE, LOG_KIND_LABEL, PANEL_HEIGHT, PANEL_WIDTH, formatClock,
} from './theme'

type TimelineBodyProps = {
  session: CardSession
  depthTest?: boolean
}

function entryLabel(entry: LogEntry): string {
  switch (entry.kind) {
    case 'join':
      return `参加${entry.detail ? `（${entry.detail}）` : ''}`
    case 'play':
      return '場に出す'
    case 'discard':
      return '捨てる'
    case 'pass':
      return `${entry.targetName ?? '相手'} に ${entry.detail ?? ''} 渡す`
    case 'reveal':
      return `公開範囲: ${entry.detail ?? ''}`
    case 'limit':
      return `手札上限を ${entry.detail ?? ''} に変更`
    case 'config':
      return `デッキ設定: ${entry.detail ?? ''}`
    case 'reset':
      return `リセット: ${entry.detail ?? ''}`
    default:
      return LOG_KIND_LABEL[entry.kind]
  }
}

function entryCards(entry: LogEntry): string[] {
  if (entry.cardId) return [entry.cardId]
  return entry.cardIds ?? []
}

/** 画面に一度に出す履歴の件数。スクロールに頼らず、前へ／次へで古い履歴にも届くようにする。 */
const ENTRIES_PER_PAGE = 5

/** 右パネルの履歴タイムライン。新しいものが上。前へ／次へと最新でページを送る。 */
export function TimelineBody({ session, depthTest = false }: TimelineBodyProps) {
  const state = session.state
  const entries = state ? [...state.log].reverse() : []
  const [page, setPage] = useState(0)
  const pageCount = Math.max(1, Math.ceil(entries.length / ENTRIES_PER_PAGE))
  const safePage = Math.min(page, pageCount - 1)
  const visible = entries.slice(safePage * ENTRIES_PER_PAGE, (safePage + 1) * ENTRIES_PER_PAGE)
  return (
    <Container flexDirection="column" gap={6} flexGrow={1} overflow="hidden">
      <Text fontSize={12} color={COLORS.accent}>{`履歴 ${entries.length} 件（新しい順）`}</Text>
      {!state ? <Text fontSize={12}>準備中です。</Text> : null}
      {entries.length > 0 ? (
        <Container flexDirection="row" alignItems="center" gap={6}>
          <PanelButton
            id={`cardgame:${session.itemId}:timeline:newer`}
            label="新しい方"
            width={78}
            height={26}
            fontSize={11}
            enabled={safePage > 0}
            onPress={() => setPage(Math.max(0, safePage - 1))}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
          <Text fontSize={11} color={COLORS.muted}>{`${safePage + 1} / ${pageCount}`}</Text>
          <PanelButton
            id={`cardgame:${session.itemId}:timeline:older`}
            label="古い方"
            width={78}
            height={26}
            fontSize={11}
            enabled={safePage < pageCount - 1}
            onPress={() => setPage(Math.min(pageCount - 1, safePage + 1))}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
          <PanelButton
            id={`cardgame:${session.itemId}:timeline:latest`}
            label="最新"
            width={64}
            height={26}
            fontSize={11}
            enabled={safePage > 0}
            onPress={() => setPage(0)}
            pixelSize={HUD_PIXEL_SIZE}
            depthTest={depthTest}
          />
        </Container>
      ) : null}
      {state && entries.length === 0 ? <Text fontSize={12} color={COLORS.muted}>まだ履歴がありません。</Text> : null}
      <Container flexDirection="column" gap={5} flexGrow={1} overflow="hidden">
        {visible.map(entry => {
          const cards = entryCards(entry)
          return (
            <Container
              key={entry.seq}
              flexDirection="column"
              gap={3}
              padding={5}
              borderRadius={4}
              backgroundColor={COLORS.row}
              depthTest={depthTest}
            >
              <Container flexDirection="row" alignItems="center" gap={6}>
                <Text fontSize={11} color={COLORS.muted}>{formatClock(entry.at)}</Text>
                <Text fontSize={12}>{entry.actorName}</Text>
              </Container>
              <Text fontSize={11} color={COLORS.accent}>{entryLabel(entry)}</Text>
              {cards.length > 0 ? (
                <Container flexDirection="row" flexWrap="wrap" gap={2}>
                  {cards.map((cardId, index) => (
                    <CardFace
                      key={`${cardId}:${index}`}
                      code={cardCodeOf(cardId)}
                      width={32}
                      height={44}
                      pixelSize={HUD_PIXEL_SIZE}
                      depthTest={depthTest}
                    />
                  ))}
                </Container>
              ) : null}
            </Container>
          )
        })}
      </Container>
    </Container>
  )
}

/** 履歴の見出しとタイムラインをまとめた 1 枚。 */
export function TimelineHud({ session, fonts, depthTest = false }: {
  session: CardSession
  fonts: FontFamilies
  depthTest?: boolean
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
        <Text fontSize={18}>履歴</Text>
        <TimelineBody session={session} depthTest={depthTest} />
      </Container>
    </Container>
  )
}
