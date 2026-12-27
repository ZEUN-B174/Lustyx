'use strict';

/**
 * Lustyx (.lx) v1.4.1 Language Metadata
 * Aligned with lustyx/ (errors.py, lexer.py, values.py, interpreter.py).
 */

const kw = (label, category, detail, doc, example = '', deprecated = false) => ({
  label,
  category,
  detail,
  doc,
  example,
  deprecated,
});

const KEYWORDS = {
  foreplay: kw('foreplay', '구조', '메인 진입점 블록 (foreplay { ... } aftercare)', '스크립트의 유일한 메인 실행 진입점을 엽니다(파일 최상위에 최대 1개). `invite`로 불러온 모듈의 `foreplay`는 건너뛰며, 끝에 `aftercare`를 생략하면 `NoAftercareWarning`이 발생합니다.', 'foreplay {\n    moan("hello")\n} aftercare'),
  aftercare: kw('aftercare', '구조', 'foreplay 블록 종료 애프터케어 키워드', '`foreplay { ... }` 메인 블록을 정중히 닫습니다.', 'foreplay {\n    moan("done")\n} aftercare'),
  touch: kw('touch', '선언', '가변 변수 또는 role 필드 선언', '렉시컬 스코프에 가변 변수를 선언합니다. 초기값을 생략하면 `dry`로 초기화됩니다.', 'touch x = 10\ntouch empty'),
  chastity: kw('chastity', '선언', '불변 상수 또는 role 상수 필드 선언', '초기값(`= expr`)이 필수이며 재선언·재대입 시 `ChastityViolationError`가 발생합니다.', 'chastity PI = 3.14159'),
  hard: kw('hard', '상수', '참 (Boolean true)', '논리 참 리터럴입니다. 숫자 `1`과는 엄격히 구분됩니다.', 'touch ok = hard'),
  soft: kw('soft', '상수', '거짓 (Boolean false)', '논리 거짓 리터럴입니다. 숫자 `0`과는 엄격히 구분됩니다.', 'touch done = soft'),
  dry: kw('dry', '상수', '값 없음 (Null / None)', '값이 비어 있음을 나타내는 리터럴입니다. `x fits Dry`로 판별합니다.', 'touch val = dry'),
  or: kw('or', '연산자', '단락 논리 OR', '왼쪽이 Truthy면 왼쪽 값을, 아니면 오른쪽 식의 값을 반환합니다.', 'touch name = raw_name or "Guest"'),
  and: kw('and', '연산자', '단락 논리 AND', '왼쪽이 Falsy면 왼쪽 값을, Truthy면 오른쪽 식의 값을 반환합니다.', 'probe ready and count > 0 { moan("ok") }'),
  not: kw('not', '연산자', '논리 부정 NOT', '피연산자의 진릿값을 반전한 `Bool`을 반환합니다.', 'probe not valid { safeword }'),
  in: kw('in', '연산자', '컬렉션/문자열/Scar 포함 검사 및 caress 순회', '`List`, `Dict`(키), `Harem`, `String`, `Scar`에 대한 포함 여부를 검사합니다.', 'probe "a" in ["a", "b"] { moan("found") }'),
  fits: kw('fits', '연산자', '타입 / 예외 / role / contract 판별', '`expr fits Type|ErrorType|Role|Contract` 형태로 검사합니다.', 'probe err fits HardLimitError { moan("missing") }'),
  edging: kw('edging', '범위', '반개구간 범위 [start, end) (시작 생략 시 0)', '시작값 이상 끝값 미만의 정수 범위를 만듭니다. 시작값을 생략하면 `0`부터 시작합니다(`edging 5` == `0 edging 5`).', 'caress i in edging 5 { moan(i) }'),
  till: kw('till', '범위', '폐구간 범위 [start, end] (시작 생략 시 0)', '시작값 이상 끝값 이하의 정수 범위를 만듭니다. 시작값을 생략하면 `0`부터 시작합니다(`till 5` == `0 till 5`).', 'caress i in 1 till 5 { moan(i) }'),
  all_the_way: kw('all_the_way', '범위', '[Deprecated] 폐구간 범위 [start, end] — 대신 till 사용 권장', '⚠️ **지원 중단 예정 (Deprecated)**: `till`의 하위 호환 별칭으로, 향후 메이저 버전에서 제거될 수 있습니다. 신규 코드에서는 `till`을 사용하세요. 시작값을 생략하면 `0`부터 시작합니다.', 'caress i in 1 till 5 { moan(i) }', true),
  pace: kw('pace', '범위', '범위 보폭(step) 지정', '`edging`, `till`, `all_the_way` 뒤에 정수 보폭을 지정합니다 (`0` 불가).', 'touch evens = till 8 pace 2'),
  roleplay_as: kw('roleplay_as', '연산자', '[Deprecated] 명시적 형변환 — 대신 as 사용 권장', '⚠️ **지원 중단 예정 (Deprecated)**: 롤플레이(형변환)의 구 문법으로, 향후 메이저 버전에서 제거될 수 있습니다. 신규 코드에서는 `expr as Type`을 사용하세요.', 'touch n = "42" as Number', true),
  probe: kw('probe', '제어문', '조건문 (if)', '조건이 Truthy일 때 블록을 실행합니다.', 'probe x > 0 {\n    moan(x)\n}'),
  deny: kw('deny', '제어문', '대체 분기 (else / deny probe / fantasy 기본 분기)', '`probe`의 else/elif 분기 또는 `fantasy`의 기본 분기로 사용합니다.', 'probe ok { moan("yes") } deny { moan("no") }'),
  tease: kw('tease', '제어문', '[Deprecated] 조건문 (if) — 대신 probe 사용 권장', '⚠️ **지원 중단 예정 (Deprecated)**: `probe`의 하위 호환 별칭으로, 향후 메이저 버전에서 제거될 수 있습니다. 신규 코드에서는 `probe`를 사용하세요.', 'probe x > 0 {\n    moan(x)\n}', true),
  rough: kw('rough', '제어문', '[Deprecated] 대체 분기 (else / fantasy 기본 분기) — 대신 deny 사용 권장', '⚠️ **지원 중단 예정 (Deprecated)**: `deny`의 하위 호환 별칭으로, 향후 메이저 버전에서 제거될 수 있습니다. 신규 코드에서는 `deny`를 사용하세요.', 'probe ok { moan("yes") } deny { moan("no") }', true),
  fantasy: kw('fantasy', '제어문', '값 분기문 (switch / match)', '대상 값을 각 `scene`의 후보 값과 `==` 비교해 일치하는 첫 분기를 실행합니다.', 'fantasy code {\n    scene 200, 201 { moan("OK") }\n    deny { moan("Other") }\n}'),
  scene: kw('scene', '제어문', 'fantasy 분기 케이스', '쉼표(`,`)로 여러 후보 값을 지정할 수 있습니다.', 'scene 1, 2 { moan("low") }'),
  thrust: kw('thrust', '제어문', '조건 반복문 (while)', '조건이 Truthy인 동안 반복합니다. 기본 100,000회 초과 시 `IgnoredSafewordError`.', 'thrust n > 0 {\n    n gentler\n}'),
  caress: kw('caress', '제어문', '컬렉션/범위 순회 (for)', '`List`, `Dict`, `Harem`, `String`, 범위 표현식을 순회합니다. 2변수 형태도 지원하며, 기본 `max_thrust`(100,000회) 초과 시 `IgnoredSafewordError`가 발생합니다.', 'caress idx, v in ["a", "b"] { moan(idx, v) }'),
  deeper: kw('deeper', '제어문', '다음 반복으로 건너뛰기 (continue)', '가장 가까운 `thrust`/`caress` 루프의 다음 회차로 진행합니다.', 'probe i % 2 == 0 { deeper }'),
  safeword: kw('safeword', '제어문', '반복문 즉시 탈출 (break)', '가장 가까운 `thrust`/`caress` 루프를 즉시 종료합니다.', 'probe i >= 10 { safeword }'),
  pose: kw('pose', '선언', '함수(포지션) 또는 role/contract 메서드 선언', '함수(포지션) 및 `role`/`contract` 메서드를 선언합니다. 매개변수 기본값과 키워드 인자 호출을 지원하며, 기본 반환값은 `dry`입니다.', 'pose add(a, b = 1) {\n    climax a + b\n}'),
  position: kw('position', '선언', '[Deprecated] 함수/메서드 선언 — 대신 pose 사용 권장', '⚠️ **지원 중단 예정 (Deprecated)**: `pose`의 하위 호환 별칭으로, 향후 메이저 버전에서 제거될 수 있습니다(`Position` 타입명과 포지션 용어는 유지). 신규 코드에서는 `pose`를 사용하세요.', 'pose add(a, b = 1) {\n    climax a + b\n}', true),
  one_night: kw('one_night', '선언', '[Deprecated] 익명 함수 (람다) — 대신 (x) -> ... / x -> ... 사용 권장', '⚠️ **지원 중단 예정 (Deprecated)**: 원나잇(익명 함수)의 구 문법으로, 향후 메이저 버전에서 제거될 수 있습니다. 신규 코드에서는 키워드 없이 `x -> x * 2` 또는 `(a, b) -> a + b`를 사용하세요.', 'touch dbl = x -> x * 2', true),
  climax: kw('climax', '제어문', '함수 값 반환 또는 foreplay 종료 코드 반환 (return)', '함수(`pose`/화살표 람다)에서 값을 반환하거나, `foreplay` 블록에서 종료 코드(`0..255`, 생략 시 `0`)로 종료합니다. 뒤따르는 문장이 있으면 `PrematureClimaxError`.', 'climax total'),
  beg: kw('beg', '예외', '예외 처리 시작 블록 (try)', '예외가 발생할 수 있는 코드를 감쌉니다. `punish` 또는 `soothe`가 필수입니다.', 'beg {\n    risky()\n} punish (err) {\n    whimper(err)\n}'),
  punish: kw('punish', '예외', '예외 포착 블록 (catch / except)', '특정 예외 타입(`punish (Err1, Err2 as e)`) 또는 전체(`punish (e)`)를 `Scar` 객체로 포착합니다.', 'punish (HardLimitError as err) {\n    moan(err.kind)\n}'),
  soothe: kw('soothe', '예외', '항상 실행되는 정리 블록 (finally)', '예외 여부와 무관하게 실행됩니다. 내부에서 바깥으로 탈출하는 `climax`/`safeword`/`deeper`는 금지됩니다.', 'soothe {\n    lock.untie()\n}'),
  as: kw('as', '연산자', '명시적 형변환 (`expr as Type`) 및 별칭 지정 (`invite ... as`, `punish (... as err)`)', '표현식에서는 롤플레이 형변환(`String`/`Number`/`Bool`/`List`/`Harem`)으로, `invite`/`punish`에서는 별칭 지정으로 사용합니다.', 'touch n = "42" as Number\ninvite "std/pleasure" as p'),
  spank: kw('spank', '예외', '예외 발생 또는 재발생 (throw / raise)', '`spank expr`는 `Scar`면 원본 재발생, 그 외엔 `SpankError`를 던집니다. `punish` 내 단독 `spank`는 원본 예외를 재발생합니다.', 'spank "허용되지 않은 상태"'),
  harder: kw('harder', '연산자', '숫자 대상 1 증가 문장 (`x harder`)', '변수, 리스트 요소, `role` 가변 필드를 1 증가시킵니다(같은 줄 필수).', 'count harder'),
  gentler: kw('gentler', '연산자', '숫자 대상 1 감소 문장 (`x gentler`)', '변수, 리스트 요소, `role` 가변 필드를 1 감소시킵니다(같은 줄 필수).', 'count gentler'),
  dom: kw('dom', 'OOP', '상속 가능한 주인 클래스 수식어 (`dom role`, dominant role)', '`dominant role`을 뜻하며, `dom role`로 선언된 주인 클래스만 `sub`로 상속할 수 있습니다.', 'dom role Servant {\n    exposed touch name\n}'),
  role: kw('role', 'OOP', '클래스 선언 (`role`)', '필드(`touch`/`chastity`)와 메서드(`pose`)를 갖는 클래스를 선언합니다.', 'role Maid {\n    exposed touch name\n}'),
  sub: kw('sub', 'OOP', '단일 상속 (`role SubRole sub DomRole`, submissive)', '`submissive`를 뜻하며, 주인 클래스(`dom role`)를 상속받는 하인 클래스를 선언합니다.', 'role Maid sub Servant { }'),
  submits_to: kw('submits_to', 'OOP', 'contract 규약 이행 선언', '쉼표로 구분된 하나 이상의 `contract` 메서드를 모두 `exposed`로 구현해야 합니다.', 'role Bot submits_to Greeter { }'),
  contract: kw('contract', 'OOP', '인터페이스 규약 선언 (`contract`)', '`role`이 반드시 `exposed`로 구현해야 할 메서드 시그니처를 정의합니다.', 'contract Greeter {\n    exposed pose greet(who)\n}'),
  exposed: kw('exposed', '접근제어', '공개 접근 제어자 (기본값)', '외부, 하인 클래스, 내부 어디서나 접근할 수 있습니다.', 'exposed touch name = "Aria"'),
  intimate: kw('intimate', '접근제어', '상속 내부 접근 제어자 (protected)', '선언한 `role`과 이를 상속한 하인 `role` 내부에서만 접근할 수 있습니다.', 'intimate touch manor = "Velvet Manor"'),
  locked: kw('locked', '접근제어', '비공개 접근 제어자 (private / 모듈 비공개)', '`role`에서는 본인 클래스 전용(주인·하인 클래스 간 완전 격리), 모듈 최상위(`foreplay` 바깥)에서는 외부 `invite` 비공개를 의미합니다.', 'locked touch collar_code = 1234'),
  obey: kw('obey', 'OOP', '주인 dom role 메서드 오버라이드 수식어', '주인 `dom role`에 오버라이드 가능한(비-`locked`) 메서드가 없으면 `DisobedienceError`가 발생합니다.', 'obey exposed pose serve() { }'),
  freeuse: kw('freeuse', 'OOP', '정적(클래스 레벨) 멤버 수식어', '`RoleName.member` 형태로 접근하는 클래스 정적 필드·메서드를 선언합니다.', 'freeuse touch count = 0'),
  self: kw('self', 'OOP', '현재 인스턴스 참조', '`role` 인스턴스 메서드 및 `init` 내부에서 현재 인스턴스를 가리킵니다.', 'self.name = name'),
  master: kw('master', 'OOP', '주인 dom role 메서드 호출 프록시 (`master.method(...)`)', '하인 클래스에서 오버라이드한 주인 클래스의 메서드를 호출할 때 사용합니다(`master.` 형태 전용).', 'master.init(name)'),
  invite: kw('invite', '모듈', '모듈 불러오기 (`invite "path" [as alias]`)', '표준 모듈(`std/*`)이나 `.lx` 파일 모듈을 가져옵니다.', 'invite "std/session" as s'),
  from: kw('from', '모듈', '선택적 멤버 가져오기 (`from "path" invite ...`)', '모듈에서 지정한 공개 심볼만 현재 스코프에 직접 바인딩합니다.', 'from "std/pleasure" invite (PI, smooth)'),
};

