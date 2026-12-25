package main

// These tests talk to a loopback-only server. No UDP discovery, GUI, or
// network interfaces are needed. /guest/ models a request from a LAN peer.
import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

type testPacket struct {
	Type         string
	Message      string
	Room         Listing
	Vote         *voteStatus
	Roster       []Player
	DisabledBots *int
	Self         int
	Round        int
	ID           int
	Data         json.RawMessage
}

func testHost(t *testing.T) *httptest.Server {
	h := &Hub{rooms: map[string]*room{}, addresses: []string{"http://192.168.10.2:7377"}}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/guest/") {
			r.RemoteAddr = "192.168.10.3:49000"
			r.URL.Path = strings.TrimPrefix(r.URL.Path, "/guest")
		}
		h.serve(w, r)
	}))
	t.Cleanup(srv.Close)
	return srv
}
func testClient(t *testing.T, s *httptest.Server, guest bool) *websocket.Conn {
	t.Helper()
	endpoint := "/play"
	if guest {
		endpoint = "/guest/play"
	}
	c, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(s.URL, "http")+endpoint, http.Header{"Origin": []string{s.URL}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c
}
func sendMsg(t *testing.T, c *websocket.Conn, m Message) {
	t.Helper()
	c.SetWriteDeadline(time.Now().Add(4 * time.Second))
	if err := c.WriteJSON(m); err != nil {
		t.Fatal(err)
	}
}
func readMsg(t *testing.T, c *websocket.Conn, kind string) testPacket {
	t.Helper()
	c.SetReadDeadline(time.Now().Add(4 * time.Second))
	var packet testPacket
	if err := c.ReadJSON(&packet); err != nil {
		t.Fatal(err)
	}
	if packet.Type != kind {
		t.Fatalf("expected %s, received %+v", kind, packet)
	}
	return packet
}
func checkRoom(t *testing.T, c *websocket.Conn, phase string, round, n int) testPacket {
	t.Helper()
	p := readMsg(t, c, "room")
	if p.Room.Phase != phase || p.Round != round || p.Room.Count != n || len(p.Roster) != n {
		t.Fatalf("expected %s round %d with %d people, received %+v", phase, round, n, p)
	}
	if phase == "results" {
		if p.Vote == nil || p.Vote.Total != n || p.Vote.Remaining < 0 || p.Vote.Remaining > 60000 {
			t.Fatalf("incorrect vote metadata %+v", p.Vote)
		}
	} else if p.Vote != nil {
		t.Fatal("vote visible outside the results screen")
	}
	return p
}
func listRooms(t *testing.T, s *httptest.Server, guest bool) []Listing {
	t.Helper()
	prefix := ""
	if guest {
		prefix = "/guest"
	}
	res, err := s.Client().Get(s.URL + prefix + "/api/rooms")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var info struct {
		Rooms     []Listing
		Addresses []string
		CanHost   bool
	}
	if err = json.NewDecoder(res.Body).Decode(&info); err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != http.StatusOK || info.CanHost == guest || (!guest && len(info.Addresses) == 0) || (guest && len(info.Addresses) != 0) {
		t.Fatalf("incorrect finder metadata %+v", info)
	}
	return info.Rooms
}
func createRoom(t *testing.T, c *websocket.Conn, name string) Listing {
	t.Helper()
	sendMsg(t, c, Message{Type: "create", Name: "Host", Room: name, Mode: 1, Level: 2, Slot: 1})
	p := checkRoom(t, c, "waiting", 0, 1)
	if p.Self != 0 || p.Room.Mode != 1 || p.Room.Level != 2 || p.Room.Name != name || p.Room.Host != "Host" || len(p.Room.ID) != 12 {
		t.Fatalf("incorrect listing %+v", p)
	}
	return p.Room
}
func joinRoom(t *testing.T, c *websocket.Conn, r Listing, name string) {
	t.Helper()
	sendMsg(t, c, Message{Type: "join", ID: r.ID, Name: name, Slot: 2})
}
func TestLobbyTeamsAndBots(t *testing.T) {
	s := testHost(t)
	host, guest := testClient(t, s, false), testClient(t, s, true)
	room := createRoom(t, host, "Duel")
	alpha, bravo, all := 0, 1, 1023
	check := func(c *websocket.Conn, self, disabled int, seats ...int) {
		t.Helper()
		p := checkRoom(t, c, "waiting", 0, len(seats))
		if p.Self != self || p.DisabledBots == nil || *p.DisabledBots != disabled {
			t.Fatalf("wrong player ID or bot settings %+v", p)
		}
		for i, seat := range seats {
			if p.Roster[i].ID != idOrder[i] || p.Roster[i].Seat == nil || *p.Roster[i].Seat != seat {
				t.Fatalf("expected seat %d for player %d, received %+v", seat, idOrder[i], p.Roster[i])
			}
		}
	}
	// Malformed requests and updates for a different round must be ignored.
	for _, invalid := range []int{-1, 1024} {
		sendMsg(t, host, Message{Type: "bots", DisabledBots: &invalid})
		sendMsg(t, host, Message{Type: "team", Team: &invalid})
	}
	sendMsg(t, host, Message{Type: "team", Team: &bravo, Round: 1})
	sendMsg(t, host, Message{Type: "bots", DisabledBots: &all})
	check(host, 0, all, 0)
	sendMsg(t, host, Message{Type: "bots"})
	sendMsg(t, host, Message{Type: "team", Team: &bravo})
	check(host, 0, all, 5)

	// The guest gets Alpha's first seat, not the host's privileges.
	joinRoom(t, guest, room, "Guest")
	check(host, 0, all, 5, 0)
	check(guest, 5, all, 5, 0)
	sendMsg(t, guest, Message{Type: "bots", DisabledBots: &alpha})
	sendMsg(t, guest, Message{Type: "start"})
	sendMsg(t, guest, Message{Type: "team", Team: &bravo})
	check(host, 0, all, 5, 6)
	check(guest, 5, all, 5, 6)
	sendMsg(t, guest, Message{Type: "team"})
	sendMsg(t, guest, Message{Type: "leave"})
	check(host, 0, all, 5)

	// Re-enable a single bot, then verify the settings lock at start.
	partial := all &^ (1 << 6)
	sendMsg(t, host, Message{Type: "bots", DisabledBots: &partial})
	check(host, 0, partial, 5)
	sendMsg(t, host, Message{Type: "start"})
	checkRoom(t, host, "loading", 1, 1)
	sendMsg(t, host, Message{Type: "team", Team: &alpha, Round: 1})
	sendMsg(t, host, Message{Type: "bots", DisabledBots: &all, Round: 1})
	sendMsg(t, host, Message{Type: "loaded", Round: 1})
	p := checkRoom(t, host, "playing", 1, 1)
	if p.DisabledBots == nil || *p.DisabledBots != partial || p.Roster[0].position() != 5 {
		t.Fatal("team or bot settings changed after start")
	}
}

func TestLoadoutRoster(t *testing.T) {
	s := testHost(t)
	host, guest := testClient(t, s, false), testClient(t, s, true)
	sendMsg(t, host, Message{Type: "create", Name: "Host", Room: "Gear", Slot: 3, Secondary: 6})
	r := checkRoom(t, host, "waiting", 0, 1)
	if r.Roster[0].Slot != 3 || r.Roster[0].Secondary != 6 {
		t.Fatal("host choices lost")
	}
	joinRoom(t, guest, r.Room, "Guest")
	checkRoom(t, host, "waiting", 0, 2)
	g := checkRoom(t, guest, "waiting", 0, 2)
	if g.Roster[1].Secondary != 4 {
		t.Fatal("missing secondary lost default")
	}
	sendMsg(t, host, Message{Type: "loadout", Slot: 1, Secondary: 5})
	sendMsg(t, host, Message{Type: "loadout", Slot: 3, Secondary: 7})
	sendMsg(t, host, Message{Type: "start"})
	for _, c := range []*websocket.Conn{host, guest} {
		start := checkRoom(t, c, "loading", 1, 2)
		if start.Roster[0].Slot != 1 || start.Roster[0].Secondary != 5 || start.Roster[1].Slot != 2 || start.Roster[1].Secondary != 4 {
			t.Fatalf("bad loadout roster %+v", start.Roster)
		}
	}
}
func TestEliteBotLevel(t *testing.T) {
	s := testHost(t)
	host, guest := testClient(t, s, false), testClient(t, s, true)
	for _, level := range []int{-1, 4} {
		sendMsg(t, host, Message{Type: "create", Name: "Host", Room: "Pier", Level: level})
		readMsg(t, host, "error")
	}
	sendMsg(t, host, Message{Type: "create", Name: "Host", Room: "Pier", Level: 3})
	r := checkRoom(t, host, "waiting", 0, 1).Room
	if rooms := listRooms(t, s, true); r.Level != 3 || len(rooms) != 1 || rooms[0] != r {
		t.Fatalf("incorrect Elite lobby listing %+v", rooms)
	}
	joinRoom(t, guest, r, "Guest")
	checkRoom(t, guest, "waiting", 0, 2)
	checkRoom(t, host, "waiting", 0, 2)
	sendMsg(t, host, Message{Type: "start"})
	for _, c := range []*websocket.Conn{host, guest} {
		if checkRoom(t, c, "loading", 1, 2).Room.Level != 3 {
			t.Fatal("bot difficulty changed on start")
		}
	}
}
func TestFinderLifecycle(t *testing.T) {
	s := testHost(t)
	host, guest, other := testClient(t, s, false), testClient(t, s, true), testClient(t, s, false)
	if len(listRooms(t, s, false)) != 0 {
		t.Fatal("unexpected rooms before host starts")
	}
	r := createRoom(t, host, "Pier 7")
	if rooms := listRooms(t, s, true); len(rooms) != 1 || rooms[0] != r {
		t.Fatalf("finder did not list created lobby: %+v", rooms)
	}
	// A second host gets an independent room. Duplicate lobby and player
	// names are refused regardless of case, without poisoning the connection.
	sendMsg(t, other, Message{Type: "create", Name: "Other", Room: "pIER 7"})
	readMsg(t, other, "error")
	second := createRoom(t, other, "Dock")
	if second.ID == r.ID || len(listRooms(t, s, false)) != 2 {
		t.Fatal("rooms not independent")
	}
	for _, bad := range []Message{
		{Type: "create", Name: "Rival", Room: "Rival"},
		{Type: "join", Name: "Guest", ID: "not-a-lobby"},
		{Type: "join", Name: "hOsT", ID: r.ID},
		{Type: "join", Name: " ", ID: r.ID},
		{Type: "join", Name: "Bob", Slot: 4, ID: r.ID},
		{Type: "join", Name: "Bob", Slot: 2, Secondary: 3, ID: r.ID},
		{Type: "join", Name: "Bob", Slot: 0, Secondary: 7, ID: r.ID},
	} {
		sendMsg(t, guest, bad)
		readMsg(t, guest, "error")
	}
	joinRoom(t, guest, r, "Guest")
	p := checkRoom(t, guest, "waiting", 0, 2)
	if p.Self != 5 || p.Roster[1].Name != "Guest" || p.Roster[1].Slot != 2 {
		t.Fatalf("wrong guest seat %+v", p)
	}
	checkRoom(t, host, "waiting", 0, 2)
	sendMsg(t, guest, Message{Type: "start"})
	sendMsg(t, guest, Message{Type: "leave"})
	checkRoom(t, host, "waiting", 0, 1)
	joinRoom(t, guest, r, "Guest")
	checkRoom(t, guest, "waiting", 0, 2)
	checkRoom(t, host, "waiting", 0, 2)
	host.Close()
	readMsg(t, guest, "closed")
	if rooms := listRooms(t, s, true); len(rooms) != 1 || rooms[0].ID != second.ID {
		t.Fatalf("unexpected rooms after host disconnect %+v", rooms)
	}
	joinRoom(t, guest, second, "Guest")
	checkRoom(t, guest, "waiting", 0, 2)
	sendMsg(t, other, Message{Type: "leave"})
	readMsg(t, guest, "closed")
	if len(listRooms(t, s, true)) != 0 {
		t.Fatal("closed room still discoverable")
	}
}
func TestMatchProtocol(t *testing.T) {
	s := testHost(t)
	host, g, late := testClient(t, s, false), testClient(t, s, true), testClient(t, s, true)
	r := createRoom(t, host, "Championship")
	joinRoom(t, g, r, "Orange")
	joinRoomMsg := checkRoom(t, g, "waiting", 0, 2)
	both := func(phase string, round int) {
		t.Helper()
		for _, c := range []*websocket.Conn{host, g} {
			checkRoom(t, c, phase, round, 2)
		}
	}
	checkRoom(t, host, "waiting", 0, 2)
	sendMsg(t, host, Message{Type: "start"})
	both("loading", 1)
	sendMsg(t, host, Message{Type: "loaded", Round: 1})
	both("loading", 1)
	joinRoom(t, late, r, "Extra")
	readMsg(t, late, "error")
	sendMsg(t, g, Message{Type: "loaded", Round: 1})
	both("playing", 1)
	if rooms := listRooms(t, s, false); len(rooms) != 1 || rooms[0].Phase != "playing" {
		t.Fatalf("wrong phase: %+v", rooms)
	}
	joinRoom(t, late, r, "Extra")
	readMsg(t, late, "error")
	payload := json.RawMessage(`{"move":[1,2],"actions":3}`)
	// These are all ignored. A valid input establishes a barrier on the
	// guest stream, and the next valid state does the same on the host stream.
	for _, msg := range []Message{
		{Type: "state", Round: 1, Data: payload},
		{Type: "finish", Round: 1, Data: payload},
		{Type: "loadout", Round: 1, Slot: 3, Secondary: 6},
		{Type: "input", Round: 0, Data: payload},
		{Type: "input", Round: 1, Data: json.RawMessage(`"` + strings.Repeat("x", 2200) + `"`)},
	} {
		sendMsg(t, g, msg)
	}
	sendMsg(t, g, Message{Type: "input", Round: 1, Data: payload})
	packet := readMsg(t, host, "input")
	if packet.ID != joinRoomMsg.Self || packet.Round != 1 || string(packet.Data) != string(payload) {
		t.Fatalf("bad input relay: %+v", packet)
	}
	state := json.RawMessage(`{"score":[4,5],"tick":120}`)
	sendMsg(t, host, Message{Type: "state", Round: 0, Data: payload})
	sendMsg(t, host, Message{Type: "state", Round: 1, Data: state})
	packet = readMsg(t, g, "state")
	if packet.Round != 1 || string(packet.Data) != string(state) {
		t.Fatalf("bad state relay: %+v", packet)
	}
	sendMsg(t, host, Message{Type: "finish", Round: 1, Data: state})
	if p := readMsg(t, g, "finish"); string(p.Data) != string(state) {
		t.Fatal("last snapshot lost")
	}
	for _, c := range []*websocket.Conn{host, g} {
		p := checkRoom(t, c, "results", 1, 2)
		if p.Roster[1].Slot != 2 || p.Roster[1].Secondary != 4 {
			t.Fatal("in-round message bypassed simulation loadout rules")
		}
		if p.Vote.Ready != 0 || p.Vote.Map != -1 || p.Vote.Mode != -1 || p.Vote.Remaining < 50000 {
			t.Fatalf("incorrect initial vote %+v", p.Vote)
		}
	}
	// Malformed ballots must never silently become votes for map or mode 0.
	for _, raw := range []string{
		`{"type":"vote","round":1,"map":2}`,
		`{"type":"vote","round":1,"mode":1}`,
		`{"type":"vote","round":1,"map":null,"mode":1}`,
		`{"type":"vote","round":1,"map":3,"mode":null}`,
		`{"type":"vote","round":1,"map":"3","mode":1}`,
		`{"type":"vote","round":1,"map":1.5,"mode":0}`,
	} {
		if err := host.WriteMessage(websocket.TextMessage, []byte(raw)); err != nil {
			t.Fatal(err)
		}
	}
	for _, bad := range []Message{
		{Type: "vote", Round: 0, Map: 2, Mode: 1},
		{Type: "vote", Round: 1, Map: mapCount, Mode: 0},
		{Type: "vote", Round: 1, Map: 0, Mode: 2},
		{Type: "vote", Round: 1, Map: -2, Mode: 1},
		{Type: "vote", Round: 1, Map: 0, Mode: -2},
		{Type: "start", Round: 1},
		{Type: "reset", Round: 1},
	} {
		sendMsg(t, host, bad)
	}
	sendMsg(t, host, Message{Type: "loadout", Round: 1, Slot: 3, Secondary: 6})
	sendMsg(t, host, Message{Type: "vote", Round: 1, Map: 1, Mode: -1})
	for _, c := range []*websocket.Conn{host, g} {
		v := checkRoom(t, c, "results", 1, 2).Vote
		if v.Ready != 0 || v.Maps != [mapCount]int{0, 1, 0, 0} || v.Modes != [2]int{} || v.Mode != -1 || (c == host && v.Map != 1) || (c == g && v.Map != -1) {
			t.Fatalf("incorrect partial vote %+v", v)
		}
	}
	// A repeated message is a no-op. A changed ballot replaces the old one.
	sendMsg(t, host, Message{Type: "vote", Round: 1, Map: 1, Mode: -1})
	sendMsg(t, host, Message{Type: "vote", Round: 1, Map: 3, Mode: 0})
	for _, c := range []*websocket.Conn{host, g} {
		v := checkRoom(t, c, "results", 1, 2).Vote
		if v.Ready != 1 || v.Maps != [mapCount]int{0, 0, 0, 1} || v.Modes != [2]int{1, 0} {
			t.Fatalf("incorrect revised vote %+v", v)
		}
	}
	sendMsg(t, g, Message{Type: "vote", Round: 1, Map: 3, Mode: 0})
	for _, c := range []*websocket.Conn{host, g} {
		p := checkRoom(t, c, "loading", 2, 2)
		if p.Room.Map != 3 || p.Room.Mode != 0 || p.Room.Level != r.Level || p.Roster[0].Loaded || p.Roster[1].Loaded {
			t.Fatalf("rematch settings failed %+v", p)
		}
		if p.Roster[0].Slot != 3 || p.Roster[0].Secondary != 6 {
			t.Fatal("new loadout lost across rematch")
		}
	}
	sendMsg(t, host, Message{Type: "loaded", Round: 2})
	both("loading", 2)
	g.Close()
	checkRoom(t, host, "playing", 2, 1)
	sendMsg(t, host, Message{Type: "finish", Round: 2, Data: state})
	fresh := checkRoom(t, host, "results", 2, 1).Vote
	if fresh.Ready != 0 || fresh.Maps != [mapCount]int{} || fresh.Modes != [2]int{} || fresh.Map != -1 || fresh.Mode != -1 {
		t.Fatalf("old votes survived %+v", fresh)
	}
	sendMsg(t, host, Message{Type: "vote", Round: 1, Map: 2, Mode: 0})
	sendMsg(t, host, Message{Type: "vote", Round: 2, Map: 0, Mode: 1})
	if next := checkRoom(t, host, "loading", 3, 1).Room; next.Map != 0 || next.Mode != 1 {
		t.Fatalf("single human ballot failed %+v", next)
	}
}

func TestVoteRoster(t *testing.T) {
	s := testHost(t)
	host, g, other := testClient(t, s, false), testClient(t, s, true), testClient(t, s, true)
	for _, id := range []int{-1, mapCount} {
		sendMsg(t, host, Message{Type: "create", Name: "Host", Room: "Ring", Map: id})
		readMsg(t, host, "error")
	}
	sendMsg(t, host, Message{Type: "create", Name: "Host", Room: "Ring", Map: 3})
	r := checkRoom(t, host, "waiting", 0, 1).Room
	if rooms := listRooms(t, s, true); len(rooms) != 1 || rooms[0] != r || r.Map != 3 {
		t.Fatalf("map missing from finder %+v", rooms)
	}
	joinRoom(t, g, r, "One")
	checkRoom(t, g, "waiting", 0, 2)
	checkRoom(t, host, "waiting", 0, 2)
	joinRoom(t, other, r, "Two")
	all := []*websocket.Conn{host, g, other}
	everyone := func(phase string, round int) {
		t.Helper()
		for _, c := range all {
			checkRoom(t, c, phase, round, len(all))
		}
	}
	everyone("waiting", 0)
	sendMsg(t, host, Message{Type: "start"})
	for _, c := range all {
		everyone("loading", 1)
		sendMsg(t, c, Message{Type: "loaded", Round: 1})
	}
	everyone("playing", 1)
	sendMsg(t, host, Message{Type: "finish", Round: 1, Data: json.RawMessage(`{}`)})
	for _, c := range all[1:] {
		readMsg(t, c, "finish")
	}
	everyone("results", 1)
	sendMsg(t, other, Message{Type: "vote", Round: 1, Map: 1, Mode: 1})
	everyone("results", 1)
	sendMsg(t, host, Message{Type: "vote", Round: 1, Map: 2, Mode: 0})
	everyone("results", 1)
	other.Close()
	for _, c := range all[:2] {
		v := checkRoom(t, c, "results", 1, 2).Vote
		if v.Ready != 1 || v.Maps != [mapCount]int{0, 0, 1, 0} || v.Modes != [2]int{1, 0} {
			t.Fatalf("departed ballot survived %+v", v)
		}
	}
	// The only remaining abstainer leaves, so start without another vote.
	g.Close()
	if next := checkRoom(t, host, "loading", 2, 1).Room; next.Map != 2 || next.Mode != 0 {
		t.Fatalf("wrong result after departure %+v", next)
	}
}

func TestVoteDeadline(t *testing.T) {
	if voteWindow != time.Minute {
		t.Fatal("the voting window must last one minute")
	}
	for _, tc := range []struct {
		name              string
		votes             []ballot
		wantMap, wantMode int
	}{
		{"empty", nil, 0, 1},
		{"map only", []ballot{{2, -1}}, 2, 1},
		{"mode only", []ballot{{-1, 0}}, 0, 0},
		{"independent tallies", []ballot{{1, 0}, {2, 1}, {2, -1}, {-1, 0}}, 2, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			// Exercise the real asynchronous callback on a shortened clock.
			// No network traffic or browser clock is needed to advance the room.
			r := &room{Listing: Listing{ID: "test", Map: mapCount - 1, Mode: 1}, round: 1}
			h := &Hub{rooms: map[string]*room{r.ID: r}}
			for i := 0; i <= len(tc.votes); i++ {
				r.members[i] = &peer{Player: Player{ID: i, Loaded: true}, room: r, queue: make(chan []byte, 4)}
			}
			h.mu.Lock()
			h.beginVote(r, 25*time.Millisecond)
			copy(r.ballots[:], tc.votes)
			h.mu.Unlock()
			host := r.members[0]
			<-host.queue // initial results
			select {
			case packet := <-host.queue:
				var msg testPacket
				if err := json.Unmarshal(packet, &msg); err != nil || msg.Room.Phase != "loading" || msg.Round != 2 || msg.Room.Map != tc.wantMap || msg.Room.Mode != tc.wantMode {
					t.Fatalf("incorrect timeout result %s", packet)
				}
			case <-time.After(2 * time.Second):
				t.Fatal("timer failed to launch next round")
			}
		})
	}
}

