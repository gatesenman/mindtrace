# mindtrace

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

知迹 MindTrace: línea de tiempo de actividad en Windows y base de conocimiento personal, con prioridad local

知迹 MindTrace: línea de tiempo de actividad en Windows y base de conocimiento personal, con prioridad local

## Capturas de pantalla

![Panel](screenshots/05-dashboard.png)

*Panel*

![Línea de tiempo](screenshots/06-timeline.png)

*Línea de tiempo*

![Base de conocimientos](screenshots/07-knowledge.png)

*Base de conocimientos*

![Chat](screenshots/08-chat.png)

*Chat*

![Ajustes](screenshots/10-settings.png)

*Ajustes*

![Panel, tema oscuro](screenshots/11-dashboard-dark.png)

*Panel, tema oscuro*

## Instalación

Directorio de resultados: `dist/`

| Archivo | Descripción |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **Instalador NSIS** (chino simplificado, directorio opcional, accesos de escritorio / menú Inicio) |
| `MindTrace-2.1.0-portable.exe` | Versión portable; se ejecuta sin instalar |
| `MindTrace-2.1.0-win-x64.zip` | Zip para descomprimir y ejecutar |
| `MindTrace-2.1.0-source.zip` | Paquete de código fuente (para desarrollo) |

Si Windows SmartScreen indica «Editor desconocido», elija «Ejecutar de todos modos» (es normal que una compilación local / de código abierto no esté firmada).

## Configuración

Ruta: **Ajustes → Interfaz compatible con OpenAI**

| Preajuste | URL base (referencia) | Modelo recomendado |
|------|------------------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` (o `deepseek-v4-pro`; ponga el ID del modelo, no el nombre mostrado) |
| Tongyi Qianwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama local | `http://127.0.0.1:11434/v1` | p. ej. `llama3.2` |
| Personalizado | Cualquier pasarela compatible | Personalizado |

Sugerencias:

1. Tras introducir la clave de API, pulse **Probar conexión**  
2. Temperatura recomendada `0.2–0.4` (más estable para resúmenes estructurados)  
3. Si quiere usar el reconocimiento de imágenes de capturas

## Contribuir

Se aceptan incidencias y solicitudes de incorporación. Si el repositorio incluye CONTRIBUTING.md, SECURITY.md o CODE_OF_CONDUCT.md, sígalos.

## Licencia

Este repositorio no incluye un archivo LICENSE, por lo que la licencia no está especificada.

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

