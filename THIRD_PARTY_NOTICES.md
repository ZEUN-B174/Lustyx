# Third-Party Notices & Asset Licenses

이 문서는 Lustyx (`.lx`) 저장소(`web/`, `docs/`, `lustyx-vscode/`, `assets/`, `installer/` 등)에서 사용 중인 외부 라이브러리, 폰트, 아이콘, 이미지 에셋 및 배포 빌드 도구의 출처와 라이선스를 정리합니다.

- **소스 코드·인터프리터·VS Code 확장·문서 텍스트:** [MIT License](LICENSE) (`Copyright (c) 2026 ZEUN (ZEUN-B174)`)
- **마스코트·로고·브랜딩 이미지 에셋:** **All Rights Reserved + 2차 창작 가이드라인** (코드 MIT 라이선스와 구분, 아래 4절 및 [docs/mascot.md](docs/mascot.md) 참조)
- **외부 런타임 CDN 라이브러리 및 배포 빌드 도구:** 각 업스트림 라이선스를 따름 (아래 1절·5절 참조)

---

## 1. CDN으로 런타임 로드하는 외부 라이브러리 (저장소 미포함)

저장소에 소스가 직접 커밋되어 있지 않으며, 웹 플레이그라운드(`web/dist/playground/`) 실행 시 사용자의 브라우저가 CDN에서 직접 내려받습니다.

