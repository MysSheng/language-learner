import { describe, expect, it, vi } from 'vitest'

const calls: unknown[] = []
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = {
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

const { extractNotesGemini, NOTES_JSON_SCHEMA } = await import('../src/main/extract')
const { getLanguage } = await import('../src/shared/languages')

describe('Gemini notes', () => {
  it('requests JSON with the notes schema and parses the streamed result', async () => {
    const notes = await extractNotesGemini({
      apiKey: 'k',
      model: 'gemini-test',
      lang: getLanguage('so'),
      transcript: { provider: 'groq', segments: [{ id: 0, start: 0, end: 2, text: 'Subax wanaagsan' }] },
      onProgress: () => {}
    })
    expect(notes.title).toBe('T')
    const req = calls[0] as { model: string; config: { responseJsonSchema: unknown; systemInstruction: string } }
    expect(req.model).toBe('gemini-test')
    expect(req.config.responseJsonSchema).toBe(NOTES_JSON_SCHEMA)
    expect(req.config.systemInstruction).toContain('Somali')
  })
})
