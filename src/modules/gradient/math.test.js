import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULTS, evaluate, tangentHeight } from './math.js'

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${actual} ≈ ${expected}`)
}

test('coordinate cross-section slopes build the gradient at a nonzero point', () => {
  const model = evaluate({ ...DEFAULTS, w: -1.5, b: 0.75 })
  assert.deepEqual(model.parameter, [-1.5, 0.75])
  assert.deepEqual(model.gradient, [-3, 1.5])
  const loss = (w, b) => w ** 2 + b ** 2
  const h = 0.001
  close(model.gradient[0], (loss(-1.5 + h, 0.75) - loss(-1.5 - h, 0.75)) / (2 * h))
  close(model.gradient[1], (loss(-1.5, 0.75 + h) - loss(-1.5, 0.75 - h)) / (2 * h))
  close(tangentHeight(model, 1, 0) - model.loss, -3)
  close(tangentHeight(model, 0, 1) - model.loss, 1.5)
})

test('one unit of horizontal run realizes the maximum slope and a distinct hypotenuse', () => {
  const model = evaluate(DEFAULTS)
  close(Math.hypot(...model.unit), 1)
  close(model.norm, Math.sqrt(20))
  close(model.rise / model.distance, Math.sqrt(20))
  close(model.rise, Math.sqrt(20))
  close(model.length, Math.sqrt(21))
  assert.notEqual(model.norm, model.length)
})

test('only the directional slope rotates and the approximation error is squared run', () => {
  for (const w of [-2.5, -1.5, 0, 0.75, 2.5]) {
    for (const b of [-2.5, -0.75, 0, 1.5, 2.5]) {
      for (const angle of [-180, -90, -45, 0, 30, 90, 180]) {
        for (const distance of [0, 0.1, 1, 1.5]) {
          const model = evaluate({ ...DEFAULTS, w, b, angle, distance })
          const norm = 2 * Math.sqrt(w ** 2 + b ** 2)
          const directional = norm * Math.cos(angle * Math.PI / 180)
          close(model.norm, norm)
          close(model.slope, directional)
          close(model.rise, distance * directional)
          close(Math.hypot(...model.direction), 1)
          close(model.endpointLoss - model.loss - model.rise, distance ** 2)
          close(tangentHeight(model, ...model.delta), model.loss + model.rise)
          if (norm) close(Math.hypot(...model.unit), 1)
          else assert.equal(model.unit, null)
        }
      }
    }
  }
})

test('true descent movement, linear prediction, and loss improvement are distinct', () => {
  for (const [w, b] of [[2, 1], [-2.5, 1.75], [0, 0]]) {
    for (const rate of [0, 0.1, 0.5, 0.75, 1]) {
      const { descent } = evaluate({ ...DEFAULTS, w, b, rate })
      const loss = w ** 2 + b ** 2
      const factor = 1 - 2 * rate
      close(descent.to[0], factor * w)
      close(descent.to[1], factor * b)
      close(descent.distance, 2 * rate * Math.sqrt(loss))
      close(descent.predictedChange, -4 * rate * loss)
      close(descent.actualChange, (factor ** 2 - 1) * loss)
      close(descent.actualChange - descent.predictedChange, descent.distance ** 2)
    }
  }
})