const SPECIAL_VARS = {
  self: {
    label: 'self',
    detail: '현재 role 인스턴스 참조',
    doc: '`role` 인스턴스 메서드와 `init` 생성자 내부에서 현재 객체에 바인딩됩니다.',
    example: 'self.score += 10',
  },
  master: {
    label: 'master',
    detail: '주인 dom role 메서드 호출 프록시',
    doc: '하인 `role`의 인스턴스 메서드 내부에서 `master.메서드(...)` 형태로 주인 클래스의 비-`locked` 메서드를 호출합니다.',
    example: 'master.init(name)',
  },
};

const SPECIAL_METHODS = {
  init: {
    label: 'init',
    signature: 'pose init(...)',
    detail: 'role 생성자 메서드',
    doc: '`Role(...)` 인스턴스화 시 자동 호출됩니다. 생략하면 가장 위 주인 `dom role`부터 접근 제어(`exposed`/`intimate`/`locked`)와 무관하게 선언된 모든 인스턴스 가변(`touch`) 필드 순서대로 채우는 자동 생성자가 동작합니다(`chastity`/`freeuse` 제외). 비-`dry` 값을 반환하면 `LustTypeError`가 발생합니다(단독 `climax` 허용).',
    example: 'pose init(name, devotion = 100) {\n    self.name = name\n    self.devotion = devotion\n}',
  },
  moan_as: {
    label: 'moan_as',
    signature: 'exposed pose moan_as()',
    detail: '문자열 변환 커스텀 훅 (toString)',
    doc: '`moan(inst)`, `m"{inst}"`, `inst as String`에서 자동 호출됩니다. `exposed`여야 하며 필수 매개변수 없이 `String`을 반환해야 합니다.',
    example: 'exposed pose moan_as() {\n    climax m"<User {self.name}>"\n}',
  },
};

const CAST_TYPES = {
  String: { label: 'String', detail: '문자열로 변환 (`as String` / `String(x)`)', doc: '모든 값을 Lustyx 문자열 표현으로 변환합니다(`moan_as()` 지원). `String(x)` 형태로 직접 호출하거나 고차 함수에 넘길 수 있으며, 인자 생략 시 `""`를 반환합니다.' },
  Number: { label: 'Number', detail: '숫자로 변환 (`as Number` / `Number(x)`)', doc: '`Bool`(1/0), `Number`, 숫자 형태 문자열을 정/실수로 변환합니다. `Number(x)` 형태로 직접 호출하거나 고차 함수에 넘길 수 있으며, 인자 생략 시 `0`을 반환합니다.' },
  Bool: { label: 'Bool', detail: '불리언으로 변환 (`as Bool` / `Bool(x)`)', doc: 'Falsy 8종(`dry`, `soft`, `0`, `0.0`, `""`, `[]`, `{}`, 빈 `harem()`)은 `soft`, 나머지는 `hard`. `Bool(x)` 형태로 직접 호출하거나 고차 함수에 넘길 수 있으며, 인자 생략 시 `soft`를 반환합니다.' },
  List: { label: 'List', detail: '리스트로 변환 (`as List` / `List(x)`)', doc: '`List`, `Harem`, `Dict`(키 리스트), `String`(문자 리스트)을 `List`로 변환합니다. `List(x)` 형태로 직접 호출하거나 고차 함수에 넘길 수 있으며, 인자 생략 시 `[]`를 반환합니다.' },
  Harem: { label: 'Harem', detail: '하렘(집합)으로 변환 (`as Harem` / `Harem(x)`)', doc: '`List`, `Harem`, `Dict`(키 기준), `String`(문자 기준)을 `Harem`으로 변환합니다. `Harem(x)` 형태로 직접 호출하거나 고차 함수에 넘길 수 있으며, 인자 생략 시 `harem()`을 반환합니다.' },
};

const FITS_TYPES = {
  Dry: { label: 'Dry', detail: '빈 값 타입 (`dry`)', doc: '`x fits Dry`는 `x == dry`인지 검사합니다.' },
  Bool: { label: 'Bool', detail: '불리언 타입 (`hard`/`soft`)', doc: '불리언 값인지 검사합니다. `Bool(x)`로 형변환 호출 가능(인자 생략 시 `soft`).' },
  Number: { label: 'Number', detail: '정수/실수 숫자 타입', doc: '숫자(`Bool` 제외)인지 검사합니다. `Number(x)`로 형변환 호출 가능(인자 생략 시 `0`).' },
  String: { label: 'String', detail: '문자열 타입', doc: '문자열인지 검사합니다. `String(x)`로 형변환 호출 가능(인자 생략 시 `""`).' },
  List: { label: 'List', detail: '리스트 타입', doc: '리스트인지 검사합니다. `List(x)`로 형변환 호출 가능(인자 생략 시 `[]`).' },
  Dict: { label: 'Dict', detail: '딕셔너리 타입', doc: '딕셔너리인지 검사합니다.' },
  Harem: { label: 'Harem', detail: '삽입 순서 보존 집합 타입', doc: '`harem()` 객체인지 검사합니다. `Harem(x)`로 형변환 호출 가능(인자 생략 시 `harem()`).' },
  Position: { label: 'Position', detail: '함수/람다/메서드 타입', doc: '호출 가능한 함수/메서드인지 검사합니다.' },
  Role: { label: 'Role', detail: '클래스(role) 정의 객체 타입', doc: '`role` 또는 `dom role` 자체인지 검사합니다.' },
  Contract: { label: 'Contract', detail: '규약(contract) 객체 타입', doc: '`contract` 정의 객체인지 검사합니다.' },
  Scar: { label: 'Scar', detail: '예외 포착 객체(Scar) 타입', doc: '`punish`에서 포착된 `Scar` 객체인지 검사합니다.' },
  Module: { label: 'Module', detail: '모듈 네임스페이스 타입', doc: '`invite`로 불러온 모듈 객체인지 검사합니다.' },
  Cuffs: { label: 'Cuffs', detail: '뮤텍스 락 타입', doc: '`cuffs()` 뮤텍스 객체인지 검사합니다.' },
  Partner: { label: 'Partner', detail: '단일 워커 타입', doc: '`partner()` 워커 객체인지 검사합니다.' },
  Orgy: { label: 'Orgy', detail: '워커 스레드 풀 타입', doc: '`orgy()` 풀 객체인지 검사합니다.' },
  Type: { label: 'Type', detail: '내장 타입 객체 자체', doc: '`Number`, `String` 등 내장 타입 상수 객체인지 검사합니다.' },
  ErrorType: { label: 'ErrorType', detail: '예외 타입 객체 자체', doc: '`HardLimitError` 등 예외 타입 상수 객체인지 검사합니다.' },
};

const err = (label, parent, catchable, detail, doc) => ({
  label,
  parent,
  catchable,
  detail,
  doc,
});

const ERROR_TYPES = {
  LustError: err('LustError', null, false, '모든 Lustyx 예외의 최상위 클래스', '직접 포착 대상이 아닌 루트 기반 예외입니다.'),
  LustSyntaxError: err('LustSyntaxError', 'LustError', false, '렉싱/파싱 문법 오류', '실행 전 구문 검사 단계에서 발생하므로 `punish`로 포착되지 않습니다.'),
  LustRuntimeError: err('LustRuntimeError', 'LustError', true, '일반 런타임 오류 기반 클래스', '모든 런타임 예외의 부모입니다.'),
  LustNameError: err('LustNameError', 'LustRuntimeError', true, '미정의 식별자/모듈 멤버 오류', '정의되지 않은 변수, 함수, 모듈 멤버 또는 `master` 메서드를 참조할 때 발생합니다.'),
  LustTypeError: err('LustTypeError', 'LustRuntimeError', true, '타입·호출 규약 불일치 오류', '연산자 타입 불일치, 인자 개수/키워드 오류, 잘못된 `as`/`fits` 대상 시 발생합니다.'),
  TabooKeyError: err('TabooKeyError', 'LustTypeError', true, '금기된 Dict 키 / Harem 요소 / collar 열쇠 타입', '`String`, `Number`(NaN 제외), `Bool`, `dry` 외의 값을 키나 `Harem` 원소로 쓰거나 `collar(NaN)`을 호출하면 발생합니다.'),
  TooDeepError: err('TooDeepError', 'LustRuntimeError', true, '인덱스 범위 초과 오류', '`List`/`String` 인덱싱 또는 `List.pull_out(idx)`가 범위를 벗어나면 발생합니다.'),
  OverstimulatedError: err('OverstimulatedError', 'LustRuntimeError', true, '호출/표현식 중첩 깊이 초과', '함수 재귀 깊이(`max_depth`, 기본 150) 또는 중첩 한도를 초과하면 발생합니다.'),
  RangeLimitError: err('RangeLimitError', 'LustRuntimeError', true, '범위 리스트 생성 상한 초과', '`edging`/`till` 리스트 원소 수가 `max_range`(기본 100,000)를 초과하면 발생합니다.'),
  DryCollectionError: err('DryCollectionError', 'LustRuntimeError', true, '빈 컬렉션 연산 오류', '빈 리스트에 `pleasure.bottom()`, `peak()`, `pick()` 등을 호출할 때 발생합니다.'),
  DryPullOutError: err('DryPullOutError', 'DryCollectionError', true, '빈 리스트 pull_out() 오류', '빈 리스트에서 `pull_out()`을 호출할 때 발생합니다.'),
  HardLimitError: err('HardLimitError', 'LustRuntimeError', true, '존재하지 않는 키/요소 접근 오류', '`Dict`에 없는 키를 `d[k]`/`unfasten(k)`하거나 `Harem`에 없는 요소를 `banish()`할 때 발생합니다.'),
  ChastityViolationError: err('ChastityViolationError', 'LustRuntimeError', true, '상수/예약 이름 침범 오류', '`chastity` 상수 재선언·재대입 또는 전역 예약 타입·예외명(42종) 가리기 시 발생합니다.'),
  CollarViolationError: err('CollarViolationError', 'ChastityViolationError', true, 'collar 잠금 위반 오류', '`collar()`로 잠긴 컬렉션 수정, 영구 잠금 해제, 틀린 열쇠 `uncollar()` 시 발생합니다.'),
  PrematureClimaxError: err('PrematureClimaxError', 'LustRuntimeError', true, 'climax 뒤 도달 불가 코드 실행 오류', '같은 블록 내 `climax` 뒤에 문장이 남아 있으면 발생합니다.'),
  IgnoredSafewordError: err('IgnoredSafewordError', 'LustRuntimeError', true, 'thrust/caress/skim 상한 초과 오류', '`thrust`/`caress` 루프 또는 `smut.skim()` 줄 수가 `max_thrust`(기본 100,000회)를 초과하면 발생합니다.'),
  TangledBondageError: err('TangledBondageError', 'LustRuntimeError', true, '데드락/타임아웃/락 해제 오류', '`cuffs` 셀프 데드락·타임아웃·비소유자 해제, `partner`/`orgy.finish()` 타임아웃·자기 대기 시 발생합니다.'),
  SpankError: err('SpankError', 'LustRuntimeError', true, '사용자 명시 예외 (`spank expr`)', '`spank` 문장으로 발생시킨 명시적 예외입니다.'),
  BoundaryViolationError: err('BoundaryViolationError', 'LustRuntimeError', true, '접근 제어 경계 위반', '`intimate`/`locked` 멤버 또는 모듈 `locked` 심볼에 무단 접근 시 발생합니다.'),
  ContractBreachError: err('ContractBreachError', 'LustRuntimeError', true, 'contract 규약 미이행', '`role`이 `submits_to`로 선언한 `contract` 메서드를 미구현·비공개·인자 불일치로 구현 시 발생합니다.'),
  DisobedienceError: err('DisobedienceError', 'LustRuntimeError', true, 'obey / 정적 메서드 충돌 오류', '상위에 없는 메서드에 `obey` 지정 또는 정적/인스턴스 메서드 이름 충돌 시 발생합니다.'),
  ModuleInviteError: err('ModuleInviteError', 'LustRuntimeError', true, '모듈 불러오기 실패', '모듈 파일 없음, 문법 오류 포함, 미존재 멤버 `from ... invite` 시 발생합니다.'),
  CircularInviteError: err('CircularInviteError', 'ModuleInviteError', true, '순환 모듈 invite 감지', '모듈 간 순환 참조가 감지되면 발생합니다.'),
  BlindfoldedError: err('BlindfoldedError', 'LustRuntimeError', true, '@blindfold 예외 은폐 래퍼', '`@blindfold` 함수/메서드에서 탈출한 예외의 위치·원인·스택을 가린 예외입니다.'),
  PillowtalkError: err('PillowtalkError', 'LustRuntimeError', true, 'JSON 직렬화/역직렬화 오류', '`std/pillowtalk`의 `murmur()` 또는 `decipher()` 실패 시 발생합니다.'),
  SmutError: err('SmutError', 'LustRuntimeError', true, '텍스트 파일 I/O · 경로 오류', '`std/smut`의 파일 읽기/쓰기/삭제 실패, 빈 경로·NUL 바이트, 크기 상한(10MB) 초과, UTF-8 디코딩 오류, 웹 워크스페이스 탈출 시 발생합니다.'),
  SwearError: err('SwearError', 'LustRuntimeError', true, 'swear() 단언 실패', '`swear(cond, msg)`의 조건이 Falsy일 때 발생합니다.'),
};

const DECORATORS = {
  gag: {
    label: 'gag',
    detail: 'moan() 출력 음소거 데코레이터',
    doc: '함수/메서드 실행 중 모든 `moan()` 출력을 음소거하고 하위 호출 및 `partner`/`orgy`에 전파합니다(`whimper`/`whisper`는 유지).',
    example: '@gag\npose quiet_work() {\n    moan("음소거됨")\n    climax "ok"\n}',
  },
  blindfold: {
    label: 'blindfold',
    detail: '예외 위치·원인·스택 은폐 데코레이터',
    doc: '탈출하는 모든 `LustRuntimeError`를 위치(`line`/`file`)와 스택 트레이스가 없는 `BlindfoldedError`로 바꿉니다.',
    example: '@blindfold\npose secret_op() {\n    spank "숨긴 원인"\n}',
  },
};

