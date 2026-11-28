// DWINDLE boot module.
// Offline shell stage: paint the dusk sky so the page has a render while the
// WebGL renderer is built. No external references, no network requests.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function paintSky() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#241c46');
  sky.addColorStop(0.45, '#5a2f5e');
  sky.addColorStop(0.72, '#a84a58');
  sky.addColorStop(0.88, '#e07a4c');
  sky.addColorStop(1, '#f0a05a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
}

paintSky();
window.addEventListener('resize', paintSky);
