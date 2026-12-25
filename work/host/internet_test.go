package main

// These tests use the real, per-invitation loopback server and WebSocket
// protocol. The fake relay only supplies an Origin header. No DNS, Cloudflare
// process, external connection, or LAN discovery is used.
import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

const internetOrigin = "https://blockline-fixture.trycloudflare.com"

type internetRoom struct {
	testPacket
	Internet bool
	Link     *linkStatus
}

func readInternet(t *testing.T, c *websocket.Conn, state string) internetRoom {
	t.Helper()
	var p internetRoom
	c.SetReadDeadline(time.Now().Add(4 * time.Second))
	if err := c.ReadJSON(&p); err != nil {
		t.Fatal(err)
	}
	if !p.Internet || p.Type != "room" || p.Link == nil || p.Link.State != state || p.Self != 0 {
		t.Fatalf("unexpected host notification: %+v", p)
	}
	if state != "ready" && p.Link.URL != "" {
		t.Fatal("unverified URL returned to host")
	}
	return p
}

type internetCheck struct {
	addr, path string
	err        error
}
type internetFixture struct {
	h     *Hub
	srv   *httptest.Server
	check chan internetCheck
	allow chan struct{}
}

func internetDial(ctx context.Context, addr, path, origin string) (*websocket.Conn, error) {
	ip, _, err := net.SplitHostPort(addr)
	if err != nil || ip != "127.0.0.1" {
		return nil, fmt.Errorf("non-loopback invitation listener %q", addr)
	}
	d := websocket.Dialer{HandshakeTimeout: 2 * time.Second}
	c, r, e := d.DialContext(ctx, "ws://"+addr+path, http.Header{"Origin": []string{origin}})
	if r != nil && r.Body != nil {
		r.Body.Close()
	}
	return c, e
}