const bi = (label, signature, params, detail, doc, example, returnType = null) => ({
  label,
  signature,
  params: params.map((p) => (typeof p === 'string' ? { label: p, doc: '' } : p)),
  detail,
  doc,
  example,
  returnType,
});

const BUILTINS = {
  moan: bi('moan', 'moan(*args)', ['*args'], '표준 출력(stdout)', '인자들을 공백으로 이어 표준 출력에 출력합니다(`@gag` 안에서는 음소거).', 'moan("Hello", 42)', 'Dry'),
  whimper: bi('whimper', 'whimper(*args)', ['*args'], '표준 에러 출력(stderr)', '`[whimper] ` 접두어로 표준 에러에 출력합니다(`@gag` 무시).', 'whimper("경고:", err)', 'Dry'),
  whisper: bi('whisper', 'whisper(*args)', ['*args'], '디버그 로그 출력', '`[whisper] ` 접두어로 표준 출력에 기록합니다(`-q` 플래그 시 숨김).', 'whisper("state =", x)', 'Dry'),
  swallow: bi('swallow', 'swallow(prompt = "")', ['prompt = ""'], '표준 입력 한 줄 읽기', '프롬프트 출력 후 표준 입력 한 줄을 `String`으로 반환합니다.', 'touch name = swallow("이름: ")', 'String'),
  refractory: bi('refractory', 'refractory(ms)', ['ms'], '밀리초 대기 (sleep)', '지정한 밀리초(`ms >= 0`) 동안 실행을 일시 정지합니다.', 'refractory(100)', 'Dry'),
  taste: bi('taste', 'taste(x)', ['x'], '런타임 타입명 문자열 반환', '값의 타입 이름(`"Number"`, `"Harem"` 또는 `role` 이름)을 반환합니다.', 'moan(taste([1, 2]))', 'String'),
  harem: bi('harem', 'harem(iterable = [])', ['iterable?'], '삽입 순서 보존 Harem 생성', '`List`, `Harem`, `Dict`(키), `String`(문자)으로부터 중복 없는 `Harem`을 생성합니다.', 'touch s = harem([1, 2, 2])', 'Harem'),
  cuffs: bi('cuffs', 'cuffs()', [], '뮤텍스 락(Cuffs) 생성', '데드락·타임아웃 감지가 가능한 `Cuffs` 객체를 생성합니다.', 'touch lock = cuffs()', 'Cuffs'),
  partner: bi('partner', 'partner([name,] fn, *args, **kwargs)', ['name_or_fn', '*args'], '단일 백그라운드 워커 실행', '워커 스레드를 즉시 실행해 `Partner` 객체를 반환합니다(Pyodide에서는 `finish()` 시 지연 실행).', 'touch p = partner("w1", work, 10)', 'Partner'),
  orgy: bi('orgy', 'orgy(n_or_names = 2)', ['n_or_names = 2'], '워커 스레드 풀 생성', '정수(`>= 1`) 또는 파트너 이름 리스트로 `Orgy` 풀을 생성합니다.', 'touch pool = orgy(["Luna", "Aria"])', 'Orgy'),
  swear: bi('swear', 'swear(cond, msg = dry)', ['cond', 'msg = dry'], '단언문 (assert)', '`cond`가 Falsy이면 `SwearError`를 발생시키고, Truthy이면 `hard`를 반환합니다.', 'swear(x > 0, "양수 필요")', 'Bool'),
};

const mth = (label, signature, params, detail, doc, example = '', returnType = null, isProperty = false) => ({
  label,
  signature,
  params: params.map((p) => (typeof p === 'string' ? { label: p, doc: '' } : p)),
  detail,
  doc,
  example,
  returnType,
  isProperty,
});

const COLLAR_METHODS = (owner) => [
  mth('collar', 'collar([key])', ['key?'], '컬렉션 쓰기 잠금', '인자를 생략하면 절대 풀 수 없는 영구 잠금이 됩니다. 열쇠를 주면 `uncollar(key)`로만 풀 수 있습니다(`NaN`은 열쇠로 사용할 수 없으며 `TabooKeyError` 발생).', 'arr.collar("key")', owner),
  mth('uncollar', 'uncollar(key)', ['key'], '컬렉션 잠금 해제', '`collar(key)`와 일치하는 열쇠로 잠금을 풉니다(`hard`와 `1` 구분).', 'arr.uncollar("key")', owner),
  mth('is_collared', 'is_collared()', [], '잠금 상태 확인', '현재 `collar` 잠금 상태인지 `Bool`로 반환합니다.', 'arr.is_collared()', 'Bool'),
  mth('mirror', 'mirror()', [], '잠금 없는 얕은 복제본 반환', '잠금 상태와 무관하게 잠금이 풀린 새 복제본을 반환합니다.', 'touch cp = arr.mirror()', owner),
  mth('cleanse', 'cleanse()', [], '컬렉션 비우기', '모든 요소를 제거하고 `self`를 반환합니다(잠금 시 `CollarViolationError`).', 'arr.cleanse()', owner),
  mth('depth', 'depth()', [], '요소 개수 반환', '현재 컬렉션의 길이를 반환합니다.', 'arr.depth()', 'Number'),
];

const STRING_METHODS = () => [
  mth('scream', 'scream()', [], '대문자 변환', '모든 문자를 대문자로 바꿉니다.', '"velvet".scream()', 'String'),
  mth('purr', 'purr()', [], '소문자 변환', '모든 문자를 소문자로 바꿉니다.', '"VELVET".purr()', 'String'),
  mth('undress', 'undress(chars = dry)', ['chars = dry'], '양끝 공백/문자 제거 (strip)', '양끝의 공백 또는 지정 문자들을 제거합니다.', '"  hi  ".undress()', 'String'),
  mth('tear', 'tear(sep = dry)', ['sep = dry'], '구분자로 분할 (split)', '문자열을 분할해 `List`로 반환합니다(`sep == ""` 불가).', '"a,b,c".tear(",")', 'List'),
  mth('swap', 'swap(old, new)', ['old', 'new'], '문자열 치환 (replace)', '`old`를 `new`로 치환한 새 문자열을 반환합니다.', '"hello".swap("l", "L")', 'String'),
  mth('holds', 'holds(sub)', ['sub'], '부분 문자열 포함 여부', '`sub`가 포함되어 있으면 `hard`를 반환합니다.', '"velvet".holds("lve")', 'Bool'),
  mth('leads_with', 'leads_with(prefix)', ['prefix'], '접두사 확인', '`prefix`로 시작하면 `hard`를 반환합니다.', '"velvet".leads_with("vel")', 'Bool'),
  mth('trails_with', 'trails_with(suffix)', ['suffix'], '접미사 확인', '`suffix`로 끝나면 `hard`를 반환합니다.', '"velvet".trails_with("vet")', 'Bool'),
  mth('peel', 'peel(start = 0, end = dry)', ['start = 0', 'end = dry'], '부분 문자열 슬라이싱', '`[start:end]` 구간의 문자열을 반환합니다.', '"velvet".peel(0, 3)', 'String'),
  mth('muffle', 'muffle(mask = "*")', ['mask = "*"'], '공백 제외 문자 마스킹', '공백 외의 모든 문자를 `mask`로 가립니다.', '"secret".muffle("#")', 'String'),
  mth('pant', 'pant(n)', ['n'], '문자열 n번 반복', '문자열을 `n`번 반복합니다(최대 10,000,000자 제한).', '"ah!".pant(3)', 'String'),
  mth('depth', 'depth()', [], '문자열 길이 반환', '문자 개수를 반환합니다.', '"velvet".depth()', 'Number'),
];

const METHODS_BY_TYPE = {
  List: [
    mth('slide_in', 'slide_in(*items)', ['*items'], '끝에 요소 추가', '리스트 끝에 하나 이상의 요소를 추가하고 새 길이를 반환합니다.', 'arr.slide_in(3, 4)', 'Number'),
    mth('slip_in', 'slip_in(idx, item)', ['idx', 'item'], '지정 위치에 요소 삽입', '인덱스 `idx` 위치에 `item`을 삽입하고 새 길이를 반환합니다.', 'arr.slip_in(0, 99)', 'Number'),
    mth('pull_out', 'pull_out([idx])', ['idx?'], '요소 꺼내기 (pop)', '마지막 또는 `idx` 위치 요소를 제거해 반환합니다(빈 리스트 시 `DryPullOutError`).', 'touch x = arr.pull_out()'),
    mth('banish', 'banish(item)', ['item'], '일치하는 첫 요소 제거', '처음 일치하는 요소를 제거해 반환합니다(없으면 `LustRuntimeError`).', 'arr.banish("bad")'),
    mth('flip', 'flip()', [], '제자리 순서 뒤집기', '리스트 순서를 제자리에서 뒤집고 `self`를 반환합니다.', 'arr.flip()', 'List'),
    mth('tame', 'tame(key_fn = dry, reverse = soft)', ['key_fn = dry', 'reverse = soft'], '제자리 정렬 (sort)', '키 함수와 역순 옵션으로 제자리 정렬 후 `self`를 반환합니다. 정렬 중 원본 리스트가 수정되면 `LustRuntimeError`가 발생합니다.', 'arr.tame(x -> -x)', 'List'),
    mth('dress_up', 'dress_up(f)', ['f'], '요소 변환 (map)', '각 요소에 `f(x)`를 적용한 새 리스트를 반환합니다.', 'arr.dress_up(x -> x * 2)', 'List'),
    mth('seduce', 'seduce(f)', ['f'], '조건 필터링 (filter)', '`f(x)`가 Truthy인 요소만 모은 새 리스트를 반환합니다.', 'arr.seduce(x -> x > 0)', 'List'),
    mth('melt_into', 'melt_into(f, initial)', ['f', 'initial'], '누적 축약 (reduce)', '`acc = f(acc, x)`를 순서대로 적용해 최종 값을 반환합니다.', 'arr.melt_into((a, b) -> a + b, 0)'),
    mth('stroke', 'stroke(f)', ['f'], '요소별 순회 실행 (forEach)', '각 요소에 대해 `f(x)`를 호출하고 `dry`를 반환합니다.', 'arr.stroke(x -> moan(x))', 'Dry'),
    mth('holds', 'holds(item)', ['item'], '요소 포함 여부', '리스트에 `item`이 들어있으면 `hard`, 아니면 `soft`를 반환합니다.', 'arr.holds(42)', 'Bool'),
    mth('spot', 'spot(item)', ['item'], '요소 인덱스 탐색', '처음 일치하는 인덱스를 반환하고, 없으면 `-1`을 반환합니다.', 'arr.spot("a")', 'Number'),
    mth('lace', 'lace(sep = ", ")', ['sep = ", "'], '구분자로 문자열 연결 (join)', '모든 요소를 문자열로 변환해 `sep`로 이어 붙입니다.', 'arr.lace("-")', 'String'),
    mth('peel', 'peel(start = 0, end = dry)', ['start = 0', 'end = dry'], '부분 리스트 슬라이싱', '`[start:end]` 구간의 새 리스트를 반환합니다.', 'arr.peel(1, 3)', 'List'),
    mth('hold_back', 'hold_back(count = 1)', ['count = 1'], '끝 count개 제외한 새 리스트', '뒤에서 `count`개를 제외한 새 리스트를 반환합니다(빈 리스트/`count >= depth()` 시 `[]`).', 'arr.hold_back()', 'List'),
    ...COLLAR_METHODS('List'),
  ],
  Dict: [
    mth('kinks', 'kinks()', [], '키 리스트 반환', '모든 키를 삽입 순서대로 `List`로 반환합니다.', 'd.kinks()', 'List'),
    mth('desires', 'desires()', [], '값 리스트 반환', '모든 값을 삽입 순서대로 `List`로 반환합니다.', 'd.desires()', 'List'),
    mth('pairs', 'pairs()', [], '[키, 값] 쌍 리스트 반환', '모든 항목을 `[k, v]` 리스트의 리스트로 반환합니다.', 'd.pairs()', 'List'),
    mth('holds', 'holds(k)', ['k'], '키 존재 여부', '키 `k`가 존재하면 `hard`, 아니면 `soft`를 반환합니다.', 'd.holds("name")', 'Bool'),
    mth('peek', 'peek(k, default = dry)', ['k', 'default = dry'], '안전 키 조회', '키가 없어도 `HardLimitError` 없이 `default`를 반환합니다.', 'd.peek("port", 8080)'),
    mth('unfasten', 'unfasten(k)', ['k'], '키 삭제 후 값 반환', '키 `k`를 제거하고 값을 반환합니다(없으면 `HardLimitError`).', 'd.unfasten("temp")'),
    mth('entangle', 'entangle(other)', ['other'], '비파괴 딕셔너리 병합', '`other`를 덮어써서 만든 새 `Dict`를 반환합니다.', 'd.entangle({"port": 9000})', 'Dict'),
    mth('absorb', 'absorb(other)', ['other'], '제자리 딕셔너리 병합', '`other`의 항목을 현재 딕셔너리에 병합하고 `self`를 반환합니다.', 'd.absorb(extra)', 'Dict'),
    mth('seduce', 'seduce(f)', ['f'], '딕셔너리 필터링', '`f(k, v)`가 Truthy인 항목만 모은 새 `Dict`를 반환합니다.', 'd.seduce((k, v) -> v > 0)', 'Dict'),
    ...COLLAR_METHODS('Dict'),
  ],
  Harem: [
    mth('claim', 'claim(*items)', ['*items'], '요소 추가', '최소 1개 이상의 요소를 추가하고 `self`를 반환합니다.', 'h.claim("a", "b")', 'Harem'),
    mth('banish', 'banish(item)', ['item'], '요소 제거 (미존재 시 오류)', '요소를 제거하고 `self`를 반환합니다(없으면 `HardLimitError`).', 'h.banish("a")', 'Harem'),
    mth('release', 'release(item)', ['item'], '안전 요소 제거 (discard)', '요소가 있으면 제거 후 `hard`, 없으면 `soft`를 반환합니다.', 'h.release("a")', 'Bool'),
    mth('holds', 'holds(item)', ['item'], '포함 여부 확인', '요소가 들어 있으면 `hard`를 반환합니다.', 'h.holds("a")', 'Bool'),
    mth('lineup', 'lineup()', [], 'List로 변환', '삽입 순서를 유지한 `List`로 변환합니다.', 'h.lineup()', 'List'),
    mth('seduce', 'seduce(f)', ['f'], '요소 필터링', '`f(x)`가 Truthy인 요소만 담은 새 `Harem`을 반환합니다.', 'h.seduce(x -> x fits Number)', 'Harem'),
    mth('dress_up', 'dress_up(f)', ['f'], '요소 변환 (map)', '각 요소에 `f(x)`를 적용한 새 `Harem`을 반환합니다.', 'h.dress_up(x -> x * 2)', 'Harem'),
    mth('stroke', 'stroke(f)', ['f'], '요소 순회 실행', '각 요소에 `f(x)`를 실행하고 `dry`를 반환합니다.', 'h.stroke(x -> moan(x))', 'Dry'),
    mth('entangle', 'entangle(other)', ['other'], '합집합', '두 `Harem`의 합집합을 반환합니다.', 'a.entangle(b)', 'Harem'),
    mth('overlap', 'overlap(other)', ['other'], '교집합', '두 `Harem`의 교집합을 반환합니다.', 'a.overlap(b)', 'Harem'),
    mth('exclude', 'exclude(other)', ['other'], '차집합', '`self`에서 `other`를 뺀 차집합을 반환합니다.', 'a.exclude(b)', 'Harem'),
    mth('clash', 'clash(other)', ['other'], '대칭차집합', '둘 중 한쪽에만 있는 요소들의 새 `Harem`을 반환합니다.', 'a.clash(b)', 'Harem'),
    mth('bows_to', 'bows_to(other)', ['other'], '부분집합 여부', '`self`가 `other`의 부분집합이면 `hard`를 반환합니다.', 'a.bows_to(b)', 'Bool'),
    mth('dominates', 'dominates(other)', ['other'], '상위집합 여부', '`self`가 `other`의 상위집합이면 `hard`를 반환합니다.', 'a.dominates(b)', 'Bool'),
    ...COLLAR_METHODS('Harem'),
  ],
  String: [
    ...STRING_METHODS(),
  ],
  Scar: [
    mth('kind', 'kind', [], '예외 클래스 이름', '예: `"HardLimitError"`, `"SpankError"`.', 'err.kind', 'String', true),
    mth('message', 'message', [], '원본 에러 메시지', '위치 접두어 없는 순수 에러 메시지 문자열입니다.', 'err.message', 'String', true),
    mth('line', 'line', [], '발생 줄 번호', '에러 발생 줄 번호 또는 `dry`입니다.', 'err.line', 'Number', true),
    mth('file', 'file', [], '발생 파일 이름', '에러 발생 파일 경로/라벨 또는 `dry`입니다.', 'err.file', 'String', true),
    mth('trace', 'trace', [], '호출 스택 프레임 리스트', '`{"name", "file", "line"}` 딕셔너리의 리스트입니다.', 'err.trace', 'List', true),
    mth('trace_text', 'trace_text', [], '전체 스택 추적 문자열', '사람이 읽을 수 있는 전체 스택 트레이스 문자열입니다.', 'err.trace_text', 'String', true),
    ...STRING_METHODS(),
  ],
  Cuffs: [
    mth('tie_up', 'tie_up(timeout = 2.0)', ['timeout = 2.0'], '뮤텍스 잠금 획득', '셀프 데드락이나 타임아웃 시 `TangledBondageError`가 발생합니다.', 'lock.tie_up(2.0)', 'Dry'),
    mth('untie', 'untie()', [], '뮤텍스 잠금 해제', '비소유자나 미잠금 상태에서 해제 시 `TangledBondageError`가 발생합니다.', 'lock.untie()', 'Dry'),
  ],
  Partner: [
    mth('name', 'name', [], '워커 이름', '생성 시 지정했거나 자동 부여된 워커 이름입니다.', 'p.name', 'String', true),
    mth('status', 'status', [], '워커 상태 문자열', '`"active"`, `"satisfied"`, `"ruined"` 중 하나입니다.', 'p.status', 'String', true),
    mth('is_active', 'is_active()', [], '실행 중 여부', '아직 작업이 진행(대기) 중이면 `hard`를 반환합니다.', 'p.is_active()', 'Bool'),
    mth('is_satisfied', 'is_satisfied()', [], '성공 완료 여부', '오류 없이 완료되었으면 `hard`를 반환합니다.', 'p.is_satisfied()', 'Bool'),
    mth('is_ruined', 'is_ruined()', [], '실패 종료 여부', '예외로 실패했으면 `hard`를 반환합니다.', 'p.is_ruined()', 'Bool'),
    mth('finish', 'finish(timeout = dry)', ['timeout = dry'], '워커 완료 대기 및 결과 반환', '완료될 때까지 대기 후 반환값을 돌려줍니다(오류·타임아웃·자기대기 시 예외 발생).', 'touch res = p.finish(5.0)'),
  ],
  Orgy: [
    mth('partners', 'partners', [], '소속 파트너 이름 리스트', '워커 풀에 등록된 파트너 이름 리스트입니다.', 'pool.partners', 'List', true),
    mth('depth', 'depth()', [], '워커 풀 크기', '풀에 속한 파트너 스레드 수를 반환합니다.', 'pool.depth()', 'Number'),
    mth('dispatch', 'dispatch(fn, *args, **kwargs)', ['fn', '*args'], '비동기 작업 등록', '워커 풀 큐에 작업을 등록하고 `dry`를 반환합니다.', 'pool.dispatch(worker_fn, 10)', 'Dry'),
    mth('finish', 'finish(timeout = dry)', ['timeout = dry'], '모든 작업 완료 대기', '등록된 순서대로 결과 `List`를 반환합니다.', 'touch results = pool.finish(5.0)', 'List'),
  ],
};

