const TRIVIAL_UTTERANCES = new Set([
  'hi',
  'hello',
  'hey',
  'ok',
  'okay',
  'yes',
  'no',
  'yeah',
  'yep',
  'nah',
  'thanks',
  'thank you',
  'bye',
  'good morning',
  'good evening',
  'can you hear me',
  'hello everyone',
])

const ACTION_PATTERN =
  /\b(will|need to|needs to|should|must|todo|to-do|action item|follow up|follow-up|assign|deadline|by tomorrow|by monday|by tuesday|by wednesday|by thursday|by friday|next week|deploy|fix|update|create|send|review|share|schedule|prepare|test|complete|finish)\b/i

const DECISION_PATTERN =
  /\b(decided|agreed|approved|confirmed|finalized|concluded|resolved|let's go with|we will use|plan is)\b/i

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'with',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'it',
  'this',
  'that',
  'we',
  'i',
  'you',
  'they',
  'he',
  'she',
  'as',
  'by',
  'from',
  'about',
  'so',
  'if',
  'can',
  'will',
  'just',
  'have',
  'has',
  'had',
  'do',
  'did',
])

const normalizeLine = (text) => String(text || '').replace(/\s+/g, ' ').trim()

const isMeaningful = (text) => {
  const cleaned = normalizeLine(text).toLowerCase().replace(/[.!?]+$/g, '')
  if (cleaned.length < 4) return false
  if (TRIVIAL_UTTERANCES.has(cleaned)) return false
  return true
}

const collectAllEntries = ({ meeting, messages, extraNotes }) => {
  const entries = []

  if (Array.isArray(meeting?.transcript)) {
    for (const item of meeting.transcript) {
      const text = normalizeLine(item?.text)
      if (!text) continue
      entries.push({
        speaker: normalizeLine(item?.speaker) || 'Participant',
        text,
        kind: item?.source === 'note' ? 'note' : 'speech',
      })
    }
  }

  if (Array.isArray(messages)) {
    for (const msg of messages) {
      const text = normalizeLine(msg?.text)
      if (!text) continue
      entries.push({
        speaker: normalizeLine(msg?.sender) || 'Participant',
        text,
        kind: 'chat',
      })
    }
  }

  if (extraNotes && normalizeLine(extraNotes)) {
    const lines = String(extraNotes)
      .split(/\r?\n+/)
      .map(normalizeLine)
      .filter(Boolean)
    for (const line of lines) {
      entries.push({
        speaker: 'Meeting Notes',
        text: line,
        kind: 'note',
      })
    }
  }

  return entries
}

const buildPromptPayload = ({ meeting, entries }) => {
  const title = meeting?.title || 'Untitled Meeting'
  const description = normalizeLine(meeting?.description)
  const participants = Array.isArray(meeting?.participants)
    ? meeting.participants.filter(Boolean).join(', ')
    : ''

  const discussionLines =
    entries.length > 0
      ? entries
          .map(
            (entry, idx) =>
              `${idx + 1}. [${entry.kind.toUpperCase()}] ${entry.speaker}: ${entry.text}`
          )
          .join('\n')
      : 'No spoken transcript or chat messages were recorded.'

  return `You are an expert executive meeting assistant for IntellMeet.
Summarize the following meeting concisely and accurately based ONLY on the provided context. Do not invent facts or action items that were not mentioned.

Meeting Title: ${title}
Date: ${meeting?.date ? new Date(meeting.date).toDateString() : 'Not specified'}
Description/Agenda: ${description || 'None'}
Participants: ${participants || 'Not specified'}

Recorded Transcript, Notes, and Chat Messages:
${discussionLines}

Format the output cleanly in Markdown with these sections:
## Overview
1-2 concise sentences summarizing the purpose and outcome of the meeting.

## Key Points Covered
- Bullet points of the main topics, questions, and information discussed.

## Decisions & Takeaways
- Bullet points of key decisions or conclusions (or "No explicit decisions recorded." if none).

## Action Items
- Bullet points of concrete follow-ups and owners if mentioned (or "No explicit action items recorded." if none).`
}

const callGemini = async (prompt) => {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return null

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 900 },
    }),
    signal: AbortSignal.timeout(15000),
  })

  if (!response.ok) {
    throw new Error(`Gemini API returned ${response.status}`)
  }

  const data = await response.json()
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text || '')
    .join('')
    .trim()

  return text || null
}

