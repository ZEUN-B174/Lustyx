# 04. Object-Oriented Programming (`Role` · Inheritance · `Contract`)

Lustyx provides a class-based OOP model built around **`role` / `dom role`** and interface specifications via **`contract`**.

---

## 1. `role` vs `dom role`, Core Terms, and Single Inheritance (`sub`)

Lustyx's OOP vocabulary maps onto Dom/Sub metaphors:

| Keyword / Term | Origin & Meaning | Description |
| --- | --- | --- |
| **`dom role`** | **dominant role** | An inheritable **base class** (parent class) |
| **`sub`** | **submissive** | Single-inheritance keyword for a **subclass** inheriting from a `dom role` |
| **`obey`** | Override | Modifier marking a subclass method that overrides a parent `dom role` method |
| **`master`** | Super proxy | Invokes an overridden parent method inside a subclass (`master.method(...)`) |
| **`contract` / `submits_to`** | Interface / Implements | Declares required public method signatures and enforces implementation |

- **`role Name { ... }`**: A standalone concrete class; cannot be inherited by another `role`.
- **`dom role DomRole { ... }`**: An inheritable base class.
- **`role SubRole sub DomRole { ... }`**: Inherits from a single `dom role` (dotted module references like `mod.DomRole` are supported). Inheriting from a plain `role` raises **`LustTypeError`**.
- For multi-level inheritance, intermediate classes must also be declared as `dom role MidRole sub DomRole { ... }`.

---

## 2. Fields, `init` Constructor, and Auto-Constructors

Only **fields (`touch`/`chastity`)** and **methods (`pose`)** may be declared inside a `role` body.

- **No Undeclared Fields**: All instance and static fields must be declared in the `role` body. Assigning to an undeclared field such as `self.x = 1` raises **`LustRuntimeError`**.
- **Explicit Constructor (`init`)**: Defining `pose init(...) { ... }` runs automatically on `RoleName(...)` (supports positional, keyword, and default arguments). Returning any non-`dry` value via `climax expr` raises **`LustTypeError`** (bare `climax` is permitted).
- **Auto-Constructor**: Only when neither the `role` nor any ancestor `dom role` defines an inheritable (non-`locked`) `init`, Lustyx generates an auto-constructor accepting arguments in declaration order for **all instance mutable (`touch`) fields regardless of visibility (`exposed`, `intimate`, `locked`)** from the top `dom role` down. (Otherwise the ancestor's non-`locked` `init` is inherited; `locked pose init` is skipped. Post-construction external access to `intimate`/`locked` fields still raises `BoundaryViolationError`.)
  - `chastity` (constant) and `freeuse` (static) fields are excluded from auto-constructor parameters.
  - When a subclass redeclares a non-`locked` (`exposed`/`intimate`) field with the same name as an ancestor field, that parameter slot updates in place (or is removed if redeclared as `chastity`).
  - `locked` fields are fully isolated per class and never overwrite or remove another class's slot. If the inheritance chain ends up with **duplicate mutable field names involving a `locked` field**, only zero-arg `Role()` is allowed; passing arguments raises **`LustTypeError`** (define `pose init(...)` explicitly).
  - Omitted fields retain their declared defaults (or `dry`), and keyword arguments (`Servant(devotion=80, name="Aria")`) are supported.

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

## 3. String Conversion Hook (`moan_as`)

Defining `exposed pose moan_as() { climax "..." }` customizes output for `moan(inst)`, `m"{inst}"`, and `String(inst)`.

- Must be `exposed` and callable with zero required arguments (`LustTypeError`).
- Must return a `String` (`LustTypeError`).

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
    moan(m"Drawn card: {c}")
} aftercare
```

---

## 4. Access Control (`exposed` · `intimate` · `locked`)

Every field and method accepts at most one visibility modifier (defaults to `exposed`). Unauthorized access raises **`BoundaryViolationError`**.

| Modifier | Accessible From | Notes |
| --- | --- | --- |
| `exposed` | Anywhere (default) | Publicly visible on instances and roles |
| `intimate` | Declaring `role` and its inheriting sub roles | Protected; blocked from external callers |
| `locked` | Methods of the declaring `role` only | **Strictly isolated across inheritance** — parent and child roles may each hold independent `locked` fields with the same name |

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

## 5. Static Members (`freeuse`), Overrides (`obey`), and Parent Calls (`master`)

### Static Members (`freeuse`)
- Declare class-level fields and methods using `freeuse touch`, `freeuse chastity`, or `freeuse pose`.
- Accessible via `RoleName.attr` or instance fallback `inst.attr`.
- Inside `freeuse` methods, `self` and `master` are not bound; sibling static members of the same `role` can be referenced directly by name.
- Restrictions: `freeuse` cannot be combined with `obey`, `init`, or `moan_as` (`LustSyntaxError`), and static method names cannot collide with instance method names across the inheritance chain (`DisobedienceError`).

### Overrides (`obey`) & Parent Calls (`master`)
- Subclasses may mark overridden non-`locked` parent methods with `obey`.
- Using `obey` on a `locked` method or when no matching parent method exists raises **`DisobedienceError`**.
- Invoke the parent's implementation via **`master.method(...)`** (`master` must always be followed by `.method`, and cannot access `locked` parent methods).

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
    moan(tc.label(), "| Total created:", Counter.created)
} aftercare
```

---

## 6. Contracts (`contract` / `submits_to`)

A `contract` specifies `exposed` method signatures that implementing roles must satisfy.

- Only method signatures of the form `contract Name { [exposed] pose method(a, b = 1) }` are permitted.
- `role SubRole submits_to C1, C2 { ... }` validates compliance immediately upon declaration (including inherited contracts).
  - Missing methods, non-`exposed` visibility, or incompatible parameter counts raise **`ContractBreachError`**.
  - Implementations may accept additional optional parameters or require fewer mandatory parameters (`impl_min <= sig_min` and `impl_max >= sig_max`).
- Test whether an instance fulfills a contract using `inst fits ContractName`.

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
