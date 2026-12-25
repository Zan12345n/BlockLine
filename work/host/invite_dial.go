package main

// The guest's "join by link" action and the host's proof check both use this
// dialer so they can work independently of the browser's DNS cache.
import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

var (
	errInviteDNS      = errors.New("invite hostname unavailable")
	errInviteResolver = errors.New("invite DNS services unavailable")
	errInviteExpired  = errors.New("invite no longer available")
	errInviteDial     = errors.New("could not connect to invite")
	inviteDialPath    = regexp.MustCompile(`^/i/[0-9a-f]{48}/(play|check)$`)
)

// Keep the networking dependencies per call. Tests can exercise the entire
// fallback and TLS handshake without changing the machine's DNS or trust store.
type inviteTransport struct {
	lookup func(context.Context, string, string) ([]netip.Addr, error)
	dns    http.RoundTripper
	proxy  func(*http.Request) (*url.URL, error)
	tcp    func(context.Context, string, string) (net.Conn, error)
	roots  *x509.CertPool
}

func dialInvite(ctx context.Context, origin, path string) (*websocket.Conn, error) {
	d := inviteTransport{
		lookup: net.DefaultResolver.LookupNetIP,
		dns:    http.DefaultTransport,
		proxy:  http.ProxyFromEnvironment,
		tcp:    (&net.Dialer{Timeout: 2500 * time.Millisecond}).DialContext,
	}
	return d.dial(ctx, origin, path)
}

func (d inviteTransport) dial(ctx context.Context, origin, path string) (*websocket.Conn, error) {
	if !validOrigin(origin) || !inviteDialPath.MatchString(path) {
		return nil, errInviteDial
	}
	ctx, cancel := context.WithTimeout(ctx, 13*time.Second)
	defer cancel()
	host := strings.TrimPrefix(origin, "https://")
	proxy, err := d.proxy(&http.Request{URL: &url.URL{Scheme: "https", Host: host}})
	if err != nil {
		return nil, errInviteDial
	}

	// Only the TCP destination changes. Keep the original SNI, certificate
	// hostname, HTTP Host and Origin throughout the upgrade. Never follow a
	// redirect with the private invite path.
	ws := websocket.Dialer{TLSClientConfig: &tls.Config{
		MinVersion: tls.VersionTLS12, ServerName: host, RootCAs: d.roots,
	}}
	if proxy != nil {
		// A configured proxy handles name resolution. Never bypass it by
		// making a direct connection if CONNECT or proxy resolution fails.
		ws.Proxy = http.ProxyURL(proxy)
	}
	var stopClose func() bool
	ws.NetDialContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		var c net.Conn
		var e error
		if proxy != nil {
			c, e = d.tcp(ctx, network, addr)
		} else if addr == host+":443" && network == "tcp" {
			c, e = d.direct(ctx, host)
		} else {
			return nil, errInviteDial
		}
		if e == nil {
			stopClose = context.AfterFunc(ctx, func() { c.Close() })
		}
		return c, e
	}
	conn, res, err := ws.DialContext(ctx, "wss://"+host+path, http.Header{"Origin": {origin}})
	if stopClose != nil {
		stopClose()
	}
	if res != nil && res.Body != nil {
		res.Body.Close()
	}
	if err == nil {
		return conn, nil
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if errors.Is(err, errInviteDNS) {
		return nil, errInviteDNS
	}
	if errors.Is(err, errInviteResolver) {
		return nil, errInviteResolver
	}
	if res != nil {
		switch res.StatusCode {
		case http.StatusNotFound, http.StatusGone, 530: // Cloudflare tunnel unavailable.
			return nil, errInviteExpired
		}
	}
	// Transport errors may contain sensitive URLs or proxy details.
	return nil, errInviteDial
}

func (d inviteTransport) direct(ctx context.Context, host string) (net.Conn, error) {
	local, cancel := context.WithTimeout(ctx, 3*time.Second)
	ips, err := d.lookup(local, "ip", host)
	cancel()
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if err != nil || len(ips) == 0 {
		// Only send the public hostname. The private path and room ID never
		// enter the DNS request, browser history or a secondary host.
		ips, err = d.secureLookup(ctx, host)
		if err != nil {
			return nil, err
		}
	}
	// Dial exactly the checked numeric results. Resolving a second time here
	// would reintroduce the failing resolver and allow DNS rebinding.
	var v4, v6 []netip.Addr
	for _, ip := range ips {
		ip = ip.Unmap()
		if !invitePublicIP(ip) {
			continue
		}
		if ip.Is4() {
			v4 = append(v4, ip)
		} else {
			v6 = append(v6, ip)
		}
	}
	if len(v4)+len(v6) == 0 {
		return nil, errInviteDNS
	}
	for i := 0; i < 2; i++ {
		for _, family := range [][]netip.Addr{v4, v6} {
			if i >= len(family) {
				continue
			}
			addr := net.JoinHostPort(family[i].String(), "443")
			if c, e := d.tcp(ctx, "tcp", addr); e == nil {
				return c, nil
			}
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
		}
	}
	return nil, errInviteDial
}

