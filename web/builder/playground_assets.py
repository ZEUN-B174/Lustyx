"""Playground browser bundle and example preset generators."""

from __future__ import annotations

import json
import posixpath
import re
from pathlib import Path
from typing import Dict, List, Set

from .config import LUSTYX_SHORT_VERSION, REPO_ROOT

_LOCAL_REQUIRE_RE = re.compile(r"""\brequire\(\s*(['"])(\.\.?/[^'"]+)\1\s*\)""")


def _resolve_vscode_module_id(from_id: str, req: str) -> str:
    base_dir = posixpath.dirname(from_id) if "/" in from_id else ""
    joined = posixpath.normpath(posixpath.join(base_dir, req)) if base_dir else posixpath.normpath(req)
    if not joined.endswith(".js"):
        joined += ".js"
    return joined


def build_vscode_lang_bundle() -> str:
    """Recursively bundle CommonJS modules from lustyx-vscode/ for browser usage."""
    vscode_root = REPO_ROOT / "lustyx-vscode"
    entry_ids = ("languageData.js", "parser.js", "analyzer.js", "intellisense.js")
    modules: Dict[str, str] = {}
    visited: Set[str] = set()

    def collect(mod_id: str) -> None:
        if mod_id in visited:
            return
        visited.add(mod_id)
        mod_path = (vscode_root / mod_id).resolve()
        if not mod_path.is_file():
            raise FileNotFoundError(f"Missing lustyx-vscode bundle module: {mod_id} ({mod_path})")
        if vscode_root.resolve() not in mod_path.parents:
            raise ValueError(f"Bundle module escapes lustyx-vscode root: {mod_id}")
        source = mod_path.read_text(encoding="utf-8")
        # Collect dependencies first (post-order) for readable bundle layout.
        for match in _LOCAL_REQUIRE_RE.finditer(source):
            dep_id = _resolve_vscode_module_id(mod_id, match.group(2))
            collect(dep_id)
        modules[mod_id] = source

    for entry in entry_ids:
        collect(entry)

    mod_entries: List[str] = []
    for mod_id, source in modules.items():
        mod_entries.append(
            f"    {json.dumps(mod_id)}: function (module, exports, require) {{\n"
            + source
            + "\n    }"
        )
    modules_js = ",\n".join(mod_entries)
    entries_assign = ",\n".join(
        f"    __require('__entry__', {json.dumps('./' + e)})" for e in entry_ids
    )

    return (
        "/* Auto-generated browser bundle from lustyx-vscode/ modules */\n"
        "(function (global) {\n"
        "  'use strict';\n"
        "  const __modules = {\n"
        + modules_js
        + "\n  };\n"
        "  const __cache = Object.create(null);\n"
        "  function __resolve(fromId, req) {\n"
        "    if (!req || (!req.startsWith('./') && !req.startsWith('../'))) {\n"
        "      throw new Error('Unsupported non-relative require: ' + req + ' (from ' + fromId + ')');\n"
        "    }\n"
        "    const baseParts = fromId === '__entry__' ? [] : fromId.split('/').slice(0, -1);\n"
        "    for (const seg of req.split('/')) {\n"
        "      if (!seg || seg === '.') continue;\n"
        "      if (seg === '..') {\n"
        "        baseParts.pop();\n"
        "      } else {\n"
        "        baseParts.push(seg);\n"
        "      }\n"
        "    }\n"
        "    let id = baseParts.join('/');\n"
        "    if (!id.endsWith('.js')) id += '.js';\n"
        "    return id;\n"
        "  }\n"
        "  function __require(fromId, req) {\n"
        "    const id = __resolve(fromId, req);\n"
        "    if (__cache[id]) return __cache[id].exports;\n"
        "    const factory = __modules[id];\n"
        "    if (!factory) throw new Error('Unknown module: ' + req + ' (from ' + fromId + ')');\n"
        "    const mod = { exports: {} };\n"
        "    __cache[id] = mod;\n"
        "    factory(mod, mod.exports, function (childReq) { return __require(id, childReq); });\n"
        "    return mod.exports;\n"
        "  }\n"
        "  global.LustyxLang = Object.assign(\n"
        "    {},\n"
        + entries_assign
        + "\n  );\n"
        "})(typeof window !== 'undefined' ? window : globalThis);\n"
    )


