// The pictures on the buttons. They are drawn once, as symbols at the top of index.html.
const NS = 'http://www.w3.org/2000/svg', NAMED = /\b([Hh]old(?:ing)? |[Tt]ap |[Oo]nto |then hold |^)(Swing|Trick|Boost|Jump)\b(?! (to|past|a|on|over)\b)/g; // a button's name in a hint, not the verb

export function icon(name) {
  const s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', `#i-${name}`); s.append(u); return s;
}
/** Change the picture on a button, and what a screen reader calls it. */
export function dress(button, name, label) { button.querySelector('use').setAttribute('href', `#i-${name}`); button.setAttribute('aria-label', label); }
/** Write a hint. On a touch screen each button it names gets its picture in front, because the buttons themselves carry no words. */
export function hint(el, text) {
  el.replaceChildren(); let at = 0;
  if (matchMedia('(pointer: coarse)').matches) for (const m of text.matchAll(NAMED)) { const i = m.index + m[1].length; el.append(text.slice(at, i), icon(m[2].toLowerCase())); at = i; }
  el.append(text.slice(at)); return el;
}
