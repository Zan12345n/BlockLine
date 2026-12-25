package main

import (
	"context"
	"crypto/subtle"
	"net/http"
	"time"

	"github.com/gorilla/websocket"
)

// Called under the hub mutex. This key is only for the host browser's local
// sockets. A player receives a separate WebRTC invite, never this key.
func (r *room) useCode() {
	if r.share != nil {
		r.share.cancel()
	}
	ctx, cancel := context.WithCancel(context.Background())
	r.share = &share{ctx: ctx, cancel: cancel, status: linkStatus{State: "code", Key: nonce()}}
}

func (h *Hub) codeScope(id, key string) *share {
	h.mu.Lock()
	defer h.mu.Unlock()
	r := h.rooms[id]
	if r == nil || !r.share.joinable() || r.share.status.State != "code" || len(key) != 48 ||
		subtle.ConstantTimeCompare([]byte(key), []byte(r.share.status.Key)) != 1 {
		return nil
	}
	return r.share
}

// The installed app's host page opens one socket per authenticated remote
// player. Require the local key before reading guest traffic. The room's
// regular guest protocol handles seat limits, roles, voting and disconnects.
func (h *Hub) attachPeer(w http.ResponseWriter, req *http.Request) {
	if h.preview || !onHost(req) || req.Method != "GET" || req.URL.EscapedPath() != "/peer" ||
		req.URL.RawQuery != "" || req.URL.ForceQuery || len(req.Header.Values("Origin")) != 1 ||
		req.Header.Get("Origin") != "http://"+req.Host {
		http.Error(w, "Connect from the local Blockline app.", http.StatusForbidden)
		return
	}
	// Nine guests plus room for pending handshakes and reconnects.
	h.mu.Lock()
	if h.codeSockets >= 18 {
		h.mu.Unlock()
		http.Error(w, "Lobby busy", http.StatusServiceUnavailable)
		return
	}
	h.codeSockets++
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		h.codeSockets--
		h.mu.Unlock()
	}()
	up := websocket.Upgrader{HandshakeTimeout: 4 * time.Second}
	c, err := up.Upgrade(w, req, nil)
	if err != nil {
		return
	}
	defer c.Close()
	c.SetReadLimit(512)
	c.SetReadDeadline(time.Now().Add(5 * time.Second))
	var auth struct{ Type, ID, Key string }
	if !readInvite(c, &auth) || auth.Type != "attach" {
		return
	}
	scope := h.codeScope(auth.ID, auth.Key)
	if scope == nil {
		return
	}
	h.playSocket(c, req, scope)
}
