package main

import (
	"context"
	"net/http"
	"net/netip"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

// The game sends only a room ID. Resolve it from fresh discovery data,
// never from a guest-supplied server URL. Refuse ambiguous IDs as well.
func (h *Hub) lanRoute(first guestJoin) (guestRoute, string) {
	const unavailable = "That LAN lobby is unavailable. Refresh the list and try again."
	if h.remote == nil || !lanID.MatchString(first.ID) || first.Invite != "" {
		return guestRoute{}, unavailable
	}
	var selected Listing
	for _, row := range h.remote() {
		if row.ID != first.ID {
			continue
		}
		if selected.ID != "" || !lanValid(row) {
			return guestRoute{}, unavailable
		}
		selected = row
	}
	if selected.ID == "" {
		return guestRoute{}, unavailable
	}
	if selected.Phase != "waiting" {
		return guestRoute{}, "This match has already started."
	}
	if selected.Count >= 10 {
		return guestRoute{}, "This lobby is full."
	}
	addr, err := netip.ParseAddrPort(strings.TrimPrefix(selected.Address, "http://"))
	if err != nil || !addr.Addr().Is4() || !addr.Addr().IsPrivate() || addr.Port() < 1024 ||
		selected.Address != lanOrigin(addr.Addr(), int(addr.Port())) {
		return guestRoute{}, unavailable
	}
	return guestRoute{origin: selected.Address, path: "/play", id: selected.ID}, ""
}

func (h *Hub) joinLAN(w http.ResponseWriter, req *http.Request) {
	// No proxy lookup, redirects or remote page loads. The only request is
	// a direct WebSocket handshake with the discovered game's /play endpoint.
	h.openLAN(w, req, &websocket.Dialer{HandshakeTimeout: 4 * time.Second})
}

func (h *Hub) openLAN(w http.ResponseWriter, req *http.Request, d *websocket.Dialer) {
	h.openGuest(w, req, "/join-lan", h.lanRoute, func(ctx context.Context, origin, path string) (*websocket.Conn, error) {
		target := "ws://" + strings.TrimPrefix(origin, "http://") + path
		c, response, err := d.DialContext(ctx, target, http.Header{"Origin": {origin}})
		if response != nil {
			response.Body.Close()
		}
		return c, err
	})
}
