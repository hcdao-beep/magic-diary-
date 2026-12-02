/* magic diary — tiny standalone runtime.
   Renders the app's screens (app/screens.js) without the design editor:
   template holes {{ }}, <sc-if>, <sc-for>, events, refs, state, and links between screens. */
(function () {
  'use strict';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var BOOL = { disabled: 1, checked: 1, selected: 1, hidden: 1, readonly: 1, multiple: 1, required: 1, autofocus: 1, open: 1 };

  /* ---------- logic base class (what each screen's Component extends) ---------- */
  function DCLogic(props) {
    this.props = props || {};
    this.state = {};
  }
  DCLogic.prototype.setState = function (u, cb) {
    var patch = typeof u === 'function' ? u(this.state, this.props) : u;
    if (patch != null) this.state = Object.assign({}, this.state, patch);
    if (this._host) this._host.schedule(cb);
  };
  DCLogic.prototype.forceUpdate = function (cb) {
    if (this._host) this._host.schedule(cb);
  };
  DCLogic.prototype.renderVals = function () { return {}; };

  /* ---------- template compile ---------- */
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;
  var WHOLE = /^\s*\{\{\s*([^}]*?)\s*\}\}\s*$/;

  function compileValue(str) {
    var m = WHOLE.exec(str);
    if (m) return { raw: m[1] };
    if (str.indexOf('{{') < 0) return { lit: str };
    var parts = [], last = 0, r;
    HOLE.lastIndex = 0;
    while ((r = HOLE.exec(str))) {
      if (r.index > last) parts.push(str.slice(last, r.index));
      parts.push({ p: r[1] });
      last = r.index + r[0].length;
    }
    if (last < str.length) parts.push(str.slice(last));
    return { parts: parts };
  }

  function compileNode(n) {
    if (n.nodeType === 3) return { k: 'text', v: compileValue(n.nodeValue) };
    if (n.nodeType !== 1) return null;
    var tag = n.localName;
    if (tag === 'helmet') return null;
    var kids = compileKids(n.childNodes);
    if (tag === 'sc-if') return { k: 'if', v: compileValue(n.getAttribute('value') || ''), kids: kids };
    if (tag === 'sc-for') return { k: 'for', v: compileValue(n.getAttribute('list') || ''), as: n.getAttribute('as') || 'item', kids: kids };
    if (tag === 'x-dc') return { k: 'frag', kids: kids };
    var attrs = [];
    for (var i = 0; i < n.attributes.length; i++) {
      var a = n.attributes[i];
      if (a.name.indexOf('hint-') === 0) continue;
      attrs.push([a.name, compileValue(a.value)]);
    }
    return { k: 'el', tag: tag, svg: n.namespaceURI === SVG_NS, attrs: attrs, kids: kids };
  }
  function compileKids(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var c = compileNode(list[i]);
      if (c) out.push(c);
    }
    return out;
  }
  function compileTemplate(html) {
    var t = document.createElement('template');
    t.innerHTML = html;
    return compileKids(t.content.childNodes);
  }

  /* ---------- evaluate ---------- */
  function lookup(scope, path) {
    path = path.trim();
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (path === 'undefined' || path === '') return undefined;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^(['"]).*\1$/.test(path)) return path.slice(1, -1);
    var segs = path.split('.'), v = scope;
    for (var i = 0; i < segs.length; i++) {
      if (v == null) return undefined;
      v = v[segs[i]];
    }
    return v;
  }
  function evalValue(cv, scope) {
    if (cv.lit !== undefined) return cv.lit;
    if (cv.raw !== undefined) return lookup(scope, cv.raw);
    var s = '';
    for (var i = 0; i < cv.parts.length; i++) {
      var p = cv.parts[i];
      if (typeof p === 'string') s += p;
      else {
        var v = lookup(scope, p.p);
        if (v != null && v !== false) s += String(v);
      }
    }
    return s;
  }

  function build(nodes, scope, out) {
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.k === 'text') {
        var tv = evalValue(n.v, scope);
        out.push({ t: '#text', v: tv == null || tv === false ? '' : String(tv) });
      } else if (n.k === 'frag') {
        build(n.kids, scope, out);
      } else if (n.k === 'if') {
        if (evalValue(n.v, scope)) build(n.kids, scope, out);
      } else if (n.k === 'for') {
        var list = evalValue(n.v, scope) || [];
        for (var j = 0; j < list.length; j++) {
          var s2 = Object.create(scope);
          s2[n.as] = list[j];
          s2.$index = j;
          build(n.kids, s2, out);
        }
      } else {
        var props = {};
        for (var a = 0; a < n.attrs.length; a++) props[n.attrs[a][0]] = evalValue(n.attrs[a][1], scope);
        var kids = [];
        build(n.kids, scope, kids);
        out.push({ t: n.tag, svg: n.svg, props: props, kids: kids });
      }
    }
    return out;
  }

  /* ---------- DOM patching ---------- */
  function eventName(tag, key, props) {
    var ev = key.slice(2).toLowerCase();
    if (ev === 'change' && (tag === 'textarea' || (tag === 'input' && !/^(file|checkbox|radio)$/i.test(props.type || '')))) ev = 'input';
    if (ev === 'doubleclick') ev = 'dblclick';
    return ev;
  }
  function proxy(e) { var h = this._l && this._l[e.type]; if (h) h(e); }

  function setProp(dom, vn, key, val, old) {
    if (key === 'ref') { if (typeof val === 'function' && val !== old) val(dom); return; }
    if (key === 'key') return;
    if (key.length > 2 && key[0] === 'o' && key[1] === 'n' && (typeof val === 'function' || typeof old === 'function')) {
      var ev = eventName(vn.t, key, vn.props);
      dom._l = dom._l || {};
      if (!dom._l[ev]) dom.addEventListener(ev, proxy);
      dom._l[ev] = typeof val === 'function' ? val : null;
      return;
    }
    if (key === 'style') {
      if (val !== old) dom.style.cssText = val == null ? '' : String(val);
      return;
    }
    if (!vn.svg && (key === 'value' || key === 'checked') && key in dom) {
      if (key === 'value' && dom.type === 'file') return;
      var nv = key === 'checked' ? !!val : (val == null ? '' : String(val));
      if (dom[key] !== nv) dom[key] = nv;
      return;
    }
    if (BOOL[key]) {
      var on = val === '' || (val !== false && val != null && val !== 'false');
      if (on) dom.setAttribute(key, ''); else dom.removeAttribute(key);
      return;
    }
    if (val == null || val === false || typeof val === 'function') { dom.removeAttribute(key); return; }
    if (val !== old || dom.getAttribute(key) !== String(val)) dom.setAttribute(key, String(val));
  }

  function create(vn) {
    if (vn.t === '#text') { vn.dom = document.createTextNode(vn.v); return vn.dom; }
    var dom = vn.svg ? document.createElementNS(SVG_NS, vn.t) : document.createElement(vn.t);
    vn.dom = dom;
    var refFn = null;
    for (var k in vn.props) {
      if (k === 'ref') { refFn = vn.props[k]; continue; }
      setProp(dom, vn, k, vn.props[k], undefined);
    }
    for (var i = 0; i < vn.kids.length; i++) dom.appendChild(create(vn.kids[i]));
    if (typeof refFn === 'function') vn._ref = refFn;
    return dom;
  }
  function callRefs(vn) {
    if (vn._ref) { vn._ref(vn.dom); delete vn._ref; }
    if (vn.kids) for (var i = 0; i < vn.kids.length; i++) callRefs(vn.kids[i]);
  }
  function unmount(vn) {
    if (vn.props && typeof vn.props.ref === 'function') { try { vn.props.ref(null); } catch (e) {} }
    if (vn.kids) for (var i = 0; i < vn.kids.length; i++) unmount(vn.kids[i]);
  }

  function patch(parent, old, vn, index) {
    if (!old) {
      var d = create(vn);
      parent.insertBefore(d, parent.childNodes[index] || null);
      callRefs(vn);
      return;
    }
    if (old.t !== vn.t || old.svg !== vn.svg || (vn.t === 'input' && old.props.type !== vn.props.type)) {
      var nd = create(vn);
      parent.replaceChild(nd, old.dom);
      unmount(old);
      callRefs(vn);
      return;
    }
    var dom = vn.dom = old.dom;
    if (vn.t === '#text') { if (old.v !== vn.v) dom.nodeValue = vn.v; return; }
    var k;
    for (k in old.props) if (!(k in vn.props)) setProp(dom, vn, k, null, old.props[k]);
    for (k in vn.props) setProp(dom, vn, k, vn.props[k], old.props[k]);
    patchKids(dom, old.kids, vn.kids);
  }
  function patchKids(dom, oldKids, kids) {
    var i;
    for (i = 0; i < kids.length; i++) patch(dom, oldKids[i], kids[i], i);
    for (; i < oldKids.length; i++) {
      unmount(oldKids[i]);
      if (oldKids[i].dom.parentNode === dom) dom.removeChild(oldKids[i].dom);
    }
  }

  /* ---------- a mounted screen ---------- */
  function Host(def, container) {
    this.container = container;
    this.kids = [];
    this.pending = false;
    this.cbs = [];
    this.tree = def.tree || (def.tree = compileTemplate(def.template));
    var Cls = def.Cls || (def.Cls = def.factory(DCLogic));
    var props = Object.assign({}, def.props || {});
    this.logic = new Cls(props);
    if (!this.logic.state) this.logic.state = {};
    this.logic._host = this;
    this.render(true);
    if (this.logic.componentDidMount) this.logic.componentDidMount();
  }
  Host.prototype.render = function (first) {
    var prevState = this._prevState;
    var vals;
    try { vals = this.logic.renderVals() || {}; } catch (e) { console.error(e); return; }
    var kids = build(this.tree, vals, []);
    patchKids(this.container, this.kids, kids);
    this.kids = kids;
    this._prevState = this.logic.state;
    if (!first && this.logic.componentDidUpdate) {
      try { this.logic.componentDidUpdate(this.logic.props, prevState); } catch (e) { console.error(e); }
    }
  };
  Host.prototype.schedule = function (cb) {
    if (this.dead) return;
    if (cb) this.cbs.push(cb);
    if (this.pending) return;
    this.pending = true;
    var self = this;
    Promise.resolve().then(function () {
      self.pending = false;
      if (self.dead) return;
      self.render(false);
      var cbs = self.cbs; self.cbs = [];
      cbs.forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
    });
  };
  Host.prototype.destroy = function () {
    this.dead = true;
    if (this.logic.componentWillUnmount) { try { this.logic.componentWillUnmount(); } catch (e) { console.error(e); } }
    for (var i = 0; i < this.kids.length; i++) unmount(this.kids[i]);
    this.container.innerHTML = '';
  };

  /* ---------- screens + navigation ---------- */
  var screens = window.DC_SCREENS || {};
  var entry = window.DC_ENTRY || 'Main';
  var container = document.getElementById('screen');
  var css = document.getElementById('screen-css');
  var current = null, currentName = null;

  function nameFromHash() {
    var h = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
    return screens[h] ? h : entry;
  }
  function show(name) {
    if (name === currentName) return;
    if (current) current.destroy();
    var def = screens[name];
    currentName = name;
    css.textContent = def.css || '';
    document.title = def.title || document.title;
    container.scrollTop = 0;
    current = new Host(def, container);
  }
  function go(name) {
    if (('#/' + name) === location.hash) return;
    location.hash = '#/' + name;
  }
  container.addEventListener('click', function (e) {
    if (e.defaultPrevented) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || !container.contains(a)) return;
    var m = /^(?:\.\/)?([A-Za-z0-9_-]+)\.dc\.html(?:[?#].*)?$/.exec(a.getAttribute('href') || '');
    if (!m || !screens[m[1]]) return;
    e.preventDefault();
    go(m[1]);
  });
  window.addEventListener('hashchange', function () { show(nameFromHash()); });
  show(nameFromHash());
})();
