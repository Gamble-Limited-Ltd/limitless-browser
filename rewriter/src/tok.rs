// Line-for-line port of app/tokrw.js (CL-15) onto UTF-8 bytes; same license as this repo (AGPL-3.0, see LICENSE).
// Err = unsure (the JS returns null or throws), Ok(None) = unchanged. Output must equal the JS byte for byte
// (tests/unit/tokwasm.test.mjs): change both files together. Input is valid UTF-8 (TextEncoder of a well-formed string).
const IDT: u8 = 1; const PUN: u8 = 2; const STR: u8 = 3; const TPL: u8 = 4; const REG: u8 = 5; const NUM: u8 = 6;
const NONE: usize = usize::MAX;
struct T { k: u8, s: usize, e: usize, p: usize, m: usize }
struct Ed { s: usize, e: usize, t: &'static str }
struct C<'a> { b: &'a [u8], t: Vec<T>, stk: Vec<(usize, bool)> }
struct R { start: usize, obj_end: usize, sc: bool, seq: bool }

fn at(b: &[u8], i: usize) -> u8 { if i < b.len() { b[i] } else { 0 } }
fn idc(c: u8) -> bool { c.is_ascii_alphanumeric() || c == b'$' || c == b'_' }
/// byte length of the non-ASCII whitespace starting at i, 0 if none
fn uws(b: &[u8], i: usize) -> usize {
    match (at(b, i), at(b, i + 1), at(b, i + 2)) {
        (0xc2, 0xa0, _) => 2,
        (0xef, 0xbb, 0xbf) | (0xe1, 0x9a, 0x80) | (0xe3, 0x80, 0x80) | (0xe2, 0x81, 0x9f) => 3,
        (0xe2, 0x80, x) if (0x80..=0x8a).contains(&x) || x == 0xa8 || x == 0xa9 || x == 0xaf => 3,
        _ => 0,
    }
}
fn part(b: &[u8], i: usize) -> bool { i < b.len() && if b[i] < 128 { idc(b[i]) } else { b[i] < 0xc0 || uws(b, i) == 0 } }
/// JS `\u{H+}` or `\uHHHH` at b[i] (the backslash): (code point, bytes used). Code points above u32 saturate.
fn uesc(b: &[u8], i: usize) -> Option<(u32, usize)> {
    if at(b, i) != b'\\' || at(b, i + 1) != b'u' { return None; }
    if at(b, i + 2) == b'{' {
        let z = b[i + 3..].iter().position(|x| !x.is_ascii_hexdigit())?;
        if z == 0 || b[i + 3 + z] != b'}' { return None; }
        return Some((hex(&b[i + 3..i + 3 + z]), z + 4));
    }
    let h = b.get(i + 2..i + 6)?;
    h.iter().all(|x| x.is_ascii_hexdigit()).then(|| (hex(h), 6))
}
fn hex(h: &[u8]) -> u32 { h.iter().fold(0u32, |v, &x| v.saturating_mul(16).saturating_add((x as char).to_digit(16).unwrap_or(0))) }
fn push_cp(out: &mut Vec<u8>, v: u32) {   // a lone surrogate becomes U+FFFD: neither can be part of "location"
    out.extend_from_slice(char::from_u32(v).unwrap_or('\u{fffd}').encode_utf8(&mut [0; 4]).as_bytes());
}
/// Err = String.fromCodePoint would throw
fn esc_name_is_location(raw: &[u8]) -> Result<bool, ()> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < raw.len() {
        match uesc(raw, i) {
            Some((v, len)) => { if v > 0x10ffff { return Err(()); } push_cp(&mut out, v); i += len; }
            None => { out.push(raw[i]); i += 1; }
        }
    }
    Ok(out == b"location")
}
/// Ok(true) = the string literal's value is "location"; Err = unsure (octal) or String.fromCodePoint would throw
fn str_is_location(raw: &[u8]) -> Result<bool, ()> {
    if raw.windows(2).any(|w| w[0] == b'\\' && w[1].is_ascii_digit()) { return Err(()); }
    let s = &raw[1..raw.len() - 1];
    let mut out = Vec::new();
    let mut i = 0;
    while i < s.len() {
        if s[i] != b'\\' || i + 1 >= s.len() { out.push(s[i]); i += 1; continue; }
        if let Some((v, len)) = uesc(s, i) { if v > 0x10ffff { return Err(()); } push_cp(&mut out, v); i += len; continue; }
        let c = s[i + 1];
        if c == b'x' {
            if let Some(h) = s.get(i + 2..i + 4).filter(|h| h.iter().all(|x| x.is_ascii_hexdigit())) { push_cp(&mut out, hex(h)); i += 4; continue; }
        }
        // line continuation: the character disappears (U+2028 and U+2029 included)
        if c == b'\n' || c == b'\r' { i += 2; continue; }
        if c == 0xe2 && at(s, i + 2) == 0x80 && matches!(at(s, i + 3), 0xa8 | 0xa9) { i += 4; continue; }
        out.push(match c { b'n' => b'\n', b'r' => b'\r', b't' => b'\t', b'b' => 8, b'f' => 12, b'v' => 11, x => x });
        i += 2;
    }
    Ok(out == b"location")
}
/// length in UTF-16 units, as JS counts it
fn units(b: &[u8]) -> usize { b.iter().map(|&x| if x < 0x80 { 1 } else if x < 0xc0 { 0 } else if x < 0xf0 { 1 } else { 2 }).sum() }
/// the JS prefilter of the computed-access scan: '"location"', "'location'" or /\[\s*['"][^'"]{0,40}\\/
fn may_have_computed(b: &[u8]) -> bool {
    (0..b.len()).any(|i| match b[i] {
        b'"' => b[i..].starts_with(b"\"location\""),
        b'\'' => b[i..].starts_with(b"'location'"),
        b'[' => {
            let mut j = i + 1;
            loop { let w = if matches!(at(b, j), 9..=13 | 32) { 1 } else { uws(b, j) }; if w == 0 { break; } j += w; }
            if !matches!(at(b, j), b'"' | b'\'') { return false; }
            let mut n = 0;
            j += 1;
            while j < b.len() && n <= 40 {
                match b[j] { b'\\' => return true, b'"' | b'\'' => return false, x => n += units(&[x]) }
                j += 1;
            }
            false
        }
        _ => false,
    })
}

