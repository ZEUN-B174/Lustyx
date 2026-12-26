# 03. Data Structures (`List` · `Dict` · `Harem`) & Strings

To preserve **full immersion**, Lustyx blocks Python and JavaScript built-in methods (`.append()`, `.pop()`, `.sort()`, `.strip()`, `.split()`, `.keys()`, `.get()`, etc.). Instead, it provides **68 dedicated methods** across `List` (21), `Dict` (15), `Harem` (20), and `String` (12).

---

## 1. Shared Rules

- **Strict Type Separation (`Bool` vs `Number`)**:
  - Equality (`==`), `Dict` keys, `Harem` elements, and `collar` keys strictly distinguish `hard` from `1` and `soft` from `0`.
- **6 Shared Collection Methods (`List`, `Dict`, `Harem`)**:
  - `depth()`: Returns the element (or entry) count as an integer.
  - `cleanse()`: Removes all entries and returns `self` (raises `CollarViolationError` if collared).
  - `mirror()`: Returns an uncollared shallow copy regardless of lock status.
  - `collar([key])`: Write-locks the collection. Omitting `key` applies a **permanent, irreversible lock**; providing a key allows unlocking only with that exact key.
  - `uncollar(key)`: Unlocks the collection using the matching key from `collar(key)`.
  - `is_collared()`: Returns `Bool` (`hard` / `soft`) indicating whether the collection is locked.

---

## 2. `List` Fundamentals & Methods (21)

### `List` Basics
- **Creation**: `[1, "two", hard,]` (trailing comma allowed). Nested lists (`[[1, 2], [3, 4]]`) are supported.
- **Indexing (`arr[idx]`)**: 0-based with **negative indexing** (`arr[-1]` is the last element). Indices must be integers (`LustTypeError`); out-of-range access raises **`TooDeepError`**. (Python `arr[1:3]` slice syntax is not supported — use `arr.peel(1, 3)` instead.)
- **Element Mutation**: `arr[0] = 99`, `arr[0] += 5`, `arr[0] harder`, `arr[0] gentler` mutate elements in place (raises **`CollarViolationError`** if collared).
- **Concatenation, Equality, Membership, Iteration**:
  - `a + b`: Returns a new concatenated `List` (`List` + `List` only).
  - `a == b`: Recursive structural equality (`hard != 1`).
  - `x in arr` / `x not in arr`: Containment check (same as `arr.holds(x)`).
  - `caress x in arr { ... }` / `caress idx, x in arr { ... }`: Iterates in order.

```lustyx
foreplay {
    touch nums = [30, 10, 20]
    moan("First:", nums[0], "| Last:", nums[-1])

    // Swap two elements and compound assign
    touch tmp = nums[0]
    nums[0] = nums[1]
    nums[1] = tmp
    nums[2] += 5
    moan("Updated:", nums, "| Concat:", nums + [40])   // [10, 30, 25] [10, 30, 25, 40]
} aftercare
```

### `List` Methods (21)

