# 04. 객체지향 (`Role` · 상속 · `Contract`)

Lustyx는 클래스 기반 객체지향 모델인 **`role` / `dom role`**과 인터페이스 규약인 **`contract`**를 제공합니다.

---

## 1. 역할 (`role`) vs 주인 역할 (`dom role`), 핵심 용어 및 단일 상속 (`sub`)

Lustyx의 객체지향은 주종(Dom/Sub) 관계에 빗댄 용어를 사용합니다.

| 키워드 / 용어 | 어원 · 의미 | 설명 |
| --- | --- | --- |
| **`dom role`** | **dominant role** (지배/상위 역할) | 상속을 허용하는 **주인 클래스**(기존 OOP의 부모 클래스에 해당) |
| **`sub`** | **submissive** (복종/하위 역할) | 주인 `dom role`을 상속받는 **하인 클래스**(기존 OOP의 자식 클래스에 해당) |
| **`obey`** | 복종 (오버라이드) | 하인 클래스에서 주인 클래스의 메서드를 재정의할 때 붙이는 수식어 |
| **`master`** | 주인 호출 프록시 | 하인 클래스 내부에서 주인 클래스의 메서드를 호출할 때 사용 (`master.메서드(...)`) |
| **`contract` / `submits_to`** | 규약 / 복종 서약 | `role`이 반드시 공개 구현해야 할 메서드 규약 및 이행 선언 |

- **`role Name { ... }`**: 단독 인스턴스화를 위한 일반 역할입니다. 다른 `role`의 주인 클래스가 될 수 없습니다.
- **`dom role DomRole { ... }`**: 상속을 허용하는 주인 클래스입니다.
- **`role SubRole sub DomRole { ... }`**: `sub` 키워드로 하나의 `dom role`을 상속받습니다(모듈을 거친 `mod.DomRole` 표기도 가능). 일반 `role`을 `sub`로 상속하려 하면 **`LustTypeError`**가 발생합니다.
- 다단계 상속 시 중간 하인 클래스도 `dom role MidRole sub DomRole { ... }`로 선언해야 합니다.

---

## 2. 필드 선언, `init` 생성자, 자동 생성자

`role` 본문 내부에 선언할 수 있는 멤버는 **필드(`touch`/`chastity`)**와 **메서드(`pose`)**뿐입니다.

- **미선언 필드 대입 금지**: 모든 인스턴스·정적 필드는 반드시 `role` 본문에서 미리 선언해야 합니다. `init` 내부나 외부에서 선언되지 않은 필드에 `self.x = 1` 형태로 대입하면 **`LustRuntimeError`**가 발생합니다.
- **명시적 생성자 (`init`)**: `pose init(...) { ... }`를 정의하면 `RoleName(...)` 호출 시 실행됩니다(위치·키워드 인자·기본값 모두 지원). `init()`은 값을 반환할 수 없으며, `dry` 이외의 값을 `climax expr`로 반환하면 **`LustTypeError`**가 발생합니다(단독 `climax`는 허용).
- **자동 생성자**: 본인 `role`과 상위 `dom role` 체인 어디에도 상속 가능한(비-`locked`) `init`이 없을 때만 가장 위 주인 `dom role`부터 접근 제어(`exposed`, `intimate`, `locked`)와 무관하게 선언된 모든 **인스턴스 가변(`touch`) 필드** 순서대로 인자를 받아 자동 초기화합니다. (상위에 비-`locked` `init`이 있으면 그 `init`을 상속하며, `locked pose init`은 상속되지 않고 건너뜁니다. 생성 후 외부에서 `intimate`/`locked` 필드에 접근하면 그대로 `BoundaryViolationError`가 발생합니다.)
  - `chastity`(상수)와 `freeuse`(정적) 필드는 자동 생성자 매개변수에서 제외됩니다.
  - 비-`locked`(`exposed`/`intimate`) 필드를 하위 `role`이 같은 이름으로 다시 선언하면 중복 매개변수 없이 해당 슬롯이 갱신(또는 `chastity`로 재선언 시 제외)됩니다.
  - `locked` 필드는 타 클래스의 슬롯과 완전히 격리되므로 상위/하위의 비-`locked` 슬롯을 덮어쓰거나 제거하지 않습니다. 다만 상속 계층에 **동명의 격리(`locked`) 가변 필드가 중복**되면 인자 전달이 모호하므로 기본 호출 `Role()`만 허용되며, 인자를 전달하면 **`LustTypeError`**가 발생합니다(`pose init(...)` 직접 정의 필요).
  - 생략한 필드는 선언 시 지정한 기본값(미지정 시 `dry`)을 유지하며, 키워드 인자(`Servant(devotion=80, name="Aria")`)도 지원합니다.

```lustyx
foreplay {
    dom role Servant {
        exposed touch name
        exposed touch devotion = 100
        locked touch internal_id = 1
    }

    role Maid sub Servant {
        exposed touch title = "Velvet Maid"
    }

    touch m = Maid("Aria", title="Head Maid")
    moan(m.name, m.devotion, m.title)   // Aria 100 Head Maid
} aftercare
```

---

## 3. 문자열화 훅 (`moan_as`)

`exposed pose moan_as() { climax "..." }`를 정의하면 `moan(inst)`, `m"{inst}"`, `String(inst)` 호출 시 자동으로 실행됩니다.

- 반드시 `exposed`여야 하며 필수 매개변수 없이 호출 가능해야 합니다(`LustTypeError`).
- 반환값은 반드시 `String`이어야 합니다(`LustTypeError`).

