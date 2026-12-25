import { activeIndex, decodeHash } from '../lib/toc';

const INTERRUPTING_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

export function initToc(toc: HTMLElement, prose: HTMLElement) {
  const toggle = toc.querySelector<HTMLButtonElement>('.toc-toggle')!;
  const icon = toc.querySelector<HTMLElement>('.toc-icon')!;
  const scroller = toc.querySelector<HTMLElement>('.toc-scroll')!;
  const branches = [...toc.querySelectorAll<HTMLButtonElement>('.toc-branch')];
  // Looked up inside the article body only, so no heading can be mistaken for page furniture.
  const entries = [...toc.querySelectorAll<HTMLAnchorElement>('.toc-link')].flatMap((link) => {
    const heading = prose.querySelector<HTMLElement>(`#${CSS.escape(decodeHash(link.hash))}`);
    return heading ? [{ link, heading }] : [];
  });
  const desktop = window.matchMedia('(width >= 1024px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let active = -1;
  let frame = 0;
  // While a clicked jump is animating, scroll-spy is locked. Once it lands, the clicked entry stays
  // current until the page moves: near the end it can never reach the 120px line by itself.
  let locked = false;
  let landedAt: number | null = null;
  let settleTimer = 0;

  const isOpen = () => toc.dataset.open === 'true';
  const setOpen = (open: boolean) => {
    toc.dataset.open = String(open);
    toggle.setAttribute('aria-expanded', String(open));
    icon.textContent = open ? '−' : '+';
  };

  const setBranch = (button: HTMLButtonElement, expanded: boolean) => {
    button.setAttribute('aria-expanded', String(expanded));
    button.closest('li')!.dataset.expanded = String(expanded);
  };

  /** Scrolls the tree only; scrollIntoView would move the page too. */
  const reveal = () => {
    const link = entries[active]?.link;
    if (!link || !isOpen()) return;
    const box = scroller.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    if (item.top < box.top) scroller.scrollTop -= box.top - item.top;
    else if (item.bottom > box.bottom) scroller.scrollTop += item.bottom - box.bottom;
  };

  // Manual branch choices survive until the active section changes, because this only runs then.
  const activate = (index: number) => {
    active = index;
    entries.forEach(({ link }, i) => {
      if (i === index) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    const current = entries[index]?.link;
    for (const button of branches) setBranch(button, !!current && button.closest('li')!.contains(current));
    reveal();
  };

  const update = () => {
    frame = 0;
    if (!desktop.matches || locked) return;
    if (landedAt !== null && Math.abs(window.scrollY - landedAt) < 1) return;
    landedAt = null;
    const atBottom = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const index = activeIndex(entries.map(({ heading }) => heading.getBoundingClientRect().top), atBottom);
    if (index !== active) activate(index);
  };
  const schedule = () => {
    frame ||= requestAnimationFrame(update);
  };

  /** Ends the lock after `delay` ms without another scroll event. */
  const settleAfter = (delay: number) => {
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      locked = false;
      landedAt = window.scrollY;
    }, delay);
  };
  const interrupt = (event: Event) => {
    if (!locked) return;
    // Pressing another entry starts a new jump; it is not the reader taking over the scroll.
    const pressed = event.type === 'pointerdown' || event.type === 'touchstart';
    if (pressed && event.target instanceof Node && toc.contains(event.target)) return;
    clearTimeout(settleTimer);
    locked = false;
    schedule();
  };

  const jump = (index: number) => {
    const { link, heading } = entries[index]!;
    if (desktop.matches) {
      activate(index);
      locked = true;
      settleAfter(300); // Covers jumps that need no scrolling at all.
    } else {
      // Collapse first so the scroll target is measured after the layout shift.
      setOpen(false);
    }
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    history.replaceState(history.state, '', link.hash);
  };

  const layout = () => {
    clearTimeout(settleTimer);
    locked = false;
    landedAt = null;
    setOpen(desktop.matches);
    for (const button of branches) button.hidden = !desktop.matches;
    activate(-1);
    update();
  };

  toggle.disabled = false;
  toggle.addEventListener('click', () => {
    setOpen(!isOpen());
    reveal();
  });
  for (const button of branches) {
    button.addEventListener('click', () => setBranch(button, button.getAttribute('aria-expanded') !== 'true'));
  }
  entries.forEach(({ link }, i) => {
    link.addEventListener('click', (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      jump(i);
    });
  });

  window.addEventListener(
    'scroll',
    () => {
      if (locked) settleAfter(150);
      schedule();
    },
    { passive: true },
  );
  // Short delay rather than immediate: a second click can end the first animation.
  document.addEventListener('scrollend', () => locked && settleAfter(50));
  for (const type of ['wheel', 'touchstart', 'pointerdown']) window.addEventListener(type, interrupt, { passive: true });
  window.addEventListener('keydown', (event) => INTERRUPTING_KEYS.has(event.key) && interrupt(event));
  window.addEventListener('resize', schedule);
  // Late images and fonts move headings without any scroll event.
  window.addEventListener('load', schedule);
  document.fonts?.ready.then(schedule);
  desktop.addEventListener('change', layout);
  layout();
}
