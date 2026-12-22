// Limitless HTTP/3 bridge (EN-7), GNU AGPLv3 like the rest of this repository (see /LICENSE).
// A browser opens one WebTransport session on UDP 443. Every bidirectional stream in it stands for one WISP WebSocket: the bridge opens
// the matching WebSocket to relaygate and copies messages both ways. relaygate stays the only judge (Origin, token, caps, fair share,
// metering, kill switch): the bridge never reads WISP frames and logs no address, token or destination.
//
// Stream format, big endian:
//   client first:  u16 length, then the subprotocols as text, comma separated ("lb.v1,lbt.<token>")
//   bridge answer: one byte 1 once relaygate accepted
//   then, both ways: u32 length, then one binary message. Length 0xFFFFFFFF = close: u16 code follows, then the stream ends.
package main

import (
	"context"
	"crypto/tls"
	"encoding/binary"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
	"github.com/quic-go/quic-go"
	"github.com/quic-go/quic-go/http3"
	"github.com/quic-go/webtransport-go"
)

const (
	maxMsg       = 4 << 20
	maxHello     = 4096
	maxStreams   = 16  // per session; relaygate allows fewer sockets per member anyway
	maxPerIP     = 256 // sessions; classmates share one school address
	maxSessions  = 1024
	closeMark    = 0xFFFFFFFF
	helloTimeout = 10 * time.Second
)

func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

// certs reloads the certificate when certbot renews it (file time changes), at most one check a minute.
type certs struct {
	cert, key string
	mu        sync.Mutex
	cur       *tls.Certificate
	mod       time.Time
	next      time.Time
}

func (c *certs) get(*tls.ClientHelloInfo) (*tls.Certificate, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.cur != nil && time.Now().Before(c.next) {
		return c.cur, nil
	}
	c.next = time.Now().Add(time.Minute)
	st, err := os.Stat(c.cert)
	if err == nil && (c.cur == nil || !st.ModTime().Equal(c.mod)) {
		var k tls.Certificate
		if k, err = tls.LoadX509KeyPair(c.cert, c.key); err == nil {
			c.cur, c.mod = &k, st.ModTime()
		}
	}
	if c.cur == nil {
		return nil, err
	}
	return c.cur, nil
}

type limiter struct {
	mu    sync.Mutex
	total int
	perIP map[string]int
}

func (l *limiter) take(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.total >= maxSessions || l.perIP[ip] >= maxPerIP {
		return false
	}
	l.total++
	l.perIP[ip]++
	return true
}

func (l *limiter) give(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.total--
	if l.perIP[ip]--; l.perIP[ip] <= 0 {
		delete(l.perIP, ip)
	}
}

func readHello(r io.Reader) ([]string, error) {
	var h [2]byte
	if _, err := io.ReadFull(r, h[:]); err != nil {
		return nil, err
	}
	n := int(binary.BigEndian.Uint16(h[:]))
	if n == 0 || n > maxHello {
		return nil, errors.New("bad hello")
	}
	b := make([]byte, n)
	if _, err := io.ReadFull(r, b); err != nil {
		return nil, err
	}
	p := strings.Split(string(b), ",")
	for _, x := range p { // header injection: subprotocol tokens only
		if x == "" || strings.ContainsFunc(x, func(c rune) bool { return c <= ' ' || c >= 0x7f || strings.ContainsRune("()<>@,;:\\\"/[]?={}", c) }) {
			return nil, errors.New("bad hello")
		}
	}
	return p, nil
}

func writeClose(w io.Writer, code int) {
	var b [6]byte
	binary.BigEndian.PutUint32(b[:4], closeMark)
	binary.BigEndian.PutUint16(b[4:], uint16(code))
	_, _ = w.Write(b[:])
}

