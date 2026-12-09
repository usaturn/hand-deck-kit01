import { Container, Content, Text } from '@react-three/uikit'
import { Interactable } from '@xrift/world-components'
import { COLORS, HUD_PIXEL_SIZE } from './theme'

export type PanelButtonProps = {
  id: string
  label: string
  enabled: boolean
  onPress: () => void
  width?: number
  height?: number
  fontSize?: number
  /** UIKit の 1 px あたりの大きさ。当たり判定の mesh をパネルに合わせる。 */
  pixelSize?: number
  /** 表示中のタブなど、押しても状態が変わらないボタンの色。 */
  active?: boolean
  /** 画面固定 HUD では false にして、世界の物に隠れないようにする。 */
  depthTest?: boolean
}

/**
 * UIKit のボタン。当たり判定は SDK の Interactable を Content 内の mesh に付ける
 * （bcdice の PanelButton と同じ方式）。認可は操作のたびにセッション側で検証される。
 */
export function PanelButton({
  id,
  label,
  enabled,
  onPress,
  width = 110,
  height = 32,
  fontSize = 12,
  pixelSize = HUD_PIXEL_SIZE,
  active = false,
  depthTest = false,
}: PanelButtonProps) {
  const background = !enabled && !active ? COLORS.buttonDisabled : active ? COLORS.buttonActive : COLORS.button
  return (
    <Container width={width} height={height} flexShrink={0} alignItems="center" justifyContent="center">
      <Content
        depthWrite={false}
        width={width}
        height={height}
        positionType="absolute"
        color={background}
        depthTest={depthTest}
      >
        <Interactable
          id={id}
          enabled={enabled}
          interactionText={label}
          onInteract={() => {
            if (enabled) onPress()
          }}
        >
          <mesh>
            <boxGeometry args={[width * pixelSize, height * pixelSize, 0.02]} />
            <meshBasicMaterial color={background} depthTest={depthTest} depthWrite={false} />
          </mesh>
        </Interactable>
      </Content>
      <Text fontFamily="ja" fontSize={fontSize} color={enabled || active ? COLORS.buttonText : COLORS.muted}>
        {label}
      </Text>
    </Container>
  )
}
