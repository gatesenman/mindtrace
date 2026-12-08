# mindtrace

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Português** · [Русский](README.ru.md)

知迹 MindTrace — linha temporal de atividade no Windows e base de conhecimento pessoal, com prioridade local

知迹 MindTrace — linha temporal de atividade no Windows e base de conhecimento pessoal, com prioridade local

## Capturas de ecrã

![Painel](screenshots/05-dashboard.png)

*Painel*

![Linha temporal](screenshots/06-timeline.png)

*Linha temporal*

![Base de conhecimento](screenshots/07-knowledge.png)

*Base de conhecimento*

![Chat](screenshots/08-chat.png)

*Chat*

![Definições](screenshots/10-settings.png)

*Definições*

![Painel, tema escuro](screenshots/11-dashboard-dark.png)

*Painel, tema escuro*

## Instalação

Diretório de artefactos: `dist/`

| Ficheiro | Descrição |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **Instalador NSIS** (chinês simplificado, diretório opcional, atalhos de ambiente de trabalho / menu Iniciar) |
| `MindTrace-2.1.0-portable.exe` | Versão portátil; executa sem instalar |
| `MindTrace-2.1.0-win-x64.zip` | Zip para descomprimir e executar |
| `MindTrace-2.1.0-source.zip` | Pacote de código-fonte (para desenvolvimento) |

Se o Windows SmartScreen indicar «Editor desconhecido», escolha «Executar mesmo assim» (é normal uma compilação local / de código aberto não estar assinada).

## Configuração

Caminho: **Definições → Interface compatível com OpenAI**

| Predefinição | URL base (referência) | Modelo recomendado |
|------|------------------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` (ou `deepseek-v4-pro`; indique o ID do modelo, não o nome apresentado) |
| Tongyi Qianwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama local | `http://127.0.0.1:11434/v1` | p. ex. `llama3.2` |
| Personalizado | Qualquer passagem compatível | Personalizado |

Sugestões:

1. Depois de preencher a chave de API, clique em **Testar ligação**  
2. Temperatura recomendada `0.2–0.4` (mais estável para resumos estruturados)  
3. Se quiser usar o reconhecimento de imagens de capturas

## Contribuir

Issues e pull requests são bem-vindos. Se o repositório incluir CONTRIBUTING.md, SECURITY.md ou CODE_OF_CONDUCT.md, siga esses documentos.

## Licença

Este repositório não inclui um ficheiro LICENSE, pelo que a licença não está especificada.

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

