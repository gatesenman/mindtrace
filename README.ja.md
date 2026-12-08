# mindtrace

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

知迹 MindTrace — ローカル優先の Windows 活動タイムラインと個人ナレッジベース

知迹 MindTrace — ローカル優先の Windows 活動タイムラインと個人ナレッジベース

## スクリーンショット

![ダッシュボード](screenshots/05-dashboard.png)

*ダッシュボード*

![タイムライン](screenshots/06-timeline.png)

*タイムライン*

![知識ベース](screenshots/07-knowledge.png)

*知識ベース*

![チャット](screenshots/08-chat.png)

*チャット*

![設定](screenshots/10-settings.png)

*設定*

![ダッシュボード、ダークテーマ](screenshots/11-dashboard-dark.png)

*ダッシュボード、ダークテーマ*

## インストール

成果物ディレクトリ：`dist/`

| ファイル | 説明 |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **NSIS インストーラー**（簡体字中国語、ディレクトリ選択可、デスクトップ / スタートメニューのショートカット） |
| `MindTrace-2.1.0-portable.exe` | ポータブル版。インストールせずに実行 |
| `MindTrace-2.1.0-win-x64.zip` | 解凍して使う版 |
| `MindTrace-2.1.0-source.zip` | ソースパッケージ（開発用） |

Windows SmartScreen が「未知の発行元」と出たら「続行」を選んでください（ローカル / オープンソース構築がコード署名されていないのは想定内です）。

## 設定

経路：**設定 → OpenAI 互換インターフェイス**

| プリセット | Base URL（参考） | 推奨モデル |
|------|------------------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash`（または `deepseek-v4-pro`。表示名ではなくモデル ID を入れてください） |
| 通義千問 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama ローカル | `http://127.0.0.1:11434/v1` | 例：`llama3.2` |
| カスタム | 任意の互換ゲートウェイ | 各自 |

提案：

1. API キーを入れたら **接続を試す** をクリックしてください  
2. 温度は `0.2–0.4` を推奨します（構造化要約がより安定します）  
3. スクリーンショットの画像認識を使う場合は

## 貢献

Issue とプルリクエストを歓迎します。リポジトリに CONTRIBUTING.md、SECURITY.md、または CODE_OF_CONDUCT.md がある場合は、それらに従ってください。

## ライセンス

このリポジトリには LICENSE ファイルがなく、ライセンスは未指定です。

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

