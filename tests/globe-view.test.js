import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Box3 } from 'three'
import { home } from '../src/data.js'
import { globeView } from '../src/globe-view.js'
import { addLiftBridge } from '../src/lift-bridge.js'

test('both banks use one centered globe, independent of map selection', () => {
  const view = globeView(home)
  assert.equal(view.bridge, true)
  assert.notEqual(view.center, home)
  assert.equal(view.name, 'Houghton · Hancock')
  assert.deepEqual(
    globeView({ name: 'Hancock', lat: 47.127, lon: -88.58 }),
    view,
  )
  assert.deepEqual(
    globeView({ name: 'My location', lat: 47.124, lon: -88.575 }),
    view,
  )
})

test('other neighborhoods including towns of the same name retain their map center', () => {
  for (const site of [
    { name: 'Hancock', region: 'NY', lat: 41.95, lon: -75.28 },
    { name: 'Calumet', region: 'MI', lat: 47.2467, lon: -88.454 },
    { name: 'My location', lat: 47.11, lon: -88.59 },
  ]) {
    const view = globeView(site)
    assert.equal(view.center, site)
    assert.equal(view.bridge, false)
    assert.equal(view.radius, 0.5)
  }
})

test('snow catches on the deck and towers, and falls to the water elsewhere', () => {
  const village = new Group()
  const floor = addLiftBridge(village, () => 0.039, globeView(home).radius)
  const box = new Box3().setFromObject(village)
  assert.ok(box.max.y < 1 && box.min.y > 0)
  assert.ok(box.max.z > 0.3 && box.min.z < -0.3)
  assert.ok(floor(0, 0) > 0.039)
  assert.ok(floor(0.012, 0.083) > floor(0, 0))
  assert.equal(floor(0.2, 0.1), 0.039)
})
