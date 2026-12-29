"""In CI (REQUIRE_BROWSER_TESTS=1) a skipped browser/accessibility test is a failure, so a broken install can never
silently turn the accessibility checks off. Locally they skip politely when Chromium or axe-core is missing."""
import os
import pytest


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    rep = outcome.get_result()
    if os.environ.get("REQUIRE_BROWSER_TESTS") == "1" and rep.skipped and any(
            k in str(rep.longrepr) for k in ("chromium", "axe-core", "playwright")):
        rep.outcome = "failed"
        rep.longrepr = f"browser test skipped in CI (not allowed): {rep.longrepr}"
