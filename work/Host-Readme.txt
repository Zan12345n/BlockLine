BLOCKLINE 1.11.1   /   DESKTOP EDITION

Start the game

- Windows 10 or 11, x64. Close previous versions first. For the installer,
  run Blockline-Setup.exe, then start BLOCKLINE from the Start menu or
  desktop shortcut. The installer uses your Windows account and is unsigned.
  The game can be removed under Settings > Apps > Installed apps.
- For the portable Windows version, extract the complete ZIP to a new
  folder and run Blockline.exe. Keep all files together. For Linux x64,
  extract the ZIP, allow Blockline and the files inside resources/server
  to run as programs and launch Blockline. Use a graphical session with
  Chromium sandbox support and a graphics driver that supports WebGL 2.
- A keyboard and mouse are required. The game runs in its own window with
  the Electron runtime included. It starts and stops the server for you.
  No separate web browser, terminal or Node.js installation is required.
- Press F11 or Alt+Enter to toggle fullscreen. To close the game, choose
  Quit game from the main menu. You can also use the window close button.
- Window size, fullscreen, XP, controls and gear are stored locally for
  your desktop profile. Your old browser profile stays separate. Windows
  saves are under %APPDATA%\Blockline and survive an uninstall.

Play with friends on different networks

1. Have each player open their own copy of Blockline Desktop.
2. Select Host Lobby > Internet code > Create Lobby. Wait for Copy code.
   Send the BL- code privately to your friends. Keep the game open.
3. Friends select Find Lobby, enter a callsign, paste the code and select
   Join by code. They can do this directly inside the game.
4. Check Teams & bots before selecting Start Match.
   Closing the host game ends the invitation and the match.

Internet codes use PeerJS for introductions, Google STUN for network
discovery and WebRTC for encrypted game traffic. Players may see each
other's IP addresses. A PeerJS TURN server may relay encrypted traffic
when a direct path is unavailable. Use these free services with trusted
friends. Availability depends on both networks and the providers.
The code expires with the lobby. Code mode does not start cloudflared
or require a temporary website. No port forwarding is required.

Teams & bots

- Solo Play uses the team and bots you chose in Match Settings. Open the
  map card in the lower right of the main menu to edit them. You can
  remove every bot to explore a map alone. Your choices are saved locally.
- For multiplayer, use the same updated build on every computer. Open
  the lobby and choose your team before the host starts the match.
- Switch teams moves you between Alpha and Bravo. You can take a bot's
  place or an empty slot. Each team has room for five players. Your own
  team is always blue on your screen.
- In solo play or as host, choose Remove or Add bot for a single slot.
  Remove all bots keeps the match human-only even if someone leaves.
  Fill with bots restores automatic replacements for all vacant slots.
  To play 1v1, remove all bots and join opposite teams.
- Teams and bot settings stay in effect for rematches.

Custom controls

Choose Controls from the main menu, Settings or the pause menu.
Pick a Main or Alt slot, then press a key, click a mouse button or scroll
the mouse wheel. For actions you hold, such as aiming or sprinting, use
a button or key. During assignment, Esc cancels and Backspace clears
an extra binding. Esc always opens the pause menu while playing.

If you choose a key assigned to another action, the two slots swap when
possible. Undo reverses your last change. Reset defaults restores the
original layout. Each player can have their own settings. The game saves
them on this computer. The instructions below use the default controls.

On Windows, hold Alt and press Space during a match to use both of your
assigned actions together. For example, assign left Alt to Crouch / slide
and keep Space on Jump / vault. Outside gameplay, Alt+Space still opens
the standard window menu.

Slide jumps

1. Hold W and Shift until you are running at full speed.
2. Tap C or left Ctrl to slide. You can release it right away.
3. Press Space early in the slide to carry speed into the air. Steer
   with the movement keys. A vault takes priority at low cover.

A slide lasts 0.6 seconds. Your next slide can start after 1.15 seconds.
An early jump reaches about 15.8 m/s, compared with a 9 m/s sprint.
The speed display turns blue when you carry the boost into a jump.
Turn Camera shake off in Settings to disable the slide tilt and zoom.

Maps and next-match voting

Choose a starting map in Host Lobby. For Solo Play, select the map card
at the bottom right of the main menu to open Match Settings.

- Pier 7 (56 x 62 m) is the original container port.
- Alpine Relay (76 x 88 m) has a central bridge, gondolas and snowy lanes.
- Neon District (84 x 92 m) has a night market, buses and a metro line.
- Red Canyon (92 x 100 m) has a mining town beneath a railway bridge.
- Gale Ridge (104 x 112 m) has dirt roads, timber barns and wind turbines.
- Iron Works (112 x 120 m) has rail sidings and a crane above the casting halls.
- Lunar Array (120 x 132 m) has a landing pad, numbered hubs and radio dishes.

Every map supports Team Deathmatch and Hardpoint. In Hardpoint, the
minimap shows the active zone. An arrow points to it when it is off screen.

After the match, select one map and one mode on the results screen.
The next round starts as soon as every connected player has chosen
both, or after 60 seconds. In solo play your two picks start the next
round right away. Bots never vote or count toward the ready total.

You can change a pick while waiting. The game counts map and mode votes
separately, including partial votes at timeout. Ties are settled randomly
among the leaders. If no one picked a map, the game rotates to the next
one in the list. If no one picked a mode, the current mode stays.

The host and guests stay in the same lobby between rounds. A player
who leaves takes their votes with them. If the host closes the lobby,
the session ends for everyone. Start a fresh lobby to invite new players.

Loadout and respawning

