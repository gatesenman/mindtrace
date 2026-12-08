# mindtrace

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Français** · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

知迹 MindTrace — chronologie d'activité Windows et base de connaissances personnelle, en local d'abord

知迹 MindTrace — chronologie d'activité Windows et base de connaissances personnelle, en local d'abord

## Captures d'écran

![Tableau de bord](screenshots/05-dashboard.png)

*Tableau de bord*

![Chronologie](screenshots/06-timeline.png)

*Chronologie*

![Base de connaissances](screenshots/07-knowledge.png)

*Base de connaissances*

![Discussion](screenshots/08-chat.png)

*Discussion*

![Paramètres](screenshots/10-settings.png)

*Paramètres*

![Tableau de bord, thème sombre](screenshots/11-dashboard-dark.png)

*Tableau de bord, thème sombre*

## Installation

Répertoire des artefacts : `dist/`

| Fichier | Description |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **Installeur NSIS** (chinois simplifié, répertoire optionnel, raccourcis Bureau / menu Démarrer) |
| `MindTrace-2.1.0-portable.exe` | Version portable ; s'exécute sans installation |
| `MindTrace-2.1.0-win-x64.zip` | Zip à décompresser et lancer |
| `MindTrace-2.1.0-source.zip` | Paquet source (pour le développement) |

Si Windows SmartScreen indique « Éditeur inconnu », choisissez « Exécuter quand même » (il est normal qu'une construction locale / open source ne soit pas signée).

## Configuration

Chemin : **Réglages → Interface compatible OpenAI**

| Préréglage | URL de base (référence) | Modèle recommandé |
|------|------------------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` (ou `deepseek-v4-pro` ; indiquez l'ID du modèle, pas le nom affiché) |
| Tongyi Qianwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama local | `http://127.0.0.1:11434/v1` | p. ex. `llama3.2` |
| Personnalisé | Toute passerelle compatible | Personnalisé |

Suggestions :

1. Après avoir saisi la clé API, cliquez sur **Tester la connexion**  
2. Température recommandée `0.2–0.4` (plus stable pour les résumés structurés)  
3. Si vous voulez utiliser la reconnaissance d'images des captures

## Contribution

Les issues et les pull requests sont les bienvenues. Si le dépôt contient CONTRIBUTING.md, SECURITY.md ou CODE_OF_CONDUCT.md, merci de les suivre.

## Licence

Ce dépôt n'inclut pas de fichier LICENSE ; la licence n'est donc pas spécifiée.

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

