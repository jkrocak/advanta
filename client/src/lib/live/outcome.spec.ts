import { describe, expect, it } from 'vitest'
import { dailyReviewTitle, orderOutcome } from './outcome'

describe('waiting-list outcome text (ProvisionalList)', () => {
  it('pending until the open fill, then filled / skipped / cancelled / vetoed with the reason', () => {
    expect(orderOutcome({ status: 'confirmed', orderStatus: 'pending', filled: null })).toBe('Pending - fills at the open')
    expect(orderOutcome({ status: 'confirmed', orderStatus: 'filled', filled: true, fillPrice: 101.55 })).toBe('Filled $101.55')
    expect(orderOutcome({ orderStatus: 'skipped', filled: false, skipReason: 'cash floor (keep at least 20% in cash)' })).toBe('Skipped · cash floor (keep at least 20% in cash)')
    expect(orderOutcome({ orderStatus: 'cancelled', filled: false, skipReason: 'opened 83.00, above buy zone 82.00' })).toBe('Cancelled · opened 83.00, above buy zone 82.00')
    expect(orderOutcome({ orderStatus: 'vetoed', filled: false, skipReason: 'news veto: downgrade' })).toBe('Vetoed · news veto: downgrade')
  })
  it('the 09:25 ET (8:25 CT) move titles the section by the signal session', () => {
    const fri0925 = Date.parse('2026-12-04T14:25:00Z') // Fri 09:25 ET
    expect(dailyReviewTitle('2026-12-03', fri0925)).toBe('Yesterday (Thu, Dec 3)')
    const mon0925 = Date.parse('2026-12-07T14:25:00Z') // Mon 09:25 ET: Friday's rows
    expect(dailyReviewTitle('2026-12-04', mon0925)).toBe('Yesterday (Fri, Dec 4)')
    expect(dailyReviewTitle('2026-12-02', fri0925)).toBe('Last session (Wed, Dec 2)')
    expect(dailyReviewTitle(null, fri0925)).toBe('Yesterday')
  })
})
