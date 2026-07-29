import {BehaviorSubject, Observable} from 'rxjs';
import {distinctUntilChanged, switchMap} from 'rxjs/operators';

import {hostReactAppReady} from '../utils/utils.js';
import './hotels.config.js';
import {getEncryptedHotelSearch, getHotel} from './hotels.api.js';
import {sendMetricButton} from './metrics.js';

sendMetricButton();

const HOTEL_ASSETS_URL =
  'https://b2ccdn.sunmar.ru/content/landing-pages/rb-2027';
const featureIcons = {
  area: `${HOTEL_ASSETS_URL}/hotel-area.svg`,
  beds: `${HOTEL_ASSETS_URL}/hotel-beds.svg`,
  balcony: `${HOTEL_ASSETS_URL}/hotel-balcony.svg`,
  floors: `${HOTEL_ASSETS_URL}/hotel-floors.svg`,
};

let instanceCount = 0;

function getHotelTabs() {
  const tabs = window._rb2027_config?.tabs;
  if (!Array.isArray(tabs)) return [];

  return tabs
    .filter((tab) => {
      const isValid =
        typeof tab?.id === 'string' &&
        typeof tab?.label === 'string' &&
        Array.isArray(tab?.hotels);

      if (!isValid) console.warn('[hotels] Некорректная вкладка в конфиге', tab);
      return isValid;
    })
    .map((tab) => ({
      ...tab,
      hotels: tab.hotels.filter((hotel) => {
        const isValid =
          typeof hotel?.id === 'string' &&
          typeof hotel?.type === 'number' &&
          typeof hotel?.name === 'string' &&
          typeof hotel?.roomName === 'string';

        if (!isValid) console.warn('[hotels] Некорректный отель в конфиге', hotel);
        return isValid;
      }),
    }))
    .filter(({hotels}) => hotels.length);
}

function loadHotels(tab) {
  return new Observable((subscriber) => {
    const controller = new AbortController();
    let failedCount = 0;

    subscriber.next({status: 'loading', tab});

    const jobs = tab.hotels.map(async (configHotel) => {
      try {
        const hotel = await getHotel(configHotel, {signal: controller.signal});
        if (hotel && !subscriber.closed) {
          subscriber.next({status: 'hotel', tab, hotel, configHotel});
        }
      } catch (error) {
        if (error?.name !== 'AbortError') {
          failedCount += 1;
          console.error('[hotels]', configHotel.id, error);
        }
      }
    });

    Promise.allSettled(jobs).then(() => {
      if (subscriber.closed) return;
      subscriber.next({status: 'complete', tab, failedCount});
      subscriber.complete();
    });

    return () => controller.abort();
  });
}

function createTab(tab, isActive, instanceId, panelId) {
  const button = document.createElement('sunmar-button');
  button.className = 'hotels__tab';
  button.setAttribute('type', 'neutral');
  button.id = `${instanceId}-tab-${tab.id}`;
  button.dataset.tabId = tab.id;
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-controls', panelId);
  button.setAttribute('aria-selected', String(isActive));
  button.tabIndex = isActive ? 0 : -1;
  button.textContent = tab.label;
  return button;
}

function createFeature(feature) {
  const item = document.createElement('li');
  const hasDynamicIcon = feature.icon === 'capacity';
  const icon = document.createElement(hasDynamicIcon ? 'span' : 'img');
  const text = document.createElement('span');

  item.className = 'hotels__feature';
  icon.className = hasDynamicIcon
    ? 'hotels__feature-value-icon'
    : 'hotels__feature-icon';
  text.className = 'hotels__feature-text';

  if (hasDynamicIcon) {
    icon.textContent = feature.value;
    text.textContent = feature.label;
  } else {
    icon.src = featureIcons[feature.icon] ?? '';
    icon.alt = '';
    text.textContent = [feature.label, feature.value].filter(Boolean).join('\n');
  }

  icon.setAttribute('aria-hidden', 'true');
  item.append(icon, text);
  return item;
}

