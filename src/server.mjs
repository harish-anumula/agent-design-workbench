import http from 'node:http';
import { watch } from 'node:fs';
import { createHash } from 'node:crypto';
import { boardOp } from './board.mjs';
import { documentView } from './document-view.mjs';
import { lstat, readFile, realpath, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runOp, revisionDir, sharedRevisionDir } from './core.mjs';

const viewerDir = fileURLToPath(new URL('../public/', import.meta.url));
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.wasm': 'application/wasm',
};
const json = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};

// Sandboxed frames have an opaque origin. The viewer matches messages by iframe window.
function previewBridge() {
  if (parent === window) return;
  let scheduled = false;
  const report = () => {
    scheduled = false;
    parent.postMessage({type: 'workbench-location', path: location.pathname + location.search + location.hash, scrollX, scrollY}, '*');
  };
  function componentAt(element) {
    const explicit = element.closest('[data-wb-id]');
    const id = explicit?.getAttribute('data-wb-id');
    if (id) return {id, element: explicit};

    const walker = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
    let marker = null;
    let componentId = null;
    for (let comment = walker.nextNode(); comment; comment = walker.nextNode()) {
      if (!(comment.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        if (!marker) break;
        if (comment.nodeValue.trim() === '/wb:component') return {id: componentId, start: marker, end: comment};
        continue;
      }
      const value = comment.nodeValue.trim();
      const opening = /^wb:component +([A-Za-z0-9][A-Za-z0-9_-]{0,79})$/.exec(value);
      if (opening) {
        marker = comment;
        componentId = opening[1];
      } else if (value === '/wb:component') {
        marker = null;
        componentId = null;
      }
    }
    return marker ? {id: componentId} : null;
  }
  function componentBounds(component) {
    let rect = component?.element?.getBoundingClientRect();
    if (!rect && component?.start && component?.end) {
      const range = document.createRange();
      range.setStartAfter(component.start);
      range.setEndBefore(component.end);
      rect = range.getBoundingClientRect();
    }
    if (!rect) return null;
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const right = Math.min(innerWidth, rect.right);
    const bottom = Math.min(innerHeight, rect.bottom);
    if (right <= left || bottom <= top) return null;
    return [left / innerWidth, top / innerHeight, (right - left) / innerWidth, (bottom - top) / innerHeight];
  }

  addEventListener('message', event => {
    if (event.source !== parent) return;
    const m = event.data;
    if (m?.type === 'workbench-focus-component' && typeof m.id === 'string' && m.id.length <= 300) {
      let target=Array.from(document.querySelectorAll('[data-wb-id]')).find(el=>el.getAttribute('data-wb-id')===m.id);
      if(!target){
        const it=document.createTreeWalker(document,NodeFilter.SHOW_COMMENT);
        for(let c=it.nextNode();c;c=it.nextNode()){
          if(c.nodeValue.trim().split(/\s+/).join(' ') !== 'wb:component '+m.id)continue;
          for(let next=c.nextSibling;next;next=next.nextSibling){
            if(next.nodeType===8 && next.nodeValue.trim()==='/wb:component')break;
            if(next.nodeType===1){target=next;break;}
          }
          break;
        }
      }
      if(target){
        target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
          target.animate([{outline:'2px solid #4a8e7d',outlineOffset:'3px'},{outline:'2px solid transparent',outlineOffset:'3px'}],{duration:1600});
        }
      }
      return;
    }
    const hover = m?.type === 'workbench-hover';
    if ((!hover && m?.type !== 'workbench-hit') || typeof m.requestId !== 'string' ||
      !Number.isFinite(m.x) || !Number.isFinite(m.y) || m.x < 0 || m.x > 1 || m.y < 0 || m.y > 1) return;
    const el = document.elementFromPoint(Math.min(innerWidth - .5, m.x * innerWidth), Math.min(innerHeight - .5, m.y * innerHeight));
    const component = el && componentAt(el);
    if (hover) {
      parent.postMessage({type: 'workbench-hover-result', requestId: m.requestId,
        componentId: component?.id || null, bounds: componentBounds(component)}, '*');
      return;
    }
    if (!el || !el.parentElement) return;
    const componentId = component?.id || null;
    const target = el.closest('[data-testid],[id],button,a,input,select,textarea,label') || el;
    let selector;
    if (target.id) selector = '#' + CSS.escape(target.id);
    else if (target.hasAttribute('data-testid')) selector = '[data-testid=' + JSON.stringify(target.dataset.testid) + ']';
    else {
      const parts = [];
      for (let node = target; node && node !== document.body; node = node.parentElement) {
        const siblings = [...node.parentElement.children].filter(s => s.localName === node.localName);
        parts.unshift(node.localName + ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')');
      }
      selector = parts.length ? 'body > ' + parts.join(' > ') : 'body';
    }
    const label = target.getAttribute('aria-label') || target.innerText || target.localName;
    parent.postMessage({type:'workbench-hit-result', requestId:m.requestId,
      componentId, selector:selector.slice(0,400), label:label.trim().slice(0,100)}, '*');
  });
  const signalInteraction = (event) => {
    if (event.isTrusted) parent.postMessage({type: 'workbench-preview-interaction'}, '*');
  };
  addEventListener('pointerdown', signalInteraction, {capture: true});
  addEventListener('keydown', signalInteraction, {capture: true});
  let lastWheel = -Infinity;
  addEventListener('wheel', (event) => {
    const now = performance.now();
    if (now - lastWheel < 150) return;
    lastWheel = now;
    signalInteraction(event);
  }, {capture: true, passive: true});
  addEventListener('pageshow', report);
  addEventListener('hashchange', report);
  addEventListener('scroll', () => {
    if (!scheduled) { scheduled = true; requestAnimationFrame(report); }
  }, {passive: true});
}
const locationBridge = '<script>(' + previewBridge.toString() + ')();</script>';