// IsGlobalUnicast alone also accepts private, shared, documentation and
// reserved addresses. Restrict IPv6 to public allocations, excluding transition
// mechanisms that can embed a different destination.
var inviteNonPublic = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"), netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"), netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("192.88.99.0/24"), netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("198.51.100.0/24"), netip.MustParsePrefix("203.0.113.0/24"),
	netip.MustParsePrefix("240.0.0.0/4"), netip.MustParsePrefix("2001::/23"),
	netip.MustParsePrefix("2001:db8::/32"), netip.MustParsePrefix("2002::/16"),
	netip.MustParsePrefix("3fff::/20"),
}
var inviteIPv6 = netip.MustParsePrefix("2000::/3")

func invitePublicIP(ip netip.Addr) bool {
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.Zone() != "" || (ip.Is6() && !inviteIPv6.Contains(ip)) {
		return false
	}
	for _, prefix := range inviteNonPublic {
		if prefix.Contains(ip) {
			return false
		}
	}
	return true
}

// Keep the total encrypted lookup budget unchanged. Each provider sees only
// the temporary hostname. Ask Google only if Cloudflare has no usable answer.
const (
	cloudflareDNS = "https://cloudflare-dns.com/dns-query"
	googleDNS     = "https://dns.google/resolve"
)

type inviteDNSAnswer struct {
	addresses []netip.Addr
	answered  bool // valid DNS reply, including a negative response
}

func (d inviteTransport) secureLookup(ctx context.Context, host string) ([]netip.Addr, error) {
	secure, stop := context.WithTimeout(ctx, 3500*time.Millisecond)
	defer stop()
	failure := errInviteResolver
	for _, provider := range []string{cloudflareDNS, googleDNS} {
		if secure.Err() != nil {
			break
		}
		query, cancel := context.WithTimeout(secure, 2*time.Second)
		results := make(chan inviteDNSAnswer, 2)
		for _, kind := range []string{"A", "AAAA"} {
			go func() { results <- d.query(query, provider, host, kind) }()
		}
		var ips []netip.Addr
		for range 2 {
			reply := <-results
			if reply.answered {
				failure = errInviteDNS
			}
			ips = append(ips, reply.addresses...)
		}
		cancel()
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if len(ips) > 0 {
			return ips, nil
		}
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	return nil, failure
}

type inviteDNSRecord struct {
	Name, Data string
	Type       int
}

func (d inviteTransport) query(ctx context.Context, provider, host, kind string) inviteDNSAnswer {
	req, err := http.NewRequestWithContext(ctx, "GET", provider+"?name="+url.QueryEscape(host)+"&type="+kind, nil)
	if err != nil {
		return inviteDNSAnswer{}
	}
	req.Header.Set("Accept", "application/dns-json")
	res, err := d.dns.RoundTrip(req) // One request, no redirects.
	if err != nil {
		return inviteDNSAnswer{}
	}
	defer res.Body.Close()
	media, _, err := mime.ParseMediaType(res.Header.Get("Content-Type"))
	if res.StatusCode != http.StatusOK || err != nil || (media != "application/dns-json" && media != "application/json") {
		return inviteDNSAnswer{}
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, 16385))
	if err != nil || len(body) > 16384 {
		return inviteDNSAnswer{}
	}
	var result struct {
		Status           *int
		TC               bool
		Question, Answer []inviteDNSRecord
	}
	if json.Unmarshal(body, &result) != nil || result.Status == nil || result.TC {
		return inviteDNSAnswer{}
	}
	if *result.Status == 3 {
		return inviteDNSAnswer{answered: true}
	} // NXDOMAIN
	want := 1
	if kind == "AAAA" {
		want = 28
	}
	if *result.Status != 0 || len(result.Question) != 1 || result.Question[0].Type != want || dnsName(result.Question[0].Name) != host {
		return inviteDNSAnswer{}
	}
	return inviteDNSAnswer{addresses: inviteAddresses(result.Answer, host, want), answered: true}
}

var dnsLabel = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$`)

func dnsName(raw string) string {
	name := strings.TrimSuffix(raw, ".")
	if len(name) > 253 {
		return ""
	}
	for _, label := range strings.Split(name, ".") {
		if !dnsLabel.MatchString(label) {
			return ""
		}
	}
	return strings.ToLower(name)
}

// Walk only CNAME records rooted in the original question, using the same
// response regardless of record order. Never request an alias separately or
// use its name for TLS. Reject conflicting data and cycles.
func inviteAddresses(records []inviteDNSRecord, host string, want int) []netip.Addr {
	name := host
	seen := map[string]bool{}
	for hops := 0; hops <= 8; hops++ {
		if seen[name] {
			return nil
		}
		seen[name] = true
		var ips []netip.Addr
		var next string
		hasAddress := false
		for _, r := range records {
			if dnsName(r.Name) != name {
				continue
			}
			switch r.Type {
			case 5:
				alias := dnsName(r.Data)
				if alias == "" || (next != "" && next != alias) {
					return nil
				}
				next = alias
			case 1, 28:
				hasAddress = true
				ip, err := netip.ParseAddr(r.Data)
				if r.Type == want && err == nil && ip.Is4() == (want == 1) && !ip.Is4In6() && invitePublicIP(ip) {
					ips = append(ips, ip)
				}
			}
		}
		if next == "" {
			return ips
		}
		if hasAddress {
			return nil
		}
		name = next
	}
	return nil
}
