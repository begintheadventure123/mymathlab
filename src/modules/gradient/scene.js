import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { lossAt, tangentHeight } from './math.js'
import { format } from './lessons.js'

const world = (w, b, height = 0) => new THREE.Vector3(w, height, -b)
const ORIGIN = world(0, 0)
const MAX_GRID = 4
const VERTICAL_AXIS = 10
const AXIS_COLOR = '#6b7d97'
const PERSPECTIVE = new THREE.Vector3(13, 9, 5).normalize()
const BALL = new THREE.SphereGeometry(1, 16, 12)
const SHAFT = new THREE.CylinderGeometry(1, 1, 1, 12)
const TIP = new THREE.ConeGeometry(1, 1, 12)
const UP = new THREE.Vector3(0, 1, 0)

function line(points, color, options = {}) {
  const { dashed = false, opacity = 1, depthTest = true } = options
  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  const settings = { color, opacity, transparent: opacity < 1, depthTest, depthWrite: false }
  const material = dashed
    ? new THREE.LineDashedMaterial({ ...settings, dashSize: 0.11, gapSize: 0.085 })
    : new THREE.LineBasicMaterial(settings)
  const result = new THREE.Line(geometry, material)
  if (dashed) result.computeLineDistances()
  return result
}

function mesh(geometry, color, options = {}) {
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, ...options }))
}

function cylinder(from, to, radius, color, options = {}) {
  const direction = to.clone().sub(from)
  const length = direction.length()
  if (length < 1e-10) return null
  const segment = mesh(SHAFT, color, options)
  segment.position.copy(from).lerp(to, 0.5)
  segment.quaternion.setFromUnitVectors(UP, direction.normalize())
  segment.scale.set(radius, length, radius)
  return segment
}

function arrow(group, from, to, color, radius, options = {}) {
  const direction = to.clone().sub(from)
  const length = direction.length()
  if (length < 1e-10) return
  direction.normalize()
  const headLength = Math.min(radius * 6, length * 0.38)
  const headBase = to.clone().addScaledVector(direction, -headLength)
  const shaft = cylinder(from, headBase, Math.min(radius, length * 0.14), color, options)
  const head = mesh(TIP, color, options)
  const headRadius = Math.min(radius * 2.7, length * 0.34)
  head.position.copy(to).lerp(headBase, 0.5)
  head.quaternion.setFromUnitVectors(UP, direction)
  head.scale.set(headRadius, headLength, headRadius)
  if (shaft) group.add(shaft)
  group.add(head)
}

function point(group, coordinate, color, radius = 0.075) {
  const marker = mesh(BALL, color)
  marker.position.copy(coordinate)
  marker.scale.setScalar(radius)
  group.add(marker)
}

function clear(group) {
  for (const object of [...group.children]) {
    if (![BALL, SHAFT, TIP].includes(object.geometry)) object.geometry.dispose()
    object.material.dispose()
    object.removeFromParent()
  }
}

