import { Schema } from 'mongoose';
/**
 * LAB tables (forward tests of known ideas). Record only. Nothing in the trading path reads them
 * (enforced by lab-isolation.spec.ts).
 */
export const LabCandidateSchema = new Schema(
  {
    idea: String, // e.g. momentum_first_pullback@1.0.0
    day: String, // ET date
    symbol: String,
    firstSeenAt: Date,
    lastSeenAt: Date,
    seen: Number,
    sources: [String], // which Yahoo screener lists it came from
    snapshot: Schema.Types.Mixed, // price, changePct, volume, avgVolume, float, news headline
    pillars: Schema.Types.Mixed, // { relVol, gain, price, float, news: { value, pass } , topGainer }
    qualified: Boolean,
    qualifiedAt: Date,
  },
  { collection: 'lq_lab_candidates' },
);
LabCandidateSchema.index({ idea: 1, day: 1, symbol: 1 }, { unique: true });

export const LabTradeSchema = new Schema(
  {
    idea: String,
    day: String,
    symbol: String,
    entryAt: Date,
    entry: Number,
    stop: Number,
    target: Number,
    risk: Number,
    exitAt: Date,
    exit: Number,
    reason: String,
    r: Number,
    open: Boolean,
    setup: Schema.Types.Mixed,
    updatedAt: Date,
  },
  { collection: 'lq_lab_trades' },
);
LabTradeSchema.index({ idea: 1, day: 1, symbol: 1 }, { unique: true });

export const LabRunSchema = new Schema(
  { idea: String, day: String, at: Date, ok: Boolean, calls: Number, candidates: Number, qualified: Number, error: String, stoppedBy: String },
  { collection: 'lq_lab_runs' },
);
