package main

// LAN discovery is optional. Players can still open the host's HTTP address if
// a firewall or access point blocks multicast. No probes or unicast replies.
import (
	"fmt"
	"net"
	"net/netip"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	lanPort     = 47837
	lanHeader   = "BLOCKLINE/1 "
	lanMaxBytes = 1232
	lanTTL      = 6 * time.Second
	lanMaxRooms = 16
)

type lanAdapter struct {
	iface  net.Interface
	subnet netip.Prefix // includes local address
}

func lanAdapters() []lanAdapter {
	var out []lanAdapter
	ifaces, _ := net.Interfaces()
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&(net.FlagLoopback|net.FlagPointToPoint) != 0 {
			continue
		}
		addresses, _ := iface.Addrs()
		for _, address := range addresses {
			p, err := netip.ParsePrefix(address.String())
			if err != nil || !p.Addr().Is4() {
				continue
			}
			// ListenMulticastUDP chooses the first IPv4 address on some platforms.
			if p.Addr().IsPrivate() && p.Bits() >= 8 && p.Bits() <= 30 {
				out = append(out, lanAdapter{iface, p})
			}
			break
		}
	}
	return out
}

func lanOrigin(addr netip.Addr, port int) string {
	return "http://" + netip.AddrPortFrom(addr, uint16(port)).String()
}

func localURLs(port int) []string {
	var urls []string
	if port <= 0 || port > 65535 {
		return urls
	}
	for _, a := range lanAdapters() {
		urls = append(urls, lanOrigin(a.subnet.Addr(), port))
	}
	return urls
}

var lanID = regexp.MustCompile(`^[a-f0-9]{12}$`)
var lanName = regexp.MustCompile(`^[a-zA-Z0-9 _-]{1,22}$`)

func lanValid(r Listing) bool {
	switch r.Phase {
	case "waiting", "loading", "playing", "results":
	default:
		return false
	}
	return r.Map >= 0 && r.Map < mapCount && r.Mode >= 0 && r.Mode < modeCount && r.Level >= 0 && r.Level <= maxBotLevel &&
		r.Count >= 1 && r.Count <= 10 && lanID.MatchString(r.ID) &&
		lanName.MatchString(r.Name) && lanName.MatchString(r.Host) &&
		strings.TrimSpace(r.Name) != "" && strings.TrimSpace(r.Host) != ""
}

// A complete list fits in one datagram even for 16 rooms with max-length names.
// A header alone withdraws the sender's previous announcements.
func lanEncode(port int, rooms []Listing) []byte {
	var buf strings.Builder
	fmt.Fprintf(&buf, "%s%d", lanHeader, port)
	n := 0
	for _, r := range rooms {
		if r.Address != "" || !lanValid(r) {
			continue
		}
		// Append a single map digit to the mode to fit all 16 rooms within
		// the LAN packet limit. Original Pier 7 beacons use just the mode.
		fmt.Fprintf(&buf, "\n%s|%s|%s|%d%d|%d|%d|%s", r.ID, r.Name, r.Host, r.Mode, r.Map, r.Level, r.Count, r.Phase)
		n++
		if n == lanMaxRooms {
			break
		}
	}
	return []byte(buf.String())
}

func lanDecode(data []byte, from netip.Addr) ([]Listing, bool) {
	if len(data) > lanMaxBytes || !from.Is4() || !from.IsPrivate() {
		return nil, false
	}
	raw, ok := strings.CutPrefix(string(data), lanHeader)
	if !ok {
		return nil, false
	}
	parts := strings.SplitN(raw, "\n", lanMaxRooms+2)
	if len(parts) > lanMaxRooms+1 {
		return nil, false
	}
	port, err := strconv.Atoi(parts[0])
	if err != nil || port < 1024 || port > 65535 || parts[0] != strconv.Itoa(port) {
		return nil, false
	}
	// Never take hostnames, URLs or player IDs for connection routing from the wire.
	address := lanOrigin(from, port)
	rows := make([]Listing, 0, len(parts)-1)
	ids := make(map[string]bool)
	for _, line := range parts[1:] {
		f := strings.SplitN(line, "|", 8)
		if len(f) != 7 || ids[f[0]] || (len(f[3]) != 1 && len(f[3]) != 2) || len(f[4]) != 1 {
			return nil, false
		}
		count, err := strconv.Atoi(f[5])
		if err != nil || strconv.Itoa(count) != f[5] {
			return nil, false
		}
		r := Listing{ID: f[0], Name: f[1], Host: f[2], Mode: int(f[3][0]) - '0', Level: int(f[4][0]) - '0', Count: count, Phase: f[6], Address: address}
		if len(f[3]) == 2 {
			r.Map = int(f[3][1]) - '0'
		}
		if !lanValid(r) {
			return nil, false
		}
		rows = append(rows, r)
		ids[r.ID] = true
	}
	return rows, true
}

