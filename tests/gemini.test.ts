import { describe, expect, it, vi } from 'vitest'

const calls: unknown[] = []
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = {
      list: async () =>
        (async function* () {
          for (const name of ['models/gemini-2.5-pro', 'models/gemini-3.8-flash', 'models/gemini-3.5-pro', 'models/gemini-3.5-pro-preview-tts', 'models/text-embedding-004'])
            yield { name, supportedActions: ['generateContent'] }
        })(),
      generateContentStream: async (req: unknown) => {
        calls.push(req)
        const json = JSON.stringify({ title: 'T', summary: 'S', topics: [], vocabulary: [], phrases: [], grammar: [] })
        return (async function* () {
          yield { text: json.slice(0, 20) }
          yield { text: json.slice(20), candidates: [{ finishReason: 'STOP' }] }
        })()
      }
    }
  }
}))

const { extractNotesGemini, NOTES_JSON_SCHEMA, pickGeminiModel } = await import('../src/main/extract')
const { getLanguage } = await import('../src/shared/languages')

describe('Gemini notes', () => {
  it('requests JSON with the notes schema and parses the streamed result', async () => {
    const notes = await extractNotesGemini({
      apiKey: 'k',
      model: 'gemini-3.1-pro-preview',
      lang: getLanguage('so'),
      transcript: { provider: 'groq', segments: [{ id: 0, start: 0, end: 2, text: 'Subax wanaagsan' }] },
      onProgress: () => {}
    })
    expect(notes.title).toBe('T')
    const req = calls[0] as { model: string; config: { responseJsonSchema: unknown; systemInstruction: string } }
    // The saved model doesn't exist for this key, so the newest Pro model is used instead.
    expect(req.model).toBe('gemini-3.5-pro')
    expect(notes.modelUsed).toBe('gemini-3.5-pro')
    expect(req.config.responseJsonSchema).toBe(NOTES_JSON_SCHEMA)
    expect(req.config.systemInstruction).toContain('Somali')
  })
})

describe('pickGeminiModel', () => {
  it('keeps the preferred model when available', () => {
    expect(pickGeminiModel(['gemini-2.5-pro', 'gemini-3.8-flash'], 'gemini-3.8-flash')).toBe('gemini-3.8-flash')
  })
  it('prefers newest Pro, then Flash over Lite, stable over preview', () => {
    expect(pickGeminiModel(['gemini-2.5-pro', 'gemini-3-pro-preview', 'gemini-3-pro', 'gemini-3.8-flash'], 'auto')).toBe('gemini-3-pro')
    expect(pickGeminiModel(['gemini-3.5-flash-lite', 'gemini-3.8-flash'])).toBe('gemini-3.8-flash')
    expect(pickGeminiModel([])).toBeNull()
  })
})