```lustyx
foreplay {
    role Card {
        exposed touch suit
        exposed touch rank

        exposed pose moan_as() {
            climax m"[{self.suit} {self.rank}]"
        }
    }

    touch c = Card("Spade", "A")
    moan(m"뽑은 카드: {c}")
} aftercare
```

---

## 4. 접근 제어 (노출 `exposed` · 친밀 `intimate` · 잠금 `locked`)

모든 필드와 메서드 앞에는 최대 1개의 접근 제어자를 붙일 수 있습니다(생략 시 기본값 `exposed`). 접근 규칙을 어기면 **`BoundaryViolationError`**가 발생합니다.

| 접근 제어자 | 접근 가능 범위 | 비고 |
| --- | --- | --- |
| `exposed` | 어디서나 접근 가능 (기본값) | 인스턴스·`role` 외부 공개 |
| `intimate` | 선언한 `role`과 이를 상속한 하인 `role` 내부 | 외부 직접 접근 불가 |
| `locked` | 선언한 그 `role` 본인의 메서드 내부만 | **상속 계층 간에도 완전 격리** (주인·하인 클래스가 동명의 `locked` 필드를 각자 독립 보관 가능) |

```lustyx
foreplay {
    dom role Servant {
        locked touch collar_code = 1111
        intimate touch manor = "Velvet Manor"

        exposed pose check_master_code() {
            climax self.collar_code
        }
    }

    role Maid sub Servant {
        locked touch collar_code = 9999

        exposed pose check_both() {
            climax m"{self.manor}: maid={self.collar_code}, servant={self.check_master_code()}"
        }
    }

    touch m = Maid()
    moan(m.check_both())   // Velvet Manor: maid=9999, servant=1111
} aftercare
```

---

## 5. 공용 정적 멤버 (`freeuse`), 복종 오버라이드 (`obey`), 주인 호출 (`master`)

### 정적 멤버 (`freeuse`)
- `freeuse touch` / `freeuse chastity` / `freeuse pose`으로 클래스 레벨 정적 필드·메서드를 선언합니다.
- `RoleName.attr` 또는 `inst.attr`로 접근할 수 있습니다.
- `freeuse` 메서드 내부에는 `self`와 `master`가 바인딩되지 않으며, 같은 `role`의 다른 정적 멤버는 이름만으로 바로 참조할 수 있습니다.
- 제약: `freeuse`는 `obey`, `init`, `moan_as`와 함께 쓸 수 없으며(`LustSyntaxError`), 상속 계층을 포함해 인스턴스 메서드와 정적 메서드의 이름을 겹쳐 선언할 수 없습니다(`DisobedienceError`).

### 오버라이드 (`obey`)와 주인 호출 (`master`)
- 하인 `role`에서 주인 `dom role`의 비-`locked` 메서드를 재정의할 때 `obey` 수식어를 명시할 수 있습니다.
- 주인 `dom role`에 오버라이드 가능한 메서드가 없거나 `locked` 메서드에 `obey`를 붙이면 **`DisobedienceError`**가 발생합니다.
- 메서드 내부에서 **`master.메서드(...)`**로 주인 클래스의 오버라이드된 메서드를 호출할 수 있습니다. (`master`는 반드시 `.메서드`와 함께 써야 하며, 주인 클래스의 `locked` 메서드는 호출할 수 없습니다.)

```lustyx
foreplay {
    dom role Counter {
        freeuse touch created = 0
        exposed touch value = 0

        pose init(v = 0) {
            self.value = v
            Counter.created harder
        }

        exposed pose label() {
            climax m"val={self.value}"
        }
    }

    role TaggedCounter sub Counter {
        exposed touch tag = "main"

        pose init(v = 0, tag = "main") {
            master.init(v)
            self.tag = tag
        }

        exposed obey pose label() {
            climax m"[{self.tag}] {master.label()}"
        }
    }

    touch tc = TaggedCounter(42, "vip")
    moan(tc.label(), "| 총 생성:", Counter.created)
} aftercare
```

---

## 6. 규약 (`contract` / `submits_to`, 인터페이스)

`contract`는 `role`이 반드시 구현해야 하는 공개(`exposed`) 메서드 시그니처를 정의합니다.

- `contract Name { [exposed] pose method(a, b = 1) }` 형식으로 메서드 규약만 선언할 수 있습니다.
- `role SubRole submits_to C1, C2 { ... }` 선언 시점에 즉시 규약 준수 여부를 검증합니다(상속받은 `contract`도 누적 검증).
  - 미구현, 비공개(`intimate`/`locked`), 매개변수 수 비호환 시 **`ContractBreachError`**가 발생합니다.
  - 구현 메서드는 규약보다 더 많은 선택 매개변수를 가지거나 필수 매개변수가 더 적은 것은 허용됩니다(`impl_min <= sig_min` 및 `impl_max >= sig_max`).
- `inst fits ContractName`으로 특정 인스턴스가 해당 `contract`를 이행하는지 판별할 수 있습니다.

```lustyx
foreplay {
    contract Renderable {
        exposed pose render(indent = 0)
    }

    role Badge submits_to Renderable {
        exposed touch text

        exposed pose render(indent = 0) {
            climax " ".pant(indent) + m"<{self.text}>"
        }
    }

    touch b = Badge("v1.0")
    moan(b fits Renderable, b.render(2))
} aftercare
```
