import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { FaArrowLeft } from 'react-icons/fa'
import { API_URL } from '../config'
import '../App.css'

export default function CreateMeeting() {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState('')
  const [participants, setParticipants] = useState('')
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const navigate = useNavigate()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      setSaving(true)
      setErrorMessage('')

      const userInfo = JSON.parse(
        localStorage.getItem('userInfo') || '{}'
      )

      await axios.post(
        `${API_URL}/api/meetings`,
        {
          title,
          description,
          date,
          participants: participants
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean),
        },
        {
          headers: {
            Authorization: `Bearer ${userInfo.token}`,
          },
        }
      )

      navigate('/dashboard')
    } catch (error: unknown) {
      const message = axios.isAxiosError(error)
        ? error.response?.data?.message
        : undefined
      setErrorMessage(message || 'Failed to create meeting')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card auth-card-wide">
        <Link to="/dashboard" className="back-link">
          <FaArrowLeft /> Back to dashboard
        </Link>

        <div className="auth-header">
          <h1>Create meeting</h1>
          <p>Schedule a meeting room and invite teammates by email</p>
        </div>

        {errorMessage && <div className="auth-error">{errorMessage}</div>}

        <form className="auth-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="field-group">
            <label className="field-label" htmlFor="meeting-title">
              Title
            </label>
            <input
              id="meeting-title"
              className="input-control"
              type="text"
              placeholder="Weekly design review"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="meeting-desc">
              Description
            </label>
            <textarea
              id="meeting-desc"
              className="input-control textarea-control"
              placeholder="Agenda, notes, or context..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="meeting-date">
              Date
            </label>
            <input
              id="meeting-date"
              className="input-control"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="meeting-participants">
              Participants (comma-separated emails)
            </label>
            <input
              id="meeting-participants"
              className="input-control"
              type="text"
              placeholder="alice@company.com, bob@company.com"
              value={participants}
              onChange={(e) => setParticipants(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ flex: 1 }}
              disabled={saving}
            >
              {saving ? 'Creating...' : 'Create Meeting'}
            </button>
            <Link to="/dashboard" className="btn btn-secondary">
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
