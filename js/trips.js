// Цатурян Эдгар Самвелович, группа БПИ-23-РП-3
// Логика приложения: чистые функции без DOM, сети и хранилища.

import { addDays, countDays, getToday } from './utils.js';

export const CATEGORIES = ['Транспорт', 'Жильё', 'Еда', 'Развлечения', 'Прочее'];
export const MAX_DAYS = 30;
const MAX_MONEY = 100000000;

export function getStatus(trip, today = getToday()) {
  if (trip.startDate > today) return 'upcoming';
  if (trip.endDate < today) return 'past';
  return 'current';
}

// Поиск, фильтр и сортировка. Исходный массив не изменяется.
export function getVisibleTrips(trips, settings) {
  const query = settings.search.trim().toLowerCase();

  const result = trips.filter(trip => {
    const text = `${trip.title} ${trip.city.name}`.toLowerCase();
    const matchesStatus = settings.status === 'all' || getStatus(trip) === settings.status;
    return text.includes(query) && matchesStatus;
  });

  if (settings.sort === 'title') return result.sort((a, b) => a.title.localeCompare(b.title, 'ru'));
  if (settings.sort === 'budget') return result.sort((a, b) => b.budget - a.budget);
  return result.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function getSpent(trip) {
  return trip.events.reduce((sum, event) => sum + event.cost, 0);
}

export function getSpentByCategory(trip) {
  return CATEGORIES
    .map(category => ({
      category,
      sum: trip.events
        .filter(event => event.category === category)
        .reduce((sum, event) => sum + event.cost, 0)
    }))
    .filter(item => item.sum > 0);
}

// Возвращает [{ date, events }] только для дней, в которых есть события.
export function groupEventsByDay(events) {
  const days = {};
  events.forEach(event => {
    days[event.date] = [...(days[event.date] ?? []), event];
  });
  return Object.keys(days).sort().map(date => ({
    date,
    events: days[date].sort((a, b) => a.time.localeCompare(b.time))
  }));
}

// Функции проверки возвращают объект { имя поля: текст ошибки }.
// Пустой объект означает, что ошибок нет.
export function validateTrip(data, events = []) {
  const errors = {};

  if (!data.city) errors.city = 'Выберите город из списка подсказок';
  if (!data.title) errors.title = 'Введите название поездки';
  if (!data.startDate) errors.startDate = 'Укажите дату начала';

  if (!data.endDate) {
    errors.endDate = 'Укажите дату окончания';
  } else if (data.startDate && data.endDate < data.startDate) {
    errors.endDate = 'Поездка не может закончиться раньше, чем началась';
  } else if (data.startDate && countDays(data.startDate, data.endDate) > MAX_DAYS) {
    errors.endDate = `Поездка не может быть длиннее ${MAX_DAYS} дней`;
  } else if (events.some(event => event.date < data.startDate || event.date > data.endDate)) {
    errors.endDate = 'В плане есть события вне этих дат. Сначала удалите их';
  }

  if (!Number.isInteger(data.budget) || data.budget <= 0 || data.budget > MAX_MONEY) {
    errors.budget = 'Введите целое число от 1 до 100 000 000';
  }
  return errors;
}

export function validateEvent(data, trip) {
  const errors = {};

  if (!data.title) errors.title = 'Введите название события';
  if (!data.date) {
    errors.date = 'Укажите дату';
  } else if (data.date < trip.startDate || data.date > trip.endDate) {
    errors.date = 'Дата должна быть в пределах поездки';
  }
  if (!data.time) errors.time = 'Укажите время';
  if (!Number.isInteger(data.cost) || data.cost < 0 || data.cost > MAX_MONEY) {
    errors.cost = 'Введите целое число от 0 до 100 000 000';
  }
  return errors;
}

// Пример для первого запуска: поездка, которая начнётся через два дня.
export function createDemoTrip() {
  const startDate = addDays(getToday(), 2);
  const createEvent = (day, time, title, category, cost) => ({
    id: crypto.randomUUID(), date: addDays(startDate, day), time, title, category, cost, done: false
  });

  return {
    id: crypto.randomUUID(),
    title: 'Выходные в Казани',
    city: { name: 'Казань', region: 'Татарстан, Россия', latitude: 55.78874, longitude: 49.12214 },
    startDate,
    endDate: addDays(startDate, 3),
    budget: 35000,
    events: [
      createEvent(0, '08:30', 'Поезд Москва — Казань', 'Транспорт', 4200),
      createEvent(0, '21:00', 'Заселение в гостиницу', 'Жильё', 12600),
      createEvent(1, '11:00', 'Экскурсия по Казанскому кремлю', 'Развлечения', 1500),
      createEvent(1, '14:00', 'Обед: эчпочмаки и чай', 'Еда', 900),
      createEvent(2, '12:00', 'Прогулка по Старо-Татарской слободе', 'Развлечения', 0),
      createEvent(3, '18:20', 'Поезд Казань — Москва', 'Транспорт', 4200)
    ]
  };
}