| Category | Method | Returns | Description |
| --- | --- | --- | --- |
| Mutating | `slide_in(*items)` | New length (`Number`) | Appends one or more items to the end |
| Mutating | `slip_in(idx, item)` | New length (`Number`) | Inserts `item` at `idx` (negative `[-n, -1]` counts from end; only `< -n` / `> n` clamp to ends) |
| Mutating | `pull_out([idx])` | Removed value | Pops last item or item at `idx`. Empty list raises **`DryPullOutError`**; bad index raises **`TooDeepError`** |
| Mutating | `banish(item)` | Removed value | Removes and returns first matching item (`==`); raises `LustRuntimeError` if missing |
| Mutating | `flip()` | `self` | Reverses the list in place |
| Mutating | `tame(key_fn=dry, reverse=soft)` | `self` | Sorts in place. `key_fn` must be callable (`Position`, `Type`, `Role`, etc.) or `dry`, `reverse` must be `Bool`, and keys must be all numbers (no `NaN`) or all strings. Raises `LustRuntimeError` if mutated during sorting |
| Mutating | `cleanse()` | `self` | Removes all elements |
| Query / Transform | `dress_up(f)` | New `List` | Maps `f(x)` over each element |
| Query / Transform | `seduce(f)` | New `List` | Filters elements where `f(x)` is truthy |
| Query / Transform | `melt_into(f, initial)` | Accumulated value | Reduces sequentially via `acc = f(acc, x)` |
| Query / Transform | `stroke(f)` | `dry` | Invokes `f(x)` for each element (forEach) |
| Query / Transform | `holds(item)` | `Bool` | Membership test (`item in list`) |
| Query / Transform | `spot(item)` | `Number` | First matching index, or `-1` if not found |
| Query / Transform | `lace(sep=", ")` | `String` | Converts items to Strings and joins with `sep` |
| Query / Transform | `peel(start=0, end=dry)` | New `List` | Slices `[start:end]` |
| Query / Transform | `hold_back(count=1)` | New `List` | Drops the last `count` items (`[]` if empty or `count >= depth()`) |
| Query / Transform | `depth()` | `Number` | Returns list length |
| Lock / Copy | `collar([key])` | `self` | Write-locks the list |
| Lock / Copy | `uncollar(key)` | `self` | Unlocks with matching key |
| Lock / Copy | `is_collared()` | `Bool` | Lock status |
| Lock / Copy | `mirror()` | New `List` | Uncollared shallow copy |

```lustyx
foreplay {
    touch nums = [3, 1, 4, 1]
    nums.slide_in(5, 9)
    nums.tame()
    moan(nums.lace(" -> "))                    // 1 -> 1 -> 3 -> 4 -> 5 -> 9
    moan(nums.seduce(x -> x >= 4))              // [4, 5, 9]
    moan(nums.melt_into((a, b) -> a + b, 0))    // 23
} aftercare
```

---

## 3. `Dict` Fundamentals & Methods (15)

### `Dict` Basics
- **Creation**: `{"host": "localhost", "port": 8080}` (trailing comma allowed, insertion order preserved).
- **Allowed Key Types**: Only `String`, `Number` (excluding `NaN`), `Bool`, and `dry` are allowed; other types raise **`TabooKeyError`**. `hard`/`1` and `soft`/`0` are distinct keys.
- **Lookup, Insert, Update**:
  - `d["key"]`: Looks up key. **Missing keys raise `HardLimitError`**; use `d.peek("key", default)` or `d.holds("key")` for safe lookups.
  - `d["new_key"] = val`: Inserts or overwrites a key (`CollarViolationError` if collared).
  - `d["cnt"] += 1` / `d["cnt"] harder`: Mutates an existing key in place (`HardLimitError` if missing).
- **Membership, Iteration, Merging**:
  - `k in d` / `k not in d`: Key existence check (`TabooKeyError` types return `soft` rather than raising).
  - `caress k in d { ... }` (keys), `caress k, v in d { ... }` (key-value pairs).
  - `d1 + d2` is not allowed (`LustTypeError`); use `d1.entangle(d2)` for non-destructive merge or `d1.absorb(d2)` for in-place merge.

```lustyx
foreplay {
    touch user = {"name": "Aria", "score": 10}
    user["role"] = "Host"          // insert new key
    user["score"] += 5             // update existing key
    moan(user["name"], user["score"], user.peek("rank", "normal"))
} aftercare
```

### `Dict` Methods (15)

Only `String`, `Number` (no `NaN`), `Bool`, and `dry` are valid keys (otherwise **`TabooKeyError`**), and insertion order is preserved. Accessing a missing key with `d[k]` or `unfasten(k)` raises **`HardLimitError`**.

