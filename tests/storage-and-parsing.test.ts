import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Library } from '../src/main/storage'
import { parseWhisperCppJson } from '../src/main/transcribe/whispercpp'
import { NOTES_JSON_SCHEMA, NotesSchema, buildSystemPrompt, toLessonItems } from '../src/main/extract'
import { getLanguage } from '../src/shared/languages'

const root = mkdtempSync(join(tmpdir(), 'lib-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('Library', () => {
  const lib = new Library(root)
  it('keeps each language in its own folder', () => {
    const base = { createdAt: '2026-12-12', sourceFileName: 'a.mp3', status: 'ready' as const, vocabulary: [], phrases: [], grammar: [] }
    lib.saveLesson({ ...base, id: 'l1', languageCode: 'ja', title: 'Japanese 1' })
    lib.saveLesson({ ...base, id: 'l2', languageCode: 'fr', title: 'French 1' })
    expect(lib.listLessons('ja').map((l) => l.title)).toEqual(['Japanese 1'])
    expect(lib.listLessons('fr').map((l) => l.title)).toEqual(['French 1'])
    expect(lib.listLessons('zh-TW')).toEqual([])
  })
  it('refuses paths outside the lesson folder', () => {
    expect(() => lib.resolveMedia('ja', 'l1', '../../fr/lessons/l2/lesson.json')).toThrow()
    expect(() => lib.lessonDir('../x', 'l1')).toThrow()
    expect(lib.resolveMedia('ja', 'l1', 'clips/a.mp3')).toContain('clips')
  })
  it('deletes a lesson together with its cards', () => {
    lib.saveCards('ja', [{ lessonId: 'l1' } as never, { lessonId: 'other' } as never])
    lib.deleteLesson('ja', 'l1')
    expect(lib.getLesson('ja', 'l1')).toBeNull()
    expect(lib.getCards('ja')).toHaveLength(1)
  })
})

describe('whisper.cpp output', () => {
  it('converts ms offsets and drops blank markers', () => {
    const out = parseWhisperCppJson({
      result: { language: 'ja' },
      transcription: [
        { offsets: { from: 0, to: 2500 }, text: ' こんにちは' },
        { offsets: { from: 2500, to: 4000 }, text: ' [BLANK_AUDIO]' },
        { offsets: { from: 4000, to: 6000 }, text: ' 元気ですか' }
      ]
    })
    expect(out.language).toBe('ja')
    expect(out.segments).toEqual([
      { id: 0, start: 0, end: 2.5, text: 'こんにちは' },
      { id: 1, start: 4, end: 6, text: '元気ですか' }
    ])
  })
})

describe('note extraction', () => {
  it('validates model output and drops unknown segment ids', () => {
    const notes = NotesSchema.parse({
      title: 'Food',
      summary: 's',
      topics: ['food'],
      vocabulary: [
        { term: 'りんご', reading: 'りんご', partOfSpeech: 'noun', meaning: 'apple', notes: '', segmentIds: [1, 7, 1], examples: [{ sentence: 'りんごを食べました', reading: '', translation: 'I ate an apple.', fromLesson: true, segmentIds: [99] }] }
      ],
      phrases: [],
      grammar: [{ pattern: '〜ました', meaning: 'past polite', explanation: 'e', examples: [] }]
    })
    const items = toLessonItems(notes, new Set([0, 1, 2]))
    expect(items.vocabulary[0].segmentIds).toEqual([1])
    // An example whose ids are all invalid can't have audio.
    expect(items.vocabulary[0].examples[0].fromLesson).toBe(false)
    expect(items.grammar[0].id).toMatch(/^g-/)
  })
  it('writes notes in English for every language', () => {
    const p = buildSystemPrompt(getLanguage('zh-TW'))
    expect(p).toContain('written in English')
    expect(p).toContain('Traditional characters')
  })
  it('uses a closed JSON schema', () => {
    expect(NOTES_JSON_SCHEMA.additionalProperties).toBe(false)
  })
})
