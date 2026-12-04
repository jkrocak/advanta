import { describe, expect, it } from 'vitest'
import { BAKED_ROOM_DEFAULT, V5_DEFAULT, roomOptions } from './room'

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