const STDLIB = {
  'std/pleasure': {
    defaultAlias: 'pleasure',
    doc: '수학 상수 · 연산 · 무작위 표준 모듈',
    summary: '수학 상수 · 연산 · 무작위 표준 모듈',
    members: [
      mth('PI', 'PI', [], '원주율 π', '원주율 상수입니다.', 'pleasure.PI', 'Number', true),
      mth('E', 'E', [], '자연상수 e', '자연로그 밑 상수입니다.', 'pleasure.E', 'Number', true),
      mth('GOLDEN_RATIO', 'GOLDEN_RATIO', [], '황금비 φ', '(1 + √5) / 2 상수입니다.', 'pleasure.GOLDEN_RATIO', 'Number', true),
      mth('bare', 'bare(x)', ['x'], '절댓값', '숫자 `x`의 절댓값을 반환합니다.', 'pleasure.bare(-5)', 'Number'),
      mth('root', 'root(x)', ['x'], '제곱근', '0 이상 숫자의 제곱근을 반환합니다.', 'pleasure.root(16)', 'Number'),
      mth('escalate', 'escalate(x, y)', ['x', 'y'], '실수 거듭제곱 x^y', '`x`의 `y`제곱을 실수로 반환합니다.', 'pleasure.escalate(2, 3)', 'Number'),
      mth('floor_me', 'floor_me(x)', ['x'], '내림 정수', 'x 이하의 최대 정수를 반환합니다.', 'pleasure.floor_me(3.9)', 'Number'),
      mth('ceiling', 'ceiling(x)', ['x'], '올림 정수', 'x 이상의 최소 정수를 반환합니다.', 'pleasure.ceiling(3.1)', 'Number'),
      mth('smooth', 'smooth(x[, digits])', ['x', 'digits?'], '반올림', '지정한 소수 자릿수(생략 시 정수)로 반올림합니다.', 'pleasure.smooth(3.1415, 2)', 'Number'),
      mth('bottom', 'bottom(*nums | list)', ['*nums'], '최솟값', '숫자 가변 인자 또는 리스트의 최솟값을 반환합니다.', 'pleasure.bottom(3, 1, 2)', 'Number'),
      mth('peak', 'peak(*nums | list)', ['*nums'], '최댓값', '숫자 가변 인자 또는 리스트의 최댓값을 반환합니다.', 'pleasure.peak([3, 9, 2])', 'Number'),
      mth('restrain', 'restrain(v, lo, hi)', ['v', 'lo', 'hi'], '구간 클램프', '`v`를 `[lo, hi]` 범위로 제한합니다.', 'pleasure.restrain(120, 0, 100)', 'Number'),
      mth('wave', 'wave(x)', ['x'], '사인 sin(x)', '라디안 각도의 사인 값을 반환합니다.', 'pleasure.wave(0)', 'Number'),
      mth('rhythm', 'rhythm(x)', ['x'], '코사인 cos(x)', '라디안 각도의 코사인 값을 반환합니다.', 'pleasure.rhythm(0)', 'Number'),
      mth('whim', 'whim()', [], '[0.0, 1.0) 난수', '0 이상 1 미만의 무작위 실수를 반환합니다.', 'pleasure.whim()', 'Number'),
      mth('roulette', 'roulette(a, b)', ['a', 'b'], '범위 정수 난수', '`a <= n <= b` 구간의 무작위 정수를 반환합니다.', 'pleasure.roulette(1, 6)', 'Number'),
      mth('pick', 'pick(seq)', ['seq'], '무작위 요소 선택', '비어 있지 않은 리스트에서 임의의 요소 1개를 반환합니다.', 'pleasure.pick(["a", "b"])'),
    ],
  },
  'std/afterglow': {
    defaultAlias: 'afterglow',
    doc: '날짜 · 시각 · 경과 시간 표준 모듈',
    summary: '날짜 · 시각 · 경과 시간 표준 모듈',
    members: [
      mth('pulse', 'pulse()', [], 'Epoch 초 (float)', '현재 Unix 타임스탬프를 초 단위로 반환합니다.', 'glow.pulse()', 'Number'),
      mth('pulse_ms', 'pulse_ms()', [], 'Epoch 밀리초 (int)', '현재 Unix 타임스탬프를 밀리초 정수로 반환합니다.', 'glow.pulse_ms()', 'Number'),
      mth('stamp', 'stamp()', [], '로컬 ISO-8601 문자열', '현재 로컬 시각을 ISO 문자열로 반환합니다.', 'glow.stamp()', 'String'),
      mth('is_after_hours', 'is_after_hours()', [], '심야 시간대 여부', '로컬 시각이 22시 이상이거나 5시 미만이면 `hard`를 반환합니다.', 'glow.is_after_hours()', 'Bool'),
      mth('lingered_ms', 'lingered_ms(start_ms)', ['start_ms'], '경과 밀리초 계산', '`pulse_ms() - start_ms`를 반환합니다.', 'glow.lingered_ms(t0)', 'Number'),
      mth('moment', 'moment()', [], '로컬 날짜·시각 딕셔너리', '`year, month, day, hour, minute, second, weekday, iso, epoch`를 담은 `Dict`를 반환합니다.', 'glow.moment()', 'Dict'),
      mth('world_moment', 'world_moment()', [], 'UTC ISO-8601 문자열', '끝에 `"Z"`가 붙은 UTC ISO 시각 문자열을 반환합니다.', 'glow.world_moment()', 'String'),
      mth('dress_time', 'dress_time(val, fmt = "%Y-%m-%d %H:%M:%S")', ['val', 'fmt = "%Y-%m-%d %H:%M:%S"'], '날짜·시각 포맷팅', 'epoch/ISO/`moment()`를 지정한 서식 문자열로 변환합니다.', 'glow.dress_time(d, "%Y/%m/%d")', 'String'),
      mth('read_time', 'read_time(text, fmt = dry)', ['text', 'fmt = dry'], '날짜·시각 문자열 파싱', 'ISO 또는 `fmt` 서식으로 문자열을 파싱해 `moment()` 형식 `Dict`로 반환합니다.', 'glow.read_time("2026-12-25")', 'Dict'),
      mth('drift', 'drift(val, delta)', ['val', 'delta'], '시간 가감 계산', '`{days, hours, ...}` 딕셔너리만큼 이동한 ISO 문자열을 반환합니다.', 'glow.drift(d, {"days": 1})', 'String'),
      mth('gap', 'gap(a, b)', ['a', 'b'], '두 시각 차이', '`{"seconds", "minutes", "hours", "days"}` 딕셔너리를 반환합니다.', 'glow.gap(t2, t1)', 'Dict'),
      mth('mark_date', 'mark_date(year, month, day, hour = 0, minute = 0, second = 0)', ['year', 'month', 'day', 'hour = 0', 'minute = 0', 'second = 0'], '지정 날짜 딕셔너리 생성', '정수 연/월/일/시/분/초로부터 날짜 딕셔너리를 생성합니다.', 'glow.mark_date(2026, 12, 25)', 'Dict'),
    ],
  },
  'std/pillowtalk': {
    defaultAlias: 'pillowtalk',
    doc: 'JSON 직렬화 · 역직렬화 표준 모듈',
    summary: 'JSON 직렬화 · 역직렬화 표준 모듈',
    members: [
      mth('murmur', 'murmur(value, indent = dry, sort_keys = soft)', ['value', 'indent = dry', 'sort_keys = soft'], 'JSON 문자열 직렬화', 'Lustyx 값을 JSON 문자열로 변환합니다(실패 시 `PillowtalkError`).', 'pt.murmur({"ok": hard}, indent=2)', 'String'),
      mth('decipher', 'decipher(text)', ['text'], 'JSON 문자열 파싱', 'JSON 문자열을 Lustyx 값으로 복원합니다(실패 시 `PillowtalkError`).', 'pt.decipher(\'{"a": 1}\')'),
    ],
  },
  'std/smut': {
    defaultAlias: 'smut',
    doc: 'UTF-8 텍스트 파일 읽기 · 쓰기 · 기본 파일 보조 표준 모듈',
    summary: 'UTF-8 텍스트 파일 읽기 · 쓰기 · 기본 파일 보조 표준 모듈',
    members: [
      mth('devour', 'devour(path)', ['path'], '파일 전체 읽기', 'UTF-8 텍스트 파일 전체를 문자열로 읽습니다(기본 10MB 상한, 실패 시 `SmutError`).', 'smut.devour("notes.txt")', 'String'),
      mth('read_pages', 'read_pages(path)', ['path'], '줄 리스트 읽기', '파일의 모든 줄을 줄바꿈(`\\r\\n`/`\\n`) 제거 후 `List[String]`으로 반환합니다(기본 10MB 상한).', 'smut.read_pages("diary.txt")', 'List'),
      mth('skim', 'skim(path, fn, limit = dry)', ['path', 'fn', 'limit = dry'], '한 줄씩 지연 스트리밍', 'O(1) 메모리로 한 줄씩 읽어 `fn(line)`을 호출합니다(`fn` 반환값 무시, `max_thrust` 초과 시 `IgnoredSafewordError`, 단일 줄 10MB 초과 시 `SmutError`).', 'smut.skim("app.log", line -> moan(line), 100)', 'Dry'),
      mth('inscribe', 'inscribe(path, text)', ['path', 'text'], '파일 덮어쓰기', 'UTF-8 텍스트를 파일에 덮어씁니다(부모 폴더가 없으면 `SmutError`).', 'smut.inscribe("notes.txt", "hello\\n")', 'Dry'),
      mth('scribble', 'scribble(path, text)', ['path', 'text'], '파일 이어쓰기', 'UTF-8 텍스트를 파일 끝에 이어씁니다(파일이 없으면 생성, 부모 폴더가 없으면 `SmutError`).', 'smut.scribble("notes.txt", "more\\n")', 'Dry'),
      mth('write_pages', 'write_pages(path, lines)', ['path', 'lines'], '줄 리스트 덮어쓰기', '`List[String]`을 줄 단위로 덮어씁니다(빈 리스트면 `""`, 아니면 각 줄 끝 `\\n` 포함).', 'smut.write_pages("diary.txt", ["a", "b"])', 'Dry'),
      mth('exists', 'exists(path)', ['path'], '경로 존재 여부 확인', '파일 또는 디렉터리가 존재하면 `hard`, 없거나 빈 경로·NUL이면 `soft`를 반환합니다(웹 샌드박스 탈출은 `SmutError`).', 'smut.exists("config.json")', 'Bool'),
      mth('size', 'size(path)', ['path'], '파일 크기(바이트)', '일반 파일의 바이트 크기를 반환합니다(없거나 디렉터리면 `SmutError`).', 'smut.size("notes.txt")', 'Number'),
      mth('burn', 'burn(path)', ['path'], '파일 삭제', '일반 파일을 삭제합니다(디렉터리 또는 없는 파일은 `SmutError`).', 'smut.burn("temp.txt")', 'Dry'),
    ],
  },
  'std/session': {
    defaultAlias: 'session',
    doc: '실행 제어 · 안전장치 · 스크립트 인자 · 버전 · 플랫폼 · 읽기 전용 환경변수 표준 모듈',
    summary: '실행 제어 · 안전장치 · 스크립트 인자 · 버전 · 플랫폼 · 읽기 전용 환경변수 표준 모듈',
    members: [
      mth('safewords', 'safewords()', [], '현재 실행 상한 조회', '`{"max_thrust", "max_depth", "max_range"}` 딕셔너리를 반환합니다.', 'session.safewords()', 'Dict'),
      mth('set_safewords', 'set_safewords(cfg)', ['cfg'], '실행 상한 동적 변경', '`max_thrust`, `max_depth`, `max_range`를 갱신합니다.', 'session.set_safewords({"max_thrust": 200000})', 'Dict'),
      mth('retreat', 'retreat(code = 0)', ['code = 0'], '종료 코드로 즉시 종료', '0~255 종료 코드로 `LustExit`를 발생시킵니다(`punish`로 포착 불가).', 'session.retreat(0)', 'Dry'),
      mth('is_host', 'is_host()', [], '메인 실행 여부 확인', '정의 파일 기준(진입 스크립트 파일이면 `hard`, `invite`된 모듈 파일이면 메인에서 호출해도 `soft`)으로 반환합니다.', 'probe session.is_host() { ... }', 'Bool'),
      mth('args', 'args()', [], 'CLI 스크립트 인자 리스트', '실행 시 스크립트에 전달된 인자 리스트의 복사본을 반환합니다.', 'session.args()', 'List'),
      mth('edition', 'edition()', [], '인터프리터 버전 문자열', '현재 Lustyx 버전(`"1.4.1"`)을 반환합니다.', 'session.edition()', 'String'),
      mth('platform', 'platform()', [], '실행 플랫폼 문자열', '`"windows"`, `"linux"`, `"macos"`, 웹에서는 `"web"`을 반환합니다.', 'session.platform()', 'String'),
      mth('env', 'env(name, default = dry)', ['name', 'default = dry'], '환경변수 읽기', '환경변수 `name`의 값을 읽기 전용으로 조회합니다(없으면 `default`).', 'session.env("PATH")'),
    ],
  },
};

