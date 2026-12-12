import { useCallback, useEffect, useState } from 'react'
import { getLanguage } from '@shared/languages'
import type { Settings } from '@shared/types'
import { api } from './api'
import Lessons from './pages/Lessons'
import LessonView from './pages/LessonView'
import Review from './pages/Review'
import Handwriting from './pages/Handwriting'
import SettingsPage from './pages/Settings'

type Page = { name: 'lessons' } | { name: 'lesson'; id: string } | { name: 'review' } | { name: 'handwriting'; text?: string } | { name: 'settings' }

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [page, setPage] = useState<Page>({ name: 'lessons' })
  const [dueCount, setDueCount] = useState(0)

  useEffect(() => {
    api.getSettings().then(setSettings)
  }, [])

  const lang = settings?.currentLanguage ?? 'ja'

  const refreshDue = useCallback(() => {
    api.listDueCards(lang).then((q) => setDueCount(q.due.length))
  }, [lang])

  useEffect(() => {
    refreshDue()
    const t = setInterval(refreshDue, 60_000)
    const off = api.onProgress((e) => e.status === 'ready' && refreshDue())
    return () => {
      clearInterval(t)
      off()
    }
  }, [refreshDue])

  if (!settings) return <div className="loading">Loading…</div>

  const switchLanguage = async (code: string) => {
    setSettings(await api.updateSettings({ currentLanguage: code }))
    setPage({ name: 'lessons' })
  }

  const transcriptionReady =
    settings.transcriptionProvider === 'openai'
      ? settings.hasOpenAIKey
      : settings.transcriptionProvider === 'groq'
        ? settings.hasGroqKey
        : Boolean(settings.whisperCppPath && settings.whisperModelPath)
  const notesReady = settings.notesProvider === 'gemini' ? settings.hasGeminiKey : settings.hasAnthropicKey
  const needsSetup = !notesReady || !transcriptionReady

  const nav = (name: Page['name'], label: string, badge?: number) => (
    <button className={`nav ${page.name === name || (name === 'lessons' && page.name === 'lesson') ? 'active' : ''}`} onClick={() => setPage({ name } as Page)}>
      {label}
      {badge ? <span className="badge">{badge}</span> : null}
    </button>
  )

  const profile = getLanguage(lang)

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">Lesson Learner</div>
        <label className="lang-picker">
          <span>Studying</span>
          <select value={lang} onChange={(e) => switchLanguage(e.target.value)}>
            {settings.activeLanguages.map((code) => (
              <option key={code} value={code}>
                {getLanguage(code).englishName} · {getLanguage(code).nativeName}
              </option>
            ))}
          </select>
        </label>
        <nav>
          {nav('lessons', 'Lessons')}
          {nav('review', 'Flashcards', dueCount)}
          {nav('handwriting', 'Handwriting')}
          {nav('settings', 'Settings')}
        </nav>
        <div className="sidebar-foot">Notes in English · {profile.englishName} data kept separately</div>
      </aside>
      <main className="content">
        {needsSetup && page.name !== 'settings' ? (
          <div className="banner">
            Finish setup before importing a lesson: add your API key{settings.transcriptionProvider === 'whisper.cpp' ? ' and download whisper.cpp' : 's'}.
            <button onClick={() => setPage({ name: 'settings' })}>Open Settings</button>
          </div>
        ) : null}
        {page.name === 'lessons' && <Lessons lang={lang} onOpen={(id) => setPage({ name: 'lesson', id })} />}
        {page.name === 'lesson' && (
          <LessonView
            lang={lang}
            lessonId={page.id}
            onBack={() => setPage({ name: 'lessons' })}
            onPractice={(text) => setPage({ name: 'handwriting', text })}
            onCardsChanged={refreshDue}
          />
        )}
        {page.name === 'review' && <Review lang={lang} onChanged={refreshDue} />}
        {page.name === 'handwriting' && <Handwriting lang={lang} initialText={page.text} />}
        {page.name === 'settings' && <SettingsPage settings={settings} onChange={setSettings} />}
      </main>
    </div>
  )
}
