import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import axios from 'axios'
import {
  FaCheck,
  FaClosedCaptioning,
  FaComments,
  FaCopy,
  FaDesktop,
  FaFileAlt,
  FaMagic,
  FaMicrophone,
  FaMicrophoneSlash,
  FaPaperPlane,
  FaPhoneSlash,
  FaTimes,
  FaUsers,
  FaVideo,
  FaVideoSlash,
} from 'react-icons/fa'
import socket from '../socket'
import { API_URL } from '../config'
import { useAuth } from '../context/AuthContext'
import SummaryMarkdown from '../components/SummaryMarkdown'
import '../App.css'

type PeerMeta = {
  socketId: string
  name?: string
  userId?: string | null
  micOn?: boolean
  camOn?: boolean
  screenSharing?: boolean
}

type RemotePeerView = {
  socketId: string
  name: string
  stream: MediaStream
  trackRevision: number
  hasVideoTrack: boolean
  micOn: boolean
  camOn: boolean
  screenSharing: boolean
  connectionState: RTCPeerConnectionState
}

type PeerRecord = {
  pc: RTCPeerConnection
  remoteStream: MediaStream
  pendingCandidates: RTCIceCandidateInit[]
  isInitiator: boolean
  tracksAdded: boolean
  closed: boolean
}

type SignalMessage = {
  type?: RTCSdpType | 'candidate'
  sdp?: string
  candidate?: RTCIceCandidateInit
}

type ChatMessage = {
  meetingId?: string
  sender: string
  text: string
}

type TranscriptEntry = {
  speaker: string
  text: string
  source: 'speech' | 'note'
  timestamp?: string
}

type SummaryResult = {
  summary: string
  provider?: string
  endedBy?: string
}

type SpeechRecognitionAlternativeLike = { transcript: string }
type SpeechRecognitionResultLike = {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
}
type SpeechRecognitionEventLike = {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}
type SpeechRecognitionInstance = {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const commaIndex = result.indexOf(',')
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : '')
    }
    reader.onerror = () => reject(new Error('Failed to read audio chunk'))
    reader.readAsDataURL(blob)
  })

const getSupportedAudioMimeType = () => {
  if (typeof MediaRecorder === 'undefined') return ''
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ]
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || ''
}

const getSpeechRecognitionConstructor = ():
  | SpeechRecognitionConstructor
  | undefined => {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  return win.SpeechRecognition || win.webkitSpeechRecognition
}

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
}

const isMongoObjectId = (value: string) => /^[a-f\d]{24}$/i.test(value)

