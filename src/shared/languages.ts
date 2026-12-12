/**
 * Language profiles.
 *
 * Every language shares the same pipeline and UI; a profile only describes what
 * differs between languages (speech-recognition code, writing system, whether a
 * reading / romanization line is useful, how the handwriting board is laid out).
 * Notes and explanations are always written in English, the base language.
 *
 * Each language keeps its own data folder (lessons, clips, flashcards), so you
 * can study several languages side by side without mixing anything.
 */

export type HandwritingMode =
  /** One large character per square with a cross grid (Chinese, Japanese, Korean). */
  | 'character-grid'
  /** Ruled lines with a baseline and x-height guide (alphabetic scripts). */
  | 'lined'

export interface LanguageProfile {
  /** Stable id, also used as the data folder name. */
  code: string
  englishName: string
  nativeName: string
  /** ISO-639-1 code passed to Whisper. */
  whisperCode: string
  /** Human label for the reading line, or '' when the script needs none. */
  readingLabel: string
  /** Extra guidance for the note-taking model about this language. */
  extractionHints: string
  handwriting: HandwritingMode
  rtl?: boolean
  /** Font stack used for the target-language text and the handwriting guide. */
  fontFamily?: string
}

export const LANGUAGES: LanguageProfile[] = [
  {
    code: 'ja',
    englishName: 'Japanese',
    nativeName: '日本語',
    whisperCode: 'ja',
    readingLabel: 'Reading (kana)',
    extractionHints:
      'Write terms in standard Japanese orthography (kanji + kana as normally written). Put the full reading in hiragana in "reading". For verbs and adjectives give the dictionary form as the term and mention the form used in the lesson in notes. Mention politeness level (plain / polite / honorific) where it matters.',
    handwriting: 'character-grid',
    fontFamily: '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", serif'
  },
  {
    code: 'zh-TW',
    englishName: 'Chinese (Traditional)',
    nativeName: '中文（繁體）',
    whisperCode: 'zh',
    readingLabel: 'Pinyin',
    extractionHints:
      'Write all Chinese in Traditional characters, even if the transcript shows Simplified. Put Hanyu Pinyin with tone marks in "reading". Mention measure words for nouns in notes.',
    handwriting: 'character-grid',
    fontFamily: '"DFKai-SB", "BiauKai", "Noto Serif TC", serif'
  },
  {
    code: 'zh-CN',
    englishName: 'Chinese (Simplified)',
    nativeName: '中文（简体）',
    whisperCode: 'zh',
    readingLabel: 'Pinyin',
    extractionHints:
      'Write all Chinese in Simplified characters. Put Hanyu Pinyin with tone marks in "reading". Mention measure words for nouns in notes.',
    handwriting: 'character-grid',
    fontFamily: '"KaiTi", "STKaiti", "Noto Serif SC", serif'
  },
  {
    code: 'ko',
    englishName: 'Korean',
    nativeName: '한국어',
    whisperCode: 'ko',
    readingLabel: 'Romanization',
    extractionHints:
      'Write terms in Hangul. Put Revised Romanization in "reading". Give verbs and adjectives in dictionary form (-다) and mention the speech level used in the lesson.',
    handwriting: 'character-grid',
    fontFamily: '"Batang", "Malgun Gothic", "Noto Serif KR", serif'
  },
  {
    code: 'es',
    englishName: 'Spanish',
    nativeName: 'Español',
    whisperCode: 'es',
    readingLabel: '',
    extractionHints:
      'Give nouns with their article (el/la). Give verbs in the infinitive and mention irregular forms heard in the lesson.',
    handwriting: 'lined'
  },
  {
    code: 'fr',
    englishName: 'French',
    nativeName: 'Français',
    whisperCode: 'fr',
    readingLabel: 'IPA',
    extractionHints:
      'Give nouns with their article (le/la/l\') so gender is clear. Give verbs in the infinitive. Put a simple IPA transcription in "reading" for words whose pronunciation is not obvious from spelling.',
    handwriting: 'lined'
  },
  {
    code: 'de',
    englishName: 'German',
    nativeName: 'Deutsch',
    whisperCode: 'de',
    readingLabel: '',
    extractionHints:
      'Give nouns with der/die/das and the plural form in notes. Give verbs in the infinitive and mention separable prefixes and case government.',
    handwriting: 'lined'
  },
  {
    code: 'it',
    englishName: 'Italian',
    nativeName: 'Italiano',
    whisperCode: 'it',
    readingLabel: '',
    extractionHints: 'Give nouns with their article. Give verbs in the infinitive.',
    handwriting: 'lined'
  },
  {
    code: 'pt',
    englishName: 'Portuguese',
    nativeName: 'Português',
    whisperCode: 'pt',
    readingLabel: '',
    extractionHints:
      'Give nouns with their article. Give verbs in the infinitive. Note Brazilian vs European differences when the tutor mentions them.',
    handwriting: 'lined'
  },
  {
    code: 'ru',
    englishName: 'Russian',
    nativeName: 'Русский',
    whisperCode: 'ru',
    readingLabel: 'Stress / transliteration',
    extractionHints:
      'Write terms in Cyrillic. In "reading" mark the stressed vowel and give a Latin transliteration. Give verbs as aspect pairs where relevant.',
    handwriting: 'lined'
  },
  {
    code: 'so',
    englishName: 'Somali',
    nativeName: 'Soomaali',
    whisperCode: 'so',
    readingLabel: '',
    extractionHints:
      'Use standard Somali Latin orthography (double vowels for long vowels, x for the voiceless pharyngeal, c for the voiced pharyngeal, q, dh, kh). Speech recognition for Somali is weak, so rely heavily on context and on the tutor\'s explanations to restore the correct words. Give nouns with their gender and plural form in notes when the tutor mentions them, and verbs in the imperative (dictionary) form.',
    handwriting: 'lined'
  },
  {
    code: 'vi',
    englishName: 'Vietnamese',
    nativeName: 'Tiếng Việt',
    whisperCode: 'vi',
    readingLabel: '',
    extractionHints: 'Always keep the full tone diacritics.',
    handwriting: 'lined'
  },
  {
    code: 'th',
    englishName: 'Thai',
    nativeName: 'ไทย',
    whisperCode: 'th',
    readingLabel: 'Romanization',
    extractionHints: 'Write terms in Thai script and give a romanization with tone marks in "reading".',
    handwriting: 'lined'
  },
  {
    code: 'ar',
    englishName: 'Arabic',
    nativeName: 'العربية',
    whisperCode: 'ar',
    readingLabel: 'Transliteration',
    extractionHints:
      'Write terms in Arabic script with the vowel marks that a learner needs. Give a transliteration in "reading". Say whether a term is MSA or dialect when the tutor indicates it.',
    handwriting: 'lined',
    rtl: true
  },
  {
    code: 'en',
    englishName: 'English',
    nativeName: 'English',
    whisperCode: 'en',
    readingLabel: 'IPA',
    extractionHints: 'Put an IPA transcription in "reading" for words whose pronunciation is not obvious.',
    handwriting: 'lined'
  }
]

export function getLanguage(code: string): LanguageProfile {
  const found = LANGUAGES.find((l) => l.code === code)
  if (found) return found
  // Unknown codes still work with generic defaults.
  return {
    code,
    englishName: code,
    nativeName: code,
    whisperCode: code.split('-')[0],
    readingLabel: '',
    extractionHints: '',
    handwriting: 'lined'
  }
}
