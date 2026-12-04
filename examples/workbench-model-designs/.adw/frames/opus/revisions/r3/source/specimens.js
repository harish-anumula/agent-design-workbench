/* Workbench Library specimens.
   These are the *designs under review*, not workspace chrome. They render at
   their own design size and use the library's own look (Avenir, deep teal),
   so they read as content on the canvas. Every specimen marks its named
   components with data-wb-id so they can be picked, referenced and annotated. */

const ICON = {
  open: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5H3.5v9h9V10"/><path d="M9 3h4v4M13 3 7.5 8.5"/></svg>',
  copy: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.5"/><path d="M10.5 3.5v-.5A1 1 0 0 0 9.5 2h-6A1 1 0 0 0 2.5 3v6a1 1 0 0 0 1 1h.5"/></svg>',
  note: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z"/></svg>',
};

function libHeader(section) {
  return `<header class="lib-head" data-wb-id="library-header">
    <span class="lib-logo"></span><b>Workbench Library</b><span class="lib-crumb">${section}</span>
    <span class="lib-avatar">KM</span></header>`;
}

function toolbar(rev) {
  const kbd = rev >= 5;
  const open =
    rev === 3
      ? `<button class="tb-btn tb-icon" aria-label="Open screen">${ICON.open}</button>`
      : rev <= 2
        ? `<button class="tb-btn">Open</button>`
        : `<button class="tb-btn tb-primary">${ICON.open}<span>Open screen</span>${kbd ? '<kbd>↵</kbd>' : ''}</button>`;
  const copy = `<button class="tb-btn">${rev >= 3 ? ICON.copy : ''}<span>Copy</span>${kbd ? '<kbd>⌘C</kbd>' : ''}</button>`;
  const fb = rev >= 2 ? `<button class="tb-btn">${rev >= 3 ? ICON.note : ''}<span>Feedback</span>${kbd ? '<kbd>F</kbd>' : ''}</button>` : '';
  return `<div class="tb ${rev === 3 ? 'tb-compact' : ''}" data-wb-id="toolbar">${open}<i class="tb-sep"></i>${copy}${fb}</div>`;
}

const SPECIMENS = {
  'selection-toolbar': (rev) => `
    <div class="spec spec-desktop">
      ${libHeader('Patterns')}
      <div class="lib-board">
        <div class="lib-card" data-wb-id="screen-card" style="left:96px;top:236px;width:300px;height:196px">
          <div class="lib-card-label">Onboarding</div>
          <div class="lib-mini"><i style="width:62%"></i><i style="width:40%"></i><b></b><i style="width:80%"></i></div>
        </div>
        <div class="lib-card is-selected" style="left:470px;top:236px;width:340px;height:220px">
          <div class="lib-card-label">Checkout</div>
          <div class="lib-mini"><i style="width:48%"></i><b style="height:52px"></b><i style="width:70%"></i><i style="width:30%"></i></div>
        </div>
        <div class="tb-anchor" style="left:470px;top:162px">${toolbar(rev)}</div>
      </div>
      <footer class="lib-foot">Selected: Checkout · 1 screen</footer>
    </div>`,

  'annotation-composer': (rev) => `
    <div class="spec spec-phone">
      ${libHeader('Patterns')}
      <h1 class="lib-h1">Annotation composer</h1>
      <section class="ac" data-wb-id="composer">
        <label>Feedback on this component</label>
        <div class="ac-field">Describe what you would change…</div>
        <div class="ac-row">${rev >= 2 ? '<span class="ac-hint">0 / 300 · ⌘↵ to post</span>' : '<span></span>'}<button class="ac-post">Post note</button></div>
      </section>
      <section class="ac-thread" data-wb-id="thread">
        <h2>Thread <span>2</span></h2>
        <article><b>Kira</b><p>Pin should sit on the component edge, not its center.</p></article>
        <article><b>Mo</b><p>Agreed, and keep the draft when the screen updates.</p></article>
      </section>
    </div>`,

  'type-space': (rev) => `
    <div class="spec spec-desktop">
      ${libHeader('Foundations')}
      <div class="ts">
        <div class="ts-hero" data-wb-id="type-scale"><span class="ts-ag">Ag</span><p>A place for every idea.</p>
          <ol><li style="font-size:34px">Display 34</li><li style="font-size:22px">Title 22</li><li style="font-size:16px">Body 16</li><li style="font-size:13px">Caption 13</li></ol></div>
        <div class="ts-space" data-wb-id="spacing-scale"><h3>Spacing</h3>
          ${[4, 8, 12, 16, 24, 32, 48].map((n) => `<div><i style="width:${n * 3}px"></i><span>${n}</span></div>`).join('')}
          <p>Small steps inside controls. Large steps between groups.</p></div>
      </div>
    </div>`,

  'color-pairings': (rev) => `
    <div class="spec spec-desktop">
      ${libHeader('Foundations')}
      <div class="cp" data-wb-id="pairings">
        ${[
          ['Deep teal on paper', '#0F5257', '#F7F3EA', '9.4'],
          ['Ink on mist', '#20201E', '#E4ECEA', '14.1'],
          ['Clay on cream', '#8A3B1F', '#FBF4E6', '7.2'],
          [rev >= 2 ? 'Paper on deep teal' : 'Sky on paper', rev >= 2 ? '#F7F3EA' : '#5AA7C8', rev >= 2 ? '#0F5257' : '#F7F3EA', rev >= 2 ? '9.4' : '2.6'],
        ]
          .map(
            ([n, fg, bg, r]) =>
              `<div class="cp-tile" style="background:${bg};color:${fg}"><span class="cp-aa">Aa</span><b>${n}</b><code>${fg} / ${bg}</code><em>${r} : 1</em></div>`
          )
          .join('')}
      </div>
    </div>`,

  'label-lengths': () => `
    <div class="spec spec-desktop spec-scratch">
      ${libHeader('Scratch')}
      <div class="ll" data-wb-id="label-study">
        <h3>How long can the open label get?</h3>
        ${['Open', 'Open screen', 'Open in focus view', 'Ouvrir l’écran'].map((l, i) => `
          <div class="ll-row"><span class="ll-n">${l.length} ch</span>
            <div class="tb"><button class="tb-btn ${i === 1 ? 'tb-primary' : ''}">${ICON.open}<span>${l}</span></button><i class="tb-sep"></i><button class="tb-btn">${ICON.copy}<span>Copy</span></button><button class="tb-btn">${ICON.note}<span>Feedback</span></button></div>
          </div>`).join('')}
        <p class="ll-note">“Open screen” fits at 390 px with Copy and Feedback still labelled.</p>
      </div>
    </div>`,

  'phone-actions': () => `
    <div class="spec spec-phone spec-scratch">
      ${libHeader('Scratch')}
      <div class="pa-canvas"><div class="lib-card is-selected" style="left:44px;top:70px;width:300px;height:200px"><div class="lib-card-label">Checkout</div><div class="lib-mini"><i style="width:48%"></i><b style="height:52px"></b><i style="width:70%"></i></div></div></div>
      <div class="pa-sheet" data-wb-id="action-sheet"><span class="pa-grab"></span><b>Checkout</b><small>r4 · Patterns</small>
        <div class="pa-row"><button class="tb-primary">${ICON.open}Open screen</button><button>${ICON.copy}Copy</button><button>${ICON.note}Feedback</button></div></div>
    </div>`,
};

window.renderSpecimen = (frameId, rev, copyOf) => (SPECIMENS[copyOf || frameId] || SPECIMENS['selection-toolbar'])(rev);
