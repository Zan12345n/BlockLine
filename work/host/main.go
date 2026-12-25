// Blockline host. All state is in memory. The host game runs the match.
package main

import (
	"context"
	"crypto/rand"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	mathrand "math/rand/v2"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/gorilla/websocket"
)

//go:embed index.html
var page []byte

const (
	maxBotLevel = 3 // Casual, Standard, Veteran, Elite
	teamSize    = 5
	seatCount   = 2 * teamSize
	mapCount    = 7
	modeCount   = 2
	voteWindow  = time.Minute
)

type Listing struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Host    string `json:"host"`
	Map     int    `json:"map"`
	Mode    int    `json:"mode"`
	Level   int    `json:"level"`
	Count   int    `json:"count"`
	Phase   string `json:"phase"`
	Address string `json:"address"`
}
type Player struct {
	// ID owns the connection, host privileges and ballot. Only Seat moves.
	ID        int    `json:"id"`
	Seat      *int   `json:"seat,omitempty"`
	Name      string `json:"name"`
	Slot      int    `json:"slot"`
	Secondary int    `json:"secondary"`
	Loaded    bool   `json:"loaded"`
}

func (p Player) position() int {
	if p.Seat == nil { // Rooms on older hosts used IDs as seat numbers.
		return p.ID
	}
	return *p.Seat
}

type peer struct {
	Player
	conn     *websocket.Conn
	queue    chan []byte
	done     chan struct{}
	once     sync.Once
	room     *room
	local    bool
	scope    *share
	loopback bool
}
type room struct {
	Listing
	members      [seatCount]*peer
	disabledBots int // One bit per physical seat, even while occupied by a human.
	round        int
	since        time.Time
	share        *share
	ballots      [seatCount]ballot
	deadline     time.Time
	timer        *time.Timer
}

type ballot struct {
	Map  int `json:"map"`
	Mode int `json:"mode"`
}

type voteStatus struct {
	ballot
	Maps      [mapCount]int  `json:"maps"`
	Modes     [modeCount]int `json:"modes"`
	Ready     int            `json:"ready"`
	Total     int            `json:"total"`
	Remaining int64          `json:"remaining"`
}
type Hub struct {
	mu                    sync.Mutex
	rooms                 map[string]*room
	addresses             []string
	preview               bool
	remote                func() []Listing
	relay                 relayFunc
	verify                checkFunc
	issueWait, verifyWait time.Duration
	tasks                 sync.WaitGroup
	codeSockets           int
}
type Message struct {
	Type         string          `json:"type"`
	Internet     bool            `json:"internet"`
	Direct       bool            `json:"direct,omitempty"`
	ID           string          `json:"id"`
	Name         string          `json:"name"`
	Room         string          `json:"room"`
	Map          int             `json:"map"`
	Mode         int             `json:"mode"`
	Level        int             `json:"level"`
	Slot         int             `json:"slot"`
	Secondary    int             `json:"secondary,omitempty"`
	Team         *int            `json:"team,omitempty"`
	DisabledBots *int            `json:"disabledBots,omitempty"`
	Round        int             `json:"round"`
	Data         json.RawMessage `json:"data"`
}

var idOrder = []int{0, 5, 1, 6, 2, 7, 3, 8, 4, 9}
var callsign = regexp.MustCompile("^[A-Za-z0-9 _-]{1,14}$")
var roomName = regexp.MustCompile("^[A-Za-z0-9 _-]{1,22}$")

func (m Message) validLoadout() bool {
	return m.Slot >= 0 && m.Slot <= 3 && m.Secondary >= 4 && m.Secondary <= 6
}

// Balance new arrivals by human headcount. A requested move never displaces
// another human. Bots and empty spaces are both available to join.
func (r *room) freeSeat(request *int) *int {
	var taken [seatCount]bool
	var count [2]int
	for _, p := range r.members {
		if p != nil {
			seat := p.position()
			taken[seat] = true
			count[seat/teamSize]++
		}
	}
	team := 0
	if request != nil {
		team = *request
	} else if count[0] > count[1] {
		team = 1
	}
	for i := team * teamSize; i < (team+1)*teamSize; i++ {
		if !taken[i] {
			return &i
		}
	}
	return nil
}