const FORBIDDEN_METHODS = {
  append: { byType: { List: 'slide_in' }, defaultReplacement: 'slide_in', reason: 'Python의 .append()는 차단되어 있습니다. 대신 .slide_in()을 사용하세요.' },
  push: { byType: { List: 'slide_in' }, defaultReplacement: 'slide_in', reason: 'JS의 .push()는 차단되어 있습니다. 대신 .slide_in()을 사용하세요.' },
  pop: { byType: { List: 'pull_out', Dict: 'unfasten' }, defaultReplacement: 'pull_out', reason: 'Python/JS의 .pop()은 차단되어 있습니다. List는 .pull_out(), Dict는 .unfasten()을 사용하세요.' },
  insert: { byType: { List: 'slip_in' }, defaultReplacement: 'slip_in', reason: '.insert()는 차단되어 있습니다. 대신 .slip_in(idx, item)을 사용하세요.' },
  remove: { byType: { List: 'banish', Harem: 'banish' }, defaultReplacement: 'banish', reason: '.remove()는 차단되어 있습니다. 대신 .banish()를 사용하세요.' },
  clear: { byType: { List: 'cleanse', Dict: 'cleanse', Harem: 'cleanse' }, defaultReplacement: 'cleanse', reason: '.clear()는 차단되어 있습니다. 대신 .cleanse()를 사용하세요.' },
  sort: { byType: { List: 'tame' }, defaultReplacement: 'tame', reason: '.sort()는 차단되어 있습니다. 대신 .tame()을 사용하세요.' },
  reverse: { byType: { List: 'flip' }, defaultReplacement: 'flip', reason: '.reverse()는 차단되어 있습니다. 대신 .flip()을 사용하세요.' },
  map: { byType: { List: 'dress_up', Harem: 'dress_up' }, defaultReplacement: 'dress_up', reason: '.map()은 차단되어 있습니다. 대신 .dress_up(f)을 사용하세요.' },
  filter: { byType: { List: 'seduce', Dict: 'seduce', Harem: 'seduce' }, defaultReplacement: 'seduce', reason: '.filter()는 차단되어 있습니다. 대신 .seduce(f)을 사용하세요.' },
  reduce: { byType: { List: 'melt_into' }, defaultReplacement: 'melt_into', reason: '.reduce()는 차단되어 있습니다. 대신 .melt_into(f, init)를 사용하세요.' },
  forEach: { byType: { List: 'stroke', Harem: 'stroke' }, defaultReplacement: 'stroke', reason: '.forEach()는 차단되어 있습니다. 대신 .stroke(f)을 사용하세요.' },
  indexOf: { byType: { List: 'spot' }, defaultReplacement: 'spot', reason: '.indexOf()는 차단되어 있습니다. 대신 .spot(item)을 사용하세요.' },
  includes: { byType: { List: 'holds', Dict: 'holds', Harem: 'holds', String: 'holds' }, defaultReplacement: 'holds', reason: '.includes()는 차단되어 있습니다. 대신 .holds()를 사용하세요.' },
  join: { byType: { List: 'lace', Partner: 'finish', Orgy: 'finish' }, defaultReplacement: 'lace', reason: '.join()은 차단되어 있습니다. List는 .lace(), Partner/Orgy는 .finish()를 사용하세요.' },
  slice: { byType: { List: 'peel', String: 'peel' }, defaultReplacement: 'peel', reason: '.slice()는 차단되어 있습니다. 대신 .peel(start, end)를 사용하세요.' },
  copy: { byType: { List: 'mirror', Dict: 'mirror', Harem: 'mirror' }, defaultReplacement: 'mirror', reason: '.copy()는 차단되어 있습니다. 대신 .mirror()를 사용하세요.' },
  keys: { byType: { Dict: 'kinks' }, defaultReplacement: 'kinks', reason: '.keys()는 차단되어 있습니다. 대신 .kinks()를 사용하세요.' },
  values: { byType: { Dict: 'desires' }, defaultReplacement: 'desires', reason: '.values()는 차단되어 있습니다. 대신 .desires()를 사용하세요.' },
  items: { byType: { Dict: 'pairs' }, defaultReplacement: 'pairs', reason: '.items()는 차단되어 있습니다. 대신 .pairs()를 사용하세요.' },
  get: { byType: { Dict: 'peek' }, defaultReplacement: 'peek', reason: '.get()은 차단되어 있습니다. 안전 조회는 .peek(k, default)를 사용하세요.' },
  update: { byType: { Dict: 'absorb' }, defaultReplacement: 'absorb', reason: '.update()는 차단되어 있습니다. 대신 .absorb() 또는 .entangle()을 사용하세요.' },
  add: { byType: { Harem: 'claim' }, defaultReplacement: 'claim', reason: '.add()는 차단되어 있습니다. Harem에는 .claim()을 사용하세요.' },
  discard: { byType: { Harem: 'release' }, defaultReplacement: 'release', reason: '.discard()는 차단되어 있습니다. Harem에는 .release()를 사용하세요.' },
  union: { byType: { Harem: 'entangle' }, defaultReplacement: 'entangle', reason: '.union()은 차단되어 있습니다. 대신 .entangle()을 사용하세요.' },
  intersection: { byType: { Harem: 'overlap' }, defaultReplacement: 'overlap', reason: '.intersection()은 차단되어 있습니다. 대신 .overlap()을 사용하세요.' },
  difference: { byType: { Harem: 'exclude' }, defaultReplacement: 'exclude', reason: '.difference()는 차단되어 있습니다. 대신 .exclude()를 사용하세요.' },
  upper: { byType: { String: 'scream' }, defaultReplacement: 'scream', reason: '.upper()는 차단되어 있습니다. 대신 .scream()을 사용하세요.' },
  toUpperCase: { byType: { String: 'scream' }, defaultReplacement: 'scream', reason: '.toUpperCase()는 차단되어 있습니다. 대신 .scream()을 사용하세요.' },
  lower: { byType: { String: 'purr' }, defaultReplacement: 'purr', reason: '.lower()는 차단되어 있습니다. 대신 .purr()를 사용하세요.' },
  toLowerCase: { byType: { String: 'purr' }, defaultReplacement: 'purr', reason: '.toLowerCase()는 차단되어 있습니다. 대신 .purr()를 사용하세요.' },
  strip: { byType: { String: 'undress' }, defaultReplacement: 'undress', reason: '.strip()은 차단되어 있습니다. 대신 .undress()를 사용하세요.' },
  trim: { byType: { String: 'undress' }, defaultReplacement: 'undress', reason: '.trim()은 차단되어 있습니다. 대신 .undress()를 사용하세요.' },
  split: { byType: { String: 'tear' }, defaultReplacement: 'tear', reason: '.split()은 차단되어 있습니다. 대신 .tear()를 사용하세요.' },
  replace: { byType: { String: 'swap' }, defaultReplacement: 'swap', reason: '.replace()는 차단되어 있습니다. 대신 .swap(old, new)를 사용하세요.' },
  startswith: { byType: { String: 'leads_with' }, defaultReplacement: 'leads_with', reason: '.startswith()는 차단되어 있습니다. 대신 .leads_with()를 사용하세요.' },
  startsWith: { byType: { String: 'leads_with' }, defaultReplacement: 'leads_with', reason: '.startsWith()는 차단되어 있습니다. 대신 .leads_with()를 사용하세요.' },
  endswith: { byType: { String: 'trails_with' }, defaultReplacement: 'trails_with', reason: '.endswith()는 차단되어 있습니다. 대신 .trails_with()를 사용하세요.' },
  endsWith: { byType: { String: 'trails_with' }, defaultReplacement: 'trails_with', reason: '.endsWith()는 차단되어 있습니다. 대신 .trails_with()를 사용하세요.' },
  length: { byType: { List: 'depth', Dict: 'depth', Harem: 'depth', String: 'depth' }, defaultReplacement: 'depth', reason: '.length는 지원되지 않습니다. 대신 .depth()를 사용하세요.' },
};

const FORBIDDEN_BUILTINS = {
  len: { replacement: '.depth()', reason: '전역 len()은 없습니다. 컬렉션/문자열 길이에는 .depth()를 사용하세요.' },
  typeof: { replacement: 'taste', reason: 'typeof는 없습니다. 대신 taste(x) 또는 fits 연산자를 사용하세요.' },
  print: { replacement: 'moan', reason: 'print() 대신 moan()을 사용하세요.' },
  input: { replacement: 'swallow', reason: 'input() 대신 swallow()를 사용하세요.' },
  assert: { replacement: 'swear', reason: 'assert 대신 swear(cond, msg)를 사용하세요.' },
  sleep: { replacement: 'refractory', reason: 'sleep() 대신 refractory(ms)를 사용하세요.' },
  set: { replacement: 'harem', reason: 'set() 대신 harem([...])을 사용하세요.' },
};

const ALL_METHODS_BY_NAME = new Map();
for (const [owner, list] of Object.entries(METHODS_BY_TYPE)) {
  for (const m of list) {
    if (!ALL_METHODS_BY_NAME.has(m.label)) {
      ALL_METHODS_BY_NAME.set(m.label, []);
    }
    ALL_METHODS_BY_NAME.get(m.label).push({ owner, ...m });
  }
}


// =============================================================================
// i18n (ko / en) — Runtime language toggle & English metadata overlay
// =============================================================================

let _activeLang = 'ko';

function normalizeLang(raw) {
  return typeof raw === 'string' && raw.trim().toLowerCase().startsWith('en') ? 'en' : 'ko';
}

function getLang() {
  return _activeLang;
}

function tr(ko, en) {
  return _activeLang === 'en' ? en : ko;
}

