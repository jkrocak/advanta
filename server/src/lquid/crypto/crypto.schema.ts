import { Schema } from 'mongoose';

/** lq_crypto_holdings: manual crypto holdings, one list per user. Watch only: no orders, no strategy, no paper account. */
export const CryptoHoldingSchema = new Schema(
  {
    userId: { type: String, required: true },
    asset: { type: String, required: true }, // BTC, ETH, ... (crypto.core ASSETS)
    qty: { type: Number, required: true },
    buyPrice: { type: Number, required: true }, // USD per unit
    buyDate: { type: String, required: true }, // YYYY-MM-DD
    exchange: { type: String, default: '' },
    notes: { type: String, default: '' },
    source: { type: String, default: 'manual' },
    lotKey: String, // seed lots only: makes a rerun not insert the same lot twice
  },
  { collection: 'lq_crypto_holdings', timestamps: true },
);
CryptoHoldingSchema.index({ userId: 1, buyDate: -1 });
CryptoHoldingSchema.index({ userId: 1, lotKey: 1 }, { unique: true, sparse: true });

/** lq_crypto_meta: one-off markers (the seed) so a deleted seeded row is never re-created. */
export const CryptoMetaSchema = new Schema({ key: { type: String, required: true }, at: Date, info: Schema.Types.Mixed }, { collection: 'lq_crypto_meta', minimize: false });
CryptoMetaSchema.index({ key: 1 }, { unique: true });