func TestVoteCutoffAndTies(t *testing.T) {
	for i := 0; i < 100; i++ {
		if pick := winningChoice([]int{1, 3, 3, 0}, 3); pick != 1 && pick != 2 {
			t.Fatal("tie resolved to a nonleader", pick)
		}
	}
	r := &room{Listing: Listing{ID: "test", Map: 1, Mode: 0, Phase: "results"}, round: 5, deadline: time.Now().Add(-time.Second)}
	h := &Hub{rooms: map[string]*room{r.ID: r}}
	host := &peer{room: r, queue: make(chan []byte, 2)}
	r.members[0] = host
	r.ballots[0] = ballot{Map: -1, Mode: -1}
	h.handle(host, Message{Type: "vote", Round: 5, Map: 3, Mode: 1})
	if r.Phase != "loading" || r.Map != 2 || r.Mode != 0 || r.round != 6 {
		t.Fatalf("late vote changed result %+v", r.Listing)
	}
}
func TestConcurrentCapacity(t *testing.T) {
	s := testHost(t)
	host := testClient(t, s, false)
	r := createRoom(t, host, "Packed")
	const n = 14
	start := make(chan struct{})
	type outcome struct {
		client *websocket.Conn
		p      testPacket
		err    error
	}
	ready := make(chan outcome, n)
	for i := 0; i < n; i++ {
		c := testClient(t, s, true)
		go func(i int, c *websocket.Conn) {
			<-start
			out := outcome{client: c}
			c.SetReadDeadline(time.Now().Add(5 * time.Second))
			out.err = c.WriteJSON(Message{Type: "join", ID: r.ID, Name: fmt.Sprintf("User%d", i)})
			if out.err == nil {
				out.err = c.ReadJSON(&out.p)
			}
			ready <- out
		}(i, c)
	}
	close(start)
	seats := make(map[int]*websocket.Conn)
	var spare *websocket.Conn
	for i := 0; i < n; i++ {
		o := <-ready
		if o.err != nil {
			t.Fatal(o.err)
		}
		switch o.p.Type {
		case "room":
			id := o.p.Self
			if id < 1 || id > 9 || seats[id] != nil {
				t.Fatalf("incorrect or duplicate seat %d", id)
			}
			seats[id] = o.client
		case "error":
			if !strings.Contains(o.p.Message, "full") {
				t.Fatal(o.p.Message)
			}
			spare = o.client
		default:
			t.Fatalf("unexpected response %+v", o.p)
		}
	}
	if len(seats) != 9 || spare == nil {
		t.Fatalf("accepted %d extra players, expected 9", len(seats))
	}
	for i := 2; i <= 10; i++ {
		checkRoom(t, host, "waiting", 0, i)
	}
	if rooms := listRooms(t, s, true); len(rooms) != 1 || rooms[0].Count != 10 {
		t.Fatal("finder did not show full room")
	}
	seats[5].Close()
	checkRoom(t, host, "waiting", 0, 9)
	joinRoom(t, spare, r, "Replacement")
	if p := checkRoom(t, spare, "waiting", 0, 10); p.Self != 5 {
		t.Fatal("vacant seat not reused")
	}
	checkRoom(t, host, "waiting", 0, 10)
	// Switching to a full team must not evict anyone or reshuffle the teams.
	bravo := 1
	sendMsg(t, host, Message{Type: "team", Team: &bravo})
	sendMsg(t, host, Message{Type: "start"})
	if got := checkRoom(t, host, "loading", 1, 10); got.Roster[0].position() != 0 {
		t.Fatal("host moved onto a full team")
	}
	checkRoom(t, spare, "loading", 1, 10)
	for id, c := range seats {
		if id != 5 {
			c.Close()
		}
	}
	for i := 9; i >= 2; i-- {
		checkRoom(t, host, "loading", 1, i)
		checkRoom(t, spare, "loading", 1, i)
	}
	sendMsg(t, host, Message{Type: "loaded", Round: 1})
	checkRoom(t, host, "loading", 1, 2)
	checkRoom(t, spare, "loading", 1, 2)
	sendMsg(t, spare, Message{Type: "loaded", Round: 1})
	checkRoom(t, host, "playing", 1, 2)
	checkRoom(t, spare, "playing", 1, 2)
	spare.Close()
	checkRoom(t, host, "playing", 1, 1)
}
