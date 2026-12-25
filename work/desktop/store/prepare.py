"""Create a submission for Microsoft Store review from the Blockline 1.11.1 portable build."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile

HERE = Path(__file__).resolve().parent
PORTABLE_SHA256 = "fdcedf8d3903b5546a9e7efea7cf09bada8dca4d1596abc6ab652b89b0c59000"
BASE = "http://schemas.microsoft.com/appx/manifest/"
NS = {"": BASE + "foundation/windows10", "uap": BASE + "uap/windows10",
      "uap10": BASE + "uap/windows10/10", "rescap": BASE + "foundation/windows10/restrictedcapabilities"}
for key, uri in NS.items():
    ET.register_namespace(key, uri)


def manifest(fields):
    required = {"Name", "Publisher", "PublisherDisplayName", "DisplayName"}
    if not isinstance(fields, dict) or set(fields) != required:
        raise ValueError("Provide only the four public fields shown in identity.example.json.")
    for key in sorted(required):
        value = fields[key]
        if not isinstance(value, str) or not value.strip() or value != value.strip() or not value.isprintable():
            raise ValueError("Supply the exact Store value for " + key + ".")
    if not re.fullmatch(r"[a-zA-Z0-9.-]{3,50}", fields["Name"]):
        raise ValueError("Use Package/Identity/Name from Partner Center.")
    if not fields["Publisher"].startswith("CN=") or len(fields["Publisher"]) < 4:
        raise ValueError("Use the full Package/Identity/Publisher including CN=.")
    xml = ET.parse(HERE / "AppxManifest.xml")
    identity = xml.find("Identity", NS)
    for key in ("Name", "Publisher"):
        identity.set(key, fields[key])
    for key in ("DisplayName", "PublisherDisplayName"):
        xml.find("Properties/" + key, NS).text = fields[key]
    xml.find("Applications/Application/uap:VisualElements", NS).set("DisplayName", fields["DisplayName"])
    return xml


def stage(portable, fields, target):
    xml = manifest(fields)
    with portable.open("rb") as src:
        if hashlib.file_digest(src, "sha256").hexdigest() != PORTABLE_SHA256:
            raise ValueError("This Store kit requires the original Blockline 1.11.1 Windows portable ZIP.")
        src.seek(0)
        with zipfile.ZipFile(src) as z:
            if not {"Blockline.exe", "resources/app.asar", "resources/server/Blockline-Server.exe"} <= set(z.namelist()):
                raise ValueError("Missing game files.")
            # This exact release has been verified above. Keep Microsoft's
            # package assets separate from all existing Electron resources.
            for member in z.infolist():
                if member.filename != "Host-Readme.txt":
                    z.extract(member, target)
            help_text = z.read("Host-Readme.txt").decode("utf-8")
    (target / "Host-Readme.txt").write_text(
        "BLOCKLINE   /   MICROSOFT STORE EDITION\n\n"
        "Start the game from the Windows Start menu. F11 or Alt+Enter toggles fullscreen.\n"
        "The local server stops when the game closes.\n\nPlay with friends on different networks\n"
        + help_text.split("Play with friends on different networks\n", 1)[1], encoding="utf-8")
    assets = target / "Assets"
    assets.mkdir()
    for size in (44, 50, 150):
        shutil.copyfile(HERE / "Assets" / f"Logo{size}.png", assets / f"Logo{size}.png")
    xml.write(target / "AppxManifest.xml", encoding="utf-8", xml_declaration=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("portable", type=Path, help="Original Blockline-Windows.zip")
    parser.add_argument("identity", type=Path, help="Public app identity values from Partner Center")
    parser.add_argument("--makeappx", default="MakeAppx.exe", help="Path to the Windows SDK MakeAppx.exe")
    parser.add_argument("--output", type=Path, default=Path("Blockline-1.11.1.0-x64.msix"))
    args = parser.parse_args()
    try:
        fields = json.loads(args.identity.read_text(encoding="utf-8-sig"))
        manifest(fields)
        if args.output.suffix.lower() != ".msix" or args.output.exists():
            raise ValueError("Choose an unused output path ending in .msix.")
        tool = shutil.which(args.makeappx)
        if not tool:
            raise ValueError("Specify the Windows SDK MakeAppx.exe path with --makeappx.")
        with tempfile.TemporaryDirectory(dir=args.output.resolve().parent) as tmp:
            root = Path(tmp)
            payload = root / "payload"
            payload.mkdir()
            stage(args.portable, fields, payload)
            result = root / "submission.msix"
            subprocess.run([tool, "pack", "/h", "SHA256", "/d", str(payload), "/p", str(result)], check=True)
            with zipfile.ZipFile(result) as z:
                if z.testzip() or not {"AppxManifest.xml", "AppxBlockMap.xml", "Blockline.exe", "resources/app.asar"} <= set(z.namelist()):
                    raise ValueError("Incomplete MSIX package.")
            result.rename(args.output)
    except (OSError, ValueError, zipfile.BadZipFile, subprocess.CalledProcessError) as err:
        parser.error(str(err))
    print("Created", args.output, "for Partner Center submission. Microsoft signs approved Store releases.")


if __name__ == "__main__":
    main()
