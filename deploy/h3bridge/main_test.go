package main

import (
	"bytes"
	"testing"
)

func TestReadHello(t *testing.T) {
	ok, err := readHello(bytes.NewReader(append([]byte{0, 11}, "lb.v1,lbt.x"...)))
	if err != nil || len(ok) != 2 || ok[1] != "lbt.x" {
		t.Fatal(ok, err)
	}
	for _, bad := range [][]byte{{0, 0}, {0xff, 0xff}, append([]byte{0, 5}, "a\r\nb:"...), append([]byte{0, 3}, "a,,"...), {0, 9, 'a'}} {
		if _, err := readHello(bytes.NewReader(bad)); err == nil {
			t.Fatalf("accepted %q", bad)
		}
	}
}

func TestLimiter(t *testing.T) {
	l := &limiter{perIP: map[string]int{}}
	for i := 0; i < maxPerIP; i++ {
		if !l.take("a") {
			t.Fatal("refused early")
		}
	}
	if l.take("a") || !l.take("b") {
		t.Fatal("per address limit")
	}
	l.give("a")
	if !l.take("a") {
		t.Fatal("not given back")
	}
}
