// SPDX-License-Identifier: Apache-2.0
export interface GyroUpdate {
  dt: number
  tSec: number
  targetRotX: number
  targetRotY: number
  reduced: boolean
}

export interface GyroLogo {
  update(opts: GyroUpdate): void
  pulse(): void
  resize(): void
  dispose(): void
}

export async function createGyroLogo(canvas: HTMLCanvasElement): Promise<GyroLogo> {
  const THREE = await import('three')
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js')

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.1

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = envTarget.texture
  pmrem.dispose()

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
  camera.position.set(0, 0, 6.6)

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.35)
  keyLight.position.set(-3.5, 4.5, 5.5)
  scene.add(keyLight)

  const rimLight = new THREE.DirectionalLight(0xf5b301, 0.6)
  rimLight.position.set(4.0, -3.2, 2.5)
  scene.add(rimLight)

  const group = new THREE.Group()
  scene.add(group)

  // Exact SVG arc: center (256,256), r=170, angle -20deg -> +280deg (300deg sweep)
  class LogoArcCurve extends THREE.Curve<InstanceType<typeof THREE.Vector3>> {
    constructor() {
      super()
    }
    override getPoint(t: number, optionalTarget = new THREE.Vector3()) {
      const deg = -20 + 300 * t
      const rad = (deg * Math.PI) / 180
      return optionalTarget.set(Math.cos(rad), -Math.sin(rad), 0)
    }
  }

  const arcRadius = 32 / 170
  const arcCurve = new LogoArcCurve()
  const arcGeo = new THREE.TubeGeometry(arcCurve, 280, arcRadius, 48, false)

  // Smooth polished anodized cobalt aluminum shared by arc and both end caps
  const arcMat = new THREE.MeshPhysicalMaterial({
    color: '#1f5fbf',
    metalness: 0.85,
    roughness: 0.2,
    clearcoat: 0.8,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.35,
  })
  const arcMesh = new THREE.Mesh(arcGeo, arcMat)
  group.add(arcMesh)

  const capGeo = new THREE.SphereGeometry(arcRadius, 48, 48)
  const pStart = arcCurve.getPoint(0)
  const pEnd = arcCurve.getPoint(1)
  const cap1 = new THREE.Mesh(capGeo, arcMat)
  cap1.position.copy(pStart)
  const cap2 = new THREE.Mesh(capGeo, arcMat)
  cap2.position.copy(pEnd)
  group.add(cap1, cap2)

  // Polished brass checkmark raised forward at z = +0.14
  const to3D = (sx: number, sy: number, z: number) =>
    new THREE.Vector3((sx - 256) / 170, -(sy - 256) / 170, z)
  const chkP0 = to3D(186, 258, 0.14)
  const chkP1 = to3D(240, 312, 0.14)
  const chkP2 = to3D(392, 108, 0.14)
  const chkRadius = 28 / 170

  const chkMat = new THREE.MeshPhysicalMaterial({
    color: '#f2b70f',
    metalness: 1,
    roughness: 0.14,
    clearcoat: 0.6,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.45,
  })

  const seg1 = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.LineCurve3(chkP0, chkP1), 32, chkRadius, 40, false),
    chkMat,
  )
  const seg2 = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.LineCurve3(chkP1, chkP2), 40, chkRadius, 40, false),
    chkMat,
  )
  const jointGeo = new THREE.SphereGeometry(chkRadius, 40, 40)
  const j0 = new THREE.Mesh(jointGeo, chkMat)
  j0.position.copy(chkP0)
  const j1 = new THREE.Mesh(jointGeo, chkMat)
  j1.position.copy(chkP1)
  const j2 = new THREE.Mesh(jointGeo, chkMat)
  j2.position.copy(chkP2)
  group.add(seg1, seg2, j0, j1, j2)

  // Steel center axle along Z behind logo + dual precision gimbal rings with glowing amber bearings
  const steelMat = new THREE.MeshPhysicalMaterial({
    color: '#cbd5e1',
    metalness: 1,
    roughness: 0.22,
    envMapIntensity: 1.25,
  })
  const axleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 24), steelMat)
  axleMesh.rotation.x = Math.PI / 2
  axleMesh.position.z = -0.2
  group.add(axleMesh)

  const bearingMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    metalness: 0.5,
    roughness: 0.24,
    emissive: '#f59e0b',
    emissiveIntensity: 0.6,
  })
  const bearingGeo = new THREE.SphereGeometry(0.045, 24, 24)

  const gimbalGroup = new THREE.Group()
  gimbalGroup.rotation.z = 0.3
  group.add(gimbalGroup)

  // Gimbal A (radius 1.34, rotates around X, bearings on X pivots)
  const gimbalA = new THREE.Group()
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.34, 0.022, 24, 240), steelMat)
  const bA1 = new THREE.Mesh(bearingGeo, bearingMat)
  bA1.position.set(1.34, 0, 0)
  const bA2 = new THREE.Mesh(bearingGeo, bearingMat)
  bA2.position.set(-1.34, 0, 0)
  gimbalA.add(ringA, bA1, bA2)
  gimbalA.rotation.x = 0.45
  gimbalGroup.add(gimbalA)

  // Gimbal B (radius 1.50, rotates around Y, bearings on Y pivots)
  const gimbalB = new THREE.Group()
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.018, 24, 260), steelMat)
  const bB1 = new THREE.Mesh(bearingGeo, bearingMat)
  bB1.position.set(0, 1.5, 0)
  const bB2 = new THREE.Mesh(bearingGeo, bearingMat)
  bB2.position.set(0, -1.5, 0)
  gimbalB.add(ringB, bB1, bB2)
  gimbalB.rotation.y = -0.55
  gimbalGroup.add(gimbalB)

  // Initial graceful hero pose
  group.rotation.set(-0.08, 0.2, 0)

  let pulseLevel = 0

  function resize() {
    const rect = canvas.getBoundingClientRect()
    const size = Math.max(120, Math.round(rect.width || 236))
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(size, size, false)
    camera.aspect = 1
    camera.updateProjectionMatrix()
  }

  resize()
  renderer.render(scene, camera)
  window.__pfWebGL = true

  return {
    update({ dt, tSec, targetRotX, targetRotY, reduced }) {
      const targetRotZ = reduced ? 0 : Math.sin(tSec * 0.5) * 0.05
      group.rotation.y += (targetRotY - group.rotation.y) * 0.08
      group.rotation.x += (targetRotX - group.rotation.x) * 0.08
      group.rotation.z += (targetRotZ - group.rotation.z) * 0.08
      group.position.y = reduced ? 0 : Math.sin(tSec * 1.3) * 0.06
      if (!reduced && dt > 0) {
        gimbalA.rotation.x += dt * 0.7
        gimbalB.rotation.y -= dt * 0.5
        pulseLevel *= Math.pow(0.9, dt * 60)
      }
      bearingMat.emissiveIntensity = 0.6 + pulseLevel * 2.0
      renderer.render(scene, camera)
    },
    pulse() {
      pulseLevel = 1
    },
    resize,
    dispose() {
      const disposedGeos = new Set<unknown>()
      const disposedMats = new Set<unknown>()
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry)
            obj.geometry.dispose()
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const mat of mats) {
            if (mat && !disposedMats.has(mat)) {
              disposedMats.add(mat)
              mat.dispose()
            }
          }
        }
      })
      envTarget.dispose()
      renderer.dispose()
    },
  }
}
