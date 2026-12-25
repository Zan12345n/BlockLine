# BLOCKLINE

BLOCKLINE is a keyboard-and-mouse desktop shooter for up to five players per team on Windows and Linux x64. Play offline against bots or host a lobby for friends. The host computer runs the match.

[Player guide](work/Host-Readme.txt) · [Current features and open issues](PROJECT_STATUS.md) · [Contributor guide](AGENTS.md)

## Build and test

Use Linux with Node.js 24 and npm, Go 1.22 or later, Python 3.11 or later and curl. Start at the repository root. The source lives under `work/` and generated releases go into the adjacent `output/` directory.

```sh
cd work
npm ci
npm ci --prefix desktop/build --ignore-scripts
npm run build
npm test
(cd host && go test ./...)
```

The build produces `../output/index.html` and the identical `host/index.html` that Go embeds. Build before running Go commands in a new checkout or after changing the client.

For a quick development session, run the following from `work/` and open [localhost on port 7377](http://127.0.0.1:7377/). The server listens on all IPv4 interfaces. Use a trusted network. Preview mode skips LAN discovery and Internet invites. Stop it with Ctrl+C.

```sh
(cd host && go run . -preview -no-open -port 7377)
```

## Package the desktop game

Run the desired command from `work/`. Packaging downloads the pinned Electron runtime and cloudflared binaries and verifies their SHA-256 digests. The first build needs access to GitHub Releases, npm and Go modules.

| Target | Command | Result in `output/` |
| --- | --- | --- |
| Linux x64 | `python3 package-host.py --target linux` | `Blockline-Linux.zip` |
| Windows x64 | `python3 package-host.py --target win32` | `Blockline-Windows.zip` |
| Windows x64 with installer | `python3 package-host.py --target win32 --installer` | Portable ZIP and `Blockline-Setup.exe` |

Windows builds require MinGW-w64 with `x86_64-w64-mingw32-gcc` or its `-posix` variant, plus Node API headers. Set `NODE_INCLUDE` to the directory containing `node_api.h` if it is outside `/usr/include/node`. For the installer use NSIS 3.11 with the amd64-unicode target and `makensis` on PATH. Running the packager without a target builds both platforms. It also produces a source archive.

Extract the whole portable ZIP before starting `Blockline.exe` on Windows or `Blockline` on Linux. The runtime starts the game server automatically. The Windows builds are unsigned. The [Store preparation instructions](work/desktop/store/README.txt) describe a separate submission process.
