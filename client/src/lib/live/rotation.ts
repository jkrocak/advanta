/**
 * The empty-view pause of the live view (round 7): after a full pass through Potential buys AND In trades (every page
 * of both lists shown once) both side panels clear for a few seconds so the skyline is visible. The wall rotation
 * tells us when a list's sequence ends; this only counts passes. Pure: no timers.
 */
export const QUIET_MS = 5_000

export class RotationGate {
  private buy = false
  private trade = false
  /**
   * Call when a list's sequence ends. `last` = the page just shown was that list's last page (a one-page list always
   * is); `otherEmpty` = the other list has nothing to show (it counts as done). Returns true once, when both lists
   * have completed a pass since the last pause (then resets).
   */
  finish(side: 'buy' | 'trade', last: boolean, otherEmpty = false): boolean {
    if (last) { if (side === 'buy') this.buy = true; else this.trade = true }
    if (otherEmpty) { if (side === 'buy') this.trade = true; else this.buy = true }
    if (this.buy && this.trade) { this.buy = this.trade = false; return true }
    return false
  }
  reset() { this.buy = this.trade = false }
}
