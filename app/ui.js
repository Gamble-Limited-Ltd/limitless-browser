/* Limitless Browser 1.0 UI layer (slice S6, docs/1.0/UI.md). Loaded after app/main.js. Display only: every access decision is the
 * gate's and nginx's. It reads window.LB_member (the gate's /_lb/me answer) and drives the existing controls by id, so skins keep
 * upstream behaviour (the new chrome is hidden under a skin). All dynamic text goes through textContent. Fork of GUST (AGPLv3). */
(function () {
    'use strict';
    var $ = function (id) { return document.getElementById(id); };
    var ICONS = 'theme/icons.svg';
    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function icon(name, cls) {
        var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'lb-i' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
        var u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', ICONS + '#lb-i-' + name); s.appendChild(u); return s;
    }
    function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) {} return null; }
    var TIER_NAME = { ordinal: 'Ordinal', cardinal: 'Cardinal', prime: 'Prime', executive: 'Executive' };
    var STANDING = { good: 'Good standing', warned: 'Warned', suspended: 'Suspended', removed: 'Removed' };
    function member() { return window.LB_member || null; }
    function tierOf(m) { return m ? ((m.plan && m.plan.tier) || m.tier || 'ordinal') : null; }
    function pad(n) { return n == null ? '' : String(n).padStart(4, '0'); }
    // px (optional): at 20 px and below Executive uses the small mark (no compass points, WP1 symbol lb-mk-tier-executive-sm)
    function markSvg(tier, px) {
        var t = TIER_NAME[tier] ? tier : 'ordinal', s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 96 96'); s.setAttribute('class', 'lb-mk lb-tier-mark'); s.setAttribute('aria-hidden', 'true');
        var u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#lb-mk-tier-' + t + (t === 'executive' && px && px <= 20 ? '-sm' : '')); s.appendChild(u); return s;
    }
    var RANK = { ordinal: 0, cardinal: 1, prime: 2, executive: 3 };
    function sinceShort(ms) { return new Date(ms).toLocaleDateString('en', { month: 'short', year: 'numeric' }); }
    /* The member card (kind 'card', 1.586:1 foil card) and the strip (kind 'strip', one row). Colours come from the tier hooks --tc/--tc2/--tcon (WP1).
     * o: { tag: 'button' for a clickable one, tier: show another tier's card }. Text only through textContent. */
    function memberCard(m, kind, o) {
        o = o || {}; var tier = o.tier || tierOf(m) || 'ordinal', strip = kind === 'strip';
        var r = el(o.tag || 'div', 'lb-mc lb-mc-' + (strip ? 'strip' : 'card') + ' lb-tier-' + tier); r.dataset.tier = tier; if (o.tag === 'button') r.type = 'button';
        var nm = el('div', 'lb-mc-nm'); nm.appendChild(el('span', 'lb-mc-n', m.name || 'Member')); nm.appendChild(el('small', 'lb-mc-t', TIER_NAME[tier]));
        var no = el('span', 'lb-mc-no', m.number != null ? 'No. ' + pad(m.number) : '');
        if (strip) { r.appendChild(markSvg(tier)); r.appendChild(nm); r.appendChild(no); return r; }
        var top = el('div', 'lb-mc-top'); top.appendChild(el('span', 'lb-mc-brand', 'Limitless')); top.appendChild(markSvg(tier)); r.appendChild(top); r.appendChild(nm);
        var ft = el('div', 'lb-mc-ft'); ft.appendChild(no); if (m.admittedAt) ft.appendChild(el('span', 'lb-mc-since', 'Since ' + sinceShort(m.admittedAt))); r.appendChild(ft);
        return r;
    }
    window.LBUI = { el: el, icon: icon, store: store, member: member, tierOf: tierOf, pad: pad, markSvg: markSvg, memberCard: memberCard, TIER_NAME: TIER_NAME, STANDING: STANDING };

    /* ---------- Developer mode (Settings > General, limitless:devmode:v1) ---------- */
    var DEV = 'limitless:devmode:v1';
    function devOn() { return store(DEV) === '1'; }
    function applyDev() {
        document.documentElement.toggleAttribute('data-lb-dev', devOn());
        var cb = document.querySelector('#lbMenu [data-dev]'); if (cb) cb.setAttribute('aria-checked', devOn() ? 'true' : 'false');
        var sw = $('lbDevSwitch'); if (sw) { sw.classList.toggle('on', devOn()); sw.setAttribute('aria-checked', devOn() ? 'true' : 'false'); }
    }
    function setDev(on) { store(DEV, on ? '1' : '0'); applyDev(); }
    window.LBUI.setDev = setDev;

    /* ---------- The Limitless menu ---------- */
    var menu, menuBtn;
    function proxy(id) { return function () { var b = $(id); if (b) b.click(); }; }
    function openSettings(section) {
        if (section === 'membership' && window.LB_accountUrl && window.LB_go) { window.LB_go(window.LB_accountUrl); return; }
        var b = $('settingsBtn'); if (b) b.click();
        setTimeout(function () { var n = document.querySelector('.settings-nav-item[data-section="' + section + '"]'); if (n) n.click(); }, 0);
    }
    window.LBUI.openSettings = openSettings;
    var ITEMS = [
        ['newtab', 'plus', 'New tab', 'Ctrl+T', proxy('newTab')],
        ['private', 'shield', 'New private tab', 'Ctrl+Shift+N', function () { if (window.LB_newPrivateTab) window.LB_newPrivateTab(); }],
        ['home', 'home', 'Start page', '', proxy('home')],
        ['cmdbar', 'search', 'Command bar', 'Ctrl+K', function () { openCmd(); }],
        ['history', 'history', 'History', 'Alt+H', proxy('historyBtn')],
        ['find', 'search', 'Find in page', 'Alt+F', proxy('findOmniBtn')],
        ['lite', 'search', 'Lite view', '', proxy('lbLiteBtn')],
        ['bookmarks', 'bookmarks', 'Show bookmarks bar', '', function () { var w = $('bookmarksWrap'); if (!w) return; var hidden = w.classList.contains('hidden'); var b = hidden ? $('showBookmarksBtn') : $('bookmarksToggle'); if (b) b.click(); }, 'check'],
        '-',
        ['theme', 'palette', 'Theme', '', proxy('lbThemeBtn')],
        ['fullscreen', 'fullscreen', 'Fullscreen', 'F11', proxy('fullscreenBtn')],
        '-',
        ['install', 'download', 'Install Limitless', '', function () { if (window.LB_install) window.LB_install.run(); }],
        ['plans', 'card', 'Plans', '', function () { if (window.LB_go) window.LB_go('limitless://plans'); }],
        ['membership', 'card', 'Membership', '', function () { openSettings('membership'); }],
        ['slow', 'flag', 'Tell us this page was slow', '', function () {
            var l = window.LB_slowLast, p = l && splitUrl(l.url); if (!p) return;
            var t = {}; for (var k in l.b) if (typeof l.b[k] === 'number') t[k] = l.b[k];
            window.LBReport.open('slow', p[1], { timings: t, device: l.b.device });
        }],
        ['report', 'flag', 'Report a problem', '', function () { if (window.LBReport) window.LBReport.open(); }],
        ['settings', 'gear', 'Settings', 'Alt+P', proxy('settingsBtn')],
        ['dev', 'code', 'Developer mode', '', function () { setDev(!devOn()); }, 'check']
    ];
    var openDownloads = function () { if (!(window.LB_downloads && window.LB_downloads.open())) openSettings('privacy'); };
    /* screens2 (features.screens2, off): quick tiles, rows, and everything else behind More. Same buttons and handlers, rearranged. */
    function screensOn() { return !!(window.LB_features && window.LB_features.screens2 === true); }
    var EXTRA2 = [
        ['downloads', 'download', 'Downloads', '', openDownloads],
        ['account', 'card', 'Account', '', function () { openSettings('membership'); }],
        ['labs', 'flask', 'Labs', '', function () { if (window.LB_go) window.LB_go('limitless://labs'); }]
    ];
    var QUICK2 = [['newtab', 'New tab'], ['private', 'Private'], ['cmdbar', 'Command'], ['history', 'History'], ['downloads', 'Downloads'], ['bookmarks', 'Bookmarks']];
    function arrange2() {
        if (menu.dataset.s2) return; menu.dataset.s2 = '1';
        var q = {};
        menu.querySelectorAll('.lb-mi').forEach(function (b) { q[b.dataset.id] = b; });
        EXTRA2.forEach(function (it) { q[it[0]] = mkItem(it); });
        menu.querySelectorAll('.lb-msep').forEach(function (e) { e.remove(); });
        function sep() { var hr = el('div', 'lb-msep'); hr.setAttribute('role', 'separator'); menu.appendChild(hr); }
        function rows(box, ids) { ids.forEach(function (id) { box.appendChild(q[id]); }); }
        var grid = el('div', 'lb-mq'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Quick actions');
        QUICK2.forEach(function (x) {
            var b = q[x[0]], l = b.querySelector('.lb-mi-l');
            if (l.textContent !== x[1]) { b.setAttribute('aria-label', l.textContent); l.textContent = x[1]; }
            grid.appendChild(b);
        });
        menu.appendChild(grid); sep();
        rows(menu, ['theme', 'plans', 'account', 'membership', 'labs']); sep();
        rows(menu, ['slow', 'report', 'settings']); sep();
        var more = el('button', 'lb-mi'); more.type = 'button'; more.dataset.id = 'more'; more.setAttribute('role', 'menuitem'); more.tabIndex = -1;
        more.appendChild(icon('chevron-down')); more.appendChild(el('span', 'lb-mi-l', 'More')); more.setAttribute('aria-expanded', 'false');
        var box = el('div', 'lb-more'); box.id = 'lbMore'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'More'); box.hidden = true;
        more.setAttribute('aria-controls', 'lbMore');
        rows(box, ['home', 'find', 'lite', 'fullscreen', 'install', 'dev']);
        more.addEventListener('click', function () {
            box.hidden = !box.hidden; more.setAttribute('aria-expanded', box.hidden ? 'false' : 'true');
            if (!box.hidden) box.scrollIntoView({ block: 'nearest' });
        });
        menu.appendChild(more); menu.appendChild(box);
        menu.classList.add('lb-menu2');
    }
    function paintHeader() {
        var h = menu.querySelector('.lb-mh'); if (!h) return;
        h.textContent = '';
        var m = member(), tier = tierOf(m) || 'ordinal';
        h.className = 'lb-mh lb-tier-' + tier; h.dataset.tier = tier;
        var pi = menu.querySelector('[data-id="plans"]'); if (pi) { if (m && m.plan && m.plan.plansOpen === true) pi.dataset.accent = '1'; else delete pi.dataset.accent; }
        if (!menu.dataset.s2) h.appendChild(markSvg(tier));
        var t = el('div', 'lb-mh-t');
        t.appendChild(el('div', 'lb-mh-name', m && m.name ? m.name : 'Limitless Browser'));
        if (m && m.number != null) {
            var bits = ['No. ' + pad(m.number), TIER_NAME[tierOf(m)], STANDING[m.standing] || ''];
            if (menu.dataset.s2 && m.standing === 'good') bits[2] = 'in good standing';
            t.appendChild(el('div', 'lb-mh-sub', bits.filter(Boolean).join(menu.dataset.s2 ? ', ' : ' · ')));
        }
        h.appendChild(t);
    }
    function items() { return Array.prototype.filter.call(menu.querySelectorAll('[role^="menuitem"]'), function (e) { return e.style.display !== 'none' && !e.closest('.lb-more[hidden]'); }); }   // a hidden item cannot take focus
    function closeMenu(refocus) {
        if (menu.hidden) return;
        menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); if (refocus) menuBtn.focus();
    }
    function openMenu() {
        if (screensOn()) {
            arrange2();
            var f2 = window.LB_features, show = function (id, on) { menu.querySelector('[data-id="' + id + '"]').style.display = on ? '' : 'none'; };
            show('downloads', f2.downloads !== false); show('account', !!window.LB_accountUrl); show('membership', !window.LB_accountUrl); show('labs', f2.labs === true && !!window.LB_labsList);
            $('lbMore').hidden = true; menu.querySelector('[data-id="more"]').setAttribute('aria-expanded', 'false');
        }
        paintHeader(); paintMeter(); applyDev();
        var bm = menu.querySelector('[data-id="bookmarks"]'); var w = $('bookmarksWrap'); if (bm) bm.setAttribute('aria-checked', w && !w.classList.contains('hidden') ? 'true' : 'false');
        var sl = menu.querySelector('[data-id="slow"]'); if (sl) sl.style.display = (window.LB_slowLast && window.LB_features && window.LB_features.slowReport !== false) ? '' : 'none';
        var ins = menu.querySelector('[data-id="install"]'); if (ins) ins.style.display = window.LB_install && window.LB_install.can() ? '' : 'none';
        var pv = menu.querySelector('[data-id="private"]'); if (pv) pv.style.display = (window.LB_features && window.LB_features.privateTabs === true) ? '' : 'none';
        var lt = menu.querySelector('[data-id="lite"]'); if (lt) lt.style.display = (window.LB_features && window.LB_features.liteView === true) ? '' : 'none';
        var cm = menu.querySelector('[data-id="cmdbar"]'); if (cm) cm.style.display = cmdOn() ? '' : 'none';
        menu.hidden = false; menuBtn.setAttribute('aria-expanded', 'true');
        var f = items()[0]; if (f) f.focus();
    }
    /* BF-5: the private window says what it is on every layout (chip), and what it does not hide. */
    function privateChip() {
        if (!window.LB_PRIVATE || $('lbPrivChip')) return;
        var d = el('details', 'lb-priv'); d.id = 'lbPrivChip'; d.open = true;
        d.appendChild(el('summary', null, 'Private'));
        d.appendChild(el('p', null, 'Cookies, history and site data from these tabs are not saved on this device, and are gone when the last one closes. Files you download stay. Your school or network can still see traffic to Limitless.'));
        document.body.appendChild(d);
        document.title = 'Private - ' + document.title;
    }
    function mkItem(it) {
        var b = el('button', 'lb-mi'); b.type = 'button'; b.dataset.id = it[0]; b.setAttribute('role', it[5] ? 'menuitemcheckbox' : 'menuitem'); b.tabIndex = -1;
        if (it[0] === 'dev') b.dataset.dev = '1';
        if (it[5]) b.setAttribute('aria-checked', 'false');
        b.appendChild(icon(it[1])); b.appendChild(el('span', 'lb-mi-l', it[2])); if (it[3]) b.appendChild(el('kbd', 'lb-mi-k', it[3]));
        if (it[5]) { var tick = icon('check', 'lb-mi-tick'); b.appendChild(tick); }
        b.addEventListener('click', function () { closeMenu(false); it[4](); });
        return b;
    }
    function buildMenu() {
        privateChip();
        var nav = document.querySelector('.navbar'); if (!nav || $('lbMenuBtn')) return;
        menuBtn = el('button', 'tool-btn'); menuBtn.id = 'lbMenuBtn'; menuBtn.type = 'button';
        menuBtn.setAttribute('aria-haspopup', 'menu'); menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.setAttribute('aria-label', 'Limitless menu'); menuBtn.title = 'Limitless menu';
        menuBtn.appendChild(icon('menu'));
        nav.appendChild(menuBtn);
        menu = el('div', 'lb-menu'); menu.id = 'lbMenu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Limitless menu'); menu.hidden = true;
        menu.appendChild(el('div', 'lb-mh'));
        var mm = el('div', 'lb-mm'); mm.setAttribute('role', 'group'); mm.setAttribute('aria-label', 'Data used'); mm.hidden = true; menu.appendChild(mm);
        ITEMS.forEach(function (it) {
            if (it === '-') { var hr = el('div', 'lb-msep'); hr.setAttribute('role', 'separator'); menu.appendChild(hr); return; }
            menu.appendChild(mkItem(it));
        });
        document.body.appendChild(menu);
        menuBtn.addEventListener('click', function (e) { e.stopPropagation(); if (menu.hidden) openMenu(); else closeMenu(true); });
        menu.addEventListener('keydown', function (e) {
            var list = items(), i = list.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
            else if (e.key === 'Home') { e.preventDefault(); list[0].focus(); }
            else if (e.key === 'End') { e.preventDefault(); list[list.length - 1].focus(); }
            else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && i >= 0 && list[i].closest('.lb-mq')) {
                e.preventDefault();
                var tiles = list.filter(function (x) { return x.closest('.lb-mq'); });
                tiles[(tiles.indexOf(list[i]) + (e.key === 'ArrowRight' ? 1 : tiles.length - 1)) % tiles.length].focus();
            }
            else if (e.key === 'Tab') { closeMenu(false); }
        });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { e.stopPropagation(); closeMenu(true); } }, true);
        document.addEventListener('mousedown', function (e) { if (!menu.hidden && !menu.contains(e.target) && !menuBtn.contains(e.target)) closeMenu(false); }, true);
        document.addEventListener('lb-member', function () { if (!menu.hidden) { paintHeader(); paintMeter(); } });
        window.LBUI.openMenu = openMenu; window.LBUI.closeMenu = closeMenu;
    }

    /* ---------- Profiles (BF-6, features.profiles, off): a row under the menu header and one dialog. Data and limits: LB_profiles (app/main.js). ---------- */
    var PF_COLOURS = ['Accent', 'Blue', 'Red', 'Gold', 'Silver'];
    function pfOn() { return !!(window.LB_profiles && window.LB_profiles.on()); }
    function pfDot(c) { var d = el('span', 'lb-pf-dot'); d.dataset.c = String((c | 0) % PF_COLOURS.length); d.setAttribute('aria-hidden', 'true'); return d; }
    function paintPf() {
        if (!menu) return;
        var row = menu.querySelector('[data-id="profile"]'), cur = pfOn() ? window.LB_profiles.current() : null;
        if (!cur) { if (row) row.remove(); if (menuBtn) delete menuBtn.dataset.pf; return; }
        if (!row) {
            row = el('button', 'lb-mi'); row.type = 'button'; row.dataset.id = 'profile'; row.setAttribute('role', 'menuitem'); row.tabIndex = -1;
            row.addEventListener('click', function () { closeMenu(false); openProfiles(); });
            menu.insertBefore(row, menu.querySelector('.lb-mh').nextSibling);
        }
        row.textContent = ''; row.append(pfDot(cur.color), el('span', 'lb-mi-l', 'Profile: ' + cur.name), icon('chevron-right'));
        // the toolbar button says which profile this window is in once there is more than one
        if (window.LB_profiles.list().length > 1) { menuBtn.dataset.pf = String(cur.color % PF_COLOURS.length); menuBtn.title = 'Limitless menu (profile: ' + cur.name + ')'; }
        else { delete menuBtn.dataset.pf; menuBtn.title = 'Limitless menu'; }
    }
    function openProfiles(note) {
        if (!pfOn() || $('lbPf')) return;
        var P = window.LB_profiles, root = el('div', 'lb-dlg'); root.id = 'lbPf'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'lbPfT');
        var card = el('div', 'lb-dlg-card lb-ws-card'); root.appendChild(card);
        if (menuBtn) menuBtn.focus();   // where focus goes back to
        document.body.appendChild(root);
        var close = modal(root);
        root.addEventListener('mousedown', function (e) { if (e.target === root) close(); });
        function button(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
        function title(text) { var h = el('h2', 'lb-dlg-t', text); h.id = 'lbPfT'; card.textContent = ''; card.appendChild(h); }
        function footer() { var f = el('div', 'lb-dlg-row'); f.append.apply(f, arguments); card.appendChild(f); }
        function paint(msg) {
            title('Profiles');
            var box = el('div', 'lb-ws-list'), list = P.list(), max = P.limit(), focus = null;
            list.forEach(function (p, i) {
                var row = el('div', 'lb-ws-row'); row.dataset.pf = String(p.id);
                var go = button('lb-ws-go', null, function () { if (p.current) close(); else if (!p.locked) swap(p); });
                var name = el('span', 'lb-ws-n'); name.append(pfDot(p.color), document.createTextNode(p.name));
                var sub = p.locked ? 'Locked: your plan covers ' + Math.max(1, max) : p.current ? 'Open now' : 'Switch to this profile';
                go.append(name, el('span', 'lb-ws-s', sub + (i === 0 && list.length > 1 ? '. First profile' : '')));
                if (p.current) { go.setAttribute('aria-current', 'true'); focus = go; }
                if (p.locked) go.setAttribute('aria-disabled', 'true');
                row.appendChild(go);
                function act(cls, text, fn) { var b = button('lb-btn ' + cls, text, fn); b.setAttribute('aria-label', text + ' ' + p.name); row.appendChild(b); }
                if (p.locked) act('lb-pf-exp', 'Export', function () { exportPf(p); });
                else act('lb-pf-ren', 'Rename', function () { form(p); });
                if (i > 0 && !p.current) act('lb-pf-del', 'Delete', function () { ask(p); });
                box.appendChild(row);
            });
            card.appendChild(box);
            card.appendChild(el('p', 'lb-note', 'A profile has its own cookies, sign-ins, site data, favourites, history, settings and extensions on this device. Your account, the theme and where the tabs sit are the same in all of them.' + (list.length > 1 ? ' The first and the open profile cannot be deleted.' : '')));
            var f = window.LB_features;
            if (f.sync === true || f.cloudSaves === true || window.LB_profile > 1) card.appendChild(el('p', 'lb-note', 'Sync and cloud game saves use your first profile only, for now.'));
            var status = el('p', 'lb-note', msg || ''); status.setAttribute('role', 'status'); card.appendChild(status);
            var add = button('lb-btn lb-btn-p', 'New profile', function () { if (P.full()) { close(); if (window.LB_go) window.LB_go('limitless://plans'); } else form(null); }); add.id = 'lbPfNew';
            footer(button('lb-btn', 'Close', close), add);
            (focus || add).focus();
        }
        function form(p) {
            title(p ? 'Rename profile' : 'New profile');
            var f = el('form', 'lb-pf-form'), input = el('input', 'lb-dlg-in'); input.id = 'lbPfName'; input.type = 'text'; input.maxLength = 30; input.autocomplete = 'off'; input.value = p ? p.name : '';
            input.placeholder = 'Name, for example School'; input.setAttribute('aria-label', 'Profile name');
            var set = el('fieldset', 'lb-pf-colours'); set.appendChild(el('legend', 'lb-note', 'Colour'));
            var chosen = p ? p.color : P.list().length % PF_COLOURS.length;
            PF_COLOURS.forEach(function (label, c) {
                var l = el('label'), r = el('input'); r.type = 'radio'; r.name = 'lbPfC'; r.value = c; r.checked = c === chosen; r.setAttribute('aria-label', label); l.title = label;
                l.append(r, pfDot(c)); set.appendChild(l);
            });
            var row = el('div', 'lb-dlg-row'), ok = el('button', 'lb-btn lb-btn-p', p ? 'Save' : 'Create'); ok.type = 'submit';
            row.append(button('lb-btn', 'Cancel', function () { paint(); }), ok);
            f.append(input, set, row); card.appendChild(f);
            f.addEventListener('submit', function (e) {
                e.preventDefault();
                var c = Number((f.querySelector('input[name="lbPfC"]:checked') || {}).value) || 0;
                if (p) { P.rename(p.id, input.value, c); paintPf(); paint(); return; }
                var id = P.create(input.value, c);
                if (id === 'plans') { close(); if (window.LB_go) window.LB_go('limitless://plans'); return; }
                paintPf(); paint('Profile created. Choose it to switch.');
            });
            input.focus();
        }
        function step(head, text, label, next) {
            title(head); card.appendChild(el('p', 'lb-note', text));
            var no = button('lb-btn', 'Cancel', function () { paint(); }), yes = button('lb-btn lb-btn-p', label, next); yes.id = 'lbPfYes';
            footer(no, yes); no.focus();
        }
        function swap(p) {
            var lost = P.losing();
            if (lost) step('Switch to ' + p.name + '?', lost, 'Switch', function () { P.go(p.id); }); else P.go(p.id);
        }
        function ask(p) {
            step('Delete ' + p.name + '?', 'This wipes ' + p.name + ' on this device: its cookies and sign-ins, saved site data, favourites, bookmarks, history and tabs, settings, extensions and cached pages.', 'Delete', function () {
                step('Delete ' + p.name + ' for good?', 'Nothing of it can be brought back.', 'Delete for good', function () {
                    title('Deleting ' + p.name);
                    P.remove(p.id).then(function (r) { paintPf(); paint(r === 'open' ? p.name + ' is open in another window. Close that window, then delete it.' : r === 'ok' ? p.name + ' was deleted.' : ''); },
                        function () { paint('Could not delete ' + p.name + '. Try again.'); });
                });
            });
        }
        paint(note);
    }
    function exportPf(p) {
        var url = URL.createObjectURL(new Blob([JSON.stringify(window.LB_profiles.exported(p.id), null, 2)], { type: 'application/json' })), a = el('a');
        a.href = url; a.download = 'limitless-' + (p.name.replace(/[^\w-]+/g, '-') || 'profile') + '-favourites.json'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    }
    if (window.LB_featuresReady) window.LB_featuresReady.then(function () {
        if (!pfOn()) return;
        paintPf();
        document.addEventListener('lb-member', paintPf);
        var clear = $('settingsClearCache');   // "Clear Cache" and "Reset All" act on the open profile: say which
        if (clear) {
            var hint = el('div', 'settings-hint', 'These clear the profile you are in (' + window.LB_profiles.current().name + '). Other profiles are not touched.'); hint.id = 'lbPfClearNote';
            clear.parentElement.parentElement.after(hint);
        }
        var note = window.LB_profiles.takeNote(); if (note) openProfiles(note);
    });

    /* ---------- Command bar (BF-1, features.cmdBar, off): Ctrl/Cmd+K or the menu. A page that handles the key itself keeps it. ---------- */
    var CMD_MAX = 50, cmd = null;
    function cmdOn() { return !!(window.LB_features && window.LB_features.cmdBar === true && window.LB_cmd) && !document.documentElement.hasAttribute('data-skin'); }
    function bare(url) { return /^limitless:\/\/newtab/.test(url || '') ? '' : String(url || '').replace(/^https?:\/\/(www\.)?/, ''); }
    // 0: a word starts with q; 1: q is inside a word; -1: no match
    function rank(text, q) {
        text = text.toLowerCase();
        var i = text.indexOf(q), r = i < 0 ? -1 : 1;
        for (; i >= 0; i = text.indexOf(q, i + 1)) if (i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1])) return 0;
        return r;
    }
    function settingRows() {
        var out = [], seen = {};
        document.querySelectorAll('.settings-section :is(.settings-switch-label, .settings-label, .settings-card-head)').forEach(function (e) {
            var sec = e.closest('.settings-section'), g = groupOf(sec.dataset.section) || syncGroup(sec), label = e.textContent.replace(/\s+/g, ' ').trim();
            for (var n = e; n !== sec; n = n.parentElement) if (n.style.display === 'none' || n.hidden || n.classList.contains('hidden')) return;
            if (!g || !label || seen[g[0] + label]) return;
            seen[g[0] + label] = 1;
            var h = !e.classList.contains('settings-card-head') && e.parentElement.querySelector('.settings-hint, .lb-note');
            out.push({ label: label, sub: g[1], hint: h ? h.textContent.replace(/\s+/g, ' ').trim() : '', group: g[0], node: e, run: function () {
                openSettings(g[0]);
                setTimeout(function () { e.scrollIntoView({ block: 'center' }); }, 60);
            } });
        });
        return out;
    }
    function actionRows() {
        var c = window.LB_cmd, f = window.LB_features, host = c.host(), out = [];
        function add(label, run) { out.push({ label: label, run: run }); }
        add('New tab', proxy('newTab'));
        if (f.privateTabs && typeof window.LB_newPrivateTab === 'function') add('New private tab', function () { window.LB_newPrivateTab(); });
        if (host) add(c.adPaused() ? 'Turn ad block on for this site' : 'Turn ad block off for this site', c.toggleAd);
        if (host && f.gameMode === true) add(c.gameOn() ? 'Turn game mode off' : 'Turn game mode on', proxy('gameModeBtn'));
        var lite = $('lbLiteBtn'); if (f.liteView === true && lite && !lite.classList.contains('hidden')) add('Lite view', proxy('lbLiteBtn'));
        if (wsOn()) {
            window.LB_ws.list().forEach(function (w) { if (!w.current) add('Switch to ' + w.name + ' (workspace)', function () { openWs(); wsSwitch(w.id); }); });
            add('New workspace', function () { openWs(); wsNew(); });
            add('Manage workspaces', openWs);
        }
        if (c.split) c.split().forEach(function (i) { add(i.label, i.run); });
        add('Open Downloads', openDownloads);
        add('Open Plans', function () { if (window.LB_go) window.LB_go('limitless://plans'); });
        if (host) add('Report this site', function () { window.LBReport.open('broken', host); });
        return out;
    }
    function cmdSections() {
        var c = window.LB_cmd, seen = {};
        function place(p) { return { label: p.name || p.title || bare(p.url), sub: bare(p.url), run: function () { c.go(p.url); } }; }
        return [
            ['Open tabs', c.tabs().map(function (t) { return { label: t.title || bare(t.url) || 'New Tab', sub: t.active ? 'Current tab' : bare(t.url), match: bare(t.url), run: function () { c.switchTo(t.id); } }; })],
            ['Bookmarks and favourites', c.saved().filter(function (p) { if (!p || !p.url || seen[p.url]) return false; return (seen[p.url] = true); }).map(place)],
            ['History', c.recent().slice(0, 500).map(place)],
            ['Settings', settingRows()],
            ['Actions', actionRows()]
        ];
    }
    function paintCmd() {
        var q = cmd.input.value.trim().toLowerCase(), hits = [];
        cmd.data.forEach(function (s, n) {
            if (!q && n !== 0 && n !== 4) return; // nothing typed: open tabs and actions
            s[1].forEach(function (row) {
                var r = q ? rank(row.label, q) : 0;
                if (q && r !== 0 && row.match !== '') { var u = rank(row.match || (n === 1 || n === 2 ? row.sub : ''), q); if (u >= 0 && (r < 0 || u < r)) r = u; }
                if (r >= 0) hits.push({ n: n, r: r, i: hits.length, row: row });
            });
        });
        hits.sort(function (a, b) { return a.r - b.r || a.i - b.i; });
        hits = hits.slice(0, CMD_MAX).sort(function (a, b) { return a.n - b.n || a.r - b.r || a.i - b.i; });
        cmd.list.textContent = ''; cmd.rows = [];
        var group = null, last = -1;
        hits.forEach(function (h) {
            if (h.n !== last) {
                last = h.n; group = el('div'); group.setAttribute('role', 'group'); group.setAttribute('aria-label', cmd.data[h.n][0]);
                var head = el('div', 'lb-cmd-h', cmd.data[h.n][0]); head.setAttribute('aria-hidden', 'true'); group.appendChild(head); cmd.list.appendChild(group);
            }
            var o = el('div', 'lb-cmd-o'), i = cmd.rows.length; o.id = 'lbCmdO' + i; o.setAttribute('role', 'option');
            o.appendChild(el('span', 'lb-cmd-l', h.row.label)); if (h.row.sub) o.appendChild(el('span', 'lb-cmd-s', h.row.sub));
            o.addEventListener('mousemove', function () { if (cmd.sel !== i) pick(i); });
            o.addEventListener('click', function () { runCmd(i); });
            group.appendChild(o); cmd.rows.push({ el: o, run: h.row.run });
        });
        cmd.none.hidden = cmd.rows.length > 0;
        pick(0); cmd.list.scrollTop = 0;
    }
    function pick(i) {
        var n = cmd.rows.length;
        if (cmd.rows[cmd.sel]) cmd.rows[cmd.sel].el.setAttribute('aria-selected', 'false');
        cmd.sel = n ? (i + n) % n : -1;
        if (!n) { cmd.input.removeAttribute('aria-activedescendant'); return; }
        var o = cmd.rows[cmd.sel].el; o.setAttribute('aria-selected', 'true'); o.scrollIntoView({ block: 'nearest' });
        cmd.input.setAttribute('aria-activedescendant', o.id);
    }
    function runCmd(i) { var row = cmd.rows[i]; if (!row) return; closeCmd(); row.run(); }
    function closeCmd() {
        if (!cmd) return;
        var back = cmd.back; cmd.root.remove(); cmd = null;
        if (back && back.isConnected) back.focus();
    }
    function openCmd() {
        if (!cmdOn() || cmd) return;
        var back = document.activeElement;
        if (!back || back === document.body || (menu && menu.contains(back))) back = menuBtn;
        if (menu) closeMenu(false);
        var root = el('div', 'lb-dlg lb-cmd'); root.id = 'lbCmd'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Command bar');
        var card = el('div', 'lb-dlg-card lb-cmd-card'), input = el('input', 'lb-dlg-in'); input.id = 'lbCmdIn'; input.type = 'text'; input.autocomplete = 'off'; input.spellcheck = false;
        input.placeholder = 'Search tabs, bookmarks, settings and actions';
        input.setAttribute('role', 'combobox'); input.setAttribute('aria-label', 'Search commands'); input.setAttribute('aria-expanded', 'true'); input.setAttribute('aria-controls', 'lbCmdList'); input.setAttribute('aria-autocomplete', 'list');
        var list = el('div', 'lb-cmd-list'); list.id = 'lbCmdList'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Results'); list.tabIndex = -1;
        var none = el('div', 'lb-note', 'Nothing matches.'); none.setAttribute('role', 'status');
        card.append(input, list, none); root.appendChild(card); document.body.appendChild(root);
        cmd = { root: root, input: input, list: list, none: none, back: back, rows: [], sel: -1, data: cmdSections() };
        input.addEventListener('input', paintCmd);
        // The input is the only tab stop, so holding Tab here is the focus trap.
        root.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown') pick(cmd.sel + 1);
            else if (e.key === 'ArrowUp') pick(cmd.sel - 1);
            else if (e.key === 'Enter' && !e.isComposing) runCmd(cmd.sel);
            else if (e.key === 'Escape') closeCmd();
            else if (e.key !== 'Tab') return;
            e.preventDefault(); e.stopPropagation();
        });
        root.addEventListener('mousedown', function (e) { if (e.target !== input) e.preventDefault(); if (e.target === root) closeCmd(); });
        paintCmd(); input.focus();
    }
    window.LBUI.openCmd = openCmd;
    window.addEventListener('keydown', function (e) {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (e.key !== 'k' && e.key !== 'K') || e.defaultPrevented || !cmdOn()) return;
        e.preventDefault();
        if (cmd) closeCmd(); else openCmd();
    });

    /* The ad-block shield sits inside the address bar's right end (UI.md 2). Under an upstream skin it goes back to the toolbar. */
    function placeShield() {
        var bt = $('blockToggle'), act = document.querySelector('.omnibox-actions'), nav = document.querySelector('.navbar');
        if (!bt || !act || !nav) return;
        var skin = document.documentElement.hasAttribute('data-skin');
        if (!skin && bt.parentNode !== act) { bt.setAttribute('aria-label', 'Ad and tracker blocking'); act.insertBefore(bt, $('bookmarkBtn') || act.firstChild); }
        else if (skin && bt.parentNode === act) nav.appendChild(bt);
    }

    /* ---------- Report a problem (ADMIN.md 8). POST /_lb/report; category ids are the gate's REPORT_CATEGORIES (limitless-gate src/panel.ts). ---------- */
    var CATS = [['slow', 'Slow'], ['broken', 'Broken site'], ['looks', 'Looks wrong'], ['account', 'Account'], ['bot', 'Bot check'], ['other', 'Other']];
    window.LBReport = {
        open: function (cat, host, extra) {
            var old = $('lbReportDlg'); if (old) old.remove();
            var d = el('div', 'lb-dlg'); d.id = 'lbReportDlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'lbRepT');
            var card = el('div', 'lb-dlg-card');
            var h = el('h2', 'lb-dlg-t', 'Report a problem'); h.id = 'lbRepT';
            var sel = el('select', 'lb-dlg-in'); sel.id = 'lbRepCat'; sel.setAttribute('aria-label', 'Category');
            CATS.forEach(function (c) { var o = el('option', null, c[1]); o.value = c[0]; if (c[0] === cat || c[1] === cat) o.selected = true; sel.appendChild(o); });
            var note = el('textarea', 'lb-dlg-in'); note.id = 'lbRepNote'; note.maxLength = 500; note.rows = 4; note.placeholder = 'What happened? (500 characters)'; note.setAttribute('aria-label', 'What happened');
            var lab = el('label', 'lb-dlg-tick'); var tick = el('input'); tick.type = 'checkbox'; tick.id = 'lbRepHost'; lab.append(tick, el('span', null, "Include the site's address (domain only)"));
            if (extra) { note.value = 'This page was slow.'; tick.checked = true; }
            var msg = el('div', 'lb-note'); msg.id = 'lbRepMsg'; msg.setAttribute('role', 'status');
            var row = el('div', 'lb-dlg-row'); var cancel = el('button', 'lb-btn', 'Cancel'); cancel.type = 'button'; var send = el('button', 'lb-btn lb-btn-p', 'Send'); send.type = 'button'; send.id = 'lbRepSend';
            row.append(cancel, send); card.append(h, sel, note, lab, msg, row); d.appendChild(card); document.body.appendChild(d);
            function close() { d.remove(); document.removeEventListener('keydown', esc, true); if (menuBtn) menuBtn.focus(); }
            function esc(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
            cancel.onclick = close; document.addEventListener('keydown', esc, true);
            send.onclick = function () {
                var text = note.value.trim().slice(0, 500);
                if (!text) { msg.textContent = 'Write a few words about what happened first.'; note.focus(); return; }
                send.disabled = true; msg.textContent = 'Sending';
                var body = { category: sel.value, note: text };
                if (tick.checked && host) { body.includeSite = true; body.site = 'https://' + host + '/'; }
                if (extra) { body.timings = extra.timings; body.device = extra.device; }
                fetch('/_lb/report', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
                    .then(function (r) { if (!r.ok) throw new Error('x'); msg.textContent = 'Thank you. Your report was sent.'; send.hidden = true; cancel.textContent = 'Close'; })
                    .catch(function () { msg.textContent = 'Reports are not available right now. Please try again later.'; send.disabled = false; });
            };
            sel.focus();
        }
    };

    /* BX-6: "Report this site" on error cards. One report per site per day per device; the kind rides in the note (the gate has no kind field). */
    var SR = window.LB_pk('limitless:sitereport:v1');
    function srRead() { var d = null; try { d = JSON.parse(store(SR) || 'null'); } catch (_) {} var t = dayKey(); return d && d.day === t && Array.isArray(d.hosts) ? d : { day: t, hosts: [] }; }
    window.LBUI.siteReported = function (url) { try { return srRead().hosts.indexOf(siteOf(new URL(url).hostname)) >= 0; } catch (_) { return true; } };
    window.LBUI.reportSite = function (url, kind) {
        var site; try { site = siteOf(new URL(url).hostname); } catch (_) { return; }
        var d = srRead(); if (d.hosts.indexOf(site) >= 0) return;
        d.hosts.push(site); store(SR, JSON.stringify(d));
        fetch('/_lb/report', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category: 'broken', note: ('site_broken kind: ' + String(kind || 'error')).slice(0, 80), includeSite: true, site: 'https://' + site + '/' }) }).catch(function () {});
    };

    /* BF-14 (features.autoReports, off; the member's switch limitless:autoreports:v1, '0' = off): automatic problem reports.
       Only a fixed event code, the registrable domain, plan tier, a deviceMemory class and the build go out: never a path, page content, text, cookies or id.
       One POST per window (10 min), 50 events a day, the same code and domain once a day. LB_AR_T = [window, first wait] in ms is a test hook. */
    var AQ = 'limitless:autoreportq:v1', AR_CODE = /^(?:(?:error_card|challenge):[a-z0-9_-]{1,32}|rewrite_fail|page_crash|chromematch_fallback|search_parse|fixpack_unknown|check_(?:shown|passed|stuck):[a-z]{1,32})$/;
    var arTimer = 0, arLast = 0;
    function arLs() { return window.LB_ls || localStorage; }
    function arOn() { try { return (window.LB_features.autoReports === true || window.LB_features.healthReports === true) && arLs().getItem('limitless:autoreports:v1') !== '0'; } catch (_) { return false; } }
    function arRead() { var d = null; try { d = JSON.parse(arLs().getItem(AQ) || 'null'); } catch (_) {} var t = dayKey(); return d && d.day === t && Array.isArray(d.q) && Array.isArray(d.seen) ? d : { day: t, n: 0, seen: [], q: [] }; }
    function arFlush() {
        arTimer = 0; var d = arRead(), s = window.LB_features.healthReports === true && d.s && d.s.length ? d.s : null; if (!arOn() || !(d.q.length || s)) return;
        var dm = navigator.deviceMemory, m = window.LB_member, tier = (m && m.membership === 'on' && m.plan && m.plan.tier) || 'ordinal';
        var body = { events: d.q, tier: String(tier).slice(0, 16), device: dm > 0 ? (dm <= 2 ? 'low' : dm <= 4 ? 'mid' : 'high') : 'unknown', build: String(window.LB_BUILD_SHA || 'dev').slice(0, 64) };
        if (s) { body.speed = s; var lab = hcLabel(body.device); if (lab) body.label = lab; d.s = []; }
        d.q = []; arLast = Date.now(); try { arLs().setItem(AQ, JSON.stringify(d)); } catch (_) {}
        try { fetch('/_lb/autoreport', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(function () {}); } catch (_) {}
    }
    window.LB_autoReport = function (code, host) {
        if (window.LB_PRIVATE) return;   // BF-5: a private tab says nothing about its sites
        try {
            if (!arOn() || !AR_CODE.test(code) || window.LB_features[/^check_/.test(code) ? 'healthReports' : 'autoReports'] !== true) return;
            var dom = siteOf(host || ''); if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dom) || /^[\d.]+$/.test(dom)) return;
            var d = arRead(), key = code + '|' + dom;
            if (d.seen.indexOf(key) >= 0 || d.n >= 50) return;
            d.seen.push(key); d.n++; d.q.push({ code: code, domain: dom }); arLs().setItem(AQ, JSON.stringify(d));
            arArm();
        } catch (_) {}
    };
    function arArm() { if (!arTimer) { var T = window.LB_AR_T || [600000, 5000]; arTimer = setTimeout(arFlush, Math.max(T[1], arLast + T[0] - Date.now())); } }
    // A queue left by a closed tab goes out after the next start (arFlush checks the switches, which version.json sets).
    setTimeout(function () { try { var d = arRead(); if (d.q.length || (d.s && d.s.length)) arArm(); } catch (_) {} }, 3000);

    /* Health reports (features.healthReports, off): bot check outcomes and load-time buckets, through the BF-14 queue and switch above.
       Observe only: nothing here clicks or changes a check, and a token is never read (only whether the response field is empty). */
    var HC_STUCK = 60000, HC = {}, hcSeen = new WeakMap();
    var HC_WIDGETS = [['turnstile', 'input[name="cf-turnstile-response"]'], ['hcaptcha', 'textarea[name="h-captcha-response"]'], ['recaptcha', 'textarea[name="g-recaptcha-response"]']];
    var SPEED_SITES = ('google.com bing.com duckduckgo.com youtube.com vimeo.com twitch.tv wikipedia.org britannica.com merriam-webster.com wikihow.com bbc.com cnn.com npr.org theguardian.com apnews.com weather.gov reddit.com discord.com pinterest.com tumblr.com microsoftonline.com instructure.com khanacademy.org quizlet.com desmos.com duolingo.com kahoot.it mozilla.org python.org github.com stackoverflow.com w3schools.com amazon.com ebay.com walmart.com etsy.com spotify.com imdb.com steampowered.com gimkit.com coolmathgames.com').split(' ');
    var SPEED_BUCKETS = [500, 1000, 1500, 2000, 3000, 5000, 8000, 15000];
    function hcOn() { return !window.LB_PRIVATE && window.LB_features.healthReports === true && arOn(); }
    function hcOut(what, key) { var p = key.split('|'); window.LB_autoReport('check_' + what + ':' + p[0], p[1]); }
    function hcShown(key) {
        var c = HC[key];
        // a checkbox nobody clicked is not stuck: hCaptcha and reCAPTCHA count only once the member has clicked into a widget
        if (!c) { HC[key] = { n: 1, ms: 0, hit: !/^[hr]e?captcha\|/.test(key) }; hcOut('shown', key); } else if (++c.n >= 3 && c.hit && !c.done) { c.done = true; hcOut('stuck', key); }
    }
    function hcPass(key) { var c = HC[key]; if (!c) return; if (!c.done) hcOut('passed', key); delete HC[key]; }
    function hcLabel(memory) {
        try {
            if (arLs().getItem('limitless:devicedetail:v1') !== '1') return null;
            var o = { memory: memory }, model = String(arLs().getItem('limitless:devicemodel:v1') || '').replace(/[^A-Za-z0-9 \-\/.]/g, '').trim().slice(0, 40);
            if (model) o.model = model;
            var n = navigator.hardwareConcurrency; if (n >= 1) o.cores = Math.min(256, Math.round(n));
            var v = /Chrome\/(\d{1,4})\./.exec(navigator.userAgent); if (v) o.chrome = Number(v[1]);
            var gl = document.createElement('canvas').getContext('webgl');
            if (gl) {
                var x = gl.getExtension('WEBGL_debug_renderer_info'), g = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '').replace(/[^ -~]/g, '').slice(0, 80);
                if (g) o.gpu = g;
                var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
            }
            return o;
        } catch (_) { return null; }
    }
    // The checks on screen now: our check card (marked in its srcdoc), or widgets in the proxied page's own document.
    function hcScan() {
        var frame = $('frame'), on = [];
        if (!frame || !frame.getClientRects().length) return on;
        var card = frame.getAttribute('srcdoc');
        if (card) { var m = /data-lb-check="([a-z]+\|[a-z0-9.-]+)"/.exec(card); if (m) on.push(m[1]); return on; }
        var doc = frame.contentDocument, url = window.LB_curUrl && window.LB_curUrl();
        if (!doc || !/^https?:/.test(url || '')) return on;
        var dom = siteOf(new URL(url).hostname), seen = hcSeen.get(doc) || new Set(); hcSeen.set(doc, seen);
        HC_WIDGETS.forEach(function (w) {
            doc.querySelectorAll(w[1]).forEach(function (f) {
                var box = f.parentElement;
                if (!box || f.closest('.grecaptcha-badge') || (w[0] === 'recaptcha' && box.querySelector('[name="h-captcha-response"]'))) return;   // invisible badge; hCaptcha's compat field
                var key = w[0] + '|' + dom, r = box.getBoundingClientRect(), shown = r.width >= 50 && r.height >= 30;
                if (shown && !seen.has(w[0])) { seen.add(w[0]); hcShown(key); }
                if (f.tagName === 'TEXTAREA' ? f.textLength > 0 : f.matches('[value]:not([value=""])')) hcPass(key); else if (shown) { if (HC[key] && doc.activeElement && doc.activeElement.tagName === 'IFRAME') HC[key].hit = true; on.push(key); }
            });
        });
        return on;
    }
    setInterval(function () {
        try {
            if (!hcOn() || document.visibilityState !== 'visible') return;
            hcScan().forEach(function (key) { var c = HC[key]; if (c && c.hit && !c.done && (c.ms += 1000) >= (window.LB_HC_STUCK || HC_STUCK)) { c.done = true; hcOut('stuck', key); } });
        } catch (_) {}
    }, 1000);
    window.LB_health = {
        // a full-page check card is about to show; returns the marker hcScan looks for
        check: function (kind, url) {
            try { if (!hcOn()) return ''; var key = kind + '|' + siteOf(new URL(url).hostname); hcShown(key); return ' data-lb-check="' + key.replace(/[^a-z0-9.|-]/g, '') + '"'; } catch (_) { return ''; }
        },
        // real content came back for this site: its full-page checks are passed (a widget passes only when it reports success)
        passed: function (url) {
            try { if (!hcOn()) return; var dom = siteOf(new URL(url).hostname); ['interstitial', 'hard', 'widget', 'bot'].forEach(function (k) { hcPass(k + '|' + dom); }); } catch (_) {}
        },
        load: function (ms, url) {
            try {
                if (!hcOn() || !/^https?:/i.test(url) || Math.random() >= 0.2) return;
                var dom = siteOf(new URL(url).hostname), i = 0, d = arRead(); if ((d.sn || 0) >= 50) return;
                while (i < SPEED_BUCKETS.length && ms > SPEED_BUCKETS[i]) i++;
                d.sn = (d.sn || 0) + 1;
                (d.s = d.s || []).push({ domain: SPEED_SITES.indexOf(dom) >= 0 ? dom : 'other', bucket: i < SPEED_BUCKETS.length ? String(SPEED_BUCKETS[i]) : 'over' });
                arLs().setItem(AQ, JSON.stringify(d)); arArm();
            } catch (_) {}
        }
    };
    // The "Share device details" rows show only once the server turns the feature on.
    if (window.LB_featuresReady) window.LB_featuresReady.then(function () { var row = $('lbDeviceDetail'); if (!row || window.LB_features.healthReports !== true) return;
        row.hidden = false;
        var hint = $('lbAutoReportsHint'); if (hint) hint.textContent = 'Tells us when a site fails to load or gets stuck on a bot check, and roughly how long pages take to show: only the site\'s main domain, never the page, your typing or who you are.';
    });

    /* ---------- Address bar: the domain picked out (UI.md 3.2). Focus selects all and shows the raw URL. ---------- */
    var TWO = /^(co|com|org|net|gov|edu|ac)\.[a-z]{2}$/;
    function splitUrl(v) {
        var u; try { u = new URL(v); } catch (_) { return null; }
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
        var labels = u.hostname.split('.'), keep = labels.length > 2 && TWO.test(labels.slice(-2).join('.')) ? 3 : 2;
        var dom = /^[\d.]+$|:/.test(u.hostname) || labels.length <= keep ? u.hostname : labels.slice(-keep).join('.');
        var sub = u.hostname.slice(0, u.hostname.length - dom.length);
        var rest = v.slice(v.indexOf(u.hostname) + u.hostname.length);
        return [v.slice(0, v.indexOf(u.hostname)) + sub, dom, rest];
    }
    window.LBUI.splitUrl = splitUrl;
    function buildUrlView() {
        var inp = $('url'), box = inp && inp.closest('.omnibox'); if (!inp || !box || $('lbUrlView')) return;
        var view = el('div', 'lb-urlview'); view.id = 'lbUrlView'; view.setAttribute('aria-hidden', 'true');
        var a = el('span', 'lb-uv-m'), b = el('span', 'lb-uv-d'), c = el('span', 'lb-uv-m lb-uv-p');
        view.append(a, b, c); box.appendChild(view);
        function paint() {
            var parts = !document.documentElement.hasAttribute('data-skin') && document.activeElement !== inp ? splitUrl(inp.value) : null;
            box.classList.toggle('lb-uv-on', !!parts);
            if (!parts) return;
            a.textContent = parts[0]; b.textContent = parts[1]; c.textContent = parts[2];
            var br = inp.getBoundingClientRect(), xr = box.getBoundingClientRect();
            view.style.left = (br.left - xr.left) + 'px'; view.style.width = br.width + 'px';
        }
        // The app sets url.value from code in many places; a setter hook repaints without touching those callers.
        var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
        Object.defineProperty(inp, 'value', { configurable: true, get: function () { return d.get.call(inp); }, set: function (v) { d.set.call(inp, v); paint(); } });
        inp.addEventListener('focus', function () { paint(); setTimeout(function () { inp.select(); }, 0); });
        inp.addEventListener('blur', paint); inp.addEventListener('input', paint);
        window.addEventListener('resize', paint);
        new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] });
        paint();
    }

    /* ---------- Workspaces (BF-4, features.workspaces, off): a button by the tabs opens the list. Data and switching live in LB_ws (app/main.js). ---------- */
    var wsDlg = null;
    function wsOn() { return !!(window.LB_ws && window.LB_ws.on()) && !document.documentElement.hasAttribute('data-skin'); }
    function paintWsBtn() {
        var b = $('lbWsBtn'); if (!b) return;
        b.hidden = !wsOn(); if (b.hidden) return;
        var cur = window.LB_ws.list().filter(function (w) { return w.current; })[0];
        b.lastChild.textContent = cur.name; b.title = 'Workspace: ' + cur.name; b.setAttribute('aria-label', 'Workspaces. Current: ' + cur.name);
    }
    function buildWs() {
        var tb = document.querySelector('.titlebar'); if (!tb || $('lbWsBtn')) return;
        var b = el('button', 'tool-btn'); b.id = 'lbWsBtn'; b.type = 'button'; b.hidden = true; b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-label', 'Workspaces');
        var i = el('i', 'fas fa-layer-group'); i.setAttribute('aria-hidden', 'true'); b.append(i, el('span', 'lb-ws-cur'));
        b.addEventListener('click', openWs);
        tb.insertBefore(b, tb.querySelector('.tab-strip-wrapper'));
        window.LB_featuresReady.then(paintWsBtn);
        document.addEventListener('lb-member', paintWsBtn);
        document.addEventListener('lb-ws', paintWsBtn);
        new MutationObserver(paintWsBtn).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] });
    }
    function closeWs() {
        if (!wsDlg) return;
        var back = wsDlg.back; wsDlg.root.remove(); wsDlg = null;
        if (back && back.isConnected) back.focus();
    }
    function openWs() {
        if (!wsOn() || wsDlg) return;
        var back = document.activeElement; if (!back || back === document.body) back = $('lbWsBtn');
        var root = el('div', 'lb-dlg'); root.id = 'lbWs'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'lbWsT');
        var card = el('div', 'lb-dlg-card lb-ws-card'); root.appendChild(card);
        wsDlg = { root: root, card: card, back: back };
        root.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeWs(); return; }
            if (e.key !== 'Tab') return;
            var f = [].filter.call(card.querySelectorAll('button, input'), function (x) { return !x.disabled; });
            var first = f[0], last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        });
        root.addEventListener('mousedown', function (e) { if (e.target === root) closeWs(); });
        document.body.appendChild(root);
        paintWs();
    }
    function wsButton(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
    function wsTitle(text) { var h = el('h2', 'lb-dlg-t', text); h.id = 'lbWsT'; wsDlg.card.textContent = ''; wsDlg.card.appendChild(h); }
    function paintWs(note) {
        wsTitle('Workspaces');
        var list = window.LB_ws.list(), box = el('div', 'lb-ws-list'), focus = null;
        list.forEach(function (w) {
            var row = el('div', 'lb-ws-row'), go = wsButton('lb-ws-go', null, function () { if (w.current) closeWs(); else wsSwitch(w.id); });
            var count = w.count + (w.count === 1 ? ' tab' : ' tabs');
            go.append(el('span', 'lb-ws-n', w.name), el('span', 'lb-ws-s', (w.current ? 'Open now, ' : '') + count + (w.readOnly ? '. Read only' : '')));
            if (w.current) { go.setAttribute('aria-current', 'true'); focus = go; }
            var ren = wsButton('lb-btn lb-ws-ren', 'Rename', function () { wsName('Rename workspace', w.name, function (n) { window.LB_ws.rename(w.id, n); wsChanged(); }); });
            ren.disabled = w.readOnly; ren.setAttribute('aria-label', 'Rename ' + w.name);
            var del = wsButton('lb-btn lb-ws-del', 'Delete', function () {
                wsAsk('Delete ' + w.name + '?', 'Its ' + count + ' will be closed and forgotten.', 'Delete', function () { wsDone(window.LB_ws.remove(w.id), true); });
            });
            del.disabled = list.length < 2; del.setAttribute('aria-label', 'Delete ' + w.name);
            row.append(go, ren, del); box.appendChild(row);
        });
        var msg = el('p', 'lb-note', note || ''); msg.setAttribute('role', 'status');
        var foot = el('div', 'lb-dlg-row'), add = wsButton('lb-btn lb-btn-p', 'New workspace', wsNew); add.id = 'lbWsNew';
        foot.append(wsButton('lb-btn', 'Close', closeWs), add);
        wsDlg.card.append(box, msg, foot);
        (focus || add).focus();
    }
    function wsChanged() { paintWsBtn(); paintWs(); }
    function wsDone(r, stay) {
        if (r === 'full') { paintWs('Could not save: this device\'s storage is full. Nothing was changed.'); return; }
        paintWsBtn(); if (stay) paintWs(); else closeWs();
    }
    function wsSwitch(id, force) {
        var r = window.LB_ws.switchTo(id, { force: force });
        if (r === 'typed') wsAsk('Switch anyway?', 'You have typed something in a tab. It will be lost when the tab is put to sleep.', 'Switch', function () { wsSwitch(id, true); });
        else if (r === 'readonly') wsAsk('Switch anyway?', 'This workspace is read-only on your plan, so the changes to its tabs will not be kept.', 'Switch', function () { wsSwitch(id, true); });
        else wsDone(r);
    }
    function wsNew() {
        if (!window.LB_ws.canCreate()) { closeWs(); if (window.LB_go) window.LB_go('limitless://plans'); return; }
        wsName('New workspace', '', function (n) {
            var made = window.LB_ws.create(n);
            if (made.r === 'ok') wsSwitch(made.id); else wsDone(made.r);
        });
    }
    function wsName(title, value, done) {
        wsTitle(title);
        var input = el('input', 'lb-dlg-in'); input.id = 'lbWsName'; input.type = 'text'; input.maxLength = 40; input.value = value; input.autocomplete = 'off';
        input.setAttribute('aria-label', 'Workspace name'); input.placeholder = 'For example: School';
        input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(input.value); } });
        var foot = el('div', 'lb-dlg-row'); foot.append(wsButton('lb-btn', 'Cancel', function () { paintWs(); }), wsButton('lb-btn lb-btn-p', 'Save', function () { done(input.value); }));
        wsDlg.card.append(input, foot); input.focus(); input.select();
    }
    function wsAsk(title, text, yes, done) {
        wsTitle(title);
        var foot = el('div', 'lb-dlg-row'), no = wsButton('lb-btn', 'Cancel', function () { paintWs(); }), ok = wsButton('lb-btn lb-btn-p', yes, done); no.id = 'lbWsNo'; ok.id = 'lbWsYes';
        foot.append(no, ok); wsDlg.card.append(el('p', 'lb-note', text), foot); no.focus();
    }

    /* ---------- Tab layout: top (classic, default) or side rail (UI.md 3.1), limitless:tablayout:v1 ---------- */
    var TL = 'limitless:tablayout:v1';
    function tabLayout() { return store(TL) === 'side' ? 'side' : 'top'; }
    function applyTabs() {
        var side = tabLayout() === 'side', h = document.documentElement;
        h.setAttribute('data-lb-tabs', tabLayout());
        h.toggleAttribute('data-lb-rail-min', side && (window.innerWidth < 1200 || store('limitless:tabrail:v1') === 'min'));
        document.querySelectorAll('#lbTabLayoutSeg button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.v === tabLayout() ? 'true' : 'false'); });
        var t = $('lbRailToggle'); if (t) t.hidden = !side;
    }
    window.LBUI.setTabLayout = function (v) { store(TL, v === 'side' ? 'side' : 'top'); applyTabs(); };
    function buildTabs() {
        var tb = document.querySelector('.titlebar'); if (!tb || $('lbRailToggle')) return;
        var t = el('button', 'tool-btn'); t.id = 'lbRailToggle'; t.type = 'button'; t.hidden = true; t.setAttribute('aria-label', 'Collapse or expand the tab rail'); t.title = 'Collapse or expand tabs';
        t.appendChild(icon('sidebar')); t.addEventListener('click', function () { var min = document.documentElement.hasAttribute('data-lb-rail-min'); store('limitless:tabrail:v1', min ? 'full' : 'min'); document.documentElement.toggleAttribute('data-lb-rail-min', !min); });
        tb.insertBefore(t, tb.firstChild);
        document.querySelectorAll('#lbTabLayoutSeg button').forEach(function (b) { b.addEventListener('click', function () { window.LBUI.setTabLayout(b.dataset.v); }); });
        window.addEventListener('resize', applyTabs);
        applyTabs();
    }
    /* The member strip pinned at the foot of the vertical rail (1.1 WP2); CSS shows it only with data-lb-tabs=side, the mark alone when the rail is collapsed */
    function paintRailMe() {
        var tb = document.querySelector('.titlebar'); if (!tb) return;
        var old = tb.querySelector('.lb-rail-me'), m = member(); if (old) old.remove();
        if (!m) return;
        var c = memberCard(m, 'strip', { tag: 'button' }); c.classList.add('lb-rail-me'); c.setAttribute('aria-label', 'Membership: ' + (m.name || '') + ', number ' + pad(m.number));
        c.addEventListener('click', function () { openSettings('membership'); }); tb.appendChild(c);
    }

    /* ---------- The card turns over (1.1 WP2, DESIGN-GAPS 12): the first open after a plan is granted ---------- */
    var LT = 'limitless:lasttier:v1', LG = 'limitless:lastgrant:v1';
    // Escape closes the newest card wherever focus is (it can move off the card), Tab stays in it, and focus goes back after.
    function modal(d, onClose) {
        var back = document.activeElement;
        function close() { document.removeEventListener('keydown', key, true); if (onClose) onClose(); d.remove(); if (back && back.isConnected) back.focus(); }
        function key(e) {
            if (!d.isConnected) return document.removeEventListener('keydown', key, true);
            var all = document.querySelectorAll('.lb-dlg'); if (all[all.length - 1] !== d) return;
            if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
            else if (e.key === 'Tab') {
                var f = d.querySelectorAll('button, a[href], input, select, textarea'); if (!f.length) return;
                var i = Array.prototype.indexOf.call(f, document.activeElement);
                e.preventDefault(); f[(i < 0 ? 0 : i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
            }
        }
        document.addEventListener('keydown', key, true);
        return close;
    }
    function closeGranted() { var d = $('lbGranted'); if (d) d.remove(); }
    function showGranted(m, oldTier) {
        closeGranted();
        var tier = tierOf(m), d = el('div', 'lb-dlg lb-gr'); d.id = 'lbGranted'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'lbGrT'); d.dataset.tier = tier;
        var card = el('div', 'lb-dlg-card lb-gr-card lb-tier-' + tier), stack = el('div', 'lb-gr-stack');
        var o = memberCard(m, 'card', { tier: oldTier }); o.classList.add('lb-gr-old'); var n = memberCard(m, 'card'); n.classList.add('lb-gr-new');
        var sw = el('div', 'lb-gr-sweep'), sp = el('div', 'lb-gr-sparks'); sp.setAttribute('aria-hidden', 'true');
        for (var i = 0; i < 12; i++) { var a = Math.PI * 2 * i / 12 + .3, r = 90 + (i % 3) * 28, k = el('i'); k.style.setProperty('--dx', Math.round(Math.cos(a) * r * 1.4) + 'px'); k.style.setProperty('--dy', Math.round(Math.sin(a) * r) + 'px'); k.style.animationDelay = (.8 + (i % 4) * .05) + 's'; sp.appendChild(k); }
        stack.append(o, n, sw, sp); card.appendChild(stack);
        var msg = el('div', 'lb-gr-msg'), h = el('h2', 'lb-gr-t'); h.id = 'lbGrT'; h.appendChild(document.createTextNode('You are now ')); h.appendChild(el('em', null, TIER_NAME[tier])); msg.appendChild(h);
        var p = m.plan || {};
        msg.appendChild(el('p', 'lb-note', (p.paidUntil ? 'From today until ' + fmtDate(p.paidUntil) + '. ' : 'From today. ') + 'Your new theme and certificate are ready in Membership.'));
        card.appendChild(msg);
        var close = modal(d), row = el('div', 'lb-dlg-row'), go = el('button', 'lb-btn lb-btn-p', 'See what is new'), later = el('button', 'lb-btn', 'Later'); go.type = later.type = 'button';
        go.addEventListener('click', function () { close(); openSettings('membership'); }); later.addEventListener('click', close);
        row.append(go, later); card.appendChild(row); d.appendChild(card); document.body.appendChild(d); go.focus();
    }
    // Shown when the tier rises (limitless:lasttier:v1) or the gate's plan.grantedAt moves (limitless:lastgrant:v1, also a renewal). First load ever, a drop and the same state stay silent.
    function grantCheck(m) {
        var p = m && m.plan; if (!p) return;
        var tier = tierOf(m), lt = store(LT), lg = store(LG), gr = p.grantedAt != null ? Number(p.grantedAt) : null, known = RANK[lt] != null;
        var rise = known && RANK[tier] > RANK[lt], regrant = gr != null && lg != null && gr > Number(lg) && tier !== 'ordinal';
        store(LT, tier); if (gr != null) store(LG, String(gr));
        if (rise || regrant) showGranted(m, known ? lt : 'ordinal');
    }

    /* ---------- Settings in six groups (UI.md 5): each group shows its old sections together; keys and handlers are untouched ---------- */
    var GROUPS = [
        ['search', 'General', ['search', 'homescreen', 'shortcuts', 'language']],
        ['appearance', 'Appearance', ['appearance', 'skins']],
        ['privacy', 'Privacy and data', ['privacy', 'cache', 'filesandmedia']],
        ['connection', 'Connection', ['connection', 'fallback']],
        ['membership', 'Membership', ['membership']],
        ['about', 'About', ['about']]
    ];
    function groupOf(sec) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i][2].indexOf(sec) >= 0) return GROUPS[i]; return null; }
    window.LBUI.groupTitle = function (sec) { var g = groupOf(sec); return g ? g[1] : null; };
    var settleGuard = false;
    function settle() {
        if (settleGuard) return;
        var secs = document.querySelectorAll('.settings-section[data-lb-group]');
        var shown = null; secs.forEach(function (e) { if (!shown && e.style.display !== 'none' && e.style.display !== '') shown = e; });
        if (!shown) return;
        var g = groupOf(shown.dataset.section); if (!g) return;
        settleGuard = true;
        g[2].forEach(function (id) { var e = document.querySelector('.settings-section[data-section="' + id + '"]'); if (e) e.style.display = 'flex'; });
        document.querySelectorAll('.settings-nav-item').forEach(function (b) { b.classList.toggle('active', b.dataset.section === g[0]); });
        settleGuard = false;
        if (s2) s2Refresh();
        if (g[0] === 'membership') paintMembership();
    }
    function buildSettings() {
        var page = $('settingsPage'); if (!page) return;
        GROUPS.forEach(function (g) { g[2].forEach(function (id) { var e = document.querySelector('.settings-section[data-section="' + id + '"]'); if (e) e.dataset.lbGroup = g[0]; }); });
        var mo = new MutationObserver(settle);
        if (window.LB_featuresReady) window.LB_featuresReady.then(screens2);
        document.querySelectorAll('.settings-section').forEach(function (e) { mo.observe(e, { attributes: true, attributeFilter: ['style'] }); });
        // Developer mode card (General)
        var gen = document.querySelector('.settings-section[data-section="search"]');
        if (gen && !$('lbDevCard')) {
            var card = el('div', 'settings-card'); card.id = 'lbDevCard';
            var head = el('div', 'settings-card-head'); head.appendChild(icon('code')); head.appendChild(document.createTextNode(' Developer mode'));
            var body = el('div', 'settings-card-body'); var row = el('div', 'lb-row-set');
            var t = el('div'); t.appendChild(el('div', 'settings-switch-label', 'Show developer tools')); t.appendChild(el('div', 'lb-note', 'Adds the logs, page inspector and metrics buttons to the toolbar. The keyboard shortcuts work either way.'));
            var sw = el('button', 'lb-switch'); sw.id = 'lbDevSwitch'; sw.type = 'button'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-label', 'Developer mode');
            sw.addEventListener('click', function () { setDev(!devOn()); });
            row.append(t, sw); body.appendChild(row); card.append(head, body); gen.appendChild(card); applyDev();
        }
    }

    /* ---------- Settings A (features.screens2, off): search, a Labs entry and the Privacy order. Existing nodes are moved, never rewritten. ---------- */
    var s2 = null;
    function syncGroup(sec) {
        if (!s2 || sec.dataset.section !== 'sync') return null;
        var nav = document.querySelector('.settings-nav-item[data-section="sync"]');
        return nav && nav.style.display !== 'none' ? ['sync', 'Sync'] : null;
    }
    function s2Block(id, title, nodes) {
        var box = el('div', 'lb-set-block'); box.setAttribute('role', 'group'); box.setAttribute('aria-labelledby', id);
        var h = el('h2', 'lb-set-h', title); h.id = id; box.appendChild(h);
        nodes.forEach(function (n) { if (n) box.appendChild(n); });
        return box;
    }
    function s2Label(row, label, hint) {
        if (!row) return;
        row.querySelector('.settings-switch-label').textContent = label;
        if (hint) row.querySelector('.settings-hint').textContent = hint;
    }
    function s2Privacy() {
        var sec = document.querySelector('.settings-section[data-section="privacy"]');
        function row(id) { var e = $(id); return e && e.closest('.settings-switch-row'); }
        var block = row('settingsBlockSwitch'), cookie = row('settingsCookieSwitch'), auto = row('settingsAutoReportsSwitch'), device = $('lbDeviceDetail');
        var ta = $('settingsAllowlistTextarea'), clear = $('settingsClearCache');
        if (!sec || !block || !cookie || !auto || !device || !ta || !clear) return;
        var old = block.closest('.settings-card');
        s2Label(block, 'Block ads and trackers', 'On every site unless you turn it off there');
        s2Label(cookie, 'Hide cookie banners');
        var sites = el('details', 'lb-set-sites'), sum = el('summary'), t = el('div');
        var count = el('div', 'settings-hint'); count.id = 'lbSetSitesN';
        t.appendChild(el('div', 'settings-switch-label', 'Sites where ads are allowed')); t.appendChild(count);
        var edit = el('span', 'lb-set-edit', 'Edit'); edit.appendChild(icon('chevron-right')); sum.append(t, edit);
        sites.append(sum, ta.parentElement);
        sec.prepend(
            s2Block('lbSetBlocking', 'Blocking', [block, cookie, sites]),
            s2Block('lbSetWeGet', 'What we get', [auto, device]),
            s2Block('lbSetClean', 'Clean up', [clear.parentElement.parentElement])
        );
        if (old) old.remove();   // only its dividers are left
        var save = $('settingsSaveAllowlist'); if (save) save.addEventListener('click', function () { setTimeout(s2Refresh, 0); });
    }
    // The device details rows exist only with health reports on; the words are those of the approved reports card where they match what is sent.
    function s2Reports() {
        if (window.LB_features.healthReports !== true) return;
        var hint = $('lbAutoReportsHint'); if (hint) hint.textContent = 'Which sites failed, which bot checks came up and if they got stuck, and how long popular sites took. Never who you are or what page';
        var model = $('settingsDeviceModel'); if (!model || $('lbSetModelHint')) return;
        model.placeholder = 'For example Lenovo 300e';
        var n = el('div', 'settings-hint', 'Chromebooks do not tell websites their model, so you type it.'); n.id = 'lbSetModelHint';
        model.setAttribute('aria-describedby', n.id); model.after(n);
    }
    // Most switches are bare divs with a click handler: give them a role, a name and the keyboard.
    function s2Switches() {
        document.querySelectorAll('#settingsPage .settings-switch:not([tabindex])').forEach(function (sw) {
            var row = sw.closest('.settings-switch-row') || sw.parentElement, label = row.querySelector('.settings-switch-label');
            sw.tabIndex = 0; sw.setAttribute('role', 'switch');
            if (label && !sw.hasAttribute('aria-label')) sw.setAttribute('aria-label', label.textContent.replace(/\s+/g, ' ').trim());
            function paint() { sw.setAttribute('aria-checked', sw.classList.contains('on') ? 'true' : 'false'); }
            new MutationObserver(paint).observe(sw, { attributes: true, attributeFilter: ['class'] }); paint();
            sw.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sw.click(); } });
        });
    }
    function s2Refresh() {
        s2Switches();
        var n = $('lbSetSitesN'); if (!n) return;
        var list = []; try { list = JSON.parse((window.LB_ls || localStorage).getItem('limitless:adblock:allowlist:v1') || '[]'); } catch (_) {}
        n.textContent = list.length === 1 ? '1 site' : (list.length || 'No') + ' sites';
    }
    // Opens the group that holds the setting and puts focus on its control (the label itself when it has none).
    function s2Go(row) {
        s2.input.value = ''; s2Find();
        var nav = document.querySelector('.settings-nav-item[data-section="' + row.group + '"]'); if (nav) nav.click();
        setTimeout(function () {
            var label = row.node, sec = label.closest('.settings-section'), target = null;
            for (var d = label.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
            var head = label.classList.contains('settings-card-head');
            for (var n = head ? label.parentElement : label; n && n !== sec && !target; n = n.parentElement) {
                if (n.tagName === 'DETAILS' && label.closest('summary')) target = n.querySelector('summary');
                else target = Array.prototype.find.call(n.querySelectorAll('input, select, textarea, button, [tabindex]'), function (c) { return !c.disabled && c.getClientRects().length; }) || null;
                if (n.classList.contains('settings-card') || n.classList.contains('lb-set-block')) break;
            }
            if (!target) { target = label; label.tabIndex = -1; }
            target.scrollIntoView({ block: 'center' }); target.setAttribute('data-lb-found', ''); target.focus();
            target.addEventListener('blur', function () { target.removeAttribute('data-lb-found'); }, { once: true });
        }, 0);
    }
    function s2Find() {
        var q = s2.input.value.trim().toLowerCase(), words = q.split(/\s+/);
        s2.main.classList.toggle('lb-set-searching', !!q);
        s2.list.textContent = ''; s2.hits = [];
        if (q) s2.hits = settingRows().filter(function (r) { var t = (r.label + ' ' + r.hint).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); });
        s2.hits.forEach(function (r) {
            var li = el('li'), b = el('button', 'lb-set-hit'); b.type = 'button';
            b.appendChild(el('span', 'lb-set-hit-l', r.label)); b.appendChild(el('span', 'lb-set-hit-g', r.sub));
            if (r.hint) b.appendChild(el('span', 'lb-set-hit-h', r.hint));
            b.addEventListener('click', function () { s2Go(r); });
            li.appendChild(b); s2.list.appendChild(li);
        });
        var n = s2.hits.length;
        s2.status.textContent = !q ? '' : n ? n + (n === 1 ? ' setting found' : ' settings found') : 'No settings match "' + s2.input.value.trim() + '".';
        s2.status.classList.toggle('lb-set-none', !!q && !n);
    }
    function s2Search(main) {
        var box = el('div', 'lb-set-search'); box.setAttribute('role', 'search');
        var field = el('div', 'lb-set-field'), input = el('input'); input.type = 'search'; input.id = 'lbSetSearch'; input.autocomplete = 'off'; input.spellcheck = false;
        input.placeholder = 'Search all settings'; input.setAttribute('aria-label', 'Search all settings');
        field.append(icon('search'), input);
        var status = el('div', 'lb-set-status'); status.id = 'lbSetStatus'; status.setAttribute('role', 'status');
        var list = el('ul', 'lb-set-results'); list.id = 'lbSetResults'; list.setAttribute('aria-label', 'Search results');
        box.append(field, status, list); main.prepend(box);
        s2 = { main: main, input: input, status: status, list: list, hits: [] };
        input.addEventListener('focus', paintMembership);   // the membership page is painted on demand
        input.addEventListener('input', s2Find);
        box.addEventListener('keydown', function (e) {
            var rows = Array.prototype.slice.call(list.querySelectorAll('button')), i = rows.indexOf(document.activeElement);
            if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); input.value = ''; s2Find(); input.focus(); }
            else if (e.key === 'Enter' && e.target === input && s2.hits[0]) { e.preventDefault(); s2Go(s2.hits[0]); }
            else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) { e.preventDefault(); var to = i + (e.key === 'ArrowDown' ? 1 : -1); (to < 0 ? input : rows[Math.min(to, rows.length - 1)]).focus(); }
        });
        // Picking a group in the side menu leaves the search.
        document.querySelectorAll('.settings-nav-item').forEach(function (b) { b.addEventListener('click', function () { if (input.value) { input.value = ''; s2Find(); } }); });
    }
    function s2Labs() {
        var after = document.querySelector('.settings-nav-item[data-section="membership"]');
        if (window.LB_features.labs !== true || !after) return;
        var b = el('button', 'settings-nav-item'); b.type = 'button'; b.id = 'lbSetLabs';
        b.appendChild(icon('puzzle')); b.appendChild(el('span', null, 'Labs'));
        // capture and stop: this entry opens a page, it is not a group of this one
        b.addEventListener('click', function (e) { e.stopImmediatePropagation(); if (window.LB_go) window.LB_go('limitless://labs'); }, true);
        after.after(b);
    }
    function screens2() {
        var page = $('settingsPage'), first = page && page.querySelector('.settings-section');
        if (!first || window.LB_features.screens2 !== true || s2) return;
        page.classList.add('lb-s2');
        var main = first.parentElement; main.classList.add('lb-set-main');
        var side = page.querySelector('.lb-set-side'); if (side) side.prepend(el('h1', 'lb-set-title', 'Settings'));
        s2Search(main); s2Privacy(); s2Reports(); s2Labs(); s2Refresh();
    }

    /* ---------- Membership page, plan limits and expiry notices (UI.md 6.4, PAID-TIERS-PLAN) ---------- */
    function fmtDate(ms) { return new Date(ms).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' }); }
    function fmtMonth(ms) { return new Date(ms).toLocaleDateString('en', { month: 'long', year: 'numeric' }); }
    function gib(b) { return (b / 1073741824).toFixed(b >= 10737418240 ? 0 : 1) + ' GiB'; }
    function limitLines(m) {
        var l = (m && m.plan && m.plan.limits) || {}, out = [];
        if (l.tabs) out.push(['Open tabs', String(l.tabs)]);
        if (l.dailyMinutes) out.push(['Daily time', l.dailyMinutes >= 60 ? (l.dailyMinutes / 60) + ' hours' : l.dailyMinutes + ' minutes']);
        if (l.weeklyGb) out.push(['Data per week', l.weeklyGb + ' GB']);
        if (l.monthlyGb) out.push(['Data per month', l.monthlyGb + ' GB']);
        if (l.speedMbps) out.push(['Speed', 'up to ' + l.speedMbps + ' Mbit/s']);
        if (l.downloadMbPerFile != null && l.downloadsPerDay != null) out.push(['Downloads', 'up to ' + (l.downloadMbPerFile >= 1024 ? l.downloadMbPerFile / 1024 + ' GB' : l.downloadMbPerFile + ' MB') + ' each, ' + (l.downloadsPerDay > 0 ? l.downloadsPerDay + ' a day' : 'any number a day')]);
        if (l.videoMaxP != null) out.push(['Video', l.videoMaxP > 0 ? 'up to ' + l.videoMaxP + 'p' : 'No limit']);
        if (l.loadNowPerDay) out.push(['Load Now', l.loadNowPerDay + ' a day']);
        return out;
    }
    /* Expiry notice: 14 days and 3 days before paidUntil (in app only). Executive and Ordinal have no end date. */
    function expiry(m, now) {
        var p = m && m.plan; if (!p || !p.paidUntil || p.tier === 'ordinal') return null;
        var days = Math.ceil((p.paidUntil - (now || Date.now())) / 864e5);
        if (days > 14 || days < 1) return null;
        return { days: days, level: days <= 3 ? 'soon' : 'near', text: days <= 3 ? 'Your ' + TIER_NAME[p.tier] + ' plan ends in ' + days + (days === 1 ? ' day' : ' days') + ', on ' + fmtDate(p.paidUntil) + '.' : 'Your ' + TIER_NAME[p.tier] + ' plan ends on ' + fmtDate(p.paidUntil) + '.' };
    }
    window.LBUI.expiry = expiry;
    function plansLine(m) {
        var open = m && m.plan && m.plan.plansOpen === true, n = el('div', 'lb-pl');
        if (!open) { n.textContent = 'Paid plans are coming soon.'; n.dataset.state = 'soon'; return n; }
        n.dataset.state = 'open'; n.appendChild(document.createTextNode('Paid plans are open. '));
        var a = el('a', null, 'See the plans'); a.href = 'limitless://plans'; a.addEventListener('click', function (e) { e.preventDefault(); if (window.LB_go) window.LB_go('limitless://plans'); }); n.appendChild(a); return n;
    }
    window.LBUI.plansLine = plansLine;
    /* ---------- Notices that follow the theme (1.1 WP3, DESIGN-GAPS 7) ----------
     * One card for plan notices: surface, line and accent come from the member's theme, the tier shows only in the 16 px mark,
     * urgency is the day count and a stronger border (data-level="soon"), never a new colour. */
    function notice(o) {
        var n = el('div', 'lb-nt' + (o.cls ? ' ' + o.cls : '')); n.setAttribute('role', 'status');
        if (o.id) n.id = o.id; if (o.level) n.dataset.level = o.level; if (o.kind) n.dataset.kind = o.kind;
        if (o.tier) n.appendChild(markSvg(o.tier, 16));
        if (o.days != null) n.appendChild(el('span', 'lb-nt-n', String(o.days)));
        var t = el('div', 'lb-nt-t'); t.appendChild(el('div', 'lb-nt-h', o.title)); if (o.text) t.appendChild(el('div', 'lb-nt-s', o.text)); n.appendChild(t);
        if (o.action) { var a = el('button', 'lb-nt-a', o.action.label); a.type = 'button'; a.addEventListener('click', o.action.fn); n.appendChild(a); }
        if (o.dismiss) { var x = el('button', 'lb-nt-x'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.title = 'Dismiss'; x.appendChild(icon('close')); x.addEventListener('click', function () { n.remove(); if (o.onDismiss) o.onDismiss(); }); n.appendChild(x); }
        return n;
    }
    window.LBUI.notice = notice;
    function fmtLong(ms) { return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); }
    /* The Director's notice card: formal (centred), letter (left, signed) or plan (a ledger, plain wording where money is involved).
     * o: {kind, stamp, title, text, rows: [[label, value]], sig} */
    function directorNotice(o) {
        var c = el('div', 'lb-dn lb-dn-' + o.kind);
        if (o.stamp) c.appendChild(el('div', 'lb-nt-stamp', o.stamp));
        var h = el('h2', 'lb-dn-t', o.title); c.appendChild(h);
        if (o.text) c.appendChild(el('p', 'lb-dn-p', o.text));
        if (o.rows && o.rows.length) { var led = el('div', 'lb-led'); o.rows.forEach(function (r) { var row = el('div', 'lb-led-r'); row.appendChild(el('span', 'lb-led-k', r[0])); row.appendChild(el('span', 'lb-led-v', r[1])); led.appendChild(row); }); c.appendChild(led); }
        if (o.sig) { c.appendChild(el('div', 'lb-nt-sig', 'The Director')); c.appendChild(el('div', 'lb-nt-role', 'Director, Gamble Limited Ltd.')); }
        return { card: c, title: h };
    }
    window.LBUI.directorNotice = directorNotice;
    /* Plan ended by the Director: opened from lb-member when /_lb/me carries plan.endedNotice {tier, reason, fault, endedAt, paid, refund, paidUntil}.
     * The ledger shows only the fields the gate sent. Shown once per endedAt. */
    var ENDED_KEY = 'limitless:plan-ended:v1';
    function has(v) { return v != null && v !== ''; }
    function endedCheck(m) {
        var e = m && m.plan && m.plan.endedNotice; if (!e || !e.endedAt || $('lbPlanEnded') || store(ENDED_KEY) === String(e.endedAt)) return;
        var tn = TIER_NAME[e.tier] || 'paid', now = TIER_NAME[tierOf(m)] || 'Ordinal', rows = [['Plan', tn + (e.paidUntil ? ', paid until ' + fmtLong(e.paidUntil) : '')]];
        if (has(e.reason)) rows.push(['Reason', String(e.reason)]);
        if (has(e.paid)) rows.push(['Paid', String(e.paid)]);
        if (has(e.refund)) rows.push(['Refund', String(e.refund)]);
        var dn = directorNotice({ kind: 'plan', stamp: e.fault ? 'Ended in error' : 'Plan ended', title: e.fault ? 'Your ' + tn + ' plan was ended by mistake' : 'Your ' + tn + ' plan has ended',
            text: e.fault ? 'This was our mistake. You are on ' + now + ' now.' : 'Your plan ended on ' + fmtLong(e.endedAt) + '. You are on ' + now + ' now.', rows: rows, sig: true });
        var d = el('div', 'lb-dlg'); d.id = 'lbPlanEnded'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'lbPlanEndedT'); dn.title.id = 'lbPlanEndedT';
        var card = el('div', 'lb-dlg-card'); card.appendChild(dn.card);
        var row = el('div', 'lb-dlg-row'), ok = el('button', 'lb-btn lb-btn-p', 'OK'); ok.type = 'button';
        var close = modal(d, function () { store(ENDED_KEY, String(e.endedAt)); }); ok.addEventListener('click', close); row.appendChild(ok); card.appendChild(row); d.appendChild(card);
        document.body.appendChild(d); ok.focus();
    }
    /* Membership panel (1.1 WP2, DESIGN-GAPS 4): the card first, a summary row (only cells that have data), plain rows, the limits folded. */
    function sumCell(label, value, frac) {
        var c = el('div', 'lb-sum-c'); c.appendChild(el('div', 'lb-sum-l', label)); c.appendChild(el('div', 'lb-sum-v', value));
        if (frac != null) { var b = el('div', 'lb-bar'); b.setAttribute('role', 'progressbar'); b.setAttribute('aria-label', label); b.setAttribute('aria-valuemin', '0'); b.setAttribute('aria-valuemax', '100'); b.setAttribute('aria-valuenow', String(Math.round(Math.max(0, Math.min(1, frac)) * 100))); var f = el('i'); f.style.width = Math.max(0, Math.min(1, frac)) * 100 + '%'; b.appendChild(f); c.appendChild(b); }
        return c;
    }
    function summaryRow(m, tier) {
        var p = m.plan || {}, l = p.limits || {}, c = p.cap, cells = [];
        if (tier === 'executive' && p.loadNowLeft != null) cells.push(sumCell('Load Now', p.loadNowLeft + ' left today', l.loadNowPerDay ? p.loadNowLeft / l.loadNowPerDay : null));
        else if (c && c.capGb > 0) cells.push(sumCell(l.monthlyGb && !l.weeklyGb ? 'This month' : 'This week', num(c.usedGb || 0) + ' of ' + num(c.capGb) + ' GB', (c.usedGb || 0) / c.capGb));
        if (p.topupGbLeft > 0) cells.push(sumCell('Extra data', num(p.topupGbLeft) + ' GB left', l.topupGb ? p.topupGbLeft / l.topupGb : null));
        if (p.paidUntil && tier !== 'ordinal') { var d = Math.ceil((p.paidUntil - Date.now()) / 864e5); if (d > 0) cells.push(sumCell('Your plan', d + (d === 1 ? ' day left' : ' days left'), Math.min(1, d / 365))); }
        if (!cells.length) return null;
        var row = el('div', 'lb-sum'); cells.forEach(function (c2) { row.appendChild(c2); }); return row;
    }
    function mpRow(label, parts) {
        var r = el('div', 'lb-row'), v = el('div', 'lb-row-v'); r.appendChild(el('div', 'lb-row-l', label));
        parts.forEach(function (x) { if (x) v.appendChild(x); }); r.appendChild(v); return r;
    }
    function paintMembership() {
        var root = $('lbMemberPage'); if (!root) return;
        var m = member(); root.textContent = '';
        if (!m) { var card = el('div', 'settings-card'), body = el('div', 'settings-card-body'); body.appendChild(el('div', 'settings-hint', 'Membership details appear here once you are signed in with a member account.')); card.appendChild(body); root.appendChild(card); return; }
        var tier = tierOf(m), p = m.plan || {};
        var wrap = el('div', 'lb-mp-card'); wrap.appendChild(memberCard(m, 'card')); root.appendChild(wrap);
        var sum = summaryRow(m, tier); if (sum) root.appendChild(sum);
        var rows = el('div', 'lb-rows'); root.appendChild(rows);
        var ex = expiry(m);
        if (p.paidUntil && tier !== 'ordinal') rows.appendChild(mpRow('Paid until', [el('span', null, fmtDate(p.paidUntil)), ex ? el('div', 'lb-note lb-warn', ex.text) : null]));
        if (p.plansOpen === true && p.trialAvailable) {
            var next = tier === 'ordinal' ? 'cardinal' : 'prime', tb = el('button', 'lb-btn', 'Start trial'), msg = el('span', 'lb-note'); tb.type = 'button'; msg.setAttribute('role', 'status');
            tb.addEventListener('click', function () {
                tb.disabled = true;
                fetch('/_lb/trial', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' }).then(function (r) { if (r.status === 200) { if (window.LB_meRefresh) window.LB_meRefresh(); } else { tb.disabled = false; msg.textContent = 'The trial could not start right now.'; } }, function () { tb.disabled = false; msg.textContent = 'The trial could not start right now.'; });
            });
            rows.appendChild(mpRow('Try ' + TIER_NAME[next] + ' for 24 hours', [tb, msg]));
        }
        var cert = [];
        if (m.certificateCode) {
            cert.push(el('div', 'lb-note', 'Certificate code ' + m.certificateCode));
            ['screen', 'print'].forEach(function (v) { var a = el('a', 'lb-btn', v === 'screen' ? 'Download PDF (screen)' : 'Download PDF (print)'); a.href = '/_lb/me/certificate.pdf?variant=' + v; a.download = ''; a.style.marginRight = '8px'; cert.push(a); });
        } else cert.push(el('div', 'lb-note', 'Certificates begin at the Cardinal plan. Your member card is on the start page.'));
        rows.appendChild(mpRow('Certificate', cert));
        var pill = el('span', 'lb-pill'); pill.dataset.standing = m.standing || 'good'; pill.appendChild(el('i', 'lb-dot'));
        pill.appendChild(document.createTextNode((STANDING[m.standing] || STANDING.good) + (m.standing === 'suspended' && m.standingUntil ? ' until ' + fmtDate(m.standingUntil) : '')));
        rows.appendChild(mpRow('Standing', [pill]));
        var ra = el('a', null, 'Read the Rules'); ra.href = '/legal/terms.html'; ra.target = '_blank'; ra.rel = 'noopener';
        var chv = el('span', null, (m.charterVersion || 'Not signed') + ' '); chv.appendChild(ra);
        rows.appendChild(mpRow('Charter', [chv]));
        // the limit lines stay as they were (plans slice), folded
        var inc = el('details', 'lb-incl'); inc.appendChild(el('summary', null, 'What your ' + TIER_NAME[tier] + ' plan includes'));
        var dl = el('dl', 'lb-dl'); limitLines(m).forEach(function (r) { dl.appendChild(el('dt', null, r[0])); dl.appendChild(el('dd', null, r[1])); });
        var u = p.used; if (u) { dl.appendChild(el('dt', null, 'Used today')); dl.appendChild(el('dd', null, gib(u.todayBytes || 0))); }
        inc.appendChild(dl); root.appendChild(inc);
        if (tier === 'ordinal' || tier === 'cardinal' || tier === 'prime') root.appendChild(plansLine(m));
        if (feat('siteReport')) root.appendChild(siteCard());
        if (warmAvail()) root.appendChild(warmCard());
    }
    document.addEventListener('lb-member', function () { var g = document.querySelector('.settings-section[data-section="membership"]'); if (g && g.style.display === 'flex') paintMembership(); });

    /* ---------- Bot check (a plain card, never a way around it): TESTING 10 ---------- */
    // 1.1 (docs/1.1/BOTCHECK.md): only a real interstitial counts, never a bare substring. A 403/429/503 is a challenge when
    // the response headers say so (cf-mitigated: challenge), or a vendor marker sits in a SMALL page (Cloudflare "Just a moment" /
    // "Attention Required", Akamai, PerimeterX, DataDome, Imperva) or a captcha widget is nearly all the page has. A login or
    // error page that merely embeds reCAPTCHA is long and has real text, so it is not flagged. features.botCard=false restores the old test.
    window.LB_botCheck = function (status, html, hdrs) {
        // 1.2 M (features.errCard): a challenge page can also come as 200 or 202 (AWS WAF: x-amzn-waf-action: challenge) and Tumblr's own
        // "Checking your browser" page is a small 403; same plain card, still no solving
        var ec = feat('errCard') && feat('botCard');
        if (status !== 403 && status !== 429 && status !== 503 && !(ec && (status === 200 || status === 202))) return false;
        var t = String(html || '').slice(0, 60000);
        if (status < 400) {
            var h0 = {}; try { Object.keys(hdrs || {}).forEach(function (k) { h0[k.toLowerCase()] = String(hdrs[k]).toLowerCase(); }); } catch (_) {}
            var m0 = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(t);
            return /challenge/.test(h0['x-amzn-waf-action'] || '') || (String(html || '').length < 20000 && !!m0 && /^(Checking your browser|Verifying you are human)/i.test(m0[1].replace(/\s+/g, ' ').trim()));
        }
        if (!feat('botCard')) return /cf-chl|cdn-cgi\/challenge-platform|Just a moment\.\.\.|g-recaptcha|h-captcha|hcaptcha\.com\/1\/api|Attention Required! \| Cloudflare/i.test(t);
        var h = {}; try { Object.keys(hdrs || {}).forEach(function (k) { h[k.toLowerCase()] = String(hdrs[k]).toLowerCase(); }); } catch (_) {}
        if (/challenge/.test(h['cf-mitigated'] || '')) return true;
        var m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(t), title = m ? m[1].replace(/\s+/g, ' ').trim() : '';
        var small = String(html || '').length < 40000;
        var cf = /cloudflare/.test(h.server || '') || 'cf-ray' in h;
        if (cf && small && (/^(Just a moment\.\.\.|Attention Required! \| Cloudflare|Checking your browser)/i.test(title) || /cdn-cgi\/challenge-platform\/h\/[a-z]\/orchestrate|cf-chl-|cf_chl_opt/i.test(t))) return true;
        if (small && (/datadome/.test(h.server || '') || 'x-datadome' in h || /captcha-delivery\.com|geo\.captcha-delivery/i.test(t))) return true;
        if (small && (/px-captcha|_pxCaptcha|Press &(amp;)? Hold|perimeterx\.net/i.test(t) || /Incapsula incident ID|_Incapsula_Resource/i.test(t))) return true;
        if (ec && small && /^Checking your browser/i.test(title)) return true;
        if (small && /^Access Denied$/i.test(title) && /errors\.edgesuite\.net|Reference #\d+\.[0-9a-f]+/i.test(t)) return true;
        // a captcha widget as the main content: short visible text around it
        if (small && /g-recaptcha|h-captcha|hcaptcha\.com\/1\/api|cf-turnstile|challenges\.cloudflare\.com\/turnstile/i.test(t)) {
            var txt = t.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            if (txt.length < 300 && /human|robot|verify|captcha|security check|not a bot|unusual traffic/i.test(txt + ' ' + title)) return true;
        }
        return false;
    };

    // BC-4 (features.challengeCards): which kind of check a flagged page is. interstitial = Cloudflare managed / AWS WAF / "checking your
    // browser" page; hard = DataDome, PerimeterX, Incapsula, Akamai block pages; widget = a captcha widget is the page (also a mix).
    // '' when LB_botCheck says it is no challenge. Detection only, nothing here solves or retries a check.
    window.LB_botKind = function (status, html, hdrs) {
        if (!window.LB_botCheck(status, html, hdrs)) return '';
        var t = String(html || '').slice(0, 60000), h = {}; try { Object.keys(hdrs || {}).forEach(function (k) { h[k.toLowerCase()] = String(hdrs[k]).toLowerCase(); }); } catch (_) {}
        var m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(t), title = m ? m[1].replace(/\s+/g, ' ').trim() : '';
        if (/datadome/.test(h.server || '') || 'x-datadome' in h || /captcha-delivery\.com|px-captcha|_pxCaptcha|Press &(amp;)? Hold|perimeterx\.net|Incapsula incident ID|_Incapsula_Resource|errors\.edgesuite\.net|Reference #\d+\.[0-9a-f]+/i.test(t)) return 'hard';
        if (/challenge/.test(h['cf-mitigated'] || '') || /challenge/.test(h['x-amzn-waf-action'] || '') || /^(Just a moment\.\.\.|Attention Required! \| Cloudflare|Checking your browser|Verifying you are human)/i.test(title) || /cdn-cgi\/challenge-platform\/h\/[a-z]\/orchestrate|cf-chl-|cf_chl_opt/i.test(t)) return 'interstitial';
        return 'widget';
    };

    /* ---------- Splash: the member's name, the number small beneath (UI.md 4). Cached per device (limitless:me:v1: name and number only) ---------- */
    var ME_KEY = 'limitless:me:v1';
    // 1.1 WP2: the number and tier word are a mono footer line at the very bottom of the splash (the mark draws in by CSS)
    function paintSplash(name, number, tier) {
        var w = document.querySelector('.lb-sp-word'); if (!w) return;
        if (!name) return;
        w.textContent = name; w.classList.add('lb-sp-name');
        var sp = w.closest('.lb-splash'), f = document.querySelector('.lb-sp-foot');
        if (!f && sp) { f = el('div', 'lb-sp-foot'); sp.appendChild(f); }
        if (f) f.textContent = [number != null && number !== '' ? 'No. ' + pad(number) : '', TIER_NAME[tier] || ''].filter(Boolean).join(' · ');
    }
    function splashFromCache() { try { var c = JSON.parse(store(ME_KEY) || 'null'); if (c && c.name) paintSplash(String(c.name).slice(0, 80), c.number, c.tier); } catch (_) {} }

    /* ---------- Start page: member card, bulletin, expiry line, plans line (UI.md 4) ---------- */
    var DISMISSED = 'limitless:notices-dismissed:v1';
    function dismissed() { try { return JSON.parse(store(DISMISSED) || '[]'); } catch (_) { return []; } }
    function normNotices(list) {
        return (Array.isArray(list) ? list : []).map(function (n, i) {
            if (typeof n === 'string') return { id: 's' + i + ':' + n.slice(0, 20), text: n, date: null };
            return n && n.text ? { id: String(n.id != null ? n.id : n.text.slice(0, 20)), text: String(n.text), date: n.date || null } : null;
        }).filter(Boolean);
    }
    function paintStart() {
        var host = document.querySelector('.nt-content'), time = $('ntTime'); if (!host || !time) return;
        var box = $('lbStartMember');
        if (!box) { box = el('div', 'lb-startm'); box.id = 'lbStartMember'; time.parentNode.insertBefore(box, time.nextSibling); }
        box.textContent = '';
        var m = member(); if (!m) return;
        // bulletin(s)
        var gone = dismissed();
        normNotices(m.notices).filter(function (n) { return gone.indexOf(n.id) < 0; }).slice(0, 2).forEach(function (n) {
            var b = el('aside', 'lb-bulletin'); b.setAttribute('aria-label', 'Notice'); b.dataset.id = n.id;
            b.appendChild(el('div', 'lb-bul-l', 'Notice'));
            b.appendChild(el('p', 'lb-bul-t', n.text));
            var f = el('div', 'lb-bul-f'); if (n.date) f.appendChild(el('span', null, typeof n.date === 'number' ? fmtDate(n.date) : String(n.date)));
            var x = el('button', 'lb-bul-x', 'Dismiss'); x.type = 'button'; x.addEventListener('click', function () { var g = dismissed(); g.push(n.id); store(DISMISSED, JSON.stringify(g.slice(-50))); paintStart(); });
            f.appendChild(x); b.appendChild(f); box.appendChild(b);
        });
        var ex = expiry(m), tr = m.plan && m.plan.trial, open = m.plan && m.plan.plansOpen === true;
        if (ex) box.appendChild(notice({ cls: 'lb-expiry', kind: 'expiry', level: ex.level, tier: tierOf(m), days: ex.days, title: ex.text, text: 'After that you are on Ordinal.', action: { label: 'Membership', fn: function () { openSettings('membership'); } } }));
        if (tr && tr.endsAt > Date.now() && TIER_NAME[tr.tier]) { var hrs = Math.ceil((tr.endsAt - Date.now()) / 36e5); box.appendChild(notice({ cls: 'lb-expiry', kind: 'trial', tier: tr.tier, title: 'Your ' + TIER_NAME[tr.tier] + ' trial ends in ' + hrs + (hrs === 1 ? ' hour' : ' hours'), action: open ? { label: 'Plans', fn: function () { if (window.LB_go) window.LB_go('limitless://plans'); } } : null })); }
        // member card
        var tier = tierOf(m), c = memberCard(m, 'strip', { tag: 'button' }); c.classList.add('lb-card'); c.id = 'lbMemberCard'; c.setAttribute('aria-label', 'Membership: ' + (m.name || '') + ', number ' + pad(m.number));
        c.addEventListener('click', function () { openSettings('membership'); }); box.appendChild(c);
        if (tier === 'ordinal') { var pln = el('div', 'lb-planline'); fillPlanLine(pln, m); box.appendChild(pln); }   // paid members never see it
    }
    document.addEventListener('lb-member', function () {
        var m = member(); if (m && (m.number == null || m.number === '')) { try { localStorage.removeItem(ME_KEY); } catch (_) {} } else if (m) { store(ME_KEY, JSON.stringify({ name: m.name || '', number: m.number, tier: tierOf(m) })); paintSplash(m.name, m.number, tierOf(m)); }
        paintStart(); paintRailMe(); dayCheck(); maybeTour(); grantCheck(m); endedCheck(m);
    });

    /* ---------- Plan limits shown in the app: tab cap and the daily time (Ordinal, client side only: public relays never reach our gate, PLAN 0.3) ---------- */
    function limits() { var m = member(); return m && m.plan && m.plan.limits || null; }
    window.LB_tabGate = function (count) {
        var l = limits(), cap = l && l.tabs; var m = member();
        if (!cap || count < cap) return true;
        if (tierOf(m) === 'ordinal') return 'plans';   // 1.1: Ordinal's 5th tab is the buy page (createTab opens limitless://plans)
        capDialog(m, cap);
        return false;
    };
    /* The limit dialog (1.1 WP3, DESIGN-GAPS 6): Cardinal and (via LBUI.capDialog) Ordinal get the staircase, Prime the joke line and the number only.
     * Steps come from plan.catalog and only while plans are open. Ids lbCapDlg and lbCapT stay. */
    var NUMW = { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five' };
    function stepText(c, withDay) {
        var t = (c.tabs || 0) + (c.tabs === 1 ? ' tab' : ' tabs');
        if (c.dailyMinutes > 0) return t + ', about ' + c.dailyMinutes / 60 + ' h a day';
        return t + (withDay ? '' : ', no daily limit');
    }
    function capDialog(m, cap) {
        m = m || member(); var l = (m && m.plan && m.plan.limits) || {}, p = (m && m.plan) || {}, tier = tierOf(m) || 'ordinal', old = $('lbCapDlg'); cap = cap || l.tabs || 0; if (old) old.remove();
        var open = p.plansOpen === true, cat = p.catalog || {}, prime = tier === 'prime', exec = tier === 'executive';
        var d = el('div', 'lb-dlg'); d.id = 'lbCapDlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'lbCapT');
        var card = el('div', 'lb-dlg-card lb-steps lb-tier-' + tier);
        var strip = el('div', 'lb-st-tabs'); strip.setAttribute('aria-hidden', 'true');
        for (var i = 0; i < (prime ? 5 : 4); i++) strip.appendChild(el('span', prime ? 'lb-st-t lb-st-faded' : 'lb-st-t')); strip.appendChild(el('span', 'lb-st-t lb-st-new')); card.appendChild(strip);
        var h = el('h2', 'lb-dlg-t', prime ? 'Why are you using so many tabs!?' : tier === 'ordinal' ? (NUMW[cap] || cap) + ' tabs is the free limit' : 'That is all your tabs'); h.id = 'lbCapT'; card.appendChild(h);
        if (prime) card.appendChild(el('div', 'lb-st-no', 'No. ' + pad(m.number)));
        card.appendChild(el('p', 'lb-note', tier === 'ordinal' ? (open ? 'Close a tab to open another, or move up for more room.' : 'Close a tab to open another.') : 'Your ' + TIER_NAME[tier] + ' plan allows ' + cap + ' open tabs. Close one to open another.'));
        var next = !prime && !exec && open ? ['cardinal', 'prime'].filter(function (t) { return RANK[t] > RANK[tier] && cat[t] && cat[t].tabs; }) : [];
        if (next.length) {
            var row = el('div', 'lb-st-row'), now = el('div', 'lb-step lb-tier-' + tier); now.appendChild(el('div', 'lb-step-l', 'You now')); now.appendChild(el('div', 'lb-step-v', stepText({ tabs: cap, dailyMinutes: l.dailyMinutes }, true))); row.appendChild(now);
            next.forEach(function (t) { var c = el('div', 'lb-step lb-tier-' + t); c.appendChild(el('div', 'lb-step-l', TIER_NAME[t])); c.appendChild(el('div', 'lb-step-v', stepText(cat[t]))); row.appendChild(c); });
            card.appendChild(row);
        }
        var btns = el('div', 'lb-dlg-row'), back = el('button', 'lb-btn' + (next.length ? '' : ' lb-btn-p'), 'Back to my tabs'); back.type = 'button'; var close = modal(d); back.addEventListener('click', close);
        if (!prime && !exec && open) { var see = el('button', 'lb-btn lb-btn-p', 'See the plans'); see.type = 'button'; see.addEventListener('click', function () { close(); if (window.LB_go) window.LB_go('limitless://plans'); }); btns.appendChild(back); btns.appendChild(see); } else btns.appendChild(back);
        card.appendChild(btns); d.appendChild(card); document.body.appendChild(d); back.focus();
        var add = $('newTab'); if (add) { add.classList.remove('lb-bounce'); void add.offsetWidth; add.classList.add('lb-bounce'); setTimeout(function () { add.classList.remove('lb-bounce'); }, 300); }
    }
    window.LBUI.capDialog = capDialog;
    var DT = 'limitless:daytime:v1';
    function today() { var n = new Date(); return n.getFullYear() + '-' + (n.getMonth() + 1) + '-' + n.getDate(); }
    function dayRead() { try { var j = JSON.parse(store(DT) || 'null'); if (j && j.day === today()) return j; } catch (_) {} return { day: today(), ms: 0 }; }
    function dayState() {
        var l = limits(), m = member(); if (!m || tierOf(m) !== 'ordinal' || !l || !l.dailyMinutes) return null;
        var left = l.dailyMinutes * 60000 - dayRead().ms; return { left: left, limit: l.dailyMinutes * 60000 };
    }
    function dayAdd(ms) { var d = dayRead(); d.ms += ms; store(DT, JSON.stringify(d)); dayCheck(); }
    /* Plans line on the start page: a thin bar and the time left, then a quiet Plans link (only while plans are open). Updated in place by the 15 s tick. */
    function leftText(ms) { var mn = Math.max(0, Math.ceil(ms / 60000)), h = Math.floor(mn / 60); return h ? h + ' h' + (mn % 60 ? ' ' + (mn % 60) + ' m' : '') : mn + ' m'; }
    function fillPlanLine(line, m) {
        var st = dayState(), open = m && m.plan && m.plan.plansOpen === true, l = (m && m.plan && m.plan.limits) || {}, ln = [];
        if (l.tabs) ln.push(l.tabs + ' tabs'); if (l.dailyMinutes) ln.push(l.dailyMinutes / 60 + ' hours a day');
        line.title = 'Ordinal' + (ln.length ? ': ' + ln.join(', ') : '') + '. ' + (open ? 'Paid plans are open.' : 'Paid plans are coming soon.');
        var key = (st ? Math.ceil(st.left / 60000) : 'x') + (open ? 'o' : 'c'); if (line.dataset.k === key) return; line.dataset.k = key; line.textContent = '';
        var t = st ? (st.left > 0 ? leftText(st.left) + ' left today' : 'No time left today') : 'Free plan';
        if (st) { var bar = el('span', 'lb-bar'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', 'Time left today'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100'); var pc = Math.max(0, Math.min(100, Math.round(st.left / st.limit * 100))); bar.setAttribute('aria-valuenow', String(pc)); var f = el('i'); f.style.width = pc + '%'; bar.appendChild(f); line.appendChild(bar); }
        line.appendChild(el('span', 'lb-pl-t', t));
        if (open) { var a = el('a', 'lb-pl-a', 'Plans'); a.href = 'limitless://plans'; a.addEventListener('click', function (e) { e.preventDefault(); if (window.LB_go) window.LB_go('limitless://plans'); }); line.appendChild(a); }
    }
    function hoursUsed(ms) { var mn = Math.round(ms / 60000); return mn >= 60 ? 'About ' + (mn / 60) + (mn === 60 ? ' hour' : ' hours') : 'About ' + mn + ' minutes'; }
    function setPaused(on) { ['.nt-search', '#ntFavorites'].forEach(function (q) { var n = document.querySelector(q); if (n) { n.inert = on; n.classList.toggle('lb-paused', on); } }); }
    function dayCheck() {
        var st = dayState(), done = $('lbDayDone'), note = $('lbDayNote'), pl = document.querySelector('.lb-planline');
        if (pl) fillPlanLine(pl, member());
        if (!st) { if (done) done.remove(); if (note) note.remove(); setPaused(false); return; }
        if (st.left <= 0) {
            if (note) note.remove();
            var search = document.querySelector('.nt-search');
            if (!done && search) {
                var open = member().plan.plansOpen === true;
                done = el('div', 'lb-dayDone'); done.id = 'lbDayDone'; done.setAttribute('role', 'status');
                done.appendChild(el('h2', null, 'Search is paused until midnight'));
                var p = el('p', null, hoursUsed(st.limit) + ' used today' + (open ? '. Plans have no daily limit. ' : '.'));
                if (open) { var a = el('a', null, 'Plans'); a.href = 'limitless://plans'; a.addEventListener('click', function (e) { e.preventDefault(); if (window.LB_go) window.LB_go('limitless://plans'); }); p.appendChild(a); }
                done.appendChild(p); search.parentNode.insertBefore(done, search.nextSibling);
                // a page is open (not the start page, not Settings): go back to the start page once
                var nt = $('newtab'), sp = $('settingsPage');
                if (nt && !nt.classList.contains('active') && (!sp || getComputedStyle(sp).display === 'none') && window.LB_home) window.LB_home();
            }
            setPaused(true); return;
        }
        if (done) done.remove(); setPaused(false);
        if (st.left <= 15 * 60000 && !note && store('limitless:daynote:v1') !== today()) {
            note = el('div', 'lb-toast'); note.id = 'lbDayNote'; note.setAttribute('role', 'status');
            note.appendChild(icon('clock'));
            var tx = el('div', 'lb-nt-t'); tx.appendChild(el('div', 'lb-nt-h', '15 minutes left today')); tx.appendChild(el('div', 'lb-nt-s', 'Free time starts again at midnight.')); note.appendChild(tx);
            var x = el('button', 'lb-nt-a', 'OK'); x.type = 'button'; x.addEventListener('click', function () { store('limitless:daynote:v1', today()); note.remove(); }); note.appendChild(x);
            document.body.appendChild(note);
        }
    }
    window.LBUI.dayTime = { add: dayAdd, state: dayState, check: dayCheck };
    setInterval(function () { if (dayState() && document.visibilityState === 'visible' && document.hasFocus()) dayAdd(15000); }, 15000);

    /* ---------- Tour (UI.md 6.1 step 6): three steps, skippable, once. Replaces the old 18-step tutorial. Not modal: it never blocks the page. ---------- */
    var TOUR = 'limitless:tour:v1';
    var STEPS = [['Themes', 'Open the menu and choose Theme to change how Limitless looks. Your plan decides which ones are open.', 'palette'], ['Start page shortcuts', 'Add the sites you use most on the start page. They stay on this device, unless your plan has Sync and you turn it on in Settings.', 'star'], ['Your membership', 'Your name, number and plan are in Settings, under Membership.', 'card']];
    function maybeTour() {
        if (!member() || store(TOUR) === 'done' || $('lbTour')) return;
        var i = 0, box = el('div', 'lb-tour'); box.id = 'lbTour'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Quick tour');
        function paint() {
            box.textContent = ''; var st = STEPS[i];
            var h = el('div', 'lb-tour-h'); h.appendChild(icon(st[2])); h.appendChild(el('strong', null, st[0])); h.appendChild(el('span', 'lb-tour-c', (i + 1) + ' of 3'));
            var r = el('div', 'lb-dlg-row');
            var skip = el('button', 'lb-btn', 'Skip tour'); skip.type = 'button'; skip.addEventListener('click', finish);
            var nx = el('button', 'lb-btn lb-btn-p', i === 2 ? 'Done' : 'Next'); nx.type = 'button'; nx.id = 'lbTourNext'; nx.addEventListener('click', function () { if (i === 2) finish(); else { i++; paint(); } });
            r.append(skip, nx); box.append(h, el('p', 'lb-note', st[1]), r);
        }
        function finish() { store(TOUR, 'done'); box.remove(); }
        paint(); document.body.appendChild(box);
    }

    /* ---------- 1.0 video and data (slice/1.0-videoui): video cap, one video at a time, auto Data saver, data meter, site report.
       Each has its own switch in LB_features (videoCap, oneVideo, autoSaver, dataMeter, siteReport). ---------- */
    function feat(k) { try { return window.LB_features[k] !== false; } catch (_) { return true; } }
    function videoCap() { var l = limits(), c = l && Number(l.videoMaxP); return feat('videoCap') && c > 0 ? c : 0; }
    window.LB_videoConfig = function (baseUrl) {
        var h = ''; try { h = new URL(baseUrl).hostname; } catch (_) {}
        return { cap: videoCap(), one: feat('oneVideo'), fit: feat('videoFit'), yt: /(^|\.)youtube(-nocookie)?\.com$/.test(h) };
    };
    /* The first-time-per-session note, called from the page runtime. */
    window.LB_videoNote = function (cap) {
        if (!cap) return;
        try { if (sessionStorage.getItem('limitless:videonote:v1')) return; sessionStorage.setItem('limitless:videonote:v1', '1'); } catch (_) {}
        var n = el('div', 'lb-vnote'); n.id = 'lbVideoNote'; n.setAttribute('role', 'status');
        n.appendChild(el('span', null, 'Video is limited to ' + cap + 'p on your plan.'));
        var x = el('button', 'lb-ub-x'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.appendChild(icon('close')); x.addEventListener('click', function () { n.remove(); });
        n.appendChild(x); document.body.appendChild(n); setTimeout(function () { n.remove(); }, 9000);
    };
    /* Runs inside every proxied page (injected by makeProxyScript as source text), so it cannot use anything from this file. */
    window.LB_videoRuntime = String(function (C) {
        if (!C || (!C.cap && !C.one && !C.fit)) return;
        var Q = [['tiny', 144], ['small', 240], ['medium', 360], ['large', 480], ['hd720', 720], ['hd1080', 1080], ['hd1440', 1440], ['hd2160', 2160], ['highres', 4320]];
        var noted = false;
        function note() { if (noted || !C.cap) return; noted = true; try { window.top.LB_videoNote(C.cap); } catch (_) { try { window.top.postMessage({ t: 'lbvnote' }, '*'); } catch (__) {} } }   // features.isolate: ask the app
        function each(sel, fn) { [].forEach.call(document.querySelectorAll(sel), fn); }
        var timer = 0, jobs = [];
        function later(fn) { jobs.push(fn); if (!timer) timer = setTimeout(function () { timer = 0; jobs.forEach(function (f) { try { f(); } catch (_) {} }); }, 100); }
        function onDom(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }
        if (C.cap && C.yt) {
            var max = 'tiny', names = Q.map(function (q) { return q[0]; });
            Q.forEach(function (q) { if (q[1] <= C.cap) max = q[0]; });
            var apply = window.__lbYtApply = function () {
                var p = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
                if (!p || !p.setPlaybackQualityRange) return;
                try {
                    p.setPlaybackQualityRange('tiny', max);
                    var cur = p.getPlaybackQuality && p.getPlaybackQuality();
                    if (cur && names.indexOf(cur) > names.indexOf(max)) p.setPlaybackQuality(max);
                    if (!p.__lbq) { p.__lbq = 1; if (p.addEventListener) p.addEventListener('onStateChange', '__lbYtApply'); note(); }
                } catch (_) {}
            };
            setInterval(apply, 1500);
        }
        if ((C.cap || C.fit) && !C.yt) {
            var res = function (s) {
                var t = ['size', 'res', 'data-res', 'data-quality', 'label', 'title', 'data-real-src', 'data-lb-src', 'src'].map(function (a) { return s.getAttribute(a) || ''; }).join(' ');
                var m = /(\d{3,5})\s*[x×]\s*(\d{3,4})/.exec(t) || /(?:^|[^\d])(\d{3,4})\s*p\b/i.exec(t) || /^\s*(\d{3,4})\s*$/.exec(s.getAttribute('size') || s.getAttribute('res') || s.getAttribute('data-res') || '');
                return m ? Number(m[2] || m[1]) : 0;
            };
            var fit = function () {
                each('video', function (v) {
                    if (v.__lbq || v.currentTime > 0) return;
                    var ss = [].slice.call(v.querySelectorAll('source')); if (ss.length < 2) return;
                    // VD-2 (C.fit): also stay under the shown height times DPR (0 = not laid out) and 480 on a device with 4 GB or less (deviceMemory missing = unknown, not small)
                    var lim = C.cap || 1e9;
                    if (C.fit) {
                        var sh = Math.ceil(v.getBoundingClientRect().height * (window.devicePixelRatio || 1)), dm = navigator.deviceMemory;
                        if (sh > 0) lim = Math.min(lim, sh);
                        if (dm > 0 && dm <= 4) lim = Math.min(lim, 480);
                    }
                    var best = null, bh = 0, low = null, lh = 1e9;
                    ss.forEach(function (s) { var x = res(s); if (!x) return; if (x <= lim && x > bh) { best = s; bh = x; } if (x < lh) { low = s; lh = x; } });
                    var pick = best || low; if (!pick) return;
                    v.__lbq = 1;
                    if (v.firstElementChild !== pick) { v.insertBefore(pick, v.firstChild); try { v.load(); } catch (_) {} }
                });
            };
            onDom(function () { fit(); new MutationObserver(function () { later(fit); }).observe(document.documentElement, { childList: true, subtree: true }); });
            document.addEventListener('play', note, true);
        }
        if (C.one) {
            var auto = function (v) { return (v.muted || v.defaultMuted) && !v.__lbUser; };
            var io = window.IntersectionObserver && new IntersectionObserver(function (es) {
                es.forEach(function (e) {
                    var v = e.target; v.__lbIn = e.isIntersecting;
                    if (!e.isIntersecting && auto(v) && !v.paused) { v.__lbAP = 1; v.pause(); }
                    else if (e.isIntersecting && v.__lbAP) { v.__lbAP = 0; v.__lbRes = 1; try { var r = v.play(); if (r && r.catch) r.catch(function () {}); } catch (_) {} }
                });
            });
            var watch = function () { if (io) each('video', function (v) { if (!v.__lbW) { v.__lbW = 1; io.observe(v); } }); };
            onDom(function () { watch(); new MutationObserver(function () { later(watch); }).observe(document.documentElement, { childList: true, subtree: true }); });
            ['pointerdown', 'keydown', 'click'].forEach(function (t) { document.addEventListener(t, function (e) { var v = e.target && e.target.closest && e.target.closest('video'); if (v) v.__lbUser = 1; }, true); });
            document.addEventListener('play', function (e) {
                var v = e.target; if (!v || v.tagName !== 'VIDEO') return;
                if (v.__lbRes) { v.__lbRes = 0; return; }
                if (navigator.userActivation && navigator.userActivation.isActive) v.__lbUser = 1;
                else if (auto(v) && v.__lbIn === false) { v.__lbAP = 1; v.pause(); }
            }, true);
        }
    });
    /* A tab that goes to the background pauses its media, also inside iframes (embedded players). */
    window.LB_pauseMedia = function (doc) {
        try {
            doc.querySelectorAll('video, audio').forEach(function (m) { try { m.pause(); } catch (_) {} });
            if (feat('oneVideo')) doc.querySelectorAll('iframe').forEach(function (f) { try { if (f.contentDocument) window.LB_pauseMedia(f.contentDocument); } catch (_) {} });
        } catch (_) {}
    };

    /* Data saver at 90 % (once per allowance period) */
    var AS = 'limitless:autosaver:v1';
    function periodEnd(c) {
        var e = Number(c.periodEnd || c.endsAt || c.resetsAt); if (e > Date.now()) return e;
        var n = new Date();
        if (c.period === 'week') return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + (8 - (n.getUTCDay() || 7)));
        return Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1);
    }
    function autoSaver() {
        var m = member(), c = m && m.plan && m.plan.cap, ls = window.LB_ls;
        if (!feat('autoSaver') || !c || !(c.capGb > 0) || !(c.usedGb / c.capGb >= 0.9) || !ls) return;
        try { var st = JSON.parse(store(AS) || 'null'); if (st && st.end > Date.now()) return; } catch (_) {}
        store(AS, JSON.stringify({ end: periodEnd(c) }));
        if (ls.getItem('limitless:datasaver:v1') === '1') return;
        ls.setItem('limitless:datasaver:v1', '1');
        var sw = $('settingsDataSaverSwitch'); if (sw) sw.classList.add('on');
        if ($('lbAutoSaverNote')) return;
        var note = el('div', 'lb-ub show'); note.id = 'lbAutoSaverNote'; note.setAttribute('role', 'status');
        note.appendChild(el('i', 'lb-ub-dot'));
        note.appendChild(el('span', 'lb-ub-msg', 'You have used 90 % of this ' + (c.period === 'week' ? "week's" : "month's") + ' allowance, so Data saver is on. You can turn it off in Settings.'));
        note.appendChild(el('span', 'lb-ub-gap'));
        var x = el('button', 'lb-ub-x'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.appendChild(icon('close')); x.addEventListener('click', function () { note.remove(); }); note.appendChild(x);
        var mn = document.querySelector('main'); if (mn) mn.parentNode.insertBefore(note, mn);
    }
    document.addEventListener('lb-member', autoSaver);

    /* Data meter in the menu */
    function num(x) { return String(+(+x).toFixed(1)); }
    function bar(label, used, cap) {
        var row = el('div', 'lb-mm-row'); row.appendChild(el('div', 'lb-mm-l', label));
        var b = el('div', 'lb-bar'); b.setAttribute('role', 'progressbar'); b.setAttribute('aria-label', label);
        b.setAttribute('aria-valuemin', '0'); b.setAttribute('aria-valuemax', String(cap)); b.setAttribute('aria-valuenow', String(Math.min(used, cap)));
        var f = el('i'); f.style.width = Math.max(0, Math.min(100, used / cap * 100)) + '%'; b.appendChild(f); row.appendChild(b); return row;
    }
    function paintMeter() {
        var box = menu && menu.querySelector('.lb-mm'); if (!box) return;
        box.textContent = ''; box.hidden = true;
        var m = member(); if (!feat('dataMeter') || !m || m.membership !== 'on' || tierOf(m) === 'ordinal') return;
        var c = m.plan && m.plan.cap, d = m.plan && m.plan.download;
        if (c && c.capGb > 0) box.appendChild(bar('Used ' + num(c.usedGb) + ' of ' + num(c.capGb) + ' GB this ' + (c.period || 'week'), c.usedGb, c.capGb));
        if (d && d.capGb > 0) box.appendChild(bar('Downloads ' + num(d.usedGb) + ' of ' + num(d.capGb) + ' GB this month', d.usedGb, d.capGb));
        box.hidden = !box.firstChild;
    }

    /* Per-site usage on this device (never sent anywhere) */
    var SU = window.LB_pk('limitless:siteusage:v1');
    var PRIV = ['github.io', 'gitlab.io', 'pages.dev', 'netlify.app', 'vercel.app', 'herokuapp.com', 'blogspot.com', 'workers.dev', 'web.app', 'firebaseapp.com', 'azurewebsites.net', 'cloudfront.net'];
    function siteOf(host) {
        host = String(host).toLowerCase().replace(/\.$/, '');
        if (/^[\d.]+$/.test(host) || host.indexOf(':') >= 0) return host;
        var p = host.split('.'); if (p.length <= 2) return host;
        var l2 = p.slice(-2).join('.');
        return p.slice(p.length > 2 && (/^(co|com|org|net|gov|edu|ac|or|ne|go)\.[a-z]{2}$/.test(l2) || PRIV.indexOf(l2) >= 0) ? -3 : -2).join('.');
    }
    window.LBUI.siteOf = siteOf;
    function dayKey(t) { var n = new Date(t || Date.now()); return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); }
    var siteData = null, siteTimer = 0;
    function siteLoad() { if (siteData) return siteData; try { siteData = JSON.parse(store(SU) || 'null'); } catch (_) {} if (!siteData || typeof siteData.days !== 'object') siteData = { days: {} }; return siteData; }
    function siteSave() {
        siteTimer = 0; var d = siteLoad(), keep = Object.keys(d.days).sort().slice(-31); Object.keys(d.days).forEach(function (k) { if (keep.indexOf(k) < 0) delete d.days[k]; });
        store(SU, JSON.stringify(d));
    }
    window.LB_siteBytes = function (url, n) {
        if (!feat('siteReport') || !(n > 0)) return;
        var host; try { host = new URL(url).hostname; } catch (_) { return; }
        var s = siteOf(host), d = siteLoad(), day = d.days[dayKey()] || (d.days[dayKey()] = {});
        if (!(s in day) && Object.keys(day).length >= 200) s = '(other sites)';
        day[s] = (day[s] || 0) + n;
        if (!siteTimer) siteTimer = setTimeout(siteSave, 2000);
    };
    window.LB_siteReport = function () { // top sites of the last 7 days: [{site, bytes}], most first
        var d = siteLoad(), tot = {}, from = dayKey(Date.now() - 6 * 864e5);
        Object.keys(d.days).forEach(function (k) { if (k >= from) Object.keys(d.days[k]).forEach(function (s) { tot[s] = (tot[s] || 0) + d.days[k][s]; }); });
        return Object.keys(tot).map(function (s) { return { site: s, bytes: tot[s] }; }).sort(function (a, b) { return b.bytes - a.bytes; });
    };
    window.addEventListener('pagehide', function () { if (siteTimer) { clearTimeout(siteTimer); siteSave(); } });
    function mb(b) { var x = b / 1048576; return (x >= 100 ? x.toFixed(0) : x.toFixed(1)) + ' MB'; }
    function siteCard() {
        var c = el('div', 'settings-card'), h = el('div', 'settings-card-head'); h.appendChild(icon('check')); h.appendChild(document.createTextNode(' Where your data went'));
        var b = el('div', 'settings-card-body'); b.id = 'lbSiteReport';
        var all = window.LB_siteReport(), tot = all.reduce(function (a, r) { return a + r.bytes; }, 0);
        if (!all.length) b.appendChild(el('div', 'lb-note', 'Nothing recorded yet this week.'));
        else {
            b.appendChild(el('div', 'lb-note', 'The sites that used the most this week.'));
            var dl = el('dl', 'lb-dl'); all.slice(0, 10).forEach(function (r) { dl.appendChild(el('dt', null, r.site)); dl.appendChild(el('dd', null, mb(r.bytes) + ' (' + Math.round(r.bytes / tot * 100) + ' %)')); });
            b.appendChild(dl);
        }
        b.appendChild(el('div', 'lb-note', 'This list stays on this device. Limitless does not send it to us.'));
        var clr = el('button', 'lb-btn', 'Clear'); clr.type = 'button'; clr.id = 'lbSiteClear';
        clr.addEventListener('click', function () { siteData = { days: {} }; if (siteTimer) { clearTimeout(siteTimer); siteTimer = 0; } store(SU, JSON.stringify(siteData)); paintMembership(); });
        b.appendChild(clr); c.append(h, b); return c;
    }

    /* SP-4 (features.warmSites, off; the member's opt-in limitless:warmsites:v1 = {on, at}): paid plans send the registrable domains of
       their top sites (favourites first, then LB_siteReport of the last 7 days) once a day to POST /_lb/warm. Domains only, nothing else.
       Opting out sends DELETE so the gate drops the list at once. */
    var WK = 'limitless:warmsites:v1', WARM_CAP = { cardinal: 5, prime: 10, executive: 20 }, WARM_RE = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
    function warmAvail() { var m = member(); return window.LB_features && window.LB_features.warmSites === true && m && m.membership === 'on' && !!WARM_CAP[tierOf(m)]; }
    function warmLs() { return window.LB_ls || localStorage; }
    function warmState() { try { return JSON.parse(warmLs().getItem(WK) || 'null') || { on: 0, at: 0 }; } catch (_) { return { on: 0, at: 0 }; } }
    function warmSet(v) { try { warmLs().setItem(WK, JSON.stringify(v)); } catch (_) {} }
    function warmDomains(cap) {
        var out = [], ls = warmLs();
        function add(host) { host = siteOf(host); if (WARM_RE.test(host) && out.indexOf(host) < 0 && out.length < cap) out.push(host); }
        try { (JSON.parse(ls.getItem('limitless:favorites:v1') || '[]') || []).forEach(function (f) { try { add(new URL(f.url).hostname); } catch (_) {} }); } catch (_) {}
        if (window.LB_siteReport) window.LB_siteReport().forEach(function (r) { add(r.site); });
        return out;
    }
    var warmBusy = false; // one POST in flight at a time: `at` is only saved after the answer
    function warmSend(force) {
        var st = warmState(); if (warmBusy || !warmAvail() || !st.on || (!force && Date.now() - st.at < 20 * 36e5)) return;
        var body = JSON.stringify({ domains: warmDomains(WARM_CAP[tierOf(member())]) });
        try { fetch('/_lb/warm', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body }).then(function (r) { if (r.status === 200) warmSet({ on: 1, at: Date.now() }); }).catch(function () {}).then(function () { warmBusy = false; }); warmBusy = true; } catch (_) {}
    }
    document.addEventListener('lb-member', function () { warmSend(false); });
    function warmCard() {
        var c = el('div', 'settings-card'), h = el('div', 'settings-card-head'); h.appendChild(icon('check')); h.appendChild(document.createTextNode(' Keep my top sites ready'));
        var b = el('div', 'settings-card-body'), lab = el('label', 'lb-dlg-tick'), tick = el('input'); tick.type = 'checkbox'; tick.id = 'lbWarmOpt'; tick.checked = !!warmState().on;
        lab.append(tick, el('span', null, 'Keep my top sites ready'));
        tick.addEventListener('change', function () {
            if (tick.checked) { warmSet({ on: 1, at: 0 }); warmSend(true); }
            else { warmSet({ on: 0, at: 0 }); try { fetch('/_lb/warm', { method: 'DELETE', credentials: 'same-origin' }).catch(function () {}); } catch (_) {} }
        });
        b.append(lab, el('div', 'lb-note', 'Once a day Limitless sends the addresses of your top sites (' + WARM_CAP[tierOf(member())] + ' on your plan, no pages, no history) so they open faster. Turn it off and the list is deleted.'));
        c.append(h, b); return c;
    }

    function ready(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }
    ready(function () {
        buildMenu(); placeShield(); applyDev(); buildUrlView(); buildTabs(); buildWs(); buildSettings(); splashFromCache(); paintStart();
        new MutationObserver(placeShield).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] });
    });
})();
