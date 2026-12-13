import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api, DownloadProgress, ProgressEvent } from '@shared/types'

const api: Api = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (u) => ipcRenderer.invoke('settings:update', u),

  listLessons: (lang) => ipcRenderer.invoke('lessons:list', lang),
  getLesson: (lang, id) => ipcRenderer.invoke('lessons:get', lang, id),
  pickAudioFiles: () => ipcRenderer.invoke('lessons:pick'),
  importLesson: (lang, path, title, date) => ipcRenderer.invoke('lessons:import', lang, path, title, date),
  reprocessLesson: (lang, id, from) => ipcRenderer.invoke('lessons:reprocess', lang, id, from),
  deleteLesson: (lang, id) => ipcRenderer.invoke('lessons:delete', lang, id),
  renameLesson: (lang, id, title) => ipcRenderer.invoke('lessons:rename', lang, id, title),
  mediaUrl: (lang, id, file) =>
    `lesson-media://media/${encodeURIComponent(lang)}/${encodeURIComponent(id)}/${file
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`,

  listDueCards: (lang) => ipcRenderer.invoke('cards:due', lang),
  previewReview: (lang, id) => ipcRenderer.invoke('cards:preview', lang, id),
  reviewCard: (lang, id, rating) => ipcRenderer.invoke('cards:review', lang, id, rating),
  listCards: (lang) => ipcRenderer.invoke('cards:list', lang),
  createCardsForLesson: (lang, id) => ipcRenderer.invoke('cards:createForLesson', lang, id),

  downloadWhisperBinary: () => ipcRenderer.invoke('tools:whisperBinary'),
  downloadWhisperModel: (size) => ipcRenderer.invoke('tools:whisperModel', size),
  openDataFolder: () => ipcRenderer.invoke('tools:openDataFolder'),
  listGeminiModels: () => ipcRenderer.invoke('gemini:models'),

  onProgress: (cb) => {
    const h = (_e: IpcRendererEvent, p: ProgressEvent) => cb(p)
    ipcRenderer.on('progress', h)
    return () => ipcRenderer.removeListener('progress', h)
  },
  onDownloadProgress: (cb) => {
    const h = (_e: IpcRendererEvent, p: DownloadProgress) => cb(p)
    ipcRenderer.on('download-progress', h)
    return () => ipcRenderer.removeListener('download-progress', h)
  }
}

contextBridge.exposeInMainWorld('api', api)
