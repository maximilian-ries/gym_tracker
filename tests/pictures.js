import { PICTURES } from '../docs/js/core.js';
import { drawPicture } from '../docs/js/pictures.js';
for (const [id, p] of Object.entries(PICTURES)) {
  const box = document.createElement('section');
  box.className = 'card';
  box.append(p.label, drawPicture(id));
  document.getElementById('m').append(box);
}