fn kw(w: &[u8]) -> bool { matches!(w, b"break"|b"case"|b"catch"|b"class"|b"const"|b"continue"|b"debugger"|b"default"|b"delete"|b"do"|b"else"|b"enum"|b"export"|b"extends"|b"false"|b"finally"|b"for"|b"function"|b"if"|b"import"|b"in"|b"instanceof"|b"let"|b"new"|b"null"|b"return"|b"super"|b"switch"|b"throw"|b"true"|b"try"|b"typeof"|b"var"|b"void"|b"while"|b"with"|b"yield"|b"await"|b"static"|b"of"|b"async"|b"get"|b"set") }
fn re_after(w: &[u8]) -> bool { matches!(w, b"return"|b"typeof"|b"instanceof"|b"in"|b"of"|b"new"|b"delete"|b"void"|b"throw"|b"case"|b"do"|b"else"|b"yield"|b"await") }
fn expr_kw(w: &[u8]) -> bool { matches!(w, b"return"|b"typeof"|b"void"|b"delete"|b"in"|b"instanceof"|b"case"|b"throw"|b"else"|b"do") }
fn block_kw(w: &[u8]) -> bool { matches!(w, b"else"|b"do"|b"try"|b"finally") }
fn opkw(w: &[u8]) -> bool { expr_kw(w) || w == b"new" }
fn expr_pun(c: u8) -> bool { b"=(,[?+-*%<&|^!~".contains(&c) && c != 0 }
fn operand(c: u8) -> bool { c != 0 && b"=+-<>&|^~!?%*/".contains(&c) }
fn binq(c: u8) -> bool { c != 0 && b"+-*/%<>&|^?!".contains(&c) }

