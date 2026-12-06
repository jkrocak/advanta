import { Schema } from 'mongoose';

/** lq_market_journal: one document per ET calendar date (record only; docs/market-journal/README.md). */
export const MarketJournalSchema = new Schema(
  {
    date: { type: String, required: true }, // YYYY-MM-DD (ET calendar date)
    version: String,
    kind: { type: String, enum: ['snapshot', 'backfill'] }, // snapshot = taken that day; backfill = rebuilt later from history
    backfilled: Boolean,
    equityOpen: Boolean, // US equities had a session that date
    m: Schema.Types.Mixed, // id -> JField (v, chg, prev, asOf, src, at, closed?, partial?, why?)
    fng: Schema.Types.Mixed, // crypto Fear & Greed { v, label, asOf, src, at, why? }
    headlines: Schema.Types.Mixed, // { items: [{ title, source, publisher, url, publishedAt, symbol, label }], src, at } | { items: [], why }
    lquid: Schema.Types.Mixed, // LQUID's own state that day, or { why }
    sources: Schema.Types.Mixed, // per-source status of the run that wrote it
    halving: Schema.Types.Mixed, // Bitcoin halving countdown that day (watch only; journal/halving.core journalHalving)
    tags: [String], // event tags, e.g. 'halving', 'halving −500 d', 'halving +500 d (estimated)'
    takenAt: Date,
    updatedBy: String,
  },
  { collection: 'lq_market_journal', minimize: false, timestamps: true },
);
MarketJournalSchema.index({ date: 1 }, { unique: true });
