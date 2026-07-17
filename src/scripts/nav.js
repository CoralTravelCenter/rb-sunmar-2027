import {hostReactAppReady} from '../utils/utils.js';

const REACT_HYDRATION_DELAY_MS = 5000;

function setActiveLink(links, activeLink) {
  links.forEach((link) => link.removeAttribute('aria-current'));
  activeLink?.setAttribute('aria-current', 'true');
}

export default async function nav(container = document) {
  await hostReactAppReady();
  await new Promise((resolve) => setTimeout(resolve, REACT_HYDRATION_DELAY_MS));

  const root = container.querySelector('.rb2027-page-nav');

  console.log('[rb-2027 nav] navigation:', root);

  if (!root) {
    console.warn('[rb-2027 nav] navigation not found in container:', container);
    return;
  }

  const widget = root.closest('[data-widget-type]');

  console.log('[rb-2027 nav] target widget:', widget);

  if (widget) {
    widget.before(root);
    console.log('[rb-2027 nav] navigation moved before widget:', {
      navigation: root,
      widget,
      previousElementSibling: widget.previousElementSibling,
    });
  } else {
    console.warn('[rb-2027 nav] target widget not found for navigation:', root);
  }

  const links = [...root.querySelectorAll('.nav__link[href^="#"]')];
  const targets = links
    .map((link) => ({link, target: document.getElementById(link.hash.slice(1))}))
    .filter(({target}) => target);

  if (!targets.length) {
    return widget ? () => root.remove() : undefined;
  }

  const html = document.documentElement;
  const previousScrollPaddingTop = html.style.scrollPaddingTop;
  const scrollOffset = root.getBoundingClientRect().height + 16;
  const visibleTargets = new Set();

  html.style.scrollPaddingTop = `${scrollOffset}px`;
  setActiveLink(links, targets[0].link);

  const handleClick = (event) => {
    const link = event.target.closest('.nav__link[href^="#"]');
    if (!link || !root.contains(link)) return;
    setActiveLink(links, link);
  };

  const observer = 'IntersectionObserver' in window
    ? new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visibleTargets.add(entry.target);
          else visibleTargets.delete(entry.target);
        });

        const activeTarget = [...visibleTargets]
          .map((target) => ({
            target,
            top: target.getBoundingClientRect().top,
          }))
          .sort(
            (first, second) =>
              Math.abs(first.top - scrollOffset) -
              Math.abs(second.top - scrollOffset),
          )[0]?.target;

        if (!activeTarget) return;
        const activeItem = targets.find(({target}) => target === activeTarget);
        if (activeItem) setActiveLink(links, activeItem.link);
      },
      {
        rootMargin: `-${scrollOffset}px 0px -55% 0px`,
        threshold: [0, 0.01],
      },
    )
    : null;

  targets.forEach(({target}) => observer?.observe(target));
  root.addEventListener('click', handleClick);

  return () => {
    observer?.disconnect();
    root.removeEventListener('click', handleClick);
    html.style.scrollPaddingTop = previousScrollPaddingTop;
    if (widget && !widget.contains(root)) root.remove();
  };
}
