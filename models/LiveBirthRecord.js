const mongoose = require('mongoose');

const liveBirthRecordSchema = new mongoose.Schema(
  {
    subcentreName: { type: String, required: true, trim: true, index: true },
    rowOrder: { type: Number, required: true, index: true },
    lb1Month: { type: String, default: '' },
    lb1Count: { type: Number, default: 0 },
    mr1Month: { type: String, default: '' },
    mr1Count: { type: Number, default: 0 },
    lb2Month: { type: String, default: '' },
    lb2Count: { type: Number, default: 0 },
    mr2Month: { type: String, default: '' },
    mr2Count: { type: Number, default: 0 },
    gapLbMr1: { type: Number, default: 0 },
    gapLbMr2: { type: Number, default: 0 },
    gapMr1Mr2: { type: Number, default: 0 },
    remarks: { type: String, default: '' },
    status: {
      type: String,
      enum: ['Pending', 'Verified OK', 'Updated & Verified'],
      default: 'Pending',
    },
    isLocked: { type: Boolean, default: false },
    verifiedAt: { type: Date, default: null },
    updatedByClient: { type: Boolean, default: false },
    originalSnapshot: {
      lb1Count: Number,
      mr1Count: Number,
      lb2Count: Number,
      mr2Count: Number,
      gapLbMr1: Number,
      gapLbMr2: Number,
      gapMr1Mr2: Number,
    },
  },
  { timestamps: true }
);

liveBirthRecordSchema.index({ subcentreName: 1, rowOrder: 1 }, { unique: true });

module.exports = mongoose.models.LiveBirthRecord || mongoose.model('LiveBirthRecord', liveBirthRecordSchema);
