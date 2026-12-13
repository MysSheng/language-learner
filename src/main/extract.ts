import Anthropic from '@anthropic-ai/sdk'
import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import type { LanguageProfile } from '@shared/languages'
import type { Example, GrammarPoint, StudyItem, Transcript } from '@shared/types'

const ExampleSchema = z.object({
  sentence: z.string(),
  reading: z.string(),
  translation: z.string(),
  fromLesson: z.boolean(),
  segmentIds: z.array(z.number().int())
})

const ItemSchema = z.object({
  term: z.string(),
  reading: z.string(),
  partOfSpeech: z.string(),
  meaning: z.string(),
  notes: z.string(),
  segmentIds: z.array(z.number().int()),
  examples: z.array(ExampleSchema)
})

const GrammarSchema = z.object({
  pattern: z.string(),
  meaning: z.string(),
  explanation: z.string(),
  examples: z.array(ExampleSchema)
})

export const NotesSchema = z.object({
  title: z.string(),
  summary: z.string(),
  topics: z.array(z.string()),
  vocabulary: z.array(ItemSchema),
  phrases: z.array(ItemSchema),
  grammar: z.array(GrammarSchema)
})
export type ExtractedNotes = z.infer<typeof NotesSchema>

// Hand-written JSON schema for structured outputs (every object closed, every field required).
const exampleJson = {
  type: 'object',
  additionalProperties: false,
  required: ['sentence', 'reading', 'translation', 'fromLesson', 'segmentIds'],
  properties: {
    sentence: { type: 'string', description: 'Example sentence in the target language.' },
    reading: { type: 'string', description: 'Reading / romanization of the sentence, or "" if not needed.' },
    translation: { type: 'string', description: 'Natural English translation.' },
    fromLesson: { type: 'boolean', description: 'true only if this sentence was actually spoken in the lesson.' },
    segmentIds: { type: 'array', items: { type: 'integer' }, description: 'Transcript segment ids where it was spoken; [] if not from the lesson.' }
  }
}
const itemJson = {
  type: 'object',
  additionalProperties: false,
  required: ['term', 'reading', 'partOfSpeech', 'meaning', 'notes', 'segmentIds', 'examples'],
  properties: {
    term: { type: 'string' },
    reading: { type: 'string' },
    partOfSpeech: { type: 'string' },
    meaning: { type: 'string', description: 'Concise English meaning.' },
    notes: { type: 'string', description: 'Usage notes in English: nuance, register, common mistakes, what the tutor said about it.' },
    segmentIds: { type: 'array', items: { type: 'integer' }, description: 'Segments where the tutor clearly pronounces this term (best one first).' },
    examples: { type: 'array', items: exampleJson }
  }
}
const grammarJson = {
  type: 'object',
  additionalProperties: false,
  required: ['pattern', 'meaning', 'explanation', 'examples'],
  properties: {
    pattern: { type: 'string', description: 'The grammar pattern, e.g. "〜てもいい" or "si + imparfait, conditionnel".' },
    meaning: { type: 'string', description: 'One-line English meaning.' },
    explanation: { type: 'string', description: 'Clear English explanation: form, usage, nuance, pitfalls.' },
    examples: { type: 'array', items: exampleJson }
  }
}
export const NOTES_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'summary', 'topics', 'vocabulary', 'phrases', 'grammar'],
  properties: {
    title: { type: 'string', description: 'Short English title for the lesson.' },
    summary: { type: 'string', description: 'English summary of what the lesson covered (3-6 sentences).' },
    topics: { type: 'array', items: { type: 'string' } },
    vocabulary: { type: 'array', items: itemJson },
    phrases: { type: 'array', items: itemJson },
    grammar: { type: 'array', items: grammarJson }
  }
}

export function formatTranscript(t: Transcript): string {
  return t.segments.map((s) => `[${s.id}] (${s.start.toFixed(1)}-${s.end.toFixed(1)}) ${s.text}`).join('\n')
}