| Category | Method | Returns | Description |
| --- | --- | --- | --- |
| Mutating | `unfasten(k)` | Removed value | Deletes key `k` and returns its value (`HardLimitError` if missing) |
| Mutating | `absorb(other)` | `self` | Merges entries from `other` into `self` in place |
| Mutating | `cleanse()` | `self` | Removes all entries |
| Query / Transform | `kinks()` | New `List` | List of all keys |
| Query / Transform | `desires()` | New `List` | List of all values |
| Query / Transform | `pairs()` | New `List` | List of `[key, value]` pairs |
| Query / Transform | `holds(k)` | `Bool` | Key existence (`k in d`) |
| Query / Transform | `peek(k, default=dry)` | Value or `default` | Safe lookup without raising |
| Query / Transform | `entangle(other)` | New `Dict` | Non-destructive merge (`other` keys take precedence) |
| Query / Transform | `seduce(f)` | New `Dict` | Returns entries where `f(k, v)` is truthy |
| Query / Transform | `depth()` | `Number` | Number of entries |
| Lock / Copy | `collar([key])` | `self` | Write-locks the dict |
| Lock / Copy | `uncollar(key)` | `self` | Unlocks with matching key |
| Lock / Copy | `is_collared()` | `Bool` | Lock status |
| Lock / Copy | `mirror()` | New `Dict` | Uncollared shallow copy |

```lustyx
foreplay {
    touch cfg = {"host": "localhost", "port": 8080}
    touch merged = cfg.entangle({"port": 9000, "tls": hard})
    moan("Safe peek:", merged.peek("timeout", 30))
    moan("Filtered:", merged.seduce((k, v) -> k != "host"))
} aftercare
```

---

## 4. `Harem` (Insertion-Ordered Set) Fundamentals & Methods (20)

### `Harem` Basics
- **Creation**: `harem()` (empty) or `harem([1, 2, 2, hard])`. Accepts `List`, `Harem`, `Dict` (keys), or `String` (characters); also supports `expr as Harem`.
- **Deduplication & Ordering**: Automatically removes duplicates while preserving first-seen insertion order. Elements follow `Dict` key hashability rules (`TabooKeyError`), and `hard` vs `1` are distinct.
- **Membership & Iteration**: Check with `x in h` / `x not in h`, and iterate with `caress x in h { ... }` or `caress idx, x in h { ... }`. (Direct indexing `h[0]` is unsupported; call `h.lineup()` first to convert to a `List`.)

### `Harem` Methods (20)

| Category | Method | Returns | Description |
| --- | --- | --- | --- |
| Mutating | `claim(*items)` | `self` | Adds 1 or more items (0 args raises `LustTypeError`) |
| Mutating | `banish(item)` | `self` | Removes `item` (raises **`HardLimitError`** if missing) |
| Mutating | `release(item)` | `Bool` | Removes `item` and returns `hard` if present, else `soft` |
| Mutating | `cleanse()` | `self` | Removes all elements |
| Query / Transform | `holds(item)` | `Bool` | Membership test |
| Query / Transform | `lineup()` | New `List` | Converts to `List` in insertion order |
| Query / Transform | `seduce(f)` | New `Harem` | Filters elements where `f(x)` is truthy |
| Query / Transform | `dress_up(f)` | New `Harem` | Maps `f(x)` into a new `Harem` |
| Query / Transform | `stroke(f)` | `dry` | Invokes `f(x)` for each element |
| Query / Transform | `depth()` | `Number` | Element count |
| Set Operations | `entangle(other)` | New `Harem` | Union ($A \cup B$) |
| Set Operations | `overlap(other)` | New `Harem` | Intersection ($A \cap B$) |
| Set Operations | `exclude(other)` | New `Harem` | Difference ($A \setminus B$) |
| Set Operations | `clash(other)` | New `Harem` | Symmetric difference ($A \triangle B$) |
| Set Operations | `bows_to(other)` | `Bool` | Subset check ($A \subseteq B$) |
| Set Operations | `dominates(other)` | `Bool` | Superset check ($A \supseteq B$) |
| Lock / Copy | `collar([key])` | `self` | Write-locks the harem |
| Lock / Copy | `uncollar(key)` | `self` | Unlocks with matching key |
| Lock / Copy | `is_collared()` | `Bool` | Lock status |
| Lock / Copy | `mirror()` | New `Harem` | Uncollared shallow copy |

