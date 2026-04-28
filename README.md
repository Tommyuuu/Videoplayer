# VP Player — 個人影片庫播放器

一個 Windows 桌面應用，把硬碟上散落的影片整合成一個可瀏覽、搜尋、續播的影片庫。基於 mpv 解碼，支援 4K HEVC / AV1 / MKV 等所有主流格式硬體加速播放。

![Phase](https://img.shields.io/badge/phases-8%2F8-brightgreen)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2B-blue)
![Stack](https://img.shields.io/badge/stack-Electron%20%7C%20React%20%7C%20TypeScript-orange)

---

## 主要功能

- **掃描追蹤資料夾** — 指定多個根目錄，自動掃描所有影片檔案，新增/移除即時更新
- **資料夾樹瀏覽** — 依實際資料夾結構分類，可展開/收合任意層級
- **IG 風格網格** — 自動產生中段幀縮圖，虛擬化捲動可流暢顯示 5000+ 部影片
- **mpv 播放引擎** — 內建 mpv 子行程，支援硬體解碼（D3D11VA），所有編碼格式通吃
- **續播位置** — 自動記憶觀看位置，下次點擊跳出「從紀錄 X:XX 繼續」提示
- **uosc 現代化 OSD** — 進度條 hover 預覽、字幕/音軌切換、章節跳轉
- **倍率選單** — 0.25x ~ 2x 八種速度可選
- **連播 / 隨機** — 影片播完自動下一支、可切隨機播放
- **重新命名** — 應用內直接改檔名（檔案系統 + DB 同步）
- **移到資源回收筒** — 從庫中移除影片並送進 Windows 資源回收筒（可還原）
- **搜尋** — 中英文檔名/路徑/分類關鍵字搜尋

---

## 安裝（給使用者）

### 方式 A：下載安裝包

1. 從 [Releases](https://github.com/Tommyuuu/Videoplayer/releases) 下載最新 `VP Player Setup x.y.z.exe`
2. 雙擊執行
3. 第一次會跳出 SmartScreen 警告 → 點「其他資訊」→「仍要執行」（因為沒有花錢買程式碼簽章憑證）
4. 完成安裝精靈，會建立桌面 + 開始選單捷徑

### 方式 B：免安裝執行

下載 `win-unpacked.zip`（如果有提供）→ 解壓後直接執行 `VP Player.exe`，可放隨身碟攜帶。

---

## 使用手冊

### 第一次啟動

1. 開啟 App，左側 sidebar「**追蹤的根目錄**」是空的
2. 展開該區段（點箭頭）→ 點「**新增**」
3. 選擇你存放影片的資料夾（例如 `D:\Videos\`）
4. 自動開始掃描 — 進度條會顯示「掃描中… N / M」
5. 完成後右側網格出現所有影片，縮圖會在你滑到時逐一生成

可以加入多個根目錄，每個都會獨立成為一棵資料夾樹。

### 瀏覽影片

**Sidebar：**
- **全部影片** — 顯示所有掃進來的影片
- **最近播放** — 看過的影片，依最近觀看時間排序（上限 100 部）
- **資料夾樹** — 點任一資料夾節點，網格顯示該資料夾及所有子目錄的影片

**頂部搜尋框：**
- 輸入關鍵字，250ms 後自動篩選
- 支援多 token AND 搜尋（用空白分隔）
- 中英文混合可搜

**右上排序：** 最新加入 / 最早加入 / 最近播放 / 檔名 / 時長 / 檔案大小

### 播放影片

**點擊任一影片卡片** → mpv 視窗開啟並開始播放

播放控制有兩個地方：

#### 1. mpv 視窗本身

| 區域 | 說明 |
|---|---|
| 視窗下方 hover | uosc 控制列浮現 |
| 視窗中央 | 影片內容，雙擊切換全螢幕 |
| 左下角 | 有觀看紀錄時跳出「從紀錄 X:XX 繼續？」提示 |

**uosc 控制列布局：**

```
[≡ 字幕 音軌 ⏮ ⏭]  ⟵→  [⏪ ⏯ ⏩]  ⟵→  [倍率 ⛶]
```

- ≡ 主選單
- 字幕 / 音軌切換
- ⏮ / ⏭ 上一支 / 下一支影片（從目前可見清單）
- ⏪ / ⏩ 倒退 / 快進 5 秒
- ⏯ 暫停 / 播放
- 倍率按鈕 → 跳出右下角速度選單（0.25x – 2x）
- ⛶ 全螢幕

**「從紀錄 X:XX 繼續？」提示**（左下角，8 秒倒數）：
- **點提示框** 或按 **C** → 跳到記憶位置
- 按 **X** / **Esc** 或倒數結束 → 從頭播放

#### 2. App 視窗底部 NowPlayingBar

```
⏮ ⏯ ⏭ ⏹  影片名稱 + 進度條  時間  🔀 🔁 ⛶
```

- ⏮ / ⏭ 上 / 下一支
- ⏯ 暫停 / 播放
- ⏹ 停止
- 進度條：點任意位置跳轉
- 🔀 隨機播放開關
- 🔁 自動連播開關（亮 = 影片播完自動下一支）
- ⛶ 全螢幕

### 鍵盤快捷鍵（mpv 視窗）

| 鍵 | 功能 |
|---|---|
| `Space` | 暫停 / 播放 |
| `←` / `→` | 倒退 / 快進 5 秒 |
| `↑` / `↓` | 音量 + / - |
| `m` | 靜音切換 |
| `f` | 全螢幕切換 |
| `<` 或 `PgUp` | 上一支影片（queue） |
| `>` 或 `PgDn` | 下一支影片（queue） |
| `c` | resume toast → 從紀錄繼續 |
| `x` 或 `Esc` | 關閉 resume toast / 速度選單 |
| `q` 或 視窗 ⨉ | 關閉 mpv |

### 影片右鍵選單

在任一卡片**右鍵**：

- **播放** — 開始播放
- **在檔案總管開啟** — Windows 檔案總管選中該檔
- **重新命名** — 跳出對話框，輸入新檔名（自動保留副檔名）
- **移到資源回收筒** — 確認後檔案進 Windows 資源回收筒（可還原），DB 同步移除

### 重新命名

- 對話框只顯示主檔名（副檔名會自動保留）
- 自動全選主檔名 → 直接打字取代
- Enter 直接儲存
- 驗證項目：
  - 不能空白
  - 不能含 `< > : " / \ | ? *`
  - 不能是 Windows 保留字（CON / PRN / AUX / NUL / COM1 等）
  - 同名衝突會跳錯誤

### 連播 / 隨機

- 預設開啟自動連播 + 順序模式
- 一個影片自然播完後，自動播 queue 中的下一支
- 點 🔀 → 隨機從目前可見影片中挑下一支
- 點 🔁 → 關閉自動連播，播完就停

### Queue 概念

「目前可見影片清單」就是 queue。意思是：
- 在「全部影片」分類播第一支 → queue 是所有影片
- 在「資料夾 A」分類播第一支 → queue 只有 A 內的影片
- 用搜尋過濾後播 → queue 只有搜尋結果
- 上一支 / 下一支 / 連播都在這個 queue 裡走

---

## 從原始碼建置

如果你想自己改程式或打包不同版本：

### 需求

- Node.js 20+ ([下載](https://nodejs.org/))
- Windows 10/11 x64
- Git

### 安裝步驟

```bash
git clone https://github.com/Tommyuuu/Videoplayer.git
cd Videoplayer
npm install
npm run fetch-mpv      # 一次性，下載 mpv (~31MB) 與 uosc 到 resources/
npm run dev            # 啟動開發模式
```

### 打包成 .exe

```bash
npm run dist           # 產出 release/VP Player Setup x.y.z.exe
```

⚠️ Windows 需開啟「**開發人員模式**」（設定 → 系統 → 開發人員專用）才能讓 electron-builder 解壓含 symlink 的內部套件，**或**用系統管理員身分執行 PowerShell。

---

## 架構

詳見 [`~/.claude/plans/typed-booping-wilkinson.md`](~/.claude/plans/typed-booping-wilkinson.md)（規劃文件）。

```
src/
├─ main/          Electron main process（Node.js，可碰 fs / sqlite / mpv）
│  ├─ db/         sql.js + repos
│  ├─ scanner/    fast-glob + ffprobe + 縮圖
│  ├─ player/    mpv 子行程 + JSON IPC pipe client
│  └─ ipc/       對 renderer 暴露的 handler
├─ preload/      contextBridge typed window.api（唯一橋接點）
├─ renderer/     React UI
└─ shared/       跨 process types + IPC channel constants

resources/
├─ mpv/             mpv.exe + dlls（npm run fetch-mpv 抓）
└─ mpv-config/      uosc + 我們的 Lua 腳本
   ├─ scripts/
   │  ├─ uosc/                 第三方 OSD（npm run fetch-mpv 抓）
   │  ├─ vp-resume-toast.lua   續播提示
   │  ├─ vp-speed-menu.lua     倍率選單
   │  └─ vp-keys.lua           < > 鍵綁定到 queue 切片
   └─ script-opts/uosc.conf    uosc 控制列布局
```

### 技術棧

| 層 | 選擇 |
|---|---|
| Shell | Electron 33 |
| Bundler | electron-vite + Vite |
| UI | React 18 + TypeScript + Tailwind CSS + shadcn/ui (Radix UI) |
| 狀態 | Zustand（暫未大量使用，多以 useState 為主） |
| 資料庫 | sql.js（純 WASM SQLite，免 native compile） |
| 影片解碼 | mpv（自帶 FFmpeg）+ uosc OSD |
| 縮圖 / metadata | ffmpeg-static + @ffprobe-installer |
| 檔案掃描 | fast-glob |
| 刪除 | Electron `shell.trashItem`（OS 原生資源回收筒） |
| 虛擬化 | @tanstack/react-virtual |
| 打包 | electron-builder（NSIS） |

---

## 已知限制

- 影片數量上限約 1000 部一頁（受 PAGE_LIMIT 限制；可改）
- 沒有 mpv 視窗嵌入 App 內（mpv 是獨立原生視窗，這是刻意選擇 — 比 `--wid` 嵌入穩定太多）
- 沒有程式碼簽章 → SmartScreen 第一次警告
- 縮圖以絕對路徑雜湊存檔，重新命名後會重新生成（舊縮圖 orphan）
- sql.js 不支援 FTS5，搜尋用 LIKE 替代（≤ 10k 影片足夠）

---

## 授權

僅供個人使用。

如有任何 issue / PR 歡迎，但這是個 hobby project，更新節奏隨我心情。
