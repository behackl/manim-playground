"""Loaded with Jedi in the Python worker. Never evaluate the editor contents."""

import re

import jedi


def _parameters(signature, call):
    # Jedi 0.19 expands forwarded arguments, sometimes losing *args entirely
    # (Scene.play, VGroup). Only its internal API exposes the unexpanded list.
    # Keep Jedi's own index calculation paired with the list it indexes.
    try:
        raw = signature._signature.get_param_names(resolve_stars=False)
        if any(p.get_kind().name == "VAR_POSITIONAL" for p in raw):
            active = signature._call_details.calculate_index(raw) if call else None
            return [(p.get_kind().name, p.to_string()) for p in raw], active
    except (AttributeError, TypeError):
        pass
    return [(p.kind.name, p.to_string()) for p in signature.params], signature.index if call else None


def editor_help(code, line, column, kind):
    script = jedi.Script(code)
    if kind == "call":
        calls = script.get_signatures(line, column)
        if not calls:
            return None
        signature = calls[0]
        name = signature.name
        doc = ""
    else:
        names = script.help(line, column)
        if not names:
            return None
        symbol = names[0]
        name = symbol.name
        doc = symbol.docstring(raw=True).strip().split("\n\n", 1)[0]
        doc = re.sub(r":\w+:`~?([^`]+)`", r"\1", doc).replace("``", "")
        doc = " ".join(doc.split())[:300]
        signatures = symbol.get_signatures()
        if not signatures:
            return {"name": name, "doc": doc} if doc else None
        signature = signatures[0]

    # Jedi expands inherited keyword arguments (Circle alone has over 20).
    # Window the real parameter list, not a string split on commas in types.
    params, active = _parameters(signature, kind == "call")
    start = max(0, min((active or 0) - 2, len(params) - 5))
    parts = ["…"] if start else []
    highlight = -1
    for i, (mode, text) in enumerate(params[start:start + 5], start):
        previous = params[i - 1][0] if i else None
        if previous == "POSITIONAL_ONLY" and mode != previous:
            parts.append("/")
        if mode == "KEYWORD_ONLY" and previous not in ("VAR_POSITIONAL", "KEYWORD_ONLY"):
            parts.append("*")
        if i == active:
            highlight = len(parts)
        parts.append(text)
    if params and params[-1][0] == "POSITIONAL_ONLY" and start + 5 >= len(params):
        parts.append("/")
    if start + 5 < len(params):
        parts.append("…")
    return {"name": name, "params": parts, "active": highlight, "doc": doc}
