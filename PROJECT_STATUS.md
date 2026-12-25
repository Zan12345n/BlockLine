# BLOCKLINE project status

**Baseline** — desktop v1.11.1 for Windows and Linux x64. The game is playable offline and in player-hosted sessions of up to 5v5. Mobile development has ended.

[Build instructions](README.md) · [Engineering workflow](AGENTS.md) · [Player instructions](work/Host-Readme.txt)

## Playable features

| Area | Current behavior |
| --- | --- |
| Modes | Team Deathmatch runs to 35 eliminations or four minutes. Hardpoint runs to 100 points or five minutes with rotating objectives. |
| Maps | Pier 7 (56 × 62 m), Alpine Relay (76 × 88 m), Neon District (84 × 92 m), Red Canyon (92 × 100 m), Gale Ridge (104 × 112 m), Iron Works (112 × 120 m) and Lunar Array (120 × 132 m). |
| Teams and bots | Five seats per team. Players can switch sides before starting. The host or solo player can remove or add individual bots, clear all bots or restore the default 5v5 lineup. Casual, Standard, Veteran and Elite bots use different movement tactics, including vaults and wall jumps. Elite keeps Veteran combat strength. |
| Movement | Sprint, crouch, slide, momentum-preserving slide jump, vault and one wall bounce per airborne sequence. |
| Loadout | Choose VOLT-7, RIFT-9, NOVA-3 or BOOM-12 and one of Glock, Deagle or Switch. Cycling is limited to that pair and the knife. The knife adds 20% movement speed and a backstab eliminates in one hit. |
| Grenades | One per life. Hold to cook a five-second fuse and release to throw. Live grenades drop on death. Cover blocks damage, and the thrower can be hit. The host tracks fuse time and resolves blasts in multiplayer. |
| Recovery | Healing starts after three seconds without damage and restores 20 HP per second to 100. The four-second respawn countdown allows loadout changes. If editing continues beyond zero, confirmation releases the respawn. |
| Results | Humans vote independently on map and mode. All remaining players completing both choices starts the next match immediately. Otherwise the vote closes at 60 seconds. Ties are random among leaders. With no votes the map advances and the mode stays the same. |
| Preferences | Local XP, gear, solo team and bot choices, input bindings, mouse sensitivity and input mode, field of view, volume, graphics options and window state. Frame stats include FPS and the largest sampled frame gap. |

## Architecture

Paths below are relative to `work/`.

1. **Desktop process.** `desktop/main.cjs` launches a child Go server with `-desktop`. The server reports its ephemeral port over stdout and exits when its stdin pipe closes. Electron serves a bundled page at `blockline://game/`. `desktop/preload.cjs` exposes a small API to the sandboxed renderer. `desktop/alt-space.c` handles Windows Alt+Space on the game’s UI thread during focused play.
2. **Client.** `main.js` orchestrates menus, input, life state and the game loop. `shell.html`, `style.css`, `controls.js`, `controls.css`, `bindings.js`, `mouse.js` and `voting.js` implement the interface. `display.js`, `ops.js`, `viewmodel.js`, `hud.js` and `audio.js` handle Three.js rendering, model animation, HUD and synthesized sound.
3. **World and rules.** `maps.js` selects a builder from `port.js`, `alpine.js`, `neon.js`, `canyon.js` and `frontier.js`. `frontier.js` defines the three largest layouts, with scenery in `ridge.js`, `works.js` and `array.js`. `map-info.js` supplies menu metadata. `world.js` shares scenery helpers for the six larger maps. `navigation.js` supports movement planning. `sim.js` owns the match simulation, bots, collisions, damage, equipment and objectives.
4. **Multiplayer.** `teams.js` renders the shared solo and lobby controls. Player IDs stay fixed when players change seats. The host renderer runs the authoritative simulation in `arena.js`, validates player inputs and sends snapshots. Guests predict movement and reconcile with snapshots. `host/main.go` manages in-memory rooms, seat allocation, round transitions, WebSocket messages and the voting deadline. `network.js` coordinates the lobby UI and client transport. There is no central account database or persistent matchmaking service.
5. **Distribution.** `build.cjs` bundles the renderer, fonts, licenses and art. `package-host.py` compiles the Go host, verifies external binaries and assembles releases. `desktop/build/bundle.mjs` packages the Electron ASAR, sets runtime restrictions and applies Windows branding. `desktop/Blockline.nsi` installs and removes the Windows files. `desktop/store/` contains a separate Microsoft Store submission template.

### Connection choices

- **Internet code** is the default. `code-play.js` uses PeerJS signaling and WebRTC data connections. `host/code_room.go` connects the host’s peer transport to room management. Peers can see one another’s IP addresses. Signaling and relay availability depend on third parties.
- **Internet link** uses an optional cloudflared Quick Tunnel. The Go invite handlers verify the link and connect guests. System DNS is tried first, with DNS-over-HTTPS fallback where applicable. A verified link may still be blocked on a guest’s network.
- **LAN** advertises waiting rooms via UDP 47837 and connects over an automatically selected TCP port. LAN traffic is unencrypted. Use a trusted private network.
- **Solo** needs no network. Internet rooms are invite-only. The lobby finder lists LAN rooms and accepts private Internet codes or links. Players join before a match starts. Closing the host ends the session. There is no host migration.

## Known issues and unfinished work

| Priority | Evidence and impact | Next check or action |
| --- | --- | --- |
| High | Windows Alt+Space originally opened the system menu and interrupted play. The v1.11.1 fix passed simulated Win32 message tests and desktop input checks on Linux. Native Windows behavior remains unverified. | Test the installer and portable build on Windows 10 and 11. Try both key orders, repeats, remapped slide and jump, loss of focus, fullscreen and menus. Check that other apps retain normal shortcuts. |
| High | Some players reported failed invite verification or DNS errors on temporary Cloudflare addresses. Code invites avoid that hostname. Network policy can also block WebRTC. | Test code and link invitations across two independent networks, including reconnects. Record the failing stage without recording live invitations. |
| Medium | One player reported skipped frames on rapid camera turns in both solo and hosted games. Guarded input, frame timing and Performance graphics are available. The original hardware issue has no confirmed resolution. | Compare Guarded, Raw and Standard on the affected PC. Record mouse polling rate, FPS and maximum frame time during identical turns. |
| Medium | Code review identified a recovery message in `network.js` that suggests returning to the lobby to retry a lost link during play. Retry requires a waiting host alone, and a rematch normally goes directly to loading. | Reproduce by interrupting a link mid-match and correct the recovery guidance. Current fallback is to host a new room and share an Internet code. |
| Distribution | Windows builds are unsigned. SmartScreen may show an unknown publisher warning. No Store submission or trusted signing identity is included. | If publishing, verify publisher identity, test on Windows and complete signing or Store certification. The Store helper pins the original v1.11.1 portable ZIP digest. Update it only for a newly verified release. |

## Verification at import

The clean build regenerated the same renderer HTML and desktop ASAR as v1.11.1. The Windows portable build, all 79 installer manifest paths, npm gameplay suite, Go tests, audio checks, simulated Alt+Space messages and local WebSocket voting checks passed. The voting checks exercised early starts, departures, partial ballots and abstentions. Native Windows execution and a live two-network session remain separate validation steps.