| 구성 요소 | 버전 | 사용 위치 | 출처 / CDN URL | 라이선스 | 비고 |
| --- | --- | --- | --- | --- | --- |
| **Pyodide** | `0.27.5` | `web/src/playground/worker.js` | `https://cdn.jsdelivr.net/pyodide/v0.27.5/full/` ([github.com/pyodide/pyodide](https://github.com/pyodide/pyodide)) | **MPL-2.0** (Mozilla Public License 2.0) | Pyodide 자체는 MPL-2.0이며, 내부에 포함된 CPython·Emscripten 런타임 및 번들 패키지는 각 업스트림 라이선스(PSF-2.0, MIT/NCSA 등)를 따릅니다. 본 저장소는 Pyodide 원본 파일을 수정·재배포하지 않습니다. |
| **Monaco Editor** | `0.52.2` | `web/src/playground/monaco-lustyx.js` | `https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs` ([github.com/microsoft/monaco-editor](https://github.com/microsoft/monaco-editor)) | **MIT License** | Copyright (c) Microsoft Corporation. CDN 로드 실패 시 기본 `<textarea>` 에디터로 폴백됩니다. |

---

## 2. 폰트 (외부 로드·재배포 없음)

`web/src/styles/velvet.css` 및 `web/src/playground/monaco-lustyx.js`의 `font-family` 선언에는 아래 폰트 이름이 나열되어 있습니다.

- 산세리프: `Pretendard Variable`, `Pretendard`, `SUIT`, `Noto Sans KR`, 시스템 기본 폰트
- 고정폭: `JetBrains Mono`, `Cascadia Code`, `Fira Code`, `D2Coding`, 시스템 모노스페이스 폰트

저장소에는 **폰트 파일(`.woff2`, `.ttf`, `.otf` 등)이 포함되어 있지 않으며**, `@font-face` / `@import` / Google Fonts 등 외부 폰트 CDN 요청도 없습니다. 사용자의 OS 또는 브라우저에 이미 설치된 로컬 폰트만 지정하므로 별도 폰트 복제·재배포 라이선스 고지 의무는 없습니다.

---

## 3. 저장소 직접 포함 파일 (프로젝트 자체 작성 · MIT License)

아래 파일들은 외부 패키지나 파일을 그대로 복사하지 않고 본 프로젝트 내에서 직접 작성·생성된 자산으로, 프로젝트의 [MIT License](LICENSE) 하에 배포됩니다. 또한 `lustyx/` 코어(`pyproject.toml` `dependencies = []`)와 `lustyx-vscode/` 확장(`node_modules` 미사용)에는 외부 런타임 패키지 의존성이 없습니다.

| 파일 경로 | 설명 | 라이선스 |
| --- | --- | --- |
| `web/src/playground/coi-serviceworker.js` | GitHub Pages용 경량 Cross-Origin Isolation Service Worker (`SharedArrayBuffer` 활성화) | MIT License (프로젝트 포함) |
| `lustyx-vscode/icons/lustyx-dark.svg`<br>`lustyx-vscode/icons/lustyx-light.svg`<br>`web/dist/assets/lustyx-dark.svg`<br>`assets/lustyx-file.ico` | 하트 모양 `.lx` 언어·파일 아이콘 | MIT License (프로젝트 포함) |
| `web/build.py` (인라인 SVG)<br>`web/src/playground/index.html` (인라인 SVG)<br>`web/src/playground/playground.css` (data URI SVG) | Play, Stop, Search, Menu, Close, File, Layers, External Link, Download, Select Chevron 등 기본 기하 도형 UI 아이콘 | MIT License (프로젝트 포함) |

---

## 4. 마스코트·로고·이미지 에셋 (2차 창작 가이드라인 — 코드 MIT와 구분)

아래 이미지 에셋 및 **에르헤 알릴리(Erxe Alili)** 캐릭터 관련 권리는 **코드·문서의 MIT 라이선스와 구분**하여 원작자가 보유합니다(**All Rights Reserved**). 다만 개방적인 **2차 창작 가이드라인**에 따라 팬 여러분의 자유로운 창작을 환영합니다.

- **자유롭게 허용 (사전 허가 불필요):**
  - 팬아트, 일러스트, 만화, 소설, 영상, 코스프레, 밈, 팬 게임 등 모든 형태의 **비상업적 2차 창작·공유·수정**
  - 개인·동인 서클·인디 창작자 규모의 **소규모 수익화**(동인 행사 부스, 소량 굿즈, 후원 연동, 인디 작품 등)
- **출처 표기 (권장·자유):** `Lustyx` 또는 `Erxe Alili (Lustyx)` *(개인 닉네임 표기 불필요, 저장소 링크 `https://github.com/ZEUN-B174/Lustyx` 선택)*
- **팬아트 태그 (권장·선택):** SNS 등에 팬아트를 공유할 때 `#ErxeFanart` 태그를 함께 달아 주시면 환영합니다.
- **제한 사항:**
  - **공식 사칭 금지:** 공식 Lustyx 프로젝트가 제작·승인·보증한 것처럼 오인되게 하는 이용 금지
  - **공식 원본 에셋 무단 재배포·재판매 금지:** `logo.png`, `assets/erxe-alili-profile.png` 등 공식 원본 파일 자체를 그대로 굿즈·스톡·유료 상품 등으로 재판매하거나 도용하는 행위 금지
  - **혐오·차별·악의적 훼손 금지:** 캐릭터 정체성에 대한 혐오 표현, 비하, 괴롭힘, 타인의 권리를 침해하거나 원작 이미지를 악의적으로 훼손하는 용도 금지
  - **대규모·기업 상업적 이용:** 법인·기업 차원의 상업적 활용, 라이선스 사업, 광고 캠페인 등은 별도 문의·협의 필요

| 파일 경로 | 용도 | 라이선스 |
| --- | --- | --- |
| `logo.png` | 공식 마스코트 에르헤 알릴리(Erxe Alili) 원본 이미지 (4096×4096) | All Rights Reserved + 2차 창작 가이드라인 |
| `assets/erxe-alili-profile.png` | 문서(`docs/mascot.md`, `web/dist/assets/`)용 마스코트 프로필 이미지 | All Rights Reserved + 2차 창작 가이드라인 |
| `assets/lustyx.ico` | Windows 실행 파일(`lustyx.exe`)·설치 마법사·웹 파비콘(`favicon.ico`) | All Rights Reserved + 2차 창작 가이드라인 |
| `lustyx-vscode/icons/lustyx-icon.png` | VS Code 확장 메인 아이콘·웹 파비콘(`favicon.png`) | All Rights Reserved + 2차 창작 가이드라인 |
| `web/src/assets/og-docs.png` | 공식 문서 Open Graph / Twitter 미리보기 이미지 | All Rights Reserved + 2차 창작 가이드라인 |
| `web/src/assets/og-playground.png` | 웹 플레이그라운드 Open Graph / Twitter 미리보기 이미지 | All Rights Reserved + 2차 창작 가이드라인 |

---

## 5. 배포 바이너리 및 설치 마법사 빌드 도구

저장소 소스 및 웹 런타임에는 포함되지 않으나, GitHub Releases의 독립 실행 파일 및 Windows 설치 마법사 빌드 시점(`.github/workflows/release.yml`)에 사용되며 결과물 바이너리에 런타임·표시 요소가 포함될 수 있는 도구입니다.

| 도구 | 버전 | 사용 위치 | 라이선스 | 배포 시 유의 사항 |
| --- | --- | --- | --- | --- |
| **Nuitka** | `4.4.3` | `.github/workflows/release.yml` (독립 실행 파일 컴파일) | **AGPLv3 + Nuitka Runtime Library Exception** (`LICENSE-RUNTIME.txt`, [github.com/Nuitka/Nuitka](https://github.com/Nuitka/Nuitka)) | Nuitka는 v4.0부터 라이선스가 Apache-2.0에서 AGPLv3로 변경되었습니다. 다만 `LICENSE-RUNTIME.txt`의 **Runtime Library Exception** 조항 덕분에 Nuitka로 컴파일된 결과물(`lustyx.exe`, `lustyx`)에는 AGPLv3가 전염되지 않으며 MIT 라이선스로 배포할 수 있습니다. 컴파일된 바이너리 내부에 Nuitka 런타임 코드가 포함되므로 본 고지를 유지합니다. |
| **Inno Setup** | `6` | `.github/workflows/release.yml`, `installer/windows/lustyx.iss` (Windows 설치 마법사 빌드) | **Inno Setup License** ([jrsoftware.org/files/is/license.txt](https://jrsoftware.org/files/is/license.txt)) | 생성된 인스톨러를 배포할 때 제품 문서에 출처를 표기할 의무는 없으나, 인스톨러 바이너리(정보 창 등)에 기본 포함된 저작권 고지와 웹사이트 주소를 임의로 제거하거나 변경하지 않아야 합니다. |

---

## 6. 관련 문서

- [LICENSE](LICENSE) — Lustyx 본체 MIT License
- [lustyx-vscode/LICENSE](lustyx-vscode/LICENSE) — VS Code 확장 MIT License
- [docs/mascot.md](docs/mascot.md) — 공식 마스코트 에르헤 알릴리(Erxe Alili) 안내
