import { useEffect, useState } from 'react'
import { LANGUAGES, getLanguage } from '@shared/languages'
import type { DownloadProgress, Settings } from '@shared/types'
import { api } from '../api'

const MODEL_SIZES = [
  { id: 'base', label: 'base (148 MB, fastest, lowest accuracy)' },
  { id: 'small', label: 'small (488 MB, good balance)' },
  { id: 'medium', label: 'medium (1.5 GB, more accurate, slower)' },
  { id: 'large-v3-turbo', label: 'large-v3-turbo (1.6 GB, most accurate)' }
]

export default function SettingsPage({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const [anthropicKey, setAnthropicKey] = useState('')
  const [geminiKey, setGeminiKey] = useState('')
  const [geminiModels, setGeminiModels] = useState<string[]>([])
  const [cloudKey, setCloudKey] = useState('')
  const [modelSize, setModelSize] = useState('small')
  const [download, setDownload] = useState<DownloadProgress | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  useEffect(() => api.onDownloadProgress(setDownload), [])

  const update = async (u: Parameters<typeof api.updateSettings>[0], note = 'Saved.') => {
    onChange(await api.updateSettings(u))
    setSaved(note)
    setTimeout(() => setSaved(''), 2000)
  }

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label)
    setError('')
    try {
      await fn()
      onChange(await api.getSettings())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
      setDownload(null)
    }
  }

  const toggleLanguage = (code: string) => {
    const active = settings.activeLanguages.includes(code)
      ? settings.activeLanguages.filter((c) => c !== code)
      : [...settings.activeLanguages, code]
    if (active.length === 0) return
    const current = active.includes(settings.currentLanguage) ? settings.currentLanguage : active[0]
    void update({ activeLanguages: active, currentLanguage: current })
  }

  const pct = download && download.total ? Math.round((download.received / download.total) * 100) : null

  return (
    <div className="page settings">
      <h1>Settings</h1>
      {saved ? <div className="info">{saved}</div> : null}
      {error ? <div className="card error-card">{error}</div> : null}

      <section className="card">
        <h2>Languages you study</h2>
        <p className="muted">Each language has its own lessons, clips and flashcards. Notes are always written in English.</p>
        <div className="lang-grid">
          {LANGUAGES.map((l) => (
            <label key={l.code} className="check">
              <input type="checkbox" checked={settings.activeLanguages.includes(l.code)} onChange={() => toggleLanguage(l.code)} />
              {l.englishName} <span className="muted">{l.nativeName}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Note taking (AI)</h2>
        <p className="muted">The AI reads the transcript and writes the vocabulary, phrase and grammar notes. API keys are encrypted with Windows' built-in protection and stay on this computer.</p>
        <div className="radio-row">
          <label className="check">
            <input type="radio" checked={settings.notesProvider === 'gemini'} onChange={() => update({ notesProvider: 'gemini' })} />
            Google Gemini — Google AI Pro includes US$10 of monthly Google Cloud credit you can use for this
          </label>
          <label className="check">
            <input type="radio" checked={settings.notesProvider === 'claude'} onChange={() => update({ notesProvider: 'claude' })} />
            Anthropic Claude
          </label>
        </div>
        {settings.notesProvider === 'gemini' ? (
          <>
            <label className="field">
              <span>Gemini API key (aistudio.google.com → Get API key) {settings.hasGeminiKey ? <em className="ok">✓ saved</em> : null}</span>
              <div className="row">
                <input type="password" value={geminiKey} placeholder={settings.hasGeminiKey ? '••••••••  (enter a new key to replace)' : 'AIza…'} onChange={(e) => setGeminiKey(e.target.value)} />
                <button
                  className="primary"
                  disabled={!geminiKey}
                  onClick={() => {
                    void update({ geminiApiKey: geminiKey }, 'API key saved.')
                    setGeminiKey('')
                  }}
                >
                  Save
                </button>
              </div>
            </label>
            <label className="field">
              <span>Model</span>
              <div className="row">
                <select value={settings.geminiModel} onChange={(e) => update({ geminiModel: e.target.value }, 'Model saved.')}>
                  <option value="auto">Automatic (newest Pro model your key can use)</option>
                  {[...new Set([...geminiModels, ...(settings.geminiModel !== 'auto' ? [settings.geminiModel] : [])])].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!settings.hasGeminiKey || Boolean(busy)}
                  onClick={() => run('models', async () => setGeminiModels(await api.listGeminiModels()))}
                >
                  {busy === 'models' ? 'Loading…' : 'Load available models'}
                </button>
              </div>
            </label>
          </>
        ) : (
          <>
            <label className="field">
              <span>Anthropic API key (console.anthropic.com) {settings.hasAnthropicKey ? <em className="ok">✓ saved</em> : null}</span>
              <div className="row">
                <input type="password" value={anthropicKey} placeholder={settings.hasAnthropicKey ? '••••••••  (enter a new key to replace)' : 'sk-ant-…'} onChange={(e) => setAnthropicKey(e.target.value)} />
                <button
                  className="primary"
                  disabled={!anthropicKey}
                  onClick={() => {
                    void update({ anthropicApiKey: anthropicKey }, 'API key saved.')
                    setAnthropicKey('')
                  }}
                >
                  Save
                </button>
              </div>
            </label>
            <label className="field">
              <span>Model</span>
              <select value={settings.claudeModel} onChange={(e) => update({ claudeModel: e.target.value })}>
                <option value="claude-opus-5-5">Claude Opus 5.5 (best notes)</option>
                <option value="claude-sonnet-5-5">Claude Sonnet 5.5 (about half the cost)</option>
                <option value="claude-haiku-5-5">Claude Haiku 5.5 (cheapest)</option>
              </select>
            </label>
          </>
        )}
      </section>

      <section className="card">
        <h2>Transcription</h2>
        <div className="radio-row">
          <label className="check">
            <input type="radio" checked={settings.transcriptionProvider === 'groq'} onChange={() => update({ transcriptionProvider: 'groq' })} />
            Groq Whisper large-v3 (cloud) — free tier with usage limits, fast, word-level timing (recommended)
          </label>
          <label className="check">
            <input type="radio" checked={settings.transcriptionProvider === 'openai'} onChange={() => update({ transcriptionProvider: 'openai' })} />
            OpenAI Whisper (cloud) — paid, about US$0.36 per hour of audio
          </label>
          <label className="check">
            <input type="radio" checked={settings.transcriptionProvider === 'whisper.cpp'} onChange={() => update({ transcriptionProvider: 'whisper.cpp' })} />
            whisper.cpp (on this computer) — free and private, audio never leaves your PC, slower
          </label>
        </div>

        {settings.transcriptionProvider !== 'whisper.cpp' ? (
          <label className="field">
            <span>
              {settings.transcriptionProvider === 'groq' ? 'Groq API key (console.groq.com → API Keys)' : 'OpenAI API key'}{' '}
              {(settings.transcriptionProvider === 'groq' ? settings.hasGroqKey : settings.hasOpenAIKey) ? <em className="ok">✓ saved</em> : null}
            </span>
            <div className="row">
              <input
                type="password"
                value={cloudKey}
                placeholder={(settings.transcriptionProvider === 'groq' ? settings.hasGroqKey : settings.hasOpenAIKey) ? '••••••••  (enter a new key to replace)' : settings.transcriptionProvider === 'groq' ? 'gsk_…' : 'sk-…'}
                onChange={(e) => setCloudKey(e.target.value)}
              />
              <button
                className="primary"
                disabled={!cloudKey}
                onClick={() => {
                  void update(settings.transcriptionProvider === 'groq' ? { groqApiKey: cloudKey } : { openaiApiKey: cloudKey }, 'API key saved.')
                  setCloudKey('')
                }}
              >
                Save
              </button>
            </div>
          </label>
        ) : (
          <div className="local-setup">
            <div className="setup-step">
              <div>
                <strong>1. whisper.cpp program</strong>
                <div className="muted small">{settings.whisperCppPath || 'Not installed'}</div>
              </div>
              <button disabled={Boolean(busy)} onClick={() => run('binary', () => api.downloadWhisperBinary())}>
                {busy === 'binary' ? 'Downloading…' : settings.whisperCppPath ? 'Re-download' : 'Download whisper.cpp'}
              </button>
            </div>
            <div className="setup-step">
              <div>
                <strong>2. Speech model</strong>
                <div className="muted small">{settings.whisperModelPath || 'Not downloaded'}</div>
              </div>
              <div className="row">
                <select value={modelSize} onChange={(e) => setModelSize(e.target.value)}>
                  {MODEL_SIZES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <button disabled={Boolean(busy)} onClick={() => run('model', () => api.downloadWhisperModel(modelSize))}>
                  {busy === 'model' ? 'Downloading…' : 'Download model'}
                </button>
              </div>
            </div>
            {busy && download ? (
              <div className="download-bar">
                <div style={{ width: `${pct ?? 0}%` }} />
                <span>{pct !== null ? `${pct}%` : `${Math.round(download.received / 1e6)} MB`}</span>
              </div>
            ) : null}
            <label className="field">
              <span>Or set paths manually</span>
              <input value={settings.whisperCppPath} placeholder="C:\\path\\to\\whisper-cli.exe" onChange={(e) => update({ whisperCppPath: e.target.value }, 'Path saved.')} />
              <input value={settings.whisperModelPath} placeholder="C:\\path\\to\\ggml-small.bin" onChange={(e) => update({ whisperModelPath: e.target.value }, 'Path saved.')} />
            </label>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Clips and flashcards</h2>
        <label className="field inline">
          <span>Padding around each clip (seconds)</span>
          <input type="number" min={0} max={2} step={0.1} value={settings.clipPadding} onChange={(e) => update({ clipPadding: Number(e.target.value) })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.autoCreateCards} onChange={(e) => update({ autoCreateCards: e.target.checked })} />
          Create flashcards automatically for new lessons
        </label>
        <label className="field inline">
          <span>New cards per day ({getLanguage(settings.currentLanguage).englishName})</span>
          <input type="number" min={0} max={200} value={settings.dailyNewCardLimit} onChange={(e) => update({ dailyNewCardLimit: Number(e.target.value) })} />
        </label>
      </section>

      <section className="card">
        <h2>Your data</h2>
        <p className="muted small">{settings.dataDir}</p>
        <button onClick={() => api.openDataFolder()}>Open data folder</button>
      </section>
    </div>
  )
}
