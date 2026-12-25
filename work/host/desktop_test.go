package main

import (
	"bufio"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestDesktopServerLifetime(t *testing.T) {
	input, parent := io.Pipe()
	lines, out := io.Pipe()
	done := make(chan struct{})
	go desktopLifetime(input, out, 31337, func() { close(done) })
	line, err := bufio.NewReader(lines).ReadString('\n')
	if err != nil || line != "BLOCKLINE_READY 31337\n" {
		t.Fatal(line, err)
	}
	select {
	case <-done:
		t.Fatal("stopped with live parent")
	default:
	}
	parent.Close()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("continued after pipe closed")
	}
}

func TestDesktopClientOrigin(t *testing.T) {
	h := &Hub{rooms: map[string]*room{}}
	server := httptest.NewServer(desktopRoutes(http.HandlerFunc(h.serve)))
	defer server.Close()
	for _, path := range []string{"/", "/index.html", "/Blockline.html"} {
		response, err := http.Get(server.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		response.Body.Close()
		if response.StatusCode != 404 {
			t.Fatal("desktop server must not serve a browser client")
		}
	}
	dial := func(path, origin string) (*websocket.Conn, *http.Response, error) {
		return websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+path, http.Header{"Origin": {origin}})
	}
	for _, path := range []string{"/play", "/join", "/peer", "/join-lan"} {
		for _, origin := range []string{"null", server.URL, "https://other.invalid", "blockline://other"} {
			c, r, e := dial(path, origin)
			if e == nil {
				c.Close()
				t.Fatalf("%s allowed %s", path, origin)
			}
			if r == nil || r.StatusCode != 403 {
				t.Fatalf("%s invalid rejection: %v", path, e)
			}
			r.Body.Close()
		}
	}
	c, _, e := dial("/play", "blockline://game")
	if e != nil {
		t.Fatal(e)
	}
	defer c.Close()
	c.SetReadDeadline(time.Now().Add(2 * time.Second))
	if e := c.WriteJSON(Message{Type: "create", Name: "Sage", Room: "Desktop", Slot: 1, Secondary: 4, Internet: true, Direct: true}); e != nil {
		t.Fatal(e)
	}
	var res struct {
		Self int
		Type string
		Link struct{ State string }
	}
	if err := c.ReadJSON(&res); err != nil || res.Self != 0 || res.Type != "room" || res.Link.State != "code" {
		t.Fatal(fmt.Sprint(res), err)
	}
}

func TestDesktopRemoteRefused(t *testing.T) {
	handler := desktopRoutes(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Fatal("accepted remote desktop origin") }))
	req := httptest.NewRequest("GET", "http://127.0.0.1:41234/play", nil)
	req.RemoteAddr = "192.168.10.13:31999"
	req.Header.Set("Origin", "blockline://game")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
}
