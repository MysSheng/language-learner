import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { getLanguage } from '@shared/languages'
import type { Example, Lesson, LessonStatus, PipelineStep, ProgressEvent, StudyItem } from '@shared/types'
import { planSentenceClip, planTermClip } from './clips'
import { extractNotes, extractNotesGemini, toLessonItems } from './extract'
import { cutClip, probeDuration, toPlaybackMp3 } from './ffmpeg'
import { getAnthropicKey, getGeminiKey, getGroqKey, getOpenAIKey, getSettings, updateSettings } from './settings'
import { addLessonCards } from './srs'
import type { Library } from './storage'
import { transcribeOpenAI } from './transcribe/openai'
import { transcribeWhisperCpp } from './transcribe/whispercpp'

const STEPS: PipelineStep[] = ['convert', 'transcribe', 'extract', 'clip']

export class Pipeline {
  private queue: Promise<void> = Promise.resolve()

  constructor(
    private lib: Library,
    private emit: (e: ProgressEvent) => void
  ) {}

  /** Create a lesson from an audio/video file and queue it for processing. */
  importLesson(lang: string, sourcePath: string, title?: string, lessonDate?: string): string {
    const id = this.lib.newLessonId()
    const dir = this.lib.lessonDir(lang, id)
    mkdirSync(dir, { recursive: true })
    const original = 'original' + extname(sourcePath).toLowerCase()
    copyFileSync(sourcePath, join(dir, original))
    const lesson: Lesson = {
      id,
      languageCode: lang,
      title: title || basename(sourcePath, extname(sourcePath)),
      autoTitle: !title,
      createdAt: new Date().toISOString(),
      lessonDate,
      sourceFileName: original,
      status: 'queued',
      progress: 'Waiting…',
      vocabulary: [],
      phrases: [],
      grammar: []
    }
    this.lib.saveLesson(lesson)
    this.enqueue(lang, id, 'convert')
    return id
  }

  enqueue(lang: string, lessonId: string, from: PipelineStep): void {
    const lesson = this.lib.getLesson(lang, lessonId)
    if (lesson) this.update(lesson, 'queued', 'Waiting…', { error: undefined })
    this.queue = this.queue.then(() => this.run(lang, lessonId, from)).catch(() => undefined)
  }

  private update(lesson: Lesson, status: LessonStatus, message: string, patch: Partial<Lesson> = {}): void {
    Object.assign(lesson, patch, { status, progress: message })
    this.lib.saveLesson(lesson)
    this.emit({ lessonId: lesson.id, languageCode: lesson.languageCode, status, message })
  }

