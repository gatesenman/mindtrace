# mindtrace

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Português](README.pt.md) · [Русский](README.ru.md)

知迹 MindTrace — lokale Aktivitätszeitleiste unter Windows und persönliche Wissensbasis

知迹 MindTrace — lokale Aktivitätszeitleiste unter Windows und persönliche Wissensbasis

## Screenshots

![Dashboard](screenshots/05-dashboard.png)

*Dashboard*

![Zeitachse](screenshots/06-timeline.png)

*Zeitachse*

![Wissensbasis](screenshots/07-knowledge.png)

*Wissensbasis*

![Chat](screenshots/08-chat.png)

*Chat*

![Einstellungen](screenshots/10-settings.png)

*Einstellungen*

![Dashboard, dunkles Thema](screenshots/11-dashboard-dark.png)

*Dashboard, dunkles Thema*

## Installation

Ausgabeverzeichnis: `dist/`

| Datei | Beschreibung |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **NSIS-Installer** (vereinfachtes Chinesisch, optionales Verzeichnis, Desktop- / Startmenü-Verknüpfungen) |
| `MindTrace-2.1.0-portable.exe` | Portable Version; ohne Installation starten |
| `MindTrace-2.1.0-win-x64.zip` | Zip zum Entpacken und Ausführen |
| `MindTrace-2.1.0-source.zip` | Quellpaket (für die Entwicklung) |

Wenn Windows SmartScreen „Unbekannter Herausgeber“ meldet, wählen Sie „Trotzdem ausführen“ (eine unsignierte lokale / Open-Source-Erstellung ist zu erwarten).

## Konfiguration

Pfad: **Einstellungen → OpenAI-kompatible Schnittstelle**

| Voreinstellung | Basis-URL (Referenz) | Empfohlenes Modell |
|------|------------------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` (oder `deepseek-v4-pro`; geben Sie die Modell-ID ein, nicht den Anzeigenamen) |
| Tongyi Qianwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama lokal | `http://127.0.0.1:11434/v1` | z. B. `llama3.2` |
| Benutzerdefiniert | Beliebiges kompatibles Tor | Benutzerdefiniert |

Vorschläge:

1. Nach dem Eintragen des API-Schlüssels auf **Verbindung prüfen** klicken  
2. Empfohlene Temperatur `0.2–0.4` (stabiler für strukturierte Zusammenfassungen)  
3. Wenn Sie die Bilderkennung von Bildschirmfotos nutzen möchten

## Mitwirken

Issues und Pull Requests sind willkommen. Wenn das Repository CONTRIBUTING.md, SECURITY.md oder CODE_OF_CONDUCT.md enthält, folgen Sie bitte diesen Dateien.

## Lizenz

Dieses Repository enthält keine LICENSE-Datei; die Lizenz ist daher nicht angegeben.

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

