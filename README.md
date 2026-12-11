# mindtrace

**English** · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

知迹 MindTrace — local-first Windows activity timeline and personal knowledge base

知迹 MindTrace — local-first Windows activity timeline and personal knowledge base

## Screenshots

![Dashboard](screenshots/05-dashboard.png)

*Dashboard*

![Timeline](screenshots/06-timeline.png)

*Timeline*

![Knowledge base](screenshots/07-knowledge.png)

*Knowledge base*

![Chat](screenshots/08-chat.png)

*Chat*

![Settings](screenshots/10-settings.png)

*Settings*

![Dashboard, dark theme](screenshots/11-dashboard-dark.png)

*Dashboard, dark theme*

## Installation

Build output directory: `dist/`

| File | Description |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **NSIS installer** (Simplified Chinese, optional directory, desktop / Start menu shortcuts) |
| `MindTrace-2.1.0-portable.exe` | Portable build; run without installing |
| `MindTrace-2.1.0-win-x64.zip` | Unpack-and-run zip |
| `MindTrace-2.1.0-source.zip` | Source package (for development) |

If Windows SmartScreen says “Unknown publisher,” choose “Run anyway” (unsigned local / open-source builds are expected).

## Configuration

Path: **Settings → OpenAI-compatible API**

| Preset | Base URL (reference) | Recommended model |
|------|------------------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` (or `deepseek-v4-pro`; enter the model ID, not the display name) |
| Tongyi Qianwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama local | `http://127.0.0.1:11434/v1` | e.g. `llama3.2` |
| Custom | Any compatible gateway | Custom |

Suggestions:

1. After entering the API Key, click **Test connection**  
2. Recommended temperature `0.2–0.4` (more stable for structured summaries)  
3. If you want to use screenshot image recognition

## Local privacy

MindTrace collects only after authorization and lets you select the supported sources separately. Screenshot capture saves a matching, allowed foreground window. Sensitive and excluded windows are skipped. Browser history is read in memory.

Pausing or revoking collection discards queued activity and prevents unfinished reads from being saved, even if you resume before they finish. Existing records stay in your knowledge base. Automatic browser, download, and recent-file scans use the resume time as their earliest timestamp. Backfill is a separate manual action that you can start while collection is authorized and active.

Pausing or revoking collection also stops automatic knowledge extraction, summaries, report generation, calendar reminders, and automatic timeline website-icon requests. In-flight automatic requests are cancelled locally and their results are discarded. You can still generate reports manually from saved records. System notifications omit activity and calendar details; open MindTrace to see them.

MindTrace encrypts its local database, screenshots, settings, and crash log with keys protected by the operating system account. Upgrades migrate existing files at startup. A secure OS key store is required. Use an encrypted backup for recovery on another account or computer. Programs running as the same unlocked user can still access data available to that account. Explicit exports, such as Markdown, are saved in the format you select.

Local-only mode is enabled by default, including after migration from plaintext settings. Re-enable remote AI in **Settings → Models and budget** if needed. Remote models require HTTPS, and remote screenshot recognition has its own opt-in.

On Windows, **Collection center → Expand foreground text coverage** adds local OCR for eligible foreground applications outside the screenshot allowlist. It stores filtered text, not images, and skips recognized browser windows. Windows permissions, protected content, OCR availability, and privacy rules limit coverage.

To understand changed foreground frames with a model, open **Settings → AI models → Local vision model**. Install Ollama from its official page, start it, then download and test Gemma 3 4B (about 3.4 GB) from MindTrace. In **Collection center**, enable foreground screenshots, opt in to continuous foreground understanding, and authorize collection. This mode replaces scheduled screenshots: it samples one matching foreground window at a time, waits about 10 seconds between processing attempts, and skips unchanged frames. It checks images using Windows OCR and sends eligible frames only to local Ollama. Only filtered descriptions enter the encrypted database; frames are not saved or sent to a cloud model. Downloading the model requires internet access; inference does not. This is not video recording or support for protected windows.

The local API and MCP integration are off by default. Enable them in **Settings → External AI access**. They require a token, reject browser origins, and serve data only over loopback while collection is authorized and not paused. Trusted clients can query feedback from screen understanding as activity text. External clients may retain or sync their own copies; MindTrace cannot revoke data already received. Calendar subscriptions use a separate `Authorization: Bearer …` header by default. If your local calendar client cannot set headers, you can opt into a read-only subscription link in **Calendar → Subscription and export**, or export an `.ics` file manually. Calendar apps may save or sync the token in the link. Turning off link access or regenerating the link revokes the old URL without changing header access.

## Desktop preferences

In **Settings → General**, choose system, light, or dark appearance for the main and Recall windows. Packaged Windows and macOS builds can manage startup at login without changing collection consent or pause state. Choose whether closing the main window keeps the app in the system tray or quits it. Turning off desktop notifications does not disable in-app reminders or automatic reports.

## Backup and restore

In **Settings → Encrypted backup and restore**, choose a passphrase of at least eight characters and export an `.mtbak` file. The file contains MindTrace records and available screenshots. Keep the passphrase somewhere safe. You will need it to restore the file.

On the destination computer, enter the same passphrase, choose **Restore from backup**, and review the date, record counts, and screenshot availability before confirming. Restore replaces the current local records and screenshots. Export a fresh backup first if you need to keep those records. App settings, API keys, and original files imported from outside MindTrace need to be transferred separately. Older backups store screenshot paths and can reuse those images if the files are still in the local screenshots folder.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Please report security issues privately as described in [SECURITY.md](SECURITY.md), and follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) when participating.

## Security

Please report vulnerabilities privately via [GitHub Security Advisories](https://github.com/gatesenman/mindtrace/security/advisories/new). Do not open public issues for security reports. See [SECURITY.md](SECURITY.md).

## License

This project is licensed under the MIT license. See the [LICENSE](LICENSE) file for details.

## 版本检查与更新

- **当前版本**：见本仓库 `package.json` / `VERSION` / 应用关于对话框中的版本号。
- **检查最新版**：打开 [GitHub Releases](https://github.com/gatesenman/mindtrace/releases/latest)，或在桌面应用中使用 **帮助 → 检查更新…**（若提供）。
- **在线更新**：桌面安装版可从关于/帮助入口下载最新 Release 安装包并打开安装；库与 CLI 请使用对应包管理器或 `git pull` 后按文档重新安装。
- **命令行检查（可选）**：

```bash
curl -s https://api.github.com/repos/gatesenman/mindtrace/releases/latest | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('tag_name'), d.get('html_url'))"
```
