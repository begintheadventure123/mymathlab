import { colors, format } from './lessons.js'

const INK = '#27354a'

export function createComparison(top, section) {
  let state
  const observer = new ResizeObserver(draw)
  observer.observe(top)
  observer.observe(section)

  function draw() {
    if (!state) return
    const { model: m, visible, rotating } = state
    const p = m.parameter
    const end = p.map((value, i) => value + m.gradient[i])
    const probe = m.distance ? m.endpoint : p.map((value, i) => value + m.direction[i])
    const unit = m.unit && p.map((value, i) => value + m.unit[i])
    const points = [[0, 0], p]
    if (visible.has('gradient')) points.push(end)
    if (visible.has('unit') && unit) points.push(unit)
    if (visible.has('projection')) {
      if (rotating) {
        const radius = m.distance || 1
        points.push([p[0] - radius, p[1] - radius], [p[0] + radius, p[1] + radius])
      } else {
        points.push(probe)
      }
    }
    const topLayout = layout(top, points, 2.2, [48, 32])
    const sectionLayout = layout(section, [[0, 0], [m.distance, m.rise]], 1.25, [54, 30])
    if (!topLayout || !sectionLayout) return
    const tallest = rotating
      ? layout(section, [[0, 0], [m.distance, m.norm * m.distance]], 1.25, [54, 30]).scale
      : sectionLayout.scale
    const scale = Math.min(topLayout.scale, tallest)
    drawTop(plot(top, topLayout, scale), state, { p, end, probe, unit })
    drawSection(plot(section, sectionLayout, scale), state)
  }

  return {
    update(model, angle, highlighted, visible, rotating) {
      state = { model, angle, highlighted, visible, rotating }
      draw()
    },
  }
}

