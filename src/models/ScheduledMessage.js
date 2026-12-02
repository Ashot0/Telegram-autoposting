const mongoose = require('mongoose');
const { MONGODB_SCHEDULED_MESSAGE_COLLECTION } = require('../config');

const scheduledMessageSchema = new mongoose.Schema(
	{
		sendDate: { type: Date, required: true },
		messageData: { type: mongoose.Schema.Types.Mixed, required: true },
		mediaGroupId: String,
		jobId: String,
		status: {
			type: String,
			enum: ['pending', 'processing', 'sent', 'failed'],
			default: 'pending',
		},
		createdAt: { type: Date, default: Date.now },
		editVersion: { type: Number, default: 0 },
	},
	{ collection: MONGODB_SCHEDULED_MESSAGE_COLLECTION }
);

module.exports = mongoose.model('ScheduledMessage', scheduledMessageSchema);