```lustyx
foreplay {
    touch a = harem([1, 2, 3])
    touch b = harem([3, 4])
    moan("Union:", a.entangle(b).lineup())         // [1, 2, 3, 4]
    moan("Intersection:", a.overlap(b).lineup())   // [3]
    moan("Difference:", a.exclude(b).lineup())     // [1, 2]
} aftercare
```

---

## 5. `String` Fundamentals & Methods (12)

### `String` Basics
- **Immutability**: Strings are immutable (`s[0] = "A"` raises `LustTypeError`), and every method returns a new String.
- **Indexing (`s[idx]`)**: 0-based with negative indexing (`s[-1]` is the last character). Out-of-bounds access raises **`TooDeepError`**. Use `s.peel(start, end)` for substring slicing.
- **Concatenation, Interpolation, Containment, Iteration**:
  - `"hi " + "velvet"`: Only String + String (or `Scar`) works (`"Score: " + 10` raises `LustTypeError` — use `m"Score: {10}"` or `"Score: " + 10 as String`).
  - `sub in s` / `sub not in s`: Substring check (same as `s.holds(sub)`; left operand must be a `String`).
  - `caress ch in s { ... }` / `caress idx, ch in s { ... }`: Iterates character by character.

```lustyx
foreplay {
    touch word = "Velvet"
    moan("First:", word[0], "| Last:", word[-1], "| Slice:", word.peel(0, 3))
    moan("Contains:", "lve" in word, "| Length:", word.depth())
} aftercare
```

### `String` Methods (12)

| Method | Description |
| --- | --- |
| `scream()` | Converts all characters to uppercase |
| `purr()` | Converts all characters to lowercase |
| `undress(chars=dry)` | Strips leading/trailing whitespace or specified `chars` |
| `tear(sep=dry)` | Splits by `sep` into a `List` (`sep == ""` raises `LustRuntimeError`) |
| `swap(old, new)` | Replaces occurrences of `old` with `new` |
| `holds(sub)` | Returns `Bool` indicating substring containment |
| `leads_with(prefix)` | Returns `Bool` indicating prefix match |
| `trails_with(suffix)` | Returns `Bool` indicating suffix match |
| `peel(start=0, end=dry)` | Slices substring `[start:end]` |
| `muffle(mask="*")` | Replaces all non-whitespace characters with `mask` |
| `pant(n)` | Repeats the string `n` times (capped at 10,000,000 characters) |
| `depth()` | Returns string length (`Number`) |

```lustyx
foreplay {
    touch s = "  Velvet Manor  ".undress()
    moan(s.scream())               // VELVET MANOR
    moan(s.tear(" "))              // ["Velvet", "Manor"]
    moan("secret".muffle("#"))     // ######
    moan("ah!".pant(3))            // ah!ah!ah!
} aftercare
```

---

## 6. Collar Write-Locking (`collar` / `uncollar`)

`collar` is a runtime lock blocking all mutating operations on `List`, `Dict`, and `Harem` (index/key assignment, `slide_in`, `pull_out`, `unfasten`, `claim`, `cleanse`, etc.).

- **Keyed Lock**: Lock with `col.collar("secret")` and unlock with `col.uncollar("secret")`. Keys strictly distinguish `hard` from `1`, and `NaN` cannot be used (`TabooKeyError`). Providing the wrong key or re-collaring an already collared collection raises **`CollarViolationError`**.
- **Permanent Lock**: Calling `col.collar()` with no arguments locks the collection **permanently** so no key can unlock it. If you need a mutable copy, call `col.mirror()`.

```lustyx
foreplay {
    touch vault = {"pin": 1234}.collar("master_key")
    beg {
        vault["pin"] = 0
    } punish (CollarViolationError as err) {
        moan("Collar guard triggered:", err.message)
    }

    vault.uncollar("master_key")
    vault["pin"] = 5678
    moan("Updated:", vault)
} aftercare
```
