import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Settings, SettingsUpdate } from '@shared/types'

interface StoredSettings extends Omit<Settings, 'hasAnthropicKey' | 'hasOpenAIKey' | 'hasGroqKey' | 'hasGeminiKey' | 'dataDir'> {
  /** API keys are encrypted with the OS keychain (DPAPI on Windows) and stored base64. */
  anthropicKeyEnc?: string
  openaiKeyEnc?: string
  groqKeyEnc?: string
  geminiKeyEnc?: string
}

const DEFAULTS: StoredSettings = {
  activeLanguages: ['ja'],
  currentLanguage: 'ja',
  transcriptionProvider: 'groq',
  whisperCppPath: '',
  whisperModelPath: '',
  notesProvider: 'gemini',
  claudeModel: 'claude-opus-5-5',
  geminiModel: 'gemini-3.1-pro-preview',
  clipPadding: 0.3,
  autoCreateCards: true,
  dailyNewCardLimit: 20
}

function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json')
}

export function dataDir(): string {
  const dir = join(app.getPath('userData'), 'library')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

export function toolsDir(): string {
  const dir = join(app.getPath('userData'), 'tools')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

function load(): StoredSettings {
  try {
    const raw = JSON.parse(readFileSync(settingsFile(), 'utf8'))
    return { ...DEFAULTS, ...raw }
  } catch {
    return { ...DEFAULTS }
  }
}

function save(s: StoredSettings): void {
  writeFileSync(settingsFile(), JSON.stringify(s, null, 2), 'utf8')
}

function encrypt(value: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    return 'enc:' + safeStorage.encryptString(value).toString('base64')
  }
  return 'plain:' + Buffer.from(value, 'utf8').toString('base64')
}

function decrypt(value?: string): string {
  if (!value) return ''
  try {
    if (value.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(value.slice(4), 'base64'))
    if (value.startsWith('plain:')) return Buffer.from(value.slice(6), 'base64').toString('utf8')
  } catch {
    return ''
  }
  return ''
}

function toPublic(s: StoredSettings): Settings {
  const { anthropicKeyEnc, openaiKeyEnc, groqKeyEnc, geminiKeyEnc, ...rest } = s
  return {
    ...rest,
    hasAnthropicKey: Boolean(decrypt(anthropicKeyEnc)) || Boolean(process.env.ANTHROPIC_API_KEY),
    hasOpenAIKey: Boolean(decrypt(openaiKeyEnc)),
    hasGroqKey: Boolean(decrypt(groqKeyEnc)),
    hasGeminiKey: Boolean(decrypt(geminiKeyEnc)),
    dataDir: dataDir()
  }
}

export function getSettings(): Settings {
  return toPublic(load())
}

export function updateSettings(update: SettingsUpdate): Settings {
  const s = load()
  const { anthropicApiKey, openaiApiKey, groqApiKey, geminiApiKey, ...rest } = update
  Object.assign(s, rest)
  if (anthropicApiKey !== undefined) s.anthropicKeyEnc = anthropicApiKey ? encrypt(anthropicApiKey.trim()) : undefined
  if (openaiApiKey !== undefined) s.openaiKeyEnc = openaiApiKey ? encrypt(openaiApiKey.trim()) : undefined
  if (geminiApiKey !== undefined) s.geminiKeyEnc = geminiApiKey ? encrypt(geminiApiKey.trim()) : undefined
  if (groqApiKey !== undefined) s.groqKeyEnc = groqApiKey ? encrypt(groqApiKey.trim()) : undefined
  if (!s.activeLanguages.includes(s.currentLanguage)) s.activeLanguages.push(s.currentLanguage)
  save(s)
  return toPublic(s)
}

export function getAnthropicKey(): string {
  return decrypt(load().anthropicKeyEnc) || process.env.ANTHROPIC_API_KEY || ''
}

export function getGeminiKey(): string {
  return decrypt(load().geminiKeyEnc) || process.env.GEMINI_API_KEY || ''
}

export function getGroqKey(): string {
  return decrypt(load().groqKeyEnc) || process.env.GROQ_API_KEY || ''
}

export function getOpenAIKey(): string {
  return decrypt(load().openaiKeyEnc) || process.env.OPENAI_API_KEY || ''
}
