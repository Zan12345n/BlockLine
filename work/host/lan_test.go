package main

import (
	"fmt"
	"net/netip"
	"strings"
	"testing"
	"time"
)

// All fixtures are local data. No live sockets are opened for these tests.
func TestLanMaxPacket(t *testing.T) {
	var rooms []Listing
	for i := 0; i < 17; i++ {
		rooms = append(rooms, Listing{ID: fmt.Sprintf("%012x", i), Name: strings.Repeat("X", 22), Host: strings.Repeat("Y", 22), Map: i % mapCount, Mode: 1, Level: i % 4, Phase: "playing", Count: 10})
	}
	remote := netip.MustParseAddr("10.21.15.8")
	packet := lanEncode(65535, rooms)
	if len(packet) > lanMaxBytes {
		t.Fatalf("oversized packet %d", len(packet))
	}
	decoded, ok := lanDecode(packet, remote)
	if !ok || len(decoded) != 16 {
		t.Fatalf("valid list length %d", len(decoded))
	}
	for i, r := range decoded {
		rooms[i].Address = "http://10.21.15.8:65535"
		if r != rooms[i] {
			t.Fatalf("remote listing differs %#v", r)
		}
	}
	if len(lanEncode(65535, decoded)) != len(lanHeader)+5 {
		t.Fatal("remote rooms should not be advertised")
	}
}

func TestLanRejectInvalid(t *testing.T) {
	remote := netip.MustParseAddr("10.2.2.22")
	valid := "BLOCKLINE/1 3456\n012345abcdef|A|B|0|1|1|waiting"
	if _, ok := lanDecode([]byte(valid), remote); !ok {
		t.Fatal("fixture")
	}
	invalid := []string{"not a beacon", valid + "\n", valid + "|injected", valid + valid, valid + strings.Repeat(" ", 1232), valid + "\n" + strings.Split(valid, "\n")[1]}
	for _, bad := range []string{"|17|", "|2x|", "|101|", "|03x|"} {
		invalid = append(invalid, strings.Replace(valid, "|0|", bad, 1))
	}
	for _, pair := range [][2]string{{"3456\n", "80\n"}, {"3456\n", "65536\n"}, {"|B|", "|   |"}, {"|A|", "|<script>|"}, {"|A|", "|\t|"}, {"|A|", "|12345678901234567890123|"}, {"|0|", "|2|"}, {"|1|", "|4|"}, {"|1|waiting", "|11|waiting"}, {"abcdef", "abcdez"}, {"waiting", "nope"}} {
		invalid = append(invalid, strings.Replace(valid, pair[0], pair[1], 1))
	}
	for _, packet := range invalid {
		if _, ok := lanDecode([]byte(packet), remote); ok {
			t.Errorf("accepted malformed packet %q", packet)
		}
	}
}

func TestLanAcceptAndExpire(t *testing.T) {
	subnet := netip.MustParsePrefix("192.168.1.20/24")
	local := map[netip.Addr]bool{subnet.Addr(): true}
	for _, ep := range []string{"192.168.1.0:47837", "192.168.1.255:47837", "192.168.1.20:47837", "192.168.2.22:47837", "192.168.1.30:47127", "1.2.3.4:47837", "[fd12::1]:47837"} {
		if lanAllowed(netip.MustParseAddrPort(ep), subnet, local) {
			t.Errorf("unexpected source %s", ep)
		}
	}
	peer := netip.MustParseAddrPort("192.168.1.30:47837")
	if !lanAllowed(peer, subnet, local) {
		t.Fatal("valid remote rejected")
	}
	d := &lanDirectory{entries: map[netip.Addr]lanEntry{}}
	now := time.Now()
	rows := []Listing{{ID: "012345abcdef"}}
	d.update(peer.Addr(), rows, now)
	if len(d.list(now)) != 1 || len(d.list(now.Add(lanTTL))) != 0 {
		t.Fatal("expiry")
	}
	d.update(peer.Addr(), rows, now)
	d.update(peer.Addr(), nil, now)
	if len(d.list(now)) != 0 {
		t.Fatal("withdrawal")
	}
}
