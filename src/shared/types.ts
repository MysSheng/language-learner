// Data model shared by the main process and the UI.

export interface TranscriptSegment {
  id: number
  /** seconds */
  start: number
  end: number
  text: string
}

export interface TranscriptWord {
  start: number
  end: number
  word: string
}

export interface Transcript {
  provider: 'openai' | 'groq' | 'whisper.cpp'
  language?: string
  segments: TranscriptSegment[]
  /** Word-level timings, when the provider gives them. Used to tighten term clips. */
  words?: TranscriptWord[]
}

/** A piece of audio cut out of the lesson recording. */
export interface AudioClip {
  /** Path relative to the lesson folder, e.g. "clips/v-123.mp3". */
  file: string
  start: number
  end: number
}

export interface Example {
  sentence: string
  reading: string
  translation: string
  /** True when the sentence was actually said in the lesson (and therefore has audio). */
  fromLesson: boolean
  segmentIds: number[]
  clip?: AudioClip
}

export interface StudyItem {
  id: string
  kind: 'vocab' | 'phrase'
  term: string
  reading: string
  partOfSpeech: string
  meaning: string
  notes: string
  /** Segments in which the term itself is clearly pronounced. */
  segmentIds: number[]
  clip?: AudioClip
  examples: Example[]
}

export interface GrammarPoint {
  id: string
  pattern: string
  meaning: string
  explanation: string
  examples: Example[]
}

export type LessonStatus =
  | 'queued'
  | 'converting'
  | 'transcribing'
  | 'extracting'
  | 'clipping'
  | 'ready'
  | 'error'

export type PipelineStep = 'convert' | 'transcribe' | 'extract' | 'clip'

export interface Lesson {
  id: string
  languageCode: string
  title: string
  /** True while the title is still the file name, so the generated title may replace it. */
  autoTitle?: boolean
  createdAt: string
  lessonDate?: string
  sourceFileName: string
  /** Normalised lesson audio inside the lesson folder. */
  audioFile?: string
  durationSec?: number
  status: LessonStatus
  progress?: string
  error?: string
  transcript?: Transcript
  summary?: string
  topics?: string[]
  vocabulary: StudyItem[]
  phrases: StudyItem[]
  grammar: GrammarPoint[]
}

export type LessonSummary = Pick<
  Lesson,
  'id' | 'languageCode' | 'title' | 'createdAt' | 'lessonDate' | 'status' | 'progress' | 'error' | 'durationSec'
> & { vocabCount: number; phraseCount: number; grammarCount: number }

/** Serializable FSRS card state (dates as ISO strings). */
export interface FsrsState {
  due: string
  stability: number
  difficulty: number
  elapsed_days: number
  scheduled_days: number
  learning_steps: number
  reps: number
  lapses: number
  state: number
  last_review?: string
}

export interface Flashcard {
  id: string
  languageCode: string
  lessonId: string
  itemId: string
  kind: 'vocab' | 'phrase'
  /** Snapshot of the item so the card survives later edits of the lesson. */
  term: string
  reading: string
  meaning: string
  notes: string
  example?: Pick<Example, 'sentence' | 'translation' | 'reading'> & { clip?: AudioClip }
  termClip?: AudioClip
  fsrs: FsrsState
  suspended?: boolean
  createdAt: string
}

export type ReviewRating = 1 | 2 | 3 | 4 // Again, Hard, Good, Easy

export interface ReviewPreview {
  rating: ReviewRating
  /** Human readable interval like "10m" or "4d". */
  interval: string
}

export type TranscriptionProvider = 'openai' | 'groq' | 'whisper.cpp'

export interface Settings {
  activeLanguages: string[]
  currentLanguage: string
  transcriptionProvider: TranscriptionProvider
  /** Path to whisper-cli.exe for local transcription. */
  whisperCppPath: string
  /** Path to a ggml model file for local transcription. */
  whisperModelPath: string
  notesProvider: 'claude' | 'gemini'
  claudeModel: string
  geminiModel: string
  /** Seconds of padding added around each clip. */
  clipPadding: number
  autoCreateCards: boolean
  dailyNewCardLimit: number
  hasAnthropicKey: boolean
  hasOpenAIKey: boolean
  hasGroqKey: boolean
  hasGeminiKey: boolean
  dataDir: string
}

export interface SettingsUpdate extends Partial<Omit<Settings, 'hasAnthropicKey' | 'hasOpenAIKey' | 'hasGroqKey' | 'hasGeminiKey' | 'dataDir'>> {
  anthropicApiKey?: string
  openaiApiKey?: string
  groqApiKey?: string
  geminiApiKey?: string
}

export interface ProgressEvent {
  lessonId: string
  languageCode: string
  status: LessonStatus
  message: string
}

export interface DownloadProgress {
  id: string
  received: number
  total: number
  done?: boolean
  error?: string
}

/** API exposed to the UI by the preload script as window.api */
export interface Api {
  getSettings(): Promise<Settings>
  updateSettings(update: SettingsUpdate): Promise<Settings>

  listLessons(lang: string): Promise<LessonSummary[]>
  getLesson(lang: string, lessonId: string): Promise<Lesson | null>
  pickAudioFiles(): Promise<string[]>
  importLesson(lang: string, filePath: string, title?: string, lessonDate?: string): Promise<string>
  reprocessLesson(lang: string, lessonId: string, from: PipelineStep): Promise<void>
  deleteLesson(lang: string, lessonId: string): Promise<void>
  renameLesson(lang: string, lessonId: string, title: string): Promise<void>
  mediaUrl(lang: string, lessonId: string, file: string): string

  listDueCards(lang: string): Promise<{ due: Flashcard[]; newCount: number; reviewCount: number; total: number }>
  previewReview(lang: string, cardId: string): Promise<ReviewPreview[]>
  reviewCard(lang: string, cardId: string, rating: ReviewRating): Promise<Flashcard>
  listCards(lang: string): Promise<Flashcard[]>
  createCardsForLesson(lang: string, lessonId: string): Promise<number>

  downloadWhisperBinary(): Promise<string>
  downloadWhisperModel(size: string): Promise<string>
  openDataFolder(): Promise<void>
  listGeminiModels(): Promise<string[]>

  onProgress(cb: (e: ProgressEvent) => void): () => void
  onDownloadProgress(cb: (e: DownloadProgress) => void): () => void
}