impl<'a> C<'a> {
    fn push(&mut self, k: u8, s: usize, e: usize) -> usize {
        let p = self.stk.last().map_or(NONE, |x| x.0);
        self.t.push(T { k, s, e, p, m: NONE });
        self.t.len() - 1
    }
    /// the JS `E[t] - S[t]` of a punctuation token: a non-ASCII space (2 or 3 bytes here) is 1
    fn len(&self, t: usize) -> usize { self.t.get(t).map_or(0, |x| if x.k == PUN && self.b[x.s] >= 128 { 1 } else { x.e - x.s }) }
    // token helpers; an out-of-range index (NONE included, via wrapping) is "no token"
    fn kind(&self, t: usize) -> u8 { self.t.get(t).map_or(0, |x| x.k) }
    fn ch(&self, t: usize) -> u8 { match self.t.get(t) { Some(x) if x.k == PUN && self.len(t) == 1 => self.b[x.s], _ => 0 } }
    fn qdot(&self, t: usize) -> bool { matches!(self.t.get(t), Some(x) if x.k == PUN && x.e - x.s == 2 && self.b[x.s] == b'?') }
    fn dot(&self, t: usize) -> bool { self.ch(t) == b'.' }
    fn anydot(&self, t: usize) -> bool { self.dot(t) || self.qdot(t) }
    fn text(&self, t: usize) -> &'a [u8] { let b = self.b; self.t.get(t).map_or(&b[0..0], |x| &b[x.s..x.e]) }
    fn word(&self, t: usize) -> &'a [u8] { if self.kind(t) == IDT { self.text(t) } else { &self.b[0..0] } }
    fn mt(&self, t: usize) -> usize { self.t.get(t).map_or(NONE, |x| x.m) }
    fn s(&self, t: usize) -> usize { self.t.get(t).map_or(self.b.len(), |x| x.s) }
    fn e(&self, t: usize) -> usize { self.t.get(t).map_or(self.b.len(), |x| x.e) }
    fn par(&self, t: usize) -> usize { self.t.get(t).map_or(NONE, |x| x.p) }
    fn nl(&self, a: usize, z: usize) -> bool {
        (a..z.min(self.b.len())).any(|i| matches!(self.b[i], b'\n' | b'\r') || (self.b[i] == 0xe2 && at(self.b, i + 1) == 0x80 && matches!(at(self.b, i + 2), 0xa8 | 0xa9)))
    }
    fn stmt_paren(&self, o: usize) -> bool {
        let w = self.word(o.wrapping_sub(1));
        matches!(w, b"if" | b"while" | b"for" | b"with") || (w == b"await" && self.word(o.wrapping_sub(2)) == b"for")
    }
    fn slash(&self) -> i32 {
        if self.t.is_empty() { return 1; }
        let t = self.t.len() - 1;
        let x = &self.t[t];
        if x.k == PUN {
            let (c, len) = (self.b[x.s], self.len(t));
            if c == b']' || (len == 2 && (c == b'+' || c == b'-')) { return 0; }
            if c == b')' { let o = x.m; return if o != NONE && o > 0 && self.stmt_paren(o) { 1 } else { 0 }; }
            if c == b'}' {
                let o = x.m;
                if o == NONE || o == 0 { return 1; }
                let p = o - 1;
                if self.kind(p) == PUN { let cp = self.ch(p); return if cp == b';' || cp == b'}' { 1 } else if expr_pun(cp) { 0 } else { -1 }; }
                if self.kind(p) == IDT { let w = self.word(p); if block_kw(w) { return 1; } if expr_kw(w) || w == b"new" { return 0; } }
                return -1;
            }
            return 1;
        }
        if x.k == IDT {
            if self.anydot(t.wrapping_sub(1)) { return 0; }
            let w = self.word(t);
            if w == b"of" || w == b"yield" || w == b"await" { return -1; }
            return if re_after(w) { 1 } else { 0 };
        }
        0
    }
    fn ends_expr(&self, b: usize) -> i32 {
        if b == NONE { return 0; }
        let k = self.kind(b);
        if k == IDT {
            if self.anydot(b.wrapping_sub(1)) { return 1; }
            let w = self.word(b);
            if w == b"this" || !kw(w) { return 1; }
            return if expr_kw(w) { 0 } else { -1 };
        }
        if k != PUN { return 1; }
        if self.len(b) != 1 { return -1; }
        match self.b[self.s(b)] { b']' => 1, b'}' => -1, b')' => { let o = self.mt(b); if o == NONE { -1 } else if self.stmt_paren(o) { 0 } else { 1 } } _ => 0 }
    }
    fn shape_of_close(&self, c: usize) -> i32 {
        let (o, a) = (self.mt(c), c.wrapping_add(1));
        if c == NONE { return -1; }
        if self.ch(a) == b'=' && self.ch(a + 1) == b'>' { return if self.nl(self.e(c), self.s(a)) { -1 } else { 1 }; }
        if self.ch(a) == b'{' {
            if self.nl(self.e(c), self.s(a)) { return -1; }
            if o != NONE && self.kind(o.wrapping_sub(1)) == IDT { return if matches!(self.word(o - 1), b"if" | b"while" | b"for" | b"switch" | b"with") { 0 } else { 1 }; }
            return -1;
        }
        0
    }
    fn list_kw(&self, comma: usize) -> i32 {
        let mut j = comma as isize;
        while j >= 0 {
            let mut u = j as usize;
            if self.kind(u) == PUN && self.len(u) == 1 {
                let c = self.b[self.s(u)];
                if matches!(c, b')' | b']' | b'}') { let o = self.mt(u); if o == NONE { return -1; } u = o; }
                else if matches!(c, b';' | b'(' | b'[' | b'{') { return 0; }
            } else if self.kind(u) == IDT {
                if matches!(self.word(u), b"var" | b"let" | b"const") && !self.dot(u.wrapping_sub(1)) { return 1; }
            }
            if u > 0 && self.ch(u - 1) != b',' && self.nl(self.e(u - 1), self.s(u)) { return -1; }
            j = u as isize - 1;
        }
        0
    }
    fn obj_ctx(&self, mut o: usize, spread: bool) -> i32 {
        for _ in 0..8 {
            let pp = o.wrapping_sub(1);
            let c = self.ch(pp);
            if spread { let z = self.mt(o); if z == NONE || self.ch(z + 1) == b'=' { return 0; } }
            if pp == NONE { return 0; }
            if self.kind(pp) == IDT {
                let w = self.word(pp);
                if self.dot(pp.wrapping_sub(1)) { return 0; }
                if matches!(w, b"var" | b"let" | b"const") { return 2; }
                return if expr_kw(w) { 1 } else { 0 };
            }
            if c != 0 && b"=?&|+-*%!~<".contains(&c) { return 1; }
            if c == b'(' || c == b',' {
                let q = self.par(o);
                if q == NONE || self.ch(q) != b'(' { return 0; }
                return match self.shape_of_close(self.mt(q)) { 1 => 2, 0 => 1, _ => 0 };
            }
            if c == b':' { let q = self.par(o); if q == NONE || self.ch(q) != b'{' { return 0; } o = q; continue; }
            return 0;
        }
        0
    }
    fn classify(&self, t: usize, prev: usize, nx: usize) -> i32 {
        let (p, q) = (self.ch(prev), self.ch(nx));
        let pk = self.kind(prev);
        let arrow = q == b'=' && self.ch(nx + 1) == b'>';
        let o = self.par(t);
        if (p == b'{' || p == b',') && (q == b'}' || q == b',') && self.ch(o) == b'{' {
            return match self.obj_ctx(o, false) { 1 => 3, 2 => 2, _ => 0 };
        }
        if pk == IDT {
            let w = self.word(prev);
            let pd = self.dot(prev.wrapping_sub(1));
            if matches!(w, b"var" | b"let" | b"const" | b"function" | b"class") && !pd { return 2; }
            if q == b'(' && matches!(w, b"get" | b"set" | b"static" | b"async") && !pd && !self.nl(self.e(prev), self.s(t)) { return 3; }
            if opkw(w) && !pd && !self.qdot(prev.wrapping_sub(1)) { return if arrow { 0 } else { 1 }; }
            return 0;
        }
        if p == b',' { let l = self.list_kw(prev); if l == 1 { return 2; } if l < 0 { return 0; } }
        if p == b'(' || p == b',' {
            if self.ch(o) != b'(' { return 0; }
            if q == b')' || q == b',' { return match self.shape_of_close(self.mt(o)) { 1 => 2, 0 => 1, _ => 0 }; }
            return if p == b'(' && binq(q) && !arrow { 1 } else { 0 };
        }
        if pk == PUN {
            let len = self.len(prev);
            if len == 3 && (q == b')' || q == b',') {
                if self.ch(o) == b'{' && q == b',' { return if self.obj_ctx(o, true) == 1 { 1 } else { 0 }; }
                if self.ch(o) != b'(' { return 0; }
                return match self.shape_of_close(self.mt(o)) { 1 => 2, 0 => 1, _ => 0 };
            }
            if len == 2 { let c = self.b[self.s(prev)]; return if c == b'+' || c == b'-' { 1 } else { 0 }; }
            if operand(p) { return if arrow || (p == b'*' && q == b'(') { 0 } else { 1 }; }
        }
        0
    }
    fn chain(&self, dot_tok: usize) -> Option<R> {
        if dot_tok == NONE || dot_tok == 0 { return None; }
        let mut j = dot_tok as isize - 1;
        let (mut sc, mut calls, mut links) = (false, 0, 0);
        let obj_end = self.e(dot_tok - 1);
        let r = |start| Some(R { start, obj_end, sc: false, seq: false });
        loop {
            if j < 0 { return None; }
            let u = j as usize;
            let (c, k) = (self.ch(u), self.kind(u));
            let done = |start, sc| Some(R { start, obj_end, sc, seq: false });
            if k == IDT {
                if self.dot(u.wrapping_sub(1)) { j -= 2; links += 1; continue; }
                if self.qdot(u.wrapping_sub(1)) { sc = true; j -= 2; links += 1; continue; }
                let w = self.word(u);
                if kw(w) && w != b"this" { return None; }
                if u >= 1 && self.word(u - 1) == b"new" {
                    if calls > 1 { return None; }
                    if u >= 2 && self.word(u - 2) == b"new" { return None; }
                    return done(if calls == 1 { self.s(u - 1) } else { self.s(u) }, sc);
                }
                return done(self.s(u), sc);
            }
            if k == STR { return done(self.s(u), sc); }
            if c == b')' || c == b']' {
                let m = self.mt(u);
                if m == NONE { return None; }
                let b = m.wrapping_sub(1);
                if self.qdot(b) { sc = true; j = b as isize - 1; if c == b')' { calls += 1; } links += 1; continue; }
                let e = self.ends_expr(b);
                if e < 0 { return None; }
                if e == 1 { if c == b')' { calls += 1; } links += 1; j = b as isize; continue; }
                if c == b']' { return done(self.s(m), sc); }
                if links > 0 { return done(self.s(m), sc); }
                let (mut f, mut l) = (m + 1, u - 1);
                while f < l && self.ch(f) == b'(' && self.mt(f) == l { f += 1; l -= 1; }
                if f > l { return None; }
                let mut seq = false;
                let mut q = f;
                while q <= l {
                    if self.ch(q) == b',' { seq = true; break; }
                    if matches!(self.ch(q), b'(' | b'[' | b'{') { let z = self.mt(q); if z == NONE { return None; } q = z; }
                    q += 1;
                }
                return r(self.s(f)).map(|mut x| { x.obj_end = self.e(l); x.seq = seq; x });
            }
            return None;
        }
    }
}

