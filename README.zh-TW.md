# 知跡 MindTrace 2.3

[English](README.md) · [简体中文](README.zh-CN.md) · **繁體中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

把每天散落在瀏覽器、IDE、文檔、下載、截屏和各個窗口裡的操作，**經你授權後**整理成可復用的個人數字資產，並沉澱爲 **LLM 維護的 Wiki + 記憶庫**。

把每天散落在瀏覽器、IDE、文檔、下載、截屏和各個窗口裡的操作，**經你授權後**整理成可復用的個人數字資產，並沉澱爲 **LLM 維護的 Wiki + 記憶庫**。

- **本地優先**：資料預設只存在本機 `userData`
- **分項授權**：窗口 / 瀏覽器 / IDE / 筆記 / 下載 / 最近文件 / UI Automation / 剪貼板 / 截屏識圖 —— **預設全部關閉**
- **不卡頓架構**：採集走低優先級 Worker（事件總線 + 批處理 + CPU/電量預算），目標平均 CPU <3%、記憶體 <300MB
- **時間線縮放**：小時 / 天 / 周 / 月 匯總卷
- **知識庫 · 記憶 · 日曆（2.3）**：電腦上發生的一切 → 帶引用的實體頁、關於你的記憶、計劃 vs 實際的日曆；一個「待處理」中心統一確認
- **LLM Wiki**：時間卷 · 實體頁 · 記憶條目，可匯出 Obsidian
- **可被其他 AI 使用**：本機 HTTP API + MCP Server（`api.port+1`）
- **企業級介面**：自定義標題欄、可摺疊側欄、Ctrl+K 命令面板、KPI/圖表、雙主題
- **體驗示例資料**：無需真實採集即可預覽完整介面

> 不是監控軟體。不做密碼鍵盤記錄，不破解微信資料庫，不預設上傳雲端。詳見下方「明確不做」。

設計文件：詳見倉庫內 [DESIGN_POINTER.md](DESIGN_POINTER.md)（完整規格在獨立的本地 `mindtrace-design/` 工作區，**不在**本 GitHub 倉庫內）。

產物目錄：`dist/`

| 文件 | 說明 |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **NSIS 安裝包**（簡體中文、可選目錄、桌面/開始菜單快捷方式） |
| `MindTrace-2.1.0-portable.exe` | 便攜版，免安裝直接運行 |
| `MindTrace-2.1.0-win-x64.zip` | 綠色解壓版 |
| `MindTrace-2.1.0-source.zip` | 源碼包（開發用） |

## 介面截圖

![儀錶盤](screenshots/05-dashboard.png)

*儀錶盤*

![時間線](screenshots/06-timeline.png)

*時間線*

![知識庫](screenshots/07-knowledge.png)

*知識庫*

![對話](screenshots/08-chat.png)

*對話*

![設定](screenshots/10-settings.png)

*設定*

![儀錶盤（深色）](screenshots/11-dashboard-dark.png)

*儀錶盤（深色）*

## 安裝

產物目錄：`dist/`

| 文件 | 說明 |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **NSIS 安裝包**（簡體中文、可選目錄、桌面/開始菜單快捷方式） |
| `MindTrace-2.1.0-portable.exe` | 便攜版，免安裝直接運行 |
| `MindTrace-2.1.0-win-x64.zip` | 綠色解壓版 |
| `MindTrace-2.1.0-source.zip` | 源碼包（開發用） |

若 Windows SmartScreen 提示「未知發布者」，選擇「仍要運行」（本地/開源構建未做程式碼籤名屬正常）。

## 設定

OCR，務必填寫支持圖像輸入的 **視覺模型**（如 `gpt-4o`、`qwen-vl-plus`、`llava`）。純文本模型不能看圖；**視覺模型可留空**——截屏仍會本地保存，只是跳過識圖  
4. 本地 Ollama 可不填 Key；識圖請用 `llava` / `qwen2-vl` 等視覺模型  

功能入口：

- 今日頁 **生成本日摘要** → 日刊 + 卡片增量  
- 知識庫 **從近況抽取卡片** / 主題聚類  
- **Wiki** → 生成/瀏覽時間卷與實體頁、記憶  
- **問問歷史** → 自然語言檢索（回答帶引用晶片）

開發者可用內建 Mock：

```bash
node scripts/mock-openai-server.js 3921

```

## 貢獻

歡迎透過 Issue 和 Pull Request 參與，詳見 [CONTRIBUTING.md](CONTRIBUTING.md)。安全問題請按 [SECURITY.md](SECURITY.md) 私下回報。參與時請遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## 安全性

請透過 [GitHub Security Advisories](https://github.com/gatesenman/mindtrace/security/advisories/new) 私下回報安全漏洞，不要在公開 Issue 中回報。詳見 [SECURITY.md](SECURITY.md)。

## 授權條款

本專案使用 MIT 授權條款。詳見 [LICENSE](LICENSE) 檔案。

## 版本检查与更新

- **当前版本**：见本仓库 `package.json` / `VERSION` / 应用关于对话框中的版本号。
- **检查最新版**：打开 [GitHub Releases](https://github.com/gatesenman/mindtrace/releases/latest)，或在桌面应用中使用 **帮助 → 检查更新…**（若提供）。
- **在线更新**：桌面安装版可从关于/帮助入口下载最新 Release 安装包并打开安装；库与 CLI 请使用对应包管理器或 `git pull` 后按文档重新安装。
- **命令行检查（可选）**：

```bash
curl -s https://api.github.com/repos/gatesenman/mindtrace/releases/latest | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('tag_name'), d.get('html_url'))"
```

## 版权说明

Copyright © 2026 gaosichun540（ken · https://x.com/gaosichun540）