function createHotelSkeleton() {
  const item = document.createElement('li');
  const card = document.createElement('div');

  item.className = 'hotels__item hotels__item--skeleton';
  item.setAttribute('aria-hidden', 'true');
  card.className = 'hotels__skeleton';
  card.innerHTML = `
    <span class="hotels__skeleton-line hotels__skeleton-line--title"></span>
    <span class="hotels__skeleton-line hotels__skeleton-line--room"></span>
    <span class="hotels__skeleton-line hotels__skeleton-line--price"></span>
    <span class="hotels__skeleton-image"></span>
    <span class="hotels__skeleton-features"></span>
    <span class="hotels__skeleton-button"></span>
  `;
  item.append(card);
  return item;
}

function createHotelCard(hotel) {
  const item = document.createElement('li');
  const article = document.createElement('article');
  const header = document.createElement('header');
  const name = document.createElement('h3');
  const room = document.createElement('p');
  const price = document.createElement('p');
  const priceMarker = document.createElement('span');
  const priceNote = document.createElement('p');
  const image = document.createElement('img');
  const features = document.createElement('ul');
  const action = document.createElement('sunmar-link');
  const disclaimer = document.createElement('p');

  item.className = 'hotels__item';
  article.className = 'hotels__card';
  header.className = 'hotels__header';
  name.className = 'hotels__hotel-name';
  room.className = 'hotels__room-name';
  price.className = 'hotels__price';
  priceNote.className = 'hotels__price-note';
  image.className = 'hotels__image';
  features.className = 'hotels__features';
  action.className = 'hotels__button';
  disclaimer.className = 'hotels__disclaimer';
  action.setAttribute('type', 'primary');
  action.setAttribute('target', '_blank');
  action.setAttribute('rel', 'noopener noreferrer');
  action.setAttribute('aria-disabled', 'true');

  name.textContent = hotel.name;
  room.textContent = hotel.roomName;
  price.textContent = hotel.price;
  priceMarker.className = 'hotels__price-marker';
  priceMarker.textContent = '*';
  price.append(priceMarker);
  priceNote.textContent = hotel.priceNote;

  if (hotel.image) {
    image.src = hotel.image;
    image.alt = hotel.imageAlt;
  } else {
    image.hidden = true;
  }

  image.loading = 'lazy';
  image.decoding = 'async';
  action.dataset.hotelId = hotel.id;
  action.textContent = 'Подобрать тур';
  disclaimer.textContent =
    '*Точную информацию о номере, доступности и цене уточняйте при бронировании';

  hotel.features.forEach((feature) => features.append(createFeature(feature)));
  header.append(name, room, price, priceNote);
  article.append(header, image, features, action, disclaimer);
  item.append(article);
  return item;
}

