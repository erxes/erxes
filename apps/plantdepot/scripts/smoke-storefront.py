"""Exercise the public catalog and order inquiry. Requires Playwright Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


class StaticServer(ThreadingHTTPServer):
    request_queue_size = 128

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)


class CleanUrls(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        target = Path(super().translate_path(path))
        flat = target.with_suffix(".html")
        return str(flat if not target.is_file() and flat.is_file() else target)

    def log_message(self, format, *args):
        pass


def visit(page, base, path):
    response = page.goto(base + path)
    assert response.ok, f"{path} returned {response.status}"
    page.wait_for_function("window.mandalaHydrated === true")


def configured_page(browser, width, height, *, motion="reduce"):
    page = browser.new_page(
        viewport={"width": width, "height": height},
        is_mobile=width < 500,
        has_touch=width < 500,
        reduced_motion=motion,
    )
    page.set_default_timeout(12000)
    page.add_init_script(
        """const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          save.call(this, key, value);
          if (key === 'plantdepot-recent') window.mandalaHydrated = true;
        };"""
    )
    return page


def test_catalog(page, base, products):
    visit(page, base, "/products")
    grid = page.locator(".product-grid")
    more = page.locator(".load-more button")
    while more.count():
        more.click()
    hrefs = grid.locator(".product-name").evaluate_all(
        "links => links.map(link => link.getAttribute('href'))"
    )
    expected = {f"/products/{item['category']}/{item['id']}" for item in products}
    assert set(hrefs) == expected
    assert len(hrefs) == len(expected)

    search = page.locator(".search-field input")
    search.fill("NAVIO Color")
    expect(grid.locator(".product-card")).to_have_count(1)
    expect(grid.locator(".product-name")).to_have_text("NAVIO Color")
    reset = page.locator(".filter-meta button")
    reset.click()
    page.locator(".filter-fields select").nth(0).select_option("29914")
    expect(grid.locator(".product-name").filter(has_text="MOJA Watering Can")).to_have_count(1)
    reset.click()
    page.locator(".filter-fields select").nth(1).select_option("10742")
    expect(grid.locator(".product-collection").first).to_have_text("ARTGLASS")
    reset.click()
    page.locator(".filter-more input[type='number']").first.fill("150000")
    page.locator(".filter-more input[type='number']").nth(1).fill("160000")
    page.locator(".stock-filter input").check()
    expect(grid.locator(".product-name").filter(has_text="NAVIO Color")).to_have_count(1)
    expect(grid.locator(".stock").first).to_have_text("Бэлэн")
    page.locator(".filter-more input[type='number']").nth(1).fill("140000")
    expect(page.get_by_role("alert")).to_be_visible()


def test_purchase(page, base):
    visit(page, base, "/products/29917/922061")
    option = page.locator(".variant-field select")
    disabled = option.locator("option").filter(has_text="Саарал · 14").first
    option.select_option(disabled.get_attribute("value"))
    expect(page.locator(".detail-info .stock")).to_have_text("Түр дууссан")
    expect(page.locator(".purchase-row button.action")).to_have_count(0)

    visit(page, base, "/products/29917/922023")
    option = page.locator(".variant-field select")
    add = page.locator(".purchase-row button.action")
    expect(add).to_be_disabled()
    option.select_option("2995598")
    expect(page.locator(".detail-info .price strong")).to_contain_text("220,000")
    expect(add).to_be_enabled()
    page.locator(".detail-image img").evaluate("img => img.decode()")
    page.locator(".zoom-btn").click()
    expect(page.get_by_role("dialog").locator(".zoom-image")).to_be_visible()
    page.keyboard.press("Escape")
    page.locator(".detail-info>button[aria-pressed]").click()
    add.click()
    expect(page.get_by_role("status").filter(has_text="Сагсанд нэмлээ")).to_be_visible()

    page.locator(".bag-icon").click()
    drawer = page.get_by_role("dialog")
    expect(drawer.locator(".cart-name small")).to_have_text("Бор хүрэн · 20")
    drawer.get_by_role("button", name="Тоо нэмэх").click()
    expect(drawer.locator(".cart-line output")).to_have_text("2")
    expect(drawer.locator(".total strong").first).to_contain_text("440,000")
    drawer.locator("a[href='/checkout']").click()
    page.wait_for_function("window.mandalaHydrated === true")
    form = page.locator(".inquiry-form")
    expect(form.locator(".fulfillment-note strong")).to_contain_text("8,000")
    form.locator("input[name='customer']").fill("Mandala Browser Test")
    form.locator("input[name='phone']").fill("88000000")
    form.locator("textarea[name='address']").fill("Test delivery address")
    form.locator("select[name='receipt']").select_option("organization")
    form.locator("button[type='submit']").click()
    link = page.locator(".inquiry-actions a").get_attribute("href")
    message = parse_qs(urlsplit(link).query)["body"][0]
    assert urlsplit(link).path == "mandala@plantdepot.mn"
    for value in ("Mandala Browser Test", "Test delivery address", "Бор хүрэн · 20", "440,000", "eBarimt: Байгууллага"):
        assert value in message

    form.locator("select[name='delivery']").select_option("pickup")
    expect(form.locator("textarea[name='address']")).to_have_count(0)
    expect(page.locator(".inquiry-actions")).to_have_count(0)
    form.locator("button[type='submit']").click()
    pickup_link = page.locator(".inquiry-actions a").get_attribute("href")
    pickup = parse_qs(urlsplit(pickup_link).query)["body"][0]
    assert "Дэлгүүрээс авах" in pickup and "Test delivery address" not in pickup

    visit(page, base, "/wishlist")
    expect(page.locator(".product-grid").first.locator(".product-name")).to_have_text("NAVIO Color")
    visit(page, base, "/shopping-cart")
    expect(page.locator(".cart-line output")).to_have_text("2")
    visit(page, base, "/account")
    assert page.locator("main a[href='https://plantdepot.mn/accounts/orders']").count() == 1


def test_responsive(browser, base):
    for width, height, columns in ((1440, 960, 4), (1024, 768, 4), (768, 1024, 3), (390, 844, 2)):
        page = configured_page(browser, width, height)
        visit(page, base, "/")
        expect(page.get_by_role("heading", level=1)).to_contain_text("Bring Nature")
        assert page.locator(".hero-figure img").evaluate("img => img.decode().then(() => img.naturalWidth > 0)")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".hero-copy h1").evaluate("title => getComputedStyle(title).animationName") == "none"
        if width == 390:
            page.locator(".menu-button").click()
            page.locator(".mobile-nav a[href='/products']").click()
            page.wait_for_function("window.mandalaHydrated === true")
        else:
            visit(page, base, "/products")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".product-grid").evaluate(
            "grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length"
        ) == columns
        page.close()

    motion = configured_page(browser, 1440, 960, motion="no-preference")
    visit(motion, base, "/")
    assert motion.locator(".leaf-decor").first.evaluate(
        "leaf => getComputedStyle(leaf).animationName"
    ) == "soft-leaf"
    motion.locator(".category-edit").scroll_into_view_if_needed()
    expect(motion.locator(".category-edit")).to_have_class("wrap section category-edit in-view")
    motion.close()


def main():
    products = json.loads(Path("data/catalog.json").read_text(encoding="utf-8"))["products"]
    server = None
    if len(sys.argv) > 1:
        base = sys.argv[1].rstrip("/")
    else:
        server = StaticServer(("127.0.0.1", 0), partial(CleanUrls, directory="dist"))
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}"

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            page = configured_page(browser, 1440, 960)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            test_catalog(page, base, products)
            test_purchase(page, base)
            page.close()
            test_responsive(browser, base)
            assert not errors, errors
    finally:
        if server:
            server.shutdown()

    print(f"PASS: {len(products)} items, filters, variants, stock, cart drawer, delivery and pickup, receipt preference, wishlist, and responsive motion.")


if __name__ == "__main__":
    main()
