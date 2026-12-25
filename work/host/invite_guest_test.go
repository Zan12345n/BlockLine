package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func appGuest(t *testing.T, dial func(context.Context, string, string) (*websocket.Conn, error)) *websocket.Conn {
	t.Helper()
	h := &Hub{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		h.openInvite(w, req, dial)
	}))
	t.Cleanup(server.Close)
	c, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"/join", http.Header{"Origin": {server.URL}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c
}

func sendGuestLink(t *testing.T, c *websocket.Conn, link string) {
	t.Helper()
	if err := c.WriteJSON(map[string]any{
		"type": "join", "name": "Guest", "slot": 3, "secondary": 5, "invite": link,
		"id": "123456789abc", "internet": true, "data": "discard this",
	}); err != nil {
		t.Fatal(err)
	}
}

// Two real game servers, with the public route replaced by a loopback dial.
// The guest submits the full link to their own app once and stays on that
// socket during play and through the next-match vote.
func TestAppGuestMatch(t *testing.T) {
	f := newInternetFixture(t, false)
	host := testClient(t, f.srv, false)
	sendMsg(t, host, Message{Type: "create", Name: "Host", Room: "Squad", Internet: true})
	readInternet(t, host, "connecting")
	probe := f.challenge(t)
	close(f.allow)
	ready := readInternet(t, host, "ready")
	dial := func(ctx context.Context, origin, path string) (*websocket.Conn, error) {
		if origin != internetOrigin || path != probe.path+"play" {
			return nil, errors.New("wrong route")
		}
		return internetDial(ctx, probe.addr, path, origin)
	}
	guest := appGuest(t, dial)
	sendGuestLink(t, guest, ready.Link.URL)
	checkRoom(t, host, "waiting", 0, 2)
	g := checkRoom(t, guest, "waiting", 0, 2)
	if g.Self != 5 || g.DisabledBots == nil || *g.DisabledBots != 0 || g.Room.ID != ready.Room.ID || g.Roster[1].Name != "Guest" ||
		g.Roster[1].Slot != 3 || g.Roster[1].Secondary != 5 {
		t.Fatalf("incorrect guest %+v", g)
	}
	dup := appGuest(t, dial)
	sendGuestLink(t, dup, ready.Link.URL)
	if !strings.Contains(readMsg(t, dup, "error").Message, "callsign") {
		t.Fatal("duplicate callsign explanation missing")
	}

	alpha, mask := 0, 1023
	sendMsg(t, guest, Message{Type: "team", Team: &alpha})
	checkRoom(t, host, "waiting", 0, 2)
	checkRoom(t, guest, "waiting", 0, 2)
	sendMsg(t, host, Message{Type: "bots", DisabledBots: &mask})
	both := func(phase string, round int) {
		t.Helper()
		for _, c := range []*websocket.Conn{host, guest} {
			got := checkRoom(t, c, phase, round, 2)
			if got.DisabledBots == nil || *got.DisabledBots != mask || got.Roster[1].position() != 1 || got.Roster[1].ID != 5 {
				t.Fatalf("team or bot settings lost in %s, round %d", phase, round)
			}
		}
	}
	both("waiting", 0)
	sendMsg(t, host, Message{Type: "start"})
	both("loading", 1)
	sendMsg(t, host, Message{Type: "loaded", Round: 1})
	both("loading", 1)
	sendMsg(t, guest, Message{Type: "loaded", Round: 1})
	both("playing", 1)
	input := json.RawMessage(`{"seq":5,"keys":[0,0,1,1.14,0,2,3,7,3,1,3,5,4]}`)
	sendMsg(t, guest, Message{Type: "input", Round: 1, Data: input})
	if got := readMsg(t, host, "input"); got.ID != g.Self || string(got.Data) != string(input) {
		t.Fatalf("guest command changed: %+v", got)
	}
	snapshot := json.RawMessage(`{"seq":5,"clock":[1,0,1,0]}`)
	for _, kind := range []string{"state", "finish"} {
		sendMsg(t, host, Message{Type: kind, Round: 1, Data: snapshot})
		if got := readMsg(t, guest, kind); got.Round != 1 || string(got.Data) != string(snapshot) {
			t.Fatalf("snapshot lost: %+v", got)
		}
	}
	both("results", 1)
	sendMsg(t, guest, Message{Type: "vote", Round: 1, Map: 0, Mode: 1})
	checkRoom(t, host, "results", 1, 2)
	if v := checkRoom(t, guest, "results", 1, 2).Vote; v.Ready != 1 || v.Map != 0 || v.Mode != 1 {
		t.Fatalf("guest vote lost: %+v", v)
	}
	sendMsg(t, host, Message{Type: "vote", Round: 1, Map: 0, Mode: 1})
	both("loading", 2)
	guest.Close()
	checkRoom(t, host, "loading", 2, 1)
	host.Close()
	f.waitForStop(t)
}