const callOpenAICompatible = async ({
  prompt,
  apiKey,
  baseUrl,
  model,
  providerName,
}) => {
  if (!apiKey) return null

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 2048,
      messages: [
        {
          role: 'system',
          content:
            'You are a precise meeting summarization assistant. Only summarize facts present in the provided meeting context.',
        },
        { role: 'user', content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(15000),
  })

  if (!response.ok) {
    throw new Error(`${providerName} API returned ${response.status}`)
  }

  const data = await response.json()
  const text = data?.choices?.[0]?.message?.content?.trim()
  return text || null
}

const buildExtractiveSummary = ({ meeting, entries }) => {
  const title = meeting?.title || 'Untitled Meeting'
  const description = normalizeLine(meeting?.description)
  const participants = Array.isArray(meeting?.participants)
    ? meeting.participants.filter(Boolean)
    : []

  const meaningful = entries.filter((entry) => isMeaningful(entry.text))

  if (meaningful.length === 0) {
    const agendaPart = description
      ? `Agenda focused on: ${description}.`
      : 'No spoken transcript, notes, or chat messages were recorded during this session.'

    const summary = [
      '## Overview',
      `Meeting "${title}" concluded${participants.length ? ` with ${participants.join(', ')}` : ''}. ${agendaPart}`,
      '',
      '## Key Points Covered',
      description
        ? `- Planned topic: ${description}`
        : '- No discussion points were recorded during the call.',
      '',
      '## Decisions & Takeaways',
      '- No explicit decisions recorded.',
      '',
      '## Action Items',
      '- No explicit action items recorded.',
    ].join('\n')

    return {
      summary,
      pointsCount: description ? 1 : 0,
    }
  }

  // Score terms by frequency to identify central discussion topics
  const wordFreq = new Map()
  for (const entry of meaningful) {
    const words = entry.text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
    for (const word of words) {
      wordFreq.set(word, (wordFreq.get(word) || 0) + 1)
    }
  }

  const topTopics = Array.from(wordFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word]) => word)

  const seenTexts = new Set()
  const scored = []

  meaningful.forEach((entry, index) => {
    const key = entry.text.toLowerCase()
    if (seenTexts.has(key)) return
    seenTexts.add(key)

    const words = entry.text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w))

    let score = Math.min(words.length, 16) * 0.4
    for (const word of words) {
      score += (wordFreq.get(word) || 0) * 0.6
    }
    if (entry.kind === 'note') score += 3
    if (ACTION_PATTERN.test(entry.text)) score += 2.5
    if (DECISION_PATTERN.test(entry.text)) score += 2.5

    scored.push({ ...entry, index, score })
  })

  const decisions = scored.filter((item) => DECISION_PATTERN.test(item.text))
  const actions = scored.filter((item) => ACTION_PATTERN.test(item.text))

  const topPoints = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .sort((a, b) => a.index - b.index)

  const speakers = Array.from(
    new Set(
      meaningful
        .map((e) => e.speaker)
        .filter((name) => name && name !== 'Meeting Notes')
    )
  )

  const overviewParts = [
    `Meeting "${title}" covered ${meaningful.length} recorded discussion ${
      meaningful.length === 1 ? 'point' : 'points'
    }${speakers.length ? ` across ${speakers.join(', ')}` : ''}.`,
  ]
  if (description) {
    overviewParts.push(`Context: ${description}.`)
  }
  if (topTopics.length > 0) {
    overviewParts.push(`Primary topics: ${topTopics.join(', ')}.`)
  }

  const keyPointsLines = topPoints.map(
    (item) => `- **${item.speaker}:** ${item.text}`
  )

  const decisionLines =
    decisions.length > 0
      ? decisions.slice(0, 5).map((item) => `- ${item.text} (${item.speaker})`)
      : ['- No explicit decisions recorded.']

  const actionLines =
    actions.length > 0
      ? actions.slice(0, 6).map((item) => `- ${item.text} — *${item.speaker}*`)
      : ['- No explicit action items recorded.']

  const summary = [
    '## Overview',
    overviewParts.join(' '),
    '',
    '## Key Points Covered',
    ...keyPointsLines,
    '',
    '## Decisions & Takeaways',
    ...decisionLines,
    '',
    '## Action Items',
    ...actionLines,
  ].join('\n')

  return {
    summary,
    pointsCount: topPoints.length,
  }
}

