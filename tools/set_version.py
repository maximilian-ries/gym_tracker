"""Write a hash of all app files into docs/sw.js so phones notice an update."""
import hashlib, pathlib, re, sys

DOCS = pathlib.Path(__file__).resolve().parent.parent / "docs"
SW = DOCS / "sw.js"

def version():
    digest = hashlib.sha256()
    for f in sorted(p for p in DOCS.rglob("*") if p.is_file() and not p.name.startswith(".")):
        data = f.read_bytes()
        if f == SW:
            data = re.sub(rb"const VERSION = '[^']*'", b"", data)
        digest.update(f.relative_to(DOCS).as_posix().encode() + b"\0" + data)
    return digest.hexdigest()[:12]

def current():
    return re.search(r"const VERSION = '([^']*)'", SW.read_text()).group(1)

if __name__ == "__main__":
    v = version()
    if "--check" in sys.argv:
        sys.exit(0 if current() == v else "docs/ changed: run python3 tools/set_version.py")
    SW.write_text(re.sub(r"const VERSION = '[^']*'", f"const VERSION = '{v}'", SW.read_text()))
    print("Version", v)