func TestAppGuestAccess(t *testing.T) {
	for _, tc := range []struct {
		name, remote, host, origin, path string
	}{
		{"LAN", "192.168.10.3:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/join"},
		{"host LAN", "127.0.0.1:4321", "192.168.10.3:7377", "http://192.168.10.3:7377", "/join"},
		{"preview", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/join"},
		{"other origin", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:3000", "/join"},
		{"no origin", "127.0.0.1:4321", "127.0.0.1:7377", "", "/join"},
		{"query", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/join?invite=secret"},
	} {
		h := &Hub{preview: tc.name == "preview"}
		req := httptest.NewRequest("GET", "http://"+tc.host+tc.path, nil)
		req.RemoteAddr = tc.remote
		req.Header.Set("Origin", tc.origin)
		w := httptest.NewRecorder()
		h.serve(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("%s: expected denial, got %d", tc.name, w.Code)
		}
	}
}

func TestAppGuestInvalidLinks(t *testing.T) {
	path := "/i/" + strings.Repeat("a", 48) + "/#room=abcdef123456"
	for _, link := range []string{
		"https://api.trycloudflare.com" + path, "http://bad.trycloudflare.com" + path,
		"https://name-.trycloudflare.com" + path, internetOrigin + ".example.org" + path,
		"https://127.0.0.1:7377" + path, internetOrigin + "@localhost" + path,
		internetOrigin + path + "&x", internetOrigin + path[1:], internetOrigin + path[:len(path)-1],
	} {
		guest := appGuest(t, func(context.Context, string, string) (*websocket.Conn, error) {
			t.Error("attempted to dial an invalid link")
			return nil, errors.New("bad link")
		})
		sendGuestLink(t, guest, link)
		readMsg(t, guest, "error")
	}
}

func TestAppGuestFailureAndCancel(t *testing.T) {
	link := internetOrigin + "/i/" + strings.Repeat("2", 48) + "/#room=abcdef123456"
	for failure, word := range map[error]string{
		errInviteDNS: "DNS", errInviteExpired: "latest link", errors.New(link): "connection",
	} {
		guest := appGuest(t, func(context.Context, string, string) (*websocket.Conn, error) {
			return nil, failure
		})
		sendGuestLink(t, guest, link)
		msg := readMsg(t, guest, "error").Message
		if !strings.Contains(msg, word) || strings.Contains(msg, link) {
			t.Fatalf("missing action or leaked invite: %q", msg)
		}
	}
	start, done := make(chan struct{}), make(chan struct{})
	guest := appGuest(t, func(ctx context.Context, origin, path string) (*websocket.Conn, error) {
		close(start)
		<-ctx.Done()
		close(done)
		return nil, ctx.Err()
	})
	sendGuestLink(t, guest, link)
	select {
	case <-start:
	case <-time.After(2 * time.Second):
		t.Fatal("dial not started")
	}
	guest.Close()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("dial survived guest exit")
	}
}

func TestAppGuestScope(t *testing.T) {
	join := Message{Name: "G", ID: "abcdef123456"}
	p := guestPacket{
		Type: "room", Internet: true, Self: 5,
		Room:   &Listing{ID: join.ID, Host: "H", Name: "Lobby", Phase: "waiting", Count: 2},
		Roster: []Player{{Name: "H", Secondary: 4}, {ID: 5, Name: "G", Secondary: 5}},
	}
	if !p.valid(join, 0, true) || p.valid(join, 3, true) || p.valid(Message{Name: "G", ID: "fedcba654321"}, 0, true) {
		t.Fatal("guest role or lobby mismatch")
	}
	for _, seat := range []int{-1, 0, 10} {
		p.Roster[1].Seat = &seat
		if p.valid(join, 5, true) {
			t.Fatalf("invalid or duplicate seat %d accepted", seat)
		}
	}
	p.Roster[1].Seat = nil
	for _, mask := range []int{-1, 1024} {
		p.DisabledBots = &mask
		if p.valid(join, 5, true) {
			t.Fatalf("invalid disabled bot mask %d accepted", mask)
		}
	}
	p.DisabledBots = nil
	p.Self = 0
	if p.valid(join, 0, true) {
		t.Fatal("host role accepted")
	}
	p.Self, p.Internet = 5, false
	if p.valid(join, 0, true) {
		t.Fatal("local role accepted")
	}
	for _, kind := range []string{"start", "create", "retry", "state", "finish", "join", "vote", "input", "bots", "team"} {
		if (guestCommand{Type: kind}).valid() {
			t.Fatalf("accepted command %q without guest data", kind)
		}
	}
}