export function buildSystemPrompt(lang: LanguageProfile): string {
  return `You turn recordings of one-to-one language tutoring lessons into study notes.

The student is learning ${lang.englishName} (${lang.nativeName}). All notes, meanings, translations and explanations must be written in English, which is the student's base language for studying every language.

You will receive an automatic transcript split into numbered segments with timestamps in seconds. The lesson may mix ${lang.englishName} with explanations in English or other languages, and speech recognition makes mistakes: use context to recover what was actually said and write every ${lang.englishName} term in correct standard spelling.

Pick out what is worth reviewing:
- vocabulary: individual words the tutor taught, corrected or explained, plus words the student clearly struggled with. Skip trivial words the student obviously knows.
- phrases: set expressions, collocations and useful chunks.
- grammar: patterns the tutor explained or corrected.

For each vocabulary item and phrase, set segmentIds to the segments where the term is clearly pronounced in ${lang.englishName}, preferably by the tutor, best one first. These ids are used to cut audio clips for pronunciation practice, so do not list segments where the term is only mentioned in translation.

Give each item 1-2 examples. Prefer sentences actually said in the lesson (fromLesson: true, with their segmentIds, corrected for recognition errors). If none fits, write a natural example yourself (fromLesson: false, segmentIds: []).

${lang.readingLabel ? `Fill "reading" with: ${lang.readingLabel}.` : 'Leave "reading" as "" unless pronunciation is genuinely unclear from spelling.'}
${lang.extractionHints}

Only use segment ids that appear in the transcript. Be thorough but selective: a typical hour-long lesson yields roughly 15-40 vocabulary items, 5-20 phrases and 2-8 grammar points.`
}