// The verification callback reads the one-use proof just as a remote checker
// would. Delay its return so the test can assert that the game is still hidden.
func newInternetFixture(t *testing.T, failFirst bool) *internetFixture {
	t.Helper()
	f := &internetFixture{
		h:     &Hub{rooms: map[string]*room{}, addresses: []string{"http://192.168.10.2:7377"}},
		check: make(chan internetCheck, 1), allow: make(chan struct{}),
	}
	listener := make(chan string, 1)
	f.h.relay = func(ctx context.Context, addr string, out chan<- string) error {
		if failFirst {
			failFirst = false
			return missingHelper
		}
		listener <- addr
		out <- internetOrigin
		<-ctx.Done()
		return ctx.Err()
	}
	f.h.verify = func(ctx context.Context, origin, path, proof string) error {
		var addr string
		select {
		case addr = <-listener:
		case <-ctx.Done():
			return ctx.Err()
		}
		c, err := internetDial(ctx, addr, path+"check", origin)
		if err == nil {
			c.SetReadDeadline(time.Now().Add(2 * time.Second))
			_, payload, readErr := c.ReadMessage()
			c.Close()
			if readErr != nil || len(proof) != 48 || string(payload) != proof {
				err = fmt.Errorf("challenge mismatch: %v", readErr)
			}
		}
		if origin != internetOrigin || !strings.HasPrefix(path, "/i/") || len(path) != 52 {
			err = fmt.Errorf("invalid handshake parameters")
		}
		f.check <- internetCheck{addr, path, err}
		select {
		case <-f.allow:
			return err
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	f.srv = httptest.NewServer(http.HandlerFunc(f.h.serve))
	t.Cleanup(func() {
		f.srv.Close()
		f.h.mu.Lock()
		for _, r := range f.h.rooms {
			if r.share != nil {
				r.share.cancel()
			}
		}
		f.h.mu.Unlock()
		f.waitForStop(t)
	})
	return f
}

func (f *internetFixture) waitForStop(t *testing.T) {
	t.Helper()
	done := make(chan struct{})
	go func() { f.h.tasks.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(4 * time.Second):
		t.Fatal("invitation worker did not stop")
	}
}

func (f *internetFixture) challenge(t *testing.T) internetCheck {
	t.Helper()
	select {
	case result := <-f.check:
		if result.err != nil {
			t.Fatal(result.err)
		}
		return result
	case <-time.After(4 * time.Second):
		t.Fatal("verification never reached the guest listener")
	}
	return internetCheck{}
}

func (p internetCheck) request(t *testing.T, method, path string, want int) *http.Response {
	t.Helper()
	client := http.Client{Timeout: 3 * time.Second, Transport: &http.Transport{DisableKeepAlives: true}}
	req, err := http.NewRequest(method, "http://"+p.addr+path, nil)
	if err != nil {
		t.Fatal(err)
	}
	res, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { res.Body.Close() })
	if res.StatusCode != want {
		t.Fatalf("%s %s: got %d, want %d", method, path, res.StatusCode, want)
	}
	return res
}

func TestInternetInvitation(t *testing.T) {
	f := newInternetFixture(t, false)
	host := testClient(t, f.srv, false)
	lan := testClient(t, f.srv, false)
	other := testClient(t, f.srv, false)
	lanRoom := createRoom(t, lan, "LAN room")
	sendMsg(t, host, Message{Type: "create", Internet: true, Name: "Host", Room: "Friends", Mode: 1, Level: 2, Slot: 1})
	wait := readInternet(t, host, "connecting")
	probe := f.challenge(t)
	probe.request(t, "GET", probe.path+"api/rooms", 404)
	probe.request(t, "HEAD", probe.path, 404)
	// A second simultaneous invitation must not spawn a new helper.
	sendMsg(t, other, Message{Type: "create", Internet: true, Name: "Second", Room: "Other"})
	readMsg(t, other, "error")
	f.h.mu.Lock()
	owner := f.h.rooms[wait.Room.ID].members[0]
	f.h.mu.Unlock()
	f.h.handle(owner, Message{Type: "start"}) // Synchronous barrier before allowing verification.
	close(f.allow)
	ready := readInternet(t, host, "ready")
	if ready.Room.ID != wait.Room.ID || ready.Room.Phase != "waiting" || ready.Link.URL != internetOrigin+probe.path+"#room="+wait.Room.ID {
		t.Fatalf("bad invitation status: %+v", ready)
	}
	if rooms := listRooms(t, f.srv, false); len(rooms) != 1 || rooms[0] != lanRoom {
		t.Fatal("internet room appeared on the LAN")
	}
	joinRoom(t, other, ready.Room, "LANuser")
	readMsg(t, other, "error")

	probe.request(t, "HEAD", probe.path, 200)
	probe.request(t, "POST", probe.path+"api/rooms", 404)
	for _, path := range []string{"/", "/api/rooms", "/play", "/i/other/api/rooms", probe.path + "check", probe.path + "Blockline.html", probe.path + "Blockline-Source.zip"} {
		probe.request(t, "GET", path, 404)
	}
	res := probe.request(t, "GET", probe.path+"api/rooms", 200)
	var listing struct {
		Rooms                                 []Listing
		Addresses                             []string
		CanHost, CanInvite, Internet, Preview bool
	}
	if err := json.NewDecoder(res.Body).Decode(&listing); err != nil {
		t.Fatal(err)
	}
	if !listing.Internet || listing.CanHost || listing.CanInvite || listing.Preview || len(listing.Addresses) != 0 || len(listing.Rooms) != 1 || listing.Rooms[0] != ready.Room {
		t.Fatalf("guest listing exposes wrong scope: %+v", listing)
	}
	if c, e := internetDial(context.Background(), probe.addr, probe.path+"play", f.srv.URL); e == nil {
		c.Close()
		t.Fatal("wrong origin accepted")
	}
	guest, err := internetDial(context.Background(), probe.addr, probe.path+"play", internetOrigin)
	if err != nil {
		t.Fatal(err)
	}
	defer guest.Close()
	for _, msg := range []Message{
		{Type: "create", Name: "Guest", Room: "Fake"},
		{Type: "create", Name: "Guest", Room: "Fake", Internet: true},
		{Type: "join", Name: "Guest", ID: lanRoom.ID},
	} {
		sendMsg(t, guest, msg)
		readMsg(t, guest, "error")
	}
	joinRoom(t, guest, ready.Room, "Visitor")
	guest.SetReadDeadline(time.Now().Add(3 * time.Second))
	var joined internetRoom
	if err := guest.ReadJSON(&joined); err != nil {
		t.Fatal(err)
	}
	if joined.Type != "room" || !joined.Internet || joined.Link != nil || joined.Self != 5 || joined.Room.Count != 2 {
		t.Fatalf("incorrect guest role: %+v", joined)
	}
	readInternet(t, host, "ready")
	both := func(phase string) {
		t.Helper()
		if p := readInternet(t, host, "ready"); p.Room.Phase != phase || p.Round != 1 {
			t.Fatalf("host expected %s, got %+v", phase, p)
		}
		checkRoom(t, guest, phase, 1, 2)
	}
	sendMsg(t, host, Message{Type: "start"})
	both("loading")
	sendMsg(t, host, Message{Type: "loaded", Round: 1})
	both("loading")
	sendMsg(t, guest, Message{Type: "loaded", Round: 1})
	both("playing")
	input := json.RawMessage(`{"seq":3,"forward":1}`)
	sendMsg(t, guest, Message{Type: "input", Round: 1, Data: input})
	if p := readMsg(t, host, "input"); p.ID != joined.Self || string(p.Data) != string(input) {
		t.Fatal("guest input was lost")
	}
	state := json.RawMessage(`{"time":2.5,"score":[1,2]}`)
	sendMsg(t, host, Message{Type: "state", Round: 1, Data: state})
	if p := readMsg(t, guest, "state"); string(p.Data) != string(state) {
		t.Fatal("host snapshot was lost")
	}
	sendMsg(t, host, Message{Type: "finish", Round: 1, Data: state})
	readMsg(t, guest, "finish")
	both("results")
	// Invitations retain their scope and role across an automatic rematch.
	sendMsg(t, guest, Message{Type: "vote", Round: 1, Map: 2, Mode: 0})
	if v := readInternet(t, host, "ready").Vote; v == nil || v.Total != 2 || v.Ready != 1 || v.Map != -1 || v.Maps[2] != 1 {
		t.Fatalf("incorrect vote on invitation host %+v", v)
	}
	if v := checkRoom(t, guest, "results", 1, 2).Vote; v.Map != 2 || v.Mode != 0 {
		t.Fatalf("incorrect vote on invited guest %+v", v)
	}
	sendMsg(t, host, Message{Type: "vote", Round: 1, Map: 2, Mode: 0})
	next := readInternet(t, host, "ready")
	if next.Round != 2 || next.Room.Phase != "loading" || next.Room.Map != 2 || next.Room.Mode != 0 || next.Link.URL != ready.Link.URL {
		t.Fatalf("invitation changed on rematch %+v", next)
	}
	if err := guest.ReadJSON(&joined); err != nil || joined.Room != next.Room || joined.Round != 2 || !joined.Internet || joined.Link != nil {
		t.Fatalf("incorrect guest rematch %+v (%v)", joined, err)
	}
	host.Close()
	f.waitForStop(t)
	if c, e := net.DialTimeout("tcp", probe.addr, time.Second); e == nil {
		c.Close()
		t.Fatal("guest listener survived host disconnect")
	}
	guest.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		var p testPacket
		err := guest.ReadJSON(&p)
		if err != nil {
			if netErr, ok := err.(net.Error); ok && netErr.Timeout() {
				t.Fatal("guest socket still open")
			}
			break
		}
		if p.Type != "closed" {
			t.Fatalf("unexpected post-close message %+v", p)
		}
	}
}

