import { Schema } from 'mongoose';

/**
 * lq_halving (WATCH ONLY, record only): Bitcoin halving-cycle tracker for the market journal.
 * key `estimate:<UTC date>` one estimate per day (history kept) | `verify` the past halving blocks checked | `btc_daily` BTC-USD closes.
 */
export const HalvingSchema = new Schema(
  {
    key: { type: String, required: true },
    kind: { type: String, enum: ['estimate', 'verify', 'btc_daily'] },
    date: String, // estimate: UTC date it was made
    est: Schema.Types.Mixed, // halving.core Estimate
    ref: Schema.Types.Mixed, // reference numbers from the source (e.g. mempool.space difficulty period average)
    verified: Schema.Types.Mixed, // [{ height, expected, utcDate, time, hash, ok }]
    bars: [{ _id: false, d: String, c: Number }],
    src: String,
    at: Date,
  },
  { collection: 'lq_halving', minimize: false, timestamps: true },
);
HalvingSchema.index({ key: 1 }, { unique: true });
HalvingSchema.index({ kind: 1, date: 1 });