func encode(x any) []byte { b, _ := json.Marshal(x); return b }
func (p *peer) stop()     { p.once.Do(func() { close(p.done); p.conn.Close() }) }
func (p *peer) send(b []byte) {
	select {
	case p.queue <- b:
	default:
		p.stop()
	}
}
func (p *peer) problem(s string) { p.send(encode(map[string]any{"type": "error", "message": s})) }
func (p *peer) write() {
	timer := time.NewTicker(5 * time.Second)
	defer timer.Stop()
	defer p.stop()
	for {
		select {
		case <-p.done:
			return
		case b := <-p.queue:
			p.conn.SetWriteDeadline(time.Now().Add(4 * time.Second))
			if p.conn.WriteMessage(websocket.TextMessage, b) != nil {
				return
			}
		case <-timer.C:
			if p.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(3*time.Second)) != nil {
				return
			}
		}
	}
}
func (r *room) notify() {
	var roster []Player
	for _, i := range idOrder {
		if who := r.members[i]; who != nil {
			roster = append(roster, who.Player)
		}
	}
	r.Count = len(roster)
	var status voteStatus
	if r.Phase == "results" {
		status = r.tally()
	}
	for i, p := range r.members {
		if p != nil {
			packet := map[string]any{"type": "room", "self": i, "room": r.Listing, "roster": roster, "round": r.round, "disabledBots": r.disabledBots}
			if r.Phase == "results" {
				status.ballot = r.ballots[i]
				packet["vote"] = status
			}
			if r.share != nil {
				packet["internet"] = true
				if i == 0 {
					packet["link"] = r.share.status
				}
			}
			p.send(encode(packet))
		}
	}
}

// The server owns the clock, so background browser tabs cannot extend voting.
// The callback and all message processing run under the same hub lock.
func (h *Hub) beginVote(r *room, duration time.Duration) {
	r.Phase = "results"
	for i := range r.ballots {
		r.ballots[i] = ballot{Map: -1, Mode: -1}
	}
	r.deadline = time.Now().Add(duration)
	round := r.round
	r.timer = time.AfterFunc(duration, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		if h.rooms[r.ID] == r && r.round == round && r.Phase == "results" {
			r.updateVote()
		}
	})
	r.notify()
}

func (r *room) stopTimer() {
	if r.timer != nil {
		r.timer.Stop()
		r.timer = nil
	}
}

func (r *room) tally() voteStatus {
	var s voteStatus
	s.Remaining = max(0, (time.Until(r.deadline) + time.Millisecond - 1).Milliseconds())
	// Only occupied browser seats have a ballot. Recounting at most ten
	// seats handles changes of choice and disconnects without stale totals.
	for i, p := range r.members {
		if p == nil {
			continue
		}
		b := r.ballots[i]
		s.Total++
		if b.Map >= 0 {
			s.Maps[b.Map]++
		}
		if b.Mode >= 0 {
			s.Modes[b.Mode]++
		}
		if b.Map >= 0 && b.Mode >= 0 {
			s.Ready++
		}
	}
	return s
}

func winningChoice(counts []int, fallback int) int {
	high := 0
	var leaders []int
	for choice, n := range counts {
		if n == 0 || n < high {
			continue
		}
		if n > high {
			high = n
			leaders = leaders[:0]
		}
		leaders = append(leaders, choice)
	}
	if len(leaders) == 0 {
		return fallback
	}
	return leaders[mathrand.IntN(len(leaders))]
}

func (r *room) updateVote() {
	s := r.tally()
	if s.Remaining == 0 || s.Ready == s.Total {
		r.Map = winningChoice(s.Maps[:], (r.Map+1)%mapCount)
		r.Mode = winningChoice(s.Modes[:], r.Mode)
		r.start()
		return
	}
	r.notify()
}

