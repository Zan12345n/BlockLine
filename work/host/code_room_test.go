package main

// These tests connect to the installed app over loopback. The second local
// socket models the authenticated data channel forwarded by the host tab.
import (
	"encoding/hex"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func codePeer(t *testing.T, s *httptest.Server, id, key string) *websocket.Conn {
	t.Helper()
	c, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(s.URL, "http")+"/peer", http.Header{"Origin": {s.URL}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	c.SetWriteDeadline(time.Now().Add(2 * time.Second))
	if err := c.WriteJSON(map[string]string{"type": "attach", "id": id, "key": key}); err != nil {
		t.Fatal(err)
	}
	return c
}

func expectPeerClosed(t *testing.T, c *websocket.Conn) {
	t.Helper()
	c.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		var p testPacket
		if err := c.ReadJSON(&p); err != nil {
			if e, ok := err.(net.Error); ok && e.Timeout() {
				t.Fatal("socket stayed open")
			}
			return
		}
		if p.Type != "closed" {
			t.Fatalf("expected socket close, got %s", p.Type)
		}
	}
}

func TestCodeRoomMatch(t *testing.T) {
	f := newInternetFixture(t, false)
	host := testClient(t, f.srv, false)
	sendMsg(t, host, Message{Type: "create", Internet: true, Direct: true, Room: "Relay", Name: "Host", Map: 2, Mode: 1, Level: 3})
	r := readInternet(t, host, "code")
	key := r.Link.Key
	if _, err := hex.DecodeString(key); err != nil || len(key) != 48 || len(listRooms(t, f.srv, false)) != 0 {
		t.Fatal("missing local capability or room appeared in LAN directory")
	}
	// The local host can create unrelated LAN rooms, but those do not share
	// authorization with a private peer.
	other := testClient(t, f.srv, false)
	joinRoom(t, other, r.Room, "Other")
	readMsg(t, other, "error")
	lan := createRoom(t, other, "LAN")
	guest := codePeer(t, f.srv, r.Room.ID, key)
	sendMsg(t, guest, Message{Type: "create", Room: "Fake", Name: "Guest", Internet: true, Direct: true})
	readMsg(t, guest, "error")
	joinRoom(t, guest, lan, "Other")
	readMsg(t, guest, "error")
	joinRoom(t, guest, r.Room, "Guest")
	check := func(phase string, round int) internetRoom {
		t.Helper()
		a := readInternet(t, host, "code")
		if a.Link.Key != key || a.Room.ID != r.Room.ID || a.Room.Phase != phase || a.Room.Count != 2 || a.Round != round {
			t.Fatalf("host lost code room in %s", phase)
		}
		guest.SetReadDeadline(time.Now().Add(2 * time.Second))
		var b internetRoom
		if err := guest.ReadJSON(&b); err != nil {
			t.Fatal(err)
		}
		if b.Type != "room" || b.Link != nil || b.Self != 5 || !b.Internet || b.Room != a.Room || b.Round != round {
			t.Fatalf("wrong guest role or private link exposed in %s", phase)
		}
		return b
	}
	check("waiting", 0)
	// A guest cannot host another match, switch connection mode, or start.
	sendMsg(t, guest, Message{Type: "useLink"})
	sendMsg(t, guest, Message{Type: "start"})
	sendMsg(t, guest, Message{Type: "join"})
	// A host must not cut off guests by changing modes either.
	sendMsg(t, host, Message{Type: "useLink"})
	sendMsg(t, host, Message{Type: "start"})
	check("loading", 1)
	sendMsg(t, host, Message{Type: "loaded", Round: 1})
	check("loading", 1)
	sendMsg(t, guest, Message{Type: "loaded", Round: 1})
	check("playing", 1)
	input := json.RawMessage(`{"seq":5,"keys":[0,0,1,1.14,0,2,3,7,3,1,3,5,4]}`)
	sendMsg(t, guest, Message{Type: "input", Data: input, Round: 1})
	if got := readMsg(t, host, "input"); got.ID != 5 || string(got.Data) != string(input) {
		t.Fatal("guest input was lost")
	}
	for _, kind := range []string{"state", "finish"} {
		data := json.RawMessage(`{"score":[1,2]}`)
		sendMsg(t, host, Message{Type: kind, Data: data, Round: 1})
		if got := readMsg(t, guest, kind); string(got.Data) != string(data) {
			t.Fatal("host data was lost")
		}
	}
	check("results", 1)
	sendMsg(t, guest, Message{Type: "vote", Map: 3, Mode: 0, Round: 1})
	if v := check("results", 1).Vote; v == nil || v.Ready != 1 || v.Total != 2 {
		t.Fatal("guest ballot was lost")
	}
	sendMsg(t, host, Message{Type: "vote", Map: 3, Mode: 0, Round: 1})
	if b := check("loading", 2); b.Room.Map != 3 || b.Room.Mode != 0 {
		t.Fatal("rematch settings were lost")
	}
	host.Close()
	expectPeerClosed(t, guest)
	expectPeerClosed(t, codePeer(t, f.srv, r.Room.ID, key))
}

func TestCodeSwitch(t *testing.T) {
	f := newInternetFixture(t, false)
	host := testClient(t, f.srv, false)
	sendMsg(t, host, Message{Type: "create", Internet: true, Name: "Host", Room: "Friends", Map: 3, Mode: 1, Level: 2})
	initial := readInternet(t, host, "connecting")
	old := f.challenge(t)
	sendMsg(t, host, Message{Type: "useCode"})
	code := readInternet(t, host, "code")
	if code.Room != initial.Room {
		t.Fatal("switch changed lobby settings")
	}
	f.waitForStop(t)
	if c, e := net.DialTimeout("tcp", old.addr, time.Second); e == nil {
		c.Close()
		t.Fatal("obsolete link listener still active")
	}
	unused := codePeer(t, f.srv, code.Room.ID, code.Link.Key)
	sendMsg(t, host, Message{Type: "useLink"})
	if link := readInternet(t, host, "connecting"); link.Link.Key != "" || link.Room != code.Room {
		t.Fatal("invalid transition to link")
	}
	expectPeerClosed(t, unused)
	next := f.challenge(t)
	if next.path == old.path {
		t.Fatal("replaced invite reused")
	}
	close(f.allow)
	readInternet(t, host, "ready")
	sendMsg(t, host, Message{Type: "useCode"})
	final := readInternet(t, host, "code")
	if final.Link.Key == code.Link.Key || final.Room != code.Room {
		t.Fatal("old key retained or room lost")
	}
	expectPeerClosed(t, codePeer(t, f.srv, code.Room.ID, code.Link.Key))
	guest := codePeer(t, f.srv, final.Room.ID, final.Link.Key)
	joinRoom(t, guest, final.Room, "Guest")
	checkRoom(t, guest, "waiting", 0, 2)
	readInternet(t, host, "code")
	guest.Close()
	if p := readInternet(t, host, "code"); p.Room.Count != 1 {
		t.Fatal("guest seat not released")
	}
}

func TestCodeAfterLinkFailure(t *testing.T) {
	f := newInternetFixture(t, true)
	host := testClient(t, f.srv, false)
	sendMsg(t, host, Message{Type: "create", Internet: true, Room: "Friends", Name: "Host"})
	readInternet(t, host, "connecting")
	failed := readInternet(t, host, "failed")
	sendMsg(t, host, Message{Type: "useCode"})
	code := readInternet(t, host, "code")
	if code.Room != failed.Room || code.Link.Message != "" {
		t.Fatal("failed lobby not recovered")
	}
	expectPeerClosed(t, codePeer(t, f.srv, code.Room.ID, ""))
	expectPeerClosed(t, codePeer(t, f.srv, code.Room.ID, nonce()))
	expectPeerClosed(t, codePeer(t, f.srv, "000000000000", code.Link.Key))
	guest := codePeer(t, f.srv, code.Room.ID, code.Link.Key)
	joinRoom(t, guest, code.Room, "Guest")
	checkRoom(t, guest, "waiting", 0, 2)
}

func TestCodeAccess(t *testing.T) {
	for _, tc := range []struct{ name, remote, host, origin, path string }{
		{"LAN", "192.168.10.3:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/peer"},
		{"LAN address", "127.0.0.1:4321", "192.168.10.1:7377", "http://192.168.10.1:7377", "/peer"},
		{"preview", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/peer"},
		{"other origin", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:3000", "/peer"},
		{"no origin", "127.0.0.1:4321", "127.0.0.1:7377", "", "/peer"},
		{"query", "127.0.0.1:4321", "127.0.0.1:7377", "http://127.0.0.1:7377", "/peer?key=secret"},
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
	h := &Hub{codeSockets: 18}
	req := httptest.NewRequest("GET", "http://127.0.0.1:7377/peer", nil)
	req.RemoteAddr = "127.0.0.1:4567"
	req.Header.Set("Origin", "http://127.0.0.1:7377")
	w := httptest.NewRecorder()
	h.serve(w, req)
	if w.Code != http.StatusServiceUnavailable {
		t.Fatal("no limit on pending sockets")
	}
	for _, tc := range []struct{ local, loopback, preview, internet bool }{{false, false, false, true}, {true, false, false, true}, {true, true, true, true}, {true, true, false, false}} {
		h := &Hub{rooms: map[string]*room{}, preview: tc.preview}
		p := &peer{local: tc.local, loopback: tc.loopback, queue: make(chan []byte, 8)}
		h.handle(p, Message{Type: "create", Direct: true, Internet: tc.internet, Name: "Host", Room: "Friends", Secondary: 4})
		if len(h.rooms) != 0 || len(p.queue) != 1 || !strings.Contains(string(<-p.queue), `"type":"error"`) {
			t.Fatal("code lobby creation requires a local app internet room")
		}
	}
}