const EN_KEYWORDS = {
  foreplay: ['Structure', 'Main entry block (foreplay { ... } aftercare)', 'Opens the script\'s single main entry point (at most one at file top level). Imported modules skip their `foreplay` block; omitting `aftercare` emits `NoAftercareWarning`.'],
  aftercare: ['Structure', 'Closing keyword for foreplay block', 'Properly closes the main `foreplay { ... }` block.'],
  touch: ['Declaration', 'Mutable variable or role field declaration', 'Declares a mutable variable in the current lexical scope. Defaults to `dry` if no initializer is provided.'],
  chastity: ['Declaration', 'Immutable constant or role constant field', 'Requires an initializer (`= expr`). Redeclaring or reassigning raises `ChastityViolationError`.'],
  hard: ['Literal', 'Boolean true', 'Logical true literal. Strictly distinct from the number `1`.'],
  soft: ['Literal', 'Boolean false', 'Logical false literal. Strictly distinct from the number `0`.'],
  dry: ['Literal', 'Null / None value', 'Represents the absence of a value. Check with `x fits Dry`.'],
  or: ['Operator', 'Short-circuit logical OR', 'Returns the left operand if truthy; otherwise evaluates and returns the right operand.'],
  and: ['Operator', 'Short-circuit logical AND', 'Returns the left operand if falsy; otherwise evaluates and returns the right operand.'],
  not: ['Operator', 'Logical negation (NOT)', 'Returns a `Bool` representing the inverted truthiness of the operand.'],
  in: ['Operator', 'Membership test & caress iteration', 'Checks membership in `List`, `Dict` (keys), `Harem`, `String`, or `Scar`.'],
  fits: ['Operator', 'Type / ErrorType / role / contract check', 'Evaluates `expr fits Type|ErrorType|Role|Contract`.'],
  edging: ['Range', 'Half-open range [start, end) (default start 0)', 'Creates an integer range from `start` up to (excluding) `end`. Omitting `start` defaults to `0` (`edging 5` == `0 edging 5`).'],
  till: ['Range', 'Inclusive range [start, end] (default start 0)', 'Creates an integer range from `start` through `end` (inclusive). Omitting `start` defaults to `0` (`till 5` == `0 till 5`).'],
  all_the_way: ['Range', '[Deprecated] Inclusive range [start, end] — use till instead', '⚠️ **Deprecated**: Legacy alias for `till` that may be removed in a future major version. Prefer `till` in new code.'],
  pace: ['Range', 'Range step modifier', 'Specifies an integer step after `edging`, `till`, or `all_the_way` (cannot be `0`).'],
  roleplay_as: ['Operator', '[Deprecated] Explicit type cast — use as instead', '⚠️ **Deprecated**: Legacy cast syntax that may be removed in a future major version. Prefer `expr as Type` in new code.'],
  probe: ['Control Flow', 'Conditional statement (if)', 'Executes the block when the condition is truthy.'],
  deny: ['Control Flow', 'Alternative branch (else / deny probe / fantasy default)', 'Used as the else/else-if branch for `probe` or the default branch in `fantasy`.'],
  tease: ['Control Flow', '[Deprecated] Conditional (if) — use probe instead', '⚠️ **Deprecated**: Legacy alias for `probe` that may be removed in a future major version. Prefer `probe` in new code.'],
  rough: ['Control Flow', '[Deprecated] Alternative branch — use deny instead', '⚠️ **Deprecated**: Legacy alias for `deny` that may be removed in a future major version. Prefer `deny` in new code.'],
  fantasy: ['Control Flow', 'Value match switch (switch / match)', 'Compares the subject against each `scene` value with `==` and executes the first matching branch.'],
  scene: ['Control Flow', 'Branch case inside fantasy', 'Supports multiple comma-separated candidate values.'],
  thrust: ['Control Flow', 'Conditional loop (while)', 'Repeats while the condition is truthy. Raises `IgnoredSafewordError` beyond default 100,000 iterations.'],
  caress: ['Control Flow', 'Collection / range loop (for)', 'Iterates over `List`, `Dict`, `Harem`, `String`, or ranges. Supports 2-variable form; respects `max_thrust` (default 100,000).'],
  deeper: ['Control Flow', 'Skip to next iteration (continue)', 'Advances the innermost `thrust`/`caress` loop to its next iteration.'],
  safeword: ['Control Flow', 'Exit loop immediately (break)', 'Immediately terminates the innermost `thrust`/`caress` loop.'],
  pose: ['Declaration', 'Function (position) or role/contract method', 'Declares a function or `role`/`contract` method. Supports default values and keyword arguments; returns `dry` by default.'],
  position: ['Declaration', '[Deprecated] Function/method declaration — use pose instead', '⚠️ **Deprecated**: Legacy alias for `pose` that may be removed in a future major version (`Position` type name remains). Prefer `pose` in new code.'],
  one_night: ['Declaration', '[Deprecated] Anonymous lambda — use (x) -> ... / x -> ...', '⚠️ **Deprecated**: Legacy lambda prefix that may be removed in a future major version. Prefer `x -> x * 2` or `(a, b) -> a + b`.'],
  climax: ['Control Flow', 'Return from function or exit foreplay with code', 'Returns a value from a `pose`/lambda, or exits `foreplay` with an exit code (`0..255`, default `0`). Trailing statements raise `PrematureClimaxError`.'],
  beg: ['Exception', 'Begin error handling block (try)', 'Wraps code that may raise runtime errors. Must be paired with `punish` and/or `soothe`.'],
  punish: ['Exception', 'Catch error block (catch / except)', 'Catches specific error types (`punish (Err1, Err2 as e)`) or all runtime errors (`punish (e)`) as a `Scar` object.'],
  soothe: ['Exception', 'Always-run cleanup block (finally)', 'Executes regardless of whether an error occurred. Escaping with `climax`/`safeword`/`deeper` is forbidden.'],
  as: ['Operator', 'Explicit type cast (`expr as Type`) and alias (`invite`/`punish`)', 'Casts values (`String`/`Number`/`Bool`/`List`/`Harem`) in expressions, or binds aliases in `invite` and `punish`.'],
  spank: ['Exception', 'Raise or re-raise error (throw / raise)', '`spank expr` re-raises a `Scar` or throws `SpankError`. Bare `spank` inside `punish` re-raises the active error.'],
  harder: ['Operator', 'Increment numeric target by 1 (`x harder`)', 'Increments a variable, List element, or mutable `role` field by 1 (must stay on the same line).'],
  gentler: ['Operator', 'Decrement numeric target by 1 (`x gentler`)', 'Decrements a variable, List element, or mutable `role` field by 1 (must stay on the same line).'],
  dom: ['OOP', 'Inheritable base class modifier (`dom role`)', 'Marks a `role` as a dominant base class so other roles can inherit from it using `sub`.'],
  role: ['OOP', 'Class declaration (`role`)', 'Declares a class with fields (`touch`/`chastity`) and methods (`pose`).'],
  sub: ['OOP', 'Single inheritance (`role SubRole sub DomRole`)', 'Declares a subclass inheriting from a `dom role`.'],
  submits_to: ['OOP', 'Implement contract(s)', 'Requires the `role` to implement all methods of the comma-separated `contract`s as `exposed`.'],
  contract: ['OOP', 'Interface contract declaration (`contract`)', 'Defines method signatures that implementing roles must provide as `exposed`.'],
  exposed: ['Visibility', 'Public access modifier (default)', 'Accessible from anywhere: outside, subclasses, and inside the role.'],
  intimate: ['Visibility', 'Protected access modifier', 'Accessible only within the declaring `role` and its inheriting sub roles.'],
  locked: ['Visibility', 'Private / module-private access modifier', 'In a `role`, private to that class only; at module top level (outside `foreplay`), hidden from external `invite`.'],
  obey: ['OOP', 'Override modifier for parent dom role method', 'Raises `DisobedienceError` if no overridable (non-`locked`) method exists in the parent `dom role`.'],
  freeuse: ['OOP', 'Static (class-level) member modifier', 'Declares static fields or methods accessed via `RoleName.member`.'],
  self: ['OOP', 'Current instance reference', 'Refers to the active instance inside `role` methods and `init`.'],
  master: ['OOP', 'Parent dom role method proxy (`master.method(...)`)', 'Invokes an overridden parent `dom role` method from a subclass (`master.` form only).'],
  invite: ['Module', 'Import module (`invite "path" [as alias]`)', 'Imports a standard library module (`std/*`) or another `.lx` file.'],
  from: ['Module', 'Selective import (`from "path" invite ...`)', 'Imports specific public symbols from a module into the current scope.'],
};

const EN_SPECIAL_VARS = {
  self: ['Current role instance reference', 'Bound to the current instance inside `role` instance methods and `init`.'],
  master: ['Parent dom role method proxy', 'Calls a non-`locked` parent method via `master.method(...)` from an inheriting `role`.'],
};

const EN_SPECIAL_METHODS = {
  init: ['Role constructor method', 'Called automatically on `Role(...)`. If omitted, an auto-constructor initializes all instance mutable (`touch`) fields regardless of visibility (`exposed`/`intimate`/`locked`) in lineage order (excluding `chastity`/`freeuse`). Returning a non-`dry` value raises `LustTypeError` (bare `climax` is allowed).'],
  moan_as: ['Custom string conversion hook (toString)', 'Called automatically by `moan(inst)`, `m"{inst}"`, and `inst as String`. Must be `exposed`, take no required parameters, and return a `String`.'],
};

const EN_CAST_TYPES = {
  String: ['Convert to String (`as String` / `String(x)`)', 'Converts any value to its Lustyx string representation (supports `moan_as()`). Callable directly; `String()` returns `""`.'],
  Number: ['Convert to Number (`as Number` / `Number(x)`)', 'Converts `Bool` (1/0), `Number`, or numeric strings to int/float. Callable directly; `Number()` returns `0`.'],
  Bool: ['Convert to Bool (`as Bool` / `Bool(x)`)', 'The 8 falsy values (`dry`, `soft`, `0`, `0.0`, `""`, `[]`, `{}`, empty `harem()`) become `soft`; all others become `hard`. `Bool()` returns `soft`.'],
  List: ['Convert to List (`as List` / `List(x)`)', 'Converts `List`, `Harem`, `Dict` (keys), or `String` (characters) into a `List`. `List()` returns `[]`.'],
  Harem: ['Convert to Harem set (`as Harem` / `Harem(x)`)', 'Converts `List`, `Harem`, `Dict` (keys), or `String` (characters) into a `Harem`. `Harem()` returns `harem()`.'],
};

const EN_FITS_TYPES = {
  Dry: ['Null/empty type (`dry`)', 'Checks whether `x == dry`.'],
  Bool: ['Boolean type (`hard`/`soft`)', 'Checks for a Boolean value. Directly callable as `Bool(x)` (default `soft`).'],
  Number: ['Integer/float numeric type', 'Checks for a numeric value (excluding `Bool`). Directly callable as `Number(x)` (default `0`).'],
  String: ['String type', 'Checks for a String. Directly callable as `String(x)` (default `""`).'],
  List: ['List type', 'Checks for a List. Directly callable as `List(x)` (default `[]`).'],
  Dict: ['Dictionary type', 'Checks for a Dict.'],
  Harem: ['Insertion-ordered Set type', 'Checks for a `harem()` object. Directly callable as `Harem(x)` (default `harem()`).'],
  Position: ['Function / lambda / method type', 'Checks for a callable function or method.'],
  Role: ['Class (`role`) definition type', 'Checks for a `role` or `dom role` class object itself.'],
  Contract: ['Contract definition type', 'Checks for a `contract` definition object.'],
  Scar: ['Caught error (`Scar`) type', 'Checks for a `Scar` object caught in `punish`.'],
  Module: ['Module namespace type', 'Checks for an imported module object.'],
  Cuffs: ['Mutex lock type', 'Checks for a `cuffs()` mutex lock object.'],
  Partner: ['Single worker type', 'Checks for a `partner()` worker object.'],
  Orgy: ['Worker thread pool type', 'Checks for an `orgy()` pool object.'],
  Type: ['Built-in type object', 'Checks for a built-in type object such as `Number` or `String`.'],
  ErrorType: ['Error type object', 'Checks for an error class object such as `HardLimitError`.'],
};

const EN_ERROR_TYPES = {
  LustError: ['Root base class of all Lustyx errors', 'Base error hierarchy root; not directly catchable.'],
  LustSyntaxError: ['Lexing / parsing syntax error', 'Raised before execution during syntax analysis; cannot be caught by `punish`.'],
  LustRuntimeError: ['Base class for runtime errors', 'Parent of all catchable runtime errors.'],
  LustNameError: ['Undefined identifier or module member', 'Raised when referencing an undefined variable, function, module member, or `master` method.'],
  LustTypeError: ['Type or call-signature mismatch', 'Raised on invalid operand types, bad argument counts/keywords, or invalid `as`/`fits` targets.'],
  TabooKeyError: ['Invalid Dict key / Harem element / collar key', 'Raised when using non-hashable values or `NaN` as a Dict key, Harem element, or `collar(NaN)`.'],
  TooDeepError: ['Index out of bounds', 'Raised when `List`/`String` indexing or `List.pull_out(idx)` goes out of range.'],
  OverstimulatedError: ['Call or nesting depth limit exceeded', 'Raised when recursion (`max_depth`, default 150) or nesting exceeds the limit.'],
  RangeLimitError: ['Range list size limit exceeded', 'Raised when an `edging`/`till` range list exceeds `max_range` (default 100,000).'],
  DryCollectionError: ['Operation on empty collection', 'Raised by `pleasure.bottom()`, `peak()`, `pick()`, etc. on an empty List.'],
  DryPullOutError: ['pull_out() on empty List', 'Raised when calling `pull_out()` on an empty List.'],
  HardLimitError: ['Missing key or element', 'Raised when accessing a missing `Dict` key (`d[k]`/`unfasten(k)`) or `banish()`ing a missing `Harem` item.'],
  ChastityViolationError: ['Constant or reserved name violation', 'Raised on `chastity` redeclaration/reassignment or shadowing the 42 reserved type/error names.'],
  CollarViolationError: ['Collar lock violation', 'Raised when mutating a collared collection, removing a permanent collar, or passing a wrong key to `uncollar()`.'],
  PrematureClimaxError: ['Unreachable code after climax', 'Raised when statements appear after `climax` in the same block.'],
  IgnoredSafewordError: ['Loop or skim limit exceeded', 'Raised when `thrust`/`caress` iterations or `smut.skim()` lines exceed `max_thrust` (default 100,000).'],
  TangledBondageError: ['Deadlock, timeout, or invalid unlock', 'Raised on `cuffs` self-deadlock/timeout/unauthorized untie, or `partner`/`orgy.finish()` timeout/self-wait.'],
  SpankError: ['Explicit user error (`spank expr`)', 'Explicitly raised via a `spank` statement.'],
  BoundaryViolationError: ['Access boundary violation', 'Raised on unauthorized access to `intimate`/`locked` role members or module `locked` symbols.'],
  ContractBreachError: ['Unfulfilled contract specification', 'Raised when a `role` fails to implement a `contract` method as `exposed` with a compatible signature.'],
  DisobedienceError: ['Invalid obey or static/instance clash', 'Raised when `obey` has no parent method to override or when static and instance method names clash.'],
  ModuleInviteError: ['Module import failure', 'Raised when a module file is missing, has syntax errors, or lacks a requested `from ... invite` member.'],
  CircularInviteError: ['Circular module invite detected', 'Raised when circular module dependencies are detected.'],
  BlindfoldedError: ['@blindfold hidden error wrapper', 'Hides line, file, cause, and stack trace of any `LustRuntimeError` escaping a `@blindfold` function.'],
  PillowtalkError: ['JSON serialization/deserialization error', 'Raised when `std/pillowtalk` `murmur()` or `decipher()` fails.'],
  SmutError: ['Text file I/O or path error', 'Raised by `std/smut` on missing/directory paths, empty or NUL paths, size limits (10MB), UTF-8 decode errors, or web workspace escapes.'],
  SwearError: ['swear() assertion failed', 'Raised when `swear(cond, msg)` evaluates `cond` as falsy.'],
};