func (r *room) start() {
	r.stopTimer()
	r.Phase = "loading"
	r.since = time.Now()
	r.round++
	for _, q := range r.members {
		if q != nil {
			q.Loaded = false
		}
	}
	r.notify()
}

func (r *room) ready() {
	for _, p := range r.members {
		if p != nil && !p.Loaded {
			return
		}
	}
	r.Phase = "playing"
	r.since = time.Now()
}
func (h *Hub) depart(p *peer) {
	r := p.room
	if r == nil {
		return
	}
	r.members[p.ID] = nil
	p.room = nil
	if p.ID == 0 {
		r.stopTimer()
		delete(h.rooms, r.ID)
		if r.share != nil {
			r.share.cancel()
		}
		for _, q := range r.members {
			if q != nil {
				q.room = nil
				q.send(encode(map[string]any{"type": "closed", "message": "The host closed this lobby."}))
			}
		}
	} else if r.Phase == "results" {
		r.updateVote()
	} else {
		if r.Phase == "loading" {
			r.ready()
		}
		r.notify()
	}
}
func (h *Hub) handle(p *peer, m Message) {
	h.mu.Lock()
	defer h.mu.Unlock()
	r := p.room
	if m.Type == "leave" {
		h.depart(p)
		return
	}
	if r == nil {
		if m.Type != "create" && m.Type != "join" {
			return
		}
		m.Name = strings.TrimSpace(m.Name)
		m.Room = strings.TrimSpace(m.Room)
		if !callsign.MatchString(m.Name) {
			p.problem("Choose a callsign of up to 14 letters or numbers.")
			return
		}
		if !m.validLoadout() {
			p.problem("Choose one primary and one secondary in Loadout.")
			return
		}
		if m.Type == "create" {
			if !p.local {
				p.problem("Open the host app on your own computer to create a lobby.")
				return
			}
			if m.Direct && !m.Internet {
				p.problem("Choose an Internet lobby to host by code.")
				return
			}
			if m.Internet {
				if !p.loopback || h.preview || p.scope != nil {
					p.problem("Start the internet lobby from the host app on this computer.")
					return
				}
				for _, q := range h.rooms {
					if q.share != nil {
						p.problem("Close your other internet lobby first.")
						return
					}
				}
			}
			if len(h.rooms) >= 16 {
				p.problem("This host has reached its lobby limit.")
				return
			}
			if !roomName.MatchString(m.Room) || m.Map < 0 || m.Map >= mapCount || m.Mode < 0 || m.Mode >= modeCount || m.Level < 0 || m.Level > maxBotLevel {
				p.problem("Check your lobby name and settings.")
				return
			}
			for _, q := range h.rooms {
				if strings.EqualFold(q.Name, m.Room) {
					p.problem("That lobby name is taken. Try another.")
					return
				}
			}
			var key [6]byte
			rand.Read(key[:])
			r = &room{Listing: Listing{ID: hex.EncodeToString(key[:]), Host: m.Name, Name: m.Room, Map: m.Map, Mode: m.Mode, Level: m.Level, Phase: "waiting"}}
			h.rooms[r.ID] = r
			if m.Direct {
				r.useCode()
			} else if m.Internet {
				h.createInvite(r)
			}
		} else {
			r = h.rooms[m.ID]
			if r == nil || r.share != p.scope || (r.share != nil && !r.share.joinable()) {
				p.problem("This lobby has closed. Refresh the list.")
				return
			}
			if r.Phase != "waiting" {
				p.problem("This match has already started.")
				return
			}
			if r.Count >= seatCount {
				p.problem("This lobby is full.")
				return
			}
			for _, q := range r.members {
				if q != nil && strings.EqualFold(q.Name, m.Name) {
					p.problem("That callsign is in use. Choose another.")
					return
				}
			}
		}
		for _, id := range idOrder {
			if r.members[id] == nil {
				p.Player = Player{ID: id, Seat: r.freeSeat(nil), Name: m.Name, Slot: m.Slot, Secondary: m.Secondary}
				p.room = r
				r.members[id] = p
				r.notify()
				return
			}
		}
		return
	}
	if m.Round != r.round {
		return
	}
	switch m.Type {
	case "team":
		if r.Phase != "waiting" || m.Team == nil || *m.Team < 0 || *m.Team > 1 || p.position()/teamSize == *m.Team {
			return
		}
		if seat := r.freeSeat(m.Team); seat != nil {
			p.Seat = seat
			r.notify()
		}
	case "bots":
		if p.ID != 0 || r.Phase != "waiting" || m.DisabledBots == nil || *m.DisabledBots < 0 || *m.DisabledBots >= 1<<seatCount {
			return
		}
		if r.disabledBots != *m.DisabledBots {
			r.disabledBots = *m.DisabledBots
			r.notify()
		}
	case "loadout":
		// In-round changes are validated by the active simulation at death.
		// Refresh the lobby's copy only between matches for the next start.
		if (r.Phase == "results" || r.Phase == "waiting") && m.validLoadout() {
			p.Slot, p.Secondary = m.Slot, m.Secondary
		}
	case "useCode", "useLink":
		if p.ID != 0 || !p.loopback || !p.local || h.preview || r.Phase != "waiting" || r.Count != 1 || r.share == nil {
			return
		}
		if m.Type == "useCode" && r.share.status.State != "code" {
			r.useCode()
		} else if m.Type == "useLink" && r.share.status.State == "code" {
			r.share.cancel()
			r.share = nil
			h.createInvite(r)
		} else {
			return
		}
		r.notify()
	case "retry":
		if p.ID == 0 && r.Phase == "waiting" && r.share != nil && (r.share.status.State == "failed" || r.share.status.State == "ready") && r.Count == 1 {
			r.share.cancel()
			h.createInvite(r)
			r.notify()
		}
	case "start":
		if r.share != nil && !r.share.joinable() {
			return
		}
		if p.ID != 0 || r.Phase != "waiting" {
			return
		}
		r.start()
	case "loaded":
		if r.Phase != "loading" || p.Loaded {
			return
		}
		p.Loaded = true
		r.ready()
		r.notify()
	case "input":
		if r.Phase != "playing" || p.ID == 0 || len(m.Data) > 2048 || len(m.Data) == 0 {
			return
		}
		r.members[0].send(encode(map[string]any{"type": "input", "id": p.ID, "data": m.Data, "round": r.round}))
	case "state", "finish":
		if r.Phase != "playing" || p.ID != 0 || len(m.Data) == 0 {
			return
		}
		b := encode(map[string]any{"type": m.Type, "round": r.round, "data": m.Data})
		for i, q := range r.members {
			if i != 0 && q != nil {
				q.send(b)
			}
		}
		if m.Type == "finish" {
			h.beginVote(r, voteWindow)
		}
	case "vote":
		if r.Phase != "results" || m.Map < -1 || m.Map >= mapCount || m.Mode < -1 || m.Mode >= modeCount {
			return
		}
		// If the deadline passed while this message waited for the lock,
		// finish using only the ballots already received.
		if time.Now().Before(r.deadline) {
			pick := ballot{Map: m.Map, Mode: m.Mode}
			if pick == r.ballots[p.ID] {
				return
			}
			r.ballots[p.ID] = pick
		}
		r.updateVote()
	}
}
func (h *Hub) localList() []Listing {
	h.mu.Lock()
	defer h.mu.Unlock()
	data := []Listing{}
	for _, r := range h.rooms {
		if r.share == nil {
			data = append(data, r.Listing)
		}
	}
	return data
}
func (h *Hub) expire() {
	for range time.NewTicker(2 * time.Second).C {
		h.mu.Lock()
		for _, r := range h.rooms {
			if r.Phase == "loading" && time.Since(r.since) > 40*time.Second {
				for _, q := range r.members {
					if q != nil && !q.Loaded {
						q.stop()
					}
				}
			}
		}
		h.mu.Unlock()
	}
}
func (h *Hub) local(req *http.Request) bool {
	if h.preview {
		return true
	}
	host, _, _ := net.SplitHostPort(req.RemoteAddr)
	if net.ParseIP(host).IsLoopback() {
		return true
	}
	for _, addr := range h.addresses {
		u, _ := url.Parse(addr)
		if u.Hostname() == host {
			return true
		}
	}
	return false
}
func (h *Hub) socket(w http.ResponseWriter, req *http.Request, s *share) {
	up := websocket.Upgrader{HandshakeTimeout: 5 * time.Second, CheckOrigin: func(r *http.Request) bool {
		if s != nil {
			h.mu.Lock()
			defer h.mu.Unlock()
			return s.joinable() && s.origin != "" && r.Header.Get("Origin") == s.origin
		}
		origin, err := url.Parse(r.Header.Get("Origin"))
		if err != nil || origin.Host == "" {
			return false
		}
		if origin.Scheme != "http" && origin.Scheme != "https" {
			return false
		}
		if strings.EqualFold(origin.Host, r.Host) {
			return true
		}
		return h.preview && strings.EqualFold(origin.Host, r.Header.Get("X-Forwarded-Host"))
	}}
	c, err := up.Upgrade(w, req, nil)
	if err != nil {
		return
	}
	h.playSocket(c, req, s)
}

