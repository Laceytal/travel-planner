# Цатурян Эдгар Самвелович, группа БПИ-23-РП-3
"""E2E-тесты планировщика. Ответы API подменяются, поэтому результат не зависит от сети."""
import json
import re
import threading
from datetime import date, timedelta
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pytest
from playwright.sync_api import expect

ROOT = Path(__file__).resolve().parent.parent
CITY = {"name": "Казань", "admin1": "Татарстан", "country": "Россия",
        "latitude": 55.78874, "longitude": 49.12214}


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture(scope="session")
def base_url():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()


class FakeApi:
    """Подменяет Open-Meteo и запоминает запросы."""

    def __init__(self, page):
        self.city_requests = []
        self.weather_requests = []
        self.weather_status = 200
        self.cities_offline = False
        page.route("https://geocoding-api.open-meteo.com/**", self.cities)
        page.route(re.compile(r"https://(archive-)?api\.open-meteo\.com/"), self.weather)

    def cities(self, route):
        query = parse_qs(urlparse(route.request.url).query)["name"][0]
        self.city_requests.append(query)
        if self.cities_offline:
            route.abort()
        else:
            found = "казань".startswith(query.lower())
            route.fulfill(json={"results": [CITY]} if found else {})

    def weather(self, route):
        self.weather_requests.append(route.request.url)
        if self.weather_status != 200:
            route.fulfill(status=self.weather_status, json={"error": True})
            return
        query = parse_qs(urlparse(route.request.url).query)
        start = date.fromisoformat(query["start_date"][0])
        end = date.fromisoformat(query["end_date"][0])
        days = [(start + timedelta(i)).isoformat() for i in range((end - start).days + 1)]
        route.fulfill(json={"daily": {
            "time": days,
            "weather_code": [0] * len(days),
            "temperature_2m_max": [5.4] * len(days),
            "temperature_2m_min": [-3.2] * len(days),
            "precipitation_sum": [0] * len(days),
        }})


@pytest.fixture
def api(page):
    return FakeApi(page)


@pytest.fixture
def app(page, api, base_url):
    page.js_errors = []
    page.on("pageerror", lambda error: page.js_errors.append(str(error)))
    page.goto(base_url)
    yield page
    assert page.js_errors == []


def day(offset):
    return (date.today() + timedelta(offset)).isoformat()


def create_trip(page, title="Выходные", start=2, end=4, budget="10000"):
    page.get_by_role("button", name="Новая поездка").click()
    page.get_by_label("Город").fill("Казань")
    page.locator(".city").first.click()
    page.get_by_label("Название поездки").fill(title)
    page.get_by_label("Начало").fill(day(start))
    page.get_by_label("Конец").fill(day(end))
    page.get_by_label("Бюджет, ₽").fill(budget)
    page.get_by_role("button", name="Сохранить").click()
    expect(page.locator("#tripTitle")).to_have_text(title)


def add_event(page, title="Музей", cost="1500"):
    page.get_by_label("Событие").fill(title)
    page.get_by_label("Время").fill("12:00")
    page.get_by_label("Стоимость, ₽").fill(cost)
    page.get_by_role("button", name="Добавить").click()


def seed(page, trips):
    """Кладёт готовые поездки прямо в хранилище."""
    data = [{"id": str(i), "title": title, "city": {**CITY, "region": "Татарстан, Россия"},
             "startDate": day(start), "endDate": day(end), "budget": budget, "events": []}
            for i, (title, start, end, budget) in enumerate(trips)]
    page.evaluate("data => localStorage.setItem('planner.trips', data)", json.dumps(data))
    page.reload()


def test_main_scenario(app):
    create_trip(app)
    expect(app.locator(".weather__day")).to_have_count(3)
    add_event(app)
    expect(app.locator(".event__title")).to_have_text("Музей")
    expect(app.locator(".budget__rest")).to_have_text(re.compile(r"8\s500 ₽"))


def test_trip_form_validation(app):
    app.get_by_role("button", name="Новая поездка").click()
    app.get_by_role("button", name="Сохранить").click()
    expect(app.locator("#tripForm .error:not(:empty)")).to_have_count(5)
    app.get_by_label("Начало").fill(day(5))
    app.get_by_label("Конец").fill(day(1))
    app.get_by_role("button", name="Сохранить").click()
    expect(app.locator("[data-error=endDate]")).to_have_text(
        "Поездка не может закончиться раньше, чем началась")
    assert app.evaluate("localStorage.getItem('planner.trips')") is None


def test_event_form_validation(app):
    create_trip(app)
    app.get_by_label("Дата").fill(day(20))
    add_event(app, title="   ", cost="-5")
    expect(app.locator("#eventForm .error:not(:empty)")).to_have_count(3)
    expect(app.locator(".event")).to_have_count(0)


def test_data_survives_reload(app):
    create_trip(app)
    add_event(app)
    app.locator(".event input").check()
    app.get_by_role("button", name="Тёмная тема").click()
    app.reload()
    expect(app.locator("#tripTitle")).to_have_text("Выходные")
    expect(app.locator(".event input")).to_be_checked()
    expect(app.locator("html")).to_have_attribute("data-theme", "dark")


