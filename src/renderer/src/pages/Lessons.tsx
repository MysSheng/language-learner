import { useCallback, useEffect, useState } from 'react'
import { getLanguage } from '@shared/languages'
import type { LessonSummary } from '@shared/types'
import { api, formatDuration } from '../api'

const STATUS_LABEL: Record<string, string> = {
  queued: 'Queued',
  converting: 'Preparing audio',
  transcribing: 'Transcribing',
  extracting: 'Taking notes',
  clipping: 'Cutting clips',
  ready: 'Ready',
  error: 'Failed'
}

export default function Lessons({ lang, onOpen }: { lang: string; onOpen: (id: string) => void }) {
  const [lessons, setLessons] = useState<LessonSummary[]>([])
  const [pending, setPending] = useState<string[]>([])
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const profile = getLanguage(lang)

  const refresh = useCallback(() => {
    api.listLessons(lang).then(setLessons)
  }, [lang])

  useEffect(() => {
    refresh()
    return api.onProgress((e) => {
      if (e.languageCode !== lang) return
      setLessons((prev) => {
        const i = prev.findIndex((l) => l.id === e.lessonId)
        if (i < 0 || e.status === 'ready') {
          refresh()
          return prev
        }
        const next = [...prev]
        next[i] = { ...next[i], status: e.status, progress: e.message }
        return next
      })
    })
  }, [lang, refresh])

  const pick = async () => setPending(await api.pickAudioFiles())

  const startImport = async () => {
    for (const file of pending) await api.importLesson(lang, file, undefined, date)
    setPending([])
    refresh()
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{profile.englishName} lessons</h1>
          <p className="muted">Import a recording of a tutoring lesson. It is transcribed, turned into English study notes, and the words and example sentences are cut into audio clips.</p>
        </div>
        <button className="primary" onClick={pick}>
          + Import recording
        </button>
      </header>

      {pending.length > 0 && (
        <div className="card import-box">
          <h3>Import {pending.length === 1 ? 'this recording' : `${pending.length} recordings`}</h3>
          <ul className="file-list">
            {pending.map((p) => (
              <li key={p}>{p.split(/[\\/]/).pop()}</li>
            ))}
          </ul>
          <label className="field inline">
            <span>Lesson date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div className="row">
            <button className="primary" onClick={startImport}>
              Start processing
            </button>
            <button onClick={() => setPending([])}>Cancel</button>
          </div>
        </div>
      )}

      {lessons.length === 0 && pending.length === 0 ? (
        <div className="empty">
          <p>No lessons yet.</p>
          <p className="muted">Supported: MP3, M4A, WAV, AAC, OGG, FLAC, WMA, and video files such as MP4 (the audio track is used).</p>
        </div>
      ) : (
        <div className="lesson-list">
          {lessons.map((l) => (
            <button key={l.id} className="lesson-row" onClick={() => onOpen(l.id)}>
              <div className="lesson-main">
                <div className="lesson-title">{l.title}</div>
                <div className="muted small">
                  {l.lessonDate ?? l.createdAt.slice(0, 10)}
                  {l.durationSec ? ` · ${formatDuration(l.durationSec)}` : ''}
                  {l.status === 'ready' ? ` · ${l.vocabCount} words · ${l.phraseCount} phrases · ${l.grammarCount} grammar` : ''}
                </div>
                {l.status === 'error' && l.error ? <div className="error small">{l.error}</div> : null}
              </div>
              <span className={`status status-${l.status}`}>
                {l.status === 'ready' || l.status === 'error' ? STATUS_LABEL[l.status] : l.progress || STATUS_LABEL[l.status]}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
