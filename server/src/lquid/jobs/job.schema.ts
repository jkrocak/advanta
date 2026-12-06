import { Schema } from 'mongoose';

/**
 * lq_jobs: the persisted job queue (docs/JOBS.md). One document per job. `dedupeKey` is unique, so the same
 * scheduled slot (for example `intraday:2026-12-07 10:30:0`) can only ever be one job, however often it is enqueued.
 */
export const JOB_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const JobSchema = new Schema(
  {
    _id: { type: String }, // job id (uuid)
    type: { type: String, required: true },
    dedupeKey: { type: String, required: true },
    lane: String, // jobs in one lane run one at a time
    payload: Schema.Types.Mixed,
    status: { type: String, enum: JOB_STATUSES, required: true },
    attempts: { type: Number, default: 0 }, // times a process started it
    interruptions: { type: Number, default: 0 }, // starts that ended because the API process died (restart, crash)
    owner: Schema.Types.Mixed, // { bootId, pid, host } of the process running it
    heartbeatAt: Date,
    queuedAt: Date,
    startedAt: Date,
    finishedAt: Date,
    error: String,
    result: Schema.Types.Mixed, // compact summary (large results are cut)
    history: [{ _id: false, at: Date, event: String, note: String }],
  },
  { collection: 'lq_jobs', timestamps: true, minimize: false },
);
JobSchema.index({ dedupeKey: 1 }, { unique: true });
JobSchema.index({ status: 1, queuedAt: 1 });
JobSchema.index({ type: 1, createdAt: -1 });
