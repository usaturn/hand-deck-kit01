/**
 * 開発用の一人称移動。本番の XRift クライアントの操作に近づけるためのハーネス。
 *
 * - WASD: 前後左右。歩行中は目の高さ（1.6 m）を保つ
 * - F: 飛行のオン／オフ。飛行中は W/S が見ている方向（上下を含む）、Space で上、Shift で下
 * - 右ドラッグ: 視点の回転（カーソルは残すので、HUD のボタンをそのまま押せる）
 *
 * 本番の ./Item からは読み込まれない。
 */
import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'

const WALK_SPEED = 3.5
const FLY_SPEED = 7
const EYE_HEIGHT = 1.6
const LOOK_SENSITIVITY = 0.0025
const MAX_PITCH = 1.35

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
}

export function FirstPersonControls() {
  const { camera, gl } = useThree()
  const keys = useRef(new Set<string>())
  const look = useRef({ yaw: 0, pitch: -0.185, dragging: false })
  const flying = useRef(false)

  useEffect(() => {
    const canvas = gl.domElement
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return
      keys.current.add(event.code)
      if (event.code === 'KeyF' && !event.repeat) flying.current = !flying.current
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'].includes(event.code)) {
        event.preventDefault()
      }
    }
    const onKeyUp = (event: KeyboardEvent) => {
      keys.current.delete(event.code)
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 2) return
      look.current.dragging = true
      canvas.setPointerCapture(event.pointerId)
      event.preventDefault()
    }
    const onPointerMove = (event: PointerEvent) => {
      if (!look.current.dragging) return
      look.current.yaw -= event.movementX * LOOK_SENSITIVITY
      look.current.pitch = Math.max(
        -MAX_PITCH,
        Math.min(MAX_PITCH, look.current.pitch - event.movementY * LOOK_SENSITIVITY),
      )
    }
    const onPointerUp = (event: PointerEvent) => {
      if (event.button !== 2) return
      look.current.dragging = false
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    }
    const onContextMenu = (event: Event) => event.preventDefault()
    const onBlur = () => keys.current.clear()

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)
    canvas.addEventListener('contextmenu', onContextMenu)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('contextmenu', onContextMenu)
    }
  }, [gl])

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    const { yaw, pitch } = look.current
    const pressed = (code: string) => (keys.current.has(code) ? 1 : 0)
    const forwardAmount = pressed('KeyW') - pressed('KeyS')
    const rightAmount = pressed('KeyD') - pressed('KeyA')

    const forward = new Vector3(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    )
    const flatForward = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))
    const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const move = new Vector3()

    if (flying.current) {
      move.addScaledVector(forward, forwardAmount)
      move.addScaledVector(right, rightAmount)
      move.y += pressed('Space') - (pressed('ShiftLeft') || pressed('ShiftRight'))
      if (move.lengthSq() > 0) move.normalize().multiplyScalar(FLY_SPEED * delta)
    } else {
      move.addScaledVector(flatForward, forwardAmount)
      move.addScaledVector(right, rightAmount)
      if (move.lengthSq() > 0) move.normalize().multiplyScalar(WALK_SPEED * delta)
      camera.position.y = EYE_HEIGHT
    }

    camera.position.add(move)
    camera.rotation.set(pitch, yaw, 0, 'YXZ')
  })

  return null
}