const generateMeetingSummary = async ({ meeting, messages, extraNotes }) => {
  const entries = collectAllEntries({ meeting, messages, extraNotes })
  const prompt = buildPromptPayload({ meeting, entries })

  if (process.env.GEMINI_API_KEY) {
    try {
      const text = await callGemini(prompt)
      if (text) {
        return {
          summary: text,
          provider: 'gemini',
          pointsCount: entries.length,
        }
      }
    } catch (err) {
      console.error('Gemini summary failed, falling back:', err.message)
    }
  }

  if (process.env.OPENAI_API_KEY) {
    try {
      const text = await callOpenAICompatible({
        prompt,
        apiKey: process.env.OPENAI_API_KEY,
        baseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        providerName: 'OpenAI',
      })
      if (text) {
        return {
          summary: text,
          provider: 'openai',
          pointsCount: entries.length,
        }
      }
    } catch (err) {
      console.error('OpenAI summary failed, falling back:', err.message)
    }
  }

  if (process.env.GROQ_API_KEY) {
    const groqModels = process.env.GROQ_MODEL
      ? [process.env.GROQ_MODEL]
      : ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b']

    for (const model of groqModels) {
      try {
        const text = await callOpenAICompatible({
          prompt,
          apiKey: process.env.GROQ_API_KEY,
          baseUrl: 'https://api.groq.com/openai/v1',
          model,
          providerName: 'Groq',
        })
        if (text) {
          return {
            summary: text,
            provider: 'groq',
            pointsCount: entries.length,
          }
        }
      } catch (err) {
        console.error(`Groq summary failed (${model}):`, err.message)
      }
    }
  }

  const fallback = buildExtractiveSummary({ meeting, entries })
  return {
    summary: fallback.summary,
    provider: 'smart-extractive',
    pointsCount: fallback.pointsCount,
  }
}

const WHISPER_SILENCE_ARTIFACTS = new Set([
  'thank you',
  'thank you.',
  'thanks for watching',
  'thanks for watching.',
  'you',
  'bye',
  'bye.',
  '.',
  '...',
])

const transcribeAudioBuffer = async ({ buffer, mimeType, filename }) => {
  const cleanMime =
    String(mimeType || 'audio/webm')
      .split(';')[0]
      .trim() || 'audio/webm'
  const ext = cleanMime.includes('mp4')
    ? 'mp4'
    : cleanMime.includes('ogg')
      ? 'ogg'
      : cleanMime.includes('wav')
        ? 'wav'
        : 'webm'
  const safeName = filename || `chunk.${ext}`

  const providers = []
  if (process.env.GROQ_API_KEY) {
    providers.push({
      provider: 'groq-whisper',
      url: 'https://api.groq.com/openai/v1/audio/transcriptions',
      apiKey: process.env.GROQ_API_KEY,
      model: process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo',
    })
  }
  if (process.env.OPENAI_API_KEY) {
    providers.push({
      provider: 'openai-whisper',
      url: `${process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'}/audio/transcriptions`,
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_WHISPER_MODEL || 'whisper-1',
    })
  }

  if (providers.length === 0) {
    return { configured: false, text: '', provider: '' }
  }

  for (const cfg of providers) {
    try {
      const form = new FormData()
      form.append('file', new Blob([buffer], { type: cleanMime }), safeName)
      form.append('model', cfg.model)
      form.append('response_format', 'verbose_json')

      const response = await fetch(cfg.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: form,
        signal: AbortSignal.timeout(20000),
      })

      if (!response.ok) {
        const errBody = await response.text().catch(() => '')
        throw new Error(`${cfg.provider} returned ${response.status}: ${errBody}`)
      }

      const data = await response.json()
      const text = normalizeLine(data?.text || '')
      if (!text) {
        return { configured: true, text: '', provider: cfg.provider }
      }

      const segments = Array.isArray(data?.segments) ? data.segments : []
      const avgNoSpeech =
        segments.length > 0
          ? segments.reduce((sum, s) => sum + (s.no_speech_prob || 0), 0) /
            segments.length
          : 0

      if (
        avgNoSpeech > 0.7 ||
        WHISPER_SILENCE_ARTIFACTS.has(text.toLowerCase())
      ) {
        return { configured: true, text: '', provider: cfg.provider }
      }

      return { configured: true, text, provider: cfg.provider }
    } catch (err) {
      console.error(`Audio transcription error (${cfg.provider}):`, err.message)
    }
  }

  return { configured: true, text: '', provider: '' }
}

module.exports = {
  generateMeetingSummary,
  transcribeAudioBuffer,
  buildExtractiveSummary,
  collectAllEntries,
}
