/**
 * The room switches from the URL (no Three.js here, so the page can read them without loading the scene).
 *
 * The baked room (a Blender-baked shell: walls, a plain ceiling, windows and a polished floor, lit by three lighting
 * sheets mixed in one unlit shader) instead of the procedural one. `?room=baked` turns the round-3 baked room on,
 * `?room=procedural` forces the procedural room, `?roomDay=0..1` sets its brightness (1 = bright, about 0.15 = dark).
 * The same flag brings the baked desk set (one baked kit per desk instead of the procedural desks, chairs, lamps and
 * keyboards).
 *
 * v5 (the round-5 floor: one baked GLB with room, ten placed desks, drum and towers; desks show one stock at a time,
 * the underglow shows the strategy's open-trade health, the two towers' data, the slightly smaller wall overlay;
 * `baked` is on with it) is the default when V5_DEFAULT is true. `?room=v5` always turns it on; `?room=baked` and
 * `?room=procedural` are the escape hatches (v5 off, exactly as before). To roll the default back: V5_DEFAULT = false.
 */
export const V5_DEFAULT = true
export const BAKED_ROOM_DEFAULT = false
export interface RoomOptions { baked: boolean; day: number; v5: boolean }
export function roomOptions(search = typeof location === 'undefined' ? '' : location.search): RoomOptions {
  const q = new URLSearchParams(search), room = q.get('room'), day = parseFloat(q.get('roomDay') ?? '')
  const v5 = room === 'v5' || (V5_DEFAULT && room !== 'baked' && room !== 'procedural')
  return { baked: room === 'baked' || v5 ? true : room === 'procedural' ? false : BAKED_ROOM_DEFAULT, day: Number.isFinite(day) ? Math.max(0, Math.min(1, day)) : 1, v5 }
}

/**
 * v9 (the dec9e floor, Dec 9): a camera-baked room (one Blender plate rendered from the fixed camera, TV9b) with the
 * live surfaces drawn over it in place (12 desk monitors at 2:1, the ticker ring, the main screen and the two side-wall
 * screens). Default when V9_DEFAULT is true. `?room=v9` always turns it on; `?room=v5` (the round-7b floor, kept with
 * its assets), `?room=baked` and `?room=procedural` turn it off. To roll the default back: V9_DEFAULT = false.
 */
export const V9_DEFAULT = true
export function room9(search = typeof location === 'undefined' ? '' : location.search): boolean {
  const room = new URLSearchParams(search).get('room')
  return room === 'v9' || (V9_DEFAULT && room !== 'v5' && room !== 'baked' && room !== 'procedural')
}

/**
 * v10: the EXDAP upper-floor room with the Trade Rail. A v9-style floor (same code) with its own plate and layout.
 * Default since Dec 14 (Jeremy: "make that the main page"). `?room=v9` brings back the desk room; `?room=v5`, `baked`
 * and `procedural` keep working as before. To roll the default back: V10_DEFAULT = false.
 */
export const V10_DEFAULT = true
export function room10(search = typeof location === 'undefined' ? '' : location.search): boolean {
  const room = new URLSearchParams(search).get('room') ?? ''
  if (/^[vr]1[01]$/i.test(room)) return true
  return V10_DEFAULT && room9(search) && room !== 'v9'
}

/**
 * v11: the curved floor in the EXDAP-building style (Dec 21, Jeremy approved the v2 mockup). The v10 page layout (side
 * lanes, the rolling stock strip, the strategy readout) on one seamless curved LED wall with rounded corners, a news and
 * market ribbon across its top in place of the ceiling ring, and a floating console desk carrying the readout. Default
 * since Dec 21; `?room=v10` brings back the Trade Rail room, `?room=v9` the desk room; v5, baked and procedural as before.
 * room10() is true for it too (same page code). To roll the default back: V11_DEFAULT = false.
 */
export const V11_DEFAULT = true
export function room11(search = typeof location === 'undefined' ? '' : location.search): boolean {
  const room = new URLSearchParams(search).get('room') ?? ''
  if (/^[vr]11$/i.test(room)) return true
  return V11_DEFAULT && room10(search) && !/^[vr]10$/i.test(room)
}
