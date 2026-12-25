package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"io"
	"log"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

const dialHost = "invite-test.trycloudflare.com"
const dialOrigin = "https://" + dialHost
const dialRoute = "/i/abcdef1234567890abcdef1234567890abcdef1234567890/"
const dialIP = "104.16.0.10"

type dnsStub func(*http.Request) (*http.Response, error)

func (f dnsStub) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func noInviteProxy(*http.Request) (*url.URL, error) { return nil, nil }
func noLocalDNS(context.Context, string, string) ([]netip.Addr, error) {
	return nil, &net.DNSError{Err: "no such host", Name: dialHost, IsNotFound: true}
}

func dnsResponse(body string) *http.Response {
	return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/dns-json; charset=utf-8"}}, Body: io.NopCloser(strings.NewReader(body))}
}

const sampleDNS = `{"Status":0,"Question":[{"name":"` + dialHost + `.","type":1}],"Answer":[{"name":"` + dialHost + `","type":1,"data":"` + dialIP + `"}]}`

// Supply a test-only trust anchor and route only the expected public address
// to the fixture. The real client must still check the certificate and SNI.
func localInviteTLS(t *testing.T, handler http.HandlerFunc) inviteTransport {
	t.Helper()
	pub, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	cert := &x509.Certificate{SerialNumber: big.NewInt(1), DNSNames: []string{dialHost}, NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour), ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
	der, err := x509.CreateCertificate(rand.Reader, cert, cert, pub, key)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewUnstartedServer(handler)
	server.Config.ErrorLog = log.New(io.Discard, "", 0)
	server.TLS = &tls.Config{Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: key}}}
	server.StartTLS()
	t.Cleanup(server.Close)
	roots := x509.NewCertPool()
	roots.AddCert(server.Certificate())
	return inviteTransport{
		roots: roots, proxy: noInviteProxy,
		lookup: func(context.Context, string, string) ([]netip.Addr, error) {
			return []netip.Addr{netip.MustParseAddr(dialIP)}, nil
		},
		tcp: func(ctx context.Context, network, addr string) (net.Conn, error) {
			if network != "tcp" || addr != dialIP+":443" {
				t.Fatalf("unexpected dial: %s %s", network, addr)
			}
			return (&net.Dialer{}).DialContext(ctx, network, server.Listener.Addr().String())
		},
	}
}

func TestInviteDialFallback(t *testing.T) {
	d := localInviteTLS(t, func(w http.ResponseWriter, r *http.Request) {
		if r.TLS.ServerName != dialHost || r.Host != dialHost || r.Header.Get("Origin") != dialOrigin || r.URL.RawQuery != "" {
			t.Error("wrong hostname, SNI or origin")
		}
		conn, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
		if err != nil {
			t.Error(err)
			return
		}
		defer conn.Close()
		conn.SetReadDeadline(time.Now().Add(time.Second))
		if _, _, err := conn.ReadMessage(); err != nil {
			t.Error(err)
			return
		}
		conn.WriteMessage(websocket.TextMessage, []byte(r.URL.Path))
	})
	for _, name := range []string{"play", "check"} {
		for _, fallback := range []bool{false, true} {
			client := d
			if fallback {
				client.lookup = noLocalDNS
				client.dns = dnsStub(func(r *http.Request) (*http.Response, error) {
					kind := r.URL.Query().Get("type")
					if (kind != "A" && kind != "AAAA") || r.URL.String() != "https://cloudflare-dns.com/dns-query?name="+dialHost+"&type="+kind || r.Header.Get("Accept") != "application/dns-json" {
						t.Error("wrong DoH query or private path exposed")
					}
					if kind == "AAAA" {
						return dnsResponse(`{"Status":3}`), nil
					}
					return dnsResponse(sampleDNS), nil
				})
			}
			ws, err := client.dial(context.Background(), dialOrigin, dialRoute+name)
			if err != nil {
				t.Fatal(name, fallback, err)
			}
			ws.SetReadDeadline(time.Now().Add(2 * time.Second))
			if err := ws.WriteMessage(websocket.TextMessage, []byte("hello")); err != nil {
				t.Fatal(err)
			}
			_, reply, err := ws.ReadMessage()
			ws.Close()
			if err != nil || string(reply) != dialRoute+name {
				t.Fatal("upgraded connection did not survive handshake", err)
			}
		}
	}
}

