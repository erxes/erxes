"""Exercise BOZA’s public catalog and order inquiry. Requires Playwright Chromium."""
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
    page.wait_for_function("window.bozaHydrated === true")


def configured_page(browser, width, height):
    page = browser.new_page(viewport={"width": width, "height": height},
                            is_mobile=width < 500, has_touch=width < 500, reduced_motion="reduce")
    page.set_default_timeout(12000)
    page.add_init_script(
        """const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          save.call(this, key, value);
          if (key === 'boza-cart') window.bozaHydrated = true;
        };"""
    )
    return page


def test_catalog(page, base, catalog):
    visit(page, base, "/")
    page.locator(".hero-photo img").evaluate("img => img.decode()")
    photos = page.locator(".product-card h3 a").evaluate_all(
        "links => links.map(link => link.getAttribute('href'))"
    )
    expected = {f"/products/{item['category']}/{item['id']}" for item in catalog["products"]}
    assert len(photos) == len(expected) and set(photos) == expected
    expect(page.locator(".ingredient-list")).to_contain_text("Улаан буудай · Хөх тариа")

    page.get_by_role("button", name="Дан бүтээгдэхүүн").click()
    expect(page.locator(".product-card")).to_have_count(3)
    page.get_by_role("button", name="Багц бүтээгдэхүүн").click()
    expect(page.locator(".product-card")).to_have_count(4)

    newsletter = page.locator(".newsletter")
    newsletter.locator("input").fill("boza-test@example.com")
    newsletter.locator("button[type='submit']").click()
    link = newsletter.locator(".newsletter-status a").get_attribute("href")
    assert urlsplit(link).path == catalog["shop"]["email"]
    assert "boza-test@example.com" in parse_qs(urlsplit(link).query)["body"][0]

    visit(page, base, "/contact")
    summary = page.locator(".faq summary").first
    summary.click()
    expect(page.locator(".faq details[open] p")).to_contain_text("0–4")
    expect(page.locator("a[href='https://www.facebook.com/BozaMongolia/']").first).to_be_visible()


def test_checkout(page, base):
    visit(page, base, "/products/20174/879114")
    expect(page.locator(".detail-price")).to_have_text("3,200 ₮")
    expect(page.locator(".specs")).to_contain_text("Улаан буудай")
    page.locator(".zoom-btn").click()
    expect(page.get_by_role("dialog").locator(".zoom-image")).to_be_visible()
    page.keyboard.press("Escape")
    page.locator(".purchase-row").get_by_role("button", name="Тоо нэмэх").click()
    page.locator(".purchase-row button.action").click()
    expect(page.locator(".toast")).to_contain_text("Сагсанд нэмлээ")
    page.locator(".bag-icon").click()
    drawer = page.get_by_role("dialog")
    expect(drawer.locator(".cart-line output")).to_have_text("2")
    expect(drawer.locator(".cart-summary strong").first).to_have_text("6,400 ₮")
    expect(drawer.locator(".cart-summary strong").nth(1)).to_have_text("8,000 ₮")
    drawer.locator("a[href='/checkout']").click()
    page.wait_for_function("window.bozaHydrated === true")

    form = page.locator(".inquiry-form")
    expect(form.locator(".delivery-estimate strong").nth(1)).to_have_text("14,400 ₮")
    form.locator("input[name='customer']").fill("BOZA Browser Test")
    form.locator("input[name='phone']").fill("85000000")
    form.locator("button[type='submit']").click()
    expect(page.locator(".inquiry-actions")).to_have_count(0)
    form.locator("textarea[name='address']").fill("Test delivery address")
    form.locator("select[name='receipt']").select_option("organization")
    form.locator("button[type='submit']").click()
    link = page.locator(".inquiry-actions a").get_attribute("href")
    assert urlsplit(link).path == "bozamongolia@gmail.com"
    message = parse_qs(urlsplit(link).query)["body"][0]
    for part in ("BOZA Browser Test", "Test delivery address", "Улаанбаатар", "3,200", "14,400", "eBarimt: Байгууллага"):
        assert part in message

    visit(page, base, "/shopping-cart")
    expect(page.locator(".cart-line output")).to_have_text("2")
    page.locator(".cart-line").get_by_role("button", name="Сонгодог БОЗА. хасах").click()
    expect(page.locator(".empty")).to_be_visible()

    visit(page, base, "/products/20181/879083")
    purchase = page.locator(".purchase-row")
    purchase.get_by_role("button", name="Тоо нэмэх").click()
    purchase.get_by_role("button", name="Тоо нэмэх").click()
    purchase.locator("button.action").click()
    visit(page, base, "/checkout")
    expect(page.locator(".cart-summary .cart-total strong").first).to_have_text("57,600 ₮")
    expect(page.locator(".delivery-estimate strong").first).to_have_text("0 ₮")
    expect(page.locator(".delivery-estimate strong").nth(1)).to_have_text("57,600 ₮")

    visit(page, base, "/accounts/orders")
    assert page.locator("main a[href='https://bozamongolia.zochil.shop/accounts/orders']").count() == 1


def test_responsive(browser, base):
    for width, height, columns in ((1440, 960, 3), (1024, 800, 3), (768, 1024, 3), (390, 844, 2)):
        page = configured_page(browser, width, height)
        visit(page, base, "/")
        expect(page.get_by_role("heading", level=1)).to_contain_text("Байгалийн үр тарианы")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".hero-photo img").evaluate("img => img.decode().then(() => img.naturalWidth > 0)")
        assert page.locator(".hero-photo img").evaluate("img => getComputedStyle(img).animationName") == "none"
        page.evaluate("window.scrollTo(0, 530)")
        expect(page.locator(".site-header")).to_be_in_viewport()
        assert page.locator(".site-header").evaluate("header => header.getBoundingClientRect().top") == 0
        if width == 390:
            page.locator(".menu-button").click()
            page.locator(".mobile-nav a[href='/products']").click()
            page.wait_for_function("window.bozaHydrated === true")
        else:
            visit(page, base, "/products")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".product-grid").first.evaluate(
            "grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length"
        ) == columns
        page.close()


def main():
    catalog = json.loads(Path("data/catalog.json").read_text(encoding="utf-8"))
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
            test_catalog(page, base, catalog)
            test_checkout(page, base)
            page.close()
            test_responsive(browser, base)
            assert not errors, errors
    finally:
        if server:
            server.shutdown()

    print("PASS: seven BOZA items, package filters, photo zoom, cart, delivery estimate and threshold, receipt preference, newsletter request, order link and responsive layout.")


if __name__ == "__main__":
    main()
