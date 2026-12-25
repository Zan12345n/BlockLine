"""Bundle the self-hosted game for each supported OS and archive its sources."""
from pathlib import Path
import json
import os
import shutil
import subprocess
import tempfile
import zipfile

from online.fetch_cloudflared import prepare

ROOT = Path(__file__).resolve().parent
HOST = ROOT / "host"
OUTPUT = ROOT.parent / "output"
RUNTIME = "45.8.2"
PINS = {
    "win32":"995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3",
    "linux":"fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3",
}
CACHE = ROOT / "desktop-cache"
CLIENT = (
    "bindings.js", "controls.js", "controls.css",
    "main.js", "teams.js", "mouse.js", "icons.js", "network.js", "code-play.js", "arena.js", "navigation.js", "sim.js", "ops.js",
    "maps.js", "map-info.js", "world.js", "alpine.js", "neon.js", "canyon.js",
    "frontier.js", "ridge.js", "works.js", "array.js", "ridge.jpg", "works.jpg", "array.jpg",
    "alpine.jpg", "neon.jpg", "canyon.jpg", "voting.js", "votes-live.mjs",
    "port.js", "display.js", "viewmodel.js", "hud.js", "audio.js",
    "art.png", "pier.jpg", "style.css", "shell.html", "build.cjs",
    "package.json", "package-lock.json", "Host-Readme.txt", "package-host.py",
    "online/cloudflare-lock.json", "online/fetch_cloudflared.py",
    "desktop/package.json", "desktop/main.cjs", "desktop/preload.cjs", "desktop/alt-space.c",
    "desktop/icon.ico", "desktop/icon.png", "desktop/icon.svg", "desktop/make-icon.cjs",
    "desktop/build/package.json", "desktop/build/package-lock.json", "desktop/build/bundle.mjs",
    "desktop/Blockline.nsi", "online/Cloudflared-notices.txt",
    "desktop/store/README.txt", "desktop/store/AppxManifest.xml", "desktop/store/prepare.py",
    "desktop/store/identity.example.json", "desktop/store/Assets/Logo44.png",
    "desktop/store/Assets/Logo50.png", "desktop/store/Assets/Logo150.png",
)
SERVER = (
    "desktop.go", "desktop_test.go", "hidden_windows.go", "hidden_other.go",
    "lan_guest.go", "lan_guest_test.go", "main.go", "main_test.go", "lan.go", "lan_test.go",
    "code_room.go", "code_room_test.go",
    "internet.go", "internet_test.go", "invite_dial.go", "invite_dial_test.go",
    "invite_guest.go", "invite_guest_test.go", "go.mod", "go.sum", "index.html",
)

BUILD = """BLOCKLINE DESKTOP   /   BUILD FROM SOURCE

For Microsoft Store distribution of the original Windows desktop release,
read work/desktop/store/README.txt. Microsoft signs an MSIX after approval.
The existing direct downloads are unsigned.

Build on Linux with Node.js 24, npm, Go 1.22 or later, curl and Python 3.11+.
Windows builds also use x86_64-w64-mingw32-gcc (MinGW-w64) and the Node
API headers (libnode-dev). Set NODE_INCLUDE to the directory containing
node_api.h if the headers are outside /usr/include/node.
The NSIS 3.11 x64 target is needed only for the Windows installer.
The game ships with its own desktop runtime.

    cd work
    npm ci
    npm ci --prefix desktop/build --ignore-scripts
    npm run build
    npm test
    cd host
    go test ./...
    cd ..
    python3 package-host.py

Output contains unsigned portable ZIPs for Windows and Linux x64 and a
source archive. Add --installer to the packaging command to also build
Blockline-Setup.exe using makensis on PATH. Use --target win32 or
--target linux to build just one system. Build dependencies include
the pinned Electron runtime archives and Cloudflare helper binaries.
Downloads come from each project's official GitHub releases and are
verified against the pinned SHA-256 digests before use.

The desktop launcher, preload bridge, icon artwork and packaging scripts
are in desktop/. The client sources are in work/. The Go server and its
tests are in host/. The game starts the server with -desktop and keeps
a private pipe open to it. Closing the pipe shuts down the server.
For a development server only, run go run . -no-open from the host
directory after regenerating host/index.html with the packaging script.

The desktop profile keeps game settings at a fixed application origin.
The build does not depend on profile data or store any player information.
See Host-Readme.txt for game controls, lobby choices and service details.
"""


