import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { FaArrowLeft, FaVideo } from 'react-icons/fa'
import { useAuth } from '../context/AuthContext'
import { API_URL } from '../config'
import '../App.css'

export default function Register() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTarget =
    (location.state as { from?: string } | null)?.from || '/dashboard'

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault()
    try {
      setLoading(true)
      setErrorMessage('')

      const { data } = await axios.post(`${API_URL}/api/auth/register`, {
        name,
        email,
        password,
      })

      login(data)
      navigate(redirectTarget, { replace: true })
    } catch (error: unknown) {
      const message = axios.isAxiosError(error)
        ? error.response?.data?.message
        : undefined
      setErrorMessage(message || 'Registration Failed')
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
          <h1>Create account</h1>
          <p>Start scheduling and hosting multi-user calls</p>
        </div>

        {errorMessage && <div className="auth-error">{errorMessage}</div>}

        <form className="auth-form" onSubmit={(e) => void handleRegister(e)}>
          <div className="field-group">
            <label className="field-label" htmlFor="register-name">
              Full name
            </label>
            <input
              id="register-name"
              className="input-control"
              type="text"
              placeholder="Ayush Singh"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="register-email">
              Email
            </label>
            <input
              id="register-email"
              className="input-control"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="register-password">
              Password
            </label>
            <input
              id="register-password"
              className="input-control"
              type="password"
              placeholder="Create a password"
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
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p className="auth-footer">
          Already have an account?{' '}
          <Link to="/login" state={location.state}>
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
