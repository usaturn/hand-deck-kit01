import { RigidBody } from '@react-three/rapier'
import type { CardSession } from '../sync/useCardSession'

/**
 * 机・山札・捨て札の 3D 表示。文字は画面固定 HUD 側に出す。
 * ワールド内の MSDF 文字は描画環境によって崩れることがあるため、ここには置かない。
 */
export function TableScene({ session }: { session: CardSession }) {
  const deckCount = session.state?.deck.length ?? 0
  const discardCount = session.state?.discard.length ?? 0

  return (
    <group>
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.28, 0.42, 0.7, 16]} />
          <meshStandardMaterial color="#4a3a2e" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.15, 1.15, 0.08, 48]} />
          <meshStandardMaterial color="#3b2c22" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.765, 0]} receiveShadow>
          <cylinderGeometry args={[1.05, 1.05, 0.01, 48]} />
          <meshStandardMaterial color="#1f4d3a" roughness={1} />
        </mesh>
      </RigidBody>

      <DeckStack count={deckCount} />
      <DiscardStack count={discardCount} />
    </group>
  )
}

function DeckStack({ count }: { count: number }) {
  const thickness = 0.012 + Math.min(count, 80) * 0.0025
  return (
    <mesh position={[-0.4, 0.77 + thickness / 2, -0.2]} castShadow>
      <boxGeometry args={[0.2, thickness, 0.28]} />
      <meshStandardMaterial color="#e8e2d2" roughness={0.7} />
    </mesh>
  )
}

function DiscardStack({ count }: { count: number }) {
  const thickness = count === 0 ? 0.004 : 0.008 + Math.min(count, 40) * 0.002
  return (
    <mesh position={[0.4, 0.77 + thickness / 2, -0.2]} rotation={[0, 0.12, 0]} castShadow>
      <boxGeometry args={[0.2, thickness, 0.28]} />
      <meshStandardMaterial color="#d8b6b0" roughness={0.75} />
    </mesh>
  )
}