def build_examples_js() -> str:
    hello_code = (REPO_ROOT / "hello.lx").read_text(encoding="utf-8-sig")
    hello_world_code = (REPO_ROOT / "hello_world.lx").read_text(encoding="utf-8-sig")
    velvet_trial_code = (REPO_ROOT / "velvet_trial.lx").read_text(encoding="utf-8-sig")
    demo_code = (REPO_ROOT / "demo.lx").read_text(encoding="utf-8-sig")

    multifile_main = """// 멀티파일 invite / from ... invite 데모
// 상단의 'atelier.lx' 탭도 클릭해서 함께 수정해 보세요!
invite "./atelier.lx" as atelier
from "./atelier.lx" invite house_motto

foreplay {
    moan("=== 멀티파일 모듈 invite 실행 ===")
    moan(house_motto())

    touch guest = atelier.VelvetGuest("Aria", 3)
    moan(m"환영합니다: {guest}")
    guest.toast()
} aftercare
"""
    multifile_atelier = """// atelier.lx — main.lx에서 invite되는 커스텀 모듈
chastity MANOR_NAME = "Velvet Manor"
locked touch internal_secret = "외부 비공개"

pose house_motto() {
    climax m"[{MANOR_NAME}] 완벽한 몰입, 철저한 애프터케어."
}

role VelvetGuest {
    exposed touch name = "Guest"
    exposed touch tier = 1

    exposed pose moan_as() {
        climax m"{self.name} (Tier {self.tier})"
    }

    exposed pose toast() {
        whisper("멀티파일 모듈 메서드 호출됨")
        moan(m"{self.name}님이 {MANOR_NAME} 라운지에서 건배합니다!")
    }
}
"""
    concurrency_inspector_code = """// 동시성 워커(partner · orgy · cuffs) & 인스펙터 체험 예제
// 실행 후 우측 '인스펙터' 탭을 열어 워커 상태, safewords 상한, 전역 심볼을 확인해 보세요!

invite "std/session" as s

pose prepare_token(label) {
    refractory(20)
    climax label.scream()
}

foreplay {
    touch lock = cuffs()
    touch p1 = partner("Aria", prepare_token, "velvet")
    touch p2 = partner("Luna", prepare_token, "manor")
    moan("파트너 결과:", p1.finish(), p2.finish())

    touch pool = orgy(["Sera", "Kira"])
    touch box = [0]
    caress n in 1 till 4 {
        pool.dispatch((v) -> {
            lock.tie_up(2.0)
            beg {
                box[0] += v
            } soothe {
                lock.untie()
            }
            climax v * 10
        }, n)
    }
    moan("풀 결과:", pool.finish(), "| 합계:", box[0])
    moan("안전장치:", s.safewords())
} aftercare
"""

    hello_world_code_en = r"""// ============================================================
// Hello, World! — Lustyx (.lx) v1.4.0 Over-Engineered Edition
// ============================================================

chastity TARGET = "World"

contract GreetingRitual {
    exposed pose prepare_part(word, delay_ms)
    exposed pose deliver(message)
}

dom role BaseGreeter {
    locked touch secret_bang = "!"

    exposed pose get_bang() {
        climax self.secret_bang
    }

    exposed pose deliver(message) {
        moan(message)
    }
}

role HelloGreeter sub BaseGreeter submits_to GreetingRitual {
    // @gag: forces all moan() output inside to be muted
    @gag
    exposed pose cleanse(raw_text) {
        moan("Mmph...! (This message is muted by @gag)")
        climax raw_text.undress()
    }

    exposed pose prepare_part(word, delay_ms) {
        refractory(delay_ms)
        climax self.cleanse(word)
    }

    obey exposed pose deliver(message) {
        whisper("Initiating final output ritual...")
        master.deliver(message)
    }
}

foreplay {
    touch greeter = HelloGreeter()

    // 1) Verify chastity constant protection
    beg {
        TARGET = "Goodbye"
    } punish (ChastityViolationError as err) {
        whimper("Blocked constant mutation ->", err.message)
    }

    // 2) Prepare word fragments via partner workers + collect with .finish()
    touch p_hello = partner("hello", greeter.prepare_part, "   Hello   ", 25)
    touch p_world = partner("world", greeter.prepare_part, m"  {TARGET.purr()}  ", 15)
    touch parts = [p_hello.finish(), p_world.finish().swap("world", "World")]

    // 3) Assemble "Hello, World" with collar + collection methods
    parts.slide_in("intruder")
    parts.collar("hello_key")

    beg {
        parts.slide_in("trespasser")
    } punish (CollarViolationError as err) {
        whimper("Blocked collar mutation ->", err.message)
    }

    parts.uncollar("hello_key")
    touch greeting = parts.hold_back().lace(", ") + greeter.get_bang()

    // 4) Final output (prints "Hello, World!" cleanly with -q)
    greeter.deliver(greeting)
} aftercare
"""

    demo_code_en = r"""// ============================================================
// Lustyx (.lx) v1.4.0 Comprehensive Feature Demo
// Run locally: python -m lustyx --lang en <file.lx>
// ============================================================

invite "std/pleasure" as pleasure
invite "std/afterglow" as glow
invite "std/pillowtalk" as pillowtalk
invite "std/smut" as smut
invite "std/session" as session
from "std/pleasure" invite (PI as CIRCLE_PI, smooth)

chastity MANOR_NAME = "Velvet Manor"

// --- Decorators & Functions ---
@gag
pose silent_helper(tag) {
    moan("This line is muted by @gag:", tag)
    climax m"[{tag}] done"
}

@blindfold
pose secret_gate(allow) {
    probe not allow {
        spank "Top-secret internal error message"
    }
    climax "granted"
}

pose score_calc(base, bonus = 10, mult = 1) {
    climax (base + bonus) * mult
}

pose make_accumulator(start = 0) {
    touch total = start
    climax (delta = 1) -> {
        total += delta
        climax total
    }
}

// --- OOP: Contract, dom role, role, freeuse, obey, master, locked isolation ---
contract VaultSpec {
    exposed pose reveal()
}

dom role DomVault {
    freeuse chastity TAG = "Velvet Vault"
    freeuse touch opened = 0
    locked touch secret = "Parent Dom's private secret"

    freeuse exposed pose bump(step = 1) {
        DomVault.opened += step
        climax DomVault.opened
    }

    exposed pose read_dom_secret() {
        climax self.secret
    }

    exposed pose describe() {
        climax m"DomVault({DomVault.TAG})"
    }
}

role SubVault sub DomVault submits_to VaultSpec {
    exposed touch label = "alpha"
    locked touch secret = "Child Sub's isolated secret"

    exposed pose read_sub_secret() {
        climax self.secret
    }

    obey exposed pose describe() {
        climax m"{master.describe()} -> {self.label}"
    }

    exposed pose reveal() {
        climax m"{self.describe()} | dom={self.read_dom_secret()} | sub={self.read_sub_secret()}"
    }

    exposed pose moan_as() {
        climax m"<SubVault:{self.label}>"
    }
}

foreplay {
    moan(m"=== [1] Literals & Operators ({MANOR_NAME}) ===")
    touch hex_val = 0xff
    touch bin_val = 0b1010
    touch raw_path = r"C:\velvet\secrets\notes.lx"
    touch quo = 17 ~/ 5
    touch bits = (0b1100 & 0b1010) | (1 << 2)
    touch casted = ("42" as Number) + 8
    swear(quo == 3 and casted == 50, "Arithmetic and casting check")
    swear(hard != 1 and (hard fits Bool) and (dry fits Dry), "Strict type separation check")
    moan(m"hex={hex_val}, bin={bin_val}, 17~/5={quo}, bits={bits}, path={raw_path}")

    moan("\n=== [2] Control Flow: probe / fantasy / thrust / caress ===")
    touch tier = 2
    fantasy tier {
        scene 1 {
            moan("Tier: Silver")
        }
        scene 2, 3 {
            moan("Tier: Gold/Platinum")
        }
        deny {
            moan("Tier: Guest")
        }
    }

    touch countdown = 3
    touch ticks = []
    thrust countdown > 0 {
        ticks.slide_in(countdown)
        countdown gentler
    }
    touch odds = []
    caress _, n in 1 till 9 pace 2 {
        probe n == 5 { deeper }
        odds.slide_in(n)
    }
    moan("countdown:", ticks, "| odds (skip 5):", odds)

    moan("\n=== [3] Functions, Closures, @gag / @blindfold ===")
    moan("Keyword args:", score_calc(5, mult=3))
    touch acc = make_accumulator(100)
    moan("Closure accumulator:", acc(10), acc(5))
    moan("gag return:", silent_helper("mute"))
    beg {
        secret_gate(soft)
    } punish (BlindfoldedError as err) {
        moan("blindfold caught:", err.kind, "| line:", err.line)
    }

    moan("\n=== [4] Collections (List/Dict/Harem/String) & collar ===")
    touch lst = [4, 1, 3, 2]
    lst.tame().flip()
    touch picked = lst.pull_out()
    moan("sort+flip+pull_out:", picked, "| remaining:", lst.lace("-"))

    touch cfg = {"host": "127.0.0.1", "port": 8080}
    touch cfg2 = cfg.entangle({"port": 9000, "tls": hard})
    moan("Dict peek:", cfg2.peek("missing", "N/A"), "| pairs:", cfg2.pairs())

    touch h1 = harem([1, 2, hard])
    touch h2 = harem([2, 3])
    moan("Harem overlap:", h1.overlap(h2).lineup(), "| entangle:", h1.entangle(h2).lineup())

    touch locked_box = ["secret"].collar("k1")
    beg {
        locked_box.slide_in("x")
    } punish (CollarViolationError as err) {
        moan("collar guard:", err.kind)
    }
    touch unlocked_copy = locked_box.mirror()
    unlocked_copy.slide_in("copied")
    moan("mirror copy:", unlocked_copy, "| original collared:", locked_box.is_collared())

    moan("\n=== [5] OOP: Auto-constructor, moan_as, locked isolation, fits ===")
    touch vault = SubVault("main-wing")
    DomVault.bump(3)
    moan("Instance:", vault, "| fits Contract:", vault fits VaultSpec)
    moan("Isolation:", vault.reveal(), "| opened:", DomVault.opened)

    moan("\n=== [6] Structured Exceptions (beg / punish / soothe / spank) ===")
    beg {
        touch empty = []
        empty.pull_out()
    } punish (DryPullOutError as scar) {
        moan("Caught:", scar.kind, "| msg holds pull_out:", scar.holds("pull_out"))
    } soothe {
        moan("soothe cleanup block finished")
    }

    moan("\n=== [7] Concurrency: cuffs / partner / orgy ===")
    touch lock = cuffs()
    touch counter = [0]
    touch pool = orgy(["Luna", "Aria"])
    caress x in 1 till 4 {
        pool.dispatch((v) -> {
            lock.tie_up(2.0)
            beg {
                counter[0] += v
            } soothe {
                lock.untie()
            }
            climax v * 10
        }, x)
    }
    touch pool_res = pool.finish(5.0)
    moan("orgy results:", pool_res, "| sum:", counter[0])

    moan("\n=== [8] Standard Library Modules (5) ===")
    moan("pleasure:", smooth(CIRCLE_PI, 4), pleasure.restrain(120, 0, 100))
    touch dt = glow.mark_date(2026, 12, 25, 20, 0, 0)
    moan("afterglow:", glow.dress_time(glow.drift(dt, {"days": 1}), "%Y-%m-%d %H:%M"))
    touch js = pillowtalk.murmur({"manor": MANOR_NAME, "ok": hard})
    moan("pillowtalk:", pillowtalk.decipher(js)["manor"])
    touch note_file = "_lustyx_demo_note.txt"
    beg {
        smut.inscribe(note_file, m"manor={MANOR_NAME}\n")
        smut.scribble(note_file, "status=aftercare_ok\n")
        touch pages = smut.read_pages(note_file)
        moan("smut:", pages, "| bytes:", smut.size(note_file))
    } soothe {
        probe smut.exists(note_file) {
            smut.burn(note_file)
        }
    }
    moan("session:", session.edition(), session.platform(), "is_host=", session.is_host())
} aftercare
"""

    velvet_trial_code_en = r"""// ============================================================
// Velvet Trial (velvet_trial.lx) — Lustyx v1.4.0
// Interactive Turn-Based Trial Simulator
// ============================================================

invite "std/pleasure" as pleasure

contract TrialMaster {
    exposed pose prepare_round(round_num)
    exposed pose set_mood(task_name, delay_ms)
}

dom role ManorDom {
    exposed touch house = "Velvet Manor"
    exposed touch master_name = ""
    intimate touch base_intensity = 12
    locked touch dom_note = "Enduring to the very end is impressive. You have earned a special reward tonight."

    pose init(master_name) {
        self.master_name = master_name
    }

    exposed pose set_mood(task_name, delay_ms) {
        refractory(delay_ms)
        climax m"[Ready] {task_name}"
    }

    exposed pose prepare_round(round_num) {
        moan(m"\n[{self.master_name} @ {self.house}] Round {round_num} begins.")
        climax self.base_intensity + (round_num * 3)
    }

    exposed pose share_note() {
        climax self.dom_note
    }
}

role VelvetDom sub ManorDom submits_to TrialMaster {
    exposed touch motto = ""
    locked touch favor = 0

    pose init(master_name, motto) {
        master.init(master_name)
        self.motto = motto
    }

    obey exposed pose prepare_round(round_num) {
        touch power = master.prepare_round(round_num)
        moan(m"  \"{self.motto}\" (Round intensity: {power})")
        climax power
    }

    exposed pose reward_favor(amount) {
        self.favor += amount
        climax self.favor
    }

    exposed pose get_favor() {
        climax self.favor
    }

    // @gag: mutes all moan() output inside
    @gag
    exposed pose gagged_endure(player_name) {
        moan(m"{player_name}: Mmph...! Hold on...!")
        climax "Endured behind the gag without making a single sound."
    }

    // @blindfold: hides error location and details on failure
    @blindfold
    exposed pose blind_roulette(roll) {
        probe roll < 45 {
            spank "An unexpected strike landed out of the darkness!"
        }
        climax "A gentle touch and reward emerged from the darkness! (+35 Obedience)"
    }
}

pose show_status(round_num, max_rounds, stamina, composure, obedience) {
    moan("------------------------------------------------------------")
    moan(m" [Round {round_num}/{max_rounds}] Stamina: {stamina} | Composure: {composure} | Obedience: {obedience} / 100")
    moan("------------------------------------------------------------")
}

foreplay {
    moan("============================================================")
    moan("            VELVET MANOR : MIDNIGHT TRIAL (.lx)             ")
    moan("============================================================")

    touch player = swallow("Enter challenger name (press Enter for 'Ariha'): ").undress()
    probe player.depth() == 0 {
        player = "Ariha"
    }

    chastity max_rounds = 5
    chastity target_obedience = 100

    touch stamina = 100
    touch composure = 100
    touch obedience = 0
    touch used_safeword = soft
    touch memory_logs = []

    touch dom_master = VelvetDom("Arcana", "Mercy is granted only to those who keep discipline.")

    // Prepare the chamber using parallel partner workers
    moan(m"\nPreparing the chamber for {player}...")
    touch p1 = partner("curtain", dom_master.set_mood, "Drawing velvet curtains", 25)
    touch p2 = partner("candle", dom_master.set_mood, "Lighting the candles", 15)
    touch p3 = partner("scroll", dom_master.set_mood, "Unrolling the rules scroll", 20)
    whisper("Worker states:", p1.status, "/", p2.status, "/", p3.status)

    caress ready_msg in [p1.finish(), p2.finish(), p3.finish() + " (Unsealed)"] {
        moan(" ", ready_msg)
    }

    // Main game loop
    touch round_num = 1
    thrust round_num <= max_rounds and stamina > 0 and composure > 0 {
        touch power = dom_master.prepare_round(round_num)
        show_status(round_num, max_rounds, stamina, composure, obedience)

        moan("  [1] Comply willingly    (Steady obedience gain / stamina cost)")
        moan("  [2] Endure gagged       (@gag muted endurance / high gain / heavy cost)")
        moan("  [3] Blindfold roulette  (@blindfold high-risk gamble)")
        moan("  [4] Catch your breath   (Recover stamina & composure / slight obedience drop)")
        moan("  [safeword]              (Stop trial immediately and proceed to aftercare)")

        touch valid_choice = soft
        thrust not valid_choice {
            beg {
                touch cmd = swallow("\nChoose (1-4 or safeword) > ").undress().purr()
                fantasy cmd {
                    scene "safeword" {
                        moan("\n  [SAFEWORD TRIGGERED] All commands halted immediately.")
                        used_safeword = hard
                        valid_choice = hard
                    }
                    scene "1" {
                        touch gain = 20 + (round_num * 2)
                        stamina -= power
                        obedience += gain
                        memory_logs.slide_in(m"R{round_num}: Obeyed calmly (Obedience +{gain})")
                        dom_master.reward_favor(10)
                        moan(m"  -> Lowered your gaze and obeyed without hesitation. (Obedience +{gain}, Stamina -{power})")
                        valid_choice = hard
                    }
                    scene "2" {
                        touch gag_res = dom_master.gagged_endure(player)
                        moan("  ->", gag_res)
                        stamina -= (power + 6)
                        composure -= 14
                        obedience += 33
                        memory_logs.slide_in(m"R{round_num}: Endured silently under @gag (Obedience +33)")
                        dom_master.reward_favor(20)
                        moan("  -> Obedience surged, though stamina and composure took a heavy toll.")
                        valid_choice = hard
                    }
                    scene "3" {
                        touch roll = pleasure.roulette(0, 99)
                        moan("  -> Blindfolded, holding your breath in the dark...")
                        refractory(30)
                        beg {
                            touch win_msg = dom_master.blind_roulette(roll)
                            moan("  -> [SUCCESS]", win_msg)
                            obedience += 35
                            composure += 5
                            memory_logs.slide_in(m"R{round_num}: @blindfold roulette jackpot (Obedience +35)")
                            dom_master.reward_favor(25)
                        } punish (BlindfoldedError as blind_err) {
                            whimper("  [BLINDFOLD]", blind_err)
                            moan("  -> Unable to see what happened, you endured a harsh punishment...")
                            stamina -= (power + 10)
                            composure -= 18
                            obedience += 10
                            memory_logs.slide_in(m"R{round_num}: @blindfold roulette miss (hidden punishment)")
                        }
                        valid_choice = hard
                    }
                    scene "4" {
                        stamina += 18
                        composure += 16
                        obedience -= 5
                        memory_logs.slide_in(m"R{round_num}: Paused to catch breath and recover")
                        moan("  -> Took a deep breath, recovering Stamina (+18) and Composure (+16). (Obedience -5)")
                        valid_choice = hard
                    }
                    deny {
                        spank "Invalid input. Please enter 1-4 or safeword."
                    }
                }
            } punish (SpankError as input_err) {
                whimper(input_err)
            }
        }

        probe used_safeword {
            safeword
        }

        stamina = pleasure.restrain(stamina, 0, 100)
        composure = pleasure.restrain(composure, 0, 100)
        probe obedience < 0 {
            obedience = 0
        }

        probe obedience >= target_obedience {
            moan("\n  ★ Reached 100 Obedience! Master nods in satisfaction.")
            safeword
        }

        round_num harder
    }

    // Tally final score with orgy pool + cuffs mutex
    moan("\n============================================================")
    moan("                   TRIAL RESULTS & TALLY                    ")
    moan("============================================================")

    touch score_lock = cuffs()
    touch maids = orgy(["Maid-A", "Maid-B"])
    touch score_box = [(obedience * 2) + dom_master.get_favor()]

    maids.dispatch(() -> {
        refractory(20)
        score_lock.tie_up(2.0)
        beg {
            score_box[0] += stamina
            whisper("Maid-A: Added remaining stamina bonus")
        } soothe {
            score_lock.untie()
        }
    })
    maids.dispatch(() -> {
        refractory(15)
        score_lock.tie_up(2.0)
        beg {
            score_box[0] += composure
            whisper("Maid-B: Added remaining composure bonus")
        } soothe {
            score_lock.untie()
        }
    })
    maids.finish(5.0)
    touch total_score = score_box[0]

    probe used_safeword {
        moan("  [Ending: Safe Rest] Your safeword was respected and the trial stopped at once.")
        moan(m"  A warm blanket and chamomile tea are waiting for you, {player}.")
    } deny probe obedience >= target_obedience {
        moan(m"  [Ending: Complete Devotion] Congratulations, {player}! You passed every trial.")
        moan(m"  Master's secret note -> \"{dom_master.share_note()}\"")
    } deny probe stamina <= 0 or composure <= 0 {
        moan("  [Ending: Beyond Limits] Exhausted, you sank to the floor.")
        moan("  Master quietly halts the trial and helps you back up.")
    } deny {
        moan("  [Ending: Unfinished Night] All 5 rounds passed, just shy of full obedience.")
        moan("  Perhaps bolder choices await next time.")
    }

    moan(m"\n  Final Stats -> Stamina: {stamina} | Composure: {composure} | Obedience: {obedience}")
    moan(m"  Master Favor: {dom_master.get_favor()} | Total Score: {total_score}")

    memory_logs.collar("aftercare_seal")
    moan("\n[Tonight's Memory Log]")
    caress log_entry in memory_logs {
        moan(" -", log_entry)
    }
    moan("============================================================")
} aftercare
"""

    multifile_main_en = r"""// Multi-file invite / from ... invite demo
// Click the 'atelier.lx' tab above to inspect and edit the module!
invite "./atelier.lx" as atelier
from "./atelier.lx" invite house_motto

foreplay {
    moan("=== Running multi-file module invite ===")
    moan(house_motto())

    touch guest = atelier.VelvetGuest("Aria", 3)
    moan(m"Welcome: {guest}")
    guest.toast()
} aftercare
"""

    multifile_atelier_en = r"""// atelier.lx — Custom module imported by main.lx
chastity MANOR_NAME = "Velvet Manor"
locked touch internal_secret = "private to module"

pose house_motto() {
    climax m"[{MANOR_NAME}] Total immersion, thorough aftercare."
}

role VelvetGuest {
    exposed touch name = "Guest"
    exposed touch tier = 1

    exposed pose moan_as() {
        climax m"{self.name} (Tier {self.tier})"
    }

    exposed pose toast() {
        whisper("Multi-file module method invoked")
        moan(m"{self.name} raises a glass in the {MANOR_NAME} lounge!")
    }
}
"""

    concurrency_inspector_code_en = r"""// Concurrency workers (partner · orgy · cuffs) & Inspector demo
// Run the code, then open the 'Inspector' tab to see workers, safewords, and globals!

invite "std/session" as s

pose prepare_token(label) {
    refractory(20)
    climax label.scream()
}

foreplay {
    touch lock = cuffs()
    touch p1 = partner("Aria", prepare_token, "velvet")
    touch p2 = partner("Luna", prepare_token, "manor")
    moan("Partner results:", p1.finish(), p2.finish())

    touch pool = orgy(["Sera", "Kira"])
    touch box = [0]
    caress n in 1 till 4 {
        pool.dispatch((v) -> {
            lock.tie_up(2.0)
            beg {
                box[0] += v
            } soothe {
                lock.untie()
            }
            climax v * 10
        }, n)
    }
    moan("Pool results:", pool.finish(), "| Sum:", box[0])
    moan("Safewords:", s.safewords())
} aftercare
"""

    examples = {
        "hello": {
            "entry": "hello.lx",
            "files": {"hello.lx": hello_code},
            "files_en": {"hello.lx": hello_code},
            "note": "hello.lx 예제를 불러왔습니다.",
            "note_en": "Loaded hello.lx quick start example.",
        },
        "hello_world": {
            "entry": "hello_world.lx",
            "files": {"hello_world.lx": hello_world_code},
            "files_en": {"hello_world.lx": hello_world_code_en},
            "note": "hello_world.lx 풀 기능 예제를 불러왔습니다.",
            "note_en": "Loaded hello_world.lx full feature example.",
        },
        "velvet_trial": {
            "entry": "velvet_trial.lx",
            "files": {"velvet_trial.lx": velvet_trial_code},
            "files_en": {"velvet_trial.lx": velvet_trial_code_en},
            "note": "velvet_trial.lx 대화형 게임을 불러왔습니다. 실행 후 콘솔에서 직접 입력해 보세요!",
            "note_en": "Loaded velvet_trial.lx interactive game. Click Run and interact in the console!",
        },
        "demo": {
            "entry": "demo.lx",
            "files": {"demo.lx": demo_code},
            "files_en": {"demo.lx": demo_code_en},
            "note": f"demo.lx v{LUSTYX_SHORT_VERSION} 종합 데모를 불러왔습니다.",
            "note_en": f"Loaded demo.lx v{LUSTYX_SHORT_VERSION} comprehensive feature demo.",
        },
        "multifile": {
            "entry": "main.lx",
            "files": {"main.lx": multifile_main, "atelier.lx": multifile_atelier},
            "files_en": {"main.lx": multifile_main_en, "atelier.lx": multifile_atelier_en},
            "note": "멀티파일 워크스페이스(main.lx + atelier.lx)를 불러왔습니다.",
            "note_en": "Loaded multi-file workspace (main.lx + atelier.lx).",
        },
        "concurrency_inspector": {
            "entry": "concurrency_demo.lx",
            "files": {"concurrency_demo.lx": concurrency_inspector_code},
            "files_en": {"concurrency_demo.lx": concurrency_inspector_code_en},
            "note": "실행 후 우측 '인스펙터' 탭에서 워커와 실행 상한, 전역 심볼을 확인해 보세요!",
            "note_en": "Run the code and open the Inspector tab to inspect workers, safewords, and globals!",
        },
    }
    return (
        "/* Auto-generated playground example presets from root .lx files */\n"
        "window.LUSTYX_EXAMPLES = "
        + json.dumps(examples, ensure_ascii=False, indent=2)
        + ";\n"
    )

