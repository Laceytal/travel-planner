// Цатурян Эдгар Самвелович, группа БПИ-23-РП-3
// Точка входа: хранит состояние, обрабатывает события и связывает модули.

import { loadWeather, searchCities } from './api.js';
import { DEFAULT_SETTINGS, loadSettings, loadTrips, saveSettings, saveTrips } from './storage.js';
import { CATEGORIES, createDemoTrip, getVisibleTrips, validateEvent, validateTrip } from './trips.js';
import * as ui from './ui.js';
import { createElement, debounce } from './utils.js';

const SEARCH_DELAY = 400;
const MIN_QUERY_LENGTH = 2;

const searchInput = document.getElementById('searchInput');
const statusSelect = document.getElementById('statusSelect');
const sortSelect = document.getElementById('sortSelect');
const tripDialog = document.getElementById('tripDialog');
const tripForm = document.getElementById('tripForm');
const cityInput = document.getElementById('cityInput');
const eventForm = document.getElementById('eventForm');
const plan = document.getElementById('plan');

const state = {
  trips: loadTrips(),
  settings: loadSettings(),
  selectedCity: null, // город, выбранный в форме
  editingId: null     // id изменяемой поездки или null для новой
};

let citiesController = new AbortController();
let weatherController = new AbortController();

/* ---------- Состояние ---------- */

function getCurrentTrip() {
  const id = location.hash.replace('#/trip/', '');
  return state.trips.find(trip => trip.id === id);
}

function persistTrips() {
  if (!saveTrips(state.trips)) {
    ui.showToast('Не удалось сохранить данные в браузере');
  }
}

function updateSettings(changes) {
  state.settings = { ...state.settings, ...changes };
  saveSettings(state.settings);
}

/* ---------- Экраны ---------- */

function renderList() {
  ui.renderTrips(getVisibleTrips(state.trips, state.settings), state.trips.length);
}

function renderPlanAndBudget(trip) {
  ui.renderPlan(trip);
  ui.renderBudget(trip);
}

async function showWeather(trip) {
  weatherController.abort(); // ответ для прошлой поездки больше не нужен
  weatherController = new AbortController();
  ui.renderWeatherMessage('Загружаем погоду…');
  try {
    ui.renderWeather(await loadWeather(trip, weatherController.signal));
  } catch (error) {
    if (error.name === 'AbortError') return;
    ui.renderWeatherMessage(error.message, () => showWeather(trip));
  }
}

function openTrip(trip) {
  ui.showView('tripView');
  ui.renderTripHeader(trip);
  renderPlanAndBudget(trip);

  eventForm.reset();
  ui.renderErrors(eventForm, {});
  eventForm.elements.date.min = trip.startDate;
  eventForm.elements.date.max = trip.endDate;
  eventForm.elements.date.value = trip.startDate;

  showWeather(trip);
}

// Экран определяется адресом: #/ - список, #/trip/<id> - поездка.
function route() {
  weatherController.abort();
  const trip = getCurrentTrip();
  if (trip) {
    openTrip(trip);
  } else if (location.hash.startsWith('#/trip/')) {
    ui.showView('notFoundView');
  } else {
    ui.showView('listView');
    renderList();
  }
  window.scrollTo(0, 0);
}

/* ---------- Форма поездки ---------- */

function openTripDialog(trip = null) {
  state.editingId = trip?.id ?? null;
  state.selectedCity = trip?.city ?? null;

  tripForm.reset();
  ui.renderErrors(tripForm, {});
  ui.clearCities();
  document.getElementById('dialogTitle').textContent = trip ? 'Изменить поездку' : 'Новая поездка';

  if (trip) {
    tripForm.elements.city.value = trip.city.name;
    tripForm.elements.title.value = trip.title;
    tripForm.elements.startDate.value = trip.startDate;
    tripForm.elements.endDate.value = trip.endDate;
    tripForm.elements.budget.value = trip.budget;
  }
  tripDialog.showModal();
}

function selectCity(city) {
  state.selectedCity = city;
  cityInput.value = city.name;
  ui.clearCities();
  tripForm.elements.title.focus();
}

async function findCities() {
  const query = cityInput.value.trim();
  if (query.length < MIN_QUERY_LENGTH || state.selectedCity) return;

  citiesController = new AbortController();
  ui.renderCitiesMessage('Ищем город…');
  try {
    ui.renderCities(await searchCities(query, citiesController.signal), selectCity);
  } catch (error) {
    if (error.name === 'AbortError') return;
    ui.renderCitiesMessage(error.message, findCities);
  }
}

const findCitiesLater = debounce(findCities, SEARCH_DELAY);

function handleCityInput() {
  state.selectedCity = null; // текст изменился, прежний выбор недействителен
  citiesController.abort();
  ui.clearCities();
  findCitiesLater();
}

