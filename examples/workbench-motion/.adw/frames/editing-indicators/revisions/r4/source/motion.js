'use strict';

const options = [
  { id: 'pencil', name: 'Pencil label', detail: 'A steady pencil and a plain-language task. The wash provides the motion.' },
  { id: 'underline', name: 'Underline sweep', detail: 'A fine underline moves under the task while the agent edits.' },
  { id: 'draw', name: 'Drawn pencil', detail: 'The pencil draws itself once when editing starts.' },
  { id: 'revision', name: 'Revision glint', detail: 'The revision gets a brief check when the agent publishes.' },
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
  variant.querySelector('.variant-description').textContent = option.detail;
  variant.querySelector('.current').hidden = option.id !== 'pencil';
  variants.append(variant);
}

const revisionOption = variants.querySelector('[data-kind="revision"]');
let active = true;
let revision = 4;
let arrivalTimer;

function update(message) {
  for (const variant of variants.children) {
    variant.dataset.active = String(active);
    variant.querySelector('.revision-value').textContent = 'r' + revision;
  }
  play.disabled = active;
  play.classList.toggle('primary', !active);
  publish.classList.toggle('primary', active);
  finish.disabled = !active;
  publish.disabled = !active;
  status.textContent = message;
}

function clearArrival() {
  clearTimeout(arrivalTimer);
  delete revisionOption.dataset.published;
}

play.addEventListener('click', () => {
  active = true;
  update('Layout agent started tuning feedback spacing.');
  finish.focus({ preventScroll: true });
});

finish.addEventListener('click', () => {
  active = false;
  clearArrival();
  update('Layout agent finished editing.');
  play.focus({ preventScroll: true });
});

publish.addEventListener('click', () => {
  revision += 1;
  clearArrival();
  update('Published revision r' + revision + '. Editing continues.');
  // Finish the previous visual state before showing the next revision.
  void revisionOption.offsetWidth;
  revisionOption.dataset.published = 'true';
  arrivalTimer = setTimeout(clearArrival, 1400);
});

reduce.addEventListener('change', () => {
  document.body.dataset.reduced = String(reduce.checked);
  status.textContent = reduce.checked ? 'Reduced motion is on.' : 'Using system motion preference.';
});

update('Layout agent is tuning feedback spacing.');
