#!/usr/bin/env python3
"""Stamp the site: hash the shell, write version.json, point the <link>/<script> tags at it."""
import hashlib, json, pathlib, re, datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
html = (ROOT / "index.html").read_text("utf-8")
css = (ROOT / "styles.css").read_text("utf-8")
js = (ROOT / "app.js").read_text("utf-8")

norm = re.sub(r"\?v=[0-9a-f]*", "?v=", html)
h = hashlib.sha256((norm + css + js).encode("utf-8")).hexdigest()[:12]
out = re.sub(r"\?v=[0-9a-f]*", "?v=" + h, html)
(ROOT / "index.html").write_text(out, "utf-8")
(ROOT / "version.json").write_text(json.dumps({
    "version": h,
    "builtAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
}), "utf-8")
print("version", h)
