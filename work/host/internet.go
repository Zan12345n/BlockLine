package main

// A public invitation has its own loopback listener and a random path.
// This listener contains no host controls, room directory, downloads or LAN data.
import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

type linkStatus struct {
	State   string `json:"state"`
	Key     string `json:"key,omitempty"`
	URL     string `json:"url,omitempty"`
	Message string `json:"message,omitempty"`
}
type share struct {
	ctx    context.Context
	cancel context.CancelFunc
	path   string
	proof  string
	status linkStatus
	origin string
	http2  bool
}
type relayFunc func(context.Context, string, chan<- string) error
type checkFunc func(context.Context, string, string, string) error

// Called only under the hub mutex. Local verification is a reachability
// signal, not authorization. Guests still need the random route, the
// original Origin, the matching room and a successful WebSocket upgrade.
func (s *share) joinable() bool {
	return s != nil && s.ctx.Err() == nil && (s.status.State == "ready" || s.status.State == "code")
}

var publicHost = regexp.MustCompile(`https://[a-z0-9][a-z0-9-]{0,62}\.trycloudflare\.com\b`)
var missingHelper = errors.New("missing connector")

func validOrigin(origin string) bool {
	return origin != "" && origin != "https://api.trycloudflare.com" && !strings.HasSuffix(origin, "-.trycloudflare.com") && publicHost.FindString(origin) == origin
}

func onHost(req *http.Request) bool {
	remote, _, _ := net.SplitHostPort(req.RemoteAddr)
	host, _, _ := net.SplitHostPort(req.Host)
	return net.ParseIP(remote).IsLoopback() && (net.ParseIP(host).IsLoopback() || strings.EqualFold(host, "localhost"))
}
func nonce() string {
	var v [24]byte
	if _, e := rand.Read(v[:]); e != nil {
		panic("secure random source unavailable")
	}
	return hex.EncodeToString(v[:])
}

// Called with the hub mutex held.
func (h *Hub) createInvite(r *room) {
	h.startInvite(r, r.share != nil && !r.share.http2, false)
}

// Each attempt gets its own listener, room capability and proof. Replace a
// failed attempt once, before a URL is ever shown. A published link is never
// rotated automatically because a friend could be using it.
func (h *Hub) startInvite(r *room, http2, second bool) {
	ctx, stop := context.WithCancel(context.Background())
	s := &share{ctx: ctx, cancel: stop, http2: http2, path: "/i/" + nonce() + "/", proof: nonce(), status: linkStatus{State: "connecting"}}
	if second {
		s.status.State = "retrying"
	}
	r.share = s
	h.tasks.Add(1)
	go func() {
		defer h.tasks.Done()
		defer s.cancel()
		reason, recoverable := h.runInvite(r, s)
		h.mu.Lock()
		defer h.mu.Unlock()
		if h.rooms[r.ID] != r || r.share != s || reason == "" || ctx.Err() != nil {
			return
		}
		if recoverable && !second && s.status.State != "ready" && r.Phase == "waiting" && r.Count == 1 {
			h.startInvite(r, !http2, true)
		} else {
			s.status = linkStatus{State: "failed", Message: reason}
		}
		r.notify()
	}()
}

// Allow time for the newly issued name to propagate and the outbound tunnel
// to register. A hostname in the connector log alone is never a usable link.
func verifyInvite(ctx context.Context, verify checkFunc, s *share, budget time.Duration) error {
	ctx, cancel := context.WithTimeout(ctx, budget)
	defer cancel()
	var last error
	for ctx.Err() == nil {
		err := verify(ctx, s.origin, s.path, s.proof)
		if err == nil && ctx.Err() == nil {
			return nil
		}
		if err != nil && !errors.Is(err, context.DeadlineExceeded) && !errors.Is(err, context.Canceled) {
			last = err
		}
		select {
		case <-ctx.Done():
		case <-time.After(1500 * time.Millisecond):
		}
	}
	if last != nil {
		return last
	}
	return ctx.Err()
}

