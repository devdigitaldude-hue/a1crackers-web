import mongoose from 'mongoose';

export const STATUSES = ['new', 'contacted', 'interested', 'follow_up', 'converted', 'not_interested'];
export const SCHEMES = [300, 400, 500, 750, 1000, 1500];

const noteSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now },
    by: { type: String, default: 'admin' },
  },
  { _id: true },
);

const leadSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    phone: { type: String, required: true, match: /^[6-9]\d{9}$/ },
    address: { type: String, required: true, trim: true, minlength: 5, maxlength: 500 },
    scheme: { type: Number, required: true, enum: SCHEMES },

    status: { type: String, enum: STATUSES, default: 'new' },
    notes: { type: [noteSchema], default: [] },
    followUpDate: { type: Date },
    lastContactedAt: { type: Date },

    submissionCount: { type: Number, default: 1 },
    lastSubmittedAt: { type: Date, default: Date.now },
    ctaSource: { type: String, maxlength: 60 },

    utm_source: { type: String, maxlength: 200 },
    utm_medium: { type: String, maxlength: 200 },
    utm_campaign: { type: String, maxlength: 200 },
    utm_content: { type: String, maxlength: 200 },
    utm_term: { type: String, maxlength: 200 },
    referrer: { type: String, maxlength: 500 },
    landingUrl: { type: String, maxlength: 500 },
    userAgent: { type: String, maxlength: 400 },
    ip: { type: String, maxlength: 64 },

    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true },
);

leadSchema.index({ createdAt: -1 });
leadSchema.index({ status: 1 });
leadSchema.index({ scheme: 1 });
leadSchema.index({ phone: 1 });
leadSchema.index({ isArchived: 1, followUpDate: 1 });
leadSchema.index({ name: 'text', phone: 'text', address: 'text' });

export default mongoose.model('Lead', leadSchema);
