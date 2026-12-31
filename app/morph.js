// Makes the children of "node" what the HTML says, changing only what
// differs: a button that is being pressed stays the same button.
export function morph(node, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  children(node, t.content);
}
function children(a, b) {
  let x = a.firstChild, y = b.firstChild;
  while (y) {
    const next = y.nextSibling;
    if (!x) a.appendChild(y);
    else {
      const after = x.nextSibling;
      if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || x.dataset?.key !== y.dataset?.key) a.replaceChild(y, x);
      else if (x.nodeType === 3) { if (x.data !== y.data) x.data = y.data; }
      else { attributes(x, y); children(x, y); }
      x = after;
    }
    y = next;
  }
  while (x) { const after = x.nextSibling; x.remove(); x = after; }
}
function attributes(x, y) {
  for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
  for (const { name } of [...x.attributes]) if (!y.hasAttribute(name) && name !== 'data-held' && name !== 'data-moving' && name !== 'data-more' && !(name === 'style' && x.dataset?.moving) && !(name === 'tabindex' && x === document.activeElement)) x.removeAttribute(name);   // (the last one: a title that has the focus, see focusAgain in app.js)
}
