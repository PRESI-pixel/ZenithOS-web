'use strict';
// ZenithOS Proxy: servidor proxy sencillo, sin dependencias (Node 18+).
// Uso:  https://TU-SERVIDOR/?token=TU_TOKEN&url=https://ejemplo.com
const http = require('http'), https = require('https'), dns = require('dns'), net = require('net'), zlib = require('zlib');

const PORT = +process.env.PORT || 8080;
const TOKEN = process.env.PROXY_TOKEN || '';   // MUY recomendable: sin token cualquiera puede usar tu proxy
const MAX_HTML = 10 * 1024 * 1024;             // máximo de HTML/CSS que se reescribe
const TIMEOUT = 20000;                         // ms de espera al sitio de destino
const LIMIT = 600;                             // peticiones por minuto y por IP

/* ---------- Seguridad: no permitir redes privadas (SSRF) ---------- */
function isPublicIP(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) ||
      (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)));
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::' || l === '::1') return false;
    const m = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return isPublicIP(m[1]);
    return !(l.startsWith('::ffff:') || /^f[cd]/.test(l) || /^fe[89ab]/.test(l));
  }
  return false;
}
// Se comprueba en el momento de conectar, así también se evita el "DNS rebinding".
function safeLookup(host, opts, cb) {
  dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    const ok = list.filter(a => isPublicIP(a.address));
    if (!ok.length) return cb(new Error('Destino no permitido'));
    if (opts && opts.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
}

const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();
function limited(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const n = (hits.get(ip) || 0) + 1; hits.set(ip, n); return n > LIMIT;
}

/* ---------- Reescritura de direcciones ---------- */
const proxify = (u, token) => '/?' + (token ? 'token=' + encodeURIComponent(token) + '&' : '') + 'url=' + encodeURIComponent(u);
const absu = (u, base) => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
const SKIP = /^(#|javascript:|data:|blob:|mailto:|tel:|about:)/i;
function px(u, base, token) {
  u = u.trim().replace(/&amp;/g, '&');
  if (!u || SKIP.test(u)) return null;
  const a = absu(u, base);
  return a ? proxify(a, token) : null;
}

function rewriteCSS(css, base, token) {
  css = css.replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi, (m, q, u) => { const r = px(u, base, token); return r ? `url(${q}${r}${q})` : m; });
  return css.replace(/@import\s+(["'])([^"']+)\1/gi, (m, q, u) => { const r = px(u, base, token); return r ? `@import ${q}${r}${q}` : m; });
}

// Script que se inyecta en cada página para que fetch, XHR, formularios y enlaces dinámicos pasen por el proxy.
function clientScript(base, token) {
  const j = v => JSON.stringify(v).replace(/</g, '\\u003c');
  return `<script>(function(){var B=${j(base)},T=${j(token)};
function done(u){return u.indexOf(location.origin+'/?')===0||(u.indexOf('/?')===0&&u.indexOf('url=')>-1)}
function sk(v){return typeof v==='string'&&v&&!/^(#|javascript:|data:|blob:|mailto:|tel:|about:)/i.test(v)&&!done(v)}
function P(u){u=String(u);if(!sk(u))return u;try{u=new URL(u,B).href}catch(e){return u}if(!/^https?:/.test(u))return u;return '/?'+(T?'token='+encodeURIComponent(T)+'&':'')+'url='+encodeURIComponent(u)}
var f=window.fetch;if(f)window.fetch=function(i,o){if(typeof i==='string'||i instanceof URL)i=P(i);else if(i&&i.url&&sk(i.url))i=new Request(P(i.url),i);return f.call(this,i,o)};
var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=P(u);return xo.apply(this,arguments)};
var wo=window.open;window.open=function(u){return wo.call(window,u?P(u):u)};
var sa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(k,v){if(/^(src|href|action|poster)$/i.test(k)&&sk(v))v=P(v);return sa.call(this,k,v)};
[[HTMLScriptElement,'src'],[HTMLImageElement,'src'],[HTMLIFrameElement,'src'],[HTMLLinkElement,'href'],[HTMLAnchorElement,'href'],[HTMLSourceElement,'src'],[HTMLMediaElement,'src'],[HTMLFormElement,'action']].forEach(function(p){var d=Object.getOwnPropertyDescriptor(p[0].prototype,p[1]);if(d&&d.set)Object.defineProperty(p[0].prototype,p[1],{get:d.get,set:function(v){d.set.call(this,P(v))},configurable:true})});
['pushState','replaceState'].forEach(function(n){var o=history[n];history[n]=function(s,t,u){try{return o.call(this,s,t,u?P(u):u)}catch(e){}}});
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(a){var h=a.getAttribute('href');if(sk(h))a.setAttribute('href',h)}},true);
document.addEventListener('submit',function(e){var fm=e.target;if(!fm||fm.tagName!=='FORM')return;var a=fm.getAttribute('action')||'';
 if((fm.method||'get').toLowerCase()==='get'){e.preventDefault();var u=new URL(done(a)?(new URL(a,location.origin).searchParams.get('url')||B):a||B,B);new FormData(fm).forEach(function(v,k){if(typeof v==='string')u.searchParams.set(k,v)});location.href=P(u.href)}
 else if(sk(a||B))fm.setAttribute('action',a||B)},true);
})();</script>`;
}

function rewriteHTML(html, base, token) {
  const bm = html.match(/<base[^>]*\shref\s*=\s*["']([^"']+)["'][^>]*>/i);
  if (bm) { base = absu(bm[1], base) || base; html = html.replace(bm[0], ''); }
  html = html.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi, '');
  html = html.replace(/\sintegrity\s*=\s*(["']).*?\1/gis, '');
  html = html.replace(/(\s(?:href|src|action|poster|formaction|data-src)\s*=\s*)(["'])(.*?)\2/gis, (m, pre, q, v) => { const r = px(v, base, token); return r ? pre + q + r + q : m; });
  html = html.replace(/(\ssrcset\s*=\s*)(["'])(.*?)\2/gis, (m, pre, q, v) => pre + q + v.split(',').map(p => {
    const t = p.trim().split(/\s+/); const r = t[0] && px(t[0], base, token); return r ? [r, ...t.slice(1)].join(' ') : p.trim();
  }).join(', ') + q);
  html = html.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, a, c, z) => a + rewriteCSS(c, base, token) + z);
  const inj = clientScript(base, token);
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + inj) : inj + html;
}

/* ---------- Servidor ---------- */
const msg = (res, code, text) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }); res.end(text); };

function home(res, token) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ZenithOS Proxy</title>
<body style="font-family:-apple-system,system-ui,sans-serif;max-width:560px;margin:10vh auto;padding:0 20px">
<h1 style="letter-spacing:-.03em">ZenithOS Proxy funciona ✅</h1><p>Escribe una dirección para probarlo:</p>
<form method="get">${token ? `<input type="hidden" name="token" value="${token.replace(/"/g, '&quot;')}">` : ''}
<input name="url" placeholder="https://ejemplo.com" style="width:70%;padding:10px;font-size:16px"> <button style="padding:10px 16px;font-size:16px">Ir</button></form>
<p style="opacity:.6">En ZenithOS usa: <code>https://TU-SERVIDOR/?${token ? 'token=TU_TOKEN&amp;' : ''}url={url}</code></p></body>`);
}

function forward(req, res, target, token) {
  const lib = target.protocol === 'https:' ? https : http;
  const h = {};
  for (const k of ['user-agent', 'accept', 'accept-language', 'range', 'content-type', 'content-length']) if (req.headers[k]) h[k] = req.headers[k];
  h['accept-encoding'] = 'identity';
  const up = lib.request(target, { method: req.method, headers: h, lookup: safeLookup, timeout: TIMEOUT }, r => {
    const out = {};
    for (const [k, v] of Object.entries(r.headers)) {
      if (/^(x-frame-options|content-security-policy.*|set-cookie|strict-transport-security|cross-origin-.*|permissions-policy|report-to|nel|alt-svc|transfer-encoding|connection|keep-alive)$/i.test(k)) continue;
      out[k] = v;
    }
    out['access-control-allow-origin'] = '*';
    if (r.headers.location) { const a = absu(r.headers.location, target.href); if (a) out.location = proxify(a, token); }
    const ct = String(r.headers['content-type'] || '');
    const isHtml = /text\/html/i.test(ct), isCss = /text\/css/i.test(ct);
    if (!isHtml && !isCss) { res.writeHead(r.statusCode, out); return r.pipe(res); }
    const enc = String(r.headers['content-encoding'] || '').toLowerCase();
    let s = r;
    if (enc === 'gzip') s = r.pipe(zlib.createGunzip()); else if (enc === 'br') s = r.pipe(zlib.createBrotliDecompress()); else if (enc === 'deflate') s = r.pipe(zlib.createInflate());
    const parts = []; let size = 0;
    s.on('data', c => { size += c.length; if (size > MAX_HTML) { up.destroy(); res.destroy(); } else parts.push(c); });
    s.on('end', () => {
      let txt = Buffer.concat(parts).toString('utf8');
      txt = isHtml ? rewriteHTML(txt, target.href, token) : rewriteCSS(txt, target.href, token);
      delete out['content-length']; delete out['content-encoding'];
      out['content-type'] = (isHtml ? 'text/html' : 'text/css') + '; charset=utf-8';
      res.writeHead(r.statusCode, out); res.end(txt);
    });
    s.on('error', () => res.destroy());
  });
  up.on('timeout', () => up.destroy(new Error('tiempo agotado')));
  up.on('error', e => { if (!res.headersSent) msg(res, 502, 'No se pudo conectar: ' + e.message); else res.destroy(); });
  req.pipe(up);
}

function handler(req, res) {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' }); return res.end(); }
  if (limited(req)) return msg(res, 429, 'Demasiadas peticiones, espera un minuto');
  let me; try { me = new URL(req.url, 'http://localhost'); } catch { return msg(res, 400, 'Petición no válida'); }
  if (me.pathname === '/health') return msg(res, 200, 'ok');
  const token = me.searchParams.get('token') || '';
  if (TOKEN && token !== TOKEN) return msg(res, 401, 'Falta el token (?token=...)');
  const raw = me.searchParams.get('url');
  if (!raw) return home(res, token);
  let t; try { t = new URL(raw); } catch { return msg(res, 400, 'URL no válida'); }
  if (!/^https?:$/.test(t.protocol)) return msg(res, 400, 'Solo se permite http y https');
  if (t.port && !['80', '443', '8080', '8443'].includes(t.port)) return msg(res, 403, 'Puerto no permitido');
  const hn = t.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hn) && !isPublicIP(hn)) return msg(res, 403, 'Destino no permitido');
  forward(req, res, t, token);
}

if (require.main === module) {
  http.createServer(handler).listen(PORT, () => console.log('ZenithOS Proxy en el puerto ' + PORT + (TOKEN ? ' (con token)' : ' (SIN token: cualquiera podría usarlo)')));
}
module.exports = { rewriteHTML, rewriteCSS, isPublicIP, handler };