func serveStream(ctx context.Context, st *webtransport.Stream, target, origin, ip string) {
	defer st.Close()
	defer st.CancelRead(0)
	_ = st.SetReadDeadline(time.Now().Add(helloTimeout))
	protos, err := readHello(st)
	if err != nil {
		return
	}
	_ = st.SetReadDeadline(time.Time{})
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	dctx, dcancel := context.WithTimeout(ctx, helloTimeout)
	defer dcancel()
	ws, res, err := websocket.Dial(dctx, target, &websocket.DialOptions{
		Subprotocols:    protos,
		CompressionMode: websocket.CompressionDisabled,
		HTTPHeader:      http.Header{"Origin": {origin}, "X-Real-Ip": {ip}, "X-Forwarded-For": {ip}},
	})
	if err != nil {
		code := 1006
		if res != nil {
			code = 4000 + res.StatusCode // 4403, 4429: the page sees the same refusals as on a WebSocket
		}
		writeClose(st, code)
		return
	}
	defer ws.CloseNow()
	ws.SetReadLimit(maxMsg)
	if _, err := st.Write([]byte{1}); err != nil {
		return
	}
	go func() { // client to relay
		defer cancel()
		var h [4]byte
		buf := make([]byte, 64<<10)
		for {
			if _, err := io.ReadFull(st, h[:]); err != nil {
				return
			}
			n := binary.BigEndian.Uint32(h[:])
			if n > maxMsg { // also the close mark
				return
			}
			if int(n) > len(buf) {
				buf = make([]byte, n)
			}
			if _, err := io.ReadFull(st, buf[:n]); err != nil {
				return
			}
			if err := ws.Write(ctx, websocket.MessageBinary, buf[:n]); err != nil {
				return
			}
		}
	}()
	out := make([]byte, 4, 64<<10) // relay to client: one write per message
	for {
		_, r, err := ws.Reader(ctx)
		if err == nil {
			out = out[:4]
			for err == nil {
				if len(out) == cap(out) {
					out = append(out, 0)[:len(out)]
				}
				var n int
				n, err = r.Read(out[len(out):cap(out)])
				out = out[:len(out)+n]
			}
			if err == io.EOF {
				binary.BigEndian.PutUint32(out[:4], uint32(len(out)-4))
				if _, err = st.Write(out); err == nil {
					continue
				}
			}
		}
		code := int(websocket.CloseStatus(err))
		if code < 0 {
			code = 1006
		}
		writeClose(st, code)
		return
	}
}

func main() {
	target := env("RELAY_WS", "ws://relaygate:8080/wisp/")
	crt := &certs{cert: env("CERT", ""), key: env("KEY", "")}
	if _, err := crt.get(nil); err != nil {
		log.Fatal("certificate: ", err)
	}
	lim := &limiter{perIP: map[string]int{}}
	mux := http.NewServeMux()
	srv := &webtransport.Server{
		H3: &http3.Server{
			Addr:      env("LISTEN", ":443"),
			Handler:   mux,
			TLSConfig: http3.ConfigureTLSConfig(&tls.Config{MinVersion: tls.VersionTLS13, GetCertificate: crt.get}),
			QUICConfig: &quic.Config{
				MaxIdleTimeout: 30 * time.Second, KeepAlivePeriod: 12 * time.Second,
				MaxIncomingStreams: maxStreams + 4, EnableDatagrams: true, EnableStreamResetPartialDelivery: true,
				MaxStreamReceiveWindow: 4 << 20, MaxConnectionReceiveWindow: 8 << 20,
			},
		},
		CheckOrigin: func(*http.Request) bool { return true }, // relaygate checks the Origin we pass on, per stream
	}
	webtransport.ConfigureHTTP3Server(srv.H3)
	mux.HandleFunc("/wt", func(w http.ResponseWriter, r *http.Request) {
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		if !lim.take(ip) {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		defer lim.give(ip)
		origin := r.Header.Get("Origin")
		sess, err := srv.Upgrade(w, r)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		defer sess.CloseWithError(0, "")
		var live atomic.Int32
		idle := time.AfterFunc(helloTimeout, func() { sess.CloseWithError(0, "") }) // a session nobody uses does not stay
		defer idle.Stop()
		for {
			st, err := sess.AcceptStream(sess.Context())
			if err != nil {
				return
			}
			if live.Add(1) > maxStreams {
				live.Add(-1)
				st.CancelRead(0)
				st.CancelWrite(0)
				continue
			}
			idle.Stop()
			go func() {
				defer func() {
					if live.Add(-1) == 0 {
						idle.Reset(60 * time.Second)
					}
				}()
				serveStream(sess.Context(), st, target, origin, ip)
			}()
		}
	})
	log.Print("h3bridge: listening")
	log.Fatal(srv.ListenAndServe())
}