func (h *Hub) runInvite(r *room, s *share) (string, bool) {
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return "Could not open the game connection. Try again.", false
	}
	server := &http.Server{Handler: h.guestServer(r, s), ReadHeaderTimeout: 6 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16384}
	defer server.Close()
	go server.Serve(listener)
	launch, verify := h.relay, h.verify
	if launch == nil {
		launch = func(ctx context.Context, addr string, out chan<- string) error {
			return runRelay(ctx, addr, out, s.http2)
		}
	}
	if verify == nil {
		verify = checkWebSocket
	}
	ctx, stop := context.WithCancel(s.ctx)
	address := make(chan string, 1)
	result := make(chan error, 1)
	done := make(chan struct{})
	go func() { defer close(done); result <- launch(ctx, listener.Addr().String(), address) }()
	defer func() { stop(); <-done }()
	issueWait, verifyWait := h.issueWait, h.verifyWait
	if issueWait <= 0 {
		issueWait = 35 * time.Second
	}
	if verifyWait <= 0 {
		verifyWait = 28 * time.Second
	}
	timeout := time.NewTimer(issueWait)
	defer timeout.Stop()
	issue := timeout.C
	var verified <-chan error
	for {
		select {
		case <-ctx.Done():
			return "", false
		case <-issue:
			return "Cloudflare did not issue an invite. Check that Blockline and cloudflared can connect to the internet, then retry.", true
		case e := <-result:
			if ctx.Err() != nil {
				return "", false
			}
			if errors.Is(e, missingHelper) {
				return "The Cloudflare helper is missing or could not start. Extract the full host package and try again.", false
			}
			return "The Cloudflare connection stopped. Check your internet connection and create a new link.", true
		case origin := <-address:
			if !validOrigin(origin) {
				return "The connection service returned an invalid address.", false
			}
			h.mu.Lock()
			s.origin = origin
			h.mu.Unlock()
			address = nil
			timeout.Stop()
			issue = nil
			finished := make(chan error, 1)
			verified = finished
			go func() { finished <- verifyInvite(ctx, verify, s, verifyWait) }()
		case err := <-verified:
			verified = nil
			if err != nil {
				if errors.Is(err, errInviteDNS) {
					return "DNS returned no usable address for the Cloudflare link. Switch to an Internet code to keep this lobby.", true
				}
				if errors.Is(err, errInviteResolver) {
					return "The DNS services could not complete the lookup. Switch to an Internet code or retry the link.", true
				}
				return "The secure connection through Cloudflare failed. Switch to an Internet code or retry the link.", true
			}
			h.mu.Lock()
			if h.rooms[r.ID] == r && r.share == s && ctx.Err() == nil {
				s.status = linkStatus{State: "ready", URL: s.origin + s.path + "#room=" + r.ID}
				r.notify()
			}
			h.mu.Unlock()
		}
	}
}
func (h *Hub) guestServer(r *room, s *share) http.Handler {
	// Limit open guest connections per invite, including idle handshakes.
	sockets := make(chan struct{}, 22)
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("X-Robots-Tag", "noindex, nofollow, noarchive")
		if req.Method != "GET" && req.Method != "HEAD" || !strings.HasPrefix(req.URL.Path, s.path) {
			http.NotFound(w, req)
			return
		}
		route := strings.TrimPrefix(req.URL.Path, s.path)
		h.mu.Lock()
		active := h.rooms[r.ID] == r && r.share == s && s.ctx.Err() == nil
		listing, origin, ready, verified := r.Listing, s.origin, s.joinable(), s.status.State == "ready"
		h.mu.Unlock()
		if !active {
			http.NotFound(w, req)
			return
		}
		if route == "check" && !verified && origin != "" && req.Header.Get("Origin") == origin {
			up := websocket.Upgrader{HandshakeTimeout: 4 * time.Second, CheckOrigin: func(req *http.Request) bool { return req.Header.Get("Origin") == origin }}
			c, err := up.Upgrade(w, req, nil)
			if err == nil {
				defer c.Close()
				c.SetWriteDeadline(time.Now().Add(2 * time.Second))
				if c.WriteMessage(websocket.TextMessage, []byte(s.proof)) == nil {
					// Let the relay finish forwarding the proof before tearing down TCP.
					c.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseNormalClosure, ""), time.Now().Add(time.Second))
					c.SetReadLimit(128)
					c.SetReadDeadline(time.Now().Add(time.Second))
					c.ReadMessage()
				}
			}
			return
		}
		if !ready {
			http.NotFound(w, req)
			return
		}
		switch route {
		case "":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write(page)
		case "api/rooms":
			w.Header().Set("Content-Type", "application/json")
			w.Write(encode(map[string]any{"rooms": []Listing{listing}, "internet": true, "canHost": false, "preview": false}))
		case "play":
			select {
			case sockets <- struct{}{}:
				defer func() { <-sockets }()
			default:
				http.Error(w, "Lobby busy", 503)
				return
			}
			h.socket(w, req, s)
		default:
			http.NotFound(w, req)
		}
	})
}

