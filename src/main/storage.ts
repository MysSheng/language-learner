import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Flashcard, Lesson, LessonSummary } from '@shared/types'

/**
 * File-based library, one folder per language:
 *
 *   <root>/<lang>/lessons/<lessonId>/lesson.json
 *   <root>/<lang>/lessons/<lessonId>/audio.mp3
 *   <root>/<lang>/lessons/<lessonId>/clips/*.mp3
 *   <root>/<lang>/cards.json
 *
 * Plain JSON + audio files keep the data easy to back up (e.g. copy the folder
 * to OneDrive) and avoid native database modules on Windows.
 */
export class Library {
  constructor(private root: string) {}

  private safeSegment(s: string): string {
    if (!/^[A-Za-z0-9_-]+$/.test(s)) throw new Error(`Invalid id: ${s}`)
    return s
  }

  langDir(lang: string): string {
    const dir = join(this.root, this.safeSegment(lang))
    mkdirSync(join(dir, 'lessons'), { recursive: true })
    return dir
  }

  lessonDir(lang: string, lessonId: string): string {
    return join(this.langDir(lang), 'lessons', this.safeSegment(lessonId))
  }

  clipsDir(lang: string, lessonId: string): string {
    const dir = join(this.lessonDir(lang, lessonId), 'clips')
    mkdirSync(dir, { recursive: true })
    return dir
  }

  /** Resolve a media file inside a lesson folder, refusing anything outside it. */
  resolveMedia(lang: string, lessonId: string, file: string): string {
    const base = resolve(this.lessonDir(lang, lessonId))
    const full = resolve(base, file)
    if (!full.startsWith(base + sep)) throw new Error('Path outside lesson folder')
    return full
  }

  newLessonId(): string {
    const d = new Date()
    const stamp = d.toISOString().slice(0, 10).replace(/-/g, '')
    return `${stamp}-${randomUUID().slice(0, 8)}`
  }

  saveLesson(lesson: Lesson): void {
    const dir = this.lessonDir(lesson.languageCode, lesson.id)
    mkdirSync(dir, { recursive: true })
    atomicWrite(join(dir, 'lesson.json'), JSON.stringify(lesson, null, 2))
  }

  getLesson(lang: string, lessonId: string): Lesson | null {
    const file = join(this.lessonDir(lang, lessonId), 'lesson.json')
    if (!existsSync(file)) return null
    return JSON.parse(readFileSync(file, 'utf8')) as Lesson
  }

  listLessons(lang: string): LessonSummary[] {
    const dir = join(this.langDir(lang), 'lessons')
    const out: LessonSummary[] = []
    for (const id of readdirSync(dir)) {
      try {
        const l = this.getLesson(lang, id)
        if (!l) continue
        out.push({
          id: l.id,
          languageCode: l.languageCode,
          title: l.title,
          createdAt: l.createdAt,
          lessonDate: l.lessonDate,
          status: l.status,
          progress: l.progress,
          error: l.error,
          durationSec: l.durationSec,
          vocabCount: l.vocabulary.length,
          phraseCount: l.phrases.length,
          grammarCount: l.grammar.length
        })
      } catch {
        // skip unreadable lesson folders
      }
    }
    return out.sort((a, b) => (b.lessonDate ?? b.createdAt).localeCompare(a.lessonDate ?? a.createdAt))
  }

  deleteLesson(lang: string, lessonId: string): void {
    rmSync(this.lessonDir(lang, lessonId), { recursive: true, force: true })
    this.saveCards(
      lang,
      this.getCards(lang).filter((c) => c.lessonId !== lessonId)
    )
  }

  getCards(lang: string): Flashcard[] {
    const file = join(this.langDir(lang), 'cards.json')
    if (!existsSync(file)) return []
    return JSON.parse(readFileSync(file, 'utf8')) as Flashcard[]
  }

  saveCards(lang: string, cards: Flashcard[]): void {
    atomicWrite(join(this.langDir(lang), 'cards.json'), JSON.stringify(cards, null, 2))
  }
}

function atomicWrite(file: string, content: string): void {
  const tmp = file + '.tmp'
  writeFileSync(tmp, content, 'utf8')
  renameSync(tmp, file)
}
