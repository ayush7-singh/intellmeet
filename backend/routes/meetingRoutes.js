const express = require('express')

const router = express.Router()

const {
  createMeeting,
  getMeetings,
  getMeetingById,
  joinMeeting,
  addTranscriptEntry,
  transcribeAudioChunk,
  generateSummary,
  updateMeeting,
  deleteMeeting,
} = require('../controllers/meetingController')

const {
  protect,
} = require('../middleware/authMiddleware')

router
  .route('/')
  .post(protect, createMeeting)
  .get(protect, getMeetings)

router.post('/:id/join', protect, joinMeeting)
router.post('/:id/transcript', protect, addTranscriptEntry)
router.post('/:id/audio-transcript', protect, transcribeAudioChunk)
router.post('/:id/summary', protect, generateSummary)

router
  .route('/:id')
  .get(protect, getMeetingById)
  .put(protect, updateMeeting)
  .delete(protect, deleteMeeting)

module.exports = router