func TestInviteDialOriginAndErrors(t *testing.T) {
	for _, pair := range [][2]string{
		{"https://api.trycloudflare.com", dialRoute + "play"},
		{dialOrigin + ".example.com", dialRoute + "play"},
		{"https://test-.trycloudflare.com", dialRoute + "play"},
		{"https://test.trycloudflare.com:443", dialRoute + "play"},
		{"http://test.trycloudflare.com", dialRoute + "play"},
		{dialOrigin, dialRoute + "../play"},
		{dialOrigin, dialRoute + "play?x=1"},
		{dialOrigin, "/i/1/check"},
	} {
		if _, err := (inviteTransport{}).dial(context.Background(), pair[0], pair[1]); !errors.Is(err, errInviteDial) {
			t.Error("unexpected target accepted")
		}
	}
	d := localInviteTLS(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Host != dialHost {
			t.Error("TLS hostname mismatch accepted")
		}
		if strings.HasSuffix(r.URL.Path, "check") {
			http.NotFound(w, r)
			return
		}
		http.Redirect(w, r, dialOrigin+dialRoute+"check", http.StatusTemporaryRedirect)
	})
	for _, tc := range []struct {
		origin, route string
		want          error
	}{
		{dialOrigin, "check", errInviteExpired},
		{dialOrigin, "play", errInviteDial},
		{"https://other.trycloudflare.com", "check", errInviteDial},
	} {
		if _, err := d.dial(context.Background(), tc.origin, dialRoute+tc.route); err != tc.want {
			t.Error("unexpected status, possible redirect or wrong certificate accepted", err)
		}
	}
}

func TestInviteDialNoPrivateAddress(t *testing.T) {
	for _, ip := range []string{"0.0.0.0", "10.1.1.1", "127.0.0.7", "169.254.169.254", "100.64.1.1", "172.16.1.1", "192.168.9.9", "224.0.0.1", "240.0.0.1", "::", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "2002:7f00:1::", "64:ff9b::a00:1"} {
		d := inviteTransport{proxy: noInviteProxy, lookup: func(context.Context, string, string) ([]netip.Addr, error) {
			return []netip.Addr{netip.MustParseAddr(ip)}, nil
		}}
		if _, err := d.dial(context.Background(), dialOrigin, dialRoute+"play"); !errors.Is(err, errInviteDNS) {
			t.Error("unsafe address accepted", ip)
		}
	}
	for _, bad := range []string{
		`{"Status":3}`, strings.Replace(sampleDNS, `"Answer":[{"name":"`+dialHost, `"Answer":[{"name":"other.invalid`, 1),
		strings.Replace(sampleDNS, dialIP, "127.0.0.1", 1), strings.Replace(sampleDNS, dialIP, "2606:4700::1111", 1),
	} {
		d := inviteTransport{lookup: noLocalDNS, proxy: noInviteProxy, dns: dnsStub(func(*http.Request) (*http.Response, error) { return dnsResponse(bad), nil })}
		if _, err := d.dial(context.Background(), dialOrigin, dialRoute+"check"); !errors.Is(err, errInviteDNS) {
			t.Error("bad fallback answer accepted", err)
		}
	}
}

