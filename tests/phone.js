// Shows screens of the app side by side at a phone width: phone.html?390 or phone.html?390&muscles
const [size, mode] = location.search.slice(1).split('&');
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function open() {
  const frame = document.createElement('iframe');
  frame.width = Number(size) || 390;
  frame.src = '../docs/';
  document.body.append(frame);
  while (frame.contentDocument?.documentElement.dataset.ready !== 'true') await pause(50);
  return frame.contentDocument;
}
if (mode === 'muscles') {
  for (const set of ['A', 'B']) {
    const doc = await open();
    doc.querySelector(`.segmented [data-value="${set}"]`).click();
    doc.querySelector('[data-muscle="glutes"]').dispatchEvent(new MouseEvent('click'));
    doc.getElementById('muscles').scrollIntoView();
  }
} else {
  for (const view of ['log', 'week', 'progress', 'exercises', 'backup']) {
    const doc = await open();
    doc.querySelector(`[data-view="${view}"]`).click();
    if (view === 'log') {
      const [first, second] = doc.querySelectorAll('.set');
      if (first.getAttribute('aria-pressed') !== 'true') { first.click(); second.click(); }
      if (!doc.querySelector('.feel [aria-pressed="true"]')) doc.querySelector('.feel [data-value="easy"]').click();
    }
  }
}
await pause(200);
window.phonesReady = true;
