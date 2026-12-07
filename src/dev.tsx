/**
 * 開発環境用エントリーポイント
 *
 * `npm run dev` で使う。本番ビルド（npm run build）では読み込まれない。
 * 同じブラウザの別タブを別プレイヤーとして開くときは、
 *   http://127.0.0.1:5173/?user=a&name=あかり
 *   http://127.0.0.1:5173/?user=b&name=ぼたん&gm=a
 * のようにクエリを変える。?item= を変えると別のアイテムとして分離できる。
 */
import { createRoot } from 'react-dom/client'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Physics } from '@react-three/rapier'
import { DevProviders } from './dev/providers'
import { DevInteractionBridge } from './dev/interaction'
import { Item } from './Item'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

createRoot(rootElement).render(
  <DevProviders>
    <div style={{ width: '100vw', height: '100vh' }}>
      <Canvas
        camera={{ position: [0, 1.6, 4], fov: 60 }}
        gl={{ preserveDrawingBuffer: true }}
        onCreated={({ camera }) => camera.lookAt(0, 0.85, 0)}
      >
        <ambientLight intensity={0.7} />
        <directionalLight position={[4, 8, 3]} intensity={1.4} />
        {/* アイテムの机は RigidBody を使う。本番はホストが Physics を用意する。 */}
        <Physics>
          <Item />
          {/* 地面 */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[20, 20]} />
            <meshStandardMaterial color="#8b95a1" />
          </mesh>
        </Physics>
        <DevInteractionBridge />
        {/* 開発用の視点操作。HUD はカメラ固定なので、回転・ズームしても画面に残る。 */}
        <OrbitControls
          makeDefault
          target={[0, 0.85, 0]}
          minDistance={1.2}
          maxDistance={11}
          maxPolarAngle={Math.PI / 2 - 0.02}
          enableDamping
        />
      </Canvas>
    </div>
  </DevProviders>,
)