function buildSurface(group, radius, color) {
  const positions = []
  const colors = []
  const indices = []
  const rings = 24
  const segments = 96
  const low = new THREE.Color('#5d8ed1')
  const high = new THREE.Color('#bad2ef')
  for (let j = 0; j <= rings; j += 1) {
    const r = radius * j / rings
    const tint = low.clone().lerp(high, (j / rings) ** 1.1)
    for (let i = 0; i <= segments; i += 1) {
      const a = i * 2 * Math.PI / segments
      positions.push(r * Math.cos(a), r * r, -r * Math.sin(a))
      colors.push(tint.r, tint.g, tint.b)
      if (i && j) {
        const p = j * (segments + 1) + i
        indices.push(p, p - 1, p - segments - 2, p, p - segments - 2, p - segments - 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  const bowl = mesh(geometry, '#ffffff', {
    vertexColors: true, transparent: true, opacity: 0.23, depthWrite: false, side: THREE.DoubleSide,
  })
  bowl.renderOrder = 1
  group.add(bowl)
  for (let i = -Math.floor(radius * 2); i <= Math.floor(radius * 2); i += 1) {
    const fixed = i / 2
    const extent = Math.sqrt(radius * radius - fixed * fixed)
    const alongW = []
    const alongB = []
    for (let j = 0; j <= 56; j += 1) {
      const variable = extent * (2 * j / 56 - 1)
      const loss = fixed * fixed + variable * variable
      alongW.push(world(variable, fixed, loss))
      alongB.push(world(fixed, variable, loss))
    }
    group.add(line(alongW, color, { opacity: 0.35 }), line(alongB, color, { opacity: 0.35 }))
  }
  const rim = Array.from({ length: 129 }, (_, i) => {
    const a = i / 128 * 2 * Math.PI
    return world(radius * Math.cos(a), radius * Math.sin(a), radius ** 2)
  })
  group.add(line(rim, color, { opacity: 0.65 }))
}

export function createScene(stage, layers) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  stage.append(renderer.domElement)
  const overlay = document.createElement('div')
  overlay.className = 'scene-labels'
  overlay.setAttribute('aria-hidden', 'true')
  stage.append(overlay)

  const scene = new THREE.Scene()
  const groups = Object.fromEntries(layers.map(([id]) => [id, new THREE.Group()]))
  const rightAngle = new THREE.Group()
  const colors = Object.fromEntries(layers.map(([id, , color]) => [id, color]))
  scene.add(rightAngle, ...Object.values(groups))
  const annotations = []
  const viewport = new THREE.Vector2()
  let radius = 0
  let currentView = 'perspective'
  let camera
  let controls
  let width = 1
  let height = 1
  let span = 12
  let lastMath
  let emphasized = false

  function label(id, caption, color, dx = 10, dy = -10) {
    const node = document.createElement('span')
    node.className = 'scene-label'
    node.dataset.object = id
    node.style.setProperty('--ink', color)
    overlay.append(node)
    const annotation = { id, node, dx, dy, coordinate: null }
    annotations.push(annotation)
    return (coordinate, text = caption) => {
      annotation.coordinate = coordinate
      node.textContent = text
    }
  }

  label('ground', 'w', AXIS_COLOR)(world(MAX_GRID + 0.5, 0))
  label('ground', 'b', AXIS_COLOR)(world(0, MAX_GRID + 0.5))
  const annotateAxisJ = label('ground', 'J', AXIS_COLOR)
  const annotateP = label('parameter', 'P', colors.parameter, 10, 10)
  const annotateLifted = label('lifted', 'P′', colors.lifted, -28, -22)
  const annotateGradient = label('gradient', '∇J', colors.gradient, 9, 4)
  const annotateNegative = label('negative', '−∇J', colors.negative, -43, 8)
  const annotateUnit = label('unit', 'ĝ', colors.unit, 2, -22)
  const annotateSteepest = label('steepest', '最陡', colors.steepest, -42, -18)
  const annotateEndpoint = label('direction', 'S', colors.direction, 10, -23)
  const annotateProjection = label('projection', 'd', colors.projection, 2, 8)
  const annotateGroundEnd = label('projection', 'Q', colors.projection, 5, 16)
  const annotateRunEnd = label('projection', 'H', colors.projection, 7, 7)
  const annotateHeight = label('rise', 'ΔJ', colors.rise, 9, 0)
  const annotateLoss = label('lossHeight', 'J(P)', colors.lossHeight, 9, 0)
  const annotateW = label('crossW', 'w 切线', colors.crossW, 10, 5)
  const annotateB = label('crossB', 'b 切线', colors.crossB, -38, -22)
  const annotateParameterVector = label('parameterVector', 'OP', colors.parameterVector, -9, -20)
  const annotateOrigin = label('parameterVector', 'O', colors.parameterVector, -18, 8)
  const annotateFrom = label('descent', '起点 P₀', colors.descent, 8, 10)
  const annotateTo = label('descent', '终点 P₁', colors.descent, 8, 10)
  const annotateBeforeLoss = label('descent', '原损失', colors.descent, -52, -23)
  const annotateAfterLoss = label('descent', '实际损失', colors.descent, 10, -23)
  const annotatePrediction = label('descent', '预测 T', colors.plane, 9, 5)

  const floor = new THREE.GridHelper(MAX_GRID * 2, MAX_GRID * 2, '#95a5bc', '#cfdaeb')
  floor.material.opacity = 0.7
  floor.material.transparent = true
  floor.material.depthWrite = false
  groups.ground.add(floor)
  arrow(groups.ground, world(-MAX_GRID, 0), world(MAX_GRID + 0.5, 0), AXIS_COLOR, 0.019)
  arrow(groups.ground, world(0, -MAX_GRID), world(0, MAX_GRID + 0.5), AXIS_COLOR, 0.019)
  const verticalAxis = new THREE.Group()
  arrow(verticalAxis, ORIGIN, world(0, 0, VERTICAL_AXIS), AXIS_COLOR, 0.019)
  scene.add(verticalAxis)

  function resizeCamera() {
    if (!camera) return
    const aspect = width / height
    if (camera.isPerspectiveCamera) {
      camera.aspect = aspect
    } else {
      camera.left = -span * aspect / 2
      camera.right = span * aspect / 2
      camera.top = span / 2
      camera.bottom = -span / 2
    }
    camera.updateProjectionMatrix()
  }

  function render() {
    if (!camera) return
    const overhead = Math.abs(camera.getWorldDirection(new THREE.Vector3()).y) > 0.998
    verticalAxis.visible = groups.ground.visible && !overhead
    annotateAxisJ(verticalAxis.visible ? world(0, 0, VERTICAL_AXIS) : null)
    overlay.classList.toggle('highlight-norm', emphasized)
    renderer.render(scene, camera)
    const occupied = []
    for (const { id, node, coordinate, dx, dy } of annotations) {
      node.hidden = !coordinate || !groups[id].visible
      if (node.hidden) continue
      const position = coordinate.clone().project(camera)
      viewport.set((position.x + 1) * width / 2, (1 - position.y) * height / 2)
      node.hidden = Math.abs(position.z) > 1 || viewport.x < 0 || viewport.x > width
        || viewport.y < 0 || viewport.y > height
      if (!node.hidden) {
        const labelWidth = node.offsetWidth
        const labelHeight = node.offsetHeight
        node.hidden = true
        for (const [x, y] of [[dx, dy], [8, -24], [-labelWidth - 8, -24],
          [8, 9], [-labelWidth - 8, 9], [dx, dy + 25], [dx, dy - 25]]) {
          const left = THREE.MathUtils.clamp(viewport.x + x, 3, width - labelWidth - 3)
          const top = THREE.MathUtils.clamp(viewport.y + y, 3, height - labelHeight - 3)
          const right = left + labelWidth + 2
          const bottom = top + labelHeight + 2
          if (occupied.some(rect => left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top)) continue
          node.style.transform = `translate(${left}px, ${top}px)`
          node.hidden = false
          occupied.push({ left, right, top, bottom })
          break
        }
      }
    }
  }

  function resize() {
    width = Math.max(1, stage.clientWidth)
    height = Math.max(1, stage.clientHeight)
    renderer.setSize(width, height, false)
    if (camera && lastMath) reframe()
  }
  new ResizeObserver(resize).observe(stage)
  resize()

  function triangleView(m) {
    return new THREE.Vector3(m.direction[1], 0, m.direction[0])
  }

  function patchSize(m) {
    return Math.max(1.15, Math.max(...m.delta.map(Math.abs)) + 0.1)
  }

  function visibleBounds() {
    const points = []
    for (const group of Object.values(groups)) {
      if (!group.visible || !group.children.length) continue
      const { min, max } = new THREE.Box3().setFromObject(group)
      for (const x of [min.x, max.x]) {
        for (const y of [min.y, max.y]) {
          for (const z of [min.z, max.z]) points.push(new THREE.Vector3(x, y, z))
        }
      }
    }
    if (groups.ground.visible) points.push(world(0, 0, VERTICAL_AXIS))
    return points.length ? points : [ORIGIN]
  }

  function fit(view, m, orientation) {
    const direction = orientation ?? {
      perspective: PERSPECTIVE,
      top: new THREE.Vector3(0, 1, 0.000001).normalize(),
      front: new THREE.Vector3(0, 0, 1),
      side: new THREE.Vector3(1, 0, 0),
      triangle: triangleView(m),
    }[view]
    const fitPoints = visibleBounds()
    const right = new THREE.Vector3().crossVectors(UP, direction).normalize()
    const up = new THREE.Vector3().crossVectors(direction, right).normalize()
    const basis = [right, up, direction]
    const extents = basis.map(axis => {
      const projected = fitPoints.map(coordinate => coordinate.dot(axis))
      return [Math.min(...projected), Math.max(...projected)]
    })
    const target = new THREE.Vector3()
    extents.forEach(([min, max], i) => target.addScaledVector(basis[i], (min + max) / 2))
    if (view === 'triangle') target.copy(world(m.w, m.b, m.loss)).addScaledVector(up, m.rise / 2)
      .addScaledVector(right, m.distance / 2)

    const aspect = width / height
    const margin = 1.27
    span = view === 'triangle'
      ? Math.max(3.5, Math.abs(m.rise) * 1.6, m.distance * 2.3 / aspect)
      : Math.max(2, (extents[1][1] - extents[1][0]) * margin, (extents[0][1] - extents[0][0]) * margin / aspect)
    const tan = Math.tan(THREE.MathUtils.degToRad(36 / 2))
    let distance = 34
    if (view === 'perspective') {
      distance = Math.max(3, ...fitPoints.map(coordinate => {
        const relative = coordinate.clone().sub(target)
        return relative.dot(direction) + Math.max(
          Math.abs(relative.dot(up)) / tan,
          Math.abs(relative.dot(right)) / (tan * aspect),
        ) * margin
      }))
    }
    return { target, direction, distance }
  }

  function reframe(preset = false) {
    const orientation = preset || currentView === 'triangle' ? undefined
      : camera.position.clone().sub(controls.target).normalize()
    const { target, direction, distance } = fit(currentView, lastMath, orientation)
    controls.target.copy(target)
    camera.position.copy(target).addScaledVector(direction, distance)
    camera.zoom = 1
    resizeCamera()
    controls.update()
    render()
  }

  function setView(view, m) {
    lastMath = m
    currentView = view
    controls?.dispose()
    camera = view === 'perspective'
      ? new THREE.PerspectiveCamera(36, width / height, 0.035, 400)
      : new THREE.OrthographicCamera(-1, 1, 1, -1, 0.035, 400)
    controls = new OrbitControls(camera, renderer.domElement)
    controls.minDistance = 0.5
    controls.maxDistance = 220
    controls.minZoom = 0.15
    controls.maxZoom = 30
    reframe(true)
    controls.addEventListener('change', render)
  }

  function showHighlight() {
    for (const id of ['gradient', 'rise']) {
      for (const object of groups[id].children) {
        const { originalX, originalZ } = object.userData
        object.userData.originalX = originalX ?? object.scale.x
        object.userData.originalZ = originalZ ?? object.scale.z
        object.scale.x = object.userData.originalX * (emphasized ? 1.6 : 1)
        object.scale.z = object.userData.originalZ * (emphasized ? 1.6 : 1)
      }
    }
  }

  function update(m, descent = m.descent) {
    const radii = [Math.hypot(m.w, m.b) + 0.32]
    if (groups.crossW.visible) radii.push(Math.hypot(Math.abs(m.w) + 1, m.b))
    if (groups.crossB.visible) radii.push(Math.hypot(m.w, Math.abs(m.b) + 1))
    if (groups.descent.visible) radii.push(Math.hypot(...descent.from), Math.hypot(...descent.to))
    const nextRadius = Math.max(2.8, Math.ceil(Math.max(...radii) * 4) / 4)
    if (nextRadius !== radius) {
      radius = nextRadius
      clear(groups.surface)
      buildSurface(groups.surface, radius, colors.surface)
    }
    for (const [id, group] of Object.entries(groups)) {
      if (id !== 'surface' && id !== 'ground') clear(group)
    }
    clear(rightAngle)

    const p = world(m.w, m.b)
    const lifted = world(m.w, m.b, m.loss)
    const q = world(...m.endpoint)
    const h = world(...m.endpoint, m.loss)
    const s = world(...m.endpoint, m.loss + m.rise)
    const tangent = (w, b) => world(m.w + w, m.b + b, tangentHeight(m, w, b))

    point(groups.parameter, p, colors.parameter)
    point(groups.lifted, lifted, colors.lifted)
    if (m.loss > 1e-10) {
      groups.lossHeight.add(cylinder(p, lifted, 0.022, colors.lossHeight))
    }
    annotateLoss(m.loss ? p.clone().lerp(lifted, 0.52) : null, `J(P) = ${format(m.loss)}`)
    annotateP(p)
    annotateLifted(lifted)

    for (const [id, axis, annotate] of [['crossW', 0, annotateW], ['crossB', 1, annotateB]]) {
      const offsets = t => axis === 0 ? [t, 0] : [0, t]
      groups[id].add(line(Array.from({ length: 65 }, (_, i) => {
        const [dw, db] = offsets(2 * i / 64 - 1)
        const w = m.w + dw
        const b = m.b + db
        return world(w, b, lossAt(w, b))
      }), colors[id], { dashed: true }))
      const start = tangent(...offsets(-1))
      const end = tangent(...offsets(1))
      groups[id].add(cylinder(start, end, 0.025, colors[id]))
      const [dw, db] = offsets(1)
      const runEnd = world(m.w + dw, m.b + db, m.loss)
      if (m.gradient[axis]) {
        groups.partialRuns.add(line([lifted, runEnd], colors[id], { opacity: 0.72 }))
        arrow(groups.partialRuns, runEnd, end, colors[id], 0.018)
      }
      annotate(end)
    }

    if (p.length() > 1e-10) {
      arrow(groups.parameterVector, ORIGIN, p, colors.parameterVector, 0.023, { depthTest: false, depthWrite: false })
      for (const child of groups.parameterVector.children) child.renderOrder = 3
    }
    annotateOrigin(ORIGIN)
    annotateParameterVector(p.length() > 1e-10 ? ORIGIN.clone().lerp(p, 0.53) : null)

    const half = patchSize(m)
    const a = tangent(-half, -half)
    const b = tangent(half, -half)
    const c = tangent(half, half)
    const d = tangent(-half, half)
    const patch = new THREE.BufferGeometry().setFromPoints([a, b, c, d])
    patch.setIndex([0, 1, 2, 0, 2, 3])
    const plane = mesh(patch, colors.plane, {
      side: THREE.DoubleSide, transparent: true, opacity: 0.20, depthWrite: false,
    })
    plane.renderOrder = 2
    groups.plane.add(plane, line([a, b, c, d, a], colors.plane))
    for (const offset of [-2, -1, 0, 1, 2].map(value => value * half / 3)) {
      groups.plane.add(
        line([tangent(-half, offset), tangent(half, offset)], colors.plane, { opacity: 0.35 }),
        line([tangent(offset, -half), tangent(offset, half)], colors.plane, { opacity: 0.35 }),
      )
    }

    for (const [id, vector, annotate, size] of [
      ['gradient', m.gradient, annotateGradient, 0.038],
      ['negative', m.negative, annotateNegative, 0.038],
      ['unit', m.unit, annotateUnit, 0.023],
    ]) {
      const end = vector && m.norm ? world(m.w + vector[0], m.b + vector[1]) : null
      if (end) {
        const options = id === 'unit' ? { depthTest: false, depthWrite: false } : {}
        arrow(groups[id], p, end, colors[id], size, options)
        if (id === 'unit') {
          const ring = new THREE.TorusGeometry(0.085, 0.011, 8, 20)
          const marker = mesh(ring, colors.unit, options)
          marker.rotation.x = -Math.PI / 2
          marker.position.copy(end)
          groups.unit.add(marker)
          for (const child of groups.unit.children) child.renderOrder = 4
        }
      }
      annotate(end)
    }

    if (m.unit) {
      const start = tangent(-1.25 * m.unit[0], -1.25 * m.unit[1])
      const end = tangent(1.25 * m.unit[0], 1.25 * m.unit[1])
      groups.steepest.add(cylinder(start, end, 0.032, colors.steepest))
      annotateSteepest(end)
    } else {
      annotateSteepest(null)
    }

    if (m.distance > 0) {
      arrow(groups.direction, lifted, s, colors.direction, 0.019, { depthTest: false, depthWrite: false })
      for (const child of groups.direction.children) child.renderOrder = 5
      groups.projection.add(line([p, q], colors.projection, { dashed: true }))
      const run = cylinder(lifted, h, 0.024, colors.projection)
      if (run) groups.projection.add(run)
      if (m.loss > 0) groups.projection.add(line([q, h], colors.projection, { dashed: true, opacity: 0.57 }))
      point(groups.projection, q, colors.projection, 0.047)
    }
    if (m.rise) {
      const rise = cylinder(h, s, 0.028, colors.rise)
      if (rise) groups.rise.add(rise)
      const size = Math.min(0.18, m.distance / 3, Math.abs(m.rise) / 3)
      const runInward = h.clone().lerp(lifted, size / m.distance)
      const riseInward = h.clone().lerp(s, size / Math.abs(m.rise))
      rightAngle.add(line([
        runInward, runInward.clone().add(riseInward).sub(h), riseInward,
      ], colors.rise, { opacity: 0.75 }))
    }
    annotateEndpoint(m.distance ? s : null)
    annotateProjection(m.distance ? lifted.clone().lerp(h, 0.5) : null, `d = ${Number(m.distance.toFixed(3))}`)
    annotateGroundEnd(m.distance ? q : null)
    annotateRunEnd(m.distance ? h : null)
    annotateHeight(m.rise ? h.clone().lerp(s, 0.5) : null, 'ΔJₜₐₙ')

    const path = groups.descent
    const from = world(...descent.from)
    const to = world(...descent.to)
    const beforeLoss = world(...descent.from, descent.fromLoss)
    const afterLoss = world(...descent.to, descent.toLoss)
    const predicted = world(...descent.to, descent.fromLoss + descent.predictedChange)
    arrow(path, from, to, colors.descent, 0.038)
    for (const [start, end] of [[from, beforeLoss], [to, afterLoss]]) {
      path.add(line([start, end], colors.descent, { dashed: true, opacity: 0.62 }))
    }
    path.add(line([beforeLoss, predicted], colors.plane, { dashed: true }))
    path.add(line([predicted, afterLoss], colors.rise, { dashed: true }))
    if (descent.distance) {
      path.add(line(Array.from({ length: 49 }, (_, i) => {
        const w = descent.from[0] + descent.vector[0] * i / 48
        const b = descent.from[1] + descent.vector[1] * i / 48
        return world(w, b, lossAt(w, b))
      }), colors.descent))
    }
    for (const coordinate of [from, to, beforeLoss, afterLoss]) point(path, coordinate, colors.descent)
    point(path, predicted, colors.plane, 0.06)
    annotateFrom(from)
    annotateTo(to)
    annotateBeforeLoss(beforeLoss)
    annotateAfterLoss(afterLoss)
    annotatePrediction(predicted)
    showHighlight()
    lastMath = m
    if (camera) reframe()
  }

  return {
    setView,
    update,
    fit: () => reframe(),
    setLayers(ids) {
      for (const [id, group] of Object.entries(groups)) group.visible = ids.includes(id)
      rightAngle.visible = groups.projection.visible && groups.rise.visible
    },
    setHighlight(on) {
      emphasized = on
      showHighlight()
      render()
    },
  }
}