  private async run(lang: string, lessonId: string, from: PipelineStep): Promise<void> {
    const lesson = this.lib.getLesson(lang, lessonId)
    if (!lesson) return
    const settings = getSettings()
    const profile = getLanguage(lang)
    const dir = this.lib.lessonDir(lang, lessonId)
    const workDir = join(dir, 'work')
    mkdirSync(workDir, { recursive: true })
    const steps = STEPS.slice(STEPS.indexOf(from))

    try {
      if (steps.includes('convert') || !lesson.audioFile) {
        this.update(lesson, 'converting', 'Preparing audio…')
        await toPlaybackMp3(join(dir, lesson.sourceFileName), join(dir, 'audio.mp3'))
        const durationSec = await probeDuration(join(dir, 'audio.mp3'))
        this.update(lesson, 'converting', 'Audio ready', { audioFile: 'audio.mp3', durationSec })
      }
      const audio = join(dir, lesson.audioFile!)

      if (steps.includes('transcribe') || !lesson.transcript) {
        this.update(lesson, 'transcribing', 'Transcribing…')
        const onProgress = (m: string) => this.update(lesson, 'transcribing', m)
        const prompt = `A ${profile.englishName} lesson with a tutor.`
        const transcript =
          settings.transcriptionProvider === 'whisper.cpp'
            ? await transcribeWhisperCpp({
                audioFile: audio,
                workDir,
                binaryPath: settings.whisperCppPath,
                modelPath: settings.whisperModelPath,
                prompt,
                onProgress
              })
            : await transcribeOpenAI({
                provider: settings.transcriptionProvider,
                audioFile: audio,
                durationSec: lesson.durationSec ?? (await probeDuration(audio)),
                workDir,
                apiKey: settings.transcriptionProvider === 'groq' ? getGroqKey() : getOpenAIKey(),
                prompt,
                onProgress
              })
        this.update(lesson, 'transcribing', `Transcript ready (${transcript.segments.length} segments)`, { transcript })
      }

      if (steps.includes('extract') || (lesson.vocabulary.length === 0 && lesson.phrases.length === 0)) {
        this.update(lesson, 'extracting', 'Taking notes…')
        const onProgress = (m: string) => this.update(lesson, 'extracting', m)
        const notes =
          settings.notesProvider === 'gemini'
            ? await extractNotesGemini({ apiKey: getGeminiKey(), model: settings.geminiModel, lang: profile, transcript: lesson.transcript!, onProgress }).then((n) => {
                // Remember a working model when the saved one isn't available any more.
                if (settings.geminiModel !== 'auto' && n.modelUsed !== settings.geminiModel) updateSettings({ geminiModel: n.modelUsed })
                return n
              })
            : await extractNotes({ apiKey: getAnthropicKey(), model: settings.claudeModel, lang: profile, transcript: lesson.transcript!, onProgress })
        const items = toLessonItems(notes, new Set(lesson.transcript!.segments.map((s) => s.id)))
        this.update(lesson, 'extracting', 'Notes ready', {
          ...items,
          summary: notes.summary,
          topics: notes.topics,
          title: lesson.autoTitle && notes.title ? notes.title : lesson.title
        })
      }

      this.update(lesson, 'clipping', 'Cutting audio clips…')
      await this.cutAllClips(lesson, audio, settings.clipPadding)

      if (settings.autoCreateCards) {
        const { cards, added } = addLessonCards(this.lib.getCards(lang), lesson)
        if (added > 0) this.lib.saveCards(lang, cards)
      }

      rmSync(workDir, { recursive: true, force: true })
      this.update(lesson, 'ready', 'Ready', { error: undefined })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.update(lesson, 'error', 'Failed', { error: message })
    }
  }

  private async cutAllClips(lesson: Lesson, audio: string, padding: number): Promise<void> {
    const t = lesson.transcript!
    const clipsDir = this.lib.clipsDir(lesson.languageCode, lesson.id)
    rmSync(clipsDir, { recursive: true, force: true })
    mkdirSync(clipsDir, { recursive: true })

    const jobs: { name: string; range: { start: number; end: number }; assign: (file: string) => void }[] = []
    const addExamples = (owner: string, examples: Example[]) =>
      examples.forEach((ex, i) => {
        ex.clip = undefined
        if (!ex.fromLesson) return
        const range = planSentenceClip(ex.sentence, ex.segmentIds, t, padding, lesson.durationSec)
        if (range) jobs.push({ name: `${owner}-ex${i}`, range, assign: (file) => (ex.clip = { file, ...range }) })
      })
    const addItem = (item: StudyItem) => {
      item.clip = undefined
      const range = planTermClip(item.term, item.segmentIds, t, padding, lesson.durationSec)
      if (range) jobs.push({ name: item.id, range, assign: (file) => (item.clip = { file, ...range }) })
      addExamples(item.id, item.examples)
    }
    lesson.vocabulary.forEach(addItem)
    lesson.phrases.forEach(addItem)
    lesson.grammar.forEach((g) => addExamples(g.id, g.examples))

    let done = 0
    for (const job of jobs) {
      await cutClip(audio, join(clipsDir, `${job.name}.mp3`), job.range.start, job.range.end)
      job.assign(`clips/${job.name}.mp3`)
      done++
      if (done % 5 === 0 || done === jobs.length) this.update(lesson, 'clipping', `Cutting audio clips… ${done}/${jobs.length}`)
    }
  }
}
