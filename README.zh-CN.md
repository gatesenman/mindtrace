# 知迹 MindTrace 2.3

[English](README.md) · **简体中文** · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

把每天散落在浏览器、IDE、文档、下载、截屏和各个窗口里的操作，**经你授权后**整理成可复用的个人数字资产，并沉淀为 **LLM 维护的 Wiki + 记忆库**。

把每天散落在浏览器、IDE、文档、下载、截屏和各个窗口里的操作，**经你授权后**整理成可复用的个人数字资产，并沉淀为 **LLM 维护的 Wiki + 记忆库**。

- **本地优先**：数据默认只存在本机 `userData`
- **分项授权**：窗口 / 浏览器 / IDE / 笔记 / 下载 / 最近文件 / UI Automation / 剪贴板 / 截屏识图 —— **默认全部关闭**
- **不卡顿架构**：采集走低优先级 Worker（事件总线 + 批处理 + CPU/电量预算），目标平均 CPU <3%、内存 <300MB
- **时间线缩放**：小时 / 天 / 周 / 月 汇总卷
- **知识库 · 记忆 · 日历（2.3）**：电脑上发生的一切 → 带引用的实体页、关于你的记忆、计划 vs 实际的日历；一个「待处理」中心统一确认
- **LLM Wiki**：时间卷 · 实体页 · 记忆条目，可导出 Obsidian
- **可被其他 AI 使用**：本机 HTTP API + MCP Server（`api.port+1`）
- **企业级界面**：自定义标题栏、可折叠侧栏、Ctrl+K 命令面板、KPI/图表、双主题
- **体验示例数据**：无需真实采集即可预览完整界面

> 不是监控软件。不做密码键盘记录，不破解微信数据库，不默认上传云端。详见下方「明确不做」。

设计文档：详见仓库内 [DESIGN_POINTER.md](DESIGN_POINTER.md)（完整规格在独立的本地 `mindtrace-design/` 工作区，**不在**本 GitHub 仓库内）。

产物目录：`dist/`

| 文件 | 说明 |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **NSIS 安装包**（简体中文、可选目录、桌面/开始菜单快捷方式） |
| `MindTrace-2.1.0-portable.exe` | 便携版，免安装直接运行 |
| `MindTrace-2.1.0-win-x64.zip` | 绿色解压版 |
| `MindTrace-2.1.0-source.zip` | 源码包（开发用） |

## 界面截图

![仪表盘](screenshots/05-dashboard.png)

*仪表盘*

![时间线](screenshots/06-timeline.png)

*时间线*

![知识库](screenshots/07-knowledge.png)

*知识库*

![对话](screenshots/08-chat.png)

*对话*

![设置](screenshots/10-settings.png)

*设置*

![仪表盘（深色）](screenshots/11-dashboard-dark.png)

*仪表盘（深色）*

## 安装

产物目录：`dist/`

| 文件 | 说明 |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **NSIS 安装包**（简体中文、可选目录、桌面/开始菜单快捷方式） |
| `MindTrace-2.1.0-portable.exe` | 便携版，免安装直接运行 |
| `MindTrace-2.1.0-win-x64.zip` | 绿色解压版 |
| `MindTrace-2.1.0-source.zip` | 源码包（开发用） |

若 Windows SmartScreen 提示「未知发布者」，选择「仍要运行」（本地/开源构建未做代码签名属正常）。

## 配置

OCR，务必填写支持图像输入的 **视觉模型**（如 `gpt-4o`、`qwen-vl-plus`、`llava`）。纯文本模型不能看图；**视觉模型可留空**——截屏仍会本地保存，只是跳过识图  
4. 本地 Ollama 可不填 Key；识图请用 `llava` / `qwen2-vl` 等视觉模型  

功能入口：

- 今日页 **生成本日摘要** → 日刊 + 卡片增量  
- 知识库 **从近况抽取卡片** / 主题聚类  
- **Wiki** → 生成/浏览时间卷与实体页、记忆  
- **问问历史** → 自然语言检索（回答带引用芯片）

开发者可用内置 Mock：

```bash
node scripts/mock-openai-server.js 3921

```

## 本机隐私

知迹在授权后才开始采集，可分别开关支持的来源。截图只保存能明确匹配且允许采集的前台窗口，会跳过敏感和排除的窗口。浏览器历史在内存中读取。

