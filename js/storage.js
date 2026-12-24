// Цатурян Эдгар Самвелович, группа БПИ-23-РП-3
// Единственный модуль, который обращается к localStorage.

const TRIPS_KEY = 'planner.trips';
const SETTINGS_KEY = 'planner.settings';
const WEATHER_KEY = 'planner.weather';

const WEATHER_LIFETIME = 60 * 60 * 1000; // 1 час

export const DEFAULT_SETTINGS = { search: '', status: 'all', sort: 'date', theme: 'light' };

// Если данных нет или JSON повреждён, возвращает запасное значение.
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

// Возвращает false, если браузер не смог сохранить данные (например, нет места).
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadTrips() {
  const trips = read(TRIPS_KEY, []);
  return Array.isArray(trips) ? trips : [];
}

export function saveTrips(trips) {
  return write(TRIPS_KEY, trips);
}

export function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...read(SETTINGS_KEY, {}) };
}

export function saveSettings(settings) {
  return write(SETTINGS_KEY, settings);
}

// Кеш погоды: { ключ запроса: { savedAt, days } }
export function getCachedWeather(key) {
  const record = read(WEATHER_KEY, {})[key];
  const isFresh = record && Date.now() - record.savedAt < WEATHER_LIFETIME;
  return isFresh ? record.days : null;
}

export function cacheWeather(key, days) {
  const cache = read(WEATHER_KEY, {});
  // Удаляем устаревшие записи, чтобы кеш не рос бесконечно.
  Object.keys(cache).forEach(oldKey => {
    if (Date.now() - cache[oldKey].savedAt >= WEATHER_LIFETIME) delete cache[oldKey];
  });
  cache[key] = { savedAt: Date.now(), days };
  write(WEATHER_KEY, cache);
}
