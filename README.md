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

## Checking for updates

- Right-click the MindTrace tray icon and select **检查更新…** (Check for updates). You can also check [GitHub Releases](https://github.com/gatesenman/mindtrace/releases/latest) in your browser.
- Windows x64 builds offer the matching download. The installer opens after download. The portable build downloads through your browser. Quit MindTrace from the tray before running the new portable executable.
- If no matching file is available, the app offers to open the release page. In local-only mode, the app blocks update requests.
- To check from the command line, run the following.

```bash
curl -s https://api.github.com/repos/gatesenman/mindtrace/releases/latest | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('tag_name'), d.get('html_url'))"
```
