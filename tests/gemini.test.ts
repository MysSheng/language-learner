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
      generateContentStream: async (req: { model: string }) => {
        calls.push(req)
        if (req.model === 'gemini-3.5-pro') throw new Error('{"error":{"code":404,"message":"This model models/gemini-3.5-pro is no longer available to new users.","status":"NOT_FOUND"}}')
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
    // The saved model isn't listed, so the newest model is tried first: 3.8-flash.
    expect(req.model).toBe('gemini-3.8-flash')
    expect(notes.modelUsed).toBe('gemini-3.8-flash')
    expect(req.config.responseJsonSchema).toBe(NOTES_JSON_SCHEMA)
    expect(req.config.systemInstruction).toContain('Somali')
  })
})

describe('pickGeminiModel', () => {
  it('keeps the preferred model when available', () => {
    expect(pickGeminiModel(['gemini-2.5-pro', 'gemini-3.8-flash'], 'gemini-3.8-flash')).toBe('gemini-3.8-flash')
  })
  it('prefers the newest version, then Pro over Flash over Lite, stable over preview', () => {
    // A retired 2.5 Pro listed for old accounts must not beat a newer Flash.
    expect(pickGeminiModel(['gemini-2.5-pro', 'gemini-3.8-flash'], 'auto')).toBe('gemini-3.8-flash')
    expect(pickGeminiModel(['gemini-3-pro-preview', 'gemini-3-pro', 'gemini-3-flash'], 'auto')).toBe('gemini-3-pro')
    expect(pickGeminiModel(['gemini-3.5-flash-lite', 'gemini-3.8-flash'])).toBe('gemini-3.8-flash')
    expect(pickGeminiModel([])).toBeNull()
  })
})

describe('Gemini fallback', () => {
  it('tries the next model when the first one is retired', async () => {
    calls.length = 0
    const notes = await extractNotesGemini({
      apiKey: 'k',
      model: 'gemini-3.5-pro',
      lang: getLanguage('ar'),
      transcript: { provider: 'groq', segments: [{ id: 0, start: 0, end: 2, text: 'مرحبا' }] },
      onProgress: () => {}
    })
    expect((calls as { model: string }[]).map((c) => c.model)).toEqual(['gemini-3.5-pro', 'gemini-3.8-flash'])
    expect(notes.modelUsed).toBe('gemini-3.8-flash')
  })
})