type lanEntry struct {
	expires time.Time
	rows    []Listing
}

type lanDirectory struct {
	sync.Mutex
	entries map[netip.Addr]lanEntry
}

func (d *lanDirectory) update(addr netip.Addr, rows []Listing, now time.Time) {
	d.Lock()
	defer d.Unlock()
	if len(rows) == 0 {
		delete(d.entries, addr)
		return
	}
	if _, known := d.entries[addr]; !known && len(d.entries) >= 64 {
		return
	}
	d.entries[addr] = lanEntry{now.Add(lanTTL), rows}
}

func (d *lanDirectory) list(now time.Time) []Listing {
	var result []Listing
	d.Lock()
	for ip, e := range d.entries {
		if !now.Before(e.expires) {
			delete(d.entries, ip)
			continue
		}
		result = append(result, e.rows...)
	}
	d.Unlock()
	sort.Slice(result, func(i, j int) bool {
		if result[i].Address == result[j].Address {
			return result[i].ID < result[j].ID
		}
		return result[i].Address < result[j].Address
	})
	return result
}

func lanAllowed(peer netip.AddrPort, subnet netip.Prefix, local map[netip.Addr]bool) bool {
	ip := peer.Addr()
	if peer.Port() != lanPort || !ip.Is4() || !ip.IsPrivate() || local[ip] || !subnet.Contains(ip) {
		return false
	}
	// Ignore network and broadcast addresses.
	a := ip.As4()
	bits := uint32(a[0])<<24 | uint32(a[1])<<16 | uint32(a[2])<<8 | uint32(a[3])
	mask := ^uint32(0) >> subnet.Bits()
	return bits&mask != 0 && bits&mask != mask
}

func startDiscovery(port int, local func() []Listing) func() []Listing {
	none := func() []Listing { return nil }
	if port < 1024 || port > 65535 || local == nil {
		return none
	}
	group := &net.UDPAddr{IP: net.IPv4(239, 255, 42, 71), Port: lanPort}
	self := map[netip.Addr]bool{}
	adapters := lanAdapters()
	for _, a := range adapters {
		self[a.subnet.Addr()] = true
	}
	cache := &lanDirectory{entries: map[netip.Addr]lanEntry{}}
	var sockets []*net.UDPConn
	for _, a := range adapters {
		if a.iface.Flags&net.FlagMulticast == 0 {
			continue
		}
		conn, err := net.ListenMulticastUDP("udp4", &a.iface, group)
		if err != nil {
			continue
		}
		sockets = append(sockets, conn)
		go func(c *net.UDPConn, subnet netip.Prefix) {
			var buf [lanMaxBytes + 1]byte
			for {
				n, peer, err := c.ReadFromUDPAddrPort(buf[:])
				if err != nil {
					// Windows can report an oversized datagram as a read error.
					if n > lanMaxBytes {
						continue
					}
					if e, ok := err.(net.Error); ok && e.Timeout() {
						continue
					}
					time.Sleep(200 * time.Millisecond)
					continue
				}
				if !lanAllowed(peer, subnet, self) {
					continue
				}
				if rows, ok := lanDecode(buf[:n], peer.Addr()); ok {
					cache.update(peer.Addr(), rows, time.Now())
				}
			}
		}(conn, a.subnet)
	}
	if len(sockets) == 0 {
		return none
	}
	go func() {
		ticker := time.NewTicker(1500 * time.Millisecond)
		active := false
		for range ticker.C {
			rooms := local()
			if len(rooms) == 0 && !active {
				continue
			}
			active = len(rooms) > 0
			packet := lanEncode(port, rooms)
			for _, c := range sockets {
				_ = c.SetWriteDeadline(time.Now().Add(150 * time.Millisecond))
				_, _ = c.WriteToUDP(packet, group)
			}
		}
	}()
	return func() []Listing { return cache.list(time.Now()) }
}
