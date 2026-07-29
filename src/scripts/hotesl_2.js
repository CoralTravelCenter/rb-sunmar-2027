import {hostReactAppReady} from '../utils/utils.js';
import {sendMetricsBlock} from './metrics.js';

sendMetricsBlock();

export default async function hotesl_2(container = document) {
  await hostReactAppReady();

  const root = container.querySelector('.hotel-selection');
  const tabs = [...(root?.querySelectorAll('[data-hotel-selection-tab]') ?? [])];
  const panels = [...(root?.querySelectorAll('[data-hotel-selection-panel]') ?? [])];

  if (!root || !tabs.length || !panels.length) return;

  const activateTab = (activeTab, moveFocus = false) => {
    const activeId = activeTab.dataset.hotelSelectionTab;

    tabs.forEach((tab) => {
      const isActive = tab === activeTab;
      tab.setAttribute('aria-selected', String(isActive));
      tab.tabIndex = isActive ? 0 : -1;
    });

    panels.forEach((panel) => {
      const isActive = panel.dataset.hotelSelectionPanel === activeId;
      panel.classList.toggle('hotel-selection__panel--active', isActive);
      panel.setAttribute('aria-hidden', String(!isActive));
    });

    if (moveFocus) activeTab.focus();
  };

  const handleClick = (event) => {
    const tab = event.target.closest('[data-hotel-selection-tab]');
    if (tab) activateTab(tab);
  };

  const handleKeydown = (event) => {
    const currentIndex = tabs.indexOf(event.target.closest('[data-hotel-selection-tab]'));
    if (
      currentIndex < 0 ||
      !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
    ) return;

    event.preventDefault();
    let nextIndex = 0;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    }
    if (event.key === 'End') nextIndex = tabs.length - 1;
    activateTab(tabs[nextIndex], true);
  };

  root.addEventListener('click', handleClick);
  root.addEventListener('keydown', handleKeydown);
  activateTab(tabs.find((tab) => tab.getAttribute('aria-selected') === 'true') ?? tabs[0]);

  return () => {
    root.removeEventListener('click', handleClick);
    root.removeEventListener('keydown', handleKeydown);
  };
}
