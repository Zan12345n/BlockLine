"""Obtain and verify official cloudflared assets without executing them.

The lock file pins the SHA-256 digests in the release API assets[].digest
fields. For macOS, the release notes give the digest of the binary *inside*
the archive. We check that digest too.
"""
from pathlib import Path
import argparse
import hashlib
import json
import shutil
import struct
import tarfile
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parent
LOCK = json.loads((ROOT / "cloudflare-lock.json").read_text(encoding="utf-8"))
TAG = LOCK["tag"]
API = "https://api.github.com/repos/cloudflare/cloudflared/releases/tags/" + TAG
RELEASE = "https://github.com/cloudflare/cloudflared/releases/download/" + TAG + "/"
TARGETS = {
    ("windows", "amd64"): "cloudflared-windows-amd64.exe",
    ("linux", "amd64"): "cloudflared-linux-amd64",
    ("darwin", "arm64"): "cloudflared-darwin-arm64.tgz",
    ("darwin", "amd64"): "cloudflared-darwin-amd64.tgz",
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def open_https(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Blockline-host-build"})
    response = urllib.request.urlopen(request, timeout=100)
    if not response.url.startswith("https://"):
        response.close()
        raise ValueError("Expected HTTPS for the final download URL")
    return response


def check_release(release):
    require(release["tag_name"] == TAG, "Unexpected release tag")
    assets = {asset["name"]: asset for asset in release["assets"]}
    for name in TARGETS.values():
        asset, pin = assets[name], LOCK["files"][name]
        require(asset["browser_download_url"] == RELEASE + name and
                asset["digest"] == "sha256:" + pin["sha256"] and
                asset["size"] == pin["size"], "Release asset changed: " + name)
        if "binary_sha256" in pin:
            require(name + ": " + pin["binary_sha256"] in release["body"],
                    "Unexpected macOS binary digest: " + name)


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def asset_file(name):
    pin = LOCK["files"][name]
    dest = ROOT / "downloads" / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.is_file():
        with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
            candidate = Path(tmp) / name
            with open_https(RELEASE + name) as response, candidate.open("wb") as out:
                copied = 0
                for chunk in iter(lambda: response.read(1024 * 1024), b""):
                    copied += len(chunk)
                    require(copied <= pin["size"], "Download too large: " + name)
                    out.write(chunk)
            require(candidate.stat().st_size == pin["size"] and
                    digest(candidate) == pin["sha256"], "Download failed verification: " + name)
            candidate.replace(dest)
    require(dest.stat().st_size == pin["size"] and digest(dest) == pin["sha256"],
            "Cached asset failed verification: " + name)
    return dest


def verify_platform(path, system, cpu):
    with path.open("rb") as f:
        header = f.read(64)
        if system == "windows":
            f.seek(struct.unpack_from("<I", header, 60)[0])
            ok = header[:2] == b"MZ" and f.read(6) == b"PE\0\0\x64\x86"
        elif system == "darwin":
            kind = 0x0100000C if cpu == "arm64" else 0x01000007
            ok = struct.unpack_from("<II", header) == (0xFEEDFACF, kind)
        else:
            ok = header[:6] == b"\x7fELF\x02\x01" and header[18:20] == b"\x3e\0"
    require(ok, "Unexpected file type for " + system + "-" + cpu)


def prepare(system, cpu):
    name = TARGETS[system, cpu]
    src = asset_file(name)
    pin = LOCK["files"][name]
    exe_name = "cloudflared.exe" if system == "windows" else "cloudflared"
    dest = ROOT / "verified" / (system + "-" + cpu) / exe_name
    dest.parent.mkdir(parents=True, exist_ok=True)
    expected = pin.get("binary_sha256", pin["sha256"])
    with tempfile.TemporaryDirectory(dir=dest.parent) as folder:
        candidate = Path(folder) / exe_name
        if system == "darwin":
            with tarfile.open(src, "r:gz") as archive:
                item = archive.getmember("cloudflared")
                require(item.isfile() and 0 < item.size < 100_000_000, "Invalid archive entry")
                with archive.extractfile(item) as helper, candidate.open("wb") as out:
                    shutil.copyfileobj(helper, out)
        else:
            shutil.copyfile(src, candidate)
        require(digest(candidate) == expected, "Binary failed verification: " + name)
        verify_platform(candidate, system, cpu)
        candidate.chmod(0o755)
        candidate.replace(dest)
    print("Verified", name, expected, flush=True)
    return dest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check-release", action="store_true",
                        help="also check the pins against the GitHub release API")
    parser.add_argument("--target", choices=[s + "-" + cpu for s, cpu in TARGETS],
                        help="download only this architecture")
    args = parser.parse_args()
    if args.check_release:
        with open_https(API) as response:
            check_release(json.load(response))
        print("Release metadata matches lock file", flush=True)
    for system, cpu in TARGETS:
        if not args.target or args.target == system + "-" + cpu:
            prepare(system, cpu)


if __name__ == "__main__":
    main()
