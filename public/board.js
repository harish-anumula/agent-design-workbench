'use strict';

// One camera per document page. Persisted artboard coordinates are independent of the camera.
class WorkspaceBoard {
  constructor(root, hooks) {
    this.root = root;
    this.hooks = hooks;
    this.cameras = new Map();
    this.defaults = new Map();
    this.drafts = new Map();
    this.nodes = new Map();
    this.points = new Map();
    this.width = 1280;
    this.height = 800;
    this.mode = 'select';
    this.currentPage = null;
    this.keydown = this.keydown.bind(this);
    document.addEventListener('keydown', this.keydown);
    document.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.scene?.classList.remove('space-pan');
    });
    for (const action of ['copy', 'cut', 'paste'])
      document.addEventListener(action, (e) => this.clipEvent(e, action));
  }

  get active() {
    return Boolean(this.scene?.isConnected);
  }
  get busy() {
    return Boolean(this.gesture || this.pending);
  }

  mount(page, title, frames, board, activity) {
    if (!this.active || page !== this.currentPage) {
      this.unmount();
      this.currentPage = page;
      this.nodes.clear();
      this.root.innerHTML = `<section class="board-view" aria-label="Design canvas">
        <header class="board-head"><div class="board-slot board-lead"></div><div class="board-title"><h1></h1><p></p></div>
        <div class="board-slot board-extra"></div>
        <label class="board-find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg><select aria-label="Locate a screen"></select></label>
        <div class="board-slot board-trail"></div></header>
        <div class="board-field" tabindex="0" aria-label="Infinite canvas. Drag empty space to pan. Double-click a screen or press Enter to open it. Alt and arrow keys move a selected screen.">
          <div class="board-world"></div><div class="board-empty" hidden><h2>No screens on this page</h2><p>Paste a copied screen here, or promote a scratchpad.</p></div>
        </div>
        <div class="board-edit" role="toolbar" aria-label="Selected screen" hidden></div>
        <div class="board-dock"><div class="board-tools" role="toolbar" aria-label="Canvas navigation">
          ${this.tool('select', 'Select', '<path d="m5 3 13 9-6 1-2 6z"/>')}
          ${this.tool('hand', 'Pan', '<path d="M7 11V7a1.4 1.4 0 0 1 2.8 0v3-5a1.4 1.4 0 0 1 2.8 0v5-4a1.4 1.4 0 0 1 2.8 0v5-2a1.4 1.4 0 0 1 2.8 0v5c0 4-2 7-6 7-2 0-4-1-5-3l-3-5a1.5 1.5 0 0 1 2.8-1z"/>')}
          <i></i>${this.tool('minus', 'Zoom out', '<path d="M5 12h14"/>')}<output class="board-zoom" aria-label="Canvas zoom"></output>
          ${this.tool('plus', 'Zoom in', '<path d="M5 12h14m-7-7v14"/>')}<i></i>${this.tool('fit', 'Fit all screens (Shift+1)', '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>', 'Fit')}
        </div></div></section>`;
      this.scene = this.root.querySelector('.board-field');
      this.world = this.root.querySelector('.board-world');
      this.root.querySelector('.board-title h1').textContent = title;
      this.camera = this.cameras.get(page) || { x: 0, y: 0, z: 0.45, selected: null };
      this.firstView = !this.cameras.has(page);
      this.cameras.set(page, this.camera);
      this.scene.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
      this.scene.addEventListener('pointerdown', (e) => this.down(e));
      this.scene.addEventListener('pointermove', (e) => this.move(e));
      this.scene.addEventListener('pointerup', (e) => this.up(e, false));
      this.scene.addEventListener('pointercancel', (e) => this.up(e, true));
      this.scene.addEventListener('contextmenu', (e) => this.contextMenu(e));
      this.root.querySelector('.board-dock').onclick = (e) =>
        this.action(e.target.closest('[data-board-action]')?.dataset.boardAction);
      this.root.querySelector('.board-edit').onclick = (e) =>
        this.action(e.target.closest('[data-board-action]')?.dataset.boardAction);
      this.root.querySelector('.board-find select').onchange = (e) => {
        const id = e.target.value;
        if (id) this.locate(id);
        e.target.value = '';
      };
      this.observer = new ResizeObserver(() => this.schedule());
      this.observer.observe(this.scene);
    }
    // Older documents have no creation timestamps. Keep that group first and
    // break ties by immutable ID, independently of directory enumeration order.
    frames = [...frames].sort(
      (a, b) => (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id)
    );
    this.frames = frames;
    this.placements = new Map(board.map((p) => [p.frame, p]));
    this.activity = activity;
    const grid = this.defaults.get(page) || new Map();
    this.defaults.set(page, grid);
    // Grow the right and bottom edges of successive squares. A slot has the
    // same coordinates whether this page has two screens or two thousand.
    for (const f of frames)
      if (!grid.has(f.id)) {
        const i = grid.size;
        const edge = Math.floor(Math.sqrt(i)),
          offset = i - edge * edge;
        const col = offset <= edge ? edge : 2 * edge - offset;
        const row = offset <= edge ? offset : edge;
        grid.set(f.id, { x: col * 1460, y: row * 1060, version: 0 });
      }
    if (!frames.some((f) => f.id === this.camera.selected)) this.camera.selected = null;
    const select = this.root.querySelector('.board-find select');
    const options = JSON.stringify(frames.map((f) => [f.id, f.title]));
    if (this.optionKey !== options || !select.options.length) {
      select.replaceChildren(
        new Option('Locate screen', ''),
        ...frames.map((f) => new Option(f.title, f.id))
      );
      this.optionKey = options;
    }
    select.disabled = !frames.length;
    this.root.querySelector('.board-empty').hidden = Boolean(frames.length);
    this.root.querySelector('.board-title h1').textContent = title;
    this.root.querySelector('.board-title p').textContent =
      frames.length + (frames.length === 1 ? ' screen' : ' screens') + (page === null ? ' · scratchpads' : '');
    if (this.firstView) {
      this.firstView = false;
      const first = this.scene.clientWidth <= 650 ? frames[0] : null;
      if (first) this.camera.selected = first.id;
      this.fit(first?.id);
    }
    this.draw();
  }

  unmount() {
    this.observer?.disconnect();
    if (this.paint) cancelAnimationFrame(this.paint);
    this.paint = 0;
    this.gesture = null;
    this.pinch = null;
    this.points.clear();
    this.dismissMenu();
  }

  tool(action, title, path, label = '') {
    return `<button type="button" data-board-action="${action}" title="${title}" aria-label="${title}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>${label ? '<span>' + label + '</span>' : ''}</button>`;
  }
  get selected() {
    return this.frames?.find((f) => f.id === this.camera.selected);
  }
  position(id) {
    return (
      this.drafts.get(id) ||
      this.placements.get(id) ||
      this.defaults.get(this.currentPage)?.get(id) || { x: 0, y: 0, version: 0 }
    );
  }
  local(p) {
    const r = this.scene.getBoundingClientRect();
    return { x: p.clientX - r.left, y: p.clientY - r.top };
  }
  toWorld(p) {
    const c = this.camera;
    return { x: (p.x - c.x) / c.z, y: (p.y - c.y) / c.z };
  }
  center() {
    return { x: this.scene.clientWidth / 2, y: this.scene.clientHeight / 2 };
  }
  schedule() {
    if (!this.paint)
      this.paint = requestAnimationFrame(() => {
        this.paint = 0;
        this.draw();
      });
  }
  fit(only) {
    if (!this.frames.length) {
      Object.assign(this.camera, { x: 40, y: 50, z: 0.5 });
      this.schedule();
      return;
    }
    const list = only ? [this.position(only)] : this.frames.map((f) => this.position(f.id));
    const minX = Math.min(...list.map((p) => p.x)),
      maxX = Math.max(...list.map((p) => p.x)) + this.width;
    const minY = Math.min(...list.map((p) => p.y)),
      maxY = Math.max(...list.map((p) => p.y)) + this.height;
    const w = this.scene.clientWidth,
      h = this.scene.clientHeight;
    const inset = w < 550 ? 18 : 40;
    const z = Math.max(0.005, Math.min(1, (w - 2 * inset) / (maxX - minX), (h - 112) / (maxY - minY)));
    Object.assign(this.camera, {
      z,
      x: (w - (maxX - minX) * z) / 2 - minX * z,
      y: Math.max(42, (h - (maxY - minY) * z) / 2) - minY * z,
    });
    this.schedule();
  }
  // Restart one loaded preview from its entry page in a fresh browsing context.
  // Camera, selection and placement are untouched.
  replay(id) {
    if (!this.active || this.pending || this.hooks.editing()) return;
    const old = this.nodes.get(id)?.querySelector('.board-surface iframe');
    if (!old) return;
    const fresh = old.cloneNode(false);
    fresh.setAttribute('src', old.dataset.preview || old.getAttribute('src'));
    old.replaceWith(fresh);
    this.hooks.notice?.('Replaying motion from the start.');
  }
  // Pan, without zooming, until a screen is in view.
  reveal(id) {
    if (!this.active || !id) return;
    const pos = this.position(id),
      c = this.camera,
      w = this.scene.clientWidth,
      h = this.scene.clientHeight;
    const x = c.x + pos.x * c.z,
      y = c.y + pos.y * c.z,
      fw = this.width * c.z,
      fh = this.height * c.z;
    if (x >= 0 && y >= 30 && x + fw <= w && y + fh <= h - 80) return;
    c.x = (w - fw) / 2 - pos.x * c.z;
    c.y = Math.max(42, (h - fh) / 2) - pos.y * c.z;
    this.schedule();
  }
  locate(id) {
    this.camera.selected = id;
    this.fit(id);
  }
  zoom(next, anchor) {
    const p = this.toWorld(anchor),
      z = Math.min(4, Math.max(0.005, next));
    Object.assign(this.camera, { z, x: anchor.x - p.x * z, y: anchor.y - p.y * z });
    this.schedule();
  }
  wheel(e) {
    e.preventDefault();
    this.dismissMenu();
    const multiplier = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.scene.clientHeight : 1;
    if (e.ctrlKey || e.metaKey)
      this.zoom(this.camera.z * Math.exp(-e.deltaY * multiplier * 0.006), this.local(e));
    else {
      this.camera.x -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * multiplier;
      this.camera.y -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * multiplier;
      this.schedule();
    }
  }
  draw() {
    if (!this.active || !this.frames) return;
    const c = this.camera,
      w = this.scene.clientWidth,
      h = this.scene.clientHeight;
    this.scene.classList.toggle('hand-mode', this.mode === 'hand');
    this.scene.style.backgroundPosition = c.x + 'px ' + c.y + 'px';
    const grid = 32 * Math.pow(2, Math.log2(Math.max(0.005, c.z)) % 1);
    this.scene.style.backgroundSize = grid + 'px ' + grid + 'px';
    const keep = new Set(),
      visible = [];
    const active = new Set(this.activity.map((a) => a.frame));
    const fw = this.width * c.z,
      fh = this.height * c.z;
    this.scene.classList.toggle('board-far', fw < 100);
    for (const frame of this.frames) {
      const pos = this.position(frame.id),
        x = c.x + pos.x * c.z,
        y = c.y + pos.y * c.z;
      if (x + fw < -120 || y + fh < -100 || x > w + 120 || y > h + 120) continue;
      keep.add(frame.id);
      visible.push({
        frame,
        x,
        y,
        priority: frame.id === c.selected ? 2 : active.has(frame.id) ? 1 : 0,
        distance: (x + fw / 2 - w / 2) ** 2 + (y + fh / 2 - h / 2) ** 2,
      });
    }
    // Use lightweight silhouettes at distant zoom. Current work and selection
    // have priority over ordinary previews; avoid launching dozens of browsers.
    const rich = new Set(
      visible
        .filter((v) => v.frame.latest && (v.priority || fw >= 145))
        .sort(
          (a, b) =>
            b.priority - a.priority || a.distance - b.distance || a.frame.id.localeCompare(b.frame.id)
        )
        .slice(0, 12)
        .map((v) => v.frame.id)
    );
    for (const [id, node] of this.nodes) {
      if (!keep.has(id)) {
        node.remove();
        this.nodes.delete(id);
      } else if (!rich.has(id)) {
        const surface = node.querySelector('.board-surface');
        surface.querySelector('iframe')?.remove();
        delete surface.dataset.rev;
      }
    }
    for (const { frame, x, y } of visible) {
      let n = this.nodes.get(frame.id);
      if (!n) {
        n = document.createElement('article');
        n.className = 'board-frame';
        n.dataset.frame = frame.id;
        n.innerHTML =
          '<div class="board-label"><span class="board-name"></span><small></small><b class="tag-notes" hidden></b>' +
          '<span class="edit-tag" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5l4 4L9 19H5v-4z"/><path d="M12.5 7.5l4 4"/></svg>' +
          '<span class="edit-tag-text" aria-hidden="true"></span><span class="sr-only"></span></span>' +
          '<button type="button" class="board-replay" data-board-replay aria-label="Replay motion" title="Replay motion" hidden>' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6.2v11.6a.6.6 0 0 0 .9.5l9.3-5.8a.6.6 0 0 0 0-1L9.4 5.7a.6.6 0 0 0-.9.5z"/></svg></button>' +
          '</div><div class="board-surface"></div>';
        n.querySelector('.board-replay').addEventListener('click', (e) => {
          e.stopPropagation();
          this.replay(frame.id);
        });
        this.world.append(n);
        this.nodes.set(frame.id, n);
      }
      n.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      n.style.width = fw + 'px';
      n.style.height = fh + 'px';
      n.classList.toggle('chosen', c.selected === frame.id);
      n.classList.toggle('cutting', this.clip?.kind === 'cut' && this.clip.frame === frame.id);
      n.querySelector('.board-name').textContent = frame.title;
      n.querySelector('.board-label small').textContent = frame.latest || '';
      const notes = this.hooks.noteCount?.(frame.id) || 0,
        tag = n.querySelector('.board-label .tag-notes');
      tag.hidden = !notes;
      tag.textContent = notes;
      tag.title = notes + (notes === 1 ? ' comment' : ' comments');
      n.classList.toggle('scratchpad', Boolean(frame.scratch));
      const surface = n.querySelector('.board-surface');
      surface.classList.toggle('silhouette', !rich.has(frame.id));
      if (rich.has(frame.id) && surface.dataset.rev !== frame.latest) {
        const preview = document.createElement('iframe');
        preview.setAttribute('sandbox', 'allow-scripts allow-downloads');
        preview.tabIndex = -1;
        preview.setAttribute('aria-hidden', 'true');
        preview.title = frame.title;
        preview.referrerPolicy = 'no-referrer';
        preview.src = this.hooks.preview({ frame: frame.id, revision: frame.latest });
        preview.dataset.preview = preview.getAttribute('src');
        surface.replaceChildren(preview);
        surface.dataset.rev = frame.latest;
      }
      const frameEl = surface.querySelector('iframe');
      if (frameEl) frameEl.style.transform = 'scale(' + c.z + ')';
      this.hooks.showActivity(surface, frame.id);
      // Who is editing sits in the label row, never over the design.
      const live = this.hooks.activityTag?.(frame.id),
        edit = n.querySelector('.edit-tag');
      edit.hidden = !live;
      edit.title = live ? live.full : '';
      edit.querySelector('.edit-tag-text').textContent = live ? live.short : '';
      edit.querySelector('.sr-only').textContent = live ? live.full : '';
      n.classList.toggle('editing', Boolean(live));
      // Replay belongs to the selected screen while its preview is loaded.
      const replay = n.querySelector('.board-replay');
      const canReplay = c.selected === frame.id && Boolean(frameEl);
      if (replay.hidden === canReplay) replay.hidden = !canReplay;
      replay.disabled = Boolean(this.pending) || this.hooks.editing();
    }
    this.root.querySelector('.board-zoom').textContent = Math.round(c.z * 100) + '%';
    for (const t of ['select', 'hand'])
      this.root
        .querySelector('[data-board-action="' + t + '"]')
        .setAttribute('aria-pressed', String(this.mode === t));
    this.drawActions();
    this.placeActions();
    if (this.notified !== (c.selected || null)) {
      this.notified = c.selected || null;
      this.hooks.selectionChanged?.(this.notified);
    }
  }
  drawActions() {
    const f = this.selected,
      bar = this.root.querySelector('.board-edit');
    const key = JSON.stringify([f?.id, f?.title, f?.revisions?.length, this.clip?.kind, this.clip?.title, Boolean(this.pending)]);
    if (bar.dataset.key === key) return;
    bar.dataset.key = key;
    const focused = bar.contains(document.activeElement) ? document.activeElement.dataset.boardAction : null;
    bar.replaceChildren();
    const icons = {
      open: '<path d="M10 5H5v14h14v-5M13 4h7v7M20 4l-9 9"/>',
      copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>',
      feedback: '<path d="M4 5h16v11H9l-5 4z"/>',
      compare: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
      cut: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="m8 15 9-11M16 15 7 4"/>',
      paste: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/>',
    };
    const add = (action, label, opts = {}) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.boardAction = action;
      if (opts.cls) b.className = opts.cls;
      if (opts.title) b.title = opts.title;
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[action] + '</svg>';
      const text = document.createElement('span');
      text.textContent = label;
      b.append(text);
      if (opts.short) {
        // Narrow docks show a short visible label; the accessible name stays complete.
        b.setAttribute('aria-label', label);
        text.className = 'long';
        const short = document.createElement('span');
        short.className = 'short';
        short.textContent = opts.short;
        b.append(short);
      }
      b.disabled = Boolean(this.pending);
      bar.append(b);
    };
    const gap = () => bar.append(document.createElement('i'));
    if (f) {
      add('open', 'Open screen', { cls: 'lead', title: 'Open screen (Enter)', short: 'Open' });
      gap();
      add('copy', 'Copy', { title: 'Copy screen (Ctrl/⌘C)' });
      add('feedback', 'Feedback', { title: 'Place a comment on the latest revision' });
      if (f.revisions?.length > 1) add('compare', 'Compare', { title: 'Compare the latest revision with the one before' });
      add('cut', 'Cut', { title: 'Cut screen to move it (Ctrl/⌘X)' });
    }
    if (this.clip) {
      if (f) gap();
      add('paste', this.clip.kind === 'cut' ? 'Move here' : 'Paste', {
        cls: 'paste',
        title: (this.clip.kind === 'cut' ? 'Move “' : 'Paste a copy of “') + this.clip.title + '” on this page',
      });
    }
    bar.hidden = !bar.childElementCount;
    if (focused) bar.querySelector('[data-board-action="' + focused + '"]')?.focus({ preventScroll: true });
  }
  // Above the selected screen on wide layouts; docked above the zoom tools otherwise.
  placeActions() {
    const bar = this.root.querySelector('.board-edit');
    if (bar.hidden) return;
    const dock = this.root.querySelector('.board-dock');
    const narrow = this.scene.clientWidth <= 560;
    const f = this.selected;
    let anchor = null;
    if (f && !narrow && !this.gesture?.moved) {
      const c = this.camera,
        pos = this.position(f.id),
        x = c.x + (pos.x + this.width / 2) * c.z,
        top = c.y + pos.y * c.z - 34,
        bottom = c.y + (pos.y + this.height) * c.z;
      if (bottom > 50 && top < this.scene.clientHeight - 80 && x > -80 && x < this.scene.clientWidth + 80)
        anchor = { x, top: Math.max(bar.offsetHeight + 8, top) + this.scene.offsetTop };
    }
    if (narrow) {
      if (bar.parentElement !== dock) dock.prepend(bar);
      bar.classList.remove('docked');
      bar.style.left = bar.style.top = '';
      return;
    }
    if (bar.parentElement !== this.root.querySelector('.board-view'))
      this.root.querySelector('.board-view').insertBefore(bar, dock);
    const half = bar.offsetWidth / 2 + 8;
    if (anchor) {
      bar.classList.remove('docked');
      bar.style.left = Math.max(half, Math.min(this.scene.clientWidth - half, anchor.x)) + 'px';
      bar.style.top = anchor.top + 'px';
    } else {
      bar.classList.add('docked');
      bar.style.left = this.scene.clientWidth / 2 + 'px';
      bar.style.top = this.scene.offsetTop + this.scene.clientHeight - 104 + 'px';
    }
  }
  down(e) {
    if (e.button !== 0 && e.button !== 1) return;
    if (e.target.closest('[data-board-replay]')) return; // A control, not a drag handle.
    if (this.pending) return;
    this.dismissMenu();
    this.scene.focus({ preventScroll: true });
    const pt = this.local(e);
    this.points.set(e.pointerId, pt);
    this.scene.setPointerCapture(e.pointerId);
    if (this.points.size === 2) {
      if (this.gesture?.drag) this.drafts.delete(this.gesture.id);
      this.gesture = null;
      const [a, b] = [...this.points.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.pinch = {
        distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        z: this.camera.z,
        center: this.toWorld(mid),
      };
      return;
    }
    const id = e.target.closest('[data-frame]')?.dataset.frame;
    const pan = this.mode === 'hand' || e.button === 1 || this.scene.classList.contains('space-pan');
    if (!pan) this.camera.selected = id || null;
    const pos = id ? this.position(id) : null;
    this.gesture = {
      start: pt,
      cam: { x: this.camera.x, y: this.camera.y },
      id,
      where: pos,
      drag: Boolean(id && !pan),
      moved: false,
    };
    this.schedule();
  }
  move(e) {
    const pt = this.local(e);
    this.cursor = pt;
    if (!this.points.has(e.pointerId)) return;
    this.points.set(e.pointerId, pt);
    if (this.pinch && this.points.size === 2) {
      const [a, b] = [...this.points.values()],
        mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const z = Math.min(
        4,
        Math.max(0.005, (this.pinch.z * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.distance)
      );
      Object.assign(this.camera, {
        z,
        x: mid.x - this.pinch.center.x * z,
        y: mid.y - this.pinch.center.y * z,
      });
      this.schedule();
      return;
    }
    const g = this.gesture;
    if (!g) return;
    const dx = pt.x - g.start.x,
      dy = pt.y - g.start.y;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;
    g.moved = true;
    if (g.drag)
      this.drafts.set(g.id, {
        ...g.where,
        x: g.where.x + dx / this.camera.z,
        y: g.where.y + dy / this.camera.z,
      });
    else Object.assign(this.camera, { x: g.cam.x + dx, y: g.cam.y + dy });
    this.schedule();
  }
  async up(e, cancel) {
    this.points.delete(e.pointerId);
    if (this.pinch) {
      if (this.points.size < 2) this.pinch = null;
      this.gesture = null;
      return;
    }
    const g = this.gesture;
    this.gesture = null;
    if (!g?.drag) return;
    if (!cancel && !g.moved) {
      if (this.tap?.id === g.id && performance.now() - this.tap.time < 380) {
        this.tap = null;
        this.hooks.open(g.id);
        return;
      }
      this.tap = { id: g.id, time: performance.now() };
    }
    const pos = this.drafts.get(g.id);
    if (!pos) return;
    if (cancel) {
      this.drafts.delete(g.id);
      this.draw();
      return;
    }
    await this.place(g.id, pos, g.where.version || 0);
  }
  async place(id, pos, version) {
    this.pending = true;
    this.draw();
    try {
      await this.hooks.request('/api/place', {
        frame: id,
        page: this.currentPage,
        x: Math.round(pos.x),
        y: Math.round(pos.y),
        version,
      });
      await this.hooks.reload();
    } catch (e) {
      this.hooks.notice(e.message);
      await this.hooks.reload().catch(() => {});
    } finally {
      this.pending = false;
      this.drafts.delete(id);
      this.draw();
    }
  }
  copy(kind) {
    const f = this.selected;
    if (!f || !f.latest) return;
    this.clip = {
      kind,
      frame: f.id,
      title: f.title,
      revision: f.latest,
      version: this.position(f.id).version || 0,
    };
    this.hooks.notice(
      kind === 'cut' ? 'Screen ready to move. Paste on the destination page.' : 'Screen copied.'
    );
    this.draw();
  }
  async paste(at) {
    if (!this.clip || this.pending) return;
    const clip = this.clip;
    const center = this.toWorld(this.center());
    const origin = {
      x: Math.round(center.x - this.width / 2),
      y: Math.round(center.y - this.height / 2),
    };
    const pasteKey = JSON.stringify([this.currentPage, clip.frame, origin.x, origin.y]);
    const step = this.lastPaste?.key === pasteKey ? this.lastPaste.step + 1 : 1;
    let p = at || { x: origin.x + 48 * step, y: origin.y + 48 * step };
    // A paste never lands on top of another screen: slide right into free space.
    if (!at) {
      const others = this.frames.filter((f) => f.id !== clip.frame || clip.kind !== 'cut').map((f) => this.position(f.id));
      const gap = 120;
      const hit = (q) => others.find((o) => q.x < o.x + this.width + gap && q.x + this.width + gap > o.x && q.y < o.y + this.height + gap && q.y + this.height + gap > o.y);
      for (let i = 0, o = hit(p); o && i < 60; i++, o = hit(p)) p = { x: o.x + this.width + gap + 60, y: p.y };
    }
    this.pending = true;
    this.draw();
    try {
      const args = { frame: clip.frame, page: this.currentPage, x: Math.round(p.x), y: Math.round(p.y) };
      if (clip.kind === 'cut') {
        await this.hooks.request('/api/place', { ...args, version: clip.version });
        this.clip = null;
        this.camera.selected = clip.frame;
      } else {
        const result = await this.hooks.request('/api/duplicate', { ...args, revision: clip.revision });
        this.camera.selected = result.id;
        this.lastPaste = { key: pasteKey, step };
      }
      await this.hooks.reload();
      this.reveal(this.camera.selected);
      this.hooks.notice(clip.kind === 'cut' ? 'Screen moved.' : 'Screen pasted.');
    } catch (e) {
      this.hooks.notice(e.message);
      await this.hooks.reload().catch(() => {});
    } finally {
      this.pending = false;
      this.draw();
    }
  }
  action(action) {
    if (!action) return;
    if (action === 'select' || action === 'hand') {
      this.mode = action;
      this.draw();
    }
    if (action === 'plus' || action === 'minus')
      this.zoom(this.camera.z * (action === 'plus' ? 1.25 : 0.8), this.center());
    if (action === 'fit') this.fit();
    if (action === 'open' && this.selected) this.hooks.open(this.selected.id);
    if (action === 'feedback' && this.selected) return this.hooks.feedback?.(this.selected.id);
    if (action === 'compare' && this.selected) return this.hooks.compare?.(this.selected.id);
    if (action === 'copy' || action === 'cut') this.copy(action);
    if (action === 'paste') this.paste();
    if (this.active) this.scene.focus({ preventScroll: true });
  }
  dismissMenu() {
    this.menu?.remove();
    this.menu = null;
  }
  contextMenu(e) {
    e.preventDefault();
    this.dismissMenu();
    const target = e.target.closest('[data-frame]')?.dataset.frame;
    this.camera.selected = target || null;
    this.draw();
    const menu = document.createElement('div');
    menu.className = 'board-menu';
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', 'Canvas actions');
    const at = this.toWorld(this.local(e));
    for (const [key, title] of [
      ['open', 'Open screen'],
      ['feedback', 'Feedback'],
      ['compare', 'Compare revisions'],
      ['copy', 'Copy screen'],
      ['cut', 'Cut screen'],
      ['paste', 'Paste here'],
      ['fit', 'Fit all screens'],
    ]) {
      if ((key === 'paste' && !this.clip) || (['open', 'feedback', 'compare', 'copy', 'cut'].includes(key) && !target))
        continue;
      if (key === 'compare' && !(this.frames.find((f) => f.id === target)?.revisions?.length > 1)) continue;
      const b = document.createElement('button');
      b.textContent = title;
      b.onclick = () => {
        this.dismissMenu();
        key === 'paste' ? this.paste(at) : this.action(key);
      };
      menu.append(b);
    }
    document.body.append(menu);
    menu.style.left = Math.max(4, Math.min(e.clientX, innerWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(e.clientY, innerHeight - menu.offsetHeight - 4)) + 'px';
    this.menu = menu;
    menu.firstChild?.focus();
    menu.addEventListener('focusout', (e) => {
      if (!menu.contains(e.relatedTarget)) this.dismissMenu();
    });
  }
  clipEvent(e, kind) {
    if (
      !this.active ||
      !this.root.contains(document.activeElement) ||
      this.hooks.editing() ||
      this.pending
    )
      return;
    if (kind === 'paste') {
      if (this.clip) {
        e.preventDefault();
        this.paste();
      }
      return;
    }
    if (!this.selected) return;
    e.preventDefault();
    this.copy(kind);
    e.clipboardData?.setData('text/plain', this.selected.title);
  }
  keydown(e) {
    if (
      !this.active ||
      this.hooks.editing() ||
      !this.root.contains(document.activeElement) ||
      document.activeElement.matches('input,textarea,select,button,[contenteditable=true]')
    )
      return;
    const k = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey;
    if (mod && ['c', 'x', 'v'].includes(k)) {
      if (k === 'v' ? !this.clip : !this.selected) return;
      e.preventDefault();
      if (k === 'v') this.paste();
      else this.copy(k === 'x' ? 'cut' : 'copy');
      return;
    }
    if (k === 'escape') {
      this.dismissMenu();
      this.clip = this.clip?.kind === 'cut' ? null : this.clip;
      this.camera.selected = null;
      this.draw();
    } else if (k === 'enter' && this.selected) this.hooks.open(this.selected.id);
    else if (k === 'f' || (e.shiftKey && e.code === 'Digit1')) this.fit();
    else if (e.shiftKey && e.code === 'Digit2' && this.selected) this.fit(this.selected.id);
    else if (k === '+' || k === '=') this.action('plus');
    else if (k === '-') this.action('minus');
    else if (k === 'v') this.action('select');
    else if (k === 'h') this.action('hand');
    else if (k === ' ') this.scene.classList.add('space-pan');
    else if (k.startsWith('arrow')) {
      const dx = k === 'arrowleft' ? 1 : k === 'arrowright' ? -1 : 0,
        dy = k === 'arrowup' ? 1 : k === 'arrowdown' ? -1 : 0;
      if (e.altKey && this.selected && !this.pending) {
        const pos = this.position(this.selected.id),
          step = e.shiftKey ? 80 : 8;
        this.place(this.selected.id, { x: pos.x - dx * step, y: pos.y - dy * step }, pos.version || 0);
      } else {
        this.camera.x += dx * 90;
        this.camera.y += dy * 90;
        this.schedule();
      }
    } else return;
    e.preventDefault();
  }
}