const EN_DECORATORS = {
  gag: ['Mute moan() output decorator', 'Suppresses all `moan()` output during execution and propagates to nested calls and `partner`/`orgy` (`whimper`/`whisper` remain active).'],
  blindfold: ['Hide error location & trace decorator', 'Converts any escaping `LustRuntimeError` into a `BlindfoldedError` with no line, file, or stack trace.'],
};

const EN_BUILTINS = {
  moan: ['Standard output (stdout)', 'Prints arguments separated by spaces to stdout (muted inside `@gag`).'],
  whimper: ['Standard error output (stderr)', 'Prints to stderr with `[whimper] ` prefix (ignores `@gag`).'],
  whisper: ['Debug log output', 'Prints debug output with `[whisper] ` prefix (hidden under `-q`).'],
  swallow: ['Read a line from stdin', 'Prints optional prompt and returns a line from stdin as a `String`.'],
  refractory: ['Sleep in milliseconds', 'Pauses execution for `ms >= 0` milliseconds.'],
  taste: ['Return runtime type name', 'Returns the value\'s type name (e.g. `"Number"`, `"Harem"`, or `role` name).'],
  harem: ['Create insertion-ordered Harem set', 'Builds a deduplicated `Harem` from a `List`, `Harem`, `Dict` (keys), or `String` (characters).'],
  cuffs: ['Create mutex lock (Cuffs)', 'Creates a `Cuffs` mutex with deadlock and timeout detection.'],
  partner: ['Spawn a single background worker', 'Starts a worker thread and returns a `Partner` handle (deferred until `finish()` on Pyodide).'],
  orgy: ['Create a worker thread pool', 'Creates an `Orgy` pool from an integer (`>= 1`) or a List of partner names.'],
  swear: ['Assertion statement (assert)', 'Raises `SwearError` if `cond` is falsy; otherwise returns `hard`.'],
};

const EN_COLLAR_METHODS = {
  collar: ['Lock collection against mutation', 'Without a key, permanently locks the collection. With a key, only `uncollar(key)` can unlock it (`NaN` raises `TabooKeyError`).'],
  uncollar: ['Unlock collared collection', 'Unlocks using the exact matching key (`hard` and `1` are distinct).'],
  is_collared: ['Check collar lock status', 'Returns `hard` if currently collared, otherwise `soft`.'],
  mirror: ['Return unlocked shallow copy', 'Returns a fresh uncollared shallow copy regardless of lock status.'],
  cleanse: ['Clear all elements', 'Removes all elements and returns `self` (raises `CollarViolationError` if collared).'],
  depth: ['Return element count', 'Returns the current length of the collection.'],
};

const EN_METHODS_BY_TYPE = {
  List: {
    slide_in: ['Append item(s) to end', 'Appends one or more items to the end and returns the new length.'],
    slip_in: ['Insert item at index', 'Inserts `item` at index `idx` and returns the new length.'],
    pull_out: ['Remove and return item (pop)', 'Removes and returns the last item or item at `idx` (`DryPullOutError` if empty).'],
    banish: ['Remove first matching item', 'Removes and returns the first matching item (raises `LustRuntimeError` if missing).'],
    flip: ['Reverse list in place', 'Reverses the list in place and returns `self`.'],
    tame: ['Sort list in place', 'Sorts in place with optional `key_fn` and `reverse`, returning `self`. Raises `LustRuntimeError` if mutated during sorting.'],
    dress_up: ['Transform elements (map)', 'Returns a new List with `f(x)` applied to each element.'],
    seduce: ['Filter elements (filter)', 'Returns a new List containing elements where `f(x)` is truthy.'],
    melt_into: ['Reduce elements (fold)', 'Applies `acc = f(acc, x)` sequentially and returns the final accumulated value.'],
    stroke: ['Iterate elements (forEach)', 'Calls `f(x)` for each element and returns `dry`.'],
    holds: ['Check containment', 'Returns `hard` if `item` is in the List, otherwise `soft`.'],
    spot: ['Find element index', 'Returns the first matching index, or `-1` if not found.'],
    lace: ['Join elements into String', 'Converts all elements to Strings and joins them with `sep`.'],
    peel: ['Slice sublist', 'Returns a new List for slice `[start:end]`.'],
    hold_back: ['Drop last count items', 'Returns a new List omitting the last `count` items (`[]` if empty or `count >= depth()`).'],
  },
  Dict: {
    kinks: ['Return List of keys', 'Returns all keys as a `List` in insertion order.'],
    desires: ['Return List of values', 'Returns all values as a `List` in insertion order.'],
    pairs: ['Return [key, value] pairs', 'Returns all entries as a `List` of `[k, v]` pairs.'],
    holds: ['Check key existence', 'Returns `hard` if key `k` exists, otherwise `soft`.'],
    peek: ['Safe key lookup', 'Returns value for `k`, or `default` if missing without raising `HardLimitError`.'],
    unfasten: ['Remove key and return value', 'Deletes key `k` and returns its value (raises `HardLimitError` if missing).'],
    entangle: ['Non-destructive merge', 'Returns a new `Dict` with entries from `other` overlaid.'],
    absorb: ['In-place merge', 'Merges entries from `other` into this Dict and returns `self`.'],
    seduce: ['Filter dictionary entries', 'Returns a new `Dict` containing entries where `f(k, v)` is truthy.'],
  },
  Harem: {
    claim: ['Add element(s)', 'Adds at least 1 element and returns `self`.'],
    banish: ['Remove element (strict)', 'Removes element and returns `self` (raises `HardLimitError` if missing).'],
    release: ['Safe remove (discard)', 'Removes element and returns `hard` if present, otherwise `soft`.'],
    holds: ['Check membership', 'Returns `hard` if element is present.'],
    lineup: ['Convert to List', 'Returns elements as a `List` preserving insertion order.'],
    seduce: ['Filter elements', 'Returns a new `Harem` with elements where `f(x)` is truthy.'],
    dress_up: ['Transform elements (map)', 'Returns a new `Harem` with `f(x)` applied to each element.'],
    stroke: ['Iterate elements (forEach)', 'Calls `f(x)` for each element and returns `dry`.'],
    entangle: ['Set union', 'Returns the union of two `Harem`s.'],
    overlap: ['Set intersection', 'Returns the intersection of two `Harem`s.'],
    exclude: ['Set difference', 'Returns elements in `self` that are not in `other`.'],
    clash: ['Symmetric difference', 'Returns a new `Harem` of elements present in only one of the two sets.'],
    bows_to: ['Subset test', 'Returns `hard` if `self` is a subset of `other`.'],
    dominates: ['Superset test', 'Returns `hard` if `self` is a superset of `other`.'],
  },
  String: {
    scream: ['Convert to uppercase', 'Converts all characters to uppercase.'],
    purr: ['Convert to lowercase', 'Converts all characters to lowercase.'],
    undress: ['Trim whitespace/chars (strip)', 'Strips leading and trailing whitespace or specified characters.'],
    tear: ['Split by separator', 'Splits the string into a `List` (`sep == ""` is not allowed).'],
    swap: ['Replace substring', 'Returns a new String with `old` replaced by `new`.'],
    holds: ['Substring check', 'Returns `hard` if `sub` is found in the String.'],
    leads_with: ['Prefix check', 'Returns `hard` if the String starts with `prefix`.'],
    trails_with: ['Suffix check', 'Returns `hard` if the String ends with `suffix`.'],
    peel: ['Slice substring', 'Returns the substring for `[start:end]`.'],
    muffle: ['Mask non-whitespace chars', 'Replaces every non-whitespace character with `mask`.'],
    pant: ['Repeat string n times', 'Repeats the String `n` times (capped at 10,000,000 chars).'],
    depth: ['Return string length', 'Returns the number of characters.'],
  },
  Scar: {
    kind: ['Error class name', 'e.g. `"HardLimitError"`, `"SpankError"`.'],
    message: ['Raw error message', 'Error message string without location prefix.'],
    line: ['Error line number', 'Line number where the error occurred, or `dry`.'],
    file: ['Error source file', 'Source file path/label where the error occurred, or `dry`.'],
    trace: ['Stack frame list', 'List of `{"name", "file", "line"}` dictionaries.'],
    trace_text: ['Formatted stack trace', 'Human-readable full stack trace string.'],
  },
  Cuffs: {
    tie_up: ['Acquire mutex lock', 'Raises `TangledBondageError` on self-deadlock or timeout.'],
    untie: ['Release mutex lock', 'Raises `TangledBondageError` if unlocked or owned by another partner.'],
  },
  Partner: {
    name: ['Worker name', 'Assigned or auto-generated worker name.'],
    status: ['Worker status string', 'One of `"active"`, `"satisfied"`, or `"ruined"`.'],
    is_active: ['Check if running', 'Returns `hard` while the worker is still running/pending.'],
    is_satisfied: ['Check if succeeded', 'Returns `hard` if completed without errors.'],
    is_ruined: ['Check if failed', 'Returns `hard` if terminated with an error.'],
    finish: ['Wait and get result', 'Waits for completion and returns the result (re-raises worker errors or timeout).'],
  },
  Orgy: {
    partners: ['List of partner names', 'List of partner names registered in the pool.'],
    depth: ['Worker pool size', 'Returns the number of partner workers in the pool.'],
    dispatch: ['Enqueue async task', 'Submits a task to the worker pool and returns `dry`.'],
    finish: ['Wait for all tasks', 'Waits for all dispatched tasks and returns their results as a `List` in dispatch order.'],
  },
};

const EN_STDLIB = {
  'std/pleasure': {
    doc: 'Math constants, numeric helpers, and randomness standard module',
    members: {
      PI: ['Pi constant (π)', 'Ratio of a circle\'s circumference to its diameter.'],
      E: ['Euler\'s number (e)', 'Base of natural logarithms.'],
      GOLDEN_RATIO: ['Golden ratio (φ)', 'Constant equal to (1 + √5) / 2.'],
      bare: ['Absolute value', 'Returns the absolute value of `x`.'],
      root: ['Square root', 'Returns the square root of a non-negative number.'],
      escalate: ['Float power x^y', 'Returns `x` raised to the power `y` as a float.'],
      floor_me: ['Floor integer', 'Returns the largest integer <= `x`.'],
      ceiling: ['Ceiling integer', 'Returns the smallest integer >= `x`.'],
      smooth: ['Round number', 'Rounds to `digits` decimal places (or nearest integer if omitted).'],
      bottom: ['Minimum value', 'Returns the minimum of numeric arguments or a List.'],
      peak: ['Maximum value', 'Returns the maximum of numeric arguments or a List.'],
      restrain: ['Clamp to range', 'Clamps `v` within `[lo, hi]`.'],
      wave: ['Sine sin(x)', 'Returns the sine of `x` radians.'],
      rhythm: ['Cosine cos(x)', 'Returns the cosine of `x` radians.'],
      whim: ['Random float in [0.0, 1.0)', 'Returns a random float >= 0.0 and < 1.0.'],
      roulette: ['Random integer in [a, b]', 'Returns a random integer `a <= n <= b`.'],
      pick: ['Random element from List', 'Returns a random element from a non-empty List.'],
    },
  },
  'std/afterglow': {
    doc: 'Date, time, and elapsed duration standard module',
    members: {
      pulse: ['Epoch seconds (float)', 'Returns current Unix timestamp in seconds.'],
      pulse_ms: ['Epoch milliseconds (int)', 'Returns current Unix timestamp in milliseconds.'],
      stamp: ['Local ISO-8601 string', 'Returns current local time as an ISO string.'],
      is_after_hours: ['Late-night check', 'Returns `hard` if local hour is >= 22 or < 5.'],
      lingered_ms: ['Elapsed milliseconds', 'Returns `pulse_ms() - start_ms`.'],
      moment: ['Local date/time Dict', 'Returns a Dict with `year, month, day, hour, minute, second, weekday, iso, epoch`.'],
      world_moment: ['UTC ISO-8601 string', 'Returns current UTC time ending with `"Z"`.'],
      dress_time: ['Format date/time', 'Formats an epoch, ISO string, or `moment()` Dict with `fmt`.'],
      read_time: ['Parse date/time string', 'Parses an ISO string or custom `fmt` into a `moment()` Dict.'],
      drift: ['Shift date/time', 'Shifts a date/time by a `{days, hours, ...}` Dict and returns an ISO string.'],
      gap: ['Time difference', 'Returns `{"seconds", "minutes", "hours", "days"}` between two timestamps.'],
      mark_date: ['Construct date Dict', 'Builds a date Dict from integer year/month/day/hour/minute/second.'],
    },
  },
  'std/pillowtalk': {
    doc: 'JSON serialization and deserialization standard module',
    members: {
      murmur: ['Serialize to JSON string', 'Converts a Lustyx value to JSON (raises `PillowtalkError` on failure).'],
      decipher: ['Parse JSON string', 'Parses a JSON string into Lustyx values (raises `PillowtalkError` on failure).'],
    },
  },
  'std/smut': {
    doc: 'Lightweight UTF-8 text file I/O and basic file helpers',
    members: {
      devour: ['Read entire file', 'Reads a UTF-8 text file as a String (10MB limit; raises `SmutError` on failure).'],
      read_pages: ['Read lines as List', 'Reads all lines with `\\r\\n`/`\\n` stripped into a `List[String]` (10MB limit).'],
      skim: ['Stream file line-by-line', 'Streams lines in O(1) memory and calls `fn(line)` (return value ignored; raises `IgnoredSafewordError` past `max_thrust`, `SmutError` past 10MB line limit).'],
      inscribe: ['Overwrite file', 'Writes UTF-8 text to a file (raises `SmutError` if parent directory does not exist).'],
      scribble: ['Append to file', 'Appends UTF-8 text to a file (creates file if missing; raises `SmutError` if parent directory does not exist).'],
      write_pages: ['Overwrite file with lines', 'Writes a `List[String]` line-by-line (`""` if empty, otherwise trailing `\\n` on each line).'],
      exists: ['Check path existence', 'Returns `hard` if a file or directory exists, `soft` if missing or empty/NUL (web sandbox escape raises `SmutError`).'],
      size: ['File size in bytes', 'Returns the size of a regular file in bytes (raises `SmutError` if missing or a directory).'],
      burn: ['Delete regular file', 'Deletes a regular file (refuses directories and raises `SmutError`).'],
    },
  },
  'std/session': {
    doc: 'Runtime limits, exit control, CLI args, version, platform, and read-only env',
    members: {
      safewords: ['Get runtime limits', 'Returns `{"max_thrust", "max_depth", "max_range"}`.'],
      set_safewords: ['Update runtime limits', 'Dynamically updates `max_thrust`, `max_depth`, and `max_range`.'],
      retreat: ['Exit with status code', 'Raises `LustExit` with exit code 0-255 (uncatchable by `punish`).'],
      is_host: ['Check if main entry file', 'Returns `hard` when called from the entry script, or `soft` when called from code defined in an imported module (even if invoked from the entry script).'],
      args: ['CLI script arguments', 'Returns a fresh List copy of CLI arguments passed to the script.'],
      edition: ['Interpreter version', 'Returns the current Lustyx version string (`"1.4.1"`).'],
      platform: ['Runtime platform string', 'Returns `"windows"`, `"linux"`, `"macos"`, or `"web"`.'],
      env: ['Read environment variable', 'Reads environment variable `name` (read-only) or returns `default`.'],
    },
  },
};

