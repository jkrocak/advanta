import { describe, expect, it } from 'vitest'
import { BAKED_ROOM_DEFAULT, V5_DEFAULT, V9_DEFAULT, room9, roomOptions } from './room'

describe('roomOptions', () => {
  it('the default is v5 when V5_DEFAULT is on (else the old default); baked and procedural are escape hatches, v5 off', () => {
    expect(roomOptions('')).toEqual(V5_DEFAULT ? { baked: true, day: 1, v5: true } : { baked: BAKED_ROOM_DEFAULT, day: 1, v5: false })
    expect(roomOptions('?room=baked')).toEqual({ baked: true, day: 1, v5: false })
    expect(roomOptions('?room=procedural')).toEqual({ baked: false, day: 1, v5: false })
    expect(roomOptions('?room=other').v5).toBe(V5_DEFAULT)
  })
  it('?room=v5 turns v5 on and brings the baked room', () => {
    expect(roomOptions('?room=v5')).toEqual({ baked: true, day: 1, v5: true })
    expect(roomOptions('?room=v5&roomDay=0.4')).toEqual({ baked: true, day: 0.4, v5: true })
  })
  it('roomDay is clamped to 0..1', () => {
    expect(roomOptions('?roomDay=3').day).toBe(1)
    expect(roomOptions('?roomDay=-1').day).toBe(0)
  })
})

describe('room9', () => {
  it('v9 is the default when V9_DEFAULT is on; ?room=v5 / baked / procedural turn it off; ?room=v9 always on', () => {
    expect(room9('')).toBe(V9_DEFAULT)
    expect(room9('?room=v9')).toBe(true)
    expect(room9('?room=v5')).toBe(false)
    expect(room9('?room=baked')).toBe(false)
    expect(room9('?room=procedural')).toBe(false)
  })
})

import { V10_DEFAULT, room10 } from './room'
describe('room10 (default since Dec 14)', () => {
  it('is the default floor; ?room=v9 and the older rooms opt out', () => {
    expect(room10('')).toBe(V10_DEFAULT)
    expect(room10('?room=v10')).toBe(true)
    expect(room10('?room=r10')).toBe(true)
    expect(room10('?room=v9')).toBe(false)
    expect(room10('?room=v5')).toBe(false)
    expect(room10('?room=baked')).toBe(false)
  })
})

import { V11_DEFAULT, room11 } from './room'
describe('room11: the curved EXDAP floor (default since Dec 21)', () => {
  it('is the default; ?room=v10 brings back the Trade Rail room, ?room=v9 the desk room, the older rooms as before', () => {
    expect(room11('')).toBe(V11_DEFAULT)
    expect(room11('?room=v11')).toBe(true)
    expect(room11('?room=r11')).toBe(true)
    for (const r of ['v10', 'r10', 'v9', 'v5', 'baked', 'procedural']) expect(room11(`?room=${r}`)).toBe(false)
  })
  it('runs the v10 page code (room10 is true for it); other URL switches still read', () => {
    expect(room10('?room=v11')).toBe(true)
    expect(room10('')).toBe(true)
    expect(room11('?roomDay=0.4&preview=1')).toBe(V11_DEFAULT)
  })
})
