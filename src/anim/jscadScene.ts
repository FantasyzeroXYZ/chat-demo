import * as THREE from 'three'

/**
 * JSCAD 机械建模的 three.js 场景构建。
 *
 * 与旧实现的区别：
 * - 不再把几何体序列化成 STL 文本再反向解析，而是直接读取 JSCAD 的三角面；
 * - JSCAD 为 Z 轴朝上、three.js 为 Y 轴朝上，构建几何时统一转换坐标系；
 * - 按模型包围盒自动居中并计算相机距离，避免固定相机导致模型被裁切或缩成一点；
 * - 保留 JSCAD 的零件颜色，并在场景销毁时释放 GPU 资源。
 */

type JscadVec3 = [number, number, number]
type JscadPolygon = { vertices: JscadVec3[]; color?: unknown }
type JscadGeometry = { polygons: JscadPolygon[]; color?: unknown }

type JscadModeling = {
  geometries: {
    geom3: {
      isA: (value: unknown) => boolean
      toPolygons: (geometry: JscadGeometry) => JscadPolygon[]
    }
  }
  modifiers: {
    generalize: (
      options: { snap?: boolean; triangulate?: boolean },
      ...geometries: JscadGeometry[]
    ) => JscadGeometry[]
  }
}

type ModelingNamespace = typeof import('@jscad/modeling')
type ModelingImport = ModelingNamespace & { default?: ModelingNamespace }

export type JscadScene = {
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly renderer: THREE.WebGLRenderer
  /** 绕竖直轴匀速旋转的外层节点，包围盒中心已平移到原点 */
  readonly spin: THREE.Group
  /** 用户代码通过 onFrame 注册的回调 */
  readonly frames: Array<(t: number) => void>
  readonly render: () => void
  readonly dispose: () => void
}

const DEFAULT_COLOR = 0x6172d6

/**
 * 提供给用户代码的高层模块。只展开这些模块的函数，绝不把 maths.mat4.translate
 * 之类的底层数学函数拍到顶层——否则会覆盖 transforms.translate，造成传参错位。
 */
const API_MODULES = [
  'colors',
  'primitives',
  'transforms',
  'booleans',
  'extrusions',
  'expansions',
  'hulls',
  'minkowski',
  'modifiers',
  'text',
  'utils',
  'measurements',
] as const

/** JSCAD 的 CJS 模块经不同打包器可能落在命名导出或 default 上，统一成顶层 API */
const collectApi = (source: Record<string, unknown>): Record<string, unknown> => {
  const api: Record<string, unknown> = {}
  // 顶层导出既可能是模块对象（CJS），也可能已经是函数（ESM 命名导出）
  for (const [key, value] of Object.entries(source)) {
    api[key] ??= value
  }
  for (const name of API_MODULES) {
    const module = api[name]
    if (!module || typeof module !== 'object') {
      continue
    }
    for (const [key, value] of Object.entries(module as Record<string, unknown>)) {
      if (typeof value === 'function') {
        api[key] ??= value
      }
    }
  }
  return api
}

const describe = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `Array(${value.length})`
  }
  if (value && typeof value === 'object') {
    return value.constructor?.name ?? 'Object'
  }
  return typeof value
}

/** 递归展开 main() 的返回值；null 与 undefined 视为空位，其余非 3D 实体直接报错 */
const collectShapes = (
  value: unknown,
  isGeom3: (value: unknown) => boolean,
  shapes: JscadGeometry[],
  invalid: unknown[]
): void => {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectShapes(item, isGeom3, shapes, invalid)
    }
    return
  }
  if (value === null || value === undefined) {
    return
  }
  if (isGeom3(value)) {
    shapes.push(value as JscadGeometry)
  } else {
    invalid.push(value)
  }
}

/** JSCAD 颜色分量是 0–1 的 RGB/RGBA，缺失时使用主题蓝 */
const toThreeColor = (value: unknown): number => {
  if (!Array.isArray(value) || value.length < 3) {
    return DEFAULT_COLOR
  }
  const [r, g, b] = value
  if (typeof r !== 'number' || typeof g !== 'number' || typeof b !== 'number') {
    return DEFAULT_COLOR
  }
  return new THREE.Color().setRGB(r, g, b).getHex()
}

/**
 * 把 JSCAD 已三角化的多边形写入 BufferGeometry。
 * JSCAD 的 (x, y, z) 中 z 朝上；three.js 中 y 朝上，因此映射为 (x, z, -y)。
 */
