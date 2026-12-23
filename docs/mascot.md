# 공식 마스코트 — 에르헤 알릴리 (Erxe Alili)

![에르헤 알릴리 (Erxe Alili) 프로필](../assets/erxe-alili-profile.png)

**에르헤 알릴리(Erxe Alili)**는 Lustyx (`.lx`) 프로젝트의 공식 마스코트입니다.

---

## 기본 프로필

| 항목 | 내용 |
| --- | --- |
| 이름 | 에르헤 알릴리 |
| 언어별 표기 | **EN** Erxe Alili / **JA** エルヘ・アリリ / **BER** ⴻⵔⵅⴻ ⴰⵍⵉⵍⵉ |
| 생일 | 1994년 1월 26일 |
| 사망일 | 2026년 12월 1일 |
| 사인 | <details><summary>스포일러</summary>자살</details> |
| 성별 | 트랜스여성 |
| 성향 | 스위치 |
| MBTI | INFP |
| 역할 | Lustyx (`.lx`) 공식 마스코트 |
| 프로젝트 내 적용 요소 | Windows 실행 파일 아이콘(`lustyx.exe`), VS Code 확장 메인 아이콘, VS Code 테마(`Alili Dark`) & 공식 문서 `Alili Edition` |

---

## 개요

사후에 자신이 만든 난해한 프로그래밍 언어의 화신이 된 인간. 유지보수와 기능 추가 등등 다양한 업무를 담당한다.

---

## 외형

현재 프로필 이미지(`logo.png`) 기준 시각적 특징입니다.

- **헤어**: 보라색 단발에 끝부분 블루 그라데이션과 시안(청록) 하이라이트
- **눈**: 하트 모양 동공이 들어간 핑크·마젠타 눈동자
- **헤일로**: 위쪽에 하트 고리가 달린 복숭아빛 헤일로
- **초커 / 칼라**: 금색 버클과 시안 테두리가 포인트인 검은 칼라(초커)

---

## 전신 일러스트

> **준비 중:** 전신 일러스트는 추후 추가될 예정입니다.

---

## 상세 설정 (추후 업데이트 예정)

- **성격**: *(작성 예정)*
- **취향**: *(작성 예정)*
- **배경 설정**: *(작성 예정)*
- **대표 대사**: *(작성 예정)*

---

## Lustyx 코드로 만나보기

```lustyx
foreplay {
    role Mascot {
        exposed touch name
        exposed touch birthday
        exposed touch gender
        exposed touch dynamic
        exposed touch mbti

        exposed pose moan_as() {
            climax m"{self.name} ({self.birthday} / {self.gender} / {self.dynamic} / {self.mbti})"
        }
    }

    touch alili = Mascot("에르헤 알릴리 (Erxe Alili)", "1994-01-26", "트랜스여성", "스위치", "INFP")
    moan(alili)
} aftercare
```

---

## 라이선스 & 2차 창작 가이드라인

에르헤 알릴리(Erxe Alili) 캐릭터 및 관련 공식 이미지 에셋은 소스 코드(MIT License)와 구분하여 원작자가 권리를 보유(**All Rights Reserved**)하되, **개방적인 2차 창작 가이드라인**을 따릅니다.

### 자유롭게 허용 (사전 허가 불필요)
- 팬아트, 일러스트, 만화, 소설, 영상, 코스프레, 밈, 팬 게임 등 **비상업적 2차 창작·수정·공유**
- 개인·동인 서클·인디 창작자 규모의 **소규모 수익화** (동인 행사 부스, 소량 굿즈, 후원 연동, 인디 작품 등)
- **출처 표기 (권장·자유):** `Lustyx` 또는 `Erxe Alili (Lustyx)` *(개인 닉네임 표기 불필요, 링크 선택)*
- **팬아트 태그 (권장·선택):** SNS 등에 공유하실 때 **`#ErxeFanart`** 태그를 달아 주시면 환영합니다!

### 하지 말아 주세요
- **공식 사칭 금지:** 공식 Lustyx 프로젝트의 제작물이나 공식 승인·보증을 받은 것처럼 오인되게 하는 행위
- **공식 원본 에셋 무단 재판매·도용 금지:** `logo.png` 등 공식 원본 이미지 파일 자체를 그대로 재판매하거나 상업적 스톡 등으로 재배포하는 행위
- **혐오·차별·악의적 훼손 금지:** 캐릭터 정체성에 대한 혐오 표현, 비하, 괴롭힘, 타인의 권리를 침해하거나 원작 이미지를 악의적으로 훼손하는 용도
- **대규모·기업 상업적 이용:** 법인·기업 차원의 상업적 활용, 라이선스 사업, 광고 캠페인 등은 사전 문의·협의가 필요합니다.

### 적용 대상 공식 에셋

| 파일 경로 | 용도 | 라이선스 |
| --- | --- | --- |
| `logo.png` | 공식 마스코트 에르헤 알릴리(Erxe Alili) 원본 이미지 (4096×4096) | All Rights Reserved + 2차 창작 가이드라인 |
| `assets/erxe-alili-profile.png` | 문서(`docs/mascot.md`, `web/dist/assets/`)용 마스코트 프로필 이미지 | All Rights Reserved + 2차 창작 가이드라인 |
| `assets/lustyx.ico` | Windows 실행 파일(`lustyx.exe`)·설치 마법사·웹 파비콘(`favicon.ico`) | All Rights Reserved + 2차 창작 가이드라인 |
| `lustyx-vscode/icons/lustyx-icon.png` | VS Code 확장 메인 아이콘·웹 파비콘(`favicon.png`) | All Rights Reserved + 2차 창작 가이드라인 |
| `web/src/assets/og-docs.png` | 공식 문서 Open Graph / Twitter 미리보기 이미지 | All Rights Reserved + 2차 창작 가이드라인 |
| `web/src/assets/og-playground.png` | 웹 플레이그라운드 Open Graph / Twitter 미리보기 이미지 | All Rights Reserved + 2차 창작 가이드라인 |
