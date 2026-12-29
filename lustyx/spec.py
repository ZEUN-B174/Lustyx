"""Single source of truth (SSOT) for Lustyx language tokens and metadata.

Pure Python (stdlib-free) so Nuitka and Pyodide bundle it automatically
alongside the rest of ``lustyx/*.py``. Run ``python tools/sync_spec.py`` after
editing this module to regenerate ``lustyx-vscode/src/spec.js`` and update
``lustyx-vscode/syntaxes/lustyx.tmLanguage.json``.
"""

from __future__ import annotations

KW_STRUCT: tuple[str, ...] = ("foreplay", "aftercare", "from", "invite")
KW_FLOW: tuple[str, ...] = (
    "probe", "deny", "fantasy", "scene", "thrust", "caress", "in",
    "edging", "till", "pace", "deeper", "safeword", "climax",
    "beg", "punish", "soothe", "spank", "as",
)
KW_DECL: tuple[str, ...] = ("touch", "chastity", "pose", "role", "contract")
KW_MOD: tuple[str, ...] = ("dom", "sub", "submits_to", "obey", "freeuse", "exposed", "intimate", "locked")
KW_OP: tuple[str, ...] = ("and", "or", "not", "fits", "harder", "gentler")
KW_CONSTANTS: tuple[str, ...] = ("hard", "soft", "dry")
KW_SELF_VARS: tuple[str, ...] = ("self", "master")

ALL_KEYWORDS: tuple[str, ...] = (
    *KW_STRUCT,
    *KW_FLOW,
    *KW_DECL,
    *KW_MOD,
    *KW_OP,
    *KW_CONSTANTS,
    *KW_SELF_VARS,
)

IO_BUILTINS: tuple[str, ...] = (
    "moan", "whimper", "whisper", "swallow", "refractory", "taste", "harem", "swear",
)
CONCURRENCY_BUILTINS: tuple[str, ...] = ("cuffs", "partner", "orgy")
ALL_BUILTINS: tuple[str, ...] = (*IO_BUILTINS, *CONCURRENCY_BUILTINS)

BUILTIN_TYPE_NAMES: tuple[str, ...] = (
    "Dry", "Bool", "Number", "String", "List", "Dict", "Harem", "Position",
    "Role", "Contract", "Scar", "Module", "Cuffs", "Partner", "Orgy", "Type", "ErrorType",
)

NON_CATCHABLE_ERROR_NAMES: tuple[str, ...] = ("LustError", "LustSyntaxError")
RUNTIME_ERROR_NAMES: tuple[str, ...] = (
    "LustRuntimeError", "LustNameError", "LustTypeError", "TabooKeyError", "TooDeepError",
    "OverstimulatedError", "RangeLimitError", "DryCollectionError", "DryPullOutError",
    "HardLimitError", "ChastityViolationError", "CollarViolationError", "PrematureClimaxError",
    "IgnoredSafewordError", "TangledBondageError", "SpankError", "BoundaryViolationError",
    "ContractBreachError", "DisobedienceError", "ModuleInviteError", "CircularInviteError",
    "BlindfoldedError", "PillowtalkError", "SmutError", "SwearError",
)
ALL_ERROR_NAMES: tuple[str, ...] = (*NON_CATCHABLE_ERROR_NAMES, *RUNTIME_ERROR_NAMES)

MAGIC_METHODS: tuple[str, ...] = ("init", "moan_as")
KNOWN_METHODS: tuple[str, ...] = (
    "slide_in", "slip_in", "pull_out", "banish", "cleanse", "tame", "flip",
    "dress_up", "seduce", "melt_into", "stroke", "holds", "spot", "lace",
    "peel", "hold_back", "depth", "collar", "uncollar", "is_collared", "mirror",
    "unfasten", "kinks", "desires", "pairs", "peek", "entangle", "absorb",
    "claim", "release", "lineup", "overlap", "exclude", "clash", "bows_to", "dominates",
    "scream", "purr", "undress", "tear", "swap",
    "leads_with", "trails_with", "muffle", "pant",
    "is_active", "is_satisfied", "is_ruined",
    "tie_up", "untie", "dispatch", "finish",
)

TOKEN_GROUPS: dict[str, tuple[str, ...]] = {
    "structKeywords": KW_STRUCT,
    "flowKeywords": KW_FLOW,
    "declKeywords": KW_DECL,
    "modifierKeywords": KW_MOD,
    "opKeywords": KW_OP,
    "constants": KW_CONSTANTS,
    "selfVars": KW_SELF_VARS,
    "ioBuiltins": IO_BUILTINS,
    "concurrencyBuiltins": CONCURRENCY_BUILTINS,
    "types": BUILTIN_TYPE_NAMES,
    "errorTypes": ALL_ERROR_NAMES,
    "magicMethods": MAGIC_METHODS,
    "knownMethods": KNOWN_METHODS,
}
