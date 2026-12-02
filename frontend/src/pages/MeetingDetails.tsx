import { useEffect, useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import axios from 'axios'
import {
  FaArrowLeft,
  FaCheck,
  FaComments,
  FaCopy,
  FaEdit,
  FaMagic,
  FaVideo,
} from 'react-icons/fa'
import { API_URL } from '../config'
import SummaryMarkdown from '../components/SummaryMarkdown'
import '../App.css'

type TranscriptItem = {
  speaker: string
  text: string
  source?: string
  timestamp?: string
}

type MeetingDetail = {
  _id: string
  title: string
  description: string
  date: string
  status: string
  participants: string[]
  summary?: string
  summaryMeta?: {
    provider?: string
    generatedAt?: string
    pointsCount?: number
  }
  transcript?: TranscriptItem[]
}

export default function MeetingDetails() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [meeting, setMeeting] = useState<MeetingDetail | null>(null)
  const [copied, setCopied] = useState(false)
  const [copiedSummary, setCopiedSummary] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [summaryError, setSummaryError] = useState('')
  const [extraNotes, setExtraNotes] = useState('')
  const [showTranscript, setShowTranscript] = useState(false)

  useEffect(() => {
    const fetchMeeting = async () => {
      try {
        const userInfo = JSON.parse(
          localStorage.getItem('userInfo') || 'null'
        )

        const config = {
          headers: {
            Authorization: `Bearer ${userInfo.token}`,
          },
        }

        const { data } = await axios.get(
          `${API_URL}/api/meetings/${id}`,
          config
        )

        setMeeting(data)
      } catch (error) {
        console.log(error)
      }
    }

    fetchMeeting()
  }, [id])

  const handleCopyInviteLink = async () => {
    if (!meeting?._id) return
    const inviteUrl = `${window.location.origin}/video/${meeting._id}`
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Share this video call link:', inviteUrl)
    }
  }

  const handleCopySummary = async () => {
    if (!meeting?.summary) return
    try {
      await navigator.clipboard.writeText(meeting.summary)
      setCopiedSummary(true)
      setTimeout(() => setCopiedSummary(false), 2000)
    } catch {
      // ignore clipboard failures
    }
  }

  const handleGenerateSummary = async () => {
    if (!meeting?._id) return
    try {
      setGenerating(true)
      setSummaryError('')

      const userInfo = JSON.parse(
        localStorage.getItem('userInfo') || 'null'
      )

      const { data } = await axios.post(
        `${API_URL}/api/meetings/${meeting._id}/summary`,
        {
          extraNotes,
          markCompleted: true,
        },
        {
          headers: {
            Authorization: `Bearer ${userInfo?.token}`,
          },
        }
      )

      setMeeting(data)
      setExtraNotes('')
    } catch (error: unknown) {
      const message = axios.isAxiosError(error)
        ? error.response?.data?.message
        : undefined
      setSummaryError(message || 'Failed to generate AI summary')
    } finally {
      setGenerating(false)
    }
  }

  if (!meeting) {
    return (
      <div className="page-container">
        <div className="surface-card">
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>
            Loading meeting details...
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="page-container">
      <div style={{ marginBottom: '16px' }}>
        <Link to="/dashboard" className="back-link">
          <FaArrowLeft /> Back to dashboard
        </Link>
      </div>

      <div className="surface-card">
        <div className="details-header">
          <div>
            <h1>{meeting.title}</h1>
            <span
              className={`status-badge ${
                meeting.status === 'Completed' ? 'completed' : ''
              }`}
            >
              {meeting.status}
            </span>
          </div>

          <div className="details-actions">
            <button
              className="btn btn-accent"
              onClick={() => navigate(`/video/${meeting._id}`)}
            >
              <FaVideo /> Join Video Call
            </button>

            <button
              className="btn btn-secondary"
              onClick={() => void handleCopyInviteLink()}
            >
              {copied ? <FaCheck /> : <FaCopy />}
              {copied ? 'Link Copied' : 'Copy Invite Link'}
            </button>

            <button
              className="btn btn-secondary"
              onClick={() => navigate(`/chat/${meeting._id}`)}
            >
              <FaComments /> Chat
            </button>

            <button
              className="btn btn-ghost"
              onClick={() => navigate(`/edit-meeting/${meeting._id}`)}
            >
              <FaEdit /> Edit
            </button>
          </div>
        </div>

        <div className="details-grid">
          <div>
            <div className="detail-item-label">Date</div>
            <div className="detail-item-value">
              {new Date(meeting.date).toLocaleDateString()}
            </div>
          </div>

          <div>
            <div className="detail-item-label">Meeting ID</div>
            <div className="detail-item-value detail-mono">{meeting._id}</div>
          </div>
        </div>

        <div style={{ marginBottom: '24px' }}>
          <div className="detail-item-label">Description</div>
          <div className="detail-item-value">
            {meeting.description || 'No description provided.'}
          </div>
        </div>

        <div>
          <div className="detail-item-label">Participants</div>
          {meeting.participants.length === 0 ? (
            <p className="detail-item-value" style={{ color: 'var(--text-muted)' }}>
              No participants listed yet. Share the invite link above so anyone
              can join.
            </p>
          ) : (
            <ul className="participants-chips">
              {meeting.participants.map((participant, index) => (
                <li key={index} className="participant-chip">
                  {participant}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="summary-card">
          <div className="summary-card-header">
            <div className="summary-card-title">
              <h2>AI Meeting Summary</h2>
              {meeting.summaryMeta?.provider && (
                <span className="summary-provider-badge">
                  <FaMagic /> {meeting.summaryMeta.provider}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {meeting.summary && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleCopySummary()}
                >
                  {copiedSummary ? <FaCheck /> : <FaCopy />}
                  {copiedSummary ? 'Copied' : 'Copy Summary'}
                </button>
              )}

              <button
                className="btn btn-accent btn-sm"
                onClick={() => void handleGenerateSummary()}
                disabled={generating}
              >
                <FaMagic />
                {generating
                  ? 'Summarizing...'
                  : meeting.summary
                    ? 'Regenerate Summary'
                    : 'Generate AI Summary'}
              </button>
            </div>
          </div>

          {summaryError && (
            <div className="auth-error" style={{ marginBottom: '12px' }}>
              {summaryError}
            </div>
          )}

          {meeting.summary ? (
            <div className="summary-box">
              <SummaryMarkdown content={meeting.summary} />
            </div>
          ) : (
            <div className="summary-box">
              <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>
                No summary generated yet. End a video call with{' '}
                <strong>End & Summarize</strong> or click{' '}
                <strong>Generate AI Summary</strong> above to summarize chat,
                transcript, and meeting notes.
              </p>
            </div>
          )}

          <div className="field-group" style={{ marginTop: '14px' }}>
            <label className="field-label" htmlFor="details-extra-notes">
              Add additional notes to include (optional)
            </label>
            <textarea
              id="details-extra-notes"
              className="input-control textarea-control"
              placeholder="Paste key points or action items before generating or regenerating the summary..."
              value={extraNotes}
              onChange={(e) => setExtraNotes(e.target.value)}
            />
          </div>

          {meeting.transcript && meeting.transcript.length > 0 && (
            <div style={{ marginTop: '16px' }}>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setShowTranscript((prev) => !prev)}
              >
                {showTranscript ? 'Hide' : 'View'} Recorded Transcript & Notes (
                {meeting.transcript.length})
              </button>

              {showTranscript && (
                <div
                  className="summary-box"
                  style={{
                    marginTop: '10px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  {meeting.transcript.map((item, idx) => (
                    <div key={idx} style={{ fontSize: '13px' }}>
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {item.speaker}:
                      </strong>{' '}
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {item.text}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