const EN_FORBIDDEN_METHODS = {
  append: 'Python\'s .append() is blocked. Use .slide_in() instead.',
  push: 'JS\'s .push() is blocked. Use .slide_in() instead.',
  pop: '.pop() is blocked. Use .pull_out() on List or .unfasten() on Dict.',
  insert: '.insert() is blocked. Use .slip_in(idx, item) instead.',
  remove: '.remove() is blocked. Use .banish() instead.',
  clear: '.clear() is blocked. Use .cleanse() instead.',
  sort: '.sort() is blocked. Use .tame() instead.',
  reverse: '.reverse() is blocked. Use .flip() instead.',
  map: '.map() is blocked. Use .dress_up(f) instead.',
  filter: '.filter() is blocked. Use .seduce(f) instead.',
  reduce: '.reduce() is blocked. Use .melt_into(f, init) instead.',
  forEach: '.forEach() is blocked. Use .stroke(f) instead.',
  indexOf: '.indexOf() is blocked. Use .spot(item) instead.',
  includes: '.includes() is blocked. Use .holds() instead.',
  join: '.join() is blocked. Use .lace() on List or .finish() on Partner/Orgy.',
  slice: '.slice() is blocked. Use .peel(start, end) instead.',
  copy: '.copy() is blocked. Use .mirror() instead.',
  keys: '.keys() is blocked. Use .kinks() instead.',
  values: '.values() is blocked. Use .desires() instead.',
  items: '.items() is blocked. Use .pairs() instead.',
  get: '.get() is blocked. Use .peek(k, default) for safe lookup.',
  update: '.update() is blocked. Use .absorb() or .entangle() instead.',
  add: '.add() is blocked. Use .claim() on Harem instead.',
  discard: '.discard() is blocked. Use .release() on Harem instead.',
  union: '.union() is blocked. Use .entangle() instead.',
  intersection: '.intersection() is blocked. Use .overlap() instead.',
  difference: '.difference() is blocked. Use .exclude() instead.',
  upper: '.upper() is blocked. Use .scream() instead.',
  toUpperCase: '.toUpperCase() is blocked. Use .scream() instead.',
  lower: '.lower() is blocked. Use .purr() instead.',
  toLowerCase: '.toLowerCase() is blocked. Use .purr() instead.',
  strip: '.strip() is blocked. Use .undress() instead.',
  trim: '.trim() is blocked. Use .undress() instead.',
  split: '.split() is blocked. Use .tear() instead.',
  replace: '.replace() is blocked. Use .swap(old, new) instead.',
  startswith: '.startswith() is blocked. Use .leads_with() instead.',
  startsWith: '.startsWith() is blocked. Use .leads_with() instead.',
  endswith: '.endswith() is blocked. Use .trails_with() instead.',
  endsWith: '.endsWith() is blocked. Use .trails_with() instead.',
  length: '.length is not supported. Use .depth() instead.',
};

const EN_FORBIDDEN_BUILTINS = {
  len: 'There is no global len(). Use .depth() on collections or Strings.',
  typeof: 'There is no typeof. Use taste(x) or the fits operator instead.',
  print: 'Use moan() instead of print().',
  input: 'Use swallow() instead of input().',
  assert: 'Use swear(cond, msg) instead of assert.',
  sleep: 'Use refractory(ms) instead of sleep().',
  set: 'Use harem([...]) instead of set().',
};

const EN_EXAMPLES = {
  KEYWORDS: {
    spank: 'spank "Invalid state"',
  },
  DECORATORS: {
    gag: '@gag\npose quiet_work() {\n    moan("muted")\n    climax "ok"\n}',
    blindfold: '@blindfold\npose secret_op() {\n    spank "hidden cause"\n}',
  },
  BUILTINS: {
    whimper: 'whimper("Warning:", err)',
    swallow: 'touch name = swallow("Name: ")',
    swear: 'swear(x > 0, "positive value required")',
  },
};

const _KO_SNAPSHOT = {
  KEYWORDS: {},
  SPECIAL_VARS: {},
  SPECIAL_METHODS: {},
  CAST_TYPES: {},
  FITS_TYPES: {},
  ERROR_TYPES: {},
  DECORATORS: {},
  BUILTINS: {},
  METHODS_BY_TYPE: {},
  STDLIB: {},
  FORBIDDEN_METHODS: {},
  FORBIDDEN_BUILTINS: {},
  EXAMPLES: { KEYWORDS: {}, DECORATORS: {}, BUILTINS: {} },
};

for (const [k, v] of Object.entries(KEYWORDS)) {
  _KO_SNAPSHOT.KEYWORDS[k] = [v.category, v.detail, v.doc];
  if (EN_EXAMPLES.KEYWORDS[k] !== undefined) _KO_SNAPSHOT.EXAMPLES.KEYWORDS[k] = v.example;
}
for (const [k, v] of Object.entries(SPECIAL_VARS)) _KO_SNAPSHOT.SPECIAL_VARS[k] = [v.detail, v.doc];
for (const [k, v] of Object.entries(SPECIAL_METHODS)) _KO_SNAPSHOT.SPECIAL_METHODS[k] = [v.detail, v.doc];
for (const [k, v] of Object.entries(CAST_TYPES)) _KO_SNAPSHOT.CAST_TYPES[k] = [v.detail, v.doc];
for (const [k, v] of Object.entries(FITS_TYPES)) _KO_SNAPSHOT.FITS_TYPES[k] = [v.detail, v.doc];
for (const [k, v] of Object.entries(ERROR_TYPES)) _KO_SNAPSHOT.ERROR_TYPES[k] = [v.detail, v.doc];
for (const [k, v] of Object.entries(DECORATORS)) {
  _KO_SNAPSHOT.DECORATORS[k] = [v.detail, v.doc];
  if (EN_EXAMPLES.DECORATORS[k] !== undefined) _KO_SNAPSHOT.EXAMPLES.DECORATORS[k] = v.example;
}
for (const [k, v] of Object.entries(BUILTINS)) {
  _KO_SNAPSHOT.BUILTINS[k] = [v.detail, v.doc];
  if (EN_EXAMPLES.BUILTINS[k] !== undefined) _KO_SNAPSHOT.EXAMPLES.BUILTINS[k] = v.example;
}
for (const [owner, list] of Object.entries(METHODS_BY_TYPE)) {
  _KO_SNAPSHOT.METHODS_BY_TYPE[owner] = {};
  for (const m of list) _KO_SNAPSHOT.METHODS_BY_TYPE[owner][m.label] = [m.detail, m.doc];
}
for (const [modName, spec] of Object.entries(STDLIB)) {
  _KO_SNAPSHOT.STDLIB[modName] = { doc: spec.doc, summary: spec.summary, members: {} };
  for (const m of spec.members) _KO_SNAPSHOT.STDLIB[modName].members[m.label] = [m.detail, m.doc];
}
for (const [k, v] of Object.entries(FORBIDDEN_METHODS)) _KO_SNAPSHOT.FORBIDDEN_METHODS[k] = v.reason;
for (const [k, v] of Object.entries(FORBIDDEN_BUILTINS)) _KO_SNAPSHOT.FORBIDDEN_BUILTINS[k] = v.reason;

function _syncAllMethodsByName() {
  ALL_METHODS_BY_NAME.clear();
  for (const [owner, list] of Object.entries(METHODS_BY_TYPE)) {
    for (const m of list) {
      if (!ALL_METHODS_BY_NAME.has(m.label)) {
        ALL_METHODS_BY_NAME.set(m.label, []);
      }
      ALL_METHODS_BY_NAME.get(m.label).push({ owner, ...m });
    }
  }
}

function setLang(lang) {
  const next = normalizeLang(lang);
  if (next === _activeLang) return _activeLang;
  _activeLang = next;
  const isEn = next === 'en';

  for (const [k, v] of Object.entries(KEYWORDS)) {
    const src = isEn ? EN_KEYWORDS[k] : _KO_SNAPSHOT.KEYWORDS[k];
    if (src) { v.category = src[0]; v.detail = src[1]; v.doc = src[2]; }
    if (EN_EXAMPLES.KEYWORDS[k] !== undefined) {
      v.example = isEn ? EN_EXAMPLES.KEYWORDS[k] : _KO_SNAPSHOT.EXAMPLES.KEYWORDS[k];
    }
  }
  const pairMaps = [
    [SPECIAL_VARS, EN_SPECIAL_VARS, _KO_SNAPSHOT.SPECIAL_VARS, null],
    [SPECIAL_METHODS, EN_SPECIAL_METHODS, _KO_SNAPSHOT.SPECIAL_METHODS, null],
    [CAST_TYPES, EN_CAST_TYPES, _KO_SNAPSHOT.CAST_TYPES, null],
    [FITS_TYPES, EN_FITS_TYPES, _KO_SNAPSHOT.FITS_TYPES, null],
    [ERROR_TYPES, EN_ERROR_TYPES, _KO_SNAPSHOT.ERROR_TYPES, null],
    [DECORATORS, EN_DECORATORS, _KO_SNAPSHOT.DECORATORS, 'DECORATORS'],
    [BUILTINS, EN_BUILTINS, _KO_SNAPSHOT.BUILTINS, 'BUILTINS'],
  ];
  for (const [target, enMap, koMap, exKey] of pairMaps) {
    for (const [k, v] of Object.entries(target)) {
      const src = isEn ? enMap[k] : koMap[k];
      if (src) { v.detail = src[0]; v.doc = src[1]; }
      if (exKey && EN_EXAMPLES[exKey][k] !== undefined) {
        v.example = isEn ? EN_EXAMPLES[exKey][k] : _KO_SNAPSHOT.EXAMPLES[exKey][k];
      }
    }
  }
  for (const [owner, list] of Object.entries(METHODS_BY_TYPE)) {
    const enOwner = EN_METHODS_BY_TYPE[owner] || {};
    const koOwner = _KO_SNAPSHOT.METHODS_BY_TYPE[owner] || {};
    for (const m of list) {
      const src = isEn
        ? (enOwner[m.label] || (owner === 'Scar' ? EN_METHODS_BY_TYPE.String[m.label] : null) || EN_COLLAR_METHODS[m.label])
        : koOwner[m.label];
      if (src) { m.detail = src[0]; m.doc = src[1]; }
    }
  }
  for (const [modName, spec] of Object.entries(STDLIB)) {
    const enMod = EN_STDLIB[modName];
    const koMod = _KO_SNAPSHOT.STDLIB[modName];
    if (isEn && enMod) {
      spec.doc = enMod.doc;
      spec.summary = enMod.doc;
    } else if (koMod) {
      spec.doc = koMod.doc;
      spec.summary = koMod.summary;
    }
    for (const m of spec.members) {
      const src = isEn ? (enMod && enMod.members[m.label]) : (koMod && koMod.members[m.label]);
      if (src) { m.detail = src[0]; m.doc = src[1]; }
    }
  }
  for (const [k, v] of Object.entries(FORBIDDEN_METHODS)) {
    v.reason = isEn && EN_FORBIDDEN_METHODS[k] ? EN_FORBIDDEN_METHODS[k] : _KO_SNAPSHOT.FORBIDDEN_METHODS[k];
  }
  for (const [k, v] of Object.entries(FORBIDDEN_BUILTINS)) {
    v.reason = isEn && EN_FORBIDDEN_BUILTINS[k] ? EN_FORBIDDEN_BUILTINS[k] : _KO_SNAPSHOT.FORBIDDEN_BUILTINS[k];
  }
  _syncAllMethodsByName();
  return _activeLang;
}

const getOwn = (obj, key) => (obj && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined);

// Strip Object.prototype from static lookup dictionaries so prototype keys
// (toString, valueOf, constructor, __proto__) can never shadow user symbols.
for (const tbl of [
  KEYWORDS,
  SPECIAL_VARS,
  SPECIAL_METHODS,
  CAST_TYPES,
  FITS_TYPES,
  ERROR_TYPES,
  DECORATORS,
  BUILTINS,
  METHODS_BY_TYPE,
  STDLIB,
  FORBIDDEN_METHODS,
  FORBIDDEN_BUILTINS,
]) {
  Object.setPrototypeOf(tbl, null);
}

module.exports = {
  KEYWORDS,
  SPECIAL_VARS,
  SPECIAL_METHODS,
  CAST_TYPES,
  FITS_TYPES,
  ERROR_TYPES,
  DECORATORS,
  BUILTINS,
  METHODS_BY_TYPE,
  STDLIB,
  FORBIDDEN_METHODS,
  FORBIDDEN_BUILTINS,
  ALL_METHODS_BY_NAME,
  getOwn,
  getLang,
  setLang,
  tr,
};
