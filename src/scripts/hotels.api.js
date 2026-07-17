import dayjs from 'dayjs';

const PRICE_SEARCH_DETAIL_ENDPOINT =
  '/endpoints/PackageTourHotelProduct/PriceSearchDetail';
const PRICE_SEARCH_ENCRYPT_ENDPOINT =
  '/endpoints/PackageTourHotelProduct/PriceSearchEncrypt';
const SEARCH_SOURCE = 1;
const CACHE_PREFIX = 'rb2027:hotel-card';
const CACHE_VERSION = 2;
const DEFAULT_SEARCH_WEEKS = 4;
const TOUR_LINK_PARAMS = {
  p: '1',
  w: '0',
  s: '0',
  ws: '10',
};
const priceFormatter = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 0,
});

const departureLocations = [
  {
    id: '2671-5',
    type: 5,
    name: 'Москва',
    friendlyUrl: 'moskva',
  },
];

function createPriceSearchPayload(arrivalLocation) {
  const {firstBeginDate, secondBeginDate} = getSearchDates();

  return {
    beginDates: [
      firstBeginDate.format('YYYY-MM-DD'),
      secondBeginDate.format('YYYY-MM-DD'),
    ],
    arrivalLocations: [{id: arrivalLocation.id, type: arrivalLocation.type}],
    departureLocations,
    nights: [{value: 7}],
    datePickerMode: 0,
    roomCriterias: [
      {
        passengers: [
          {age: 20, passengerType: 0},
          {age: 20, passengerType: 0},
          {age: 7, passengerType: 1},
          {age: 7, passengerType: 1},
        ],
      },
    ],
    reservationType: 0,
    paging: {
      hasNextPage: false,
      hasPreviousPage: false,
      pageNumber: 1,
      pageSize: 20,
      sortType: 0,
    },
    additionalFilters: [],
    imageSizes: [0],
    flightType: 2,
  };
}

function getSearchDates() {
  const {beginDate, intervalWeeks} = window._rb2027_config?.search ?? {};
  const configuredDate = dayjs(beginDate);
  const firstBeginDate = configuredDate.isValid() ? configuredDate : dayjs();
  const weeks = Number.isFinite(intervalWeeks)
    ? intervalWeeks
    : DEFAULT_SEARCH_WEEKS;

  return {
    firstBeginDate,
    secondBeginDate: firstBeginDate.add(weeks, 'week'),
    weeks,
  };
}

function getCacheKey(hotel) {
  const {firstBeginDate, weeks} = getSearchDates();
  const searchDate = firstBeginDate.format('YYYY-MM-DD');
  const roomName = encodeURIComponent(normalizeRoomName(hotel.roomName));
  return `${CACHE_PREFIX}:v${CACHE_VERSION}:${searchDate}:${weeks}w:${hotel.id}:${roomName}`;
}

function readCache(key) {
  try {
    const value = sessionStorage.getItem(key);
    return value ? JSON.parse(value) : null;
  } catch {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // sessionStorage may be unavailable in privacy-restricted contexts.
    }
    return null;
  }
}

function writeCache(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A cache failure must not break a successful API response.
  }
}

async function fetchJson(endpoint, payload, signal) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    throw new Error(`${endpoint}: ${response.status} ${response.statusText}`);
  }

  return await response.json();
}

async function requestPriceSearchDetail(hotel, signal) {
  return await fetchJson(
    PRICE_SEARCH_DETAIL_ENDPOINT,
    {
      searchSource: SEARCH_SOURCE,
      searchCriterias: createPriceSearchPayload(hotel),
    },
    signal,
  );
}

async function requestPriceSearchEncrypt(hotel, signal) {
  return await fetchJson(
    PRICE_SEARCH_ENCRYPT_ENDPOINT,
    createPriceSearchPayload(hotel),
    signal,
  );
}