let idCounter = 0
function makeId(prefix: string): string {
  idCounter = (idCounter + 1) % 100000
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`
}

/** Drop segment ids that don't exist and convert model output into lesson items. */
export function toLessonItems(notes: ExtractedNotes, validIds: Set<number>) {
  const cleanIds = (ids: number[]) => [...new Set(ids)].filter((id) => validIds.has(id))
  const ex = (e: z.infer<typeof ExampleSchema>): Example => {
    const segmentIds = cleanIds(e.segmentIds)
    return { ...e, segmentIds, fromLesson: e.fromLesson && segmentIds.length > 0 }
  }
  const item = (kind: 'vocab' | 'phrase') => (i: z.infer<typeof ItemSchema>): StudyItem => ({
    id: makeId(kind === 'vocab' ? 'v' : 'p'),
    kind,
    term: i.term,
    reading: i.reading,
    partOfSpeech: i.partOfSpeech,
    meaning: i.meaning,
    notes: i.notes,
    segmentIds: cleanIds(i.segmentIds),
    examples: i.examples.map(ex)
  })
  const grammar = notes.grammar.map(
    (g): GrammarPoint => ({ id: makeId('g'), pattern: g.pattern, meaning: g.meaning, explanation: g.explanation, examples: g.examples.map(ex) })
  )
  return {
    vocabulary: notes.vocabulary.map(item('vocab')),
    phrases: notes.phrases.map(item('phrase')),
    grammar
  }
}

function userPrompt(t: Transcript): string {
  return `Here is the lesson transcript:\n\n<transcript>\n${formatTranscript(t)}\n</transcript>\n\nWrite the study notes.`
}

const NON_TEXT_MODEL = /(image|tts|live|embed|audio|robotics|aqa|imagen|veo|nano|vision|learnlm|gemma)/i

/** Model ids (without "models/") this key can use for text generation. */
export async function listGeminiModels(apiKey: string): Promise<string[]> {
  if (!apiKey) throw new Error('Gemini API key is missing. Add it in Settings.')
  const ai = new GoogleGenAI({ apiKey })
  const out: string[] = []
  for await (const m of await ai.models.list({ config: { pageSize: 1000 } })) {
    const id = (m.name ?? '').replace(/^models\//, '')
    if (!id.startsWith('gemini') || NON_TEXT_MODEL.test(id)) continue
    if (m.supportedActions && !m.supportedActions.includes('generateContent')) continue
    out.push(id)
  }
  return out
}

/**
 * Order the models to try: the preferred one first if this key has it, then the
 * newest version, preferring Pro over Flash over Lite within a version and stable
 * ids over previews. Google keeps some retired models in the list for older
 * accounts, which is why newest-first matters and why callers fall through on 404.
 */
export function rankGeminiModels(available: string[], preferred?: string): string[] {
  const tier = (id: string) => (/-pro/.test(id) ? 3 : /flash/.test(id) && !/lite/.test(id) ? 2 : /lite/.test(id) ? 0 : 1)
  const version = (id: string) => Number(id.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0)
  const stable = (id: string) => (/(preview|exp|latest)/.test(id) ? 0 : 1)
  const ranked = [...available].sort(
    (a, b) => version(b) - version(a) || tier(b) - tier(a) || stable(b) - stable(a) || a.length - b.length
  )
  if (preferred && preferred !== 'auto' && available.includes(preferred)) {
    return [preferred, ...ranked.filter((m) => m !== preferred)]
  }
  return ranked
}

export function pickGeminiModel(available: string[], preferred?: string): string | null {
  return rankGeminiModels(available, preferred)[0] ?? null
}

/** Errors that mean "this model can't be used", so the next model should be tried. */
function isModelUnavailable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /\b404\b|NOT_FOUND|no longer available|not supported for generateContent|not found for API version/i.test(msg)
}

/** Write notes with Google Gemini (AI Studio API key; Google AI Pro includes monthly credits). */
export async function extractNotesGemini(opts: {
  apiKey: string
  model: string
  lang: LanguageProfile
  transcript: Transcript
  onProgress: (msg: string) => void
}): Promise<ExtractedNotes & { modelUsed: string }> {
  if (!opts.apiKey) throw new Error('Gemini API key is missing. Add it in Settings.')
  if (opts.transcript.segments.length === 0) throw new Error('The transcript is empty, so there is nothing to take notes from.')
  const ai = new GoogleGenAI({ apiKey: opts.apiKey })
  opts.onProgress('Checking which Gemini models your key can use…')
  const candidates = rankGeminiModels(await listGeminiModels(opts.apiKey), opts.model).slice(0, 5)
  if (candidates.length === 0) throw new Error('This Gemini API key has no text models available. Check the key in Google AI Studio.')

  let lastError: unknown
  for (const model of candidates) {
    try {
      opts.onProgress(`${model} is reading the lesson and writing notes…`)
      const stream = await ai.models.generateContentStream({
        model,
        contents: userPrompt(opts.transcript),
        config: {
          systemInstruction: buildSystemPrompt(opts.lang),
          responseMimeType: 'application/json',
          responseJsonSchema: NOTES_JSON_SCHEMA,
          maxOutputTokens: 65536
        }
      })
      let text = ''
      let finish: string | undefined
      for await (const chunk of stream) {
        const before = Math.floor(text.length / 2000)
        text += chunk.text ?? ''
        finish = chunk.candidates?.[0]?.finishReason ?? finish
        if (Math.floor(text.length / 2000) !== before) opts.onProgress(`${model} is writing notes… (${Math.round(text.length / 1000)}k characters)`)
      }
      if (finish === 'MAX_TOKENS') throw new Error('The notes were too long and got cut off. Try splitting the recording.')
      if (!text.trim()) throw new Error(`Gemini returned no notes (finish reason: ${finish ?? 'unknown'}).`)
      return { ...NotesSchema.parse(JSON.parse(text)), modelUsed: model }
    } catch (err) {
      if (!isModelUnavailable(err)) throw err
      lastError = err
      opts.onProgress(`${model} is not available for this key, trying another model…`)
    }
  }
  throw lastError
}

export async function extractNotes(opts: {
  apiKey: string
  model: string
  lang: LanguageProfile
  transcript: Transcript
  onProgress: (msg: string) => void
}): Promise<ExtractedNotes> {
  if (!opts.apiKey) throw new Error('Anthropic API key is missing. Add it in Settings.')
  if (opts.transcript.segments.length === 0) throw new Error('The transcript is empty, so there is nothing to take notes from.')

  const client = new Anthropic({ apiKey: opts.apiKey })
  opts.onProgress('Claude is reading the lesson and writing notes…')

  const stream = client.messages.stream({
    model: opts.model,
    max_tokens: 64000,
    system: buildSystemPrompt(opts.lang),
    output_config: { effort: 'high', format: { type: 'json_schema', schema: NOTES_JSON_SCHEMA } },
    messages: [
      {
        role: 'user',
        content: userPrompt(opts.transcript)
      }
    ]
  })

  let chars = 0
  stream.on('text', (delta) => {
    const before = Math.floor(chars / 2000)
    chars += delta.length
    if (Math.floor(chars / 2000) !== before) opts.onProgress(`Claude is writing notes… (${Math.round(chars / 1000)}k characters)`)
  })

  const message = await stream.finalMessage()
  if (message.stop_reason === 'refusal') throw new Error('Claude declined to process this transcript.')
  if (message.stop_reason === 'max_tokens') throw new Error('The notes were too long and got cut off. Try splitting the recording.')
  const text = message.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
  return NotesSchema.parse(JSON.parse(text))
}
