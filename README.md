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

## 版权说明

Copyright © 2026 gaosichun540（ken · https://x.com/gaosichun540）