async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536)
      throw Object.assign(new Error('Comment or request too large'), { code: 'INVALID' });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw Object.assign(new Error('Expected JSON'), { code: 'INVALID' });
  }
}

export async function serve(root, port = 0) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port');
  await runOp(root, 'list', {});
  let docCache,
    cacheAt = 0,
    watcher;
  function invalidate() {
    docCache = undefined;
  }
  function currentView() {
    const maxAge = watcher ? 10000 : 500;
    if (docCache && Date.now() - cacheAt < maxAge) return docCache;
    cacheAt = Date.now();
    docCache = (async () => {
      const board = await boardOp(root, 'board', {});
      const [doc, pins] = await Promise.all([documentView(root, board), runOp(root, 'pins', {})]);
      const data = { doc, board, pins };
      return { data, fingerprint: createHash('sha256').update(JSON.stringify(data)).digest('hex') };
    })().catch((error) => {
      invalidate();
      throw error;
    });
    return docCache;
  }
  const server = http.createServer(async (req, res) => {
    try {
      const authority = '127.0.0.1:' + server.address().port;
      if (req.headers.host !== authority)
        return json(res, 403, { error: 'Use the printed loopback URL' });
      const pathname = new URL(req.url, 'http://' + authority).pathname;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (pathname.startsWith('/api/')) {
        const action = pathname.slice(5);
        if (req.method === 'GET' && action === 'doc') return json(res, 200, await documentView(root));
        if (req.method === 'GET' && action === 'live') {
          const [snapshot, activity] = await Promise.all([currentView(), boardOp(root, 'activity', {})]);
          const etag =
            '"' +
            createHash('sha256')
              .update(snapshot.fingerprint)
              .update(JSON.stringify(activity))
              .digest('base64url') +
            '"';
          res.setHeader('ETag', etag);
          if (req.headers['if-none-match'] === etag) {
            res.writeHead(304);
            return res.end();
          }
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ...snapshot.data, activity }));
        }
        if (req.method === 'GET' && ['pins'].includes(action))
          return json(res, 200, await runOp(root, action === 'doc' ? 'list' : 'pins', {}));
        if (req.method !== 'POST' || !['annotate', 'edit-comment', 'delete-comment', 'pin', 'place', 'duplicate'].includes(action))
          return json(res, 405, { error: 'Method unavailable' });
        if (
          req.headers.origin !== 'http://' + authority ||
          !req.headers['content-type']?.startsWith('application/json')
        )
          return json(res, 403, { error: 'Use the local canvas to submit feedback' });
        const args = await body(req);
        if (['place', 'duplicate'].includes(action)) args.agent = 'reviewer';
        const result = await (['place', 'duplicate'].includes(action) ? boardOp : runOp)(
          root,
          action,
          args
        );
        invalidate();
        return json(res, 200, result);
      }
      if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'Method unavailable' });
      let dir = viewerDir,
        segments,
        isSharedPreview = false;
      if (pathname.startsWith('/preview/_shared/')) {
        const [, , , rev, ...parts] = pathname.split('/').map(decodeURIComponent);
        if (!parts.length) return json(res, 404, { error: 'Unknown resource' });
        dir = await sharedRevisionDir(root, rev);
        segments = parts;
        isSharedPreview = true;
        res.setHeader('Access-Control-Allow-Origin', '*');
      } else if (pathname.startsWith('/preview/')) {
        const [, , frame, rev, ...parts] = pathname.split('/').map(decodeURIComponent);
        dir = await revisionDir(root, frame, rev);
        segments = parts.length ? parts : ['index.html'];
        res.setHeader('Access-Control-Allow-Origin', '*');
      } else {
        segments = [pathname === '/' ? 'index.html' : pathname.slice(1)];
        if (!['index.html', 'style.css', 'app.js', 'board.js', 'board.css'].includes(segments[0]))
          return json(res, 404, { error: 'Unknown resource' });
      }
      if (segments.some((s) => !s || s === '.' || s === '..' || /[/\\\x00]/.test(s)))
        return json(res, 404, { error: 'Unknown resource' });
      const base = await realpath(dir);
      const expected = resolve(base, ...segments);
      const file = await realpath(expected);
      // Reject symlinks or path escapes inside preview/shared bundles; evaluate CSP on resolved extension.
      if (!file.startsWith(base + sep) || (pathname.startsWith('/preview/') && file !== expected))
        return json(res, 404, { error: 'Unknown resource' });
      const st = await lstat(file);
      if (!st.isFile()) return json(res, 404, { error: 'Unknown resource' });
      const ext = extname(file).toLowerCase();
      if (pathname.startsWith('/preview/') && ['.html', '.svg', '.htm'].includes(ext)) {
        res.setHeader(
          'Content-Security-Policy',
          "sandbox allow-scripts allow-downloads; frame-ancestors 'self'; object-src 'none'"
        );
      }
      res.setHeader('Content-Type', types[ext] || 'application/octet-stream');
      if (req.method === 'HEAD') return res.end();
      const content = await readFile(file);
      if (pathname.startsWith('/preview/') && !isSharedPreview && ext === '.html') {
        res.end(content.toString('utf8') + locationBridge);
      } else res.end(content);
    } catch (e) {
      const status = { ENOENT: 404, NOT_FOUND: 404, INVALID: 400, CONFLICT: 409 }[e.code] || 500;
      json(res, status, { error: e.message });
    }
  });
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', ok);
  });
  try {
    watcher = watch(resolve(root, '.adw'), { recursive: true, persistent: false }, invalidate);
    watcher.on('error', () => {
      watcher?.close();
      watcher = null;
      invalidate();
    });
  } catch {
    /* Filesystems without recursive notification use the short cache lifetime. */
  }
  server.once('close', () => watcher?.close());
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    close: () =>
      new Promise((ok, fail) => {
        server.close((e) => (e ? fail(e) : ok()));
        server.closeAllConnections();
      }),
  };
}
