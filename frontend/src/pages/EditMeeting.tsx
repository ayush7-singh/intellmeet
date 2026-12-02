import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import axios from 'axios'
import { FaArrowLeft } from 'react-icons/fa'
import { API_URL } from '../config'
import '../App.css'

export default function EditMeeting() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState('')
  const [participants, setParticipants] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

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

        setTitle(data.title || '')
        setDescription(data.description || '')
        setDate(data.date ? data.date.split('T')[0] : '')
        setParticipants((data.participants || []).join(', '))
      } catch (error) {
        console.log(error)
        setErrorMessage('Failed to load meeting')
      } finally {
        setLoading(false)
      }
    }

    fetchMeeting()
  }, [id])

  const handleUpdate = async (e: FormEvent) => {
    e.preventDefault()
    try {
      setSaving(true)
      setErrorMessage('')

      const userInfo = JSON.parse(
        localStorage.getItem('userInfo') || 'null'
      )

      const config = {
        headers: {
          Authorization: `Bearer ${userInfo.token}`,
        },
      }

      await axios.put(
        `${API_URL}/api/meetings/${id}`,
        {
          title,
          description,
          date,
          participants: participants
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean),
        },
        config
      )

      navigate(`/meeting/${id}`)
    } catch (error: unknown) {
      const message = axios.isAxiosError(error)
        ? error.response?.data?.message
        : undefined
      setErrorMessage(message || 'Failed to update meeting')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card auth-card-wide">
        <Link to={`/meeting/${id}`} className="back-link">
          <FaArrowLeft /> Back to meeting
        </Link>

        <div className="auth-header">
          <h1>Edit meeting</h1>
          <p>Update meeting details or invited participants</p>
        </div>

        {errorMessage && <div className="auth-error">{errorMessage}</div>}

        {loading ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>
            Loading meeting details...
          </p>
        ) : (
          <form className="auth-form" onSubmit={(e) => void handleUpdate(e)}>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-title">
                Title
              </label>
              <input
                id="edit-title"
                className="input-control"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="edit-desc">
                Description
              </label>
              <textarea
                id="edit-desc"
                className="input-control textarea-control"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="edit-date">
                Date
              </label>
              <input
                id="edit-date"
                className="input-control"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="edit-participants">
                Participants (comma-separated emails)
              </label>
              <input
                id="edit-participants"
                className="input-control"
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
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <Link to={`/meeting/${id}`} className="btn btn-secondary">
                Cancel
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