const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'P'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function RemoteVideoTile({ peer }: { peer: RemotePeerView }) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const videoEl = videoRef.current
    if (!videoEl) return
    videoEl.srcObject = peer.stream
    videoEl.play().catch(() => { })
  }, [peer.stream, peer.trackRevision, peer.camOn, peer.hasVideoTrack])

  const showVideo = peer.hasVideoTrack && peer.camOn

  return (
    <div className="video-tile">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className={`video-element ${peer.screenSharing ? 'video-screen-share' : ''
          } ${showVideo ? '' : 'video-element-hidden'}`}
      />

      {!showVideo && (
        <div className="video-avatar-fallback">
          <div className="video-avatar-circle">
            {getInitials(peer.name)}
          </div>
          <span className="video-avatar-status">
            {peer.hasVideoTrack ? 'Camera Off' : 'Audio / View Only'}
          </span>
        </div>
      )}

      <div className="video-tile-overlay">
        <div className="video-name-pill">
          <span>{peer.name}</span>
          {peer.screenSharing && (
            <span className="video-badge-tag">Sharing</span>
          )}
          {(peer.connectionState === 'new' ||
            peer.connectionState === 'connecting') && (
              <span className="video-badge-connecting">Connecting...</span>
            )}
        </div>

        <div className="video-status-icons">
          {!peer.micOn && (
            <span className="status-icon-muted" title="Microphone muted">
              <FaMicrophoneSlash />
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export default function VideoRoom() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const storedUser =
    user ||
    (() => {
      try {
        return JSON.parse(localStorage.getItem('userInfo') || 'null')
      } catch {
        return null
      }
    })()

  const displayName =
    storedUser?.name || storedUser?.email || 'Participant'
  const storedToken: string | undefined = storedUser?.token

  const localVideoRef = useRef<HTMLVideoElement>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const screenTrackRef = useRef<MediaStreamTrack | null>(null)
  const peersRef = useRef<Map<string, PeerRecord>>(new Map())
  const peerMetaRef = useRef<Map<string, PeerMeta>>(new Map())
  const pendingEarlyCandidatesRef = useRef<
    Map<string, RTCIceCandidateInit[]>
  >(new Map())
  const chatBottomRef = useRef<HTMLDivElement>(null)

  const [meetingTitle, setMeetingTitle] = useState('Video Meeting Room')
  const [remotePeers, setRemotePeers] = useState<RemotePeerView[]>([])
  const [hasCamera, setHasCamera] = useState(false)
  const [hasMic, setHasMic] = useState(false)
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(true)
  const [screenSharing, setScreenSharing] = useState(false)
  const [mediaNotice, setMediaNotice] = useState('')
  const [copiedLink, setCopiedLink] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [sidebarTab, setSidebarTab] = useState<'chat' | 'notes'>('chat')
  const [chatInput, setChatInput] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  const speechSupported = Boolean(getSpeechRecognitionConstructor())
  const mediaRecorderSupported = typeof MediaRecorder !== 'undefined'
  const [whisperAvailable, setWhisperAvailable] = useState(
    Boolean(id && isMongoObjectId(id) && storedToken && mediaRecorderSupported)
  )
  const [captionsEnabled, setCaptionsEnabled] = useState(
    mediaRecorderSupported || speechSupported
  )
  const [interimCaption, setInterimCaption] = useState('')
  const [transcriptEntries, setTranscriptEntries] = useState<TranscriptEntry[]>(
    []
  )
  const [noteInput, setNoteInput] = useState('')
  const [leaveModalOpen, setLeaveModalOpen] = useState(false)
  const [extraNotes, setExtraNotes] = useState('')
  const [summarizing, setSummarizing] = useState(false)
  const [summaryError, setSummaryError] = useState('')
  const [summaryModal, setSummaryModal] = useState<SummaryResult | null>(null)
  const [copiedSummary, setCopiedSummary] = useState(false)

  const transcriptEntriesRef = useRef<TranscriptEntry[]>(transcriptEntries)
  const notesBottomRef = useRef<HTMLDivElement>(null)
  const pendingAudioUploadsRef = useRef<Set<Promise<void>>>(new Set())
  const flushAudioRef = useRef<(() => Promise<void>) | null>(null)
  const interimCaptionRef = useRef('')

  const chatOpenRef = useRef(chatOpen)
  const sidebarTabRef = useRef(sidebarTab)
  useEffect(() => {
    chatOpenRef.current = chatOpen
    sidebarTabRef.current = sidebarTab
  }, [chatOpen, sidebarTab])

  useEffect(() => {
    transcriptEntriesRef.current = transcriptEntries
    notesBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [transcriptEntries, chatOpen, sidebarTab])

  const openSidebarTab = (tab: 'chat' | 'notes') => {
    if (chatOpen && sidebarTab === tab) {
      setChatOpen(false)
      return
    }
    setSidebarTab(tab)
    setChatOpen(true)
    if (tab === 'chat') {
      setUnreadCount(0)
    }
  }

  const handleToggleChat = () => {
    openSidebarTab('chat')
  }

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, chatOpen])

  const upsertPeerView = useCallback(
    (socketId: string, record: PeerRecord) => {
      const meta = peerMetaRef.current.get(socketId)
      const videoTracks = record.remoteStream.getVideoTracks()
      const hasLiveVideo = videoTracks.some(
        (track) => track.readyState === 'live'
      )

      setRemotePeers((prev) => {
        const existingIndex = prev.findIndex(
          (item) => item.socketId === socketId
        )
        const nextEntry: RemotePeerView = {
          socketId,
          name: meta?.name || 'Participant',
          stream: new MediaStream(record.remoteStream.getTracks()),
          trackRevision:
            (existingIndex >= 0 ? prev[existingIndex].trackRevision : 0) + 1,
          hasVideoTrack: hasLiveVideo,
          micOn: meta?.micOn ?? true,
          camOn: meta?.camOn ?? true,
          screenSharing: meta?.screenSharing ?? false,
          connectionState: record.pc.connectionState,
        }

        if (existingIndex === -1) {
          return [...prev, nextEntry]
        }

        const updated = [...prev]
        updated[existingIndex] = nextEntry
        return updated
      })
    },
    []
  )

  const updatePeerMetadataView = useCallback(
    (socketId: string, patch: Partial<PeerMeta>) => {
      const existingMeta = peerMetaRef.current.get(socketId) || { socketId }
      const mergedMeta: PeerMeta = { ...existingMeta, ...patch, socketId }
      peerMetaRef.current.set(socketId, mergedMeta)

      setRemotePeers((prev) =>
        prev.map((peer) =>
          peer.socketId === socketId
            ? {
              ...peer,
              name: mergedMeta.name || peer.name,
              micOn:
                typeof mergedMeta.micOn === 'boolean'
                  ? mergedMeta.micOn
                  : peer.micOn,
              camOn:
                typeof mergedMeta.camOn === 'boolean'
                  ? mergedMeta.camOn
                  : peer.camOn,
              screenSharing:
                typeof mergedMeta.screenSharing === 'boolean'
                  ? mergedMeta.screenSharing
                  : peer.screenSharing,
            }
            : peer
        )
      )
    },
    []
  )

  const removePeer = useCallback((socketId: string) => {
    const record = peersRef.current.get(socketId)
    if (record) {
      record.closed = true
      record.pc.onicecandidate = null
      record.pc.ontrack = null
      record.pc.onconnectionstatechange = null
      record.pc.close()
      peersRef.current.delete(socketId)
    }
    pendingEarlyCandidatesRef.current.delete(socketId)
    setRemotePeers((prev) =>
      prev.filter((peer) => peer.socketId !== socketId)
    )
  }, [])

  const clearAllPeers = useCallback(() => {
    for (const socketId of Array.from(peersRef.current.keys())) {
      const record = peersRef.current.get(socketId)
      if (record) {
        record.closed = true
        record.pc.onicecandidate = null
        record.pc.ontrack = null
        record.pc.onconnectionstatechange = null
        record.pc.close()
      }
    }
    peersRef.current.clear()
    pendingEarlyCandidatesRef.current.clear()
    setRemotePeers([])
  }, [])

  // Fetch / join meeting details so the room header displays the meeting title
  useEffect(() => {
    if (!id || !isMongoObjectId(id) || !storedUser?.token) return

    let active = true
    const headers = {
      Authorization: `Bearer ${storedUser.token}`,
    }

    axios
      .post(`${API_URL}/api/meetings/${id}/join`, {}, { headers })
      .then(({ data }) => {
        if (!active) return
        if (data?.title) {
          setMeetingTitle(data.title)
        }
        if (Array.isArray(data?.transcript)) {
          setTranscriptEntries(data.transcript)
        }
      })
      .catch(() => {
        axios
          .get(`${API_URL}/api/meetings/${id}`, { headers })
          .then(({ data }) => {
            if (!active) return
            if (data?.title) {
              setMeetingTitle(data.title)
            }
            if (Array.isArray(data?.transcript)) {
              setTranscriptEntries(data.transcript)
            }
          })
          .catch(() => { })
      })

    return () => {
      active = false
    }
  }, [id, storedUser?.token])

  // Main WebRTC multi-peer mesh setup
  useEffect(() => {
    if (!id) return

    let cancelled = false
    let joinedOnce = false
    let mediaReady = false
    let initialMicState = false
    let initialCamState = false

    const createPeerConnection = (
      peerId: string,
      isInitiator: boolean
    ): PeerRecord => {
      const pc = new RTCPeerConnection(ICE_CONFIG)
      const remoteStream = new MediaStream()
      const queued = pendingEarlyCandidatesRef.current.get(peerId) || []
      pendingEarlyCandidatesRef.current.delete(peerId)

      const record: PeerRecord = {
        pc,
        remoteStream,
        pendingCandidates: queued,
        isInitiator,
        tracksAdded: false,
        closed: false,
      }

      pc.onicecandidate = (event) => {
        if (!event.candidate || cancelled) return
        const signal: SignalMessage = {
          type: 'candidate',
          candidate: event.candidate.toJSON(),
        }
        if (record.isInitiator) {
          socket.emit('sending-signal', {
            userToSignal: peerId,
            callerID: socket.id,
            signal,
          })
        } else {
          socket.emit('returning-signal', {
            callerID: peerId,
            signal,
          })
        }
      }

      pc.ontrack = (event) => {
        const incomingStream = event.streams?.[0]
        if (incomingStream) {
          incomingStream.getTracks().forEach((track) => {
            if (
              !record.remoteStream
                .getTracks()
                .some((existing) => existing.id === track.id)
            ) {
              record.remoteStream.addTrack(track)
            }
          })
        }

        if (
          !record.remoteStream
            .getTracks()
            .some((existing) => existing.id === event.track.id)
        ) {
          record.remoteStream.addTrack(event.track)
        }

        event.track.onunmute = () => {
          if (!cancelled && !record.closed) {
            upsertPeerView(peerId, record)
          }
        }

        upsertPeerView(peerId, record)
      }

      pc.onconnectionstatechange = () => {
        if (cancelled) return
        if (pc.connectionState === 'closed') return
        if (pc.connectionState === 'failed') {
          pc.restartIce()
        }
        upsertPeerView(peerId, record)
      }

      peersRef.current.set(peerId, record)
      upsertPeerView(peerId, record)
      return record
    }

    const attachLocalTracks = (record: PeerRecord, forOfferer: boolean) => {
      if (record.tracksAdded) return
      record.tracksAdded = true

      const stream = localStreamRef.current
      const activeVideoTrack =
        screenTrackRef.current || stream?.getVideoTracks()[0] || null
      const activeAudioTrack = stream?.getAudioTracks()[0] || null

      if (forOfferer) {
        if (activeVideoTrack) {
          record.pc.addTrack(
            activeVideoTrack,
            stream || new MediaStream([activeVideoTrack])
          )
        } else {
          record.pc.addTransceiver('video', { direction: 'recvonly' })
        }

        if (activeAudioTrack) {
          record.pc.addTrack(
            activeAudioTrack,
            stream || new MediaStream([activeAudioTrack])
          )
        } else {
          record.pc.addTransceiver('audio', { direction: 'recvonly' })
        }
        return
      }

      // Callee: attach available tracks after remote description is applied
      if (activeVideoTrack) {
        record.pc.addTrack(
          activeVideoTrack,
          stream || new MediaStream([activeVideoTrack])
        )
      }
      if (activeAudioTrack) {
        record.pc.addTrack(
          activeAudioTrack,
          stream || new MediaStream([activeAudioTrack])
        )
      }
    }

    const flushPendingCandidates = async (record: PeerRecord) => {
      if (!record.pc.remoteDescription) return
      while (record.pendingCandidates.length > 0) {
        const candidate = record.pendingCandidates.shift()
        if (!candidate) continue
        try {
          await record.pc.addIceCandidate(new RTCIceCandidate(candidate))
        } catch (err) {
          console.error('Error adding queued ICE candidate:', err)
        }
      }
    }

    const initiateOffer = async (peerId: string) => {
      if (cancelled || !peerId || peerId === socket.id) return
      const existing = peersRef.current.get(peerId)
      if (
        existing &&
        existing.pc.connectionState !== 'closed' &&
        existing.pc.connectionState !== 'failed'
      ) {
        return
      }
      if (existing) {
        removePeer(peerId)
      }

      const record = createPeerConnection(peerId, true)
      attachLocalTracks(record, true)

      try {
        const offer = await record.pc.createOffer()
        if (cancelled || record.closed) return
        await record.pc.setLocalDescription(offer)
        if (cancelled || record.closed || !record.pc.localDescription) return

        socket.emit('sending-signal', {
          userToSignal: peerId,
          callerID: socket.id,
          signal: {
            type: record.pc.localDescription.type,
            sdp: record.pc.localDescription.sdp,
          },
        })
      } catch (err) {
        console.error('Failed to create WebRTC offer:', err)
      }
    }

    const handleIncomingSignal = async (
      peerId: string,
      signal: SignalMessage,
      viaUserJoined: boolean
    ) => {
      if (cancelled || !peerId || peerId === socket.id || !signal) return

      if (signal.type === 'candidate' || (signal.candidate && !signal.sdp)) {
        const candidate = signal.candidate
        if (!candidate) return

        const record = peersRef.current.get(peerId)
        if (!record) {
          const queue = pendingEarlyCandidatesRef.current.get(peerId) || []
          queue.push(candidate)
          pendingEarlyCandidatesRef.current.set(peerId, queue)
          return
        }

        if (record.pc.remoteDescription) {
          try {
            await record.pc.addIceCandidate(new RTCIceCandidate(candidate))
          } catch (err) {
            console.error('Failed to add ICE candidate:', err)
          }
        } else {
          record.pendingCandidates.push(candidate)
        }
        return
      }

      if (signal.type === 'offer' && signal.sdp) {
        let record = peersRef.current.get(peerId)

        if (
          record &&
          (record.pc.connectionState === 'closed' ||
            record.pc.connectionState === 'failed')
        ) {
          removePeer(peerId)
          record = undefined
        }

        if (!record) {
          record = createPeerConnection(peerId, !viaUserJoined)
        }

        try {
          await record.pc.setRemoteDescription(
            new RTCSessionDescription({ type: 'offer', sdp: signal.sdp })
          )
          if (cancelled || record.closed) return

          await flushPendingCandidates(record)
          attachLocalTracks(record, false)

          const answer = await record.pc.createAnswer()
          if (cancelled || record.closed) return
          await record.pc.setLocalDescription(answer)
          if (cancelled || record.closed || !record.pc.localDescription) return

          const responseSignal: SignalMessage = {
            type: record.pc.localDescription.type,
            sdp: record.pc.localDescription.sdp,
          }

          if (viaUserJoined) {
            socket.emit('returning-signal', {
              callerID: peerId,
              signal: responseSignal,
            })
          } else {
            socket.emit('sending-signal', {
              userToSignal: peerId,
              callerID: socket.id,
              signal: responseSignal,
            })
          }
        } catch (err) {
          console.error('Failed to handle incoming offer:', err)
        }
        return
      }

      if (signal.type === 'answer' && signal.sdp) {
        const record = peersRef.current.get(peerId)
        if (!record || record.closed) return

        try {
          if (record.pc.signalingState === 'have-local-offer') {
            await record.pc.setRemoteDescription(
              new RTCSessionDescription({ type: 'answer', sdp: signal.sdp })
            )
            await flushPendingCandidates(record)
          }
        } catch (err) {
          console.error('Failed to apply remote answer:', err)
        }
      }
    }

    const handleAllUsers = (users: string[]) => {
      if (cancelled || !Array.isArray(users)) return
      users.forEach((peerId) => {
        if (peerId && peerId !== socket.id) {
          void initiateOffer(peerId)
        }
      })
    }

    const handleRoomUsers = (users: PeerMeta[]) => {
      if (cancelled || !Array.isArray(users)) return
      users.forEach((meta) => {
        if (meta?.socketId && meta.socketId !== socket.id) {
          updatePeerMetadataView(meta.socketId, meta)
        }
      })
    }

    const handlePeerMetadata = (meta: PeerMeta) => {
      if (cancelled || !meta?.socketId || meta.socketId === socket.id) return
      updatePeerMetadataView(meta.socketId, meta)
    }

    const handleUserJoined = (payload: {
      signal: SignalMessage
      callerID: string
      callerInfo?: PeerMeta | null
    }) => {
      if (cancelled || !payload?.callerID) return
      if (payload.callerInfo) {
        updatePeerMetadataView(payload.callerID, payload.callerInfo)
      }
      void handleIncomingSignal(payload.callerID, payload.signal, true)
    }

    const handleReturnedSignal = (payload: {
      signal: SignalMessage
      id: string
      responderInfo?: PeerMeta | null
    }) => {
      if (cancelled || !payload?.id) return
      if (payload.responderInfo) {
        updatePeerMetadataView(payload.id, payload.responderInfo)
      }
      void handleIncomingSignal(payload.id, payload.signal, false)
    }

    const handlePeerMediaState = (payload: {
      socketId: string
      micOn?: boolean
      camOn?: boolean
      screenSharing?: boolean
    }) => {
      if (cancelled || !payload?.socketId) return
      updatePeerMetadataView(payload.socketId, payload)
    }

    const handleUserLeft = (socketId: string) => {
      if (cancelled || !socketId) return
      peerMetaRef.current.delete(socketId)
      removePeer(socketId)
    }

    const joinRoomNow = (initialMic: boolean, initialCam: boolean) => {
      joinedOnce = true
      socket.emit('join-video-room', {
        roomId: id,
        name: displayName,
        userId: storedUser?._id || null,
        micOn: initialMic,
        camOn: initialCam,
      })
    }

    const handleSocketConnect = () => {
      if (cancelled || !mediaReady) return
      if (joinedOnce) {
        clearAllPeers()
        const currentMic =
          localStreamRef.current?.getAudioTracks()[0]?.enabled ?? false
        const currentCam =
          screenTrackRef.current !== null ||
          (localStreamRef.current?.getVideoTracks()[0]?.enabled ?? false)
        joinRoomNow(currentMic, currentCam)
        return
      }
      joinRoomNow(initialMicState, initialCamState)
    }

    const acquireMediaWithFallback = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setHasCamera(false)
        setHasMic(false)
        setCamOn(false)
        setMicOn(false)
        setMediaNotice(
          'Camera and microphone are not accessible in this browser context. Joined in listen/view-only mode.'
        )
        return { stream: null as MediaStream | null, mic: false, cam: false }
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        })
        return { stream, mic: true, cam: true }
      } catch {
        try {
          const audioOnlyStream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: true,
          })
          setMediaNotice(
            'Camera unavailable or denied. Joined with audio only.'
          )
          return { stream: audioOnlyStream, mic: true, cam: false }
        } catch {
          setMediaNotice(
            'Camera and microphone unavailable or denied. Joined in listen/view-only mode.'
          )
          return { stream: null as MediaStream | null, mic: false, cam: false }
        }
      }
    }

    socket.on('all-users', handleAllUsers)
    socket.on('room-users', handleRoomUsers)
    socket.on('peer-metadata', handlePeerMetadata)
    socket.on('user-joined', handleUserJoined)
    socket.on('receiving-returned-signal', handleReturnedSignal)
    socket.on('peer-media-state', handlePeerMediaState)
    socket.on('user-left', handleUserLeft)
    socket.on('connect', handleSocketConnect)

    void acquireMediaWithFallback().then(({ stream, mic, cam }) => {
      if (cancelled) {
        stream?.getTracks().forEach((track) => track.stop())
        return
      }

      localStreamRef.current = stream
      initialMicState = mic
      initialCamState = cam
      mediaReady = true
      setHasMic(mic)
      setHasCamera(cam)
      setMicOn(mic)
      setCamOn(cam)

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream
      }

      if (socket.connected) {
        joinRoomNow(mic, cam)
      } else {
        socket.connect()
      }
    })

    return () => {
      cancelled = true
      socket.emit('leave-video-room', id)

      socket.off('all-users', handleAllUsers)
      socket.off('room-users', handleRoomUsers)
      socket.off('peer-metadata', handlePeerMetadata)
      socket.off('user-joined', handleUserJoined)
      socket.off('receiving-returned-signal', handleReturnedSignal)
      socket.off('peer-media-state', handlePeerMediaState)
      socket.off('user-left', handleUserLeft)
      socket.off('connect', handleSocketConnect)

      clearAllPeers()

      if (screenTrackRef.current) {
        screenTrackRef.current.onended = null
        screenTrackRef.current.stop()
        screenTrackRef.current = null
      }

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop())
        localStreamRef.current = null
      }
    }
  }, [
    id,
    displayName,
    storedUser?._id,
    clearAllPeers,
    removePeer,
    updatePeerMetadataView,
    upsertPeerView,
  ])

  // In-call meeting chat
  useEffect(() => {
    if (!id) return

    socket.emit('joinMeeting', id)

    if (isMongoObjectId(id)) {
      axios
        .get(`${API_URL}/api/messages/${id}`)
        .then(({ data }) => {
          if (Array.isArray(data)) {
            setMessages(data)
          }
        })
        .catch(() => { })
    }

    const handleReceiveMessage = (data: ChatMessage) => {
      setMessages((prev) => [...prev, data])
      if (!chatOpenRef.current || sidebarTabRef.current !== 'chat') {
        setUnreadCount((count) => count + 1)
      }
    }

    const handleReceiveTranscript = (entry: TranscriptEntry) => {
      setTranscriptEntries((prev) => [...prev, entry])
    }

    const handleMeetingEnded = (payload: {
      summary?: string
      summaryMeta?: { provider?: string } | null
      endedBy?: string
    }) => {
      if (!payload?.summary) return
      setLeaveModalOpen(false)
      setSummaryModal({
        summary: payload.summary,
        provider: payload.summaryMeta?.provider,
        endedBy: payload.endedBy,
      })
    }

    socket.on('receiveMessage', handleReceiveMessage)
    socket.on('receive-transcript-entry', handleReceiveTranscript)
    socket.on('meeting-ended', handleMeetingEnded)

    return () => {
      socket.off('receiveMessage', handleReceiveMessage)
      socket.off('receive-transcript-entry', handleReceiveTranscript)
      socket.off('meeting-ended', handleMeetingEnded)
    }
  }, [id])

  const recordTranscriptEntry = useCallback(
    (text: string, source: 'speech' | 'note') => {
      const cleaned = text.trim()
      if (!cleaned || !id) return

      const entry: TranscriptEntry = {
        speaker: displayName,
        text: cleaned,
        source,
        timestamp: new Date().toISOString(),
      }

      setTranscriptEntries((prev) => [...prev, entry])
      socket.emit('add-transcript-entry', {
        roomId: id,
        ...entry,
      })

      if (isMongoObjectId(id) && storedToken) {
        axios
          .post(`${API_URL}/api/meetings/${id}/transcript`, entry, {
            headers: {
              Authorization: `Bearer ${storedToken}`,
            },
          })
          .catch(() => { })
      }
    },
    [id, displayName, storedToken]
  )

  // Primary voice transcription via MediaRecorder + backend Whisper API (Groq / OpenAI)
  useEffect(() => {
    if (
      !id ||
      !isMongoObjectId(id) ||
      !storedToken ||
      !whisperAvailable ||
      !captionsEnabled ||
      !hasMic ||
      !micOn ||
      typeof MediaRecorder === 'undefined'
    ) {
      flushAudioRef.current = null
      return
    }

    const audioTrack = localStreamRef.current?.getAudioTracks()[0]
    if (!audioTrack || audioTrack.readyState !== 'live') {
      flushAudioRef.current = null
      return
    }

    let cancelled = false
    let activeRecorder: MediaRecorder | null = null
    let segmentTimer: number | null = null
    let vadTimer: number | null = null
    let audioCtx: AudioContext | null = null
    let chunkHadSpeech = false
    let vadActive = false
    let stopResolver: (() => void) | null = null

    const audioStream = new MediaStream([audioTrack])
    const mimeType = getSupportedAudioMimeType()

    // Lightweight voice activity check so silent chunks are not sent to Whisper
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (AudioCtx) {
        audioCtx = new AudioCtx()
        void audioCtx.resume().catch(() => {})
        const source = audioCtx.createMediaStreamSource(audioStream)
        const analyser = audioCtx.createAnalyser()
        analyser.fftSize = 512
        source.connect(analyser)
        const dataArray = new Uint8Array(analyser.fftSize)
        vadActive = true

        vadTimer = window.setInterval(() => {
          if (cancelled || audioCtx?.state !== 'running') return
          analyser.getByteTimeDomainData(dataArray)
          let sumSq = 0
          for (let i = 0; i < dataArray.length; i += 1) {
            const norm = (dataArray[i] - 128) / 128
            sumSq += norm * norm
          }
          const rms = Math.sqrt(sumSq / dataArray.length)
          if (rms > 0.01) {
            chunkHadSpeech = true
          }
        }, 150)
      }
    } catch {
      vadActive = false
    }

    const uploadChunk = (blob: Blob, hadSpeech: boolean) => {
      if (!hadSpeech || blob.size < 512) return

      const task = (async () => {
        try {
          const audioBase64 = await blobToBase64(blob)
          if (!audioBase64) return

          const { data } = await axios.post(
            `${API_URL}/api/meetings/${id}/audio-transcript`,
            {
              audioBase64,
              mimeType: blob.type || mimeType || 'audio/webm',
              speaker: displayName,
            },
            {
              headers: {
                Authorization: `Bearer ${storedToken}`,
              },
            }
          )

          if (data?.configured === false) {
            setWhisperAvailable(false)
            return
          }

          if (data?.entry?.text && !cancelled) {
            const entry: TranscriptEntry = {
              speaker: data.entry.speaker || displayName,
              text: data.entry.text,
              source: 'speech',
              timestamp: data.entry.timestamp || new Date().toISOString(),
            }
            setTranscriptEntries((prev) => [...prev, entry])
            socket.emit('add-transcript-entry', {
              roomId: id,
              ...entry,
            })
          }
        } catch (err) {
          console.log('Audio chunk transcription skipped:', err)
        }
      })()

      pendingAudioUploadsRef.current.add(task)
      void task.finally(() => {
        pendingAudioUploadsRef.current.delete(task)
      })
    }

    const startSegment = () => {
      if (cancelled || audioTrack.readyState !== 'live') return
      const chunks: BlobPart[] = []
      chunkHadSpeech = !vadActive

      try {
        const recorder = mimeType
          ? new MediaRecorder(audioStream, { mimeType })
          : new MediaRecorder(audioStream)
        activeRecorder = recorder

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            chunks.push(event.data)
          }
        }

        recorder.onstop = () => {
          const capturedSpeech = chunkHadSpeech || !vadActive
          const blob = new Blob(chunks, {
            type: recorder.mimeType || mimeType || 'audio/webm',
          })
          uploadChunk(blob, capturedSpeech)

          if (stopResolver) {
            const resolve = stopResolver
            stopResolver = null
            resolve()
          } else if (!cancelled) {
            startSegment()
          }
        }

        recorder.start()
        segmentTimer = window.setTimeout(() => {
          if (recorder.state === 'recording') {
            recorder.stop()
          }
        }, 12000)
      } catch (err) {
        console.log('MediaRecorder unavailable:', err)
      }
    }

    flushAudioRef.current = async () => {
      if (segmentTimer !== null) {
        window.clearTimeout(segmentTimer)
        segmentTimer = null
      }
      if (activeRecorder && activeRecorder.state === 'recording') {
        await new Promise<void>((resolve) => {
          stopResolver = resolve
          activeRecorder?.stop()
        })
      }
      if (pendingAudioUploadsRef.current.size > 0) {
        await Promise.allSettled(Array.from(pendingAudioUploadsRef.current))
      }
      if (!cancelled) {
        startSegment()
      }
    }

    startSegment()

    return () => {
      cancelled = true
      flushAudioRef.current = null
      if (segmentTimer !== null) {
        window.clearTimeout(segmentTimer)
      }
      if (vadTimer !== null) {
        window.clearInterval(vadTimer)
      }
      if (activeRecorder && activeRecorder.state === 'recording') {
        try {
          activeRecorder.stop()
        } catch {
          // ignore stop error during cleanup
        }
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => {})
      }
    }
  }, [
    id,
    displayName,
    storedToken,
    whisperAvailable,
    captionsEnabled,
    hasMic,
    micOn,
  ])

  // Fallback live voice transcription via Web Speech API when Whisper is unconfigured
  useEffect(() => {
    const SpeechRec = getSpeechRecognitionConstructor()
    if (
      whisperAvailable ||
      !SpeechRec ||
      !captionsEnabled ||
      !hasMic ||
      !micOn
    ) {
      return
    }

    let stopped = false
    let restartTimer: number | null = null
    const recognition = new SpeechRec()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-US'

    recognition.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const spoken = result[0]?.transcript || ''
        if (result.isFinal) {
          recordTranscriptEntry(spoken, 'speech')
        } else {
          interim += spoken
        }
      }
      const trimmedInterim = interim.trim()
      interimCaptionRef.current = trimmedInterim
      setInterimCaption(trimmedInterim)
    }

    recognition.onerror = (event) => {
      if (
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed' ||
        event.error === 'audio-capture'
      ) {
        stopped = true
        setCaptionsEnabled(false)
      }
    }

    recognition.onend = () => {
      interimCaptionRef.current = ''
      setInterimCaption('')
      if (!stopped) {
        restartTimer = window.setTimeout(() => {
          if (stopped) return
          try {
            recognition.start()
          } catch {
            // ignore duplicate start attempts
          }
        }, 450)
      }
    }

    try {
      recognition.start()
    } catch {
      // ignore if browser blocks background start
    }

    return () => {
      stopped = true
      if (restartTimer !== null) {
        window.clearTimeout(restartTimer)
      }
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      try {
        recognition.abort()
      } catch {
        // ignore abort error
      }
    }
  }, [whisperAvailable, captionsEnabled, hasMic, micOn, recordTranscriptEntry])

  const emitMediaState = (patch: {
    micOn?: boolean
    camOn?: boolean
    screenSharing?: boolean
  }) => {
    if (!id) return
    socket.emit('media-state-change', {
      roomId: id,
      ...patch,
    })
  }

  const toggleMic = () => {
    const audioTrack = localStreamRef.current?.getAudioTracks()[0]
    if (!audioTrack) return
    const nextMic = !audioTrack.enabled
    audioTrack.enabled = nextMic
    setMicOn(nextMic)
    emitMediaState({ micOn: nextMic })
  }

  const toggleCamera = () => {
    if (screenSharing) return
    const videoTrack = localStreamRef.current?.getVideoTracks()[0]
    if (!videoTrack) return
    const nextCam = !videoTrack.enabled
    videoTrack.enabled = nextCam
    setCamOn(nextCam)
    emitMediaState({ camOn: nextCam })
  }

  const replaceVideoTrackForPeers = async (
    nextTrack: MediaStreamTrack | null
  ) => {
    for (const [peerId, record] of peersRef.current.entries()) {
      const videoTransceiver = record.pc
        .getTransceivers()
        .find(
          (transceiver) =>
            transceiver.sender.track?.kind === 'video' ||
            transceiver.receiver.track?.kind === 'video'
        )

      try {
        let needsRenegotiation = false

        if (videoTransceiver) {
          const hadSenderTrack = videoTransceiver.sender.track !== null
          await videoTransceiver.sender.replaceTrack(nextTrack)

          if (
            nextTrack &&
            (!hadSenderTrack ||
              (videoTransceiver.direction !== 'sendrecv' &&
                videoTransceiver.direction !== 'sendonly'))
          ) {
            videoTransceiver.direction = 'sendrecv'
            needsRenegotiation = true
          }
        } else if (nextTrack) {
          record.pc.addTrack(nextTrack, new MediaStream([nextTrack]))
          needsRenegotiation = true
        }

        if (needsRenegotiation) {
          const offer = await record.pc.createOffer()
          await record.pc.setLocalDescription(offer)
          if (record.pc.localDescription) {
            socket.emit(
              record.isInitiator ? 'sending-signal' : 'returning-signal',
              record.isInitiator
                ? {
                  userToSignal: peerId,
                  callerID: socket.id,
                  signal: {
                    type: record.pc.localDescription.type,
                    sdp: record.pc.localDescription.sdp,
                  },
                }
                : {
                  callerID: peerId,
                  signal: {
                    type: record.pc.localDescription.type,
                    sdp: record.pc.localDescription.sdp,
                  },
                }
            )
          }
        }
      } catch (err) {
        console.error('Failed to switch video track for peer:', err)
      }
    }
  }

  const stopScreenShare = async () => {
    const screenTrack = screenTrackRef.current
    if (screenTrack) {
      screenTrack.onended = null
      screenTrack.stop()
      screenTrackRef.current = null
    }

    const cameraTrack = localStreamRef.current?.getVideoTracks()[0] || null
    await replaceVideoTrackForPeers(cameraTrack)

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current
    }

    const nextCamOn = Boolean(cameraTrack && cameraTrack.enabled)
    setScreenSharing(false)
    setCamOn(nextCamOn)
    emitMediaState({ screenSharing: false, camOn: nextCamOn })
  }

  const toggleScreenShare = async () => {
    if (screenSharing) {
      await stopScreenShare()
      return
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('Screen sharing is not supported in this browser.')
      return
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
      })
      const screenTrack = displayStream.getVideoTracks()[0]
      if (!screenTrack) return

      screenTrackRef.current = screenTrack
      screenTrack.onended = () => {
        void stopScreenShare()
      }

      await replaceVideoTrackForPeers(screenTrack)

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = displayStream
      }

      setScreenSharing(true)
      setCamOn(true)
      emitMediaState({ screenSharing: true, camOn: true })
    } catch (err) {
      console.log('Screen share cancelled or failed:', err)
    }
  }

  const handleCopyInvite = async () => {
    const inviteUrl = `${window.location.origin}/video/${id}`
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2200)
    } catch {
      window.prompt('Copy this meeting invite link:', inviteUrl)
    }
  }

  const handleExitRoom = () => {
    if (id && isMongoObjectId(id)) {
      navigate(`/meeting/${id}`)
    } else {
      navigate('/dashboard')
    }
  }

  const handleLeaveCall = () => {
    setSummaryError('')
    setLeaveModalOpen(true)
  }

  const handleAddNote = () => {
    const trimmed = noteInput.trim()
    if (!trimmed) return
    setNoteInput('')
    recordTranscriptEntry(trimmed, 'note')
  }

  const handleEndAndSummarize = async () => {
    if (!id) return
    setSummarizing(true)
    setSummaryError('')

    if (flushAudioRef.current) {
      await flushAudioRef.current()
    }

    if (interimCaptionRef.current.trim()) {
      recordTranscriptEntry(interimCaptionRef.current, 'speech')
      interimCaptionRef.current = ''
      setInterimCaption('')
    }

    if (!isMongoObjectId(id)) {
      const notesList = [
        ...transcriptEntriesRef.current.map(
          (item) => `- **${item.speaker}:** ${item.text}`
        ),
        ...messages.map((msg) => `- **${msg.sender}:** ${msg.text}`),
        ...(extraNotes.trim()
          ? extraNotes
            .trim()
            .split(/\r?\n+/)
            .map((line) => `- **Notes:** ${line.trim()}`)
          : []),
      ]
      const summaryText = [
        '## Overview',
        `Ad-hoc video session "${id}" concluded with ${1 + remotePeers.length} active participant(s).`,
        '',
        '## Key Points Covered',
        ...(notesList.length > 0
          ? notesList
          : ['- No transcript or chat points recorded.']),
      ].join('\n')

      socket.emit('end-meeting', {
        roomId: id,
        summary: summaryText,
        summaryMeta: { provider: 'smart-extractive' },
        endedBy: displayName,
      })
      setSummarizing(false)
      setLeaveModalOpen(false)
      setSummaryModal({
        summary: summaryText,
        provider: 'smart-extractive',
        endedBy: displayName,
      })
      return
    }

    try {
      const { data } = await axios.post(
        `${API_URL}/api/meetings/${id}/summary`,
        {
          transcriptEntries: transcriptEntriesRef.current,
          extraNotes,
          markCompleted: true,
        },
        {
          headers: {
            Authorization: `Bearer ${storedUser?.token}`,
          },
        }
      )

      socket.emit('end-meeting', {
        roomId: id,
        summary: data.summary,
        summaryMeta: data.summaryMeta,
        endedBy: displayName,
      })

      setLeaveModalOpen(false)
      setSummaryModal({
        summary: data.summary,
        provider: data.summaryMeta?.provider,
        endedBy: displayName,
      })
    } catch (error: unknown) {
      const message = axios.isAxiosError(error)
        ? error.response?.data?.message
        : undefined
      setSummaryError(message || 'Failed to generate AI summary')
    } finally {
      setSummarizing(false)
    }
  }

  const handleCopySummary = async () => {
    if (!summaryModal?.summary) return
    try {
      await navigator.clipboard.writeText(summaryModal.summary)
      setCopiedSummary(true)
      setTimeout(() => setCopiedSummary(false), 2000)
    } catch {
      // ignore clipboard restrictions
    }
  }

  const handleSendChat = async () => {
    const trimmed = chatInput.trim()
    if (!trimmed || !id) return

    const newMessage: ChatMessage = {
      meetingId: id,
      sender: displayName,
      text: trimmed,
    }

    setChatInput('')
    socket.emit('sendMessage', newMessage)

    if (isMongoObjectId(id)) {
      try {
        await axios.post(`${API_URL}/api/messages`, newMessage)
      } catch (err) {
        console.log('Message persistence error:', err)
      }
    }
  }

  const totalParticipants = 1 + remotePeers.length
  const gridColsClass =
    totalParticipants === 1
      ? 'grid-cols-1'
      : totalParticipants === 2
        ? 'grid-cols-2'
        : totalParticipants <= 4
          ? 'grid-cols-2'
          : 'grid-cols-3'

  const showLocalVideo = screenSharing || (hasCamera && camOn)

  return (
    <div className="video-room-page">
      <header className="video-room-header">
        <div className="video-room-title-group">
          <h1>{meetingTitle}</h1>
          <div className="video-room-meta">
            <span className="participant-count-pill">
              <FaUsers /> {totalParticipants}{' '}
              {totalParticipants === 1 ? 'Participant' : 'Participants'}
            </span>
            {id && <span className="room-id-pill">Room: {id}</span>}
          </div>
        </div>

        <div className="video-room-header-actions">
          <button className="copy-invite-btn" onClick={handleCopyInvite}>
            {copiedLink ? <FaCheck /> : <FaCopy />}
            {copiedLink ? 'Link Copied' : 'Copy Invite Link'}
          </button>

          <button
            className={`chat-toggle-btn ${chatOpen && sidebarTab === 'notes' ? 'active' : ''
              }`}
            onClick={() => openSidebarTab('notes')}
          >
            <FaFileAlt />
            <span>Notes ({transcriptEntries.length})</span>
          </button>

          <button
            className={`chat-toggle-btn ${chatOpen && sidebarTab === 'chat' ? 'active' : ''
              }`}
            onClick={() => openSidebarTab('chat')}
          >
            <FaComments />
            <span>Chat</span>
            {unreadCount > 0 && (
              <span className="chat-unread-badge">{unreadCount}</span>
            )}
          </button>

          <button
            className="btn btn-accent btn-sm"
            onClick={handleLeaveCall}
          >
            <FaMagic /> End & Summarize
          </button>
        </div>
      </header>

      {mediaNotice && (
        <div className="video-notice-banner">
          <span>{mediaNotice}</span>
          <button
            className="video-notice-close"
            onClick={() => setMediaNotice('')}
          >
            Dismiss
          </button>
        </div>
      )}

      <div
        className={`video-room-body ${chatOpen ? 'with-chat' : ''}`}
      >
        <div className={`video-room-grid ${gridColsClass}`}>
          <div className="video-tile local-video-tile">
            <video
              ref={localVideoRef}
              playsInline
              muted
              autoPlay
              className={`video-element ${screenSharing ? 'video-screen-share' : 'video-mirrored'
                } ${showLocalVideo ? '' : 'video-element-hidden'}`}
            />

            {!showLocalVideo && (
              <div className="video-avatar-fallback">
                <div className="video-avatar-circle">
                  {getInitials(displayName)}
                </div>
                <span className="video-avatar-status">
                  {hasCamera ? 'Camera Off' : 'No Camera'}
                </span>
              </div>
            )}

            <div className="video-tile-overlay">
              <div className="video-name-pill">
                <span>{displayName} (You)</span>
                {screenSharing && (
                  <span className="video-badge-tag">Presenting</span>
                )}
              </div>

              <div className="video-status-icons">
                {(!hasMic || !micOn) && (
                  <span className="status-icon-muted" title="Microphone muted">
                    <FaMicrophoneSlash />
                  </span>
                )}
              </div>
            </div>
          </div>

          {remotePeers.map((peer) => (
            <RemoteVideoTile key={peer.socketId} peer={peer} />
          ))}
        </div>

        {chatOpen && (
          <aside className="video-chat-panel">
            <div className="video-sidebar-tabs">
              <button
                className={`video-sidebar-tab ${sidebarTab === 'chat' ? 'active' : ''
                  }`}
                onClick={() => openSidebarTab('chat')}
              >
                <FaComments /> Chat
              </button>
              <button
                className={`video-sidebar-tab ${sidebarTab === 'notes' ? 'active' : ''
                  }`}
                onClick={() => openSidebarTab('notes')}
              >
                <FaFileAlt /> Transcript & Notes
              </button>
            </div>

            {sidebarTab === 'chat' ? (
              <>
                <div className="video-chat-messages">
                  {messages.length === 0 ? (
                    <p className="video-chat-empty">
                      No messages yet. Say hello to everyone in the room!
                    </p>
                  ) : (
                    messages.map((msg, index) => (
                      <div key={index} className="video-chat-message">
                        <strong>{msg.sender}</strong>
                        <p>{msg.text}</p>
                      </div>
                    ))
                  )}
                  <div ref={chatBottomRef} />
                </div>

                <div className="video-chat-input-row">
                  <input
                    type="text"
                    placeholder="Type a message..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        void handleSendChat()
                      }
                    }}
                  />
                  <button
                    className="video-chat-send-btn"
                    onClick={() => void handleSendChat()}
                    title="Send message"
                  >
                    <FaPaperPlane />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="captions-bar">
                  <span>
                    {whisperAvailable || speechSupported
                      ? captionsEnabled && hasMic && micOn
                        ? whisperAvailable
                          ? 'AI voice capture active'
                          : 'Live captions listening...'
                        : 'Voice transcription paused'
                      : 'Add key points for AI summary'}
                  </span>
                  {(whisperAvailable || speechSupported) && (
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => setCaptionsEnabled((prev) => !prev)}
                      disabled={!hasMic}
                    >
                      {captionsEnabled ? 'Pause' : 'Resume'}
                    </button>
                  )}
                </div>

                <div className="video-chat-messages">
                  {transcriptEntries.length === 0 && !interimCaption ? (
                    <p className="video-chat-empty">
                      Spoken points and added notes appear here and feed into
                      your end-of-meeting AI summary.
                    </p>
                  ) : (
                    transcriptEntries.map((entry, index) => (
                      <div key={index} className="video-chat-message">
                        <div className="transcript-entry-meta">
                          <strong>{entry.speaker}</strong>
                          <span className="transcript-source-tag">
                            {entry.source}
                          </span>
                        </div>
                        <p>{entry.text}</p>
                      </div>
                    ))
                  )}

                  {interimCaption && (
                    <div className="interim-caption-pill">
                      {displayName}: {interimCaption}...
                    </div>
                  )}
                  <div ref={notesBottomRef} />
                </div>

                <div className="video-chat-input-row">
                  <input
                    type="text"
                    placeholder="Add key point or decision..."
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleAddNote()
                      }
                    }}
                  />
                  <button
                    className="video-chat-send-btn"
                    onClick={handleAddNote}
                    title="Add note"
                  >
                    <FaPaperPlane />
                  </button>
                </div>
              </>
            )}
          </aside>
        )}
      </div>

      <footer className="video-controls-bar">
        <button
          className={`video-control-btn ${!hasMic || !micOn ? 'off' : ''}`}
          onClick={toggleMic}
          disabled={!hasMic}
          title={
            !hasMic
              ? 'No microphone available'
              : micOn
                ? 'Mute microphone'
                : 'Unmute microphone'
          }
        >
          {micOn && hasMic ? <FaMicrophone /> : <FaMicrophoneSlash />}
        </button>

        <button
          className={`video-control-btn ${!hasCamera || !camOn ? 'off' : ''}`}
          onClick={toggleCamera}
          disabled={!hasCamera || screenSharing}
          title={
            screenSharing
              ? 'Stop screen share to toggle camera'
              : !hasCamera
                ? 'No camera available'
                : camOn
                  ? 'Turn camera off'
                  : 'Turn camera on'
          }
        >
          {camOn && hasCamera ? <FaVideo /> : <FaVideoSlash />}
        </button>

        <button
          className={`video-control-btn ${screenSharing ? 'active-share' : ''}`}
          onClick={() => void toggleScreenShare()}
          title={screenSharing ? 'Stop sharing screen' : 'Share screen'}
        >
          <FaDesktop />
        </button>

        {(whisperAvailable || speechSupported) && (
          <button
            className={`video-control-btn ${captionsEnabled && hasMic && micOn ? 'active-chat' : ''}`}
            onClick={() => setCaptionsEnabled((prev) => !prev)}
            disabled={!hasMic}
            title={
              captionsEnabled
                ? 'Pause live voice transcription'
                : 'Enable live voice transcription'
            }
          >
            <FaClosedCaptioning />
          </button>
        )}

        <button
          className={`video-control-btn ${chatOpen ? 'active-chat' : ''}`}
          onClick={handleToggleChat}
          title="Toggle meeting chat"
        >
          <FaComments />
        </button>

        <button
          className="video-control-btn end-call"
          onClick={handleLeaveCall}
          title="End or leave call"
        >
          <FaPhoneSlash />
          <span>Leave</span>
        </button>
      </footer>

      {leaveModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <h2>End meeting & generate AI summary</h2>
                <p>
                  Summarize all recorded speech ({transcriptEntries.length}),
                  chat messages ({messages.length}), and any final notes below.
                </p>
              </div>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setLeaveModalOpen(false)}
                aria-label="Close"
              >
                <FaTimes />
              </button>
            </div>

            {summaryError && <div className="auth-error">{summaryError}</div>}

            <div className="field-group">
              <label className="field-label" htmlFor="final-summary-notes">
                Additional notes or action items (optional)
              </label>
              <textarea
                id="final-summary-notes"
                className="input-control textarea-control"
                placeholder="Add any verbal decisions or follow-ups to include in the AI summary..."
                value={extraNotes}
                onChange={(e) => setExtraNotes(e.target.value)}
              />
            </div>

            <div className="modal-actions">
              <button
                className="btn btn-ghost"
                onClick={() => setLeaveModalOpen(false)}
                disabled={summarizing}
              >
                Cancel
              </button>
              <button
                className="btn btn-secondary"
                onClick={handleExitRoom}
                disabled={summarizing}
              >
                Leave Call Only
              </button>
              <button
                className="btn btn-accent"
                onClick={() => void handleEndAndSummarize()}
                disabled={summarizing}
              >
                <FaMagic />
                {summarizing
                  ? 'Generating Summary...'
                  : 'End & Generate AI Summary'}
              </button>
            </div>
          </div>
        </div>
      )}

      {summaryModal && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <h2>AI Meeting Summary</h2>
                <p>
                  {summaryModal.endedBy
                    ? `Meeting ended by ${summaryModal.endedBy}`
                    : 'Summary generated'}
                  {summaryModal.provider ? ` • ${summaryModal.provider}` : ''}
                </p>
              </div>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => void handleCopySummary()}
              >
                {copiedSummary ? <FaCheck /> : <FaCopy />}
                {copiedSummary ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="summary-box">
              <SummaryMarkdown content={summaryModal.summary} />
            </div>

            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                onClick={() => setSummaryModal(null)}
              >
                Stay in Room
              </button>
              <button className="btn btn-primary" onClick={handleExitRoom}>
                {id && isMongoObjectId(id)
                  ? 'View Meeting Details'
                  : 'Back to Dashboard'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
