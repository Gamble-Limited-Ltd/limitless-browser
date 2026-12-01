/* Limitless Browser: the shared script rewriter (SV-4 G4-1).
 * Fork of GUST by Nautilus Labs, GNU AGPLv3 (see LICENSE and NOTICE); acorn and meriyah are third-party (vendor/).
 * Source: https://github.com/Gamble-Limited-Ltd/limitless-browser
 * Classic script, no imports. Loaded by three hosts that must give the same output: the page (index.html), the rewrite Worker
 * (lbRwSource builds it from this text) and Node (scripts/rw-node.mjs). Sets self.LBRewriter = { rewrite(src, imp), WRAPPER }.
 * Reads only these globals, loaded before it: acorn (with acorn.walk) and, when present, meriyah. The page never loads meriyah.
 * rewrite.mf counts acorn rescues when meriyah is present (the Worker reports it). WRAPPER is part of rwVer: bump it when the
 * glue around rewrite() changes the output. */
(function () {
    function rewriteLocationRefs(src, imp) {
        if (!src || (src.indexOf('location') === -1 && !(imp && /\bimport\s*\(/.test(src)))) return src;
        let ast;
        // 1.2 N4 (features.meriyah): the Worker source carries meriyah only with the switch on (lbRwLoadLib); parseScript, then
        // parseModule (no mixed mode), then acorn as the last resort so nothing acorn handled regresses. mf counts the acorn saves.
        if (typeof meriyah !== 'undefined') {
            const mo = { ranges: true, next: true, webcompat: true, globalReturn: true };
            try { ast = meriyah.parseScript(src, mo); } catch (e) { try { ast = meriyah.parseModule(src, mo); } catch (e2) {} }
        }
        if (!ast) {
            try {
                ast = acorn.parse(src, { ecmaVersion: 'latest', allowReturnOutsideFunction: true,
                    allowAwaitOutsideFunction: true, allowHashBang: true, allowImportExportEverywhere: true });
            } catch (e) { return src; }
            if (typeof meriyah !== 'undefined') rewriteLocationRefs.mf = (rewriteLocationRefs.mf || 0) + 1;
        }
        let declared = false;
        const mark = id => { if (id && id.type === 'Identifier' && id.name === 'location') declared = true; };
        const pat = p => {
            if (!p) return;
            if (p.type === 'Identifier') mark(p);
            else if (p.type === 'ObjectPattern') p.properties.forEach(pr => pat(pr.value || pr.argument));
            else if (p.type === 'ArrayPattern') p.elements.forEach(pat);
            else if (p.type === 'AssignmentPattern') pat(p.left);
            else if (p.type === 'RestElement') pat(p.argument);
        };
        const edits = [], imps = [];
        // 1.2 (SPEED-AUDIT 4): the declared check rides the same walk (was a separate walk.full); a hit drops the edits below
        const fn = n => { if (n.id) mark(n.id); n.params.forEach(pat); };
        const cls = n => { if (n.id) mark(n.id); };
        const imp2 = n => mark(n.local);
        acorn.walk.ancestor(ast, {
            VariableDeclarator(n) { pat(n.id); },
            FunctionDeclaration: fn, FunctionExpression: fn, ArrowFunctionExpression: fn,
            ClassDeclaration: cls, ClassExpression: cls,
            CatchClause(n) { pat(n.param); },
            ImportDefaultSpecifier: imp2, ImportNamespaceSpecifier: imp2, ImportSpecifier: imp2,
            ImportExpression(n) {
                if (!imp) return;
                imps.push({ start: n.start, end: n.source.start, text: '__lbImport(' });
                imps.push({ start: n.source.end, end: n.source.end, text: ',"__LB_IMU__"' });
            },
            MemberExpression(n) {
                const dot = !n.computed && n.property.type === 'Identifier' && n.property.name === 'location';
                const br = n.computed && n.property.type === 'Literal' && n.property.value === 'location';   // obj["location"] - minified/obfuscated form the dot-case missed
                if ((!dot && !br) || n.object.type === 'Super') return;
                // Receiver guard: X.__lbLoc$ on a cross-origin window throws a
                // SecurityError that plain X.location would not - DDG's React error
                // boundary caught ours and unmounted the SERP. __lbSafe substitutes
                // a shim for receivers whose named-property access throws.
                const seq = n.object.type === 'SequenceExpression';   // (a,b).location - extra parens keep it one argument
                edits.push({ start: n.object.start, end: n.object.start, text: seq ? '__lbSafe((' : '__lbSafe(' });
                // An optional link below this access (a?.b.location) short-circuits
                // the original to undefined; __lbSafe(undefined).__lbLoc$ would
                // throw TypeError, so make our access optional too.
                let sc = false;
                for (let o = n.object; o; o = o.type === 'MemberExpression' ? o.object : o.type === 'CallExpression' ? o.callee : null)
                    if (o.optional) { sc = true; break; }
                if (sc)
                    edits.push({ start: n.object.end, end: n.property.end, text: (seq ? '))' : ')') + (dot ? '?.__lbLoc$' : '?.["__lbLoc$"') });
                else {
                    edits.push({ start: n.object.end, end: n.object.end, text: seq ? '))' : ')' });
                    edits.push({ start: n.property.start, end: n.property.end, text: dot ? '__lbLoc$' : '"__lbLoc$"' });
                }
            },
            Identifier(n, _st, anc) {
                if (n.name !== 'location') return;
                const p = anc[anc.length - 2];
                if (!p) return;
                if (p.type === 'MemberExpression' && !p.computed && p.property === n) return;   // .location, handled above
                if ((p.type === 'Property' || p.type === 'PropertyDefinition' || p.type === 'MethodDefinition') && !p.computed && p.key === n) return;   // {location:…} / class member key
                if (p.type === 'Property' && p.shorthand) return;   // {location} shorthand - leave (rare)
                edits.push({ start: n.start, end: n.end, text: '__lbLoc' });
            },
            VariablePattern(n, _st, anc) {   // acorn-walk routes assignment targets here, not Identifier
                if (n.name !== 'location') return;
                const p = anc[anc.length - 2];
                if (p && p.type === 'AssignmentExpression' && p.left === n)   // `location = x`
                    edits.push({ start: n.start, end: n.end, text: '__lbLoc' });
            }
        });
        if (declared) edits.length = 0;
        for (const e of imps) edits.push(e);
        if (!edits.length) return src;
        edits.sort((a, b) => b.start - a.start || (b.end - b.start) - (a.end - a.start));   // same-start tie: replacement before insertion, else the insert lands inside the replaced span
        // one join, walking the sorted list backwards (ascending): slicing the whole string per edit was quadratic (870 ms on Steam's 1.9 MB bundle)
        const parts = []; let pos = 0;
        for (let i = edits.length - 1; i >= 0; i--) { const e = edits[i]; parts.push(src.slice(pos, e.start), e.text); pos = e.end; }
        parts.push(src.slice(pos));
        return parts.join('');
    }
(typeof self!=="undefined"?self:globalThis).LBRewriter = { rewrite: rewriteLocationRefs, WRAPPER: "1" };
})();
