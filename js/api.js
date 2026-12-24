// Цатурян Эдгар Самвелович, группа БПИ-23-РП-3
// Запросы к REST API Open-Meteo. Ключ доступа не требуется.

import { cacheWeather, getCachedWeather } from './storage.js';
import { addDays, addYears, getToday } from './utils.js';

const CITIES_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';

const TIMEOUT = 10000;
const FORECAST_DAYS = 15;  // на сколько дней вперёд есть прогноз
const RECENT_DAYS = 60;    // недавнее прошлое тоже отдаёт API прогноза
const ARCHIVE_DELAY = 7;   // архив отстаёт от текущей даты на несколько дней

const citiesCache = new Map();

async function request(url, params, signal) {
  let status;
  try {
    const response = await fetch(`${url}?${new URLSearchParams(params)}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)])
    });
    if (response.ok) return await response.json();
    status = response.status;
  } catch (error) {
    if (signal.aborted) throw error; // запрос отменило само приложение
    throw new Error('Нет связи с сервером. Проверьте интернет и повторите попытку.');
  }
  throw new Error(`Сервер ответил ошибкой ${status}. Попробуйте позже.`);
}

export async function searchCities(query, signal) {
  const key = query.toLowerCase();
  if (citiesCache.has(key)) return citiesCache.get(key);

  const data = await request(CITIES_URL, { name: query, count: 6, language: 'ru' }, signal);
  const cities = (data.results ?? []).map(item => ({
    name: item.name,
    region: [item.admin1, item.country].filter(part => part && part !== item.name).join(', '),
    latitude: item.latitude,
    longitude: item.longitude
  }));
  citiesCache.set(key, cities);
  return cities;
}

// Выбирает источник погоды в зависимости от дат поездки.
export function getWeatherSource(trip, today = getToday()) {
  let { startDate, endDate } = trip;

  if (endDate > addDays(today, FORECAST_DAYS)) {
    // Прогноза ещё нет: берём те же даты последнего прошедшего года.
    while (endDate > addDays(today, -ARCHIVE_DELAY)) {
      startDate = addYears(startDate, -1);
      endDate = addYears(endDate, -1);
    }
    return { url: ARCHIVE_URL, startDate, endDate, type: 'lastYear' };
  }
  if (startDate < addDays(today, -RECENT_DAYS)) {
    return { url: ARCHIVE_URL, startDate, endDate, type: 'archive' };
  }
  return { url: FORECAST_URL, startDate, endDate, type: 'forecast' };
}

export async function loadWeather(trip, signal) {
  const { url, startDate, endDate, type } = getWeatherSource(trip);
  const { latitude, longitude } = trip.city;
  const key = [latitude, longitude, startDate, endDate, type].join('|');

  let days = getCachedWeather(key);
  if (!days) {
    const { daily } = await request(url, {
      latitude,
      longitude,
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum',
      timezone: 'auto',
      start_date: startDate,
      end_date: endDate
    }, signal);
    days = daily.time.map((date, index) => ({
      date,
      code: daily.weather_code[index],
      max: daily.temperature_2m_max[index],
      min: daily.temperature_2m_min[index],
      rain: daily.precipitation_sum[index]
    })).filter(day => day.max !== null && day.min !== null);
    cacheWeather(key, days);
  }
  return { type, days };
}