fn member(edits: &mut Vec<Ed>, r: R, ps: usize, pe: usize, br: bool) {
    edits.push(Ed { s: r.start, e: r.start, t: if r.seq { "__lbSafe((" } else { "__lbSafe(" } });
    if r.sc {
        edits.push(Ed { s: r.obj_end, e: pe, t: match (r.seq, br) { (false, false) => ")?.__lbLoc$", (true, false) => "))?.__lbLoc$", (false, true) => ")?.[\"__lbLoc$\"", (true, true) => "))?.[\"__lbLoc$\"" } });
    } else {
        edits.push(Ed { s: r.obj_end, e: r.obj_end, t: if r.seq { "))" } else { ")" } });
        edits.push(Ed { s: ps, e: pe, t: if br { "\"__lbLoc$\"" } else { "__lbLoc$" } });
    }
}

/// Ok(None) = unchanged, Err = unsure.
pub fn tok_rewrite(b: &[u8], imp: bool) -> Result<Option<Vec<u8>>, ()> {
    let n = b.len();
    let mut c = C { b, t: Vec::with_capacity(n / 4), stk: Vec::new() };
    let mut cand = Vec::new();
    let mut i = 0;
    if at(b, 0) == b'#' && at(b, 1) == b'!' { while i < n && b[i] != b'\n' { i += 1; } }
    // template chunk after ` or the closing } of a substitution
    fn tpl(c: &mut C, i: &mut usize) -> Result<(), ()> {
        let s = *i;
        let b = c.b;
        while *i < b.len() {
            let x = b[*i];
            if x == b'\\' { *i += 2; }
            else if x == b'`' { *i += 1; c.push(TPL, s.saturating_sub(1), *i); return Ok(()); }
            else if x == b'$' && at(b, *i + 1) == b'{' { c.push(TPL, s.saturating_sub(1), *i); let t = c.push(PUN, *i + 1, *i + 2); c.stk.push((t, true)); *i += 2; return Ok(()); }
            else { *i += 1; }
        }
        Err(())
    }
    while i < n {
        let x = b[i];
        if x >= 128 { let w = uws(b, i); if w > 0 { c.push(PUN, i, i + w); i += w; continue; } }   // as the JS: non-ASCII space falls to default
        if (idc(x) && !x.is_ascii_digit()) || x >= 128 || x == b'#' || x == b'\\' {
            let s = i;
            let mut esc = x == b'\\';
            i += if esc { 2 } else { 1 };
            loop { if part(b, i) { i += 1; } else if at(b, i) == b'\\' && i < n { esc = true; i += 2; } else { break; } }
            let i2 = i.min(n);
            if esc { if esc_name_is_location(&b[s..i2])? { return Err(()); } c.push(IDT, s, i2); continue; }
            let t = c.push(IDT, s, i);
            let w = &b[s..i];
            if w == b"location" || (imp && w == b"import") { cand.push(t); }
            continue;
        }
        if x.is_ascii_digit() {
            let s = i;
            i += 1;
            while i < n {
                let d = b[i];
                if idc(d) || d == b'.' { i += 1; }
                else if (d == b'+' || d == b'-') && (b[i - 1] | 32) == b'e' && !(b[s] == b'0' && (at(b, s + 1) | 32) == b'x') { i += 1; }
                else { break; }
            }
            c.push(NUM, s, i);
            continue;
        }
        match x {
            32 | 9..=13 => i += 1,
            b'"' | b'\'' => {
                let s = i;
                i += 1;
                loop { if i >= n { return Err(()); } let d = b[i]; if d == b'\\' { i += 2; } else if d == x { i += 1; break; } else if d == b'\n' || d == b'\r' { return Err(()); } else { i += 1; } }
                c.push(STR, s, i);
            }
            b'`' => { i += 1; tpl(&mut c, &mut i)?; }
            b'/' => {
                let d = at(b, i + 1);
                if d == b'/' { i += 2; while i < n && !matches!(b[i], b'\n' | b'\r') && !(b[i] == 0xe2 && at(b, i + 1) == 0x80 && matches!(at(b, i + 2), 0xa8 | 0xa9)) { i += 1; } continue; }
                if d == b'*' { let mut j = i + 2; loop { if j + 1 >= n { return Err(()); } if b[j] == b'*' && b[j + 1] == b'/' { break; } j += 1; } i = j + 2; continue; }
                let sl = c.slash();
                if sl < 0 { return Err(()); }
                if sl == 1 {
                    let s = i;
                    i += 1;
                    let mut cls = false;
                    loop {
                        if i >= n { return Err(()); }
                        let e = b[i];
                        if e == b'\n' || e == b'\r' { return Err(()); }
                        if e == b'\\' { i += 2; } else if e == b'[' { cls = true; i += 1; } else if e == b']' { cls = false; i += 1; } else if e == b'/' && !cls { i += 1; break; } else { i += 1; }
                    }
                    while i < n && idc(b[i]) && !b[i].is_ascii_digit() { i += 1; }
                    c.push(REG, s, i);
                } else { c.push(PUN, i, i + 1); i += 1; }
            }
            b'(' | b'[' | b'{' => { let t = c.push(PUN, i, i + 1); c.stk.push((t, false)); i += 1; }
            b')' | b']' | b'}' => {
                let (o, f) = c.stk.pop().ok_or(())?;
                if c.b[c.t[o].s] != match x { b')' => b'(', b']' => b'[', _ => b'{' } { return Err(()); }
                let t = c.push(PUN, i, i + 1);
                c.t[t].m = o;
                c.t[o].m = t;
                i += 1;
                if f { tpl(&mut c, &mut i)?; }
            }
            b'.' => {
                let d = at(b, i + 1);
                if d == b'.' && at(b, i + 2) == b'.' { c.push(PUN, i, i + 3); i += 3; continue; }
                if d.is_ascii_digit() {
                    let s = i;
                    i += 1;
                    while i < n && (idc(b[i]) || ((b[i] == b'+' || b[i] == b'-') && (b[i - 1] | 32) == b'e')) { i += 1; }
                    c.push(NUM, s, i);
                    continue;
                }
                c.push(PUN, i, i + 1); i += 1;
            }
            b'?' => { let (d, e) = (at(b, i + 1), at(b, i + 2)); let l = if d == b'.' && !e.is_ascii_digit() { 2 } else { 1 }; c.push(PUN, i, i + l); i += l; }
            b'<' => { if b[i + 1..].starts_with(b"!--") { return Err(()); } c.push(PUN, i, i + 1); i += 1; }
            b'+' | b'-' => {
                if x == b'-' && b[i + 1..].starts_with(b"->") {
                    let mut q = i;
                    while q > 0 && matches!(b[q - 1], 32 | 9) { q -= 1; }
                    if q == 0 || matches!(b[q - 1], b'\n' | b'\r') { return Err(()); }
                }
                let l = if at(b, i + 1) == x { 2 } else { 1 };
                c.push(PUN, i, i + l); i += l;
            }
            _ => { c.push(PUN, i, i + 1); i += 1; }
        }
    }
    if !c.stk.is_empty() { return Err(()); }
    let nt = c.t.len();
    if nt > 0 && c.t[nt - 1].k == PUN {
        let last = &c.t[nt - 1];
        if !(matches!(c.ch(nt - 1), b')' | b']' | b'}' | b';') || (c.len(nt - 1) == 2 && matches!(b[last.s], b'+' | b'-'))) { return Err(()); }
    }
    let mut edits: Vec<Ed> = Vec::new();
    let mut imps: Vec<Ed> = Vec::new();
    let (mut declared, mut unsure) = (false, false);
    for &t in &cand {
        let prev = t.wrapping_sub(1);
        if c.e(t) - c.s(t) == 6 {
            if c.ch(t + 1) != b'(' || c.anydot(prev) { continue; }
            let close = c.mt(t + 1);
            if close == NONE { return Err(()); }
            if c.ch(close + 1) == b'{' { if c.nl(c.e(close), c.s(close + 1)) { return Err(()); } continue; }
            let first = t + 2;
            if c.ch(first) == b'(' { return Err(()); }
            let (mut d, mut j, mut last) = (0, first, NONE);
            while j < nt {
                if c.t[j].k == PUN {
                    let x = b[c.t[j].s];
                    if matches!(x, b'(' | b'[' | b'{') { d += 1; }
                    else if matches!(x, b')' | b']' | b'}') { if d == 0 { break; } d -= 1; }
                    else if x == b',' && d == 0 && c.t[j].e - c.t[j].s == 1 { break; }
                }
                last = j;
                j += 1;
            }
            if j >= nt || last == NONE || last < first { return Err(()); }
            imps.push(Ed { s: c.s(t), e: c.s(first), t: "__lbImport(" });
            imps.push(Ed { s: c.e(last), e: c.e(last), t: ",\"__LB_IMU__\"" });
            continue;
        }
        if c.anydot(prev) {
            match c.chain(prev) { Some(r) => member(&mut edits, r, c.s(t), c.e(t), false), None => unsure = true }
            continue;
        }
        let nx = t + 1;
        if c.ch(nx) == b':' && matches!(c.ch(prev), b'{' | b',') { continue; }
        if c.anydot(nx) || c.ch(nx) == b'[' { edits.push(Ed { s: c.s(t), e: c.e(t), t: "__lbLoc" }); continue; }
        match c.classify(t, prev, nx) { 1 => edits.push(Ed { s: c.s(t), e: c.e(t), t: "__lbLoc" }), 2 => declared = true, 0 => unsure = true, _ => {} }
    }
    if declared { edits.clear(); } else if unsure { return Err(()); }
    if !declared && may_have_computed(b) {
        for t in 1..nt.saturating_sub(1) {
            if c.t[t].k != STR || c.ch(t - 1) != b'[' || c.ch(t + 1) != b']' { continue; }
            let raw = c.text(t);
            if raw.contains(&b'\\') { if units(raw) > 60 { continue; } if !str_is_location(raw)? { continue; } }
            else if raw != b"\"location\"" && raw != b"'location'" { continue; }
            let br = t - 1;
            let before = br.wrapping_sub(1);
            let mut dot_tok = br;
            if c.qdot(before) { dot_tok = before; }
            else { let e = c.ends_expr(before); if e < 0 { return Err(()); } if e == 0 { continue; } }
            let r = c.chain(dot_tok).ok_or(())?;
            member(&mut edits, r, c.s(t), c.e(t), true);
        }
    }
    edits.append(&mut imps);
    if edits.is_empty() { return Ok(None); }
    edits.sort_by(|a, z| z.s.cmp(&a.s).then((z.e - z.s).cmp(&(a.e - a.s))));
    let mut out = Vec::with_capacity(n + edits.len() * 12);
    let mut pos = 0;
    for e in edits.iter().rev() {
        if e.s > pos { out.extend_from_slice(&b[pos..e.s]); }
        out.extend_from_slice(e.t.as_bytes());
        pos = e.e;
    }
    out.extend_from_slice(&b[pos..]);
    Ok(Some(out))
}
