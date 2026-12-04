'use strict';

const options = [
  { id: 'wash', name: 'Soft wash', label: 'Current', detail: 'A slow sweep across the frame with a pulsing status dot.' },
  { id: 'edge', name: 'Edge runner', label: 'Recommended', detail: 'A narrow line travels along the top edge, keeping the design clear.' },
  { id: 'badge', name: 'Badge pulse', label: '', detail: 'Three bars move inside the status badge. The frame stays still.' },
  { id: 'focus', name: 'Component brackets', label: '', detail: 'Brackets breathe around Feedback when that is the known edit target.' },
  { id: 'publish', name: 'Revision arrival', label: '', detail: 'The badge stays still while editing. Publish revision triggers one edge flash.' },
];

const template = document.querySelector('#specimen');
const variants = document.querySelector('#variants');
const play = document.querySelector('#play');
const publish = document.querySelector('#publish');
const finish = document.querySelector('#finish');
const reduce = document.querySelector('#reduce');
const status = document.querySelector('#status');

for (const option of options) {
  const variant = template.content.firstElementChild.cloneNode(true);
  variant.dataset.kind = option.id;
  variant.dataset.wbId = option.id;
  variant.querySelector('h2').textContent = option.name;
  variant.querySelector('.variant-label').textContent = option.label;
  variant.querySelector('.variant-description').textContent = option.detail;
  variants.append(variant);
}

let active = true;
let revision = 4;
let pulse = 0;

function update(message) {
  for (const variant of variants.children) {
    variant.dataset.active = String(active);
    variant.querySelector('.revision').textContent = 'r' + revision;
    variant.querySelector('.badge-text').textContent = active ? 'Layout agent working' : '';
  }
  play.disabled = active;
  play.classList.toggle('primary', !active);
  publish.classList.toggle('primary', active);
  finish.disabled = !active;
  publish.disabled = !active;
  status.textContent = message;
}

play.addEventListener('click', () => {
  active = true;
  update('Layout agent started editing.');
  finish.focus({preventScroll: true});
});

finish.addEventListener('click', () => {
  active = false;
  pulse++;
  for (const variant of variants.children) variant.dataset.published = 'false';
  update('Layout agent finished editing.');
  play.focus({preventScroll: true});
});

publish.addEventListener('click', () => {
  revision++;
  update('Published demo revision r' + revision + '. Editing continues.');
  const variant = variants.querySelector('[data-kind="publish"]');
  const event = ++pulse;
  variant.dataset.published = 'false';
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (event === pulse) variant.dataset.published = 'true';
    });
  });
});

reduce.addEventListener('change', () => {
  document.body.dataset.reduced = String(reduce.checked);
  status.textContent = reduce.checked ? 'Reduced motion is on.' : 'Using system motion preference.';
});

update('Layout agent is editing.');
