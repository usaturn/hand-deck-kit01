import { useEffect, useRef, useState } from 'react'
import type React from 'react'
import { useThree } from '@react-three/fiber'
import { useConfirm, useDefaultFont, useTextInputContext } from '@xrift/world-components'
import type { Group } from 'three'
import { useCardSession } from './sync/useCardSession'
import { ScreenHud } from './ui/ScreenHud'
import { TableScene } from './ui/TableScene'

export type ItemProps = { position?: [number, number, number]; scale?: number }

/**
 * XRift アイテム本体。机（3D）と、カメラに固定する疑似画面 HUD を組み立てる。
 * 状態と操作は useCardSession から受け取る。GM 設定は HUD の「GM設定」から開く。
 */
export function Item({ position = [0, 0, 0], scale = 1 }: ItemProps = {}): React.JSX.Element {
  const session = useCardSession()
  const fonts = useDefaultFont(['ja'])
  const { requestConfirm } = useConfirm()
  const { requestTextInput } = useTextInputContext()
  const gl = useThree(state => state.gl)
  const rootRef = useRef<Group>(null)
  const [gmOpen, setGmOpen] = useState(false)

  // UIKit のスクロール（クリッピング平面）に必要。
  useEffect(() => {
    gl.localClippingEnabled = true
  }, [gl])

  return (
    <group ref={rootRef} position={position} scale={scale}>
      <TableScene session={session} />
      {fonts ? (
        <ScreenHud
          session={session}
          fonts={fonts}
          anchorRef={rootRef}
          gmOpen={gmOpen}
          onToggleGm={() => setGmOpen(open => !open)}
          confirm={message => requestConfirm({ message })}
          requestTextInput={requestTextInput}
        />
      ) : null}
    </group>
  )
}
