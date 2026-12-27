"""Playground browser bundle and example preset generators."""

from __future__ import annotations

import json
import posixpath
import re
from typing import Dict, List, Set

from .config import LUSTYX_SHORT_VERSION, REPO_ROOT

from .config import REPO_ROOT
from .examples_data import get_playground_examples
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
    examples = get_playground_examples()
    return (
        "/* Auto-generated playground example presets from root .lx files */\n"
        "window.LUSTYX_EXAMPLES = "
        + json.dumps(examples, ensure_ascii=False, indent=2)
        + ";\n"
    )

