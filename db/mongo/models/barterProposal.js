const mongoose = require('mongoose');

const barterProposalSchema = new mongoose.Schema(
  {
    initiatorId: { type: String, required: true },
    status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
    steps: { type: Array, default: [] },
    participantIds: { type: [String], default: [] },
    conversationId: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BarterProposal', barterProposalSchema);