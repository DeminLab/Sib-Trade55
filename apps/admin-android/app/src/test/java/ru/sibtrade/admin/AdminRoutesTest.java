package ru.sibtrade.admin;

import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class AdminRoutesTest {
    @Test public void acceptsNotificationDestinations() {
        for (String path : new String[]{"/admin", "/admin/orders", "/admin/contacts", "/admin/quotes", "/admin/custom-requests"}) {
            assertEquals(path, AdminRoutes.safeAdminPath(path));
        }
    }

    @Test public void rejectsExternalAndTraversalPaths() {
        for (String path : new String[]{null, "", "//example.com", "https://example.com", "/admin/../account",
                "/admin%2forders", "/administrator", "/admin/orders?next=evil"}) {
            assertEquals("/admin", AdminRoutes.safeAdminPath(path));
        }
    }

    @Test public void initializesMissingCursor() throws Exception {
        assertEquals("/api/admin/mobile/notifications?initialize=true", AdminRoutes.notificationsPath(null, null));
        assertEquals("/api/admin/mobile/notifications?initialize=true", AdminRoutes.notificationsPath("", "id"));
    }

    @Test public void encodesCursorValues() throws Exception {
        assertEquals("/api/admin/mobile/notifications?afterAt=2026-12-28T10%3A00%3A00.000Z&afterId=a%2Fb",
                AdminRoutes.notificationsPath("2026-12-28T10:00:00.000Z", "a/b"));
    }

    @Test public void restrictsNavigationToTheConfiguredOrigin() {
        String production = "https://sib-trade55.ru";
        assertTrue(AdminRoutes.trustedNavigation(production + "/admin", production));
        assertTrue(AdminRoutes.trustedNavigation("https://www.sib-trade55.ru/admin", production));
        for (String url : new String[]{"http://sib-trade55.ru/admin", "https://sib-trade55.ru:444/admin",
                "https://sib-trade55.ru@example.com/admin", "https://example.com/admin"}) {
            assertFalse(AdminRoutes.trustedNavigation(url, production));
        }
        String local = "http://127.0.0.1:8080";
        assertTrue(AdminRoutes.trustedNavigation(local + "/admin", local));
        assertFalse(AdminRoutes.trustedNavigation("http://127.0.0.1:8081/admin", local));
        assertFalse(AdminRoutes.trustedNavigation(production + "/admin", local));
    }

    @Test public void recognizesOnlyTrustedLoginNavigation() {
        String base = "https://sib-trade55.ru";
        assertTrue(AdminRoutes.isLoginNavigation(base + "/auth/login?next=admin", base));
        assertFalse(AdminRoutes.isLoginNavigation(base + "/admin", base));
        assertFalse(AdminRoutes.isLoginNavigation("https://example.com/auth/login", base));
    }
}
