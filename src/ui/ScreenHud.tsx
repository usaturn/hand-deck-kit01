import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal, useFrame, useThree } from '@react-three/fiber'
import { Container, type FontFamilies } from '@react-three/uikit'
import type { TextInputRequest } from '@xrift/world-components'
import { useServerClock } from '@xrift/world-components'
import type { Group, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { Vector3 as ThreeVector3, Quaternion as ThreeQuaternion } from 'three'
import { cardCodeOf } from '../game/cards'
import { FIELD_DISPLAY_MS, HUD_RANGE } from '../game/limits'
import type { CardSession } from '../sync/useCardSession'
import { CardFace } from './CardFace'
import { GmPanel } from './GmPanel'
import { HandBody, HandHud } from './HandHud'
import { TimelineBody, TimelineHud } from './TimelineHud'
import { PanelButton } from './PanelButton'
import {
  COLORS, HUD_DISTANCE, HUD_PIXEL_SIZE, PANEL_HEIGHT, PANEL_WIDTH,
} from './theme'

type Layout = {
  portrait: boolean
  scale: number
  leftX: number
  rightX: number
  y: number
}

const PANEL_METER_WIDTH = PANEL_WIDTH * HUD_PIXEL_SIZE
const PANEL_METER_HEIGHT = PANEL_HEIGHT * HUD_PIXEL_SIZE

type HudRegistration = { distance: number; order: number }

/**
 * 同じアイテムが近くに複数置かれても HUD が重ならないよう、カメラから最も近い
 * アイテムの HUD だけを表示する。全インスタンスで共有する登録簿。
 */
const hudRegistry = new Map<string, HudRegistration>()
let hudOrderCounter = 0

function computeLayout(visibleWidth: number, visibleHeight: number, portrait: boolean): Layout {
  // 画面の下端はモバイルのバーチャルスティックと操作ボタンに使われる。
  // パネルを少し上へ寄せ、下端を空ける。
  const y = visibleHeight * 0.08
  if (portrait) {
    const scale = Math.min(
      1,
      (visibleWidth * 0.94) / PANEL_METER_WIDTH,
      (visibleHeight * 0.82) / PANEL_METER_HEIGHT,
    )
    return { portrait, scale, leftX: 0, rightX: 0, y }
  }
  // 左右の端に寄せる。中央は机を見せるために空ける。
  const scale = Math.min(
    1,
    (visibleHeight * 0.82) / PANEL_METER_HEIGHT,
    (visibleWidth * 0.44) / PANEL_METER_WIDTH,
  )
  const panelHalf = (PANEL_METER_WIDTH * scale) / 2
  const edgeMargin = Math.min(0.05, visibleWidth * 0.015)
  const offset = visibleWidth / 2 - panelHalf - edgeMargin
  return { portrait, scale, leftX: -offset, rightX: offset, y }
}

/**
 * 疑似画面固定の HUD。シーン直下に portal で置いた group に、
 * 毎フレームのカメラのワールド位置と向きを写す。カメラのローカル座標で
 * 左（x<0）と右（x>0）にパネルを置き、アイテムから HUD_RANGE 以内でだけ表示する。
 */
export function ScreenHud({ session, fonts, anchorRef, gmOpen, onToggleGm, confirm, requestTextInput }: {
  session: CardSession
  fonts: FontFamilies
  anchorRef?: { current: Object3D | null }
  gmOpen: boolean
  onToggleGm: () => void
  confirm: (message: string) => Promise<boolean>
  requestTextInput: (request: TextInputRequest) => void
}) {
  const camera = useThree(state => state.camera)
  const scene = useThree(state => state.scene)
  const size = useThree(state => state.size)
  const [tab, setTab] = useState<'hand' | 'timeline'>('hand')
  const groupRef = useRef<Group>(null)
  const cameraPosition = useRef<Vector3>(new ThreeVector3())
  const cameraQuaternion = useRef<Quaternion>(new ThreeQuaternion())
  const anchorPosition = useRef<Vector3>(new ThreeVector3())
  const itemId = session.itemId
  const orderRef = useRef(0)
  if (orderRef.current === 0) orderRef.current = ++hudOrderCounter
  // 範囲外では portal の中身をアンマウントする。visible=false だけでは
  // Interactable の当たり判定が残り、見えないボタンがレイに反応してしまう。
  const [active, setActive] = useState(true)
  const activeRef = useRef(true)

  useEffect(() => {
    hudRegistry.set(itemId, { distance: Number.POSITIVE_INFINITY, order: orderRef.current })
    return () => {
      hudRegistry.delete(itemId)
    }
  }, [itemId])

  const aspect = size.height > 0 ? size.width / size.height : 1
  const portrait = aspect < 1
  const fov = (camera as PerspectiveCamera).fov || 50
  const visibleHeight = 2 * HUD_DISTANCE * Math.tan((fov * Math.PI) / 360)
  const visibleWidth = visibleHeight * aspect
  const layout = useMemo(() => computeLayout(visibleWidth, visibleHeight, portrait), [visibleWidth, visibleHeight, portrait])

  useFrame(() => {
    camera.getWorldPosition(cameraPosition.current)
    camera.getWorldQuaternion(cameraQuaternion.current)
    const group = groupRef.current
    if (group) {
      group.position.copy(cameraPosition.current)
      group.quaternion.copy(cameraQuaternion.current)
    }
    const anchor = anchorRef?.current
    let distance = 0
    if (anchor) {
      anchor.getWorldPosition(anchorPosition.current)
      distance = cameraPosition.current.distanceTo(anchorPosition.current)
    }
    const own = hudRegistry.get(itemId)
    if (own) own.distance = distance
    // 範囲内でもっとも近い 1 台だけを表示する。同距離なら登録順で決める。
    let nearestId: string | null = null
    let nearestDistance = Number.POSITIVE_INFINITY
    let nearestOrder = Number.POSITIVE_INFINITY
    for (const [id, registration] of hudRegistry) {
      if (registration.distance < nearestDistance
        || (registration.distance === nearestDistance && registration.order < nearestOrder)) {
        nearestId = id
        nearestDistance = registration.distance
        nearestOrder = registration.order
      }
    }
    const next = distance <= HUD_RANGE && nearestId === itemId
    if (group) group.visible = next
    if (next !== activeRef.current) {
      activeRef.current = next
      setActive(next)
    }
  })

  const prefix = `cardgame:${itemId}:hud`

  const content = layout.portrait ? (
    <group position={[0, layout.y, -HUD_DISTANCE]} scale={layout.scale}>
      <Container
        sizeX={PANEL_METER_WIDTH}
        sizeY={PANEL_METER_HEIGHT}
        pixelSize={HUD_PIXEL_SIZE}
        depthTest={false}
        renderOrder={1000}
        overflow="hidden"
      >
        <Container
          fontFamilies={fonts}
          sizeX={PANEL_METER_WIDTH}
          sizeY={PANEL_METER_HEIGHT}
          flexShrink={0}
          padding={10}
          gap={8}
          flexDirection="column"
          backgroundColor={COLORS.panel}
          fontFamily="ja"
          depthTest={false}
          renderOrder={1000}
          {...{ '*': { color: COLORS.text, fontFamily: 'ja' } }}
        >
          <Container flexDirection="row" gap={6}>
            <PanelButton
              id={`${prefix}:tab-hand`}
              label="手札"
              width={100}
              active={tab === 'hand'}
              enabled
              onPress={() => setTab('hand')}
              pixelSize={HUD_PIXEL_SIZE}
              depthTest={false}
            />
            <PanelButton
              id={`${prefix}:tab-timeline`}
              label="履歴"
              width={100}
              active={tab === 'timeline'}
              enabled
              onPress={() => setTab('timeline')}
              pixelSize={HUD_PIXEL_SIZE}
              depthTest={false}
            />
          </Container>
          {tab === 'hand'
            ? <HandBody session={session} depthTest={false} gmOpen={gmOpen} onToggleGm={onToggleGm} />
            : <TimelineBody session={session} depthTest={false} />}
        </Container>
      </Container>
    </group>
  ) : (
    <>
      <group position={[layout.leftX, layout.y, -HUD_DISTANCE]} scale={layout.scale}>
        <HandHud session={session} fonts={fonts} depthTest={false} gmOpen={gmOpen} onToggleGm={onToggleGm} />
      </group>
      <group position={[layout.rightX, layout.y, -HUD_DISTANCE]} scale={layout.scale}>
        <TimelineHud session={session} fonts={fonts} depthTest={false} />
      </group>
    </>
  )

  // GM 設定は左右のパネルの間（縦長では手前）に、同じくカメラ固定で開く。
  const gmOverlay = gmOpen && session.isGm ? (
    <group
      position={[0, layout.y, -HUD_DISTANCE]}
      scale={layout.scale * (layout.portrait ? 0.9 : 0.72)}
    >
      <GmPanel
        session={session}
        fonts={fonts}
        confirm={confirm}
        requestTextInput={requestTextInput}
        depthTest={false}
        onClose={onToggleGm}
      />
    </group>
  ) : null

  // group は常に置き、範囲外では中身だけを外して Interactable を登録解除する。
  return createPortal(
    <group ref={groupRef}>
      {active ? (
        <>
          {content}
          <FieldHud session={session} fonts={fonts} />
          {gmOverlay}
        </>
      ) : null}
    </group>,
    scene,
  )
}

/**
 * 場に出たカードを、HUD の中央に大きく表示する。ワールドの山札の上にも出るが、
 * 遠くからでも読めるよう、同じ内容をカメラ固定でも見せる。
 */
function FieldHud({ session, fonts }: { session: CardSession; fonts: FontFamilies }) {
  const field = session.state?.field ?? null
  const groupRef = useRef<Group>(null)
  const clock = useServerClock()
  const fieldRef = useRef(field)
  fieldRef.current = field
  const nowRef = useRef(clock.now)
  nowRef.current = clock.now

  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    const current = fieldRef.current
    group.visible = current !== null && nowRef.current() - current.at < FIELD_DISPLAY_MS
  })

  if (!field) return null
  return (
    <group ref={groupRef} position={[0, 0.3, -HUD_DISTANCE]} visible={false} renderOrder={1000}>
      {/* 下地は depth を書き、奥のワールドの文字が透けないようにする。 */}
      <mesh position={[0, 0, -0.006]} renderOrder={1000}>
        <planeGeometry args={[220 * HUD_PIXEL_SIZE, 300 * HUD_PIXEL_SIZE]} />
        <meshBasicMaterial color={COLORS.panel} />
      </mesh>
      <mesh position={[0, -0.04, -0.004]} renderOrder={1000}>
        <planeGeometry args={[160 * HUD_PIXEL_SIZE, 224 * HUD_PIXEL_SIZE]} />
        <meshBasicMaterial color={COLORS.cardFace} />
      </mesh>
      <Container
        fontFamilies={fonts}
        sizeX={220 * HUD_PIXEL_SIZE}
        sizeY={300 * HUD_PIXEL_SIZE}
        pixelSize={HUD_PIXEL_SIZE}
        flexDirection="column"
        alignItems="center"
        justifyContent="center"
        gap={5}
        padding={8}
        backgroundColor={COLORS.panel}
        borderRadius={8}
        depthTest={false}
        overflow="hidden"
        renderOrder={1000}
        fontFamily="ja"
        {...{ '*': { color: COLORS.text, fontFamily: 'ja' } }}
      >
        <CardFace
          code={cardCodeOf(field.cardId)}
          width={160}
          height={224}
          pixelSize={HUD_PIXEL_SIZE}
          fontFamilies={fonts}
          depthTest={false}
          label={field.actorName}
          renderOrder={1000}
        />
      </Container>
    </group>
  )
}
