// EN-6 spike: the AST rule set of app/rewriter.js on oxc, plus a lex-only loop (tokenizer floor). Not shipped.
use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_parser::{ParseOptions, Parser};
use oxc_span::{GetSpan, SourceType, Span};
use oxc_syntax::scope::ScopeFlags;

mod tok;

struct Edit { start: u32, end: u32, text: &'static str }

struct Rw { imp: bool, declared: bool, edits: Vec<Edit>, imps: Vec<Edit> }

impl Rw {
    fn e(&mut self, start: u32, end: u32, text: &'static str) { self.edits.push(Edit { start, end, text }) }
    fn loc(&mut self, s: Span) { self.e(s.start, s.end, "__lbLoc") }
    fn member(&mut self, object: &Expression, prop: Span, dot: bool) {
        if matches!(object, Expression::Super(_)) { return; }
        let seq = matches!(object, Expression::SequenceExpression(_));
        let o = object.span();
        self.e(o.start, o.start, if seq { "__lbSafe((" } else { "__lbSafe(" });
        let mut sc = false;
        let mut cur = Some(object);
        while let Some(x) = cur {
            let (opt, next) = match x {
                Expression::StaticMemberExpression(m) => (m.optional, Some(&m.object)),
                Expression::ComputedMemberExpression(m) => (m.optional, Some(&m.object)),
                Expression::PrivateFieldExpression(m) => (m.optional, Some(&m.object)),
                Expression::CallExpression(c) => (c.optional, Some(&c.callee)),
                _ => (false, None),
            };
            if opt { sc = true; break; }
            cur = next;
        }
        if sc {
            self.e(o.end, prop.end, match (seq, dot) {
                (false, true) => ")?.__lbLoc$", (true, true) => "))?.__lbLoc$",
                (false, false) => ")?.[\"__lbLoc$\"", (true, false) => "))?.[\"__lbLoc$\"",
            });
        } else {
            self.e(o.end, o.end, if seq { "))" } else { ")" });
            self.e(prop.start, prop.end, if dot { "__lbLoc$" } else { "\"__lbLoc$\"" });
        }
    }
}

impl<'a> Visit<'a> for Rw {
    fn visit_binding_identifier(&mut self, id: &BindingIdentifier<'a>) { if id.name == "location" { self.declared = true; } }
    fn visit_identifier_reference(&mut self, id: &IdentifierReference<'a>) { if id.name == "location" { self.loc(id.span); } }
    fn visit_import_expression(&mut self, n: &ImportExpression<'a>) {
        if self.imp {
            let s = n.source.span();
            self.imps.push(Edit { start: n.span.start, end: s.start, text: "__lbImport(" });
            self.imps.push(Edit { start: s.end, end: s.end, text: ",\"__LB_IMU__\"" });
        }
        walk::walk_import_expression(self, n);
    }
    fn visit_static_member_expression(&mut self, n: &StaticMemberExpression<'a>) {
        if n.property.name == "location" { self.member(&n.object, n.property.span, true); }
        walk::walk_static_member_expression(self, n);
    }
    fn visit_computed_member_expression(&mut self, n: &ComputedMemberExpression<'a>) {
        if let Expression::StringLiteral(l) = &n.expression { if l.value == "location" { self.member(&n.object, l.span, false); } }
        walk::walk_computed_member_expression(self, n);
    }
    fn visit_object_property(&mut self, p: &ObjectProperty<'a>) { if !p.shorthand { walk::walk_object_property(self, p); } }
    // Assignment targets: only `location = x` (and ++/--) is edited, as acorn-walk's VariablePattern handler does.
    fn visit_simple_assignment_target(&mut self, t: &SimpleAssignmentTarget<'a>) {
        if !matches!(t, SimpleAssignmentTarget::AssignmentTargetIdentifier(_)) { walk::walk_simple_assignment_target(self, t); }
    }
    fn visit_assignment_target(&mut self, t: &AssignmentTarget<'a>) {
        if !matches!(t, AssignmentTarget::AssignmentTargetIdentifier(_)) { walk::walk_assignment_target(self, t); }
    }
    fn visit_assignment_target_property_identifier(&mut self, p: &AssignmentTargetPropertyIdentifier<'a>) {
        if let Some(i) = &p.init { self.visit_expression(i); }
    }
    fn visit_assignment_expression(&mut self, n: &AssignmentExpression<'a>) {
        if let AssignmentTarget::AssignmentTargetIdentifier(i) = &n.left { if i.name == "location" { self.loc(i.span); } }
        walk::walk_assignment_expression(self, n);
    }
    fn visit_update_expression(&mut self, n: &UpdateExpression<'a>) {
        if let SimpleAssignmentTarget::AssignmentTargetIdentifier(i) = &n.argument { if i.name == "location" { self.loc(i.span); } }
        walk::walk_update_expression(self, n);
    }
    fn visit_for_statement_left(&mut self, l: &ForStatementLeft<'a>) {
        if let ForStatementLeft::AssignmentTargetIdentifier(i) = l { if i.name == "location" { self.loc(i.span); } }
        walk::walk_for_statement_left(self, l);
    }
    fn visit_export_specifier(&mut self, _: &ExportSpecifier<'a>) {}
    fn visit_function(&mut self, f: &Function<'a>, flags: ScopeFlags) { walk::walk_function(self, f, flags); }
}

fn parse<'a>(a: &'a Allocator, src: &'a str) -> Option<Program<'a>> {
    let opts = ParseOptions { allow_return_outside_function: true, preserve_parens: false, ..ParseOptions::default() };
    for ty in [SourceType::script(), SourceType::mjs()] {
        let r = Parser::new(a, src, ty).with_options(opts).parse();
        if r.diagnostics.is_empty() { return Some(r.program); }
    }
    None
}

fn rewrite_str(src: &str, imp: bool) -> Result<Option<Vec<u8>>, ()> {
    let a = Allocator::default();
    let program = parse(&a, src).ok_or(())?;
    let mut v = Rw { imp, declared: false, edits: Vec::new(), imps: Vec::new() };
    v.visit_program(&program);
    let mut edits = if v.declared { Vec::new() } else { v.edits };
    edits.append(&mut v.imps);
    if edits.is_empty() { return Ok(None); }
    edits.sort_by(|a, b| b.start.cmp(&a.start).then((b.end - b.start).cmp(&(a.end - a.start))));
    let s = src.as_bytes();
    let mut out = Vec::with_capacity(s.len() + edits.len() * 12);
    let mut pos = 0usize;
    for e in edits.iter().rev() {
        // JS slice(pos, start) is empty when start < pos
        if e.start as usize > pos { out.extend_from_slice(&s[pos..e.start as usize]); }
        out.extend_from_slice(e.text.as_bytes());
        pos = e.end as usize;
    }
    out.extend_from_slice(&s[pos..]);
    Ok(Some(out))
}

/// Tokenizer floor: the scan loop of tokrw.js (strings, comments, templates, brackets, token arrays), no rules.
/// shortcut: regex-or-division is guessed from the previous byte; good enough to time, never used for output.
fn lex(s: &[u8]) -> usize {
    let n = s.len();
    let (mut i, mut toks, mut hits) = (0usize, Vec::<(u8, u32, u32)>::with_capacity(1024), 0usize);
    let mut stk: Vec<bool> = Vec::new();
    let id = |c: u8| c.is_ascii_alphanumeric() || c == b'_' || c == b'$' || c >= 128;
    let mut tpl = false;
    while i < n {
        let c = s[i];
        let st = i;
        if tpl || c == b'`' {
            if !tpl { i += 1; }
            tpl = false;
            while i < n { match s[i] { b'\\' => i += 2, b'`' => { i += 1; break; } b'$' if i + 1 < n && s[i + 1] == b'{' => { stk.push(true); i += 2; break; } _ => i += 1 } }
            toks.push((4, st as u32, i as u32));
        } else if id(c) || c == b'#' {
            i += 1;
            while i < n && id(s[i]) { i += 1; }
            if &s[st..i] == b"location" || &s[st..i] == b"import" { hits += 1; }
            toks.push((1, st as u32, i as u32));
        } else if c == b' ' || c == b'\n' || c == b'\t' || c == b'\r' {
            i += 1;
        } else if c == b'"' || c == b'\'' {
            i += 1;
            while i < n { let d = s[i]; if d == b'\\' { i += 2; continue; } i += 1; if d == c || d == b'\n' { break; } }
            toks.push((3, st as u32, i as u32));
        } else if c == b'/' && i + 1 < n && s[i + 1] == b'/' {
            while i < n && s[i] != b'\n' { i += 1; }
        } else if c == b'/' && i + 1 < n && s[i + 1] == b'*' {
            i += 2;
            while i + 1 < n && !(s[i] == b'*' && s[i + 1] == b'/') { i += 1; }
            i += 2;
        } else if c == b'/' && toks.last().map_or(true, |t| t.0 == 2 && !matches!(s[t.1 as usize], b')' | b']' | b'}')) {
            i += 1;
            let mut cls = false;
            while i < n { match s[i] { b'\\' => i += 2, b'[' => { cls = true; i += 1; } b']' => { cls = false; i += 1; } b'/' if !cls => { i += 1; break; } b'\n' => break, _ => i += 1 } }
            toks.push((5, st as u32, i as u32));
        } else {
            i += 1;
            if c == b'(' || c == b'[' || c == b'{' { stk.push(false); }
            if (c == b')' || c == b']' || c == b'}') && stk.pop() == Some(true) { tpl = true; }
            toks.push((2, st as u32, i as u32));
        }
    }
    toks.len() + hits
}

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 { let mut v = Vec::<u8>::with_capacity(len); let p = v.as_mut_ptr(); std::mem::forget(v); p }
#[no_mangle]
pub unsafe extern "C" fn dealloc(p: *mut u8, cap: usize) { drop(Vec::from_raw_parts(p, 0, cap)) }

static mut OUT: Vec<u8> = Vec::new();
#[no_mangle]
pub extern "C" fn out_ptr() -> *const u8 { unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() } }

/// -2: parse error (fall back), -1: unchanged, else output length at out_ptr(). mode 0 = oxc rewrite, 1 = oxc parse only, 2 = lex only, 3 = port of tokrw.js.
/// The input must be valid UTF-8 (TextEncoder always gives that).
#[no_mangle]
pub unsafe extern "C" fn rewrite(p: *const u8, len: usize, imp: u32, mode: u32) -> i32 {
    let src = std::str::from_utf8_unchecked(std::slice::from_raw_parts(p, len));
    let mode = if cfg!(feature = "port-only") { 3 } else { mode };
    if mode == 2 { return lex(src.as_bytes()) as i32; }
    if mode == 1 { let a = Allocator::default(); return if parse(&a, src).is_some() { -1 } else { -2 }; }
    let r = if mode == 3 { tok::tok_rewrite(src.as_bytes(), imp != 0) } else { rewrite_str(src, imp != 0) };
    match r {
        Err(()) => -2,
        Ok(None) => -1,
        Ok(Some(v)) => { let n = v.len() as i32; OUT = v; n }
    }
}