function layout(canvas, points, minSpan, padding) {
  const { clientWidth: width, clientHeight: height } = canvas
  if (width <= 2 * padding[0] || height <= 2 * padding[1]) return null
  const xs = points.map(point => point[0])
  const ys = points.map(point => point[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const scale = Math.min((width - 2 * padding[0]) / Math.max(maxX - minX, minSpan),
    (height - 2 * padding[1]) / Math.max(maxY - minY, minSpan))
  return { width, height, center: [(minX + maxX) / 2, (minY + maxY) / 2], scale }
}

function plot(canvas, { width, height, center }, scale) {
  const ratio = Math.min(window.devicePixelRatio, 2)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const pixelWidth = Math.round(width * ratio)
  const pixelHeight = Math.round(height * ratio)
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const at = ([x, y]) => [width / 2 + (x - center[0]) * scale, height / 2 - (y - center[1]) * scale]

  function segment(from, to, color, weight, arrow = false, dashed = false) {
    const [x1, y1] = at(from)
    const [x2, y2] = at(to)
    const length = Math.hypot(x2 - x1, y2 - y1)
    if (length < 0.01) return
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.lineCap = 'round'
    ctx.setLineDash(dashed ? [4, 4] : [])
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    ctx.setLineDash([])
    if (!arrow) return
    const size = Math.min(10, length * 0.43)
    const angle = Math.atan2(y2 - y1, x2 - x1)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(x2, y2)
    ctx.lineTo(x2 - size * Math.cos(angle - 0.44), y2 - size * Math.sin(angle - 0.44))
    ctx.lineTo(x2 - size * Math.cos(angle + 0.44), y2 - size * Math.sin(angle + 0.44))
    ctx.closePath()
    ctx.fill()
  }

  const labels = []
  function label(point, text, color = INK, dx = 8, dy = -15) {
    const [x, y] = at(point)
    ctx.font = '600 13px system-ui, sans-serif'
    const boxWidth = ctx.measureText(text).width + 8
    for (const [fx, fy] of [[dx, dy], [7, 8], [-boxWidth - 6, -19],
      [-boxWidth - 6, 8], [10, -32], [10, 25]]) {
      const left = Math.max(3, Math.min(width - boxWidth - 3, x + fx))
      const top = Math.max(3, Math.min(height - 21, y + fy))
      const right = left + boxWidth + 1
      const bottom = top + 19
      if (labels.some(rect => left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top)) continue
      ctx.fillStyle = '#fffffff0'
      ctx.fillRect(left, top, boxWidth, 18)
      ctx.fillStyle = color
      ctx.textBaseline = 'middle'
      ctx.fillText(text, left + 4, top + 9)
      labels.push({ left, top, right, bottom })
      break
    }
  }

  function mark(point, color = INK) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(...at(point), 3.5, 0, 2 * Math.PI)
    ctx.fill()
  }

  return { ctx, segment, label, mark, at, scale, center, width, height }
}

function drawTop(chart, { model: m, angle, highlighted, visible }, { p, end, probe, unit }) {
  if (!chart) return
  const { ctx, segment, label, mark, at, scale, center, width, height } = chart
  const extentX = width / scale / 2 - 0.15
  const extentY = height / scale / 2 - 0.15
  if (visible.has('ground')) {
    const wEnd = [center[0] + extentX, 0]
    const bEnd = [0, center[1] + extentY]
    segment([center[0] - extentX, 0], wEnd, '#b3c0d4', 1, true)
    segment([0, center[1] - extentY], bEnd, '#b3c0d4', 1, true)
    label(wEnd, 'w', '#526583', -24, 3)
    label(bEnd, 'b', '#526583', 7, 3)
  }
  if (visible.has('gradient') && m.norm) {
    if (highlighted) segment(p, end, '#efacc3', 10)
    segment(p, end, colors.gradient, 3.6, true)
    label(end, `‖∇J‖ = ${format(m.norm)}`, colors.gradient, -55, -25)
  }
  if (visible.has('projection')) {
    segment(p, probe, colors.projection, 1.9, true, !m.distance)
    label(probe, m.distance ? `Q · d=${format(m.distance)}` : 'u · d=0', colors.projection, 6, 8)
  }
  if (unit && visible.has('unit')) {
    const [x, y] = at(unit)
    ctx.strokeStyle = colors.unit
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(x, y, 4.8, 0, 2 * Math.PI)
    ctx.stroke()
    label(unit, 'ĝ · 长度 1', colors.unit, 9, -26)
  }
  if (m.norm && angle && visible.has('gradient') && visible.has('projection')) {
    const bearing = Math.atan2(m.gradient[1], m.gradient[0])
    const rotation = angle * Math.PI / 180
    const radius = Math.min(32, Math.max(17, scale * 0.64))
    ctx.strokeStyle = '#6d5aad'
    ctx.lineWidth = 1.35
    ctx.beginPath()
    ctx.arc(...at(p), radius, -bearing, -bearing - rotation, angle > 0)
    ctx.stroke()
    const labelRadius = (radius + 12) / scale
    label([p[0] + Math.cos(bearing + rotation / 2) * labelRadius,
      p[1] + Math.sin(bearing + rotation / 2) * labelRadius], `${format(angle)}°`, '#59469b', -12, -8)
  }
  if (visible.has('parameter')) {
    mark(p)
    label(p, 'P', INK, -21, 7)
  }
}

function drawSection(chart, { model: m, highlighted, visible }) {
  const p = [0, 0]
  const h = [m.distance, 0]
  const s = [m.distance, m.rise]
  if (!chart) return
  const { segment, label, mark } = chart
  const showRun = visible.has('projection')
  const showRise = visible.has('rise')
  const showLine = visible.has('direction')
  const showStart = visible.has('lifted')
  if (!m.distance) {
    if (showStart || showRun || showLine) {
      mark(p)
      label(p, 'P′ = H = S', INK, 9, -22)
    }
    return
  }

  if (showLine) segment(p, s, colors.direction, 2.6)
  if (showRun) segment(p, h, colors.projection, 3)
  if (showRise && m.rise) {
    if (highlighted) segment(h, s, '#d9b3f1', 10)
    segment(h, s, colors.rise, 3.2, true)
    label([m.distance, m.rise / 2], `ΔJₜₐₙ = ${format(m.rise)}`, colors.rise, 7, -9)
  }
  if (showRun && showRise && m.rise) {
    const size = Math.min(m.distance, Math.abs(m.rise), 0.48) / 2.6
    const y = Math.sign(m.rise) * size
    segment([m.distance - size, 0], [m.distance - size, y], colors.projection, 1)
    segment([m.distance - size, y], [m.distance, y], colors.projection, 1)
  }
  if (showStart) {
    mark(p)
    label(p, 'P′', INK, -24, -20)
  }
  if (showRun) {
    mark(h, colors.projection)
    label(h, !m.rise && showLine ? 'H = S' : 'H', colors.projection, 7, 8)
    label([m.distance / 2, 0], `d = ${format(m.distance)}`, colors.projection, -15, m.rise < 0 ? -24 : 9)
  }
  if (showLine && (m.rise || !showRun)) {
    mark(s, colors.direction)
    label(s, 'S', colors.direction, 7, m.rise < 0 ? 6 : -24)
  }
}
