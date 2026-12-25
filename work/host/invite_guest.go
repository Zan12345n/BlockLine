package main

// Find Lobby can use the installed app for a single invited or discovered
// game. Only game messages cross this boundary. Remote pages never run locally.
import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

var guestLink = regexp.MustCompile(`^(https://[^/]+)(/i/[0-9a-f]{48}/)#room=([0-9a-f]{12})$`)

type guestJoin struct {
	Type, ID, Invite, Name string
	Slot, Secondary        *int
}

type guestRoute struct {
	origin, path, id string
	internet         bool
}

type guestDial func(context.Context, string, string) (*websocket.Conn, error)

func inviteRoute(first guestJoin) (guestRoute, string) {
	parts := guestLink.FindStringSubmatch(first.Invite)
	if parts == nil || !validOrigin(parts[1]) {
		return guestRoute{}, "Paste the full internet link, including the room code."
	}
	return guestRoute{origin: parts[1], path: parts[2] + "play", id: parts[3], internet: true}, ""
}

func (h *Hub) joinInvite(w http.ResponseWriter, req *http.Request) {
	h.openInvite(w, req, dialInvite)
}

func (h *Hub) openInvite(w http.ResponseWriter, req *http.Request, dial guestDial) {
	h.openGuest(w, req, "/join", inviteRoute, dial)
}

func (h *Hub) openGuest(w http.ResponseWriter, req *http.Request, endpoint string, resolve func(guestJoin) (guestRoute, string), dial guestDial) {
	if h.preview || !onHost(req) || req.Method != "GET" || req.URL.EscapedPath() != endpoint ||
		req.URL.RawQuery != "" || req.URL.ForceQuery || len(req.Header.Values("Origin")) != 1 ||
		req.Header.Get("Origin") != "http://"+req.Host {
		http.Error(w, "Join from the local Blockline app.", http.StatusForbidden)
		return
	}
	up := websocket.Upgrader{HandshakeTimeout: 4 * time.Second}
	local, err := up.Upgrade(w, req, nil)
	if err != nil {
		return
	}
	defer local.Close()
	problem := func(message string) {
		writeInvite(local, map[string]string{"type": "error", "message": message})
	}
	local.SetReadLimit(4096)
	local.SetReadDeadline(time.Now().Add(5 * time.Second))
	var first guestJoin
	if !readInvite(local, &first) || first.Type != "join" {
		problem("Invalid join request. Try Find Lobby again.")
		return
	}
	route, warning := resolve(first)
	if warning != "" {
		problem(warning)
		return
	}
	// Construct a new request using only the verified route, name and loadout.
	join := Message{Type: "join", Name: strings.TrimSpace(first.Name), ID: route.id}
	if !callsign.MatchString(join.Name) {
		problem("Enter a callsign of up to 14 letters or numbers.")
		return
	}
	if first.Slot == nil || first.Secondary == nil {
		problem("Choose a primary and a secondary in Loadout.")
		return
	}
	join.Slot, join.Secondary = *first.Slot, *first.Secondary
	if !join.validLoadout() {
		problem("Choose a primary and a secondary in Loadout.")
		return
	}

	// Keep reading the browser during lookup, so cancelling a join also
	// cancels the lookup. No input is accepted before the guest seat exists.
	ctx, cancel := context.WithCancel(req.Context())
	defer cancel()
	local.SetReadDeadline(time.Now().Add(40 * time.Second))
	local.SetPongHandler(func(string) error {
		return local.SetReadDeadline(time.Now().Add(25 * time.Second))
	})
	ready := make(chan struct{})
	var remote *websocket.Conn
	go func() {
		defer cancel()
		var rate inviteRate
		for {
			var m guestCommand
			if !readInvite(local, &m) || !rate.allow() || !m.valid() {
				return
			}
			select {
			case <-ready:
				if !writeInvite(remote, m) {
					return
				}
			default:
				return
			}
		}
	}()
	startup, stop := context.WithTimeout(ctx, 15*time.Second)
	remote, err = dial(startup, route.origin, route.path)
	stop()
	if err != nil {
		switch {
		case !route.internet:
			problem("Could not reach that LAN lobby. Check the host is still on your network and refresh the list.")
		case errors.Is(err, errInviteResolver):
			problem("Unable to reach the DNS services. Ask the host for an Internet code.")
		case errors.Is(err, errInviteDNS):
			problem("DNS could not find this invite. Ask the host for an Internet code or a new link.")
		case errors.Is(err, errInviteExpired):
			problem("This invite is unavailable. Ask the host for their latest link.")
		default:
			problem("Could not reach the lobby. Check your connection and ask the host to keep Blockline open.")
		}
		return
	}
	defer remote.Close()
	unwatch := context.AfterFunc(ctx, func() { remote.Close() })
	defer unwatch()
	if ctx.Err() != nil || !writeInvite(remote, join) {
		problem("Could not send your join request. Try again.")
		return
	}
	remote.SetReadLimit(65536)
	remote.SetReadDeadline(time.Now().Add(6 * time.Second))
	var rate inviteRate
	playerID := 0
	for {
		var p guestPacket
		if !readInvite(remote, &p) || !rate.allow() || !p.valid(join, playerID, route.internet) {
			if playerID == 0 {
				if route.internet {
					problem("The lobby did not confirm your seat. Ask the host for a new invite.")
				} else {
					problem("The LAN lobby did not confirm your seat. Refresh the list and try again.")
				}
			}
			return
		}
		if p.Type == "error" || p.Type == "closed" {
			writeInvite(local, map[string]string{"type": p.Type, "message": p.Message})
			return
		}
		if playerID == 0 {
			playerID = p.Self
			// The default ping handler answers the host's periodic checks.
			// Probe both sides independently in case the tunnel terminates
			// control frames before they reach the guest.
			remote.SetReadDeadline(time.Now().Add(25 * time.Second))
			remote.SetPongHandler(func(string) error {
				return remote.SetReadDeadline(time.Now().Add(25 * time.Second))
			})
			go keepGuestAlive(ctx, cancel, local, remote)
			close(ready)
		}
		if !writeInvite(local, p) {
			return
		}
	}
}

