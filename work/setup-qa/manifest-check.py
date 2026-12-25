from pathlib import Path
import re,sys
nsi=Path(__file__).parent.parent/'desktop/Blockline.nsi'
source=nsi.read_text()
assert 'RMDir /r' not in source and 'Delete "$INSTDIR\\*' not in source and 'ExecShell' not in source
manifest=set(i.replace('\\','/') for i in re.findall(r'\$\{Item\} "([^"]+)"',source))
root=Path(sys.argv[1]) if len(sys.argv)>1 else nsi.parent.parent/'desktop-cache/win32'
files=set(f.relative_to(root).as_posix() for f in root.rglob('*') if f.is_file())
if manifest!=files:
 print("Missing files",sorted(manifest-files),"extra payload files",sorted(files-manifest))
 sys.exit(1)
print(f"Verified the NSIS manifest covers all {len(manifest)} files and only these.")
