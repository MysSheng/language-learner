import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { ProgressEvent } from '../src/shared/types'

// The pipeline runs against real ffmpeg; only the cloud calls are replaced.
vi.mock('../src/main/settings', () => ({
  getSettings: () => ({ transcriptionProvider: 'openai', notesProvider: 'claude', claudeModel: 'claude-opus-5-5', clipPadding: 0.2, autoCreateCards: true }),
  getAnthropicKey: () => 'test',
  getOpenAIKey: () => 'test'
}))
vi.mock('../src/main/transcribe/openai', () => ({
  transcribeOpenAI: async () => ({
    provider: 'openai',
    segments: [
      { id: 0, start: 0.5, end: 3, text: 'Bonjour, aujourd’hui on parle du marché.' },
      { id: 1, start: 3.5, end: 7, text: 'Je voudrais des pommes, s’il vous plaît.' }
    ],
    words: [
      { start: 3.5, end: 3.7, word: 'Je' },
      { start: 3.7, end: 4.2, word: 'voudrais' },
      { start: 4.2, end: 4.4, word: 'des' },
      { start: 4.4, end: 4.9, word: 'pommes,' },
      { start: 4.9, end: 7, word: 's’il vous plaît.' }
    ]
  })
}))
vi.mock('../src/main/extract', async (orig) => ({
  ...(await orig<typeof import('../src/main/extract')>()),
  extractNotes: async () => ({
    title: 'At the market',
    summary: 'Buying fruit politely.',
    topics: ['shopping'],
    vocabulary: [
      { term: 'la pomme', reading: '', partOfSpeech: 'noun (f)', meaning: 'apple', notes: '', segmentIds: [1], examples: [{ sentence: 'Je voudrais des pommes, s’il vous plaît.', reading: '', translation: 'I would like some apples, please.', fromLesson: true, segmentIds: [1] }] }
    ],
    phrases: [{ term: 's’il vous plaît', reading: '', partOfSpeech: '', meaning: 'please (formal)', notes: '', segmentIds: [1], examples: [] }],
    grammar: [{ pattern: 'je voudrais + noun', meaning: 'I would like', explanation: 'Conditional of vouloir for polite requests.', examples: [{ sentence: 'Je voudrais un café.', reading: '', translation: 'I would like a coffee.', fromLesson: false, segmentIds: [] }] }]
  })
}))

const { Library } = await import('../src/main/storage')
const { Pipeline } = await import('../src/main/pipeline')
const { runFfmpeg } = await import('../src/main/ffmpeg')

const root = mkdtempSync(join(tmpdir(), 'pipe-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('lesson pipeline', () => {
  it('imports a recording, writes notes, cuts clips and creates flashcards', async () => {
    const src = join(root, 'lesson.m4a')
    await runFfmpeg(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-c:a', 'aac', src])

    const lib = new Library(join(root, 'library'))
    const events: ProgressEvent[] = []
    const done = new Promise<void>((resolve) => {
      const pipeline = new Pipeline(lib, (e) => {
        events.push(e)
        if (e.status === 'ready' || e.status === 'error') resolve()
      })
      pipeline.importLesson('fr', src, undefined, '2026-12-12')
    })
    await done

    const [summary] = lib.listLessons('fr')
    const lesson = lib.getLesson('fr', summary.id)!
    expect(lesson.error).toBeUndefined()
    expect(lesson.status).toBe('ready')
    expect(lesson.title).toBe('At the market')
    expect(lesson.durationSec).toBeGreaterThan(7.5)

    const word = lesson.vocabulary[0]
    expect(word.clip).toBeDefined()
    // "pommes" is spoken at 4.4–4.9 s, so the clip is tight around it (plus padding).
    expect(word.clip!.start).toBeCloseTo(4.2, 5)
    expect(word.clip!.end).toBeCloseTo(5.1, 5)
    expect(existsSync(lib.resolveMedia('fr', lesson.id, word.clip!.file))).toBe(true)
    expect(word.examples[0].clip).toBeDefined()
    // Generated examples have no audio.
    expect(lesson.grammar[0].examples[0].clip).toBeUndefined()

    expect(lib.getCards('fr')).toHaveLength(2)
    expect(events.map((e) => e.status)).toEqual(expect.arrayContaining(['converting', 'transcribing', 'extracting', 'clipping', 'ready']))
  }, 60_000)
})
