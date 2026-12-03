# mindtrace

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · **Русский**

知迹 MindTrace — локальная лента активности Windows и личная база знаний

知迹 MindTrace — локальная лента активности Windows и личная база знаний

## Снимки экрана

![Панель](screenshots/05-dashboard.png)

*Панель*

![Лента](screenshots/06-timeline.png)

*Лента*

![База знаний](screenshots/07-knowledge.png)

*База знаний*

![Чат](screenshots/08-chat.png)

*Чат*

![Настройки](screenshots/10-settings.png)

*Настройки*

![Панель, тёмная тема](screenshots/11-dashboard-dark.png)

*Панель, тёмная тема*

## Установка

Каталог результатов: `dist/`

| Файл | Описание |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **Установщик NSIS** (упрощённый китайский, необязательный каталог, ярлыки на рабочем столе / в меню «Пуск») |
| `MindTrace-2.1.0-portable.exe` | Переносная сборка; запуск без установки |
| `MindTrace-2.1.0-win-x64.zip` | Архив «распаковал и запустил» |
| `MindTrace-2.1.0-source.zip` | Пакет исходного кода (для разработки) |

Если Windows SmartScreen сообщает «Неизвестный издатель», выберите «Выполнить в любом случае» (неподписанная локальная / открытая сборка — это ожидаемо).

## Конфигурация

Путь: **Настройки → Совместимый с OpenAI интерфейс**

| Предустановка | Базовый URL (справочно) | Рекомендуемая модель |
|------|------------------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` (или `deepseek-v4-pro`; укажите идентификатор модели, а не отображаемое имя) |
| Tongyi Qianwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama локально | `http://127.0.0.1:11434/v1` | например `llama3.2` |
| Пользовательский | Любой совместимый шлюз | Свой |

Рекомендации:

1. После ввода ключа API нажмите **Проверить соединение**  
2. Рекомендуемая температура `0.2–0.4` (структурированные сводки стабильнее)  
3. Если хотите использовать распознавание изображений со снимков экрана

## Участие

Приветствуются обращения и запросы на слияние. Если в репозитории есть CONTRIBUTING.md, SECURITY.md или CODE_OF_CONDUCT.md, следуйте этим документам.

## Лицензия

В этом репозитории нет файла LICENSE, поэтому лицензия не указана.
