// Цатурян Эдгар Самвелович, группа БПИ-23-РП-3
// Вспомогательные функции, не связанные с конкретным экраном.

const DAY_MS = 24 * 60 * 60 * 1000;

// Создаёт элемент. Текст попадает в textContent, поэтому HTML из ввода не выполняется.
export function createElement(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== '') element.textContent = text;
  return element;
}

// Откладывает вызов fn, пока не пройдёт delay мс без новых вызовов.
export function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

// Даты хранятся строками 'ГГГГ-ММ-ДД': их можно сравнивать знаками < и >.
export function getToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function addDays(date, count) {
  return new Date(Date.parse(date) + count * DAY_MS).toISOString().slice(0, 10);
}

export function addYears(date, count) {
  const result = new Date(date);
  result.setUTCFullYear(result.getUTCFullYear() + count);
  return result.toISOString().slice(0, 10);
}

// Количество дней в периоде, включая первый и последний.
export function countDays(startDate, endDate) {
  return Math.round((Date.parse(endDate) - Date.parse(startDate)) / DAY_MS) + 1;
}

export function formatDate(date, options = { day: 'numeric', month: 'long', year: 'numeric' }) {
  return new Date(date).toLocaleDateString('ru-RU', { ...options, timeZone: 'UTC' });
}

export function formatMoney(value) {
  return `${value.toLocaleString('ru-RU')} ₽`;
}