暂停或撤销授权时，待写入的活动会被丢弃，未完成的读取即使在恢复后才返回，也不会保存。知识库保留已有记录。恢复后，浏览器历史、下载和最近文件的自动扫描从恢复时间起筛选记录。若要导入更早的数据，可在已授权且未暂停时手动运行回填。

暂停或撤销授权也会停止后台自动抽取、摘要、报告生成、日程提醒和时间线网站图标请求。在途的自动请求会在本机取消，返回结果会被丢弃。用户仍可用已保存的记录手动生成报告。系统通知不包含活动或日程详情，请在知迹内查看。

应用用系统账户保护密钥，对本机数据库、截图、设置和崩溃日志加密。升级时会迁移旧文件，系统须提供安全的密钥存储。换账户或换电脑请用加密备份。以同一个已解锁系统账户运行的程序仍可访问该账户能读取的数据。手动导出的 Markdown 等仍按所选格式保存。

仅本地模式默认开启，明文设置升级后也会开启。如需远程模型，可在 **设置 → 模型用量与预算** 调整。远程模型须使用 HTTPS，截屏远程识别需单独开启。

Windows 上，在 **采集中心 → 扩大前台窗口文字覆盖** 可对截图白名单以外的可读取窗口进行本机 OCR，只保存通过筛查的文字。不读取已识别的浏览器；浏览记录按浏览器采集设置处理。

在 **设置 → AI 模型 → 本机视觉模型** 可打开 Ollama 官方安装页、检测运行状态、下载 Gemma 3 4B（约 3.4 GB），并用生成的测试图验证。安装 Ollama 和下载模型需要联网，推理可离线。启用并授权 **前台截图与识别** 后，可在采集中心选择 **持续理解前台画面**。它替代定时截图，不录制连续视频：每轮完成约 10 秒后再次检查，并跳过未变化的画面。画面只交给本机 Ollama，不保存原图；仅通过筛查的描述写入加密数据库。受系统保护或无法识别的窗口可能不可用。

本机 API 和 MCP 集成默认关闭。开启后只接受本机回环地址的令牌认证请求，不接受浏览器来源；暂停或撤销授权后不会提供数据。只接入可信客户端，客户端可能自行保存副本。日历订阅默认使用单独的 `Authorization: Bearer …` 请求头。不支持自定义请求头的本机日历客户端，可在 **日历 → 订阅与导出** 手动开启只读订阅链接，或手动导出 `.ics`。日历应用可能保存或同步链接中的令牌；关闭链接访问或重新生成会撤销旧链接，不影响请求头认证。

## 备份与恢复

在 **设置 → 加密备份与恢复** 输入至少 8 位的口令，导出 `.mtbak` 文件。文件包含知迹记录和仍可读取的截图。请妥善保管口令，恢复时需要它。

换机后输入相同口令，选择 **从备份恢复**，确认备份时间、记录数量和可恢复的截图。恢复会替换当前的本地记录和截图。如需保留当前记录，请先导出一份备份。应用设置、API 密钥和从外部导入的原始文件需另行迁移。旧版备份保存的是截图路径，只能复用本机截图目录中仍存在的文件。

## 贡献

欢迎通过 Issue 和 Pull Request 参与，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。参与时请遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## 安全

请通过 [GitHub Security Advisories](https://github.com/gatesenman/mindtrace/security/advisories/new) 私下报告安全漏洞，不要在公开 Issue 中报告。详见 [SECURITY.md](SECURITY.md)。

## 许可证

本项目使用 MIT 许可证。详见 [LICENSE](LICENSE) 文件。

## 版本检查与更新

- **当前版本**：见本仓库 `package.json` / `VERSION` / 应用关于对话框中的版本号。
- **检查最新版**：打开 [GitHub Releases](https://github.com/gatesenman/mindtrace/releases/latest)，或在桌面应用中使用 **帮助 → 检查更新…**（若提供）。
- **在线更新**：桌面安装版可从关于/帮助入口下载最新 Release 安装包并打开安装；库与 CLI 请使用对应包管理器或 `git pull` 后按文档重新安装。
- **命令行检查（可选）**：

```bash
curl -s https://api.github.com/repos/gatesenman/mindtrace/releases/latest | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('tag_name'), d.get('html_url'))"
```
