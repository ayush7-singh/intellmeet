const mongoose = require('mongoose')
const Meeting = require('../models/Meeting')
const Message = require('../models/Message')
const {
  generateMeetingSummary,
  transcribeAudioBuffer,
} = require('../services/aiSummaryService')

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const normalizeParticipants = (participants) => {
  if (!participants) return []
  const list = Array.isArray(participants)
    ? participants
    : String(participants).split(',')

  return list
    .map((item) => String(item).trim())
    .filter(Boolean)
}

const buildParticipantAccessFilter = (user) => {
  const identifiers = [user?.email, user?.name]
    .filter(Boolean)
    .map(
      (value) =>
        new RegExp(`^\\s*${escapeRegex(String(value).trim())}\\s*$`, 'i')
    )

  if (identifiers.length === 0) {
    return { createdBy: user._id }
  }

  return {
    $or: [
      { createdBy: user._id },
      { participants: { $in: identifiers } },
    ],
  }
}

const createMeeting = async (req, res) => {
  try {
    const meeting = await Meeting.create({
      title: req.body.title,
      description: req.body.description,
      date: req.body.date,
      participants: normalizeParticipants(req.body.participants),
      createdBy: req.user._id,
    })

    res.status(201).json(meeting)
  } catch (error) {
    res.status(500).json({
      message: error.message,
    })
  }
}

const getMeetings = async (req, res) => {
  try {
    const meetings = await Meeting.find(
      buildParticipantAccessFilter(req.user)
    ).sort({ date: 1, createdAt: -1 })

    res.json(meetings)
  } catch (error) {
    res.status(500).json({
      message: error.message,
    })
  }
}

const getMeetingById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const meeting = await Meeting.findOne({
      _id: req.params.id,
      ...buildParticipantAccessFilter(req.user),
    })

    if (!meeting) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    res.json(meeting)
  } catch (error) {
    res.status(500).json({
      message: error.message,
    })
  }
}

const joinMeeting = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const meeting = await Meeting.findById(req.params.id)

    if (!meeting) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const isCreator =
      meeting.createdBy &&
      String(meeting.createdBy) === String(req.user._id)

    const userEmail = (req.user.email || '').trim().toLowerCase()
    const userName = (req.user.name || '').trim().toLowerCase()

    const alreadyParticipant = (meeting.participants || []).some((entry) => {
      const normalized = String(entry).trim().toLowerCase()
      return (
        (userEmail && normalized === userEmail) ||
        (userName && normalized === userName)
      )
    })

    if (!isCreator && !alreadyParticipant) {
      const identifier = req.user.email || req.user.name
      if (identifier) {
        meeting.participants.push(identifier)
        await meeting.save()
      }
    }

    res.json(meeting)
  } catch (error) {
    res.status(500).json({
      message: error.message,
    })
  }
}

const deleteMeeting = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const meeting = await Meeting.findOne({
      _id: req.params.id,
      createdBy: req.user._id,
    })

    if (!meeting) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    await meeting.deleteOne()

    res.json({
      message: 'Meeting deleted',
    })
  } catch (error) {
    res.status(500).json({
      message: error.message,
    })
  }
}

const updateMeeting = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const meeting = await Meeting.findOne({
      _id: req.params.id,
      createdBy: req.user._id,
    })

    if (!meeting) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    meeting.title = req.body.title || meeting.title

    meeting.description =
      req.body.description !== undefined
        ? req.body.description
        : meeting.description

    meeting.date = req.body.date || meeting.date

    if (req.body.participants !== undefined) {
      meeting.participants = normalizeParticipants(req.body.participants)
    }

    const updatedMeeting = await meeting.save()

    res.json(updatedMeeting)
  } catch (error) {
    res.status(500).json({
      message: error.message,
    })
  }
}

