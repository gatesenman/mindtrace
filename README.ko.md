# mindtrace

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

知迹 MindTrace — 로컬 우선 Windows 활동 타임라인과 개인 지식 베이스

知迹 MindTrace — 로컬 우선 Windows 활동 타임라인과 개인 지식 베이스

## 스크린샷

![대시보드](screenshots/05-dashboard.png)

*대시보드*

![타임라인](screenshots/06-timeline.png)

*타임라인*

![지식 베이스](screenshots/07-knowledge.png)

*지식 베이스*

![채팅](screenshots/08-chat.png)

*채팅*

![설정](screenshots/10-settings.png)

*설정*

![대시보드, 어두운 테마](screenshots/11-dashboard-dark.png)

*대시보드, 어두운 테마*

## 설치

산출물 디렉터리: `dist/`

| 파일 | 설명 |
|------|------|
| `MindTrace-2.1.0-setup.exe` | **NSIS 설치 프로그램**(간체 중국어, 디렉터리 선택 가능, 데스크톱 / 시작 메뉴 바로 가기) |
| `MindTrace-2.1.0-portable.exe` | 포터블 빌드. 설치 없이 실행 |
| `MindTrace-2.1.0-win-x64.zip` | 압축을 풀어 쓰는 버전 |
| `MindTrace-2.1.0-source.zip` | 소스 패키지(개발용) |

Windows SmartScreen이 '알 수 없는 게시자'라고 하면 '그래도 실행'을 고르세요(로컬 / 오픈 소스 빌드가 코드 서명되지 않은 것은 정상입니다).

## 구성

경로: **설정 → OpenAI 호환 인터페이스**

| 프리셋 | Base URL(참고) | 권장 모델 |
|------|------------------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash`(또는 `deepseek-v4-pro`. 표시 이름이 아니라 모델 ID를 넣으세요) |
| 통의천문 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama 로컬 | `http://127.0.0.1:11434/v1` | 예: `llama3.2` |
| 사용자 지정 | 호환 가능한 임의 게이트웨이 | 직접 지정 |

제안:

1. API 키를 넣은 뒤 **연결 테스트**를 클릭하세요  
2. 온도는 `0.2–0.4`를 권장합니다(구조화된 요약이 더 안정적입니다)  
3. 스크린샷 이미지 인식을 쓰려면

## 기여

이슈와 풀 리퀘스트를 환영합니다. 저장소에 CONTRIBUTING.md, SECURITY.md 또는 CODE_OF_CONDUCT.md가 있으면 해당 문서를 따라 주세요.

## 라이선스

이 저장소에는 LICENSE 파일이 없어 라이선스가 지정되지 않았습니다.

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