// A fresh proof must come back over the actual public, TLS-verified WebSocket.
func checkWebSocket(ctx context.Context, origin, path, proof string) error {
	ws, err := dialInvite(ctx, origin, path+"check")
	if err != nil {
		return err
	}
	defer ws.Close()
	stop := context.AfterFunc(ctx, func() { ws.Close() })
	defer stop()
	ws.SetReadLimit(128)
	ws.SetReadDeadline(time.Now().Add(3 * time.Second))
	kind, b, err := ws.ReadMessage()
	if err != nil {
		return err
	}
	if kind != websocket.TextMessage || string(b) != proof {
		return errors.New("invite proof mismatch")
	}
	return nil
}
func helperFile() string {
	exe, e := os.Executable()
	if e != nil {
		return ""
	}
	name := "cloudflared"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	return filepath.Join(filepath.Dir(exe), name)
}

// Keep the process lifetime tied to the game, including if its window closes.
// The controller stops the connector when the parent pipe closes.
func runRelay(ctx context.Context, addr string, out chan<- string, http2 bool) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if f, err := os.Stat(helperFile()); err != nil || !f.Mode().IsRegular() {
		return missingHelper
	}
	mode := "--blockline-connector"
	if http2 {
		mode = "--blockline-connector-http2"
	}
	cmd := exec.Command(exe, mode)
	hiddenWindow(cmd)
	pipe, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	defer pipe.Close()
	logs, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err = cmd.Start(); err != nil {
		return missingHelper
	}
	onStop := context.AfterFunc(ctx, func() { pipe.Close() })
	defer onStop()
	fmt.Fprintln(pipe, addr)
	line := bufio.NewScanner(logs)
	sent := false
	for line.Scan() {
		part := line.Text()
		if part == "BLOCKLINE_HELPER_ERROR" {
			pipe.Close()
			cmd.Wait()
			return missingHelper
		}
		if sent {
			continue
		}
		if origin := publicHost.FindString(part); validOrigin(origin) {
			sent = true
			out <- origin
		}
	}
	pipe.Close()
	return cmd.Wait()
}
func connectorArgs(config, addr string, http2 bool) []string {
	args := []string{"tunnel", "--config", config, "--no-autoupdate", "--metrics", "127.0.0.1:0"}
	if http2 {
		args = append(args, "--protocol", "http2")
	}
	return append(args, "--url", "http://"+addr)
}

func connectorProcess(http2 bool) {
	in := bufio.NewReader(os.Stdin)
	arg, e := in.ReadString('\n')
	if e != nil {
		return
	}
	addr := strings.TrimSpace(arg)
	host, port, e := net.SplitHostPort(addr)
	n, err := strconv.Atoi(port)
	if e != nil || err != nil || host != "127.0.0.1" || n < 1024 || n > 65535 || strconv.Itoa(n) != port {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() { io.Copy(io.Discard, in); cancel() }()
	dir, e := os.MkdirTemp("", "blockline-game-")
	if e != nil {
		return
	}
	defer os.RemoveAll(dir)
	// The connector has no other locally configured routes or inherited tokens.
	config := filepath.Join(dir, "game.yml")
	if os.WriteFile(config, []byte("{}\n"), 0600) != nil {
		return
	}
	cmd := exec.CommandContext(ctx, helperFile(), connectorArgs(config, addr, http2)...)
	hiddenWindow(cmd)
	cmd.Dir = dir
	for _, env := range os.Environ() {
		key, _, _ := strings.Cut(env, "=")
		switch strings.ToUpper(key) {
		case "SYSTEMROOT", "WINDIR", "PATH", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "SSL_CERT_DIR", "SSL_CERT_FILE":
			cmd.Env = append(cmd.Env, env)
		}
	}
	cmd.Env = append(cmd.Env, "HOME="+dir, "USERPROFILE="+dir)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stdout
	if err := cmd.Start(); err != nil {
		fmt.Println("BLOCKLINE_HELPER_ERROR")
		return
	}
	cmd.Wait()
}
