// Цатурян Эдгар Самвелович, группа БПИ-23-РП-3
// Отрисовка интерфейса. Функции получают данные и обновляют DOM.

import { getSpent, getSpentByCategory, getStatus, groupEventsByDay } from './trips.js';
import { countDays, createElement, formatDate, formatMoney } from './utils.js';

const STATUS_NAMES = { upcoming: 'Предстоит', current: 'Идёт сейчас', past: 'Завершена' };

// Пояснение, откуда взята погода. year - год, за который пришли данные.
const WEATHER_NOTES = {
  forecast: () => 'Прогноз на даты поездки.',
  lastYear: year => `Прогноз на эти даты ещё не готов. Показана погода за те же дни ${year} года.`,
  archive: () => 'Фактическая погода во время поездки.'
};

// Коды погоды WMO: [наибольший код группы, описание]
const WEATHER_CODES = [
  [0, 'Ясно'], [2, 'Малооблачно'], [3, 'Пасмурно'], [48, 'Туман'], [57, 'Морось'],
  [67, 'Дождь'], [77, 'Снег'], [82, 'Ливень'], [86, 'Снегопад'], [99, 'Гроза']
];

const $ = id => document.getElementById(id);

function getWeatherName(code) {
  return WEATHER_CODES.find(([maxCode]) => code <= maxCode)?.[1] ?? 'Нет данных';
}

function formatPeriod(trip) {
  return `${formatDate(trip.startDate)} — ${formatDate(trip.endDate)}`;
}

function formatDegrees(value) {
  const rounded = Math.round(value);
  return `${rounded > 0 ? '+' : ''}${rounded}°`;
}

export function showView(id) {
  ['listView', 'tripView', 'notFoundView'].forEach(viewId => {
    $(viewId).hidden = viewId !== id;
  });
}

export function renderTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('themeBtn').textContent = theme === 'dark' ? 'Светлая тема' : 'Тёмная тема';
}

/* ---------- Список поездок ---------- */

function createTripCard(trip) {
  const status = getStatus(trip);
  const item = createElement('li');
  const card = createElement('a', 'trip');
  card.href = `#/trip/${trip.id}`;

  const top = createElement('div', 'trip__top');
  top.append(
    createElement('span', 'trip__city', trip.city.name),
    createElement('span', `badge badge--${status}`, STATUS_NAMES[status])
  );

  const bottom = createElement('div', 'trip__bottom');
  bottom.append(
    createElement('span', '', `Дней: ${countDays(trip.startDate, trip.endDate)}`),
    createElement('span', '', `${formatMoney(getSpent(trip))} из ${formatMoney(trip.budget)}`)
  );

  card.append(
    top,
    createElement('h2', 'trip__title', trip.title),
    createElement('p', 'muted', formatPeriod(trip)),
    bottom
  );
  item.append(card);
  return item;
}

export function renderTrips(visibleTrips, totalCount) {
  // replaceChildren вставляет все карточки за одно обновление DOM.
  $('tripsList').replaceChildren(...visibleTrips.map(createTripCard));
  $('toolbar').hidden = totalCount === 0;
  $('emptyList').hidden = totalCount > 0;
  $('emptySearch').hidden = totalCount === 0 || visibleTrips.length > 0;
}

/* ---------- Экран поездки ---------- */

export function renderTripHeader(trip) {
  $('tripTitle').textContent = trip.title;
  $('tripMeta').textContent = `${trip.city.name}, ${trip.city.region}. ${formatPeriod(trip)}`;
}

function createEventRow(event) {
  const row = createElement('li', event.done ? 'event event--done' : 'event');
  row.dataset.id = event.id;

  const label = createElement('label', 'event__main');
  const checkbox = createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = event.done;
  const text = createElement('span', 'event__text');
  text.append(
    createElement('span', 'event__title', event.title),
    createElement('span', 'muted', `${event.category}, ${formatMoney(event.cost)}`)
  );
  label.append(checkbox, createElement('time', 'event__time', event.time), text);

  const deleteBtn = createElement('button', 'btn btn--small', 'Удалить');
  deleteBtn.type = 'button';
  deleteBtn.dataset.action = 'delete';
  deleteBtn.setAttribute('aria-label', `Удалить событие: ${event.title}`);

  row.append(label, deleteBtn);
  return row;
}

