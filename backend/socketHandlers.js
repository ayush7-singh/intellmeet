const toVideoRoom = (roomId) => `video:${roomId}`

const getRoomParticipants = (io, roomId, excludeSocketId) => {
  const roomSockets = io.sockets.adapter.rooms.get(toVideoRoom(roomId))
  if (!roomSockets) return []

  const participants = []
  for (const id of roomSockets) {
    if (id === excludeSocketId) continue
    const peerSocket = io.sockets.sockets.get(id)
    const info = peerSocket?.data?.userInfo || {}
    participants.push({
      socketId: id,
      name: info.name || 'Participant',
      userId: info.userId || null,
      micOn: info.micOn ?? true,
      camOn: info.camOn ?? true,
      screenSharing: info.screenSharing ?? false,
    })
  }
  return participants
}

const leaveCurrentVideoRoom = (socket, roomIdToLeave) => {
  const targetRoom = roomIdToLeave || socket.data.videoRoomId
  if (!targetRoom) return

  const channel = toVideoRoom(targetRoom)
  socket.to(channel).emit('user-left', socket.id)
  socket.leave(channel)

  if (socket.data.videoRoomId === targetRoom) {
    socket.data.videoRoomId = null
  }
}

const registerSocketHandlers = (io) => {
  io.on('connection', (socket) => {
    console.log('User Connected:', socket.id)

    // Chat Room
    socket.on('joinMeeting', (meetingId) => {
      if (!meetingId) return
      socket.join(meetingId)
      console.log(`Joined meeting ${meetingId}`)
    })

    socket.on('sendMessage', (data) => {
      if (!data?.meetingId) return
      io.to(data.meetingId).emit('receiveMessage', data)
    })

    // Video Room (supports both legacy string roomId and structured payload)
    socket.on('join-video-room', (payload) => {
      const roomId =
        typeof payload === 'string' ? payload : payload?.roomId

      if (!roomId) return

      if (
        socket.data.videoRoomId &&
        socket.data.videoRoomId !== roomId
      ) {
        leaveCurrentVideoRoom(socket, socket.data.videoRoomId)
      }

      const channel = toVideoRoom(roomId)
      socket.join(channel)
      socket.data.videoRoomId = roomId
      socket.data.userInfo = {
        socketId: socket.id,
        name:
          (typeof payload === 'object' && payload?.name) ||
          'Participant',
        userId:
          (typeof payload === 'object' && payload?.userId) ||
          null,
        micOn:
          typeof payload === 'object' &&
          typeof payload?.micOn === 'boolean'
            ? payload.micOn
            : true,
        camOn:
          typeof payload === 'object' &&
          typeof payload?.camOn === 'boolean'
            ? payload.camOn
            : true,
        screenSharing: false,
      }

      const otherParticipants = getRoomParticipants(
        io,
        roomId,
        socket.id
      )

      // Keep 'all-users' as string[] for backward compatibility
      socket.emit(
        'all-users',
        otherParticipants.map((participant) => participant.socketId)
      )

      // Send full metadata for existing participants in the room
      socket.emit('room-users', otherParticipants)

      // Notify existing participants of this user's metadata
      socket.to(channel).emit('peer-metadata', socket.data.userInfo)
    })

    socket.on('sending-signal', (payload) => {
      if (!payload?.userToSignal || !payload?.signal) return
      io.to(payload.userToSignal).emit('user-joined', {
        signal: payload.signal,
        callerID: payload.callerID || socket.id,
        callerInfo: socket.data.userInfo || null,
      })
    })

    socket.on('returning-signal', (payload) => {
      if (!payload?.callerID || !payload?.signal) return
      io.to(payload.callerID).emit('receiving-returned-signal', {
        signal: payload.signal,
        id: socket.id,
        responderInfo: socket.data.userInfo || null,
      })
    })

    socket.on('media-state-change', (payload) => {
      const roomId = payload?.roomId || socket.data.videoRoomId
      if (!roomId) return

      const currentInfo = socket.data.userInfo || {
        socketId: socket.id,
        name: 'Participant',
      }

      socket.data.userInfo = {
        ...currentInfo,
        ...(typeof payload?.micOn === 'boolean'
          ? { micOn: payload.micOn }
          : {}),
        ...(typeof payload?.camOn === 'boolean'
          ? { camOn: payload.camOn }
          : {}),
        ...(typeof payload?.screenSharing === 'boolean'
          ? { screenSharing: payload.screenSharing }
          : {}),
      }

      socket.to(toVideoRoom(roomId)).emit('peer-media-state', {
        socketId: socket.id,
        micOn: socket.data.userInfo.micOn,
        camOn: socket.data.userInfo.camOn,
        screenSharing: socket.data.userInfo.screenSharing,
      })
    })

    socket.on('add-transcript-entry', (payload) => {
      const roomId = payload?.roomId || socket.data.videoRoomId
      const text = String(payload?.text || '').trim()
      if (!roomId || !text) return

      socket.to(toVideoRoom(roomId)).emit('receive-transcript-entry', {
        speaker: payload?.speaker || socket.data.userInfo?.name || 'Participant',
        text,
        source: payload?.source === 'note' ? 'note' : 'speech',
        timestamp: payload?.timestamp || new Date().toISOString(),
      })
    })

    socket.on('end-meeting', (payload) => {
      const roomId = payload?.roomId || socket.data.videoRoomId
      if (!roomId) return

      socket.to(toVideoRoom(roomId)).emit('meeting-ended', {
        roomId,
        summary: payload?.summary || '',
        summaryMeta: payload?.summaryMeta || null,
        endedBy: payload?.endedBy || socket.data.userInfo?.name || 'Host',
      })
    })

    socket.on('leave-video-room', (payload) => {
      const roomId =
        typeof payload === 'string' ? payload : payload?.roomId
      leaveCurrentVideoRoom(socket, roomId)
    })

    socket.on('disconnecting', () => {
      if (socket.data.videoRoomId) {
        leaveCurrentVideoRoom(socket, socket.data.videoRoomId)
      }
    })

    socket.on('disconnect', () => {
      console.log('User Disconnected:', socket.id)
    })
  })
}

module.exports = { registerSocketHandlers, toVideoRoom }
