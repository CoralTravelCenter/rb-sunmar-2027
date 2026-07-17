import {hostReactAppReady} from '../utils/utils.js';

export default async function cards(container = document) {
  await hostReactAppReady();

  const items = container.querySelectorAll('.cards__item');

  if (!items.length) return;

  const desktopMedia = window.matchMedia('(min-width: 993px)');

  if (!('IntersectionObserver' in window)) {
    items.forEach((item) => item.classList.add('is-revealed'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      });
    },
    {
      threshold: 0.25,
    },
  );

  const syncMode = ({matches}) => {
    if (matches) {
      observer.disconnect();
      items.forEach((item) => item.classList.remove('is-revealed'));
      return;
    }

    items.forEach((item) => {
      if (!item.classList.contains('is-revealed')) observer.observe(item);
    });
  };

  syncMode(desktopMedia);
  desktopMedia.addEventListener('change', syncMode);

  return () => {
    observer.disconnect();
    desktopMedia.removeEventListener('change', syncMode);
  };
}