def notices():
    env = json.loads(subprocess.check_output(
        ["go", "env", "-json", "GOROOT", "GOMODCACHE"], cwd=HOST
    ))
    goroot = Path(env["GOROOT"])
    modules = Path(env["GOMODCACHE"])
    gorilla = json.loads(subprocess.check_output(
        ["go", "mod", "download", "-json", "github.com/gorilla/websocket"], cwd=HOST
    ))
    module_dir = Path(gorilla.get("Dir") or (
        modules / ("github.com/gorilla/websocket@" + gorilla["Version"])
    ))
    sources = [
        ("Go", goroot / "LICENSE"),
        ("Go patent grant", goroot / "PATENTS"),
        ("Gorilla WebSocket", module_dir / "LICENSE"),
    ]
    for name in ("three", "@fontsource/anton", "@fontsource/barlow", "@fontsource/barlow-condensed",
                 "peerjs", "peerjs-js-binarypack", "eventemitter3", "@msgpack/msgpack", "sdp"):
        sources.append((name, ROOT / "node_modules" / name / "LICENSE"))
    sources.append(("webrtc-adapter", ROOT / "node_modules/webrtc-adapter/LICENSE.md"))
    sources.append(("esbuild (build tool)", ROOT / "node_modules/esbuild/LICENSE.md"))
    return "\n\n".join(
        name + "\n" + "=" * len(name) + "\n" + path.read_text(encoding="utf-8")
        for name, path in sources
    )


def add_file(z, path, archive_name, executable=False):
    data = path.read_bytes()
    item = zipfile.ZipInfo(archive_name)
    item.create_system = 3
    item.external_attr = (0o100755 if executable else 0o100644) << 16
    item.compress_type = zipfile.ZIP_DEFLATED
    z.writestr(item, data)


def archive(scratch, label, licenses, payload):
    name = "Blockline-" + label + ".zip"
    target = scratch / name
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED) as z:
        add_file(z, ROOT / "Host-Readme.txt", "Host-Readme.txt")
        z.writestr("Third-party-licenses.txt", licenses)
        add_file(z, ROOT / "online/Cloudflared-notices.txt", "Cloudflared-notices.txt")
        payload(z)
    with zipfile.ZipFile(target) as z:
        bad = z.testzip()
        if bad:
            raise RuntimeError("Bad archive entry " + bad)
    target.replace(OUTPUT / name)
    print("Verified", name, flush=True)


def add_source(z):
    z.writestr("Build.txt", BUILD)
    client = list(CLIENT)
    for check in ("mechanics.js", "parkour-check.js", "arena-check.js", "teams-check.js", "turn-check.js", "bot-match-check.js", "gear-check.js", "maps-check.js", "bindings-check.js", "slide-check.js", "code-check.js"):
        if (ROOT / check).is_file():
            client.append(check)
    for name in client:
        add_file(z, ROOT / name, "work/" + name)
    for name in SERVER:
        add_file(z, HOST / name, "work/host/" + name)


def runtime(platform):
    from hashlib import file_digest
    name = f"electron-v{RUNTIME}-{platform}-x64.zip"
    src = CACHE / name
    if not src.is_file():
        temp = src.with_suffix(".part")
        subprocess.run(["curl", "--fail", "--location", "--proto", "=https", "--retry", "2",
                        "-o", str(temp), f"https://github.com/electron/electron/releases/download/v{RUNTIME}/{name}"], check=True)
        temp.replace(src)
    with src.open("rb") as f:
        if file_digest(f,"sha256").hexdigest() != PINS[platform]:
            raise RuntimeError(f"Incorrect Electron checksum for {platform}")
    target = CACHE / platform
    target.mkdir(exist_ok=True)
    suffix = ".exe" if platform=="win32" else ""
    with zipfile.ZipFile(src) as z:
        for entry in z.infolist():
            if entry.is_dir() or entry.filename=="resources/default_app.asar":
                continue
            path = target / entry.filename
            if entry.filename=="electron"+suffix:
                path = target / ("Blockline"+suffix)
            if not path.resolve().is_relative_to(target.resolve()):
                raise ValueError("Invalid archive entry")
            path.parent.mkdir(parents=True,exist_ok=True)
            with z.open(entry) as fi,path.open("wb") as fo:
                shutil.copyfileobj(fi,fo)
            path.chmod(0o755 if entry.external_attr>>16 & 0o111 else 0o644)
    return target

