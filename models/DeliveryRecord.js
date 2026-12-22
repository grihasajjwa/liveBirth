const mongoose = require('mongoose');

const deliveryRecordSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, index: true },
    monthOrder: { type: Number, required: true, index: true },
    slNo: { type: Number, default: 0 },
    gpName: { type: String, required: true, trim: true, index: true },
    subcentreName: { type: String, required: true, trim: true, index: true },
    govtNormal: { type: Number, default: 0 },
    govtCDelivery: { type: Number, default: 0 },
    privateNormal: { type: Number, default: 0 },
    privateCDelivery: { type: Number, default: 0 },
    trainedDai: { type: Number, default: 0 },
    untrainedDai: { type: Number, default: 0 },
    totalLiveBirth: { type: Number, default: 0 },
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
      govtNormal: Number,
      govtCDelivery: Number,
      privateNormal: Number,
      privateCDelivery: Number,
      trainedDai: Number,
      untrainedDai: Number,
      totalLiveBirth: Number,
      remarks: String,
    },
  },
  { timestamps: true }
);

deliveryRecordSchema.index({ month: 1, gpName: 1, subcentreName: 1 }, { unique: true });

module.exports = mongoose.models.DeliveryRecord || mongoose.model('DeliveryRecord', deliveryRecordSchema);
