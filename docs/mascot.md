# 공식 마스코트 — 에르헤 알릴리 (Erxe Alili)

![에르헤 알릴리 (Erxe Alili) 프로필](../assets/erxe-alili-profile.png)

**에르헤 알릴리(Erxe Alili)**는 Lustyx (`.lx`) 프로젝트의 공식 마스코트입니다.

---

## 기본 프로필

| 항목 | 내용 |
| --- | --- |
| 이름 | 에르헤 알릴리 (Erxe Alili) |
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