func TestInternetRetry(t *testing.T) {
	f := newInternetFixture(t, true)
	host := testClient(t, f.srv, false)
	sendMsg(t, host, Message{Type: "create", Internet: true, Name: "Host", Room: "Friends"})
	readInternet(t, host, "connecting")
	failed := readInternet(t, host, "failed")
	if failed.Link.Message == "" {
		t.Fatal("no explanation for initialization failure")
	}
	sendMsg(t, host, Message{Type: "start"})
	f.h.mu.Lock()
	s := f.h.rooms[failed.Room.ID].share
	f.h.mu.Unlock()
	sendMsg(t, host, Message{Type: "retry"})
	retry := readInternet(t, host, "connecting")
	probe := f.challenge(t)
	if probe.path == s.path || retry.Room.ID != failed.Room.ID {
		t.Fatal("retry must retain room and rotate invitation")
	}
	close(f.allow)
	if p := readInternet(t, host, "ready"); p.Link.URL != internetOrigin+probe.path+"#room="+retry.Room.ID {
		t.Fatal("retry did not return the new link")
	}
	sendMsg(t, host, Message{Type: "leave"})
	f.waitForStop(t)
}

func TestInternetHostOnly(t *testing.T) {
	for _, tc := range []struct {
		name                      string
		preview, guest, canInvite bool
	}{
		{"host app", false, false, true},
		{"LAN guest", false, true, false},
		{"owner preview", true, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := &Hub{rooms: map[string]*room{}, preview: tc.preview}
			req := httptest.NewRequest("GET", "http://127.0.0.1:7377/api/rooms", nil)
			req.RemoteAddr = "127.0.0.1:4567"
			if tc.guest {
				req.RemoteAddr = "192.168.10.2:4567"
				req.Host = "192.168.10.1:7377"
			}
			w := httptest.NewRecorder()
			h.serve(w, req)
			var status struct{ CanInvite bool }
			if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &status) != nil || status.CanInvite != tc.canInvite {
				t.Fatalf("unexpected invite permissions %d %+v", w.Code, status)
			}
			if tc.canInvite {
				return
			}
			h.relay = func(ctx context.Context, addr string, out chan<- string) error { return missingHelper }
			p := &peer{local: h.local(req), loopback: onHost(req), queue: make(chan []byte, 8)}
			h.handle(p, Message{Type: "create", Internet: true, Name: "Host", Room: "Friends"})
			if len(h.rooms) != 0 || len(p.queue) != 1 || !strings.Contains(string(<-p.queue), `"type":"error"`) {
				t.Fatal("Internet hosting must require a local app")
			}
		})
	}
}

