import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { FaArrowLeft, FaVideo } from 'react-icons/fa'
import { useAuth } from '../context/AuthContext'
import { API_URL } from '../config'
import '../App.css'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTarget =
    (location.state as { from?: string } | null)?.from || '/dashboard'

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault()
    try {
      setLoading(true)
      setErrorMessage('')

      const { data } = await axios.post(`${API_URL}/api/auth/login`, {
        email,
        password,
      })

      login(data)
      navigate(redirectTarget, { replace: true })
    } catch (error: unknown) {
      const message = axios.isAxiosError(error)
        ? error.response?.data?.message
        : undefined
      setErrorMessage(message || 'Login Failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <Link to="/" className="back-link">
          <FaArrowLeft /> Back to home
        </Link>

        <div className="logo">
          <span className="logo-mark">
            <FaVideo />
          </span>
          <span>IntellMeet</span>
        </div>

        <div className="auth-header">
          <h1>Sign in</h1>
          <p>Continue to your meetings and video rooms</p>
        </div>

        {errorMessage && <div className="auth-error">{errorMessage}</div>}

        <form className="auth-form" onSubmit={(e) => void handleLogin(e)}>
          <div className="field-group">
            <label className="field-label" htmlFor="login-email">
              Email
            </label>
            <input
              id="login-email"
              className="input-control"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              className="input-control"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading}
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="auth-footer">
          New to IntellMeet?{' '}
          <Link to="/register" state={location.state}>
            Create an account
          </Link>
        </p>
      </div>
    </div>
  )
}
