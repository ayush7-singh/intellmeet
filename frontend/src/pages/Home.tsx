import { Link } from 'react-router-dom'
import {
  FaCheck,
  FaComments,
  FaDesktop,
  FaMicrophone,
  FaPhoneSlash,
  FaShieldAlt,
  FaUsers,
  FaVideo,
} from 'react-icons/fa'
import { useAuth } from '../context/AuthContext'
import '../App.css'

export default function Home() {
  const { user } = useAuth()

  return (
    <div className="app">
      <header className="navbar">
        <Link to="/" className="logo">
          <span className="logo-mark">
            <FaVideo />
          </span>
          <span>IntellMeet</span>
        </Link>

        <nav className="nav-links">
          <a href="#features">Features</a>
          <Link to={user ? '/dashboard' : '/login'}>Workspace</Link>
        </nav>

        <div className="nav-buttons">
          {user ? (
            <Link to="/dashboard" className="btn btn-primary">
              Open Dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost">
                Sign In
              </Link>
              <Link to="/register" className="btn btn-primary">
                Get Started
              </Link>
            </>
          )}
        </div>
      </header>

      <section className="hero">
        <div className="hero-left">
          <div className="badge">
            <span className="badge-dot" />
            <span>Multi-User Video & Real-Time Collaboration</span>
          </div>

          <h1>
            Focused meetings,
            <br />
            <span>built without clutter.</span>
          </h1>

          <p>
            Schedule meetings, invite teammates, share your screen, and
            collaborate with real-time video and persistent meeting chat in a
            clean workspace.
          </p>

          <div className="hero-buttons">
            <Link
              to={user ? '/create-meeting' : '/register'}
              className="btn btn-primary"
            >
              Start a Meeting
            </Link>

            <Link
              to={user ? '/dashboard' : '/login'}
              className="btn btn-secondary"
            >
              {user ? 'Go to Dashboard' : 'Sign In'}
            </Link>
          </div>

          <div className="features-row">
            <span>
              <FaCheck /> Peer-to-peer WebRTC
            </span>
            <span>
              <FaCheck /> Screen sharing
            </span>
            <span>
              <FaCheck /> Live meeting chat
            </span>
          </div>
        </div>

        <div className="hero-right">
          <div className="meeting-card">
            <div className="meeting-header">
              <h3>Product Sync</h3>
              <span className="live-pill">4 in call</span>
            </div>

            <div className="preview-grid">
              <div className="preview-tile">
                <img
                  src="https://i.pravatar.cc/300?img=1"
                  alt="Participant 1"
                />
                <span className="preview-tile-label">Ananya</span>
              </div>

              <div className="preview-tile">
                <img
                  src="https://i.pravatar.cc/300?img=2"
                  alt="Participant 2"
                />
                <span className="preview-tile-label">Rohan</span>
              </div>

              <div className="preview-tile">
                <img
                  src="https://i.pravatar.cc/300?img=3"
                  alt="Participant 3"
                />
                <span className="preview-tile-label">Meera</span>
              </div>

              <div className="preview-tile">
                <img
                  src="https://i.pravatar.cc/300?img=4"
                  alt="Participant 4"
                />
                <span className="preview-tile-label">Kabir</span>
              </div>
            </div>

            <div className="preview-controls">
              <span>
                <FaMicrophone />
              </span>
              <span>
                <FaVideo />
              </span>
              <span>
                <FaDesktop />
              </span>
              <span className="end">
                <FaPhoneSlash />
              </span>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="features-section">
        <div className="features-section-header">
          <h2>Everything your team needs in one room</h2>
          <p>
            Fast scheduling, direct invite links, and multi-participant calls.
          </p>
        </div>

        <div className="cards">
          <div className="feature-card">
            <div className="feature-icon">
              <FaUsers />
            </div>
            <h3>Multi-User Video</h3>
            <p>
              Host group video calls with responsive participant grids, camera
              toggles, and audio-only fallbacks.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">
              <FaDesktop />
            </div>
            <h3>Instant Screen Share</h3>
            <p>
              Present slides, code, or documents to everyone in the room with
              one click.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">
              <FaComments />
            </div>
            <h3>Persistent Chat</h3>
            <p>
              Message inside the video room or dedicated chat view with real-time
              Socket.IO sync and MongoDB history.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">
              <FaShieldAlt />
            </div>
            <h3>Private Access</h3>
            <p>
              JWT-authenticated workspaces where invited participants can join
              directly by link or meeting ID.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