// A scoped connection is always an invited guest, even when a local browser
// is forwarding its WebRTC messages to this socket.
func (h *Hub) playSocket(c *websocket.Conn, req *http.Request, s *share) {
	p := &peer{conn: c, queue: make(chan []byte, 64), done: make(chan struct{}), local: s == nil && h.local(req), scope: s, loopback: s == nil && onHost(req)}
	if s != nil {
		stop := context.AfterFunc(s.ctx, p.stop)
		defer stop()
	}
	defer func() { p.stop(); h.mu.Lock(); h.depart(p); h.mu.Unlock() }()
	c.SetReadLimit(32768)
	c.SetReadDeadline(time.Now().Add(20 * time.Second))
	c.SetPongHandler(func(string) error { return c.SetReadDeadline(time.Now().Add(20 * time.Second)) })
	go p.write()
	since, count := time.Now(), 0
	for {
		kind, b, err := c.ReadMessage()
		if err != nil || kind != websocket.TextMessage {
			return
		}
		if time.Since(since) > time.Second {
			since = time.Now()
			count = 0
		}
		count++
		if count > 120 {
			return
		}
		// Older launch links do not include a secondary selection.
		msg := Message{Secondary: 4}
		if json.Unmarshal(b, &msg) != nil {
			continue
		}
		// A choice of zero is valid, so neither omitted nor null fields can
		// be treated as zero on the wire. Unknown axes must be explicit -1.
		if msg.Type == "vote" {
			var fields struct{ Map, Mode *int }
			if json.Unmarshal(b, &fields) != nil || fields.Map == nil || fields.Mode == nil {
				continue
			}
		}
		h.handle(p, msg)
	}
}
func (h *Hub) serve(w http.ResponseWriter, req *http.Request) {
	if req.Method != "GET" && req.Method != "HEAD" {
		http.Error(w, "GET only", 405)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	if !h.preview {
		host, _, err := net.SplitHostPort(req.Host)
		ip := net.ParseIP(host)
		if err != nil || !(host == "localhost" || ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast()) {
			http.Error(w, "Use the local address printed by Blockline.", 403)
			return
		}
		client, _, _ := net.SplitHostPort(req.RemoteAddr)
		source := net.ParseIP(client)
		if !(source.IsLoopback() || source.IsPrivate() || source.IsLinkLocalUnicast()) {
			http.Error(w, "LAN only", 403)
			return
		}
	}
	switch req.URL.Path {
	case "/", "/index.html", "/Blockline.html":
		if req.URL.Path == "/Blockline.html" {
			w.Header().Set("Content-Disposition", "attachment; filename=Blockline.html")
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(page)
	case "/api/rooms":
		list := h.localList()
		if h.remote != nil {
			list = append(list, h.remote()...)
		}
		local := h.local(req)
		var addresses []string
		if local {
			addresses = h.addresses
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(encode(map[string]any{"rooms": list, "addresses": addresses, "preview": h.preview, "canHost": local, "canInvite": !h.preview && local && onHost(req)}))
	case "/join":
		h.joinInvite(w, req)
	case "/join-lan":
		h.joinLAN(w, req)
	case "/peer":
		h.attachPeer(w, req)
	case "/play":
		h.socket(w, req, nil)
	default:
		name := strings.TrimPrefix(req.URL.Path, "/")
		if h.preview && downloads != "" && packageName.MatchString(name) {
			w.Header().Set("Content-Disposition", "attachment; filename="+name)
			w.Header().Set("Content-Type", "application/octet-stream")
			http.ServeFile(w, req, filepath.Join(downloads, name))
			return
		}
		http.NotFound(w, req)
	}
}

var packageName = regexp.MustCompile("^Blockline-((Windows|Linux|Source)[.]zip|Setup[.]exe)$")
var downloads string

func main() {
	if len(os.Args) == 2 && (os.Args[1] == "--blockline-connector" || os.Args[1] == "--blockline-connector-http2") {
		connectorProcess(os.Args[1] == "--blockline-connector-http2")
		return
	}
	desktop := flag.Bool("desktop", false, "Serve a local desktop game until its input pipe closes")
	port := flag.Int("port", 7377, "Game server port")
	preview := flag.Bool("preview", false, "Owner preview without LAN discovery")
	noopen := flag.Bool("no-open", false, "Keep the browser closed")
	noLan := flag.Bool("no-discovery", false, "Disable automatic LAN announcements")
	flag.StringVar(&downloads, "downloads", "", "Directory with host packages for the owner preview")
	flag.Parse()
	if *desktop {
		*port, *noopen, *preview = 0, true, false
	} else if *port < 1024 || *port > 65535 {
		log.Fatal("Choose a port from 1024 through 65535")
	}
	l, e := net.Listen("tcp4", fmt.Sprintf("0.0.0.0:%d", *port))
	if e != nil {
		fmt.Println("Blockline could not start. If already running, open http://127.0.0.1:" + fmt.Sprint(*port))
		if !*noopen {
			fmt.Println("Press Enter to close.")
			fmt.Scanln()
		}
		return
	}
	*port = l.Addr().(*net.TCPAddr).Port
	h := &Hub{rooms: map[string]*room{}, preview: *preview}
	if !*preview {
		h.addresses = localURLs(*port)
		if !*noLan {
			h.remote = startDiscovery(*port, h.localList)
		}
	}
	go h.expire()
	if !*desktop {
		address := fmt.Sprintf("http://127.0.0.1:%d", *port)
		fmt.Println("\n  BLOCKLINE  1.11.1   /   INTERNET + LAN\n\n  Host menu  " + address)
		for _, link := range h.addresses {
			fmt.Println("  LAN game   " + link)
		}
		fmt.Println("\n  Keep this server and your host tab open during play.\n  To stop the server, press Ctrl+C.\n ")
		if !*noopen {
			var cmd *exec.Cmd
			switch runtime.GOOS {
			case "windows":
				cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", address)
			case "darwin":
				cmd = exec.Command("open", address)
			default:
				cmd = exec.Command("xdg-open", address)
			}
			if cmd.Start() != nil {
				fmt.Println("  Open the host menu link in a browser.")
			}
		}
	}
	var handler http.Handler = http.HandlerFunc(h.serve)
	if *desktop {
		handler = desktopRoutes(handler)
	}
	server := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16384}
	signalCtx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if *desktop {
		go desktopLifetime(os.Stdin, os.Stdout, *port, cancel)
	}
	go func() { <-signalCtx.Done(); server.Close() }()
	if e := server.Serve(l); e != http.ErrServerClosed {
		fmt.Fprintln(os.Stderr, e)
	}
	h.mu.Lock()
	for _, r := range h.rooms {
		r.stopTimer()
		if r.share != nil {
			r.share.cancel()
		}
	}
	h.mu.Unlock()
	h.tasks.Wait()
}
