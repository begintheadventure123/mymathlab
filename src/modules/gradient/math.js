export const DEFAULTS = Object.freeze({ w: 2, b: 1, angle: 0, distance: 1, rate: 0.1 })
export const POINT_LIMIT = 2.5

export const lossAt = (w, b) => w * w + b * b
const dot = ([a, b], [x, y]) => a * x + b * y

export function tangentHeight({ loss, gradient }, dw, db) {
  return loss + dot(gradient, [dw, db])
}

export function evaluate({ w, b, angle, distance, rate }) {
  const parameter = [w, b]
  const loss = lossAt(w, b)
  const gradient = [2 * w, 2 * b]
  const norm = Math.hypot(...gradient)
  const unit = norm ? gradient.map(value => value / norm) : null
  const bearing = (norm ? Math.atan2(b, w) : 0) + angle * Math.PI / 180
  const direction = [Math.cos(bearing), Math.sin(bearing)].map(value =>
    Math.abs(value) < 1e-15 ? 0 : value)
  const slope = Math.abs(angle) === 90 ? 0 : dot(gradient, direction)
  const rise = distance * slope
  const delta = direction.map(value => value * distance)
  const endpoint = [w + delta[0], b + delta[1]]
  const endpointLoss = lossAt(...endpoint)
  const step = gradient.map(value => -rate * value)
  const next = [w + step[0], b + step[1]]
  const nextLoss = lossAt(...next)
  const descent = {
    from: parameter, to: next, fromLoss: loss, toLoss: nextLoss, vector: step,
    distance: Math.hypot(...step), norm, rate,
    predictedChange: dot(gradient, step), actualChange: nextLoss - loss,
  }

  return {
    w, b, parameter, loss, gradient, negative: gradient.map(value => -value), norm, unit,
    bearing: (bearing * 180 / Math.PI + 360) % 360, direction, slope, rise, delta, endpoint,
    endpointLoss, length: Math.hypot(distance, rise),
    inclination: Math.atan(slope) * 180 / Math.PI, distance,
    maxInclination: Math.atan(norm) * 180 / Math.PI,
    step, next, nextLoss, descent,
  }
}