func TestInviteResolverFailures(t *testing.T) {
	for _, bad := range []string{
		`{}`, sampleDNS + "{}", strings.Repeat(" ", 16384) + sampleDNS,
		strings.Replace(sampleDNS, "Status", "missing", 1), strings.Replace(sampleDNS, `"Status":0`, `"Status":2`, 1),
		strings.Replace(sampleDNS, "Status", `TC":true,"Status`, 1), strings.Replace(sampleDNS, dialHost, "wrong.invalid", 1),
	} {
		d := inviteTransport{lookup: noLocalDNS, proxy: noInviteProxy, dns: dnsStub(func(*http.Request) (*http.Response, error) { return dnsResponse(bad), nil })}
		if _, err := d.dial(context.Background(), dialOrigin, dialRoute+"check"); !errors.Is(err, errInviteResolver) {
			t.Errorf("broken DNS replies gave %v", err)
		}
	}

	var calls atomic.Int32
	d := inviteTransport{lookup: noLocalDNS, proxy: noInviteProxy, dns: dnsStub(func(req *http.Request) (*http.Response, error) {
		calls.Add(1)
		if req.URL.Host == "cloudflare-dns.com" {
			return nil, errors.New("unavailable")
		}
		if req.URL.Host != "dns.google" {
			t.Error("followed a redirect")
		}
		response := dnsResponse(sampleDNS)
		response.StatusCode = 302
		response.Header.Set("Location", "https://invalid.example/")
		return response, nil
	})}
	_, err := d.dial(context.Background(), dialOrigin, dialRoute+"check")
	if !errors.Is(err, errInviteResolver) || calls.Load() != 4 {
		t.Error("wrong error or number of attempted DNS requests", err, calls.Load())
	}
}

const aliasDNS = `{"Status":0,"Question":[{"name":"` + dialHost + `.","type":1}],"Answer":[
    {"name":"unrelated.example","type":1,"data":"1.0.0.1"},
    {"name":"some.cdn.example.","type":1,"data":"` + dialIP + `"},
    {"name":"entry.example","type":5,"data":"SOME.cdn.example"},
    {"name":"` + dialHost + `.","type":5,"data":"entry.example."}
]}`

func TestInviteDNSAliasAndSecondary(t *testing.T) {
	fixture := localInviteTLS(t, func(w http.ResponseWriter, r *http.Request) {
		if r.TLS.ServerName != dialHost || r.Host != dialHost || r.Header.Get("Origin") != dialOrigin || r.URL.Path != dialRoute+"check" {
			t.Error("original invite hostname or path changed")
		}
		conn, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
		if err != nil {
			t.Error(err)
			return
		}
		conn.Close()
	})
	for _, first := range []string{"alias", "notFound", "unavailable", "noRecords"} {
		t.Run(first, func(t *testing.T) {
			d := fixture
			var primary, secondary atomic.Int32
			d.lookup = noLocalDNS
			d.dns = dnsStub(func(r *http.Request) (*http.Response, error) {
				kind := r.URL.Query().Get("type")
				if (kind != "A" && kind != "AAAA") || r.URL.Scheme != "https" || r.URL.RawQuery != "name="+dialHost+"&type="+kind || r.Header.Get("Accept") != "application/dns-json" {
					t.Error("DoH request contained unexpected arguments")
				}
				switch r.URL.Host + r.URL.Path {
				case "cloudflare-dns.com/dns-query":
					primary.Add(1)
					switch first {
					case "notFound":
						return dnsResponse(`{"Status":3}`), nil
					case "unavailable":
						return nil, errors.New("not reachable")
					case "noRecords":
						body := `{"Status":0,"Question":[{"name":"` + dialHost + `","type":1}]}`
						if kind == "AAAA" {
							body = strings.Replace(body, `"type":1`, `"type":28`, 1)
						}
						return dnsResponse(body), nil
					}
				case "dns.google/resolve":
					if primary.Load() != 2 {
						t.Error("secondary sent before first lookup finished")
					}
					secondary.Add(1)
				default:
					t.Error("unexpected DNS endpoint")
					return nil, errInviteResolver
				}
				if kind == "AAAA" {
					return dnsResponse(`{"Status":3}`), nil
				}
				rpl := dnsResponse(aliasDNS)
				if r.URL.Host == "dns.google" {
					rpl.Header.Set("Content-Type", "application/json; charset=UTF-8")
				}
				return rpl, nil
			})
			ws, err := d.dial(context.Background(), dialOrigin, dialRoute+"check")
			if err != nil {
				t.Fatal(err)
			}
			ws.Close()
			var want int32 = 2
			if first == "alias" {
				want = 0
			}
			if primary.Load() != 2 || secondary.Load() != want {
				t.Error("unexpected number of lookups", primary.Load(), secondary.Load())
			}
		})
	}
}