// A name printed by a relay is not evidence that DNS has propagated. Neither
// a copied link nor an unsolicited guest can override a failed proof.
func TestInternetNoUnverifiedLink(t *testing.T) {
	f := newInternetFixture(t, false)
	f.h.verifyWait = 110 * time.Millisecond
	host := testClient(t, f.srv, false)
	sendMsg(t, host, Message{Type: "create", Room: "Friends", Name: "Host", Internet: true})
	first := readInternet(t, host, "connecting")
	probe := f.challenge(t)
	probe.request(t, "GET", probe.path+"api/rooms", 404)
	sendMsg(t, host, Message{Type: "start"})
	retry := readInternet(t, host, "retrying")
	if first.Room.ID != retry.Room.ID || retry.Room.Phase != "waiting" {
		t.Fatal("room changed during verification")
	}
	second := f.challenge(t)
	if probe.path == second.path {
		t.Fatal("the failed capability was reused")
	}
	f.h.mu.Lock()
	http2 := f.h.rooms[retry.Room.ID].share.http2
	f.h.mu.Unlock()
	if !http2 || !strings.Contains(strings.Join(connectorArgs("game.yml", second.addr, http2), " "), "--protocol http2") {
		t.Fatal("retry did not switch transport")
	}
	second.request(t, "GET", probe.path+"api/rooms", 404)
	second.request(t, "GET", second.path+"api/rooms", 404)
	close(f.allow)
	confirmed := readInternet(t, host, "ready")
	if confirmed.Link.URL != internetOrigin+second.path+"#room="+first.Room.ID {
		t.Fatal("obsolete link restored")
	}
	sendMsg(t, host, Message{Type: "leave"})
	f.waitForStop(t)
}