def package(platform,licenses):
    label,system,suffix=("Windows","windows",".exe") if platform=="win32" else ("Linux","linux","")
    print("Packaging desktop",label,flush=True)
    target=runtime(platform)
    # Electron's default ASAR is skipped, so a fresh extraction can lack resources/.
    server=target/"resources"/"server"
    server.mkdir(exist_ok=True,parents=True)
    if platform=="win32":
        cc=shutil.which("x86_64-w64-mingw32-gcc") or "x86_64-w64-mingw32-gcc-posix"
        subprocess.run([cc,"-std=gnu11","-Wall","-Wextra","-Werror","-O2","-shared","-s",
                        "-Wl,--no-insert-timestamp","-I",os.getenv("NODE_INCLUDE","/usr/include/node"),
                        "-o",str(target/"resources"/"alt-space.node"),
                        str(ROOT/"desktop"/"alt-space.c"),"-luser32"],check=True)
    helper=prepare(system,"amd64")
    shutil.copyfile(helper,server/helper.name)
    (server/helper.name).chmod(0o755)
    subprocess.run(["go","build","-buildvcs=false","-trimpath","-ldflags=-s -w",
                    "-o",str(server/("Blockline-Server"+suffix)),"."],cwd=HOST,check=True,
                   env={**os.environ,"GOOS":system,"GOARCH":"amd64","CGO_ENABLED":"0"})
    subprocess.run(["node","desktop/build/bundle.mjs",platform],cwd=ROOT,check=True)
    (target/"Third-party-licenses.txt").write_text(licenses,encoding="utf-8")
    for path in [ROOT/"Host-Readme.txt",ROOT/"online"/"Cloudflared-notices.txt"]:
        shutil.copyfile(path,target/path.name)
    return target

def portable(platform):
    label="Windows" if platform=="win32" else "Linux"
    target=CACHE/platform
    dest=OUTPUT/f"Blockline-{label}.zip"
    temp=CACHE/(dest.name+".tmp")
    with zipfile.ZipFile(temp,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for src in sorted(target.rglob("*")):
            if src.is_file():
                relative=src.relative_to(target)
                if src.is_symlink() or src.name.startswith("."):
                    raise ValueError(f"Unexpected file {relative}")
                z.write(src,str(relative))
    with zipfile.ZipFile(temp) as z:
        bad=z.testzip()
        if bad:
            raise RuntimeError(f"Corrupt file {bad}")
    temp.replace(dest)
    print("Verified",dest.name,flush=True)

def main():
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument("--target",choices=["win32","linux"])
    parser.add_argument("--installer",action="store_true")
    args=parser.parse_args()
    CACHE.mkdir(exist_ok=True)
    OUTPUT.mkdir(exist_ok=True)
    subprocess.run(["node","build.cjs"],cwd=ROOT,check=True)
    for path in [ROOT / f for f in CLIENT] + [HOST / f for f in SERVER]:
        if not path.is_file():
            raise FileNotFoundError(path)
    licenses=notices()
    for platform in ([args.target] if args.target else ["win32","linux"]):
        package(platform,licenses)
        portable(platform)
        if args.installer and platform=="win32":
            subprocess.run(["makensis","-WX","-V3","desktop/Blockline.nsi"],cwd=ROOT,check=True)
            (CACHE/"Blockline-Setup.exe").replace(OUTPUT/"Blockline-Setup.exe")
    with tempfile.TemporaryDirectory(dir=CACHE) as folder:
        archive(Path(folder),"Source",licenses,add_source)

if __name__=="__main__":
    main()
