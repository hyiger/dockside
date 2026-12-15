// Shared by the three mock-ups: the same printer, the same data.
export const tools = [
  { n: 0, type: 'PLA',  color: '#2f3137', name: 'Galaxy Black',  nozzle: '0.4 HF' },
  { n: 1, type: 'PLA',  color: '#c9252d', name: 'Lipstick Red',  nozzle: '0.4 HF' },
  { n: 2, type: 'PLA',  color: '#f1efe8', name: 'Vanilla White', nozzle: '0.4 HF' },
  { n: 3, type: 'PETG', color: '#1f6fb8', name: 'Ocean Blue',    nozzle: '0.25', active: true },
  { n: 4, type: 'PETG', color: '#f2c21a', name: 'Signal Yellow', nozzle: '0.4', stale: true },
  { n: 5, type: 'TPU',  color: '#4ea84a', name: 'Leaf Green',    nozzle: '0.4 HF' },
  { n: 6, type: null,   color: null,      name: '',              nozzle: '0.4 HF' },
  { n: 7, type: 'ASA',  color: '#f26a2e', name: 'Orange',        nozzle: '0.4 HF' },
];
const P = {
  home: '<path d="M4 11 12 4l8 7v9h-5.5v-6h-5v6H4z"/>',
  files: '<path d="M3.5 6.5h6l2 2.5h9v10h-17z"/>',
  filament: '<circle cx="11" cy="12" r="8"/><circle cx="11" cy="12" r="2.6"/><path d="M19 12v8.5"/>',
  control: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  care: '<path d="M14.5 6.2a4.6 4.6 0 0 1 5.6-1.5l-3 3 1.2 1.9 2.4-.3a4.6 4.6 0 0 1-6.3 4.5L8 20.2a2.3 2.3 0 0 1-3.3-3.3l6.5-6.3a4.6 4.6 0 0 1 3.3-4.4z"/>',
  stop: '<path d="M8 3.5h8L20.5 8v8L16 20.5H8L3.5 16V8z"/><path d="M8.5 12h7"/>',
  light: '<path d="M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.4 11v3h6.8v-3a6 6 0 0 0-3.4-11z"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  heat: '<path d="M6 20c-2-3 2-4.500 0-8s2-5 0-8M12 20c-2-3 2-4.500 0-8s2-5 0-8M18 20c-2-3 2-4.500 0-8s2-5 0-8"/>',
  nozzle: '<path d="M7 4h10v4H7zM8 8v4h8V8M8 12l3 6h2l3-6"/>',
  bed: '<path d="M3 17h18M6 13c-1-2 1-3 0-5M12 13c-1-2 1-3 0-5M18 13c-1-2 1-3 0-5"/>',
  chamber: '<path d="M4 4h16v16H4zM8 8h8v8H8z"/>',
  warn: '<path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.2v.3"/>',
};
export const icon = (k, s = 32) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${P[k]}</svg>`;
// The INDX nozzle: ribs, body, tip, and the strand in its colour.
export const nozzle = (c, body, w = 60, strand = 40) => `<svg width="${w}" viewBox="0 ${-strand} 60 ${92 + strand}" aria-hidden="true">
  ${c ? `<rect x="26" y="${-strand}" width="8" height="${strand + 6}" fill="${c}"/>` : ''}
  <g fill="${body}"><rect x="10" y="4" width="40" height="7" rx="3"/><rect x="10" y="15" width="40" height="7" rx="3"/><rect x="10" y="26" width="40" height="7" rx="3"/><rect x="10" y="37" width="40" height="7" rx="3"/><rect x="22" y="4" width="16" height="44"/>
  <path d="M16 49h28v14l-9 12v8h-10v-8l-9-12z"/></g>
  ${c ? `<path d="M27 83h6v4l-3 5-3-5z" fill="${c}"/>` : ''}</svg>`;
