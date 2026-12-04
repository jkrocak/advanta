/**
 * The room switches from the URL (no Three.js here, so the page can read them without loading the scene).
 *
 * The baked room (a Blender-baked shell: walls, a plain ceiling, windows and a polished floor, lit by three lighting
 * sheets mixed in one unlit shader) instead of the procedural one. Off by default until it is approved: flip this to
 * true to make it the default. `?room=baked` turns it on, `?room=procedural` forces it off, `?roomDay=0..1` sets its
 * brightness (1 = bright, about 0.15 = dark). The same flag brings the baked desk set (one baked kit per desk instead
 * of the procedural desks, chairs, lamps and keyboards).
 *
 * `?room=v5` turns on the v5 floor visuals (desks show one stock at a time and take its colour, the two towers' data,
 * the slightly smaller wall overlay) on the round-5 floor (one baked GLB: room, ten placed desks, drum, towers; `baked`
 * is on with it). Every other value (baked, procedural, none) leaves v5 off, exactly as before.
 */
export const BAKED_ROOM_DEFAULT = false
export interface RoomOptions { baked: boolean; day: number; v5: boolean }
export function roomOptions(search = typeof location === 'undefined' ? '' : location.search): RoomOptions {
  const q = new URLSearchParams(search), room = q.get('room'), day = parseFloat(q.get('roomDay') ?? '')
  const v5 = room === 'v5'
  return { baked: room === 'baked' || v5 ? true : room === 'procedural' ? false : BAKED_ROOM_DEFAULT, day: Number.isFinite(day) ? Math.max(0, Math.min(1, day)) : 1, v5 }
}
