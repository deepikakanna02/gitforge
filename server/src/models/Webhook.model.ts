import mongoose, { Document, Schema, Model } from 'mongoose';

/** What a webhook can subscribe to. `ping` is always sent on request and is not listed here. */
export const WEBHOOK_EVENTS = ['push', 'branch', 'issues', 'pull_request', 'release', 'star', 'fork'] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export interface IWebhook extends Document {
  _id: mongoose.Types.ObjectId;
  repository: mongoose.Types.ObjectId;
  url: string;
  /** Used to sign each delivery. Never returned by the API; `hasSecret` says whether one is set. */
  secret: string;
  events: WebhookEvent[];
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
  lastResponse?: { status: number | null; ok: boolean; error?: string; at: Date };
  createdAt: Date;
  updatedAt: Date;
}

const webhookSchema = new Schema<IWebhook>(
  {
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    url: { type: String, required: true, maxlength: 2048 },
    secret: { type: String, default: '', select: false },
    events: { type: [String], enum: WEBHOOK_EVENTS, default: ['push'] },
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lastResponse: {
      status: { type: Number, default: null },
      ok: Boolean,
      error: String,
      at: Date,
    },
  },
  { timestamps: true }
);

webhookSchema.index({ repository: 1, active: 1 });

export const Webhook: Model<IWebhook> = mongoose.model<IWebhook>('Webhook', webhookSchema);

/** One attempt to deliver one event to one webhook. The newest 50 per webhook are kept. */
export interface IWebhookDelivery extends Document {
  _id: mongoose.Types.ObjectId;
  webhook: mongoose.Types.ObjectId;
  repository: mongoose.Types.ObjectId;
  guid: string;
  event: string;
  action?: string;
  redelivery: boolean;
  request: { url: string; headers: Record<string, string>; body: string };
  response?: { status: number; headers: Record<string, string>; body: string };
  ok: boolean;
  error?: string;
  durationMs: number;
  createdAt: Date;
}

const deliverySchema = new Schema<IWebhookDelivery>(
  {
    webhook: { type: Schema.Types.ObjectId, ref: 'Webhook', required: true },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    guid: { type: String, required: true },
    event: { type: String, required: true },
    action: String,
    redelivery: { type: Boolean, default: false },
    request: { url: String, headers: Schema.Types.Mixed, body: String },
    response: { status: Number, headers: Schema.Types.Mixed, body: String },
    ok: { type: Boolean, default: false },
    error: String,
    durationMs: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

deliverySchema.index({ webhook: 1, createdAt: -1 });

export const WebhookDelivery: Model<IWebhookDelivery> = mongoose.model<IWebhookDelivery>('WebhookDelivery', deliverySchema);
