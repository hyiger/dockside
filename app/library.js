// Placeholder: the spools to choose from.  Later from Filament DB.
// "left" is what is still on the spool, in grams.
const L = (type, vendor, ...list) => list.map(([name, color], i) => ({ type, vendor, name, color, left: [1000, 640, 310][i % 3] }));
// (the grams are examples: on a real printer nobody has weighed that spool,
// and what is left on it is not known)
export const fromList = (x, real) => { if (!x || !real) return x; const { left, ...spool } = x; return spool; };
export const LIBRARY = [
  ...L('PLA', 'Prusament', ['Galaxy Black', '#2f3137'], ['Lipstick Red', '#c9252d'], ['Vanilla White', '#f1efe8'], ['Azure Blue', '#1c72c4'], ['Pineapple Yellow', '#f4c71d'], ['Army Green', '#5d6b3a']),
  ...L('PLA', 'Polymaker', ['Lavender', '#9c86c4'], ['Sakura Pink', '#eba9bd'], ['Teal', '#17857f']),
  ...L('PETG', 'Prusament', ['Ocean Blue', '#1f6fb8'], ['Signal Yellow', '#f2c21a'], ['Jet Black', '#26282c'], ['Signal White', '#eef0ef'], ['Carmine Red', '#b51f2e'], ['Prusa Orange', '#f26a2e']),
  ...L('ASA', 'Prusament', ['Prusa Orange', '#f26a2e'], ['Galaxy Black', '#2f3137'], ['Natural', '#e3dccb'], ['Lipstick Red', '#c9252d']),
  ...L('ABS', 'Fiberlogy', ['Graphite', '#4b5054'], ['White', '#eceeec']),
  ...L('TPU', 'Polymaker', ['Leaf Green', '#4ea84a'], ['Black', '#2a2b2e'], ['Clear', '#cfd8d8']),
  ...L('PC', 'Prusament', ['Blend Natural', '#dcd6c6'], ['Carbon Black', '#2b2c2f']),
  ...L('PA', 'Prusament', ['PA11 Carbon', '#303236']),
];