function handleTripSubmit(event) {
  event.preventDefault();
  const oldTrip = state.trips.find(trip => trip.id === state.editingId);
  const data = {
    title: tripForm.elements.title.value.trim(),
    city: state.selectedCity,
    startDate: tripForm.elements.startDate.value,
    endDate: tripForm.elements.endDate.value,
    budget: Number(tripForm.elements.budget.value)
  };

  const errors = validateTrip(data, oldTrip?.events);
  ui.renderErrors(tripForm, errors);
  if (Object.keys(errors).length > 0) return;

  if (oldTrip) {
    Object.assign(oldTrip, data);
    openTrip(oldTrip);
  } else {
    const trip = { id: crypto.randomUUID(), ...data, events: [] };
    state.trips.push(trip);
    location.hash = `#/trip/${trip.id}`;
  }
  persistTrips();
  tripDialog.close();
}

function handleTripDelete() {
  const trip = getCurrentTrip();
  if (!confirm(`Удалить поездку «${trip.title}» вместе с планом?`)) return;
  state.trips = state.trips.filter(item => item.id !== trip.id);
  persistTrips();
  location.hash = '#/';
}

/* ---------- План поездки ---------- */

function handleEventSubmit(event) {
  event.preventDefault();
  const trip = getCurrentTrip();
  const { title, date, time, category, cost } = eventForm.elements;
  const data = {
    title: title.value.trim(),
    date: date.value,
    time: time.value,
    category: category.value,
    cost: cost.validity.badInput ? NaN : Number(cost.value)
  };

  const errors = validateEvent(data, trip);
  ui.renderErrors(eventForm, errors);
  if (Object.keys(errors).length > 0) return;

  trip.events.push({ id: crypto.randomUUID(), ...data, done: false });
  persistTrips();
  renderPlanAndBudget(trip);

  title.value = '';
  cost.value = '';
  title.focus();
}

// Один обработчик на весь план вместо обработчика на каждой строке.
function handlePlanClick(event) {
  if (event.target.dataset.action !== 'delete') return;
  const { id } = event.target.closest('.event').dataset;
  const trip = getCurrentTrip();
  trip.events = trip.events.filter(item => item.id !== id);
  persistTrips();
  renderPlanAndBudget(trip);
}

function handlePlanChange(event) {
  const row = event.target.closest('.event');
  const planEvent = getCurrentTrip().events.find(item => item.id === row.dataset.id);
  planEvent.done = event.target.checked;
  row.classList.toggle('event--done', planEvent.done); // план целиком не перерисовываем
  persistTrips();
}

/* ---------- Список, фильтры и тема ---------- */

function fillFilters() {
  searchInput.value = state.settings.search;
  statusSelect.value = state.settings.status;
  sortSelect.value = state.settings.sort;
}

function handleFilterChange() {
  updateSettings({
    search: searchInput.value,
    status: statusSelect.value,
    sort: sortSelect.value
  });
  renderList();
}

function resetFilters() {
  updateSettings({ ...DEFAULT_SETTINGS, theme: state.settings.theme });
  fillFilters();
  renderList();
}

function toggleTheme() {
  updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' });
  ui.renderTheme(state.settings.theme);
}

function addDemoTrip() {
  state.trips.push(createDemoTrip());
  persistTrips();
  renderList();
}

/* ---------- Запуск ---------- */

function init() {
  document.getElementById('categorySelect').append(
    ...CATEGORIES.map(category => createElement('option', '', category))
  );
  fillFilters();
  ui.renderTheme(state.settings.theme);

  document.getElementById('themeBtn').addEventListener('click', toggleTheme);
  document.getElementById('newTripBtn').addEventListener('click', () => openTripDialog());
  document.getElementById('editTripBtn').addEventListener('click', () => openTripDialog(getCurrentTrip()));
  document.getElementById('deleteTripBtn').addEventListener('click', handleTripDelete);
  document.getElementById('cancelBtn').addEventListener('click', () => tripDialog.close());
  document.getElementById('demoBtn').addEventListener('click', addDemoTrip);
  document.getElementById('resetBtn').addEventListener('click', resetFilters);

  searchInput.addEventListener('input', handleFilterChange);
  statusSelect.addEventListener('change', handleFilterChange);
  sortSelect.addEventListener('change', handleFilterChange);

  cityInput.addEventListener('input', handleCityInput);
  tripDialog.addEventListener('close', () => citiesController.abort());
  tripForm.addEventListener('submit', handleTripSubmit);
  eventForm.addEventListener('submit', handleEventSubmit);
  plan.addEventListener('click', handlePlanClick);
  plan.addEventListener('change', handlePlanChange);

  window.addEventListener('hashchange', route);
  route();
}

init();
