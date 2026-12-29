package ru.sibtrade.admin;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.net.URI;
import java.nio.charset.StandardCharsets;

final class AdminRoutes {
    private AdminRoutes() {}

    static String safeAdminPath(String path) {
        return path != null && path.matches("^/admin(?:/[a-zA-Z0-9_-]+)*$") ? path : "/admin";
    }

    static boolean trustedNavigation(String address, String base) {
        try {
            URI target = URI.create(address);
            URI origin = URI.create(base);
            if (target.getUserInfo() != null || target.getHost() == null) return false;
            if (origin.getHost().equals("sib-trade55.ru") && "https".equals(origin.getScheme())) {
                return "https".equals(target.getScheme()) && (target.getPort() == -1 || target.getPort() == 443)
                        && ("sib-trade55.ru".equals(target.getHost()) || "www.sib-trade55.ru".equals(target.getHost()));
            }
            return origin.getScheme().equals(target.getScheme()) && origin.getHost().equals(target.getHost())
                    && origin.getPort() == target.getPort();
        } catch (IllegalArgumentException | NullPointerException error) { return false; }
    }

    static boolean isLoginNavigation(String address, String base) {
        if (!trustedNavigation(address, base)) return false;
        try { return "/auth/login".equals(URI.create(address).getPath()); }
        catch (IllegalArgumentException | NullPointerException error) { return false; }
    }

    static String notificationsPath(String afterAt, String afterId) throws UnsupportedEncodingException {
        String base = "/api/admin/mobile/notifications";
        if (afterAt == null || afterAt.isEmpty()) return base + "?initialize=true";
        return base + "?afterAt=" + URLEncoder.encode(afterAt, StandardCharsets.UTF_8.name())
                + "&afterId=" + URLEncoder.encode(afterId == null ? "" : afterId, StandardCharsets.UTF_8.name());
    }
}