export default async function hotels(container = document) {
  await hostReactAppReady();

  const root = container.querySelector('.hotels');
  const tabsRoot = root?.querySelector('[data-hotels-tabs]');
  const list = root?.querySelector('[data-hotels-list]');
  const status = root?.querySelector('[data-hotels-status]');
  const hotelTabs = getHotelTabs();

  if (!root || !tabsRoot || !list || !status || !hotelTabs.length) return;

  const instanceId = `hotels-${++instanceCount}`;
  const panelId = `${instanceId}-panel`;
  const activeTab$ = new BehaviorSubject(hotelTabs[0]);
  let subscription = null;
  let observer = null;
  let linkController = null;
  let renderedCount = 0;

  list.id = panelId;
  list.setAttribute('role', 'tabpanel');

  tabsRoot.innerHTML = '';

  hotelTabs.forEach((tab, index) => {
    tabsRoot.append(createTab(tab, index === 0, instanceId, panelId));
  });

  const updateTabs = (activeTab) => {
    tabsRoot.querySelectorAll('[role="tab"]').forEach((button) => {
      const isActive = button.dataset.tabId === activeTab.id;
      button.setAttribute('aria-selected', String(isActive));
      button.tabIndex = isActive ? 0 : -1;
    });
    list.setAttribute('aria-labelledby', `${instanceId}-tab-${activeTab.id}`);
  };

  const activateTab = (tab, moveFocus = false) => {
    updateTabs(tab);
    activeTab$.next(tab);
    if (moveFocus) {
      [...tabsRoot.querySelectorAll('[data-tab-id]')]
        .find((button) => button.dataset.tabId === tab.id)
        ?.focus();
    }
  };

  const handleClick = (event) => {
    const button = event.target.closest('[data-tab-id]');
    if (!button || !tabsRoot.contains(button)) return;
    const tab = hotelTabs.find(({id}) => id === button.dataset.tabId);
    if (tab) activateTab(tab);
  };

  const handleKeydown = (event) => {
    const button = event.target.closest('[data-tab-id]');
    if (!button || !tabsRoot.contains(button)) return;

    const currentIndex = hotelTabs.findIndex(({id}) => id === button.dataset.tabId);
    if (currentIndex < 0) return;

    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % hotelTabs.length;
    if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + hotelTabs.length) % hotelTabs.length;
    }
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = hotelTabs.length - 1;
    if (nextIndex === null) return;

    event.preventDefault();
    activateTab(hotelTabs[nextIndex], true);
  };

  const loadLink = (configHotel, card, tabId) => {
    requestAnimationFrame(() => {
      if (!card.isConnected || activeTab$.value.id !== tabId) return;

      getEncryptedHotelSearch(configHotel, {signal: linkController?.signal})
        .then(({url}) => {
          if (!url || !card.isConnected || activeTab$.value.id !== tabId) return;
          const link = card.querySelector('[data-hotel-id]');
          link?.setAttribute('href', url);
          link?.removeAttribute('aria-disabled');
        })
        .catch((error) => {
          if (error?.name !== 'AbortError') {
            console.error('[PriceSearchEncrypt]', configHotel.id, error);
          }
        });
    });
  };

  const startLoading = () => {
    if (subscription) return;

    subscription = activeTab$
      .pipe(
        distinctUntilChanged((previous, current) => previous.id === current.id),
        switchMap((tab) => loadHotels(tab)),
      )
      .subscribe((state) => {
        if (state.status === 'loading') {
          linkController?.abort();
          linkController = new AbortController();
          renderedCount = 0;
          status.textContent = '';
          updateTabs(state.tab);
          list.replaceChildren(
            ...Array.from({length: state.tab.hotels.length}, createHotelSkeleton),
          );
          return;
        }

        if (state.status === 'hotel') {
          const card = createHotelCard(state.hotel);
          const skeleton = list.querySelector('.hotels__item--skeleton');
          if (skeleton) skeleton.replaceWith(card);
          else list.append(card);
          renderedCount += 1;
          loadLink(state.configHotel, card, state.tab.id);
          return;
        }

        list.querySelectorAll('.hotels__item--skeleton').forEach((item) => item.remove());
        if (!renderedCount && state.failedCount) {
          status.textContent = 'Не удалось загрузить отели. Попробуйте позже.';
        } else if (!renderedCount) {
          status.textContent = 'Для этого направления пока нет предложений.';
        }
      });
  };

  tabsRoot.addEventListener('click', handleClick);
  tabsRoot.addEventListener('keydown', handleKeydown);

  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(
      (entries, currentObserver) => {
        if (!entries.some(({isIntersecting}) => isIntersecting)) return;
        currentObserver.disconnect();
        startLoading();
      },
      {threshold: 0.1},
    );
    observer.observe(tabsRoot);
  } else {
    startLoading();
  }

  return () => {
    observer?.disconnect();
    subscription?.unsubscribe();
    linkController?.abort();
    activeTab$.complete();
    tabsRoot.removeEventListener('click', handleClick);
    tabsRoot.removeEventListener('keydown', handleKeydown);
  };
}