func keepGuestAlive(ctx context.Context, cancel context.CancelFunc, local, remote *websocket.Conn) {
	timer := time.NewTicker(5 * time.Second)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			for _, c := range []*websocket.Conn{local, remote} {
				if c.WriteControl(websocket.PingMessage, nil, time.Now().Add(3*time.Second)) != nil {
					cancel()
					return
				}
			}
		}
	}
}

func readInvite(c *websocket.Conn, value any) bool {
	kind, data, err := c.ReadMessage()
	return err == nil && kind == websocket.TextMessage && json.Unmarshal(data, value) == nil
}

func writeInvite(c *websocket.Conn, value any) bool {
	c.SetWriteDeadline(time.Now().Add(4 * time.Second))
	return c.WriteJSON(value) == nil
}

type inviteRate struct {
	since time.Time
	count int
}

func (r *inviteRate) allow() bool {
	if time.Since(r.since) > time.Second {
		r.since, r.count = time.Now(), 0
	}
	r.count++
	return r.count <= 120
}

type guestCommand struct {
	Type      string `json:"type"`
	Round     int    `json:"round"`
	Team      *int   `json:"team,omitempty"`
	Map       *int   `json:"map,omitempty"`
	Mode      *int   `json:"mode,omitempty"`
	Slot      *int   `json:"slot,omitempty"`
	Secondary *int   `json:"secondary,omitempty"`
	Data      *struct {
		Seq  int       `json:"seq"`
		Keys []float64 `json:"keys"`
	} `json:"data,omitempty"`
}

// Leaving closes the upstream socket. The server removes that player's
// seat, just as when the guest closes a directly connected browser tab.
func (m guestCommand) valid() bool {
	if m.Round < 0 || (m.Type != "input" && m.Data != nil) {
		return false
	}
	switch m.Type {
	case "team":
		return m.Round == 0 && m.Team != nil && *m.Team >= 0 && *m.Team <= 1
	case "loaded":
		return true
	case "input":
		return m.Data != nil && m.Data.Seq > 0 && len(m.Data.Keys) == 13
	case "loadout":
		return m.Slot != nil && m.Secondary != nil && (Message{Slot: *m.Slot, Secondary: *m.Secondary}).validLoadout()
	case "vote":
		return m.Map != nil && m.Mode != nil && *m.Map >= -1 && *m.Map < mapCount && *m.Mode >= -1 && *m.Mode < modeCount
	}
	return false
}

// Decode and re-encode only the game's message fields. The browser also
// validates snapshot contents against the current map before applying them.
type guestPacket struct {
	Type         string          `json:"type"`
	Message      string          `json:"message,omitempty"`
	Internet     bool            `json:"internet,omitempty"`
	Self         int             `json:"self,omitempty"`
	Room         *Listing        `json:"room,omitempty"`
	Roster       []Player        `json:"roster,omitempty"`
	DisabledBots *int            `json:"disabledBots,omitempty"`
	Round        int             `json:"round"`
	Vote         *voteStatus     `json:"vote,omitempty"`
	Data         json.RawMessage `json:"data,omitempty"`
	Link         json.RawMessage `json:"link,omitempty"`
}

func (p guestPacket) valid(join Message, playerID int, internet bool) bool {
	if p.Round < 0 || len(p.Link) > 0 {
		return false
	}
	switch p.Type {
	case "error", "closed":
		return len(p.Message) > 0 && len(p.Message) <= 200
	case "state", "finish":
		return playerID != 0 && p.Round > 0 && p.Room == nil && len(p.Data) > 0 && p.Data[0] == '{'
	case "room":
	default:
		return false
	}
	r := p.Room
	if p.Internet != internet || r == nil || r.ID != join.ID || r.Address != "" || p.Self < 1 || p.Self >= seatCount ||
		(playerID != 0 && playerID != p.Self) || (playerID == 0 && r.Phase != "waiting") ||
		(p.DisabledBots != nil && (*p.DisabledBots < 0 || *p.DisabledBots >= 1<<seatCount)) ||
		!roomName.MatchString(r.Name) || !callsign.MatchString(r.Host) || r.Count != len(p.Roster) ||
		r.Map < 0 || r.Map >= mapCount || r.Mode < 0 || r.Mode >= modeCount || r.Level < 0 || r.Level > maxBotLevel {
		return false
	}
	switch r.Phase {
	case "waiting", "loading", "playing", "results":
	default:
		return false
	}
	var names [seatCount]string
	var taken [seatCount]bool
	for _, player := range p.Roster {
		loadout := Message{Slot: player.Slot, Secondary: player.Secondary}
		seat := player.position()
		if player.ID < 0 || player.ID >= seatCount || names[player.ID] != "" ||
			seat < 0 || seat >= seatCount || taken[seat] ||
			!callsign.MatchString(player.Name) || !loadout.validLoadout() {
			return false
		}
		names[player.ID] = player.Name
		taken[seat] = true
	}
	return names[0] == r.Host && names[p.Self] == join.Name
}
