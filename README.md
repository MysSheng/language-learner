# Lesson Learner

把語言家教課的錄音變成可以複習的課堂筆記：自動逐字稿、重點單字／片語／文法（英文筆記）、從上課錄音裁下來的發音片段、間隔複習閃卡，以及手寫練習板。

Turn recordings of your language tutoring lessons into study notes, audio clips of the tutor's pronunciation, spaced-repetition flashcards, and handwriting practice. Windows desktop app.

![Lesson notes](docs/screenshots/2-notes.png)

## 功能

| | |
|---|---|
| **匯入錄音** | MP3、M4A、WAV、AAC、OGG、FLAC、WMA，或 MP4 等影片檔（只取音軌）。 |
| **語音轉文字** | 三選一：Groq Whisper large-v3（雲端，免費額度，推薦）、OpenAI Whisper（雲端，付費）或 whisper.cpp（在你電腦上跑，免費，音檔不離開電腦）。 |
| **AI 整理筆記** | Gemini 或 Claude 讀逐字稿，挑出單字、片語、文法，附英文解釋、讀音（假名／拼音／羅馬拼音）和例句；會修正語音辨識的錯字。 |
| **自動裁切音頻** | 每個單字、片語、上課中出現過的例句，都從原始錄音裁成獨立 MP3，可一鍵播放。 |
| **逐字稿** | 點任一句就跳到錄音的那個位置播放。 |
| **閃卡（FSRS）** | 每課的單字和片語自動變成閃卡，正面播放老師的發音，用 FSRS 演算法排程複習。快捷鍵：空白鍵翻面，1–4 評分。 |
| **手寫練習** | 中日韓文字是田字格（一格一字），拼音文字是四線格；第一行描紅，下面幾行默寫；支援 Windows 手寫筆的壓力感應。 |
| **多語言** | 日文、中文（繁／簡）、韓文、西、法、德、義、葡、俄、索馬利亞、越、泰、阿拉伯文、英文。每個語言的課程、音檔和閃卡各自獨立存放；筆記一律用英文寫。 |

| 閃卡 | 手寫練習 |
|---|---|
| ![Flashcards](docs/screenshots/4-flashcard.png) | ![Handwriting](docs/screenshots/5-handwriting.png) |

## 安裝（Windows）

1. 到 GitHub 這個 repo 的 **Actions** 分頁，點最新一次成功的 **Build**，下載 `LessonLearner-Windows-Setup`，解壓縮後執行 `LessonLearner-Setup-x.y.z.exe`。
   （之後打上 `v0.1.0` 這類 tag 時，安裝檔也會附在 **Releases** 裡。）
2. 安裝檔目前沒有程式碼簽章，Windows SmartScreen 可能會跳出警告：按「其他資訊」→「仍要執行」。

## 第一次設定

打開 **Settings**：

1. **勾選你在學的語言。**
2. **整理筆記的 AI**，擇一（金鑰用 Windows 內建的加密存在你的電腦上）：
   - **Google Gemini（預設）**：到 <https://aistudio.google.com> 按 Get API key。有 Google AI Pro 方案的話，每月附 US$10 的 Google Cloud 額度可用在 Gemini API（在 AI Studio 領取；Cloud 帳單需先預付 US$5）。
   - **Anthropic Claude**：到 <https://console.anthropic.com> 建立金鑰並預付儲值。
3. **語音轉文字**，擇一：
   - **Groq（推薦，免費）**：到 <https://console.groq.com> 註冊，在 API Keys 建立金鑰貼上。
   - **OpenAI Whisper**：填 OpenAI API key（<https://platform.openai.com/api-keys>），每小時錄音約 US$0.36。
   - **whisper.cpp（本機）**：按「Download whisper.cpp」，再選一個模型按「Download model」（建議 small 或 medium）。

然後回到 **Lessons**，按 **Import recording** 選擇錄音檔就會開始處理。

### 大概的費用

- 整理筆記，一堂一小時的課：Gemini Pro 約 US$0.1–0.2（Google AI Pro 的每月 US$10 額度足夠）；Claude Opus 5.5 約 US$0.3–0.5、Sonnet 5.5 約 US$0.15–0.25、Haiku 5.5 約 US$0.01–0.02（在設定中切換）。
- 語音轉文字：Groq 免費額度、OpenAI 約 US$0.36／小時、whisper.cpp 免費。
- 註：Whisper 對索馬利亞文的辨識準確度偏低，Claude 會依上下文修正，但效果會比主流語言差。

## 資料存放位置

`%APPDATA%\Lesson Learner\library\<語言>\`

```
library/
  ja/
    cards.json                 # 這個語言的閃卡與複習紀錄
    lessons/<lessonId>/
      lesson.json              # 逐字稿 + 筆記
      original.m4a             # 匯入的原始檔
      audio.mp3                # 播放用
      clips/*.mp3              # 裁好的單字、例句音檔
  fr/
    ...
```

都是一般的 JSON 和 MP3，可以直接備份整個資料夾（Settings → Open data folder）。

## 開發

需要 Node.js 22。

```bash
npm install
npm run dev          # 開發模式（熱更新）
npm test             # 單元測試 + 處理流程整合測試（用真的 ffmpeg）
npm run typecheck
npm run dist:win     # 在 Windows 上打包 NSIS 安裝檔，輸出在 release/
```

### 架構

- **Electron + React + TypeScript**（electron-vite 建置，electron-builder 打包）
- `src/main/pipeline.ts`：處理流程 轉檔 → 逐字稿 → 筆記 → 裁切 → 建立閃卡；任一步失敗可以從那一步重試
- `src/main/transcribe/`：OpenAI Whisper（長錄音每 20 分鐘切一段上傳）與 whisper.cpp
- `src/main/extract.ts`：Gemini / Claude 結構化輸出（JSON schema），模型回傳每個單字出現在哪幾個逐字稿片段
- `src/main/clips.ts`：根據片段和逐字時間戳決定裁切範圍（中日文以字元比對，動詞變化用字幹比對）
- `src/main/srs.ts`：FSRS 排程（ts-fsrs）
- `src/shared/languages.ts`：各語言的設定檔；新增語言只要加一筆
- 音檔用自訂的 `lesson-media://` 協定提供，支援拖曳進度條

## 接下來可以做

- 在筆記頁編輯、刪除或手動新增項目
- 手寫筆順動畫與自動比對（中日文可用 KanjiVG / Make Me a Hanzi 筆順資料）
- 跟讀練習：錄自己的發音和老師的片段對照
- 匯出到 Anki
