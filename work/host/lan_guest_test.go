package main

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

const testLANOrigin = "http://192.168.10.2:7377"

func TestDesktopLANAccess(t *testing.T) {
	for _, tc := range []struct {
		name, remote, host, origin, path string
	}{
		{"LAN client", "192.168.10.3:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/join-lan"},
		{"LAN host", "127.0.0.1:4321", "192.168.10.3:7377", "http://192.168.10.3:7377", "/join-lan"},
		{"preview", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/join-lan"},
		{"other origin", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:7378", "/join-lan"},
		{"no origin", "127.0.0.1:4321", "127.0.0.1:7377", "", "/join-lan"},
		{"multiple origins", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/join-lan"},
		{"query", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/join-lan?address=other"},
		{"encoded path", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/join%2dlan"},
	} {
		h := &Hub{preview: tc.name == "preview"}
		req := httptest.NewRequest("GET", "http://"+tc.host+tc.path, nil)
		req.RemoteAddr = tc.remote
		req.Header.Set("Origin", tc.origin)
		if tc.name == "multiple origins" {
			req.Header.Add("Origin", "http://127.0.0.1:7378")
		}
		w := httptest.NewRecorder()
		h.serve(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("%s: expected denial, got %d", tc.name, w.Code)
		}
	}
}

func TestDesktopLANDiscoveryScope(t *testing.T) {
	room := Listing{ID: "abcdef012345", Name: "Dock", Host: "Rookie", Address: testLANOrigin, Count: 1, Phase: "waiting"}
	h := &Hub{}
	first := guestJoin{Type: "join", ID: room.ID}
	rejected := func(f guestJoin) {
		t.Helper()
		if route, msg := h.lanRoute(f); msg == "" || route != (guestRoute{}) {
			t.Fatalf("accepted invalid route: %+v", route)
		}
	}
	rejected(first)
	var rows []Listing
	h.remote = func() []Listing { return rows }
	rejected(first)
	rows = []Listing{room, room}
	rejected(first)
	rows = []Listing{room}
	rejected(guestJoin{Type: "join", ID: "bbbbbb012345"})
	rejected(guestJoin{Type: "join", ID: room.ID, Invite: testLANOrigin})
	rows[0].Phase = "playing"
	rejected(first)
	rows[0].Phase = "waiting"
	rows[0].Count = 10
	rejected(first)
	rows[0] = room
	for _, bad := range []string{"", "192.168.10.2:7377", testLANOrigin + "/", testLANOrigin + "@127.0.0.1:7377",
		"http://1.2.3.4:7377", "http://127.0.0.1:7377", "http://[::1]:7377", "http://[fd12::1]:7377",
		"http://192.168.10.2:80", "http://192.168.10.2:07377", "https://192.168.10.2:7377",
		"http://localhost:7377", testLANOrigin + "#room=abc", testLANOrigin + "?host=ok"} {
		rows[0].Address = bad
		rejected(first)
	}
	for _, valid := range []string{testLANOrigin, "http://10.0.1.15:1024", "http://172.31.255.1:65535"} {
		rows[0].Address = valid
		route, msg := h.lanRoute(first)
		if msg != "" || route != (guestRoute{origin: valid, path: "/play", id: room.ID}) {
			t.Fatalf("bad route %+v %q", route, msg)
		}
	}
}

func TestDesktopLANStaleListing(t *testing.T) {
	h := &Hub{remote: func() []Listing { return nil }}
	app := httptest.NewServer(desktopRoutes(http.HandlerFunc(h.serve)))
	t.Cleanup(app.Close)
	guest := desktopLANSocket(t, app, "/join-lan")
	sendMsg(t, guest, Message{Type: "join", ID: "abcdef012345", Name: "Guest", Slot: 1, Secondary: 6})
	if !strings.Contains(readMsg(t, guest, "error").Message, "Refresh") {
		t.Fatal("missing advice to refresh an expired LAN lobby")
	}
}

// Exercise the real LAN dialer, replacing only the final TCP connection
// with loopback. No network discovery, external services or devices needed.
func desktopLANGuest(t *testing.T, listing Listing, server *httptest.Server) *websocket.Conn {
	t.Helper()
	h := &Hub{remote: func() []Listing { return []Listing{listing} }}
	d := &websocket.Dialer{HandshakeTimeout: time.Second, NetDialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
		if network != "tcp" || addr != strings.TrimPrefix(testLANOrigin, "http://") {
			t.Errorf("unexpected dial: %s %s", network, addr)
			return nil, errors.New("unexpected dial")
		}
		return (&net.Dialer{}).DialContext(ctx, "tcp", server.Listener.Addr().String())
	}}
	local := httptest.NewServer(desktopRoutes(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { h.openLAN(w, r, d) })))
	t.Cleanup(local.Close)
	return desktopLANSocket(t, local, "/join-lan")
}

func desktopLANSocket(t *testing.T, app *httptest.Server, path string) *websocket.Conn {
	t.Helper()
	c, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(app.URL, "http")+path, http.Header{"Origin": {"blockline://game"}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c
}

func TestDesktopLANMatch(t *testing.T) {
	hs := &Hub{rooms: map[string]*room{}, addresses: []string{testLANOrigin}}
	serve := desktopRoutes(http.HandlerFunc(hs.serve))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if "http://"+r.Host == testLANOrigin {
			if r.RequestURI != "/play" || r.Header.Get("Origin") != testLANOrigin {
				t.Error("wrong target or origin")
			}
			r.RemoteAddr = "192.168.10.3:45316"
		}
		serve.ServeHTTP(w, r)
	}))
	t.Cleanup(server.Close)
	host := desktopLANSocket(t, server, "/play")
	listing := createRoom(t, host, "LAN Game")
	listing.Address = testLANOrigin
	guest := desktopLANGuest(t, listing, server)
	// No extra client-selected destination or host fields can reach the game.
	if err := guest.WriteJSON(map[string]any{"type": "join", "name": "Ace", "id": listing.ID, "address": "http://192.168.10.50:7070", "slot": 3, "secondary": 6, "internet": true}); err != nil {
		t.Fatal(err)
	}
	checkRoom(t, host, "waiting", 0, 2)
	var packet guestPacket
	guest.SetReadDeadline(time.Now().Add(4 * time.Second))
	if err := guest.ReadJSON(&packet); err != nil {
		t.Fatal(err)
	}
	if packet.Type != "room" || packet.Self != 5 || packet.Internet || packet.Room == nil || packet.Room.ID != listing.ID || len(packet.Roster) != 2 || packet.Roster[1].Name != "Ace" || packet.Roster[1].Slot != 3 || packet.Roster[1].Secondary != 6 {
		t.Fatalf("guest joined incorrect lobby or seat %+v", packet)
	}
	both := func(phase string, round int) {
		checkRoom(t, host, phase, round, 2)
		checkRoom(t, guest, phase, round, 2)
	}
	sendMsg(t, host, Message{Type: "start"})
	both("loading", 1)
	sendMsg(t, host, Message{Type: "loaded", Round: 1})
	both("loading", 1)
	sendMsg(t, guest, Message{Type: "loaded", Round: 1})
	both("playing", 1)
	input := json.RawMessage(`{"seq":5,"keys":[0,0,1,1.14,0,2,3,7,3,1,3,5,4]}`)
	sendMsg(t, guest, Message{Type: "input", Round: 1, Data: input})
	if got := readMsg(t, host, "input"); got.ID != 5 || string(got.Data) != string(input) {
		t.Fatalf("bad guest input %+v", got)
	}
	snapshot := json.RawMessage(`{"seq":5,"clock":[1,0,1,0]}`)
	for _, kind := range []string{"state", "finish"} {
		sendMsg(t, host, Message{Type: kind, Round: 1, Data: snapshot})
		if got := readMsg(t, guest, kind); got.Round != 1 || string(got.Data) != string(snapshot) {
			t.Fatalf("bad game state %+v", got)
		}
	}
	both("results", 1)
	sendMsg(t, guest, Message{Type: "vote", Map: 1, Mode: 0, Round: 1})
	both("results", 1)
	sendMsg(t, host, Message{Type: "vote", Map: 1, Mode: 0, Round: 1})
	both("loading", 2)
	guest.Close()
	checkRoom(t, host, "loading", 2, 1)
}

func TestDesktopLANRejectsRedirect(t *testing.T) {
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		http.Redirect(w, r, testLANOrigin+"/next", http.StatusTemporaryRedirect)
	}))
	t.Cleanup(server.Close)
	listing := Listing{ID: "abcdef012345", Name: "Dock", Host: "Rookie", Address: testLANOrigin, Count: 1, Phase: "waiting"}
	guest := desktopLANGuest(t, listing, server)
	sendMsg(t, guest, Message{Type: "join", ID: listing.ID, Name: "Guest", Slot: 1, Secondary: 6})
	if !strings.Contains(readMsg(t, guest, "error").Message, "LAN") || requests.Load() != 1 {
		t.Fatal("redirect not rejected")
	}
}