- Open Loadout on the main menu. Pick one primary and one secondary.
  Your choices are saved locally. The newest primary is the BOOM-12
  shotgun. The sidearms are Glock, Deagle and Switch (automatic).
- Press 1 for your primary, 2 for your secondary or 3 for the knife.
  Scroll the mouse wheel to cycle through those three items.
  You cannot switch to another loadout while alive.
- The knife gives you 20% more movement speed while you hold it.
  In the game, a backstab eliminates an opponent in one hit.
- Tap G to throw a grenade, or hold G to cook it. The five-second fuse
  starts when you press G. Release to throw with the time left on the ring.
  Running and jumping add momentum. Grenades bounce off walls and cover.
- If you hold too long, the grenade explodes in your hand. If you die
  while cooking, the live grenade drops where you fell. Opening the pause
  menu releases it. You get one new grenade each time you respawn.
- A grenade icon points toward nearby danger. Solid cover blocks the
  blast. Your grenade can hurt you and enemies, but teammates are safe.
- After an elimination you respawn in four seconds with the same gear.
  To change gear, press L or select Loadout during the countdown.
  The timer keeps running while you choose. If it reaches zero, your
  respawn waits for you to confirm. Other players keep playing.

Bot movement and difficulty

Open Match Settings from the map card for solo play, or choose Bot
difficulty in Host Lobby. Both teams use the chosen movement level.

- Casual bots occasionally vault low cover.
- Standard bots look for vault shortcuts and sometimes wall jump.
- Veteran bots use both moves more often.
- Elite bots take the most shortcuts and use wall jumps to dodge.
  Their aim and damage stay at Veteran level.

Bots check the landing area before vaulting. A wall jump requires an
actual wall within reach after takeoff. Bots can bounce once per jump.
Bots defending a Hardpoint stay inside the zone when choosing a move.
In solo play your allies retain Standard combat skill. The host sets
the difficulty for both teams in multiplayer.

If the camera jumps on quick turns

- Start with Mouse input set to Guarded in Settings. It requests raw
  mouse movement when available and filters unusually large single
  jumps. Raw skips the filter if fast flicks feel cut short. Standard
  uses normal system mouse input. Raw input may change how
  sensitive the game feels. Adjust Look sensitivity to taste.
- Turn Frame stats on for a test. Below the minimap, FPS counts frames
  per second and MS MAX shows the longest gap between frames in the
  last sample. At a steady 60 FPS a frame takes about 17 milliseconds.
- If FPS drops or MS MAX spikes while turning, try Graphics > Performance.
  It reduces 3D detail, lighting work and resolution. A change takes
  effect the next time you start or resume play.
- If the view still skips, check for graphics driver updates. If your mouse runs
  above 1000 Hz, try 1000 Hz or 500 Hz in its software for comparison.

Movement and health recovery

- Hold W toward a low crate or barrier and press Space to vault it.
- Press Space again in midair next to a tall wall to bounce off it.
  You can bounce once before landing. There is no extra jump in open air.
- After 3 seconds without damage, your health recovers at 20 HP per
  second up to 100. Taking damage restarts the delay. The health bar
  shows the countdown and turns green during recovery.

Hosting and connection options

- The host runs the game and manages the lobby on their own computer.
  Keep Blockline open and active. Choose Close lobby to end the game.
- Internet code is the default. If a friend cannot connect, check that
  both clients are V1.11.1 and that the host still has the lobby open.
  A network that blocks PeerJS or WebRTC may still allow Internet links.
- If PeerJS drops, Blockline tries to restore the same code three times.
  Players who are still connected can play during the retries. Select
  Retry code to try the same invitation again. To retire a shared code,
  choose New code while alone in the lobby and confirm the change.
- A player can recover from a brief WebRTC interruption. If the game
  reports a disconnect for 10 seconds, Blockline frees their seat.
  They can enter the code again while the lobby is waiting.
- Internet link creates a temporary Cloudflare Quick Tunnel. Copy the
  full verified link, including #room=, and share it privately. Your
  friends paste it into Find Lobby and select Join by link. This uses
  the optional cloudflared helper included in resources/server.
- Only switch connection type when alone in the waiting lobby. The
  old invite expires immediately. Lobby name, map, bot difficulty and
  mode are preserved. Internet lobbies are private and do not appear
  on a public list. Anyone with the invite can join before you start.

If DNS fails or a friend sees ERR_NAME_NOT_RESOLVED

- Select Use an Internet code, then Create code and share the new code.
  This works independently of the temporary trycloudflare.com address.
- To keep using links, try New link or Retry. After a successful secure
  round trip to the host, the app enables Copy link. An expired address
  cannot be restored. Your friend's network may still block the link.
- The link check and Join by link use system DNS. If the lookup fails,
  the app tries Cloudflare DNS over HTTPS, then Google DNS over HTTPS.
  Only the public hostname is sent to these resolvers. The private
  invitation path and lobby ID stay out of DNS. Your computer's DNS
  settings stay unchanged. A configured HTTPS proxy handles its own DNS.
- Cloudflare Quick Tunnels are for testing and development, with no
  uptime guarantee. See Cloudflared-notices.txt for terms and notices.
  https://www.cloudflare.com/website-terms/
  https://peerjs.com/

Local network and solo play

- On a trusted private network, choose Host Lobby > Local network.
  Friends choose Find Lobby and join the waiting room. The list refreshes
  automatically. If the network blocks discovery, try Internet code.
- The LAN server chooses an available TCP port at launch. Discovery uses
  UDP 47837. Some guest Wi-Fi networks prevent devices from reaching each
  other. Nearby players can see the lobby name and host callsign. Local
  LAN traffic is unencrypted.
- Choose Solo Play to practice with bots. Solo Play works offline.
