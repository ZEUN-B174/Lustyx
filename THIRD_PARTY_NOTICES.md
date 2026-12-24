# Third-Party Notices

이 문서는 Lustyx (`.lx`) 저장소(`web/`, `docs/`, `lustyx-vscode/`, `assets/`, `installer/` 등)에서 사용 중인 외부 라이브러리, 폰트 및 배포 빌드 도구의 출처와 라이선스를 정리합니다.

- **소스 코드·인터프리터·VS Code 확장·문서 텍스트:** [MIT License](LICENSE) (`Copyright (c) 2026 ZEUN (ZEUN-B174)`)
- **마스코트·로고·브랜딩 이미지 에셋:** 자체 저작물(1st-party, All Rights Reserved + 2차 창작 가이드라인) — [docs/mascot.md](docs/mascot.md#라이선스--2차-창작-가이드라인) 참조
- **외부 런타임 CDN 라이브러리·웹폰트 및 배포 빌드 도구:** 각 업스트림 라이선스를 따름 (아래 1절·4절 참조)

---

## 1. CDN으로 런타임 로드하는 외부 라이브러리 (저장소 미포함)

저장소에 소스가 직접 커밋되어 있지 않으며, 웹 플레이그라운드(`web/dist/playground/`) 실행 시 사용자의 브라우저가 CDN에서 직접 내려받습니다.

| 구성 요소 | 버전 | 사용 위치 | 출처 / CDN URL | 라이선스 | 비고 |
| --- | --- | --- | --- | --- | --- |
| **Pyodide** | `0.27.5` | `web/src/playground/worker.js` | `https://cdn.jsdelivr.net/pyodide/v0.27.5/full/` ([github.com/pyodide/pyodide](https://github.com/pyodide/pyodide)) | **MPL-2.0** (Mozilla Public License 2.0) | Pyodide 자체는 MPL-2.0이며, 내부에 포함된 CPython·Emscripten 런타임 및 번들 패키지는 각 업스트림 라이선스(PSF-2.0, MIT/NCSA 등)를 따릅니다. 본 저장소는 Pyodide 원본 파일을 수정·재배포하지 않습니다. |
| **Monaco Editor** | `0.52.2` | `web/src/playground/monaco-lustyx.js` | `https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs` ([github.com/microsoft/monaco-editor](https://github.com/microsoft/monaco-editor)) | **MIT License** | Copyright (c) Microsoft Corporation. CDN 로드 실패 시 기본 `<textarea>` 에디터로 폴백됩니다. |
| **Pretendard Variable** | `v1.3.9` | `web/build.py`, `web/src/playground/index.html` | `https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css` ([github.com/orioncactus/pretendard](https://github.com/orioncactus/pretendard)) | **SIL Open Font License 1.1** | Dynamic Subset 웹폰트로 로드됩니다. 저장소에 미포함이며 오프라인·CDN 차단 시 로컬/시스템 폰트로 폴백됩니다. |
| **JetBrains Mono** | 최신 Google Fonts | `web/build.py`, `web/src/playground/index.html` | `https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Noto+Sans+Tifinagh&display=swap` ([github.com/JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono)) | **SIL Open Font License 1.1** | Google Fonts CDN에서 로드됩니다. 저장소에 미포함이며 오프라인·CDN 차단 시 로컬/시스템 고정폭 폰트로 폴백됩니다. |
| **Noto Sans Tifinagh** | 최신 Google Fonts | `web/build.py`, `web/src/playground/index.html` | `https://fonts.googleapis.com/css2?family=Noto+Sans+Tifinagh&display=swap` ([github.com/notofonts/tifinagh](https://github.com/notofonts/tifinagh)) | **SIL Open Font License 1.1** | 마스코트 티피나그(Tifinagh, `U+2D30`–`U+2D7F`) 표기 렌더링용 폴백 웹폰트입니다. JetBrains Mono와 단일 Google Fonts 요청으로 통합 로드되며, `unicode-range` 기반으로 티피나그 문자가 나타날 때만 다운로드됩니다. |

---

## 2. 폰트 (저장소 직접 포함 없음)

`web/src/styles/velvet.css` 및 `web/src/playground/monaco-lustyx.js`의 `font-family` 선언에는 아래 폰트 이름이 나열되어 있습니다.

- 산세리프: `Pretendard Variable` (jsDelivr CDN, Dynamic Subset — 위 1절 참조), `Pretendard`, `SUIT`, `Noto Sans KR`, `Noto Sans Tifinagh` (Google Fonts CDN — 위 1절 참조), 시스템 기본 폰트
- 고정폭: `JetBrains Mono` (Google Fonts CDN — 위 1절 참조), `Cascadia Code`, `Fira Code`, `D2Coding`, `Noto Sans Tifinagh` (Google Fonts CDN — 위 1절 참조), 시스템 모노스페이스 폰트

저장소에는 **폰트 파일(`.woff2`, `.ttf`, `.otf` 등)이 포함되어 있지 않습니다.** `Pretendard Variable`, `JetBrains Mono`, `Noto Sans Tifinagh`는 브라우저가 각 CDN에서 직접 내려받으며(모두 SIL OFL-1.1), 오프라인·CDN 차단 시 사용자의 OS 또는 브라우저에 설치된 로컬 폰트로 폴백됩니다.

---

## 3. 저장소 직접 포함 파일 (프로젝트 자체 작성 · MIT License)

아래 파일들은 외부 패키지나 파일을 그대로 복사하지 않고 본 프로젝트 내에서 직접 작성·생성된 자산으로, 프로젝트의 [MIT License](LICENSE) 하에 배포됩니다. 또한 `lustyx/` 코어(`pyproject.toml` `dependencies = []`)와 `lustyx-vscode/` 확장(`node_modules` 미사용)에는 외부 런타임 패키지 의존성이 없습니다.

| 파일 경로 | 설명 | 라이선스 |
| --- | --- | --- |
| `web/src/playground/coi-serviceworker.js` | GitHub Pages용 경량 Cross-Origin Isolation Service Worker (`SharedArrayBuffer` 활성화) | MIT License (프로젝트 포함) |
| `lustyx-vscode/icons/lustyx-dark.svg`<br>`lustyx-vscode/icons/lustyx-light.svg`<br>`web/dist/assets/lustyx-dark.svg`<br>`assets/lustyx-file.ico` | 하트 모양 `.lx` 언어·파일 아이콘 | MIT License (프로젝트 포함) |
| `web/build.py` (인라인 SVG)<br>`web/src/playground/index.html` (인라인 SVG)<br>`web/src/playground/playground.css` (data URI SVG) | Play, Stop, Search, Menu, Close, File, Layers, External Link, Download, Select Chevron 등 기본 기하 도형 UI 아이콘 | MIT License (프로젝트 포함) |

---

## 4. 배포 바이너리 및 설치 마법사 빌드 도구

저장소 소스 및 웹 런타임에는 포함되지 않으나, GitHub Releases의 독립 실행 파일 및 Windows 설치 마법사 빌드 시점(`.github/workflows/release.yml`)에 사용되며 결과물 바이너리에 런타임·표시 요소가 포함될 수 있는 도구입니다.

| 도구 | 버전 | 사용 위치 | 라이선스 | 배포 시 유의 사항 |
| --- | --- | --- | --- | --- |
| **Nuitka** | `4.4.3` | `.github/workflows/release.yml` (독립 실행 파일 컴파일) | **AGPLv3 + Nuitka Runtime Library Exception** (`LICENSE-RUNTIME.txt`, [github.com/Nuitka/Nuitka](https://github.com/Nuitka/Nuitka)) | Nuitka는 v4.0부터 라이선스가 Apache-2.0에서 AGPLv3로 변경되었습니다. 다만 `LICENSE-RUNTIME.txt`의 **Runtime Library Exception** 조항 덕분에 Nuitka로 컴파일된 결과물(`lustyx.exe`, `lustyx`)에는 AGPLv3가 전염되지 않으며 MIT 라이선스로 배포할 수 있습니다. 컴파일된 바이너리 내부에 Nuitka 런타임 코드가 포함되므로 본 고지를 유지합니다. |
| **Inno Setup** | `6` | `.github/workflows/release.yml`, `installer/windows/lustyx.iss` (Windows 설치 마법사 빌드) | **Inno Setup License** ([jrsoftware.org/files/is/license.txt](https://jrsoftware.org/files/is/license.txt)) | 생성된 인스톨러를 배포할 때 제품 문서에 출처를 표기할 의무는 없으나, 인스톨러 바이너리(정보 창 등)에 기본 포함된 저작권 고지와 웹사이트 주소를 임의로 제거하거나 변경하지 않아야 합니다. |

---

## 5. 관련 문서

- [LICENSE](LICENSE) — Lustyx 본체 MIT License
- [lustyx-vscode/LICENSE](lustyx-vscode/LICENSE) — VS Code 확장 MIT License
- [docs/mascot.md](docs/mascot.md) — 공식 마스코트 에르헤 알릴리(Erxe Alili) 안내
