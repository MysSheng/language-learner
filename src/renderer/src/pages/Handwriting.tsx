import { useEffect, useState } from 'react'
import { getLanguage } from '@shared/languages'
import type { Flashcard } from '@shared/types'
import { api } from '../api'
import { HandwritingCanvas } from '../components/HandwritingCanvas'
import { PlayButton } from '../components/PlayButton'

/**
 * Handwriting practice. Character scripts (Chinese, Japanese, Korean) get one grid
 * square per character; alphabetic scripts get ruled lines. Trace the faint model,
 * then hide it and write from memory.
 */
export default function Handwriting({ lang, initialText }: { lang: string; initialText?: string }) {
  const profile = getLanguage(lang)
  const [cards, setCards] = useState<Flashcard[]>([])
  const [text, setText] = useState(initialText ?? '')
  const [showModel, setShowModel] = useState(true)
  const [repeat, setRepeat] = useState(3)

  useEffect(() => {
    api.listCards(lang).then((c) => {
      setCards(c)
      if (!initialText && c.length > 0) setText(c[Math.floor(Math.random() * c.length)].term)
    })
  }, [lang, initialText])

  const card = cards.find((c) => c.term === text)
  const next = () => {
    if (cards.length === 0) return
    let pick = cards[Math.floor(Math.random() * cards.length)]
    if (cards.length > 1) while (pick.term === text) pick = cards[Math.floor(Math.random() * cards.length)]
    setText(pick.term)
  }

  const isGrid = profile.handwriting === 'character-grid'
  const chars = Array.from(text.replace(/\s+/g, ''))

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Handwriting</h1>
          <p className="muted">Trace the faint model with a pen, mouse or finger, then hide it and write from memory.</p>
        </div>
      </header>

      <div className="hw-controls card">
        <label className="field grow">
          <span>Practise</span>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a word or pick one from your deck" style={{ fontFamily: profile.fontFamily }} />
        </label>
        <button onClick={next} disabled={cards.length === 0}>
          Random word from deck
        </button>
        <label className="check">
          <input type="checkbox" checked={showModel} onChange={(e) => setShowModel(e.target.checked)} /> Show model
        </label>
        <label className="field inline">
          <span>Rows</span>
          <select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>

      {card ? (
        <div className="hw-info">
          <PlayButton url={card.termClip ? api.mediaUrl(lang, card.lessonId, card.termClip.file) : undefined} />
          {card.reading ? <span className="reading">{card.reading}</span> : null}
          <span className="meaning">{card.meaning}</span>
        </div>
      ) : null}

      {text.trim() ? (
        <div className="hw-board">
          {Array.from({ length: repeat }).map((_, row) =>
            isGrid ? (
              <div key={row} className="hw-row">
                {chars.map((ch, i) => (
                  <HandwritingCanvas
                    key={`${row}-${i}-${ch}`}
                    width={150}
                    height={150}
                    guide="grid"
                    model={ch}
                    showModel={showModel && row === 0}
                    fontFamily={profile.fontFamily}
                  />
                ))}
              </div>
            ) : (
              <div key={row} className="hw-row">
                <HandwritingCanvas
                  width={820}
                  height={150}
                  guide="lines"
                  model={text}
                  showModel={showModel && row === 0}
                  fontFamily={profile.fontFamily}
                  rtl={profile.rtl}
                />
              </div>
            )
          )}
          {repeat > 1 ? <p className="muted small">The first row shows the model; the rows below are for writing from memory.</p> : null}
        </div>
      ) : (
        <div className="empty">Type something to practise, or process a lesson to build your deck.</div>
      )}
    </div>
  )
}
