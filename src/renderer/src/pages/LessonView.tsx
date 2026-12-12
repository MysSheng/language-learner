import { useCallback, useEffect, useRef, useState } from 'react'
import { getLanguage } from '@shared/languages'
import type { Example, GrammarPoint, Lesson, PipelineStep, StudyItem } from '@shared/types'
import { api, formatDuration } from '../api'
import { PlayButton } from '../components/PlayButton'

interface Props {
  lang: string
  lessonId: string
  onBack: () => void
  onPractice: (text: string) => void
  onCardsChanged: () => void
}

export default function LessonView({ lang, lessonId, onBack, onPractice, onCardsChanged }: Props) {
  const [lesson, setLesson] = useState<Lesson | null>(null)
  const [tab, setTab] = useState<'notes' | 'transcript'>('notes')
  const [currentTime, setCurrentTime] = useState(0)
  const [message, setMessage] = useState('')
  const [draftTitle, setDraftTitle] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const profile = getLanguage(lang)

  const load = useCallback(() => {
    api.getLesson(lang, lessonId).then(setLesson)
  }, [lang, lessonId])

  useEffect(() => {
    load()
    return api.onProgress((e) => {
      if (e.lessonId !== lessonId) return
      if (e.status === 'ready' || e.status === 'error') load()
      else setLesson((l) => (l ? { ...l, status: e.status, progress: e.message } : l))
    })
  }, [lessonId, load])

  if (!lesson) return <div className="page">Loading…</div>

  const media = (file?: string) => (file ? api.mediaUrl(lang, lesson.id, file) : undefined)
  const seek = (t: number) => {
    const a = audioRef.current
    if (!a) return
    a.currentTime = t
    void a.play()
  }
  const busy = lesson.status !== 'ready' && lesson.status !== 'error'
  const textStyle = { fontFamily: profile.fontFamily, direction: profile.rtl ? ('rtl' as const) : undefined }

  const retry = async (from: PipelineStep) => {
    await api.reprocessLesson(lang, lesson.id, from)
    load()
  }

  const makeCards = async () => {
    const n = await api.createCardsForLesson(lang, lesson.id)
    setMessage(n > 0 ? `Added ${n} flashcards.` : 'All words and phrases already have flashcards.')
    onCardsChanged()
  }

  const saveTitle = async () => {
    const title = draftTitle?.trim()
    setDraftTitle(null)
    if (title && title !== lesson.title) {
      await api.renameLesson(lang, lesson.id, title)
      load()
    }
  }

  const remove = async () => {
    if (!window.confirm(`Delete "${lesson.title}"? Its notes, audio clips and flashcards will be removed.`)) return
    await api.deleteLesson(lang, lesson.id)
    onBack()
  }

  const renderExample = (ex: Example, i: number) => (
    <li key={i} className="example">
      <div className="example-line">
        <PlayButton small url={media(ex.clip?.file)} label={undefined} />
        <span className="target" style={textStyle}>
          {ex.sentence}
        </span>
        {!ex.fromLesson ? <span className="tag">generated</span> : null}
      </div>
      {ex.reading ? <div className="reading">{ex.reading}</div> : null}
      <div className="translation">{ex.translation}</div>
    </li>
  )

  const renderItem = (item: StudyItem) => (
    <div key={item.id} className="item">
      <div className="item-head">
        <PlayButton url={media(item.clip?.file)} />
        <div className="item-term">
          <span className="term" style={textStyle}>
            {item.term}
          </span>
          {item.reading ? <span className="reading">{item.reading}</span> : null}
          {item.partOfSpeech ? <span className="pos">{item.partOfSpeech}</span> : null}
        </div>
        <button className="link" title="Practise writing" onClick={() => onPractice(item.term)}>
          ✍
        </button>
      </div>
      <div className="meaning">{item.meaning}</div>
      {item.notes ? <div className="notes">{item.notes}</div> : null}
      {item.examples.length > 0 ? <ul className="examples">{item.examples.map(renderExample)}</ul> : null}
    </div>
  )

  const renderGrammar = (g: GrammarPoint) => (
    <div key={g.id} className="item grammar">
      <div className="item-head">
        <span className="term" style={textStyle}>
          {g.pattern}
        </span>
      </div>
      <div className="meaning">{g.meaning}</div>
      <div className="notes">{g.explanation}</div>
      {g.examples.length > 0 ? <ul className="examples">{g.examples.map(renderExample)}</ul> : null}
    </div>
  )

  const activeSeg = lesson.transcript?.segments.find((s) => currentTime >= s.start && currentTime < s.end)?.id

  return (
    <div className="page lesson-page">
      <button className="link back" onClick={onBack}>
        ← All lessons
      </button>
      <header className="page-head">
        <div>
          {draftTitle === null ? (
            <h1>{lesson.title}</h1>
          ) : (
            <input
              className="title-input"
              autoFocus
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void saveTitle()
                if (e.key === 'Escape') setDraftTitle(null)
              }}
            />
          )}
          <p className="muted">
            {lesson.lessonDate ?? lesson.createdAt.slice(0, 10)}
            {lesson.durationSec ? ` · ${formatDuration(lesson.durationSec)}` : ''}
          </p>
        </div>
        <div className="row">
          <button onClick={() => setDraftTitle(lesson.title)}>Rename</button>
          {lesson.status === 'ready' ? <button onClick={makeCards}>Add flashcards</button> : null}
          <button className="danger" onClick={remove}>
            Delete
          </button>
        </div>
      </header>

      {message ? <div className="info">{message}</div> : null}

      {busy ? (
        <div className="card progress-card">
          <div className="spinner" /> {lesson.progress || 'Working…'}
        </div>
      ) : null}

      {lesson.status === 'error' ? (
        <div className="card error-card">
          <strong>Processing failed.</strong> {lesson.error}
          <div className="row">
            <button className="primary" onClick={() => retry(lesson.transcript ? 'extract' : lesson.audioFile ? 'transcribe' : 'convert')}>
              Retry
            </button>
            <button onClick={() => retry('convert')}>Start over</button>
          </div>
        </div>
      ) : null}

      {lesson.audioFile ? (
        <audio
          ref={audioRef}
          className="lesson-audio"
          controls
          src={media(lesson.audioFile)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        />
      ) : null}

      <div className="tabs">
        <button className={tab === 'notes' ? 'active' : ''} onClick={() => setTab('notes')}>
          Notes
        </button>
        <button className={tab === 'transcript' ? 'active' : ''} onClick={() => setTab('transcript')} disabled={!lesson.transcript}>
          Transcript
        </button>
        {lesson.status === 'ready' ? (
          <span className="tab-actions">
            <button className="link" onClick={() => retry('extract')} title="Ask Claude to write the notes again from the transcript">
              Regenerate notes
            </button>
          </span>
        ) : null}
      </div>

      {tab === 'notes' ? (
        <div className="notes-view">
          {lesson.summary ? (
            <section>
              <h2>Summary</h2>
              <p>{lesson.summary}</p>
              {lesson.topics?.length ? (
                <div className="topics">
                  {lesson.topics.map((t) => (
                    <span key={t} className="tag">
                      {t}
                    </span>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}
          {lesson.vocabulary.length > 0 ? (
            <section>
              <h2>Vocabulary ({lesson.vocabulary.length})</h2>
              <div className="items">{lesson.vocabulary.map(renderItem)}</div>
            </section>
          ) : null}
          {lesson.phrases.length > 0 ? (
            <section>
              <h2>Phrases ({lesson.phrases.length})</h2>
              <div className="items">{lesson.phrases.map(renderItem)}</div>
            </section>
          ) : null}
          {lesson.grammar.length > 0 ? (
            <section>
              <h2>Grammar ({lesson.grammar.length})</h2>
              <div className="items">{lesson.grammar.map(renderGrammar)}</div>
            </section>
          ) : null}
          {!busy && lesson.status === 'ready' && lesson.vocabulary.length + lesson.phrases.length + lesson.grammar.length === 0 ? (
            <p className="muted">No notes were found for this lesson.</p>
          ) : null}
        </div>
      ) : (
        <div className="transcript">
          {lesson.transcript?.segments.map((s) => (
            <div key={s.id} className={`seg ${s.id === activeSeg ? 'active' : ''}`} onClick={() => seek(s.start)}>
              <span className="seg-time">{formatDuration(s.start)}</span>
              <span className="seg-text" style={textStyle}>
                {s.text}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
