/**
 * 開発用: ホストのレイキャストと Interactable の呼び出しを再現する。
 *
 * 本番は xrift-frontend がセンターのレイで Interactable を拾うが、`npm run dev` には
 * その仕組みが無い。ここでは canvas のクリック位置から登録済みの Interactable を探して
 * `onInteract` を呼ぶ。自動確認用に window.__CARD_DEV__ から同じ操作を直接実行できる。
 * 本番の ./Item からは読み込まれない。
 */
import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Box3, Raycaster, Vector2, Vector3, type Object3D } from 'three'
import { useXRift } from '@xrift/world-components'
import { Text as VanillaText } from '@pmndrs/uikit'
import { validateGameState } from '../game/validation'
import { devItemId, devTransport } from './providers'

type InteractableData = {
  id?: string
  interactionText?: string
  enabled?: boolean
  onInteract?: (id: string) => void
}

export type DevTarget = {
  id: string
  label: string
  enabled: boolean
  visible: boolean
  x: number
  y: number
}

declare global {
  interface Window {
    __CARD_DEV__?: {
      targets: () => DevTarget[]
      press: (id: string) => boolean
      state: () => unknown
      stateKey: string
      valid: () => boolean | null
      sharedGmId: () => string | null
      camera: () => unknown
      frames: () => number
      users: () => unknown
      texts: () => string[]
    }
  }
}

export function DevInteractionBridge() {
  const { camera, gl, scene } = useThree()
  const { interactableObjects } = useXRift()
  const frames = useRef(0)
  useFrame(() => {
    frames.current += 1
  })

  useEffect(() => {
    const ray = new Raycaster()

    const dataOf = (object: Object3D): InteractableData =>
      object.userData as InteractableData

    const targetAt = (clientX: number, clientY: number): Object3D | null => {
      const rect = gl.domElement.getBoundingClientRect()
      ray.setFromCamera(
        new Vector2(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      )
      const hits = ray.intersectObjects([...interactableObjects], true)
      for (const hit of hits) {
        let object: Object3D | null = hit.object
        while (object && !interactableObjects.has(object)) object = object.parent
        if (object) return object
      }
      return null
    }

    const press = (id: string) => {
      for (const object of interactableObjects) {
        const data = dataOf(object)
        if (data.id !== id) continue
        if (data.enabled === false || typeof data.onInteract !== 'function') return false
        data.onInteract(id)
        return true
      }
      return false
    }

    const targets = (): DevTarget[] => {
      scene.updateMatrixWorld(true)
      const rect = gl.domElement.getBoundingClientRect()
      return [...interactableObjects].map(object => {
        const data = dataOf(object)
        const box = new Box3().setFromObject(object)
        const center = box.getCenter(new Vector3()).project(camera)
        const world = object.getWorldPosition(new Vector3())
        const chain: unknown[] = []
        let current: Object3D | null = object
        for (let depth = 0; depth < 12 && current; depth += 1) {
          chain.push({
            type: current.type,
            name: current.name,
            position: current.position.toArray(),
            scale: current.scale.toArray(),
            quaternion: current.quaternion.toArray(),
          })
          current = current.parent
        }
        const x = rect.left + ((center.x + 1) / 2) * rect.width
        const y = rect.top + ((1 - center.y) / 2) * rect.height
        return {
          id: String(data.id ?? ''),
          label: String(data.interactionText ?? ''),
          enabled: data.enabled === true,
          visible: center.z >= -1 && center.z <= 1
            && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
            && targetAt(x, y) === object,
          x,
          y,
          world: world.toArray(),
          box: [box.min.toArray(), box.max.toArray()],
          chain,
        }
      })
    }

    const interact = (event: MouseEvent) => {
      const object = targetAt(event.clientX, event.clientY)
      if (!object) return
      const data = dataOf(object)
      if (data.enabled === true && typeof data.onInteract === 'function' && data.id !== undefined) {
        data.onInteract(String(data.id))
      }
    }

    gl.domElement.addEventListener('click', interact)
    const stateKey = `cardgame:${encodeURIComponent(devItemId)}:state`
    window.__CARD_DEV__ = {
      targets,
      press,
      stateKey,
      state: () => devTransport.stateContext.states.get(stateKey),
      valid: () => {
        const state = devTransport.stateContext.states.get(stateKey)
        return state === undefined
          ? null
          : validateGameState(state, devItemId, devTransport.sharedGmId()) !== null
      },
      sharedGmId: () => devTransport.sharedGmId(),
      frames: () => frames.current,
      users: () => devTransport.users().map(user => ({ id: user.id, name: user.displayName })),
      texts: () => {
        const out: string[] = []
        scene.traverse(object => {
          if (object instanceof VanillaText) out.push(String(object.properties.value.text ?? ''))
        })
        return out
      },
      camera: () => ({
        position: camera.position.toArray(),
        quaternion: camera.quaternion.toArray(),
        projection: [...camera.projectionMatrix.elements],
        fov: 'fov' in camera ? camera.fov : null,
        aspect: 'aspect' in camera ? camera.aspect : null,
        rect: gl.domElement.getBoundingClientRect().toJSON(),
      }),
    }
    return () => {
      gl.domElement.removeEventListener('click', interact)
      delete window.__CARD_DEV__
    }
  }, [camera, gl, scene, interactableObjects])

  return null
}