def test_weather_error_and_retry(app, api):
    api.weather_status = 500
    create_trip(app)
    expect(app.locator("#weather")).to_contain_text("Сервер ответил ошибкой 500")
    api.weather_status = 200
    app.get_by_role("button", name="Повторить").click()
    expect(app.locator(".weather__day")).to_have_count(3)


def test_city_not_found_and_offline(app, api):
    app.get_by_role("button", name="Новая поездка").click()
    app.get_by_label("Город").fill("ыыыы")
    expect(app.locator("#cities")).to_contain_text("Город не найден")
    api.cities_offline = True
    app.get_by_label("Город").fill("Каз")
    expect(app.locator("#cities")).to_contain_text("Нет связи с сервером")


def test_html_is_not_executed(app):
    attack = "<img src=x onerror=alert(1)>"
    dialogs = []
    app.on("dialog", lambda dialog: (dialogs.append(dialog.message), dialog.dismiss()))
    create_trip(app, title=attack)
    add_event(app, title=attack)
    expect(app.locator(".event__title")).to_have_text(attack)
    assert app.locator("main img").count() == 0
    assert dialogs == []


def test_search_filter_sort(app):
    seed(app, [("Весна", 5, 6, 300), ("Архив", -9, -8, 100), ("Байкал", 1, 2, 200)])
    titles = app.locator(".trip__title")
    expect(titles).to_have_text(["Архив", "Байкал", "Весна"])
    app.get_by_label("Сортировка").select_option("budget")
    expect(titles).to_have_text(["Весна", "Байкал", "Архив"])
    app.get_by_label("Статус").select_option("upcoming")
    expect(titles).to_have_text(["Весна", "Байкал"])
    app.get_by_label("Поиск").fill("вЕС")
    expect(titles).to_have_text(["Весна"])
    app.get_by_label("Поиск").fill("нет такой")
    expect(app.locator("#emptySearch")).to_be_visible()
    app.get_by_role("button", name="Сбросить фильтры").click()
    expect(titles).to_have_count(3)


def test_requests_are_saved(app, api):
    app.get_by_role("button", name="Новая поездка").click()
    app.get_by_label("Город").press_sequentially("Казань", delay=50)
    expect(app.locator(".city")).to_have_count(1)
    assert api.city_requests == ["Казань"]
    app.get_by_role("button", name="Отмена").click()

    create_trip(app)
    expect(app.locator(".weather__day")).to_have_count(3)
    app.reload()
    expect(app.locator(".weather__day")).to_have_count(3)
    assert len(api.weather_requests) == 1


def test_edit_and_delete_trip(app):
    create_trip(app)
    add_event(app)
    app.get_by_role("button", name="Изменить").click()
    app.get_by_label("Начало").fill(day(3))
    app.get_by_role("button", name="Сохранить").click()
    expect(app.locator("[data-error=endDate]")).to_contain_text("есть события вне этих дат")
    app.get_by_label("Начало").fill(day(1))
    app.get_by_label("Название поездки").fill("Новое имя")
    app.get_by_role("button", name="Сохранить").click()
    expect(app.locator("#tripTitle")).to_have_text("Новое имя")

    app.on("dialog", lambda dialog: dialog.accept())
    app.locator("#deleteTripBtn").click()
    expect(app.locator("#emptyList")).to_be_visible()
    assert app.evaluate("localStorage.getItem('planner.trips')") == "[]"


def test_broken_storage(app):
    app.evaluate("localStorage.setItem('planner.trips', '{oops')")
    app.reload()
    expect(app.locator("#emptyList")).to_be_visible()


def test_weather_source_depends_on_dates(app):
    get_type = """async ([startDate, endDate]) => {
      const { getWeatherSource } = await import('/js/api.js');
      return getWeatherSource({ startDate, endDate }, '2026-12-24');
    }"""
    assert app.evaluate(get_type, ["2026-12-26", "2026-12-28"])["type"] == "forecast"
    assert app.evaluate(get_type, ["2026-03-01", "2026-03-05"])["type"] == "archive"
    future = app.evaluate(get_type, ["2027-03-15", "2027-03-28"])
    assert (future["type"], future["startDate"], future["endDate"]) == (
        "lastYear", "2026-03-15", "2026-03-28")


@pytest.mark.parametrize("width", [375, 768, 1280])
def test_no_horizontal_scroll(app, width):
    app.set_viewport_size({"width": width, "height": 800})
    get_overflow = "document.documentElement.scrollWidth - document.documentElement.clientWidth"
    assert app.evaluate(get_overflow) == 0
    app.get_by_role("button", name="Загрузить пример").click()
    assert app.evaluate(get_overflow) == 0
    app.locator(".trip").click()
    expect(app.locator(".weather__day")).to_have_count(4)
    assert app.evaluate(get_overflow) == 0