const addTranscriptEntry = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const text = String(req.body.text || '').trim()
    if (!text) {
      return res.status(400).json({
        message: 'Transcript text is required',
      })
    }

    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const entry = {
      speaker:
        String(req.body.speaker || '').trim() ||
        req.user.name ||
        req.user.email ||
        'Participant',
      text,
      source: req.body.source === 'note' ? 'note' : 'speech',
      timestamp: req.body.timestamp ? new Date(req.body.timestamp) : new Date(),
    }

    if (!Array.isArray(meeting.transcript)) {
      meeting.transcript = []
    }
    meeting.transcript.push(entry)
    await meeting.save()

    res.status(201).json(meeting.transcript[meeting.transcript.length - 1])
  } catch (error) {
    res.status(500).json({
      message: error.message,
    })
  }
}

const generateSummary = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    if (Array.isArray(req.body?.transcriptEntries)) {
      if (!Array.isArray(meeting.transcript)) {
        meeting.transcript = []
      }
      const existingKeys = new Set(
        meeting.transcript.map(
          (item) => `${String(item.speaker).trim()}:${String(item.text).trim()}`
        )
      )
      for (const item of req.body.transcriptEntries) {
        const text = String(item?.text || '').trim()
        const speaker = String(item?.speaker || 'Participant').trim()
        if (!text) continue
        const key = `${speaker}:${text}`
        if (existingKeys.has(key)) continue
        existingKeys.add(key)
        meeting.transcript.push({
          speaker,
          text,
          source: item?.source === 'note' ? 'note' : 'speech',
          timestamp: item?.timestamp ? new Date(item.timestamp) : new Date(),
        })
      }
    }

    const messages = await Message.find({ meetingId: meeting._id }).sort({
      createdAt: 1,
    })

    const result = await generateMeetingSummary({
      meeting,
      messages,
      extraNotes: req.body?.extraNotes || '',
    })

    meeting.summary = result.summary
    meeting.summaryMeta = {
      provider: result.provider,
      generatedAt: new Date(),
      pointsCount: result.pointsCount,
    }

    if (req.body?.markCompleted !== false) {
      meeting.status = 'Completed'
    }

    const updatedMeeting = await meeting.save()
    res.json(updatedMeeting)
  } catch (error) {
    res.status(500).json({
      message: error.message,
    })
  }
}

const transcribeAudioChunk = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const audioBase64 = String(req.body?.audioBase64 || '').trim()
    if (!audioBase64) {
      return res.status(400).json({
        message: 'Audio payload is required',
      })
    }

    const meeting = await Meeting.findById(req.params.id)
    if (!meeting) {
      return res.status(404).json({
        message: 'Meeting not found',
      })
    }

    const buffer = Buffer.from(audioBase64, 'base64')
    if (buffer.length < 256) {
      return res.json({ configured: true, text: '', entry: null })
    }

    const result = await transcribeAudioBuffer({
      buffer,
      mimeType: req.body?.mimeType,
    })

    if (!result.configured) {
      return res.json({ configured: false, text: '', entry: null })
    }

    if (!result.text) {
      return res.json({ configured: true, text: '', entry: null })
    }

    const entry = {
      speaker:
        String(req.body?.speaker || '').trim() ||
        req.user.name ||
        req.user.email ||
        'Participant',
      text: result.text,
      source: 'speech',
      timestamp: new Date(),
    }

    if (!Array.isArray(meeting.transcript)) {
      meeting.transcript = []
    }
    meeting.transcript.push(entry)
    await meeting.save()

    res.status(201).json({
      configured: true,
      text: result.text,
      provider: result.provider,
      entry: meeting.transcript[meeting.transcript.length - 1],
    })
  } catch (error) {
    res.status(500).json({
      message: error.message,
    })
  }
}

module.exports = {
  createMeeting,
  getMeetings,
  getMeetingById,
  joinMeeting,
  addTranscriptEntry,
  transcribeAudioChunk,
  generateSummary,
  updateMeeting,
  deleteMeeting,
}
