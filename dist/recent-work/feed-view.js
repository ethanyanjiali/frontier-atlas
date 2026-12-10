// Compare generated markup, not browser-normalized innerHTML (notably SVG).
const rendered = new WeakMap();
export function updateFeed(feed, markup, queue) {
  const previous = rendered.get(feed);
  if (previous?.markup === markup && previous.queue === queue) return false;
  const preserve = previous?.queue === queue;
  const top = feed.scrollTop;
  const edge = feed.getBoundingClientRect().top;
  const key = element => element.dataset.entry ?? element.dataset.discussion;
  const anchors = preserve && top > 0 ? [...feed.querySelectorAll('[data-entry], [data-discussion]')]
    .filter(element => element.getBoundingClientRect().bottom > edge)
    .map(element => ({id:key(element), offset:element.getBoundingClientRect().top-edge})) : [];
  feed.innerHTML = markup;
  rendered.set(feed, {markup, queue});
  feed.scrollTop = preserve ? top : 0;
  if (anchors.length) {
    const cards = [...feed.querySelectorAll('[data-entry], [data-discussion]')];
    for (const anchor of anchors) {
      const card = cards.find(element => key(element) === anchor.id);
      if (!card) continue;
      feed.scrollTop += card.getBoundingClientRect().top-edge-anchor.offset;
      break;
    }
  }
  return true;
}
