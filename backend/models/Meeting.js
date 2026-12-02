const mongoose = require('mongoose')

const meetingSchema = mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      default: '',
    },

    date: {
      type: Date,
      required: true,
    },

    participants: [
      {
        type: String,
      },
    ],

    status: {
      type: String,
      default: 'Scheduled',
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },

    transcript: [
      {
        speaker: {
          type: String,
          required: true,
        },
        text: {
          type: String,
          required: true,
        },
        source: {
          type: String,
          default: 'speech',
        },
        timestamp: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    summary: {
      type: String,
      default: '',
    },

    summaryMeta: {
      provider: {
        type: String,
        default: '',
      },
      generatedAt: {
        type: Date,
      },
      pointsCount: {
        type: Number,
        default: 0,
      },
    },
  },
  {
    timestamps: true,
  }
)

module.exports = mongoose.model('Meeting', meetingSchema)