func TestInternetFailedDNS(t *testing.T) {
	h := &Hub{rooms: map[string]*room{}, verifyWait: 30 * time.Millisecond}
	h.relay = func(ctx context.Context, addr string, out chan<- string) error {
		out <- internetOrigin
		<-ctx.Done()
		return ctx.Err()
	}
	h.verify = func(context.Context, string, string, string) error { return errInviteDNS }
	srv := httptest.NewServer(http.HandlerFunc(h.serve))
	defer srv.Close()
	host := testClient(t, srv, false)
	sendMsg(t, host, Message{Type: "create", Room: "Friends", Name: "Host", Internet: true})
	readInternet(t, host, "connecting")
	readInternet(t, host, "retrying")
	failed := readInternet(t, host, "failed")
	if !strings.Contains(failed.Link.Message, "DNS") {
		t.Fatal("missing DNS troubleshooting")
	}
	sendMsg(t, host, Message{Type: "leave"})
	h.tasks.Wait()
}

func TestInternetReplaceReadyLink(t *testing.T) {
	f := newInternetFixture(t, false)
	host := testClient(t, f.srv, false)
	sendMsg(t, host, Message{Type: "create", Room: "Friends", Name: "Host", Internet: true})
	readInternet(t, host, "connecting")
	first := f.challenge(t)
	close(f.allow)
	prev := readInternet(t, host, "ready")
	sendMsg(t, host, Message{Type: "retry"})
	readInternet(t, host, "connecting")
	second := f.challenge(t)
	next := readInternet(t, host, "ready")
	if first.path == second.path || prev.Link.URL == next.Link.URL || next.Room.ID != prev.Room.ID {
		t.Fatal("New link must rotate URL and retain lobby")
	}
	second.request(t, "GET", first.path+"api/rooms", 404)
	guest, err := internetDial(context.Background(), second.addr, second.path+"play", internetOrigin)
	if err != nil {
		t.Fatal(err)
	}
	defer guest.Close()
	joinRoom(t, guest, next.Room, "Guest")
	checkRoom(t, guest, "waiting", 0, 2)
	both := readInternet(t, host, "ready")
	sendMsg(t, host, Message{Type: "retry"})
	sendMsg(t, host, Message{Type: "start"})
	loading := readInternet(t, host, "ready")
	if loading.Link.URL != both.Link.URL || loading.Room.Phase != "loading" {
		t.Fatal("a connected guest must prevent invite rotation")
	}
	checkRoom(t, guest, "loading", 1, 2)
	sendMsg(t, host, Message{Type: "leave"})
	f.waitForStop(t)
}

func TestInternetNoURL(t *testing.T) {
	for _, origin := range []string{"", "https://api.trycloudflare.com", "https://invalid.example", "https://valid.trycloudflare.com.invalid"} {
		f := newInternetFixture(t, false)
		f.h.issueWait = 25 * time.Millisecond
		f.h.relay = func(ctx context.Context, addr string, out chan<- string) error {
			if origin != "" {
				out <- origin
			}
			<-ctx.Done()
			return ctx.Err()
		}
		host := testClient(t, f.srv, false)
		sendMsg(t, host, Message{Type: "create", Room: "Friends", Name: "Host", Internet: true})
		readInternet(t, host, "connecting")
		if origin == "" {
			readInternet(t, host, "retrying")
		}
		failed := readInternet(t, host, "failed")
		if failed.Link.URL != "" || failed.Link.Message == "" {
			t.Fatal("missing or invalid URL must not be offered")
		}
		if origin == "" && !strings.Contains(failed.Link.Message, "did not issue") {
			t.Fatal("incorrect failure reason")
		}
		sendMsg(t, host, Message{Type: "leave"})
		f.waitForStop(t)
	}
}