const buildGeometry = (solid: JscadGeometry): THREE.BufferGeometry => {
  const positions: number[] = []
  for (const polygon of solid.polygons) {
    const vertices = polygon.vertices
    if (!Array.isArray(vertices) || vertices.length < 3) {
      continue
    }
    for (let i = 1; i + 1 < vertices.length; i++) {
      for (const vertex of [vertices[0], vertices[i], vertices[i + 1]]) {
        positions.push(vertex[0], vertex[2], -vertex[1])
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

/** 运行用户代码并构建可渲染的 JSCAD 场景；失败时抛出异常，由运行时统一回传错误状态 */
export const createJscadScene = async (
  code: string,
  host: HTMLElement,
  width: number,
  height: number
): Promise<JscadScene> => {
  const imported = (await import('@jscad/modeling')) as ModelingImport
  const source = imported.default ?? imported
  const modeling = source as unknown as JscadModeling
  const api = collectApi(source as unknown as Record<string, unknown>)

  const frames: Array<(t: number) => void> = []
  const factory = new Function(
    'jscad',
    'onFrame',
    `${code}\n;return typeof main === 'function' ? main : undefined`
  )
  const main = factory(api, (fn: unknown) => {
    if (typeof fn === 'function') {
      frames.push(fn as (t: number) => void)
    }
  }) as unknown
  if (typeof main !== 'function') {
    throw new Error('未找到 main 函数：请定义 function main() { ... } 并返回 3D 实体')
  }
  const result = (main as () => unknown)()
  const shapes: JscadGeometry[] = []
  const invalid: unknown[] = []
  collectShapes(result, modeling.geometries.geom3.isA, shapes, invalid)
  if (invalid.length > 0) {
    throw new Error(
      `main() 返回了非 3D 实体：${invalid.map(describe).join(', ')}；请使用 cuboid、cylinder 等 3D 图元`
    )
  }
  if (shapes.length === 0) {
    throw new Error('main() 未返回 3D 实体')
  }
  // 与 JSCAD 官方 STL 序列化器一致：先吸附共面顶点再三角化，保证凹多边形也能正确成面。
  // generalize 在只有一个输入时返回单个几何体，多个输入时才返回数组。
  const generalized = modeling.modifiers.generalize({ snap: true, triangulate: true }, ...shapes)
  const solids = Array.isArray(generalized) ? generalized : [generalized]

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  try {
    renderer.setSize(width, height)
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xf4f5f7)
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000)
    const spin = new THREE.Group()
    const parts = new THREE.Group()
    spin.add(parts)
    scene.add(spin)

    const bounds = new THREE.Box3()
    const meshes: THREE.Mesh[] = []
    for (const solid of solids) {
      const geometry = buildGeometry(solid)
      if (geometry.getAttribute('position').count === 0) {
        geometry.dispose()
        continue
      }
      geometry.computeBoundingBox()
      if (geometry.boundingBox) {
        bounds.union(geometry.boundingBox)
      }
      const material = new THREE.MeshStandardMaterial({
        color: toThreeColor(solid.color),
        metalness: 0.1,
        roughness: 0.55,
      })
      const mesh = new THREE.Mesh(geometry, material)
      parts.add(mesh)
      meshes.push(mesh)
    }
    if (bounds.isEmpty()) {
      throw new Error('main() 返回的实体没有可显示的三角面')
    }

    // 平移到包围盒中心：自旋围绕模型自身，不绕世界原点公转
    const center = bounds.getCenter(new THREE.Vector3())
    parts.position.copy(center).multiplyScalar(-1)
    const size = bounds.getSize(new THREE.Vector3())
    const radius = Math.max(size.length() / 2, 0.001)
    const fovY = THREE.MathUtils.degToRad(camera.fov)
    const fovX = 2 * Math.atan(Math.tan(fovY / 2) * camera.aspect)
    // 用外接球保证任意自旋角度都完整入镜，按较窄的视场角计算距离
    const distance = (radius / Math.sin(Math.min(fovY, fovX) / 2)) * 1.12
    camera.near = Math.max(distance / 1000, 0.01)
    camera.far = distance + radius * 8
    camera.position.set(0.9, 0.75, 1.15).normalize().multiplyScalar(distance)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()

    scene.add(new THREE.AmbientLight(0xffffff, 1.1))
    const key = new THREE.DirectionalLight(0xffffff, 2)
    key.position
      .set(1, 1.4, 1.2)
      .normalize()
      .multiplyScalar(distance + radius * 2)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xffffff, 0.5)
    fill.position
      .set(-1, 0.6, -1)
      .normalize()
      .multiplyScalar(distance + radius * 2)
    scene.add(fill)

    const render = () => renderer.render(scene, camera)
    const dispose = () => {
      for (const mesh of meshes) {
        mesh.geometry.dispose()
        const material = mesh.material
        if (Array.isArray(material)) {
          for (const item of material) {
            item.dispose()
          }
        } else {
          material.dispose()
        }
      }
      renderer.dispose()
    }
    return { scene, camera, renderer, spin, frames, render, dispose }
  } catch (error) {
    renderer.dispose()
    throw error
  }
}
