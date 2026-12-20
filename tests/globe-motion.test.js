import test from 'node:test'
import assert from 'node:assert/strict'
import { shakeDetector } from '../src/globe-motion.js'

test('missing readings, small movements and isolated bumps do not toss snow', () => {
  const read = shakeDetector(() => assert.fail('unexpected shake'))
  assert.equal(read({ timeStamp: 0, acceleration: { x: null } }), false)
  assert.equal(read({ timeStamp: 30, acceleration: { x: 0 } }), true)
  for (let i = 1; i <= 30; i++) {
    read({
      timeStamp: i * 50,
      rotationRate: { beta: 110 * (-1) ** i },
      acceleration: { x: i === 1 ? 20 : i === 20 ? -20 : 2 * (-1) ** i },
    })
  }
})

test('one toss per burst, with direction and bounded strength', () => {
  const tosses = []
  const read = shakeDetector((...args) => tosses.push(args))
  const sample = (timeStamp, y) => read({ timeStamp, acceleration: { y } })
  sample(0, 9)
  sample(90, -9)
  sample(180, 15)
  sample(270, -15)
  sample(620, -45)
  sample(720, 45)
  assert.equal(tosses.length, 2)
  assert.equal(tosses[0][0], -1)
  assert.ok(tosses[0][1] < tosses[1][1])
  assert.deepEqual(tosses[1], [1, 1.3])
})

test('wrist shake with only gyroscope data must reverse on the same axis', () => {
  const tosses = []
  const read = shakeDetector(direction => tosses.push(direction))
  read({ timeStamp: 0, rotationRate: { gamma: -245 } })
  read({ timeStamp: 65, rotationRate: { alpha: 220 } })
  assert.equal(tosses.length, 0)
  read({ timeStamp: 125, rotationRate: { gamma: 230 } })
  assert.deepEqual(tosses, [1])
})

test('gravity alone is ignored, shakes work without linear acceleration', () => {
  const tosses = []
  const read = shakeDetector(direction => tosses.push(direction))
  const sample = (timeStamp, z) => read({
    timeStamp, acceleration: { z: null }, accelerationIncludingGravity: { z },
  })
  sample(0, 9.8)
  sample(90, 9.8)
  sample(180, 9.8)
  sample(270, -1)
  assert.equal(tosses.length, 0)
  sample(360, 20)
  assert.deepEqual(tosses, [1])
})

test('gentle diagonal shakes register across common sensor sampling rates', () => {
  for (const hz of [20, 30, 60, 120]) {
    const tosses = []
    const read = shakeDetector((...args) => tosses.push(args))
    for (let i = 0; i < hz / 2; i++) {
      const a = 4 * Math.sin(6 * Math.PI * i / hz)
      read({ timeStamp: 1000 * i / hz, acceleration: { x: 0.8 * a, y: 0.6 * a, z: 0 } })
    }
    assert.equal(tosses.length, 1, 'sampling at ' + hz + ' Hz')
  }
})

test('use gravity-inclusive readings when the linear values stay at zero', () => {
  const tosses = []
  const read = shakeDetector(direction => tosses.push(direction))
  for (let i = 0; i < 30; i++) {
    read({
      timeStamp: i * 17,
      acceleration: { x: 0, y: 0, z: 0 },
      accelerationIncludingGravity: { x: 4.5 * Math.sin(i * 0.32), y: 9.8, z: 0 },
    })
  }
  assert.equal(tosses.length, 1)
})

test('turning a resting phone from portrait to landscape is not a shake', () => {
  const read = shakeDetector(() => assert.fail('unexpected shake'))
  for (let i = 0; i <= 60; i++) {
    const angle = i * Math.PI / 120
    read({
      timeStamp: i * 17,
      accelerationIncludingGravity: { x: 9.8 * Math.sin(angle), y: 9.8 * Math.cos(angle), z: 0 },
      rotationRate: { alpha: 90 },
    })
  }
})
