/* Design Workbench — Interactive Workspace Controller */
(function () {
  "use strict";

  const DATA = window.WB_DATA;
  const IS_MOBILE_QUERY = () => window.innerWidth <= 820;

  // Deep-clone mutable initial state while preserving render functions
  const state = {
    activePage: "patterns",
    selectedFrameId: "selection-toolbar",
    tool: "select", // 'select' | 'pan'
    inspectorOpen: !IS_MOBILE_QUERY(),
    userToggledInspector: false,
    view: "canvas", // 'canvas' | 'review'
    arrivedFromChatLink: false,

    // Per-page camera so switching pages or returning from Review preserves exact view
    cameras: {
      patterns: { x: 0, y: 0, zoom: 0.88, initialized: false },
      foundations: { x: 0, y: 0, zoom: 0.88, initialized: false },
      scratch: { x: 0, y: 0, zoom: 0.92, initialized: false }
    },
    savedCanvasSnapshot: null,

    frames: DATA.FRAMES.map((f) => ({
      ...f,
      components: f.components.map((c) => ({ ...c })),
      revisions: f.revisions.map((r) => ({ ...r }))
    })),
    pins: DATA.PINS.map((p) => ({ ...p })),
    notes: DATA.NOTES.map((n) => ({ ...n })),
    activity: DATA.ACTIVITY.map((a) => ({ ...a })),

    // Screen clipboard (whole frame cut/copy/paste)
    clipboard: null, // { mode: 'copy' | 'cut', frameId, snapshot }
    pasteCounter: 0,

    // Agent live milestone state
    milestoneR5Published: false,
    pendingMilestoneBanner: null, // { frameId, newRev, author, label }

    // Focused Review Sheet state
    review: {
      frameId: "selection-toolbar",
      baseRev: "r3",
      headRev: "r4",
      layoutMode: "split", // 'split' | 'after' | 'before'
      railTab: "notes", // 'notes' | 'components'
      annotating: false,
      pickingComponent: false,
      focusedComponentId: "open-action",
      highlightedNoteId: null,
      draftAnchor: null, // { x, y, rev, componentRef }
      draftText: ""
    },

    // Locate palette state
    paletteOpen: false,
    paletteQuery: "",
    paletteIndex: 0
  };

  // DOM references
  const $ = (id) => document.getElementById(id);
  const el = {
    app: $("app"),
    brandBtn: $("brandBtn"),
    pageTabs: $("pageTabs"),
    mobilePageBtn: $("mobilePageBtn"),
    mobilePageLabel: $("mobilePageLabel"),
    mobilePageMenu: $("mobilePageMenu"),
    activityBtn: $("activityBtn"),
    activityPillText: $("activityPillText"),
    activityPillShort: $("activityPillShort"),
    activityPopover: $("activityPopover"),
    closeActivityBtn: $("closeActivityBtn"),
    activityList: $("activityList"),
    simulateMilestoneBtn: $("simulateMilestoneBtn"),
    simulateChatLinkBtn: $("simulateChatLinkBtn"),
    locateBtn: $("locateBtn"),
    inspectorToggleBtn: $("inspectorToggleBtn"),
    canvasStage: $("canvasStage"),
    canvasWorld: $("canvasWorld"),
    pinsView: $("pinsView"),
    milestoneBanner: $("milestoneBanner"),
    milestoneMsg: $("milestoneMsg"),
    milestoneStayBtn: $("milestoneStayBtn"),
    milestoneSwitchBtn: $("milestoneSwitchBtn"),
    clipboardIndicator: $("clipboardIndicator"),
    clipboardIndicatorText: $("clipboardIndicatorText"),
    pasteFloatingBtn: $("pasteFloatingBtn"),
    inspectorDrawer: $("inspectorDrawer"),
    inspectorMobileHandle: $("inspectorMobileHandle"),
    inspectorContent: $("inspectorContent"),
    canvasHud: $("canvasHud"),
    toolSelectBtn: $("toolSelectBtn"),
    toolPanBtn: $("toolPanBtn"),
    zoomOutBtn: $("zoomOutBtn"),
    zoomResetBtn: $("zoomResetBtn"),
    zoomInBtn: $("zoomInBtn"),
    zoomFitBtn: $("zoomFitBtn"),
    hudCutBtn: $("hudCutBtn"),
    hudCopyBtn: $("hudCopyBtn"),
    hudPasteBtn: $("hudPasteBtn"),
    mobileDock: $("mobileDock"),
    mobileDockTitle: $("mobileDockTitle"),
    mobileDockRev: $("mobileDockRev"),
    mobileDockCounter: $("mobileDockCounter"),
    mobilePrevFrameBtn: $("mobilePrevFrameBtn"),
    mobileNextFrameBtn: $("mobileNextFrameBtn"),
    mobileOpenScreenBtn: $("mobileOpenScreenBtn"),
    mobileCompareBtn: $("mobileCompareBtn"),
    mobileCopyRefBtn: $("mobileCopyRefBtn"),
    mobileDetailsBtn: $("mobileDetailsBtn"),
    reviewSheet: $("reviewSheet"),
    reviewBackBtn: $("reviewBackBtn"),
    reviewBackLabel: $("reviewBackLabel"),
    reviewEyebrow: $("reviewEyebrow"),
    reviewTitle: $("reviewTitle"),
    reviewModeTabs: $("reviewModeTabs"),
    baseRevSelect: $("baseRevSelect"),
    headRevSelect: $("headRevSelect"),
    reviewPickCompBtn: $("reviewPickCompBtn"),
    reviewPinBtn: $("reviewPinBtn"),
    reviewPinLabel: $("reviewPinLabel"),
    reviewAddNoteBtn: $("reviewAddNoteBtn"),
    reviewSummaryCopy: $("reviewSummaryCopy"),
    reviewSummaryMeta: $("reviewSummaryMeta"),
    reviewStage: $("reviewStage"),
    reviewRail: $("reviewRail"),
    reviewNotesCount: $("reviewNotesCount"),
    reviewRailBody: $("reviewRailBody"),
    locatePalette: $("locatePalette"),
    locateInput: $("locateInput"),
    locateResults: $("locateResults"),
    toastRegion: $("toastRegion")
  };

  /* ============ HELPERS ============ */
  function getFrame(frameId) {
    return state.frames.find((f) => f.id === frameId) || null;
  }

  function getRevision(frame, revId) {
    if (!frame) return null;
    return frame.revisions.find((r) => r.id === revId) || frame.revisions[0];
  }

  function getPageFrames(pageId) {
    return state.frames.filter((f) => f.page === pageId);
  }

  function getPageTitle(pageId) {
    const p = DATA.PAGES.find((x) => x.id === pageId);
    return p ? p.title : pageId;
  }

  function findPin(frameId, baseRev, headRev) {
    return state.pins.find(
      (p) => p.frameId === frameId && p.baseRev === baseRev && p.headRev === headRev
    );
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Sandbox-safe clipboard copy with clear visual confirmation and inline selectable fallback
  async function copyTextSafely(text, label) {
    let systemCopied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        systemCopied = true;
      }
    } catch (_) {
      systemCopied = false;
    }

    if (!systemCopied) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        systemCopied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch (_) {
        systemCopied = false;
      }
    }

    showToast(
      systemCopied ? `${label} copied` : `${label} ready (sandbox clipboard restricted)`,
      { codeText: text, duration: systemCopied ? 3600 : 6000 }
    );
    return systemCopied;
  }

  function showToast(message, opts = {}) {
    const toast = document.createElement("div");
    toast.className = "wb-toast";
    const row = document.createElement("div");
    row.className = "wb-toast-row";
    const span = document.createElement("span");
    span.textContent = message;
    row.appendChild(span);

    if (opts.actionLabel && opts.onAction) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "wb-toast-action";
      btn.textContent = opts.actionLabel;
      btn.addEventListener("click", () => {
        opts.onAction();
        toast.remove();
      });
      row.appendChild(btn);
    }
    toast.appendChild(row);

    if (opts.codeText) {
      const input = document.createElement("input");
      input.type = "text";
      input.readOnly = true;
      input.className = "wb-toast-code";
      input.value = opts.codeText;
      input.setAttribute("aria-label", "Copied reference");
      input.addEventListener("click", () => input.select());
      toast.appendChild(input);
    }

    el.toastRegion.appendChild(toast);
    const ms = opts.duration || 3200;
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, ms);
  }

  /* ============ CAMERA & CANVAS MATH ============ */
  function getActiveCamera() {
    if (!state.cameras[state.activePage]) {
      state.cameras[state.activePage] = { x: 0, y: 0, zoom: 0.88, initialized: false };
    }
    return state.cameras[state.activePage];
  }

  function applyCameraTransform() {
    if (state.activePage === "pins") return;
    const cam = getActiveCamera();
    el.canvasWorld.style.transform = `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.zoom})`;
    el.zoomResetBtn.textContent = `${Math.round(cam.zoom * 100)}%`;
  }

  function fitCanvasToPage(animate) {
    if (state.activePage === "pins") return;
    const frames = getPageFrames(state.activePage);
    const rect = el.canvasStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const cam = getActiveCamera();
    if (!frames.length) {
      cam.x = 60;
      cam.y = 80;
      cam.zoom = 0.9;
      cam.initialized = true;
      applyCameraTransform();
      return;
    }

    // On phone viewports, focus the selected screen cleanly in the upper canvas
    // above the thumb dock instead of shrinking multiple horizontal frames to unreadable scale
    if (IS_MOBILE_QUERY()) {
      const target = frames.find((f) => f.id === state.selectedFrameId) || frames[0];
      const padX = 16;
      const topSafe = 34;
      const bottomSafe = 176; // HUD + mobile dock height
      const availW = Math.max(240, rect.width - padX * 2);
      const availH = Math.max(240, rect.height - topSafe - bottomSafe);
      const zoom = Math.max(0.62, Math.min(0.84, Math.min(availW / target.width, availH / (target.height + 28))));
      cam.zoom = +zoom.toFixed(2);
      cam.x = Math.round(rect.width / 2 - (target.x + target.width / 2) * cam.zoom);
      cam.y = Math.round(topSafe + Math.max(16, (availH - target.height * cam.zoom) * 0.36) - target.y * cam.zoom);
      cam.initialized = true;
      if (animate) {
        el.canvasWorld.style.transition = "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)";
        applyCameraTransform();
        setTimeout(() => { el.canvasWorld.style.transition = ""; }, 240);
      } else {
        applyCameraTransform();
      }
      return;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const f of frames) {
      minX = Math.min(minX, f.x);
      minY = Math.min(minY, f.y - 52); // room for floating toolbar + title
      maxX = Math.max(maxX, f.x + f.width);
      maxY = Math.max(maxY, f.y + f.height + 24);
    }

    const padX = IS_MOBILE_QUERY() ? 24 : 76;
    const padTop = IS_MOBILE_QUERY() ? 36 : 74;
    const padBottom = IS_MOBILE_QUERY() ? 86 : 96;
    const availW = Math.max(200, rect.width - padX * 2);
    const availH = Math.max(200, rect.height - padTop - padBottom);
    const contentW = Math.max(100, maxX - minX);
    const contentH = Math.max(100, maxY - minY);

    let zoom = Math.min(availW / contentW, availH / contentH);
    zoom = Math.max(0.38, Math.min(IS_MOBILE_QUERY() ? 0.78 : 0.96, zoom));

    cam.zoom = zoom;
    cam.x = Math.round(padX + (availW - contentW * zoom) / 2 - minX * zoom);
    cam.y = Math.round(padTop + (availH - contentH * zoom) / 2 - minY * zoom);
    cam.initialized = true;

    if (animate) {
      el.canvasWorld.style.transition = "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)";
      applyCameraTransform();
      setTimeout(() => { el.canvasWorld.style.transition = ""; }, 240);
    } else {
      applyCameraTransform();
    }
  }

  function centerCameraOnFrame(frameId, animate = true) {
    const f = getFrame(frameId);
    if (!f) return;
    if (state.activePage !== f.page) {
      state.activePage = f.page;
    }
    state.selectedFrameId = f.id;
    renderAll();

    const rect = el.canvasStage.getBoundingClientRect();
    const cam = getActiveCamera();
    if (IS_MOBILE_QUERY()) {
      fitCanvasToPage(animate);
      return;
    }
    const targetZoom = Math.max(0.84, Math.min(1.0, cam.zoom));
    cam.zoom = targetZoom;
    cam.x = Math.round(rect.width / 2 - (f.x + f.width / 2) * targetZoom);
    cam.y = Math.round(rect.height / 2 - (f.y + f.height / 2) * targetZoom + 12);
    cam.initialized = true;

    if (animate) {
      el.canvasWorld.style.transition = "transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1)";
      applyCameraTransform();
      setTimeout(() => { el.canvasWorld.style.transition = ""; }, 260);
    } else {
      applyCameraTransform();
    }
  }

  function zoomBy(delta, pivotClientX, pivotClientY) {
    if (state.activePage === "pins") return;
    const cam = getActiveCamera();
    const rect = el.canvasStage.getBoundingClientRect();
    const px = pivotClientX != null ? pivotClientX - rect.left : rect.width / 2;
    const py = pivotClientY != null ? pivotClientY - rect.top : rect.height / 2;

    const oldZoom = cam.zoom;
    const nextZoom = Math.max(0.32, Math.min(1.8, +(oldZoom + delta).toFixed(2)));
    if (nextZoom === oldZoom) return;

    const worldX = (px - cam.x) / oldZoom;
    const worldY = (py - cam.y) / oldZoom;
    cam.zoom = nextZoom;
    cam.x = Math.round(px - worldX * nextZoom);
    cam.y = Math.round(py - worldY * nextZoom);
    applyCameraTransform();
  }

  /* ============ WHOLE-SCREEN CLIPBOARD ============ */
  function copySelectedFrame(mode) {
    const f = getFrame(state.selectedFrameId);
    if (!f) {
      showToast("Select a screen first");
      return;
    }
    state.clipboard = {
      mode,
      frameId: f.id,
      snapshot: {
        ...f,
        components: f.components.map((c) => ({ ...c })),
        revisions: f.revisions.map((r) => ({ ...r }))
      }
    };
    renderCanvas();
    renderHudAndClipboard();
    showToast(mode === "cut" ? `Cut "${f.title}" — switch page or press ⌘V to place` : `Copied "${f.title}" — press ⌘V to paste`);
  }

  function pasteFrame() {
    if (!state.clipboard) return;
    if (state.activePage === "pins") {
      state.activePage = "patterns";
    }
    const clip = state.clipboard;

    if (clip.mode === "cut") {
      const existing = getFrame(clip.frameId);
      if (existing) {
        const pageFrames = getPageFrames(state.activePage).filter((x) => x.id !== existing.id);
        const maxRight = pageFrames.reduce((m, x) => Math.max(m, x.x + x.width), 44);
        existing.page = state.activePage;
        existing.scratch = state.activePage === "scratch";
        existing.x = pageFrames.length ? maxRight + 56 : 110;
        existing.y = 96;
        state.selectedFrameId = existing.id;
        state.clipboard = null;
        renderAll();
        centerCameraOnFrame(existing.id, true);
        showToast(`Moved "${existing.title}" to ${getPageTitle(state.activePage)}`);
        return;
      }
    }

    // Copy / Paste creates an independent duplicate on the active page
    state.pasteCounter += 1;
    const src = clip.snapshot;
    const newId = `${src.id}-copy-${state.pasteCounter}`;
    const pageFrames = getPageFrames(state.activePage);
    const maxRight = pageFrames.reduce((m, x) => Math.max(m, x.x + x.width), 44);

    const newFrame = {
      ...src,
      id: newId,
      title: `${src.title} (copy ${state.pasteCounter})`,
      page: state.activePage,
      scratch: state.activePage === "scratch",
      x: pageFrames.length ? maxRight + 56 : 110,
      y: 96,
      components: src.components.map((c) => ({
        ...c,
        ref: c.ref.replace(src.id, newId)
      })),
      revisions: src.revisions.map((r) => ({ ...r }))
    };

    state.frames.push(newFrame);
    state.selectedFrameId = newFrame.id;
    renderAll();
    centerCameraOnFrame(newFrame.id, true);
    showToast(`Pasted "${newFrame.title}" on ${getPageTitle(state.activePage)}`);
  }

  function duplicateSelectedFrame() {
    copySelectedFrame("copy");
    pasteFrame();
  }

  function promoteScratchFrame(frameId, targetPage) {
    const f = getFrame(frameId);
    if (!f) return;
    const destFrames = getPageFrames(targetPage);
    const maxRight = destFrames.reduce((m, x) => Math.max(m, x.x + x.width), 44);
    f.page = targetPage;
    f.scratch = false;
    f.x = maxRight + 56;
    f.y = 96;
    state.activePage = targetPage;
    state.selectedFrameId = f.id;
    state.activity.unshift({
      id: `act-${Date.now()}`,
      agent: "Harish",
      action: "Promoted frame",
      targetFrameId: f.id,
      targetRev: f.activeRevision,
      detail: `Moved "${f.title}" from Scratch → ${getPageTitle(targetPage)}`,
      time: "Just now"
    });
    renderAll();
    centerCameraOnFrame(f.id, true);
    showToast(`Promoted "${f.title}" to ${getPageTitle(targetPage)}`);
  }

  /* ============ LIVE AGENT MILESTONE SIMULATION ============ */
  function simulateKiraMilestoneR5() {
    if (state.milestoneR5Published) {
      showToast("Kira's r5 milestone is already published");
      return;
    }
    const f = getFrame("selection-toolbar");
    if (!f) return;

    state.milestoneR5Published = true;
    f.revisions.unshift({ ...DATA.SIMULATED_MILESTONE_R5 });
    f.latestRevision = "r5";
    f.updatedBy = "Kira";
    f.updatedAt = "Just now";
    // CRITICAL INVARIANT: Do NOT change f.activeRevision (stays locked on r4),
    // do NOT move camera, do NOT change review.headRev, and do NOT touch review.draftText!

    state.activity.unshift({
      id: "act-r5",
      agent: "Kira",
      action: "Published r5",
      targetFrameId: "selection-toolbar",
      targetRev: "r5",
      detail: "Added ↵ keyboard hint inside Open screen pill",
      time: "Just now"
    });

    state.pendingMilestoneBanner = {
      frameId: "selection-toolbar",
      newRev: "r5",
      author: "Kira",
      label: "Kira published r5 on Selection toolbar — your camera, r4 lock & draft stayed untouched"
    };

    el.activityPopover.hidden = true;
    el.activityBtn.setAttribute("aria-expanded", "false");
    el.activityBtn.classList.add("has-new");
    el.activityPillText.textContent = "Kira · r5 ready · Just now";
    if (el.activityPillShort) el.activityPillShort.textContent = "Kira · r5";
    el.simulateMilestoneBtn.disabled = true;
    el.simulateMilestoneBtn.textContent = "r5 published";

    renderActivityList();
    renderMilestoneBanner();
    renderInspector();
    if (state.view === "review") {
      // Refresh revision selects without losing locked headRev or draft
      renderReviewHeaderAndControls();
    }
  }

  function renderMilestoneBanner() {
    const b = state.pendingMilestoneBanner;
    if (!b) {
      el.milestoneBanner.hidden = true;
      return;
    }
    el.milestoneMsg.textContent = b.label;
    el.milestoneBanner.hidden = false;
  }

  /* ============ RENDER TOPBAR & PAGES ============ */
  function renderTopbar() {
    el.pageTabs.innerHTML = "";
    el.mobilePageMenu.innerHTML = "";

    for (const p of DATA.PAGES) {
      const count = p.id === "pins" ? state.pins.length : getPageFrames(p.id).length;
      const isActive = state.activePage === p.id;

      // Desktop tab
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = `wb-page-tab ${isActive ? "is-active" : ""}`;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(isActive));
      tab.innerHTML = `<span>${escapeHtml(p.title)}</span><span class="wb-page-count">${count}</span>`;
      tab.addEventListener("click", () => switchPage(p.id));
      el.pageTabs.appendChild(tab);

      // Mobile menu item
      const mItem = document.createElement("button");
      mItem.type = "button";
      mItem.className = `wb-mobile-menu-item ${isActive ? "is-active" : ""}`;
      mItem.setAttribute("role", "menuitem");
      mItem.innerHTML = `<span>${escapeHtml(p.title)}</span><span class="wb-page-count">${count}</span>`;
      mItem.addEventListener("click", () => {
        el.mobilePageMenu.hidden = true;
        el.mobilePageBtn.setAttribute("aria-expanded", "false");
        switchPage(p.id);
      });
      el.mobilePageMenu.appendChild(mItem);
    }

    el.mobilePageLabel.textContent = getPageTitle(state.activePage);
    el.inspectorToggleBtn.setAttribute("aria-pressed", String(state.inspectorOpen));
    el.app.classList.toggle("is-inspector-collapsed", !state.inspectorOpen);
  }

  function renderActivityList() {
    el.activityList.innerHTML = "";
    for (const item of state.activity) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "wb-activity-item";
      btn.innerHTML = `
        <div class="wb-activity-item-top">
          <span class="wb-activity-agent">${escapeHtml(item.agent)} · ${escapeHtml(item.action)}</span>
          <span class="wb-activity-time">${escapeHtml(item.time)}</span>
        </div>
        <div class="wb-activity-detail">${escapeHtml(item.detail)}</div>
      `;
      btn.addEventListener("click", () => {
        el.activityPopover.hidden = true;
        el.activityBtn.setAttribute("aria-expanded", "false");
        const f = getFrame(item.targetFrameId);
        if (!f) return;
        if (item.pinnedRef) {
          openReviewSheet(f.id, "r3", "r4", false);
        } else {
          f.activeRevision = item.targetRev;
          centerCameraOnFrame(f.id, true);
        }
      });
      el.activityList.appendChild(btn);
    }
  }

  function switchPage(pageId) {
    state.activePage = pageId;
    if (pageId !== "pins") {
      const frames = getPageFrames(pageId);
      if (frames.length && !frames.some((f) => f.id === state.selectedFrameId)) {
        state.selectedFrameId = frames[0].id;
      }
    }
    renderAll();
    if (pageId !== "pins") {
      const cam = getActiveCamera();
      if (!cam.initialized) {
        fitCanvasToPage(false);
      } else {
        applyCameraTransform();
      }
    }
  }

  /* ============ RENDER CANVAS & ARTBOARDS ============ */
  function renderCanvas() {
    const isPins = state.activePage === "pins";
    el.pinsView.hidden = !isPins;
    el.canvasWorld.hidden = isPins;
    el.canvasHud.style.display = isPins ? "none" : "";

    if (isPins) {
      renderPinsDeck();
      return;
    }

    const frames = getPageFrames(state.activePage);
    el.canvasWorld.innerHTML = "";

    for (const f of frames) {
      const isSelected = f.id === state.selectedFrameId;
      const isCut = state.clipboard && state.clipboard.mode === "cut" && state.clipboard.frameId === f.id;
      const rev = getRevision(f, f.activeRevision);
      const frameNotes = state.notes.filter((n) => n.frameId === f.id);
      const hasPin = state.pins.some((p) => p.frameId === f.id);
      const hasNewerRev = f.latestRevision !== f.activeRevision;

      const wrap = document.createElement("div");
      wrap.className = `wb-artboard ${isSelected ? "is-selected" : ""} ${isCut ? "is-cut" : ""}`;
      wrap.dataset.frameId = f.id;
      wrap.style.left = `${f.x}px`;
      wrap.style.top = `${f.y}px`;
      wrap.style.width = `${f.width}px`;

      // Floating contextual Selection Toolbar when selected (matching our product story!)
      if (isSelected) {
        const barSlot = document.createElement("div");
        barSlot.className = "wb-artboard-bar-slot";
        const compareBase = f.revisions.length > 1 ? f.revisions[1].id : f.activeRevision;
        barSlot.innerHTML = `
          <div class="wb-floating-toolbar" role="toolbar" aria-label="Selected screen actions">
            <button type="button" class="wb-ft-btn is-primary" data-ft-action="open" title="Open focused review (Enter)">
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M5.5 2.5H11.5V8.5M11.5 2.5L5 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span>Open screen</span>
            </button>
            <span class="wb-ft-div" aria-hidden="true"></span>
            <button type="button" class="wb-ft-btn" data-ft-action="copy-ref" title="Copy stable component reference">
              <svg width="12.5" height="12.5" viewBox="0 0 14 14" fill="none"><rect x="4.5" y="4.5" width="7" height="7" rx="1.4" stroke="currentColor" stroke-width="1.35"/><path d="M9.5 4.5V3.4C9.5 2.6 8.9 2 8.1 2H3.4C2.6 2 2 2.6 2 3.4V8.1C2 8.9 2.6 9.5 3.4 9.5H4.5" stroke="currentColor" stroke-width="1.35"/></svg>
              <span>Copy</span>
            </button>
            <button type="button" class="wb-ft-btn" data-ft-action="feedback" title="Leave anchored feedback note">
              <svg width="12.5" height="12.5" viewBox="0 0 14 14" fill="none"><path d="M2.5 3.5C2.5 2.95 2.95 2.5 3.5 2.5H10.5C11.05 2.5 11.5 2.95 11.5 3.5V8.2C11.5 8.75 11.05 9.2 10.5 9.2H5.6L2.5 11.6V3.5Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>
              <span>Feedback</span>
            </button>
            ${f.revisions.length > 1 ? `
            <span class="wb-ft-div" aria-hidden="true"></span>
            <button type="button" class="wb-ft-btn" data-ft-action="compare" title="Compare ${compareBase} → ${f.activeRevision} (C)">
              <span>Compare ${compareBase}→${f.activeRevision}</span>
            </button>` : ""}
          </div>
        `;
        barSlot.addEventListener("pointerdown", (e) => e.stopPropagation());
        barSlot.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-ft-action]");
          if (!btn) return;
          e.stopPropagation();
          const act = btn.dataset.ftAction;
          if (act === "open") {
            const base = f.id === "selection-toolbar" ? "r3" : (f.revisions[1] ? f.revisions[1].id : f.activeRevision);
            openReviewSheet(f.id, base, f.activeRevision, false);
          } else if (act === "compare") {
            const base = f.id === "selection-toolbar" ? "r3" : (f.revisions[1] ? f.revisions[1].id : f.activeRevision);
            openReviewSheet(f.id, base, f.activeRevision, false);
          } else if (act === "copy-ref") {
            const primaryComp = f.components[0];
            const ref = primaryComp ? `${primaryComp.ref}@${f.activeRevision}` : `${f.id}/index.html@${f.activeRevision}`;
            copyTextSafely(ref, "Stable ref");
          } else if (act === "feedback") {
            const base = f.id === "selection-toolbar" ? "r3" : (f.revisions[1] ? f.revisions[1].id : f.activeRevision);
            openReviewSheet(f.id, base, f.activeRevision, false, { startAnnotating: true });
          }
        });
        wrap.appendChild(barSlot);
      }

      // Artboard header (drag handle)
      const head = document.createElement("div");
      head.className = "wb-artboard-head";
      head.innerHTML = `
        <div class="wb-artboard-title-group">
          <span class="wb-artboard-title">${escapeHtml(f.title)}</span>
          <span class="wb-rev-chip">${escapeHtml(f.activeRevision)}</span>
          ${hasPin ? '<span class="wb-rev-chip is-pinned">Pinned r3↔r4</span>' : ""}
          ${frameNotes.length > 0 ? `<span class="wb-rev-chip is-note-chip">${frameNotes.length} note${frameNotes.length > 1 ? "s" : ""}</span>` : ""}
          ${f.scratch ? '<span class="wb-rev-chip is-scratch">Scratch</span>' : ""}
          ${hasNewerRev ? `<span class="wb-rev-chip is-scratch">${escapeHtml(f.latestRevision)} available</span>` : ""}
        </div>
        <div class="wb-artboard-meta">
          <span>${escapeHtml(f.updatedBy)} · ${escapeHtml(f.updatedAt)}</span>
        </div>
      `;
      head.addEventListener("pointerdown", (e) => startArtboardDrag(e, f));
      wrap.appendChild(head);

      // Artboard card surface
      const card = document.createElement("div");
      card.className = "wb-artboard-card";
      card.style.height = `${f.height}px`;
      card.innerHTML = rev.render();

      card.addEventListener("pointerdown", (e) => {
        if (state.tool === "pan" || e.button === 1) return;
        e.stopPropagation();
        if (state.selectedFrameId !== f.id) {
          state.selectedFrameId = f.id;
          renderAll();
        }
        startArtboardDrag(e, f, true);
      });

      card.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        const base = f.id === "selection-toolbar" ? "r3" : (f.revisions[1] ? f.revisions[1].id : f.activeRevision);
        openReviewSheet(f.id, base, f.activeRevision, false);
      });

      wrap.appendChild(card);
      el.canvasWorld.appendChild(wrap);
    }

    applyCameraTransform();
  }

  /* ============ RENDER PINNED COMPARISONS DECK ============ */
  function renderPinsDeck() {
    el.pinsView.innerHTML = "";
    const shell = document.createElement("div");
    shell.className = "wb-pins-shell";
    shell.innerHTML = `
      <div class="wb-pins-header">
        <h2>Pinned comparisons</h2>
        <p>Immutable revision pairs locked to exact snapshots so reviews stay grounded even as agents publish newer revisions.</p>
      </div>
    `;

    for (const pin of state.pins) {
      const f = getFrame(pin.frameId);
      if (!f) continue;
      const baseR = getRevision(f, pin.baseRev);
      const headR = getRevision(f, pin.headRev);

      const card = document.createElement("article");
      card.className = "wb-pin-card";
      card.innerHTML = `
        <div class="wb-pin-card-head">
          <div>
            <div class="wb-pin-card-title">${escapeHtml(pin.title)}</div>
            <div class="wb-pin-card-sub">${escapeHtml(f.title)} · ${escapeHtml(pin.baseRev)} → ${escapeHtml(pin.headRev)} · Pinned by ${escapeHtml(pin.author)} (${escapeHtml(pin.createdAt)})</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="wb-btn wb-btn-subtle wb-btn-sm" data-pin-locate>Locate on canvas</button>
            <button type="button" class="wb-btn wb-btn-primary wb-btn-sm" data-pin-open>Open comparison</button>
          </div>
        </div>
        <div class="wb-pin-pair-preview">
          <div class="wb-pin-side">
            <div class="wb-pin-side-label"><span class="wb-rev-chip">${escapeHtml(pin.baseRev)}</span><span>Before · ${escapeHtml(baseR.label)}</span></div>
            <div class="wb-pin-side-frame">${baseR.render()}</div>
          </div>
          <div class="wb-pin-side">
            <div class="wb-pin-side-label"><span class="wb-rev-chip">${escapeHtml(pin.headRev)}</span><span>After · ${escapeHtml(headR.label)}</span></div>
            <div class="wb-pin-side-frame">${headR.render()}</div>
          </div>
        </div>
      `;
      card.querySelector("[data-pin-open]").addEventListener("click", () => {
        openReviewSheet(f.id, pin.baseRev, pin.headRev, false);
      });
      card.querySelector("[data-pin-locate]").addEventListener("click", () => {
        centerCameraOnFrame(f.id, true);
      });
      shell.appendChild(card);
    }

    el.pinsView.appendChild(shell);
  }

  /* ============ RENDER INSPECTOR DRAWER ============ */
  function renderInspector() {
    const f = getFrame(state.selectedFrameId);
    if (!f) {
      el.inspectorContent.innerHTML = `
        <div class="wb-insp-head">
          <div class="wb-insp-kicker">Canvas overview</div>
          <h2 class="wb-insp-title">${escapeHtml(getPageTitle(state.activePage))}</h2>
          <p style="margin:0;color:var(--ink-secondary);font-size:12.5px;">Select any screen to inspect revisions, copy stable component references, or compare before and after.</p>
        </div>
      `;
      return;
    }

    const activeRev = getRevision(f, f.activeRevision);
    const prevRev = f.revisions.find((r) => r.id !== f.activeRevision) || activeRev;
    const framePins = state.pins.filter((p) => p.frameId === f.id);
    const frameNotes = state.notes.filter((n) => n.frameId === f.id);

    const compareBase = f.id === "selection-toolbar" ? "r3" : prevRev.id;

    el.inspectorContent.innerHTML = `
      <div class="wb-insp-head">
        <div class="wb-insp-title-row">
          <div>
            <div class="wb-insp-kicker">${escapeHtml(getPageTitle(f.page))} · Locked on ${escapeHtml(f.activeRevision)}</div>
            <h2 class="wb-insp-title">${escapeHtml(f.title)}</h2>
          </div>
          <span class="wb-rev-chip">${escapeHtml(f.activeRevision)}</span>
        </div>

        <div class="wb-insp-primary-actions">
          <button type="button" class="wb-btn wb-btn-primary wb-btn-sm" id="inspOpenScreenBtn">Open screen</button>
          <button type="button" class="wb-btn wb-btn-subtle wb-btn-sm" id="inspCompareBtn">Compare ${escapeHtml(compareBase)}→${escapeHtml(f.activeRevision)}</button>
        </div>

        <div class="wb-insp-secondary-actions">
          <button type="button" class="wb-btn wb-btn-ghost wb-btn-xs" id="inspCutBtn">Cut</button>
          <button type="button" class="wb-btn wb-btn-ghost wb-btn-xs" id="inspCopyBtn">Copy</button>
          <button type="button" class="wb-btn wb-btn-ghost wb-btn-xs" id="inspDupBtn">Duplicate</button>
          ${f.scratch ? `<button type="button" class="wb-btn wb-btn-subtle wb-btn-xs" id="inspPromoteBtn" style="margin-left:auto;color:var(--emerald);border-color:rgba(21,128,61,0.3);">Promote → Patterns</button>` : ""}
        </div>
      </div>

      ${framePins.length ? `
      <div class="wb-insp-section">
        <div class="wb-insp-section-head">
          <span class="wb-insp-section-title">Pinned comparison</span>
        </div>
        ${framePins.map((p) => `
          <div class="wb-pin-mini-card">
            <div>
              <div class="wb-pin-mini-title">${escapeHtml(p.baseRev)} → ${escapeHtml(p.headRev)} locked pair</div>
              <div class="wb-pin-mini-sub">By ${escapeHtml(p.author)} · ${escapeHtml(p.createdAt)}</div>
            </div>
            <button type="button" class="wb-btn wb-btn-subtle wb-btn-xs" data-open-pin="${escapeHtml(p.id)}">Review</button>
          </div>
        `).join("")}
      </div>` : ""}

      <div class="wb-insp-section">
        <div class="wb-insp-section-head">
          <span class="wb-insp-section-title">Revisions (${f.revisions.length})</span>
          <span style="font-size:11px;color:var(--ink-tertiary);">[ / ] to step</span>
        </div>
        <div class="wb-rev-list">
          ${f.revisions.map((r) => `
            <div class="wb-rev-row ${r.id === f.activeRevision ? "is-active" : ""}" data-select-rev="${escapeHtml(r.id)}" role="button" tabindex="0">
              <div class="wb-rev-row-top">
                <div class="wb-rev-row-left">
                  <span class="wb-rev-chip">${escapeHtml(r.id)}</span>
                  <span class="wb-rev-row-label">${escapeHtml(r.label)}</span>
                </div>
                <span class="wb-rev-row-meta">${escapeHtml(r.author)} · ${escapeHtml(r.timestamp)}</span>
              </div>
              <div class="wb-rev-row-summary">${escapeHtml(r.summary)}</div>
              ${r.id !== f.activeRevision ? `
              <div class="wb-rev-row-actions">
                <button type="button" class="wb-btn wb-btn-ghost wb-btn-xs" data-cmp-against="${escapeHtml(r.id)}">Compare with ${escapeHtml(f.activeRevision)}</button>
              </div>` : ""}
            </div>
          `).join("")}
        </div>
      </div>

      <div class="wb-insp-section">
        <div class="wb-insp-section-head">
          <span class="wb-insp-section-title">Stable component refs</span>
        </div>
        <div class="wb-comp-list">
          ${f.components.map((c) => {
            const fullRef = `${c.ref}@${f.activeRevision}`;
            const changed = c.changedIn === f.activeRevision;
            return `
              <div class="wb-comp-item ${changed ? "is-changed" : ""}">
                <div class="wb-comp-info">
                  <div class="wb-comp-name">
                    <span>${escapeHtml(c.label)}</span>
                    ${changed ? `<span class="wb-changed-tag">changed ${escapeHtml(f.activeRevision)}</span>` : ""}
                  </div>
                  <div class="wb-comp-code">${escapeHtml(fullRef)}</div>
                </div>
                <button type="button" class="wb-btn wb-btn-subtle wb-btn-xs" data-copy-comp-ref="${escapeHtml(fullRef)}">Copy ref</button>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="wb-insp-section">
        <div class="wb-insp-section-head">
          <span class="wb-insp-section-title">Feedback notes (${frameNotes.length})</span>
          <button type="button" class="wb-btn wb-btn-ghost wb-btn-xs" id="inspAddNoteBtn">+ Add note</button>
        </div>
        <div class="wb-note-list">
          ${frameNotes.length ? frameNotes.map((n, idx) => `
            <div class="wb-note-card">
              <div class="wb-note-head">
                <div class="wb-note-author-row">
                  <span class="wb-note-pin-num">${idx + 1}</span>
                  <span class="wb-note-author">${escapeHtml(n.author)}</span>
                </div>
                <span class="wb-note-meta">${escapeHtml(n.revision)} · ${escapeHtml(n.timestamp)}</span>
              </div>
              <p class="wb-note-body">${escapeHtml(n.body)}</p>
              <div class="wb-note-ref">${escapeHtml(n.componentRef || `${f.id}@${n.revision}`)}</div>
            </div>
          `).join("") : `<div style="font-size:12px;color:var(--ink-tertiary);">No anchored notes on this screen yet.</div>`}
        </div>
      </div>
    `;

    // Wire inspector events
    $("inspOpenScreenBtn")?.addEventListener("click", () => openReviewSheet(f.id, compareBase, f.activeRevision, false));
    $("inspCompareBtn")?.addEventListener("click", () => openReviewSheet(f.id, compareBase, f.activeRevision, false));
    $("inspCutBtn")?.addEventListener("click", () => copySelectedFrame("cut"));
    $("inspCopyBtn")?.addEventListener("click", () => copySelectedFrame("copy"));
    $("inspDupBtn")?.addEventListener("click", () => duplicateSelectedFrame());
    $("inspPromoteBtn")?.addEventListener("click", () => promoteScratchFrame(f.id, "patterns"));
    $("inspAddNoteBtn")?.addEventListener("click", () => openReviewSheet(f.id, compareBase, f.activeRevision, false, { startAnnotating: true }));

    el.inspectorContent.querySelectorAll("[data-open-pin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pin = state.pins.find((p) => p.id === btn.dataset.openPin);
        if (pin) openReviewSheet(pin.frameId, pin.baseRev, pin.headRev, false);
      });
    });

    el.inspectorContent.querySelectorAll("[data-select-rev]").forEach((row) => {
      const activate = () => {
        f.activeRevision = row.dataset.selectRev;
        renderCanvas();
        renderInspector();
      };
      row.addEventListener("click", (e) => {
        if (e.target.closest("[data-cmp-against]")) return;
        activate();
      });
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activate();
        }
      });
    });

    el.inspectorContent.querySelectorAll("[data-cmp-against]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openReviewSheet(f.id, btn.dataset.cmpAgainst, f.activeRevision, false);
      });
    });

    el.inspectorContent.querySelectorAll("[data-copy-comp-ref]").forEach((btn) => {
      btn.addEventListener("click", () => {
        copyTextSafely(btn.dataset.copyCompRef, "Component ref");
      });
    });
  }

  function renderHudAndClipboard() {
    el.toolSelectBtn.classList.toggle("is-active", state.tool === "select");
    el.toolSelectBtn.setAttribute("aria-pressed", String(state.tool === "select"));
    el.toolPanBtn.classList.toggle("is-active", state.tool === "pan");
    el.toolPanBtn.setAttribute("aria-pressed", String(state.tool === "pan"));
    el.app.dataset.tool = state.tool;

    const hasSel = Boolean(getFrame(state.selectedFrameId)) && state.activePage !== "pins";
    el.hudCutBtn.disabled = !hasSel;
    el.hudCopyBtn.disabled = !hasSel;
    el.hudPasteBtn.disabled = !state.clipboard;

    if (state.clipboard && state.activePage !== "pins") {
      el.clipboardIndicator.hidden = false;
      el.clipboardIndicatorText.textContent =
        state.clipboard.mode === "cut"
          ? `Cut: ${state.clipboard.snapshot.title}`
          : `Copied: ${state.clipboard.snapshot.title}`;
    } else {
      el.clipboardIndicator.hidden = true;
    }

    // Mobile quick-action dock sync
    const pageFrames = getPageFrames(state.activePage);
    const sel = getFrame(state.selectedFrameId) || pageFrames[0];
    if (state.activePage === "pins" || !sel) {
      el.mobileDock.hidden = true;
    } else {
      el.mobileDock.hidden = false;
      const idx = Math.max(0, pageFrames.findIndex((x) => x.id === sel.id));
      el.mobileDockTitle.textContent = sel.title;
      el.mobileDockRev.textContent = sel.activeRevision;
      el.mobileDockCounter.textContent = `${idx + 1} / ${pageFrames.length}`;
      el.mobilePrevFrameBtn.disabled = pageFrames.length <= 1;
      el.mobileNextFrameBtn.disabled = pageFrames.length <= 1;
      const compareBase = sel.id === "selection-toolbar" ? "r3" : (sel.revisions[1] ? sel.revisions[1].id : sel.activeRevision);
      el.mobileCompareBtn.textContent = sel.revisions.length > 1 ? `${compareBase}↔${sel.activeRevision}` : sel.activeRevision;
    }
  }

  /* ============ FOCUSED REVIEW & COMPARE SHEET ============ */
  function openReviewSheet(frameId, baseRev, headRev, fromChatLink = false, opts = {}) {
    const f = getFrame(frameId);
    if (!f) return;

    // Save exact canvas camera & selection before entering focused review
    if (state.view !== "review") {
      const cam = getActiveCamera();
      state.savedCanvasSnapshot = {
        page: state.activePage,
        selectedFrameId: state.selectedFrameId,
        camera: { x: cam.x, y: cam.y, zoom: cam.zoom }
      };
    }

    state.arrivedFromChatLink = fromChatLink;
    state.view = "review";
    state.review.frameId = f.id;
    state.review.baseRev = baseRev || (f.revisions[1] ? f.revisions[1].id : f.activeRevision);
    state.review.headRev = headRev || f.activeRevision;
    // On 390px phone, default to crisp single-frame After view with instant r4/r3 toggle
    state.review.layoutMode = IS_MOBILE_QUERY() ? "after" : (state.review.baseRev === state.review.headRev ? "after" : "split");
    state.review.annotating = Boolean(opts.startAnnotating);
    state.review.pickingComponent = false;
    state.review.focusedComponentId = getRevision(f, state.review.headRev)?.changedComponent || f.components[0]?.id || null;
    if (opts.startAnnotating && !state.review.draftAnchor) {
      state.review.draftAnchor = {
        x: 34,
        y: 34,
        rev: state.review.headRev,
        componentRef: `${f.id}/index.html#${state.review.focusedComponentId || "selection-bar"}@${state.review.headRev}`
      };
    }

    el.app.dataset.view = "review";
    el.reviewSheet.hidden = false;
    renderReviewSheet();

    if (opts.startAnnotating) {
      setTimeout(() => {
        const ta = el.reviewRailBody.querySelector(".wb-note-textarea");
        if (ta) ta.focus();
      }, 60);
    }
  }

  function closeReviewSheet() {
    state.view = "canvas";
    el.app.dataset.view = "canvas";
    el.reviewSheet.hidden = true;
    state.review.annotating = false;
    state.review.pickingComponent = false;

    if (state.arrivedFromChatLink) {
      // Transition cleanly from focused chat link into full workspace with frame centered
      state.arrivedFromChatLink = false;
      const f = getFrame(state.review.frameId);
      if (f) {
        state.activePage = f.page;
        state.selectedFrameId = f.id;
        renderAll();
        centerCameraOnFrame(f.id, true);
        return;
      }
    }

    // Restore exact prior canvas camera, page, and selection
    if (state.savedCanvasSnapshot) {
      const snap = state.savedCanvasSnapshot;
      state.activePage = snap.page;
      state.selectedFrameId = snap.selectedFrameId;
      state.cameras[snap.page] = { ...snap.camera, initialized: true };
      renderAll();
      applyCameraTransform();
    } else {
      renderAll();
    }
  }

  function renderReviewHeaderAndControls() {
    const f = getFrame(state.review.frameId);
    if (!f) return;

    const pin = findPin(f.id, state.review.baseRev, state.review.headRev);
    const headObj = getRevision(f, state.review.headRev);

    el.reviewBackLabel.textContent = state.arrivedFromChatLink ? `Workspace (${getPageTitle(f.page)})` : "Canvas";
    el.reviewEyebrow.textContent = state.arrivedFromChatLink
      ? `Chat handoff · ${getPageTitle(f.page)} · ${pin ? "Pinned pair" : "Focused revision"}`
      : `${getPageTitle(f.page)} · ${pin ? "Pinned comparison" : "Revision inspection"}`;
    el.reviewTitle.textContent = f.title;

    // Populate revision selectors
    const revOptions = f.revisions
      .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.id)} (${escapeHtml(r.author)})</option>`)
      .join("");
    el.baseRevSelect.innerHTML = revOptions;
    el.headRevSelect.innerHTML = revOptions;
    el.baseRevSelect.value = state.review.baseRev;
    el.headRevSelect.value = state.review.headRev;

    // Update mode tabs labels & active state
    el.reviewModeTabs.querySelectorAll(".wb-seg-btn").forEach((btn) => {
      const m = btn.dataset.mode;
      if (m === "after") btn.textContent = `${state.review.headRev} After`;
      if (m === "before") btn.textContent = `${state.review.baseRev} Before`;
      const active = m === state.review.layoutMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    el.reviewPinBtn.setAttribute("aria-pressed", String(Boolean(pin)));
    el.reviewPinLabel.textContent = pin ? "Pinned" : "Pin pair";
    el.reviewAddNoteBtn.setAttribute("aria-pressed", String(state.review.annotating));
    el.reviewPickCompBtn.setAttribute("aria-pressed", String(state.review.pickingComponent));

    // Focused summary strip
    const summaryText = headObj ? headObj.summary : "";
    el.reviewSummaryCopy.innerHTML = `
      <span class="wb-summary-badge">${escapeHtml(state.review.baseRev)} → ${escapeHtml(state.review.headRev)}</span>
      <span><strong>${escapeHtml(headObj.author)}:</strong> ${escapeHtml(summaryText)}</span>
    `;
    const newerNotice = f.latestRevision !== state.review.headRev
      ? `<button type="button" class="wb-btn wb-btn-xs wb-btn-subtle" id="reviewJumpLatestBtn" style="color:var(--amber);border-color:rgba(217,119,6,0.35);">${escapeHtml(f.latestRevision)} published · Switch</button>`
      : `<span>Endpoints locked · ${escapeHtml(headObj.timestamp)}</span>`;
    el.reviewSummaryMeta.innerHTML = newerNotice;

    $("reviewJumpLatestBtn")?.addEventListener("click", () => {
      state.review.headRev = f.latestRevision;
      renderReviewSheet();
    });
  }

  function renderReviewStage() {
    const f = getFrame(state.review.frameId);
    if (!f) return;
    const baseObj = getRevision(f, state.review.baseRev);
    const headObj = getRevision(f, state.review.headRev);

    const panes = [];
    if (state.review.layoutMode === "split") {
      panes.push({ side: "before", rev: baseObj, tag: `Before · ${baseObj.id}` });
      panes.push({ side: "after", rev: headObj, tag: `After · ${headObj.id}`, isHead: true });
    } else if (state.review.layoutMode === "before") {
      panes.push({ side: "before", rev: baseObj, tag: `Before · ${baseObj.id}` });
    } else {
      panes.push({ side: "after", rev: headObj, tag: `After · ${headObj.id}`, isHead: true });
    }

    el.reviewStage.innerHTML = "";
    const grid = document.createElement("div");
    grid.className = `wb-compare-grid ${panes.length === 1 ? "is-single" : ""}`;

    const frameNotes = state.notes.filter((n) => n.frameId === f.id);

    for (const p of panes) {
      const paneEl = document.createElement("div");
      paneEl.className = "wb-review-pane";

      const head = document.createElement("div");
      head.className = "wb-review-pane-head";
      head.innerHTML = `
        <div class="wb-pane-title-row">
          <span class="wb-pane-side-tag ${p.isHead ? "is-head" : ""}">${escapeHtml(p.tag)}</span>
          <span>${escapeHtml(p.rev.label)}</span>
        </div>
        <span class="wb-pane-meta">${escapeHtml(p.rev.author)} · ${escapeHtml(p.rev.timestamp)}</span>
      `;
      paneEl.appendChild(head);

      const frameWrap = document.createElement("div");
      frameWrap.className = `wb-review-frame-wrap ${state.review.annotating ? "is-annotating" : ""} ${state.review.pickingComponent ? "is-picking" : ""}`;
      frameWrap.innerHTML = p.rev.render();

      // Highlight focused changed component
      if (state.review.focusedComponentId) {
        const target = frameWrap.querySelector(`[data-specimen-comp="${state.review.focusedComponentId}"]`);
        if (target) target.classList.add("is-comp-focused");
      }

      // Render existing note pins for this revision
      frameNotes.forEach((n, idx) => {
        if (n.revision !== p.rev.id) return;
        const pinBtn = document.createElement("button");
        pinBtn.type = "button";
        pinBtn.className = `wb-anchor-pin ${state.review.highlightedNoteId === n.id ? "is-active" : ""}`;
        pinBtn.style.left = `${n.x}%`;
        pinBtn.style.top = `${n.y}%`;
        pinBtn.textContent = String(idx + 1);
        pinBtn.title = `${n.author}: ${n.body}`;
        pinBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          state.review.highlightedNoteId = n.id;
          state.review.railTab = "notes";
          renderReviewSheet();
        });
        frameWrap.appendChild(pinBtn);
      });

      // Render draft pin if active on this revision
      if (state.review.draftAnchor && state.review.draftAnchor.rev === p.rev.id) {
        const draftPin = document.createElement("div");
        draftPin.className = "wb-anchor-pin is-draft";
        draftPin.style.left = `${state.review.draftAnchor.x}%`;
        draftPin.style.top = `${state.review.draftAnchor.y}%`;
        draftPin.textContent = "+";
        frameWrap.appendChild(draftPin);
      }

      // Click handler for component picking or note pin placement
      frameWrap.addEventListener("click", (e) => {
        if (state.review.pickingComponent) {
          const compEl = e.target.closest("[data-specimen-comp]");
          if (compEl) {
            e.stopPropagation();
            const compId = compEl.dataset.specimenComp;
            const compLabel = compEl.dataset.compLabel || compId;
            state.review.focusedComponentId = compId;
            state.review.pickingComponent = false;
            const ref = `${f.id}/index.html#${compId}@${p.rev.id}`;
            copyTextSafely(ref, `${compLabel} ref`);
            renderReviewSheet();
          }
          return;
        }

        if (state.review.annotating) {
          const rect = frameWrap.getBoundingClientRect();
          const x = Math.max(6, Math.min(94, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
          const y = Math.max(8, Math.min(92, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
          const compEl = e.target.closest("[data-specimen-comp]");
          const compId = compEl ? compEl.dataset.specimenComp : null;
          state.review.draftAnchor = {
            x,
            y,
            rev: p.rev.id,
            componentRef: compId ? `${f.id}/index.html#${compId}@${p.rev.id}` : `${f.id}/index.html@${p.rev.id}`
          };
          state.review.railTab = "notes";
          renderReviewSheet();
          setTimeout(() => {
            const ta = el.reviewRailBody.querySelector(".wb-note-textarea");
            if (ta) ta.focus();
          }, 40);
        }
      });

      paneEl.appendChild(frameWrap);
      grid.appendChild(paneEl);
    }

    el.reviewStage.appendChild(grid);
  }

  function renderReviewRail() {
    const f = getFrame(state.review.frameId);
    if (!f) return;
    const frameNotes = state.notes.filter((n) => n.frameId === f.id);
    el.reviewNotesCount.textContent = String(frameNotes.length);

    el.reviewRail.querySelectorAll(".wb-rail-tab").forEach((tab) => {
      const active = tab.dataset.rail === state.review.railTab;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    if (state.review.railTab === "components") {
      el.reviewRailBody.innerHTML = `
        <p style="margin:0;font-size:12px;color:var(--ink-secondary);">Click a component to highlight it across revisions or copy its stable reference into chat.</p>
        <div class="wb-comp-list">
          ${f.components.map((c) => {
            const ref = `${c.ref}@${state.review.headRev}`;
            const isChanged = c.changedIn === state.review.headRev;
            const isFocused = state.review.focusedComponentId === c.id;
            return `
              <div class="wb-comp-item ${isChanged ? "is-changed" : ""}" style="${isFocused ? "border-color:var(--accent);" : ""}">
                <div class="wb-comp-info" data-focus-comp="${escapeHtml(c.id)}" style="cursor:pointer;">
                  <div class="wb-comp-name">
                    <span>${escapeHtml(c.label)}</span>
                    ${isChanged ? `<span class="wb-changed-tag">changed</span>` : ""}
                  </div>
                  <div class="wb-comp-code">${escapeHtml(ref)}</div>
                </div>
                <button type="button" class="wb-btn wb-btn-subtle wb-btn-xs" data-rail-copy-ref="${escapeHtml(ref)}">Copy</button>
              </div>
            `;
          }).join("")}
        </div>
      `;

      el.reviewRailBody.querySelectorAll("[data-focus-comp]").forEach((node) => {
        node.addEventListener("click", () => {
          state.review.focusedComponentId = node.dataset.focusComp;
          renderReviewStage();
          renderReviewRail();
        });
      });
      el.reviewRailBody.querySelectorAll("[data-rail-copy-ref]").forEach((btn) => {
        btn.addEventListener("click", () => copyTextSafely(btn.dataset.railCopyRef, "Stable ref"));
      });
      return;
    }

    // Notes rail tab
    const anchor = state.review.draftAnchor;
    const composerHtml = state.review.annotating || anchor || state.review.draftText
      ? `
        <div class="wb-note-composer" id="reviewNoteComposer">
          <div class="wb-note-composer-head">
            <span>${anchor ? `Anchored on ${escapeHtml(anchor.rev)} (${anchor.x}%, ${anchor.y}%)` : `New note on ${escapeHtml(state.review.headRev)}`}</span>
            <button type="button" class="wb-btn wb-btn-ghost wb-btn-xs" id="cancelNoteBtn">Cancel</button>
          </div>
          <textarea class="wb-note-textarea" id="reviewNoteInput" placeholder="Write a concise, actionable note…">${escapeHtml(state.review.draftText)}</textarea>
          <div class="wb-note-composer-foot">
            <span class="wb-note-hint">⌘↵ to post · click screen to move pin</span>
            <button type="button" class="wb-btn wb-btn-primary wb-btn-xs" id="postNoteBtn">Post note</button>
          </div>
        </div>
      `
      : `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 10px;border-radius:10px;background:var(--bg-surface-subtle);border:1px solid var(--border-hairline);">
          <span style="font-size:12px;color:var(--ink-secondary);">Click <strong>Add note</strong> or drop a pin on ${escapeHtml(state.review.headRev)}.</span>
          <button type="button" class="wb-btn wb-btn-subtle wb-btn-xs" id="quickAddNoteBtn">Drop pin</button>
        </div>
      `;

    el.reviewRailBody.innerHTML = `
      ${composerHtml}
      <div class="wb-note-list">
        ${frameNotes.map((n, idx) => `
          <div class="wb-note-card ${state.review.highlightedNoteId === n.id ? "is-highlighted" : ""}" data-note-id="${escapeHtml(n.id)}">
            <div class="wb-note-head">
              <div class="wb-note-author-row">
                <span class="wb-note-pin-num">${idx + 1}</span>
                <span class="wb-note-author">${escapeHtml(n.author)}</span>
              </div>
              <span class="wb-note-meta">${escapeHtml(n.revision)} · ${escapeHtml(n.viewport)}</span>
            </div>
            <p class="wb-note-body">${escapeHtml(n.body)}</p>
            <div class="wb-note-ref">${escapeHtml(n.componentRef || `${f.id}@${n.revision}`)}</div>
          </div>
        `).join("")}
      </div>
    `;

    $("quickAddNoteBtn")?.addEventListener("click", () => {
      state.review.annotating = true;
      state.review.draftAnchor = {
        x: 42,
        y: 35,
        rev: state.review.headRev,
        componentRef: `${f.id}/index.html#${state.review.focusedComponentId || "selection-bar"}@${state.review.headRev}`
      };
      renderReviewSheet();
      setTimeout(() => $("reviewNoteInput")?.focus(), 40);
    });

    const input = $("reviewNoteInput");
    if (input) {
      input.addEventListener("input", () => {
        state.review.draftText = input.value;
      });
      input.addEventListener("keydown", (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          submitDraftNote();
        }
      });
    }

    $("postNoteBtn")?.addEventListener("click", submitDraftNote);
    $("cancelNoteBtn")?.addEventListener("click", () => {
      state.review.annotating = false;
      state.review.draftAnchor = null;
      state.review.draftText = "";
      renderReviewSheet();
    });

    el.reviewRailBody.querySelectorAll("[data-note-id]").forEach((card) => {
      card.addEventListener("click", () => {
        state.review.highlightedNoteId = card.dataset.noteId;
        renderReviewStage();
        renderReviewRail();
      });
    });
  }

  function submitDraftNote() {
    const f = getFrame(state.review.frameId);
    const body = state.review.draftText.trim();
    if (!f || !body) {
      showToast("Write a short note before posting");
      return;
    }
    const anchor = state.review.draftAnchor || {
      x: 48,
      y: 36,
      rev: state.review.headRev,
      componentRef: `${f.id}/index.html#${state.review.focusedComponentId || "selection-bar"}@${state.review.headRev}`
    };

    const note = {
      id: `note-${Date.now()}`,
      frameId: f.id,
      revision: anchor.rev,
      componentRef: anchor.componentRef,
      x: anchor.x,
      y: anchor.y,
      author: "Harish",
      timestamp: "Just now",
      viewport: `${window.innerWidth}×${window.innerHeight}`,
      body,
      resolved: false
    };

    state.notes.push(note);
    state.review.highlightedNoteId = note.id;
    state.review.annotating = false;
    state.review.draftAnchor = null;
    state.review.draftText = "";

    renderReviewSheet();
    renderCanvas();
    renderInspector();
    showToast(`Anchored note saved on ${f.title} (${note.revision})`);
  }

  function renderReviewSheet() {
    renderReviewHeaderAndControls();
    renderReviewStage();
    renderReviewRail();
  }

  /* ============ LOCATE PALETTE (⌘K / /) ============ */
  function getLocateItems(query) {
    const q = query.trim().toLowerCase();
    const items = [];

    for (const p of state.pins) {
      const f = getFrame(p.frameId);
      items.push({
        type: "pin",
        title: `Pinned: ${f ? f.title : p.frameId} (${p.baseRev} ↔ ${p.headRev})`,
        sub: p.title,
        badge: "Pin",
        action: () => openReviewSheet(p.frameId, p.baseRev, p.headRev, false)
      });
    }

    for (const f of state.frames) {
      items.push({
        type: "frame",
        title: f.title,
        sub: `${getPageTitle(f.page)} · ${f.activeRevision} · Updated by ${f.updatedBy}`,
        badge: f.activeRevision,
        action: () => {
          if (state.view === "review") closeReviewSheet();
          centerCameraOnFrame(f.id, true);
        }
      });
    }

    for (const p of DATA.PAGES) {
      items.push({
        type: "page",
        title: `Page: ${p.title}`,
        sub: "Switch document page",
        badge: "Page",
        action: () => {
          if (state.view === "review") closeReviewSheet();
          switchPage(p.id);
        }
      });
    }

    if (!q) return items;
    return items.filter(
      (i) => i.title.toLowerCase().includes(q) || i.sub.toLowerCase().includes(q)
    );
  }

  function openLocatePalette() {
    state.paletteOpen = true;
    state.paletteQuery = "";
    state.paletteIndex = 0;
    el.locatePalette.hidden = false;
    el.locateInput.value = "";
    renderLocateResults();
    setTimeout(() => el.locateInput.focus(), 20);
  }

  function closeLocatePalette() {
    state.paletteOpen = false;
    el.locatePalette.hidden = true;
  }

  function renderLocateResults() {
    const items = getLocateItems(state.paletteQuery);
    state.paletteIndex = Math.max(0, Math.min(state.paletteIndex, Math.max(0, items.length - 1)));
    el.locateResults.innerHTML = "";

    if (!items.length) {
      el.locateResults.innerHTML = `<div style="padding:18px;text-align:center;color:var(--ink-tertiary);font-size:12.5px;">No matching screen, page, or pin.</div>`;
      return;
    }

    items.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `wb-palette-item ${idx === state.paletteIndex ? "is-selected" : ""}`;
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(idx === state.paletteIndex));
      btn.innerHTML = `
        <div>
          <div class="wb-palette-item-title">${escapeHtml(item.title)}</div>
          <div class="wb-palette-item-sub">${escapeHtml(item.sub)}</div>
        </div>
        <span class="wb-rev-chip">${escapeHtml(item.badge)}</span>
      `;
      btn.addEventListener("click", () => {
        closeLocatePalette();
        item.action();
      });
      el.locateResults.appendChild(btn);
    });
  }

  /* ============ CANVAS POINTER INTERACTIONS (PAN + DRAG ARTBOARDS) ============ */
  let dragState = null;
  let spaceHeld = false;

  function startArtboardDrag(e, frame, requireMoveThreshold = false) {
    if (state.tool === "pan" || spaceHeld || e.button === 1) return;
    e.stopPropagation();
    const cam = getActiveCamera();
    dragState = {
      kind: "artboard",
      frame,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: frame.x,
      origY: frame.y,
      zoom: cam.zoom,
      moved: !requireMoveThreshold
    };
    window.addEventListener("pointermove", onGlobalPointerMove);
    window.addEventListener("pointerup", onGlobalPointerUp);
  }

  function startCanvasPan(e) {
    if (state.activePage === "pins") return;
    const cam = getActiveCamera();
    el.canvasStage.classList.add("is-panning");
    dragState = {
      kind: "pan",
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: cam.x,
      origY: cam.y
    };
    window.addEventListener("pointermove", onGlobalPointerMove);
    window.addEventListener("pointerup", onGlobalPointerUp);
  }

  function onGlobalPointerMove(e) {
    if (!dragState) return;
    const dx = e.clientX - dragState.startClientX;
    const dy = e.clientY - dragState.startClientY;

    if (dragState.kind === "pan") {
      const cam = getActiveCamera();
      cam.x = Math.round(dragState.origX + dx);
      cam.y = Math.round(dragState.origY + dy);
      applyCameraTransform();
      return;
    }

    if (dragState.kind === "artboard") {
      if (!dragState.moved && Math.hypot(dx, dy) < 5) return;
      dragState.moved = true;
      dragState.frame.x = Math.round(dragState.origX + dx / dragState.zoom);
      dragState.frame.y = Math.round(dragState.origY + dy / dragState.zoom);
      const node = el.canvasWorld.querySelector(`[data-frame-id="${dragState.frame.id}"]`);
      if (node) {
        node.style.left = `${dragState.frame.x}px`;
        node.style.top = `${dragState.frame.y}px`;
      }
    }
  }

  function onGlobalPointerUp() {
    el.canvasStage.classList.remove("is-panning");
    dragState = null;
    window.removeEventListener("pointermove", onGlobalPointerMove);
    window.removeEventListener("pointerup", onGlobalPointerUp);
  }

  /* ============ RENDER ALL ============ */
  function renderAll() {
    renderTopbar();
    renderCanvas();
    renderInspector();
    renderHudAndClipboard();
    renderActivityList();
    renderMilestoneBanner();
  }

  /* ============ EVENT BINDINGS ============ */
  function bindEvents() {
    el.brandBtn.addEventListener("click", () => {
      if (state.activePage === "pins") switchPage("patterns");
      else fitCanvasToPage(true);
    });

    el.mobilePageBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = el.mobilePageMenu.hidden;
      el.mobilePageMenu.hidden = !willOpen;
      el.mobilePageBtn.setAttribute("aria-expanded", String(willOpen));
    });

    el.activityBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = el.activityPopover.hidden;
      el.activityPopover.hidden = !willOpen;
      el.activityBtn.setAttribute("aria-expanded", String(willOpen));
      el.activityBtn.classList.remove("has-new");
    });

    el.closeActivityBtn.addEventListener("click", () => {
      el.activityPopover.hidden = true;
      el.activityBtn.setAttribute("aria-expanded", "false");
    });

    el.simulateMilestoneBtn.addEventListener("click", simulateKiraMilestoneR5);
    el.simulateChatLinkBtn.addEventListener("click", () => {
      el.activityPopover.hidden = true;
      el.activityBtn.setAttribute("aria-expanded", "false");
      openReviewSheet("selection-toolbar", "r3", "r4", true);
    });

    el.milestoneStayBtn.addEventListener("click", () => {
      state.pendingMilestoneBanner = null;
      renderMilestoneBanner();
      showToast("Staying locked on r4 — camera and draft preserved");
    });

    el.milestoneSwitchBtn.addEventListener("click", () => {
      const f = getFrame("selection-toolbar");
      if (f) {
        f.activeRevision = f.latestRevision;
        state.pendingMilestoneBanner = null;
        renderAll();
        if (state.view === "review") {
          state.review.headRev = f.latestRevision;
          renderReviewSheet();
        }
        showToast("Switched Selection toolbar to r5");
      }
    });

    el.locateBtn.addEventListener("click", openLocatePalette);
    el.inspectorToggleBtn.addEventListener("click", () => {
      state.userToggledInspector = true;
      state.inspectorOpen = !state.inspectorOpen;
      renderTopbar();
    });
    el.inspectorMobileHandle.addEventListener("click", () => {
      state.userToggledInspector = true;
      state.inspectorOpen = false;
      renderTopbar();
    });

    // Mobile dock actions
    function stepMobileFrame(dir) {
      const pageFrames = getPageFrames(state.activePage);
      if (pageFrames.length <= 1) return;
      const idx = Math.max(0, pageFrames.findIndex((x) => x.id === state.selectedFrameId));
      const next = pageFrames[(idx + dir + pageFrames.length) % pageFrames.length];
      centerCameraOnFrame(next.id, true);
    }
    el.mobilePrevFrameBtn.addEventListener("click", () => stepMobileFrame(-1));
    el.mobileNextFrameBtn.addEventListener("click", () => stepMobileFrame(1));
    el.mobileOpenScreenBtn.addEventListener("click", () => {
      const f = getFrame(state.selectedFrameId);
      if (!f) return;
      const base = f.id === "selection-toolbar" ? "r3" : (f.revisions[1] ? f.revisions[1].id : f.activeRevision);
      openReviewSheet(f.id, base, f.activeRevision, false);
    });
    el.mobileCompareBtn.addEventListener("click", () => {
      const f = getFrame(state.selectedFrameId);
      if (!f) return;
      const base = f.id === "selection-toolbar" ? "r3" : (f.revisions[1] ? f.revisions[1].id : f.activeRevision);
      openReviewSheet(f.id, base, f.activeRevision, false);
    });
    el.mobileCopyRefBtn.addEventListener("click", () => {
      const f = getFrame(state.selectedFrameId);
      if (!f) return;
      const primaryComp = f.components[0];
      const ref = primaryComp ? `${primaryComp.ref}@${f.activeRevision}` : `${f.id}/index.html@${f.activeRevision}`;
      copyTextSafely(ref, "Stable ref");
    });
    el.mobileDetailsBtn.addEventListener("click", () => {
      state.userToggledInspector = true;
      state.inspectorOpen = true;
      renderTopbar();
    });

    // Canvas panning & wheel zoom
    el.canvasStage.addEventListener("pointerdown", (e) => {
      if (state.activePage === "pins") return;
      if (e.target.closest(".wb-artboard") && state.tool !== "pan" && !spaceHeld && e.button !== 1) return;
      startCanvasPan(e);
    });

    el.canvasStage.addEventListener(
      "wheel",
      (e) => {
        if (state.activePage === "pins") return;
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          zoomBy(e.deltaY < 0 ? 0.08 : -0.08, e.clientX, e.clientY);
        } else {
          const cam = getActiveCamera();
          cam.x = Math.round(cam.x - e.deltaX);
          cam.y = Math.round(cam.y - e.deltaY);
          applyCameraTransform();
        }
      },
      { passive: false }
    );

    // HUD controls
    el.toolSelectBtn.addEventListener("click", () => { state.tool = "select"; renderHudAndClipboard(); });
    el.toolPanBtn.addEventListener("click", () => { state.tool = "pan"; renderHudAndClipboard(); });
    el.zoomOutBtn.addEventListener("click", () => zoomBy(-0.12));
    el.zoomInBtn.addEventListener("click", () => zoomBy(0.12));
    el.zoomResetBtn.addEventListener("click", () => {
      const cam = getActiveCamera();
      cam.zoom = 1;
      applyCameraTransform();
    });
    el.zoomFitBtn.addEventListener("click", () => fitCanvasToPage(true));
    el.hudCutBtn.addEventListener("click", () => copySelectedFrame("cut"));
    el.hudCopyBtn.addEventListener("click", () => copySelectedFrame("copy"));
    el.hudPasteBtn.addEventListener("click", pasteFrame);
    el.pasteFloatingBtn.addEventListener("click", pasteFrame);

    // Review Sheet controls
    el.reviewBackBtn.addEventListener("click", closeReviewSheet);
    el.reviewModeTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".wb-seg-btn");
      if (!btn) return;
      state.review.layoutMode = btn.dataset.mode;
      renderReviewSheet();
    });

    el.baseRevSelect.addEventListener("change", () => {
      state.review.baseRev = el.baseRevSelect.value;
      renderReviewSheet();
    });
    el.headRevSelect.addEventListener("change", () => {
      state.review.headRev = el.headRevSelect.value;
      renderReviewSheet();
    });

    el.reviewPickCompBtn.addEventListener("click", () => {
      state.review.pickingComponent = !state.review.pickingComponent;
      if (state.review.pickingComponent) state.review.annotating = false;
      renderReviewSheet();
      if (state.review.pickingComponent) {
        showToast("Click any element on the screen to copy its stable ref");
      }
    });

    el.reviewPinBtn.addEventListener("click", () => {
      const f = getFrame(state.review.frameId);
      if (!f) return;
      const existing = findPin(f.id, state.review.baseRev, state.review.headRev);
      if (existing) {
        state.pins = state.pins.filter((p) => p.id !== existing.id);
        showToast(`Unpinned ${state.review.baseRev} ↔ ${state.review.headRev}`);
      } else {
        state.pins.unshift({
          id: `pin-${Date.now()}`,
          frameId: f.id,
          baseRev: state.review.baseRev,
          headRev: state.review.headRev,
          title: `${f.title}: ${state.review.baseRev} vs ${state.review.headRev}`,
          author: "Harish",
          createdAt: "Just now",
          note: "Pinned during focused review."
        });
        showToast(`Pinned ${f.title} (${state.review.baseRev} ↔ ${state.review.headRev})`);
      }
      renderTopbar();
      renderReviewSheet();
      renderInspector();
    });

    el.reviewAddNoteBtn.addEventListener("click", () => {
      state.review.annotating = !state.review.annotating;
      if (state.review.annotating) {
        state.review.pickingComponent = false;
        state.review.railTab = "notes";
        if (!state.review.draftAnchor) {
          const f = getFrame(state.review.frameId);
          state.review.draftAnchor = {
            x: 38,
            y: 34,
            rev: state.review.headRev,
            componentRef: `${f.id}/index.html#${state.review.focusedComponentId || "selection-bar"}@${state.review.headRev}`
          };
        }
      }
      renderReviewSheet();
      if (state.review.annotating) {
        setTimeout(() => $("reviewNoteInput")?.focus(), 40);
      }
    });

    el.reviewRail.querySelectorAll(".wb-rail-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        state.review.railTab = tab.dataset.rail;
        renderReviewRail();
      });
    });

    // Locate palette events
    el.locatePalette.addEventListener("click", (e) => {
      if (e.target === el.locatePalette) closeLocatePalette();
    });
    el.locateInput.addEventListener("input", () => {
      state.paletteQuery = el.locateInput.value;
      state.paletteIndex = 0;
      renderLocateResults();
    });
    el.locateInput.addEventListener("keydown", (e) => {
      const items = getLocateItems(state.paletteQuery);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        state.paletteIndex = (state.paletteIndex + 1) % Math.max(1, items.length);
        renderLocateResults();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        state.paletteIndex = (state.paletteIndex - 1 + Math.max(1, items.length)) % Math.max(1, items.length);
        renderLocateResults();
      } else if (e.key === "Enter" && items[state.paletteIndex]) {
        e.preventDefault();
        const chosen = items[state.paletteIndex];
        closeLocatePalette();
        chosen.action();
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeLocatePalette();
      }
    });

    // Dismiss popovers on outside click
    document.addEventListener("click", (e) => {
      if (!el.activityPopover.hidden && !e.target.closest(".wb-activity-wrap")) {
        el.activityPopover.hidden = true;
        el.activityBtn.setAttribute("aria-expanded", "false");
      }
      if (!el.mobilePageMenu.hidden && !e.target.closest("#mobilePageBtn") && !e.target.closest("#mobilePageMenu")) {
        el.mobilePageMenu.hidden = true;
        el.mobilePageBtn.setAttribute("aria-expanded", "false");
      }
    });

    // Global keyboard shortcuts (for keyboard-heavy maintainers)
    window.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      // ⌘K always opens locate palette
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (state.paletteOpen) closeLocatePalette();
        else openLocatePalette();
        return;
      }

      if (e.key === "Escape") {
        if (state.paletteOpen) { closeLocatePalette(); return; }
        if (!el.activityPopover.hidden) { el.activityPopover.hidden = true; return; }
        if (state.view === "review") { closeReviewSheet(); return; }
        return;
      }

      if (typing) return;

      if (e.key === "/") {
        e.preventDefault();
        openLocatePalette();
        return;
      }

      if (e.code === "Space" && state.view === "canvas") {
        spaceHeld = true;
        el.canvasStage.classList.add("is-panning");
        return;
      }

      if (state.view === "review") {
        const f = getFrame(state.review.frameId);
        if (e.key === "[" || e.key === "]") {
          const idx = f.revisions.findIndex((r) => r.id === state.review.headRev);
          const next = e.key === "[" ? Math.min(f.revisions.length - 1, idx + 1) : Math.max(0, idx - 1);
          state.review.headRev = f.revisions[next].id;
          renderReviewSheet();
        } else if (e.key.toLowerCase() === "p") {
          el.reviewPinBtn.click();
        } else if (e.key.toLowerCase() === "n") {
          el.reviewAddNoteBtn.click();
        }
        return;
      }

      // Canvas shortcuts
      if (e.key === "1") switchPage("patterns");
      else if (e.key === "2") switchPage("foundations");
      else if (e.key === "3") switchPage("scratch");
      else if (e.key === "4") switchPage("pins");
      else if (e.key.toLowerCase() === "f") fitCanvasToPage(true);
      else if (e.key === "+" || e.key === "=") zoomBy(0.12);
      else if (e.key === "-") zoomBy(-0.12);
      else if (e.key === "0") { const c = getActiveCamera(); c.zoom = 1; applyCameraTransform(); }
      else if (e.key.toLowerCase() === "v") { state.tool = "select"; renderHudAndClipboard(); }
      else if (e.key.toLowerCase() === "h") { state.tool = "pan"; renderHudAndClipboard(); }
      else if (e.key.toLowerCase() === "i") { state.inspectorOpen = !state.inspectorOpen; renderTopbar(); }
      else if (e.key === "Enter" || e.key.toLowerCase() === "c") {
        const f = getFrame(state.selectedFrameId);
        if (f) {
          const base = f.id === "selection-toolbar" ? "r3" : (f.revisions[1] ? f.revisions[1].id : f.activeRevision);
          openReviewSheet(f.id, base, f.activeRevision, false);
        }
      } else if (e.key === "[" || e.key === "]") {
        const f = getFrame(state.selectedFrameId);
        if (f) {
          const idx = f.revisions.findIndex((r) => r.id === f.activeRevision);
          const next = e.key === "[" ? Math.min(f.revisions.length - 1, idx + 1) : Math.max(0, idx - 1);
          f.activeRevision = f.revisions[next].id;
          renderCanvas();
          renderInspector();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        e.preventDefault();
        copySelectedFrame("copy");
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "x") {
        e.preventDefault();
        copySelectedFrame("cut");
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") {
        e.preventDefault();
        pasteFrame();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateSelectedFrame();
      }
    });

    window.addEventListener("keyup", (e) => {
      if (e.code === "Space") {
        spaceHeld = false;
        el.canvasStage.classList.remove("is-panning");
      }
    });

    window.addEventListener("resize", () => {
      if (!state.userToggledInspector) {
        const shouldOpen = !IS_MOBILE_QUERY();
        if (state.inspectorOpen !== shouldOpen) {
          state.inspectorOpen = shouldOpen;
          renderTopbar();
        }
      }
      if (state.view === "canvas" && state.activePage !== "pins") {
        fitCanvasToPage(false);
      }
    });
  }

  /* ============ INITIAL ENTRY DETECTION (WORKSPACE OR CHAT LINK) ============ */
  function parseInitialRoute() {
    try {
      const search = new URLSearchParams(window.location.search || "");
      const hash = (window.location.hash || "").replace(/^#/, "");
      if (search.get("mode") === "chat-link" || search.get("review") || hash.startsWith("review=")) {
        const raw = search.get("review") || hash.replace(/^review=/, "");
        const [framePart, rangePart] = raw.split(":");
        const frameId = getFrame(framePart) ? framePart : "selection-toolbar";
        let baseRev = search.get("base") || "r3";
        let headRev = search.get("head") || "r4";
        if (rangePart && rangePart.includes("..")) {
          const [b, h] = rangePart.split("..");
          if (b) baseRev = b;
          if (h) headRev = h;
        }
        return { mode: "chat-link", frameId, baseRev, headRev };
      }
    } catch (_) {
      // Sandbox-safe fallback
    }
    return { mode: "workspace" };
  }

  function init() {
    state.inspectorOpen = !IS_MOBILE_QUERY();
    bindEvents();
    renderAll();
    fitCanvasToPage(false);
    const route = parseInitialRoute();
    if (route.mode === "chat-link") {
      openReviewSheet(route.frameId, route.baseRev, route.headRev, true);
    }
    requestAnimationFrame(() => {
      if (!state.userToggledInspector) {
        state.inspectorOpen = !IS_MOBILE_QUERY();
        renderTopbar();
      }
      fitCanvasToPage(false);
      el.app.classList.add("is-ready");
    });
  }

  init();
})();