function normalizeRoomName(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

function findRoomByName(rooms, roomName) {
  const expectedName = normalizeRoomName(roomName);
  const match = Object.entries(rooms ?? {}).find(
    ([, room]) => normalizeRoomName(room?.name) === expectedName,
  );

  if (!match) return null;
  const [roomKey, room] = match;
  return {roomKey, room};
}

function findRoomFloorInfo(hotelDetail, roomId) {
  const sections = hotelDetail?.hotelContents?.[2]?.sections ?? [];
  const roomSection = sections.find((section) =>
    (section?.roomIds ?? []).some((id) => String(id) === String(roomId)),
  );
  const items = roomSection?.contents?.[0]?.data?.list?.items ?? [];
  const floorInfo = items
    .flatMap((item) => item?.values ?? [])
    .map(({value}) => value)
    .find(
      (value) =>
        typeof value === 'string' && /Этажей в номере:\s*\d+/.test(value),
    );

  return floorInfo?.split(';', 1)[0].trim();
}

function findCheapestProductByRoomId(products, roomId) {
  let cheapestProduct = null;

  for (const product of products ?? []) {
    const hasRoom = (product?.rooms ?? []).some(
      ({roomKey}) => String(roomKey) === String(roomId),
    );
    const price = Number(product?.price?.amount);

    if (!hasRoom || !Number.isFinite(price)) continue;
    if (!cheapestProduct || price < Number(cheapestProduct.price.amount)) {
      cheapestProduct = product;
    }
  }

  return cheapestProduct;
}

function findFamilyRoomWithCheapestProduct(rooms, products) {
  let cheapestMatch = null;

  for (const [roomKey, room] of Object.entries(rooms ?? {})) {
    if (!normalizeRoomName(room?.name).includes('family')) continue;

    const cheapestProduct = findCheapestProductByRoomId(products, roomKey);
    if (!cheapestProduct) continue;

    if (
      !cheapestMatch ||
      Number(cheapestProduct.price.amount) <
        Number(cheapestMatch.cheapestProduct.price.amount)
    ) {
      cheapestMatch = {roomKey, room, cheapestProduct};
    }
  }

  return cheapestMatch;
}

function getRoomImage(room) {
  const image = room?.images?.[0];
  const size = image?.sizes?.find(({type}) => type === 4) ?? image?.sizes?.[0];

  return {
    url: size?.url ?? '',
    alt: image?.alt ?? room?.name ?? '',
  };
}

function splitFeatureValue(value, fallbackLabel, fallbackValue) {
  const [label, ...rest] = String(value ?? '').trim().split(/\s+/);
  return {
    label: label || fallbackLabel,
    value: rest.join(' ') || fallbackValue,
  };
}

function createHotelModel({hotel, room, cheapestProduct, roomFloorInfo}) {
  const image = getRoomImage(room);
  const balcony = splitFeatureValue(
    room?.balcony?.title,
    'Балкон',
    'или терраса',
  );

  return {
    id: hotel.id,
    name: hotel.name,
    roomName: room.name,
    price: cheapestProduct
      ? `от ${priceFormatter.format(cheapestProduct.price.amount)}`
      : 'Цена по запросу',
    priceNote: cheapestProduct ? 'за 2 взрослых и 2 детей' : '',
    image: image.url,
    imageAlt: image.alt,
    features: [
      {
        icon: 'area',
        label: 'Площадь',
        value: room?.roomSize?.value ?? 'Не указана',
      },
      {
        icon: 'beds',
        label: room?.bedroom?.value ?? 'Спальни',
        value: '',
      },
      {
        icon: roomFloorInfo ? 'floors' : 'balcony',
        label: roomFloorInfo ?? balcony.label,
        value: roomFloorInfo ? '' : balcony.value,
      },
      {
        icon: 'capacity',
        label: room?.maxPax?.title ?? 'Максимальное размещение',
        value: room?.maxPax?.value ?? 'Не указано',
      },
    ],
  };
}

function createTourUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value, window.location.origin);
    Object.entries(TOUR_LINK_PARAMS).forEach(([key, item]) => {
      url.searchParams.set(key, item);
    });
    url.hash = 'hotelDetailSelectRoom';
    return url.href;
  } catch {
    return null;
  }
}

export async function getHotel(hotel, {signal} = {}) {
  const cacheKey = getCacheKey(hotel);
  const cachedHotel = readCache(cacheKey);
  if (cachedHotel) return cachedHotel;

  const response = await requestPriceSearchDetail(hotel, signal);
  const exactRoomMatch = findRoomByName(response?.result?.rooms, hotel.roomName);
  const fallbackRoomMatch = exactRoomMatch
    ? null
    : findFamilyRoomWithCheapestProduct(
      response?.result?.rooms,
      response?.result?.products,
    );
  const roomMatch = exactRoomMatch ?? fallbackRoomMatch;

  if (!roomMatch) return null;

  const cheapestProduct = fallbackRoomMatch?.cheapestProduct ??
    findCheapestProductByRoomId(response?.result?.products, roomMatch.roomKey);
  const roomFloorInfo = findRoomFloorInfo(
    response?.result?.hotelDetail,
    roomMatch.roomKey,
  );
  const model = createHotelModel({
    hotel,
    room: roomMatch.room,
    cheapestProduct,
    roomFloorInfo,
  });

  writeCache(cacheKey, model);
  return model;
}

export async function getEncryptedHotelSearch(hotel, {signal} = {}) {
  const response = await requestPriceSearchEncrypt(hotel, signal);
  return {
    hotelId: hotel.id,
    url: createTourUrl(response?.result?.redirectionUrlWithQueryParam),
  };
}
