// The DOM half of the HUD: island mass (the loudest element), depth to the
// heart-gem, score, inventory slots and short-lived toasts. The module keeps
// the last rendered values so it only touches the DOM when something changes.

import { BLOCKS, HOLDABLE } from './config.js';

const formatTime = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function createHud() {
  const byId = (id) => document.getElementById(id);
  const nodes = {
    hud: byId('hud'),
    massPanel: byId('mass-panel'),
    massValue: byId('mass-value'),
    massFill: byId('mass-fill'),
    massBlocks: byId('mass-blocks'),
    massCollapses: byId('mass-collapses'),
    depth: byId('depth-value'),
    score: byId('score-value'),
    inventory: byId('inventory'),
    toast: byId('toast'),
    clock: byId('clock-value'),
  };

  const slots = new Map();
  for (const id of HOLDABLE) {
    const block = BLOCKS[id];
    const root = document.createElement('div');
    root.className = 'slot';
    root.dataset.kind = block.key;
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    swatch.style.background = block.top ?? block.color;
    const count = document.createElement('div');
    count.className = 'count';
    count.textContent = '0';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = block.name;
    root.append(swatch, count, name);
    nodes.inventory.append(root);
    slots.set(id, { root, count, value: -1 });
  }

  const last = {
    mass: -1, blocks: -1, collapses: -1, depth: -1, score: -1, selected: -1, clock: '',
  };
  let toastTimer = 0;

  return {
    nodes,
    formatTime,
    setVisible(visible) {
      nodes.hud.classList.toggle('live', visible);
    },
    /** Push a snapshot; untouched fields keep their previous DOM value. */
    render(state) {
      if (state.massPercent !== undefined && state.massPercent !== last.mass) {
        last.mass = state.massPercent;
        nodes.massValue.textContent = String(state.massPercent);
        nodes.massFill.style.width = `${state.massPercent}%`;
        const low = state.massPercent <= 30;
        nodes.massPanel.classList.toggle('warning', Boolean(low && state.massPercent > 0));
        if (state.massPercent <= 0) nodes.massPanel.classList.remove('warning');
      }
      if (state.blocksLost !== undefined && state.blocksLost !== last.blocks) {
        last.blocks = state.blocksLost;
        nodes.massBlocks.textContent = String(state.blocksLost);
      }
      if (state.collapses !== undefined && state.collapses !== last.collapses) {
        last.collapses = state.collapses;
        nodes.massCollapses.textContent = String(state.collapses);
      }
      if (state.depth !== undefined && state.depth !== last.depth) {
        last.depth = state.depth;
        nodes.depth.textContent = `${state.depth}`;
      }
      if (state.score !== undefined && state.score !== last.score) {
        last.score = state.score;
        nodes.score.textContent = String(state.score);
      }
      if (state.clock !== undefined && state.clock !== last.clock) {
        last.clock = state.clock;
        nodes.clock.textContent = state.clock;
      }
      if (state.inventory) {
        for (const [id, slot] of slots) {
          const value = state.inventory[id] ?? 0;
          if (value !== slot.value) {
            slot.value = value;
            slot.count.textContent = String(value);
          }
          slot.root.classList.toggle('held', state.selected === id);
        }
      }
    },
    toast(text, ms = 1600) {
      nodes.toast.textContent = text;
      nodes.toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => nodes.toast.classList.remove('show'), ms);
    },
    hideToast() {
      nodes.toast.classList.remove('show');
    },
  };
}
