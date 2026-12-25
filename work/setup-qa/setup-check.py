"""Verify every staged file is present byte-for-byte in the setup program, without running it."""
from pathlib import Path
import re, shutil, subprocess, sys
here=Path(__file__).resolve().parent
cache=here.parent/'desktop-cache'
installer=Path(sys.argv[1]) if len(sys.argv)>1 else cache/'Blockline-Setup.exe'
root=Path(sys.argv[2]) if len(sys.argv)>2 else cache/'win32'
tool=shutil.which('7zz') or shutil.which('7z')
if not tool:
 raise SystemExit("Install 7-Zip with NSIS support and put 7zz or 7z on PATH.")
subprocess.run([sys.executable,str(here/'manifest-check.py'),str(root)],check=True)
from zlib import crc32
with installer.open('rb') as exe:
 # NSIS CRC32 covers the image after the first 512 bytes through the last data block.
 exe.seek(512)
 remaining=installer.stat().st_size-516
 assert remaining>0
 crc=0
 while remaining>0:
  chunk=exe.read(min(remaining,1048576))
  assert chunk
  crc=crc32(chunk,crc)
  remaining-=len(chunk)
 assert exe.read()==crc.to_bytes(4,"little")
 print(f'NSIS executable CRC32 {crc:08x} verified.')
description=subprocess.check_output([tool,'l','-slt',str(installer)],text=True)
assert 'Type = Nsis' in description and '64-bit = +' in description
files=[p for p in re.findall('^Path = (.+)$',description.split('----------')[-1],re.M) if not p.startswith('$PLUGINSDIR/') and 'Uninstall' not in p]
expected={f.relative_to(root).as_posix() for f in root.rglob('*') if f.is_file()}
assert set(files)==expected and len(files)==len(expected), (set(files)-expected,expected-set(files))
size=0
with subprocess.Popen([tool,'x','-so',str(installer),*files],stdout=subprocess.PIPE) as extraction:
 for entry in files:
  with (root/entry).open('rb') as original:
   while chunk:=original.read(1048576):
    assert chunk==extraction.stdout.read(len(chunk)),entry
    size+=len(chunk)
 assert not extraction.stdout.read(1)
 assert extraction.wait()==0
print(f'Verified {len(files)} staged files against {size:,} bytes in the x64 installer.')
