import { Container, Content, Text, type FontFamilies } from '@react-three/uikit'
import { Interactable } from '@xrift/world-components'
import { JOKER, formatCard, isRed, rankOf, suitOf } from '../game/cards'
import { COLORS, HUD_PIXEL_SIZE } from './theme'

export type CardFaceProps = {
  /** カードコード（例: `AS`）。裏向きのときは省略できる。 */
  code?: string | null
  hidden?: boolean
  selected?: boolean
  width?: number
  height?: number
  pixelSize?: number
  fontFamilies?: FontFamilies
  depthTest?: boolean
  /** 押せるカードにするときの Interactable の ID。 */
  id?: string
  enabled?: boolean
  onPress?: () => void
  /** カードの下に添える短い名前（場に出したプレイヤー名など）。 */
  label?: string
  /** 画面固定の HUD では世界のオブジェクトより後に描く。 */
  renderOrder?: number
}

/**
 * トランプ 1 枚の表示。表はランクとスート、裏は暗い赤で「裏」。
 * onPress を渡すと Interactable のレイキャストで選べるようになる。
 */
export function CardFace({
  code,
  hidden = false,
  selected = false,
  width = 44,
  height = 62,
  pixelSize = HUD_PIXEL_SIZE,
  fontFamilies,
  depthTest = false,
  id,
  enabled = true,
  onPress,
  label,
  renderOrder,
}: CardFaceProps) {
  const face = !hidden && typeof code === 'string' && code.length > 0 ? code : null
  const joker = face === JOKER
  const red = face !== null && !joker && isRed(face)
  const background = hidden ? COLORS.cardBack : selected ? COLORS.cardSelected : COLORS.cardFace
  const borderColor = selected ? COLORS.selected : hidden ? COLORS.cardBackBorder : COLORS.cardFaceBorder
  const textColor = hidden ? COLORS.cardBackText : joker ? COLORS.cardJoker : red ? COLORS.cardRed : COLORS.cardBlack
  const interactionText = hidden ? '裏' : face ? formatCard(face) : 'カード'
  const rank = face && !joker ? rankOf(face) : ''
  const suit = face && !joker ? suitOf(face) : null
  const rankSize = Math.max(9, Math.floor(height * 0.27))
  const jokerSize = Math.max(8, Math.floor(width * 0.2))

  const card = (
    <Container
      width={width}
      height={height}
      flexShrink={0}
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
      backgroundColor={background}
      borderRadius={4}
      borderWidth={selected ? 3 : 1}
      borderColor={borderColor}
      fontFamilies={fontFamilies}
      fontFamily="ja"
      renderOrder={renderOrder}
      depthTest={depthTest}
      overflow="hidden"
    >
      {hidden ? (
        <Text fontFamily="ja" fontSize={Math.max(9, Math.floor(height * 0.26))} color={textColor}>裏</Text>
      ) : joker ? (
        <Text fontFamily="ja" fontSize={jokerSize} color={textColor}>JOKER</Text>
      ) : face ? (
        <Container flexDirection="column" alignItems="center" justifyContent="center">
          <Text fontFamily="ja" fontSize={rankSize} color={textColor}>{rank}</Text>
          <Text fontFamily="ja" fontSize={rankSize} color={textColor}>{suit ?? ''}</Text>
        </Container>
      ) : (
        <Text fontFamily="ja" fontSize={Math.max(9, Math.floor(height * 0.24))} color={COLORS.muted}>?</Text>
      )}
      {label ? (
        <Text fontSize={Math.max(8, Math.floor(height * 0.11))} color={COLORS.cardBlack}>{label}</Text>
      ) : null}
    </Container>
  )

  if (!onPress) return card

  return (
    <Container width={width} height={height} flexShrink={0}>
      <Content depthWrite={false} width={width} height={height} positionType="absolute" depthTest={depthTest} renderOrder={renderOrder}>
        <Interactable
          id={id ?? interactionText}
          enabled={enabled}
          interactionText={interactionText}
          onInteract={() => {
            if (enabled) onPress()
          }}
        >
          {/* 当たり判定は透明にする。不透明な箱はカードの枠線（選択表示）を覆ってしまう。 */}
          <mesh>
            <boxGeometry args={[width * pixelSize, height * pixelSize, 0.02]} />
            <meshBasicMaterial transparent opacity={0} depthTest={depthTest} depthWrite={false} />
          </mesh>
        </Interactable>
      </Content>
      {card}
    </Container>
  )
}
