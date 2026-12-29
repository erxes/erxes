"""Exercise S cosmetics' public catalog and order inquiry. Requires Playwright Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import sys
from pathlib import Path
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
    page.wait_for_function("window.sCosmeticsReady === true")


def configured_page(browser, width, height):
    page = browser.new_page(viewport={"width": width, "height": height},
                            is_mobile=width < 500, has_touch=width < 500, reduced_motion="reduce")
    page.set_default_timeout(12000)
    page.add_init_script(
        """const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          save.call(this, key, value);
          if (key === 'scosmetics-cart') window.sCosmeticsReady = true;
        };"""
    )
    return page


def test_discovery(page, base):
    visit(page, base, "/")
    shortcuts = page.locator(".brand-shortcuts")
    expect(shortcuts.locator(".brand-shortcut")).to_have_count(14)
    expect(page.locator(".brand-panel")).to_have_count(0)
    preview = page.locator("#home-brand-products")
    expect(preview).to_be_hidden()
    moira = shortcuts.get_by_role("button", name="MOIRA", exact=True)
    moira.click()
    expect(moira).to_have_attribute("aria-expanded", "true")
    expect(preview.locator(".product-card")).to_have_count(4)
    expect(preview.locator(".product-brand")).to_have_text(["MOIRA"] * 4)
    expect(preview.locator("a[href='/products?brand=9211']")).to_be_visible()
    dermanique = shortcuts.get_by_role("button", name="DERMANIQUE", exact=True)
    dermanique.click()
    expect(moira).to_have_attribute("aria-expanded", "false")
    expect(preview.locator(".product-brand")).to_have_text(["DERMANIQUE"] * 4)
    dermanique.click()
    expect(preview).to_be_hidden()
    expect(page.locator(".hero-copy h1")).to_contain_text("Таны гоо сайхны шинэ ертөнц.")
    assert page.locator(".hero-image>img").evaluate("img => img.decode().then(() => img.naturalWidth > 0)")
    rail = page.locator(".product-rail")
    expect(rail.locator(".product-card")).to_have_count(12)
    page.get_by_role("button", name="Дараагийн бүтээгдэхүүн", exact=True).click()
    page.wait_for_function("document.querySelector('.product-rail').scrollLeft > 0")

    visit(page, base, "/brands/9211")
    expect(page.get_by_role("heading", level=1)).to_have_text("MOIRA")
    expect(page.locator(".brand-list .product-card")).to_have_count(12)
    page.locator(".brand-intro a[href='/products?brand=9211']").click()
    expect(page.locator(".filter-meta p")).to_contain_text("196")
    assert set(page.locator(".product-brand").all_text_contents()) == {"MOIRA"}

    visit(page, base, "/products")
    expect(page.locator(".filter-meta p")).to_contain_text("693")
    expect(page.locator(".product-card")).to_have_count(24)
    page.locator(".load-more button").click()
    expect(page.locator(".product-card")).to_have_count(48)

    search = page.locator(".search-field input")
    search.fill("Glow stay True cushion foundation")
    expect(page.locator(".product-card")).to_have_count(1)
    expect(page.locator(".product-brand")).to_have_text("INTO YOU")
    page.locator(".quick-button").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.locator(".purchase-row button.action")).to_be_disabled()
    dialog.locator(".variant-field select").select_option("3185122")
    expect(dialog.locator(".price strong")).to_have_text("68,000 ₮")
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)

    page.locator(".clear-button").click()
    page.locator(".filter-bar select").nth(1).select_option("265906")
    expect(page.get_by_role("heading", level=1)).to_have_text("SKIN CARE")
    page.locator(".filter-bar input[type='number']").first.fill("45000")
    page.locator(".filter-bar input[type='number']").nth(1).fill("42000")
    expect(page.get_by_role("alert")).to_be_visible()
    page.locator(".clear-button").click()
    page.locator(".stock-filter input").check()
    expect(page.locator(".product-card .stock").first).to_have_text("Бэлэн")
    visit(page, base, "/saled-products")
    expect(page.locator(".empty")).to_be_visible()


def test_checkout(page, base):
    visit(page, base, "/products/265902/1000750")
    add = page.locator(".purchase-row button.action")
    expect(add).to_be_disabled()
    page.locator(".variant-field select").select_option("3185122")
    expect(page.locator(".detail-copy .price strong")).to_have_text("68,000 ₮")
    page.locator(".detail-image img").evaluate("img => img.decode()")
    page.locator(".zoom-btn").click()
    expect(page.get_by_role("dialog").locator(".zoom-image")).to_be_visible()
    page.keyboard.press("Escape")
    add.click()
    expect(page.locator(".toast")).to_contain_text("Сагсанд нэмлээ")
    page.locator(".bag-icon").click()
    drawer = page.get_by_role("dialog")
    expect(drawer.locator(".cart-name a")).to_contain_text("GS01 - Glowy")
    drawer.get_by_role("button", name="Тоо нэмэх").click()
    expect(drawer.locator(".cart-line output")).to_have_text("2")
    expect(drawer.locator(".cart-total strong")).to_have_text("136,000 ₮")

    drawer.locator("a[href='/checkout']").click()
    page.wait_for_function("window.sCosmeticsReady === true")
    form = page.locator(".inquiry-form")
    expect(form.locator("select[name='delivery'] option:checked")).to_have_text("Улаанбаатар")
    expect(form.locator(".delivery-note")).to_contain_text("24-48 цаг")
    form.locator("input[name='customer']").fill("S cosmetics browser test")
    form.locator("input[name='phone']").fill("85000000")
    form.locator("button[type='submit']").click()
    expect(page.locator(".inquiry-actions")).to_have_count(0)
    form.locator("textarea[name='address']").fill("Test Ulaanbaatar delivery")
    form.locator("select[name='receipt']").select_option("organization")
    form.locator("button[type='submit']").click()
    link = page.locator(".inquiry-actions a").get_attribute("href")
    assert urlsplit(link).path == "scosmeticsmanager22@gmail.com"
    message = parse_qs(urlsplit(link).query)["body"][0]
    for part in ("S cosmetics browser test", "Test Ulaanbaatar delivery", "GS01 - Glowy", "136,000", "eBarimt: Байгууллага"):
        assert part in message
    assert "Хүргэлтийн төлбөр:" not in message

    visit(page, base, "/shopping-cart")
    expect(page.locator(".cart-line output")).to_have_text("2")
    page.locator(".cart-line button.icon-btn").click()
    expect(page.locator(".empty")).to_be_visible()
    visit(page, base, "/accounts/orders")
    assert page.locator("main a[href='https://scosmetics.mn/accounts/orders']").count() == 1


def test_responsive(browser, base):
    for width, height, columns in ((1440, 960, 4), (1024, 800, 4), (768, 1024, 3), (390, 844, 2)):
        page = configured_page(browser, width, height)
        visit(page, base, "/")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".hero-image>img").evaluate("img => getComputedStyle(img).animationName") == "none"
        if width == 390:
            page.locator(".menu-button").click()
            page.locator(".mobile-nav a[href='/products']").click()
            page.wait_for_function("window.sCosmeticsReady === true")
        else:
            visit(page, base, "/products")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".product-grid").first.evaluate(
            "grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length"
        ) == columns
        page.close()


def main():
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
            test_discovery(page, base)
            test_checkout(page, base)
            page.close()
            test_responsive(browser, base)
            assert not errors, errors
    finally:
        if server:
            server.shutdown()

    print("PASS: brand pages, bestseller carousel, search, filters, quick view, variant galleries, cart, delivery inquiry, receipt preference, order link and responsive layout.")


if __name__ == "__main__":
    main()
