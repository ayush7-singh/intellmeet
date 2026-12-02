import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import {
  FaCalendarAlt,
  FaChartLine,
  FaPlus,
  FaSignOutAlt,
  FaVideo,
} from 'react-icons/fa'
import { useAuth } from '../context/AuthContext'
import { API_URL } from '../config'
import '../App.css'

type MeetingItem = {
  _id: string
  title: string
  description?: string
  date: string
  status: string
  participants?: string[]
  createdBy?: string
  summary?: string
}

const extractRoomId = (rawInput: string) => {
  const trimmed = rawInput.trim()
  if (!trimmed) return ''

  const match = trimmed.match(/\/(?:video|meeting|chat)\/([^/?#]+)/i)
  if (match?.[1]) {
    return match[1]
  }
  return trimmed.replace(/^\/+|\/+$/g, '')
}

export default function Dashboard() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [meetings, setMeetings] = useState<MeetingItem[]>([])
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'completed'>('all')
  const [joinInput, setJoinInput] = useState('')
  const [joining, setJoining] = useState(false)

  const upcomingMeetings = meetings.filter(
    (meeting) => new Date(meeting.date) > new Date()
  ).length

  const completedMeetings = meetings.filter(
    (meeting) => meeting.status === 'Completed'
  ).length

  const totalParticipants = new Set(
    meetings.flatMap((meeting) => meeting.participants || [])
  ).size

  const filteredMeetings = meetings.filter((meeting) => {
    if (filter === 'upcoming') {
      return new Date(meeting.date) > new Date()
    }
    if (filter === 'completed') {
      return meeting.status === 'Completed'
    }
    return true
  })

  useEffect(() => {
    const fetchMeetings = async () => {
      try {
        const userInfo = JSON.parse(
          localStorage.getItem('userInfo') || 'null'
        )
        if (!userInfo?.token) return

        const config = {
          headers: {
            Authorization: `Bearer ${userInfo.token}`,
          },
        }

        const { data } = await axios.get(
          `${API_URL}/api/meetings`,
          config
        )

        setMeetings(data)
      } catch (error) {
        console.log(error)
      }
    }

    fetchMeetings()
  }, [])

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const handleJoinByCode = async () => {
    const roomId = extractRoomId(joinInput)
    if (!roomId) return

    setJoining(true)
    try {
      const userInfo = JSON.parse(
        localStorage.getItem('userInfo') || 'null'
      )
      if (userInfo?.token && /^[a-f\d]{24}$/i.test(roomId)) {
        await axios.post(
          `${API_URL}/api/meetings/${roomId}/join`,
          {},
          {
            headers: {
              Authorization: `Bearer ${userInfo.token}`,
            },
          }
        )
      }
    } catch {
      // Allow joining ad-hoc rooms or calls even if meeting metadata isn't in DB
    } finally {
      setJoining(false)
      navigate(`/video/${roomId}`)
    }
  }

  const deleteMeeting = async (meetingId: string) => {
    try {
      const userInfo = JSON.parse(
        localStorage.getItem('userInfo') || 'null'
      )

      const config = {
        headers: {
          Authorization: `Bearer ${userInfo.token}`,
        },
      }

      await axios.delete(
        `${API_URL}/api/meetings/${meetingId}`,
        config
      )

      setMeetings(
        meetings.filter((meeting) => meeting._id !== meetingId)
      )
    } catch (error) {
      console.log(error)
    }
  }

  return (
    <div className="dashboard">
      <aside className="sidebar">
        <div>
          <div className="sidebar-brand">
            <div className="logo">
              <span className="logo-mark">
                <FaVideo />
              </span>
              <span>IntellMeet</span>
            </div>
          </div>

          <ul className="sidebar-nav">
            <li>
              <button
                className={`sidebar-nav-btn ${filter === 'all' ? 'active' : ''}`}
                onClick={() => setFilter('all')}
              >
                <FaChartLine /> Overview
              </button>
            </li>

            <li>
              <button
                className={`sidebar-nav-btn ${filter === 'upcoming' ? 'active' : ''}`}
                onClick={() => setFilter('upcoming')}
              >
                <FaCalendarAlt /> Upcoming
              </button>
            </li>

            <li>
              <button
                className="sidebar-nav-btn"
                onClick={() => navigate('/create-meeting')}
              >
                <FaPlus /> New Meeting
              </button>
            </li>
          </ul>
        </div>

        <div className="sidebar-footer">
          {user && (
            <div className="sidebar-user">
              <div className="sidebar-user-name">{user.name}</div>
              <div className="sidebar-user-email">{user.email}</div>
            </div>
          )}

          <button className="sidebar-nav-btn" onClick={handleLogout}>
            <FaSignOutAlt /> Sign Out
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        <div className="page-header">
          <div>
            <h1>Meetings</h1>
            <p className="page-subtitle">
              Create rooms, join shared calls, and manage upcoming sessions.
            </p>
          </div>

          <button
            className="btn btn-primary"
            onClick={() => navigate('/create-meeting')}
          >
            <FaPlus /> New Meeting
          </button>
        </div>

        <div className="dashboard-actions-bar">
          <div className="join-room-form">
            <input
              type="text"
              className="input-control"
              placeholder="Paste Meeting ID or invite link to join..."
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void handleJoinByCode()
                }
              }}
            />
            <button
              className="btn btn-accent"
              onClick={() => void handleJoinByCode()}
              disabled={joining || !joinInput.trim()}
            >
              <FaVideo /> {joining ? 'Joining...' : 'Join Call'}
            </button>
          </div>
        </div>

        <div className="stats-grid">
          <div className="stat-card">
            <p>Total Meetings</p>
            <h2>{meetings.length}</h2>
          </div>

          <div className="stat-card">
            <p>Upcoming</p>
            <h2>{upcomingMeetings}</h2>
          </div>

          <div className="stat-card">
            <p>Completed</p>
            <h2>{completedMeetings}</h2>
          </div>

          <div className="stat-card">
            <p>Invited Participants</p>
            <h2>{totalParticipants}</h2>
          </div>
        </div>

        <div className="dashboard-table">
          <div className="table-header-row">
            <h2>Your Meetings</h2>

            <div className="filter-tabs">
              <button
                className={`filter-tab ${filter === 'all' ? 'active' : ''}`}
                onClick={() => setFilter('all')}
              >
                All
              </button>
              <button
                className={`filter-tab ${filter === 'upcoming' ? 'active' : ''}`}
                onClick={() => setFilter('upcoming')}
              >
                Upcoming
              </button>
              <button
                className={`filter-tab ${filter === 'completed' ? 'active' : ''}`}
                onClick={() => setFilter('completed')}
              >
                Completed
              </button>
            </div>
          </div>

          {filteredMeetings.length === 0 ? (
            <div className="empty-state">
              No meetings found. Create a new meeting or paste an invite link
              above to join one.
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Meeting</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredMeetings.map((meeting) => {
                  const isOwner =
                    !meeting.createdBy ||
                    !user?._id ||
                    String(meeting.createdBy) === String(user._id)

                  return (
                    <tr key={meeting._id}>
                      <td>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <button
                            className="meeting-title-link"
                            onClick={() => navigate(`/meeting/${meeting._id}`)}
                          >
                            {meeting.title}
                          </button>
                          {meeting.summary && (
                            <span className="summary-provider-badge">
                              AI Summary
                            </span>
                          )}
                        </div>
                      </td>

                      <td>{new Date(meeting.date).toLocaleDateString()}</td>

                      <td>
                        <span
                          className={`status-badge ${
                            meeting.status === 'Completed' ? 'completed' : ''
                          }`}
                        >
                          {meeting.status}
                        </span>
                      </td>

                      <td>
                        <div className="table-actions-cell">
                          <button
                            className="btn btn-accent btn-sm"
                            onClick={() => navigate(`/video/${meeting._id}`)}
                          >
                            Join Call
                          </button>

                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              navigate(`/meeting/${meeting._id}`)
                            }
                          >
                            Details
                          </button>

                          {isOwner && (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => void deleteMeeting(meeting._id)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  )
}
