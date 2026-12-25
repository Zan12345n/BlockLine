from pathlib import Path
import tempfile, hashlib, zipfile, struct, sys
import xml.etree.ElementTree as ET
sys.path.insert(0,str(Path('desktop/store').resolve()))
import prepare as store
fields = dict(Name="Local.PackageTest",Publisher="CN=Local Testing Only",PublisherDisplayName="QA & Games",DisplayName="Local <Test>")
for bad in [{},{**fields,'Publisher':''},{**fields,'Name':'a b'},{**fields,'password':'unneeded'}]:
 try:store.manifest(bad)
 except ValueError:pass
 else:raise AssertionError(bad)
print('Passed empty and malformed identity checks')
with tempfile.TemporaryDirectory(dir="store-qa") as td:
 dest=Path(td)
 try:store.stage(Path('../output/Blockline-Source.zip'),fields,dest)
 except ValueError:pass
 else:raise AssertionError('unexpected release accepted')
 assert not list(dest.iterdir())
 archive=Path('../output/Blockline-Windows.zip')
 store.stage(archive,fields,dest)
 xml=ET.parse(dest/'AppxManifest.xml')
 assert xml.find("Identity",store.NS).get('Publisher')==fields['Publisher']
 assert xml.find("Properties/PublisherDisplayName",store.NS).text==fields['PublisherDisplayName']
 assert xml.find("Applications/Application/uap:VisualElements",store.NS).get('DisplayName')==fields['DisplayName']
 assert xml.find("Identity",store.NS).get('Version')=='1.11.1.0'
 assert (dest/xml.find("Applications/Application",store.NS).get('Executable')).is_file()
 for size in (44,50,150):
  b=(dest/'Assets'/f'Logo{size}.png').read_bytes()
  assert struct.unpack_from('>2I',b,16)==(size,size)
 with zipfile.ZipFile(archive) as z:
  for name in z.namelist():
   if name=='Host-Readme.txt':continue
   with z.open(name) as a,(dest/name).open('rb') as b:
    assert hashlib.file_digest(a,'sha256').digest()==hashlib.file_digest(b,'sha256').digest(),name
  print('Verified',len(z.namelist()),'game files including the separate Store instructions, icons and XML with sample values')
  assert (dest/'Host-Readme.txt').read_text().startswith('BLOCKLINE   /   MICROSOFT STORE')
  assert not (dest/'Blockline-Setup.exe').exists()
print('Test staging directory removed')
