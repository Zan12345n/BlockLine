BLOCKLINE 1.11.1   /   Microsoft Store submission

This folder prepares a Microsoft Store MSIX submission for the existing
Windows desktop game. The files here do not sign a release or publish it.
Microsoft signs the MSIX after certification. Players must install that
release from the Store to benefit from Store distribution.

1. Register and reserve the game

Use Microsoft's individual developer registration if you are publishing
as a hobbyist. Microsoft performs its own identity checks. Complete them
with Microsoft. Keep credentials, private keys and ID documents private.

https://learn.microsoft.com/windows/apps/publish/partner-center/open-a-developer-account

In Partner Center, reserve the game name for an MSIX submission. Open
Product management > Product identity. Copy identity.example.json to
identity.json and enter the following public values, preserving the
capitalization and punctuation shown in Partner Center.

  Name                   Package/Identity/Name
  Publisher              Package/Identity/Publisher including CN=
  PublisherDisplayName   Package/Properties/PublisherDisplayName
  DisplayName            The exact reserved game title

2. Build the submission package

Use the original Blockline-Windows.zip from the 1.11.1 release as input.
Keep the ZIP intact. Its SHA-256 digest is checked by prepare.py.
The separate Blockline-Setup.exe installer is not part of this package.

Python 3.11 or newer and MakeAppx.exe from the Windows SDK are required.
From the desktop/store folder, with the SDK tool on PATH and the portable
ZIP in the same folder, run

    py -3 prepare.py Blockline-Windows.zip identity.json

You can specify --makeappx followed by the full path to MakeAppx.exe.
The default output is Blockline-1.11.1.0-x64.msix for Partner Center.
A new release needs its own verified ZIP digest and package version.
The fourth version component must remain zero for Store submission.

3. Test and submit

Use the Windows App Certification Kit and Partner Center's current checks.
Enter accurate content and violence ratings, network and privacy details,
the store listing, and any requested testing instructions. Explain the
runFullTrust capability at submission. Blockline is a packaged Win32
Electron game. It runs its bundled Go server while the game is open.
It supports local network discovery, PeerJS and WebRTC for invite codes,
and the optional Cloudflare link helper. Peers may see IP addresses.

Check the audience and release settings before submitting. Wait for
Microsoft to approve, sign and distribute the Store version. No one
should use this unsigned submission package as a standalone installer.

Official guidance

https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation
https://learn.microsoft.com/windows/apps/publish/view-app-identity-details
https://learn.microsoft.com/windows/apps/publish/publish-your-app/msix/app-package-requirements
https://learn.microsoft.com/windows/msix/package/create-app-package-with-makeappx-tool