func TestInviteRejectBadAliases(t *testing.T) {
	const alias = "node.example"
	start := inviteDNSRecord{dialHost, alias, 5}
	end := inviteDNSRecord{alias, dialIP, 1}
	bad := [][]inviteDNSRecord{
		{end},
		{start, {alias, dialHost, 5}},
		{start, {dialHost, "other.example", 5}, end},
		{start, {dialHost, dialIP, 1}, end},
		{start, {alias, "127.0.0.1", 1}},
		{start, {alias, "::ffff:127.0.0.1", 28}},
		{start, {alias, dialIP, 28}},
		{{dialHost, "invalid..example", 5}, {"invalid..example", dialIP, 1}},
		{{dialHost, "a/b.com", 5}, {"a/b.com", dialIP, 1}},
	}
	overlong := []inviteDNSRecord{start}
	prev := alias
	for i := 1; i <= 8; i++ {
		next := fmt.Sprintf("%d.example", i)
		overlong = append(overlong, inviteDNSRecord{prev, next, 5})
		prev = next
	}
	bad = append(bad, append(overlong, inviteDNSRecord{prev, dialIP, 1}))
	for _, records := range bad {
		for _, kind := range []int{1, 28} {
			if ips := inviteAddresses(records, dialHost, kind); len(ips) > 0 {
				t.Errorf("accepted unsafe alias chain %v", records)
			}
		}
	}
}

func TestInviteDialHonorsProxy(t *testing.T) {
	p := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "CONNECT" || r.RequestURI != dialHost+":443" {
			t.Error("expected CONNECT without invite path")
		}
		http.Error(w, "unavailable", http.StatusForbidden)
	}))
	defer p.Close()
	d := inviteTransport{
		proxy: func(*http.Request) (*url.URL, error) { return url.Parse(p.URL) },
		tcp: func(ctx context.Context, network, addr string) (net.Conn, error) {
			if addr != p.Listener.Addr().String() {
				return nil, fmt.Errorf("unexpected dial: %s", addr)
			}
			return (&net.Dialer{}).DialContext(ctx, network, addr)
		},
	}
	if _, err := d.dial(context.Background(), dialOrigin, dialRoute+"play"); err != errInviteDial {
		t.Error("proxy failure must be terminal", err)
	}
}

func TestInviteDialIPv6AndCancel(t *testing.T) {
	const ip6 = "2606:4700::1111"
	d := inviteTransport{
		lookup: noLocalDNS, proxy: noInviteProxy,
		dns: dnsStub(func(r *http.Request) (*http.Response, error) {
			if r.URL.Query().Get("type") == "A" {
				return dnsResponse(`{"Status":3}`), nil
			}
			body := strings.ReplaceAll(sampleDNS, `"type":1`, `"type":28`)
			return dnsResponse(strings.Replace(body, dialIP, ip6, 1)), nil
		}),
	}
	var target string
	d.tcp = func(ctx context.Context, network, addr string) (net.Conn, error) {
		target = addr
		return nil, errors.New("fixture has no network")
	}
	if _, err := d.dial(context.Background(), dialOrigin, dialRoute+"play"); err != errInviteDial || target != net.JoinHostPort(ip6, "443") {
		t.Errorf("IPv6 fallback failed: %s %v", target, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	d.dns = dnsStub(func(req *http.Request) (*http.Response, error) {
		cancel()
		<-req.Context().Done()
		return nil, req.Context().Err()
	})
	if _, err := d.dial(ctx, dialOrigin, dialRoute+"check"); !errors.Is(err, context.Canceled) {
		t.Error("cancellation lost", err)
	}
}
