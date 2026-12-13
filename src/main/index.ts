import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron'
import { createReadStream, statSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { DownloadProgress, PipelineStep, ReviewRating, SettingsUpdate } from '@shared/types'
import { downloadWhisperBinary, downloadWhisperModel } from './downloads'
import { listGeminiModels } from './extract'
import { Pipeline } from './pipeline'
import { dataDir, getGeminiKey, getSettings, updateSettings } from './settings'
import { addLessonCards, dueQueue, preview, review } from './srs'
import { Library } from './storage'

protocol.registerSchemesAsPrivileged([
  { scheme: 'lesson-media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }
])

let win: BrowserWindow | null = null
const lib = new Library(dataDir())
const pipeline = new Pipeline(lib, (e) => win?.webContents.send('progress', e))
const sendDownload = (p: DownloadProgress) => win?.webContents.send('download-progress', p)

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Lesson Learner',
    backgroundColor: '#f7f6f3',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

/** Serve lesson audio with HTTP range support so <audio> can seek. */
function registerMediaProtocol(): void {
  protocol.handle('lesson-media', (request) => {
    try {
      const url = new URL(request.url)
      const [lang, lessonId, ...rest] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
      const file = lib.resolveMedia(lang, lessonId, rest.join('/'))
      const size = statSync(file).size
      const type = file.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream'
      const range = request.headers.get('range')
      const m = range?.match(/bytes=(\d*)-(\d*)/)
      if (m) {
        const start = m[1] ? Number(m[1]) : 0
        const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
        return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
          status: 206,
          headers: {
            'Content-Type': type,
            'Content-Length': String(end - start + 1),
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Accept-Ranges': 'bytes'
          }
        })
      }
      return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
        headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

function registerIpc(): void {
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:update', (_e, update: SettingsUpdate) => updateSettings(update))

  ipcMain.handle('lessons:list', (_e, lang: string) => lib.listLessons(lang))
  ipcMain.handle('lessons:get', (_e, lang: string, id: string) => lib.getLesson(lang, id))
  ipcMain.handle('lessons:pick', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Choose lesson recordings',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Audio / video', extensions: ['mp3', 'm4a', 'wav', 'aac', 'ogg', 'opus', 'flac', 'wma', 'webm', 'mp4', 'mov', 'mkv'] },
        { name: 'All files', extensions: ['*'] }
      ]
    })
    return r.canceled ? [] : r.filePaths
  })
  ipcMain.handle('lessons:import', (_e, lang: string, path: string, title?: string, date?: string) =>
    pipeline.importLesson(lang, path, title, date)
  )
  ipcMain.handle('lessons:reprocess', (_e, lang: string, id: string, from: PipelineStep) => pipeline.enqueue(lang, id, from))
  ipcMain.handle('lessons:delete', (_e, lang: string, id: string) => lib.deleteLesson(lang, id))
  ipcMain.handle('lessons:rename', (_e, lang: string, id: string, title: string) => {
    const l = lib.getLesson(lang, id)
    if (l) lib.saveLesson({ ...l, title, autoTitle: false })
  })

  ipcMain.handle('cards:due', (_e, lang: string) => dueQueue(lib.getCards(lang), getSettings().dailyNewCardLimit))
  ipcMain.handle('cards:list', (_e, lang: string) => lib.getCards(lang))
  ipcMain.handle('cards:preview', (_e, lang: string, id: string) => {
    const card = lib.getCards(lang).find((c) => c.id === id)
    return card ? preview(card) : []
  })
  ipcMain.handle('cards:review', (_e, lang: string, id: string, rating: ReviewRating) => {
    const cards = lib.getCards(lang)
    const i = cards.findIndex((c) => c.id === id)
    if (i < 0) throw new Error('Card not found')
    cards[i] = review(cards[i], rating)
    lib.saveCards(lang, cards)
    return cards[i]
  })
  ipcMain.handle('cards:createForLesson', (_e, lang: string, lessonId: string) => {
    const lesson = lib.getLesson(lang, lessonId)
    if (!lesson) return 0
    const { cards, added } = addLessonCards(lib.getCards(lang), lesson)
    lib.saveCards(lang, cards)
    return added
  })

  ipcMain.handle('tools:whisperBinary', async () => {
    const exe = await downloadWhisperBinary(sendDownload)
    updateSettings({ whisperCppPath: exe })
    return exe
  })
  ipcMain.handle('tools:whisperModel', async (_e, size: string) => {
    const model = await downloadWhisperModel(size, sendDownload)
    updateSettings({ whisperModelPath: model })
    return model
  })
  ipcMain.handle('tools:openDataFolder', () => shell.openPath(dataDir()))
  ipcMain.handle('gemini:models', () => listGeminiModels(getGeminiKey()))
}

/** Lessons that were mid-way through processing when the app closed can be retried. */
function markInterruptedLessons(): void {
  for (const lang of getSettings().activeLanguages) {
    for (const summary of lib.listLessons(lang)) {
      if (summary.status === 'ready' || summary.status === 'error') continue
      const lesson = lib.getLesson(lang, summary.id)
      if (lesson) lib.saveLesson({ ...lesson, status: 'error', progress: 'Failed', error: 'Processing was interrupted when the app closed. Click Retry.' })
    }
  }
}

app.whenReady().then(() => {
  markInterruptedLessons()
  registerMediaProtocol()
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
