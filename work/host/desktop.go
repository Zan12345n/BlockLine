package main

import (
	"fmt"
	"io"
	"net/http"
)

// The packaged client has a stable, private origin, independent of the
// ephemeral port chosen by the local server. Remote LAN peers still use
// the ordinary guest protocol and can never claim that origin.
func desktopRoutes(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		switch req.URL.Path {
		case "/", "/index.html", "/Blockline.html":
			http.NotFound(w, req)
			return
		case "/play", "/join", "/join-lan", "/peer":
			if onHost(req) {
				if len(req.Header.Values("Origin")) != 1 || req.Header.Get("Origin") != "blockline://game" {
					http.Error(w, "Open Blockline to play.", http.StatusForbidden)
					return
				}
				// Normalize only this authenticated local origin for the existing
				// per-route origin, address and capability checks.
				req = req.Clone(req.Context())
				req.Header.Set("Origin", "http://"+req.Host)
			} else if req.Header.Get("Origin") == "blockline://game" {
				http.Error(w, "Local client required.", http.StatusForbidden)
				return
			}
		}
		next.ServeHTTP(w, req)
	})
}

// A pipe ties the lifetime of the server and its optional tunnel to the
// desktop process. EOF also arrives if the game is force-closed.
func desktopLifetime(in io.Reader, out io.Writer, port int, stop func()) {
	fmt.Fprintf(out, "BLOCKLINE_READY %d\n", port)
	io.Copy(io.Discard, in)
	stop()
}