export function renderPlan(trip) {
  if (trip.events.length === 0) {
    $('plan').replaceChildren(createElement('p', 'muted', 'План пуст. Добавьте первое событие.'));
    return;
  }
  const days = groupEventsByDay(trip.events).map(day => {
    const section = createElement('section', 'day');
    const list = createElement('ul', 'day__events');
    list.append(...day.events.map(createEventRow));
    section.append(
      createElement('h3', '', formatDate(day.date, { weekday: 'long', day: 'numeric', month: 'long' })),
      list
    );
    return section;
  });
  $('plan').replaceChildren(...days);
}

export function renderBudget(trip) {
  const spent = getSpent(trip);
  const rest = trip.budget - spent;

  const progress = createElement('progress');
  progress.max = trip.budget;
  progress.value = Math.min(spent, trip.budget);
  progress.setAttribute('aria-label', 'Израсходованная часть бюджета');

  const categories = createElement('ul', 'costs');
  getSpentByCategory(trip).forEach(({ category, sum }) => {
    const item = createElement('li');
    item.append(createElement('span', '', category), createElement('span', '', formatMoney(sum)));
    categories.append(item);
  });

  $('budget').className = rest < 0 ? 'budget budget--over' : 'budget';
  $('budget').replaceChildren(
    createElement('p', 'budget__rest', formatMoney(Math.abs(rest))),
    createElement('p', 'muted', rest < 0 ? 'перерасход' : 'осталось'),
    progress,
    createElement('p', '', `Запланировано ${formatMoney(spent)} из ${formatMoney(trip.budget)}`),
    categories
  );
}

/* ---------- Погода ---------- */

// Общее сообщение о загрузке, пустом результате или ошибке с кнопкой повтора.
function createMessage(text, onRetry) {
  const box = createElement('div', onRetry ? 'message message--error' : 'message');
  box.append(createElement('p', '', text));
  if (onRetry) {
    const button = createElement('button', 'btn btn--small', 'Повторить');
    button.type = 'button';
    button.addEventListener('click', onRetry);
    box.append(button);
  }
  return box;
}

export function renderWeatherMessage(text, onRetry) {
  $('weather').replaceChildren(createMessage(text, onRetry));
}

export function renderWeather({ type, days }) {
  if (days.length === 0) {
    renderWeatherMessage('Для этих дат нет данных о погоде.');
    return;
  }
  const list = createElement('ul', 'weather');
  days.forEach(day => {
    const item = createElement('li', 'weather__day');
    item.append(
      createElement('span', 'muted', formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })),
      createElement('strong', '', `${formatDegrees(day.max)} / ${formatDegrees(day.min)}`),
      createElement('span', '', getWeatherName(day.code)),
      createElement('span', 'muted', day.rain > 0 ? `Осадки ${day.rain.toLocaleString('ru-RU')} мм` : 'Без осадков')
    );
    list.append(item);
  });
  const note = WEATHER_NOTES[type](days[0].date.slice(0, 4));
  $('weather').replaceChildren(createElement('p', 'muted', note), list);
}

/* ---------- Форма поездки и подсказки городов ---------- */

export function clearCities() {
  $('cities').replaceChildren();
}

export function renderCitiesMessage(text, onRetry) {
  $('cities').replaceChildren(createMessage(text, onRetry));
}

export function renderCities(cities, onSelect) {
  if (cities.length === 0) {
    renderCitiesMessage('Город не найден. Проверьте название.');
    return;
  }
  const buttons = cities.map(city => {
    const button = createElement('button', 'city');
    button.type = 'button';
    button.append(createElement('strong', '', city.name), createElement('span', 'muted', city.region));
    button.addEventListener('click', () => onSelect(city));
    return button;
  });
  $('cities').replaceChildren(...buttons);
}

// Показывает ошибки под полями и ставит фокус на первое неверное поле.
export function renderErrors(form, errors) {
  form.querySelectorAll('[data-error]').forEach(element => {
    const name = element.dataset.error;
    element.textContent = errors[name] ?? '';
    form.elements[name].setAttribute('aria-invalid', String(name in errors));
  });
  form.querySelector('[aria-invalid="true"]')?.focus();
}

let toastTimer;

export function showToast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
}
