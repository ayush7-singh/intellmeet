import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axios from 'axios'
import { FaArrowLeft, FaPaperPlane } from 'react-icons/fa'
import socket from '../socket'
import { API_URL } from '../config'
import '../App.css'

type ChatMessage = {
  meetingId?: string
  sender: string
  text: string
}

export default function Chat() {
  const { id } = useParams()

  const [message, setMessage] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const bottomRef = useRef<HTMLDivElement>(null)

  const currentUser = (() => {
    try {
      return JSON.parse(localStorage.getItem('userInfo') || 'null')
    } catch {
      return null
    }
  })()

  const currentSender =
    currentUser?.name || currentUser?.email || 'User'

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!id) return

    socket.emit('joinMeeting', id)

    const loadMessages = async () => {
      try {
        const { data } = await axios.get(`${API_URL}/api/messages/${id}`)
        setMessages(data)
      } catch (error) {
        console.log(error)
      }
    }

    loadMessages()

    const handleReceive = (data: ChatMessage) => {
      setMessages((prev) => [...prev, data])
    }

    socket.on('receiveMessage', handleReceive)

    return () => {
      socket.off('receiveMessage', handleReceive)
    }
  }, [id])

  const sendMessage = async () => {
    const trimmed = message.trim()
    if (!trimmed) return

    const newMessage: ChatMessage = {
      meetingId: id,
      sender: currentSender,
      text: trimmed,
    }

    try {
      await axios.post(`${API_URL}/api/messages`, newMessage)
      socket.emit('sendMessage', newMessage)
      setMessage('')
    } catch (error) {
      console.log(error)
    }
  }

  return (
    <div className="page-container">
      <div style={{ marginBottom: '16px' }}>
        <Link to={id ? `/meeting/${id}` : '/dashboard'} className="back-link">
          <FaArrowLeft /> Back to meeting
        </Link>
      </div>

      <div className="surface-card chat-page-card">
        <div
          style={{
            paddingBottom: '16px',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <h1 style={{ fontSize: '20px', fontWeight: 600 }}>Meeting Chat</h1>
        </div>

        <div className="chat-messages-scroll">
          {messages.length === 0 ? (
            <p className="video-chat-empty">
              No messages yet. Start the conversation.
            </p>
          ) : (
            messages.map((msg, index) => (
              <div
                key={index}
                className={`chat-bubble ${
                  msg.sender === currentSender ? 'own' : ''
                }`}
              >
                <div className="chat-bubble-sender">{msg.sender}</div>
                <div className="chat-bubble-text">{msg.text}</div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <div className="chat-compose-bar">
          <input
            className="input-control"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void sendMessage()
              }
            }}
            placeholder="Write a message..."
          />

          <button
            className="btn btn-accent"
            onClick={() => void sendMessage()}
            disabled={!message.trim()}
          >
            <FaPaperPlane /> Send
          </button>
        </div>
      </div>
    </div>
  )
}
