export function createRateLimiter({
    windowMs = 15 * 60 * 1000,
    max = 20,
    message = "Too many requests. Please try again later.",
    keyGenerator = (req) => req.ip || req.socket?.remoteAddress || "unknown",
} = {}) {
    const hits = new Map();

    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits.entries()) {
            if (entry.resetAt <= now) {
                hits.delete(key);
            }
        }
    }, Math.max(windowMs, 60 * 1000));

    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    function middleware(req, res, next) {
        const now = Date.now();
        const key = String(keyGenerator(req));
        const current = hits.get(key);

        if (!current || current.resetAt <= now) {
            hits.set(key, {
                count: 1,
                resetAt: now + windowMs,
            });
            return next();
        }

        if (current.count >= max) {
            const retryAfterSec = Math.max(
                1,
                Math.ceil((current.resetAt - now) / 1000)
            );
            res.set("Retry-After", String(retryAfterSec));
            return res.status(429).json({
                success: false,
                message,
            });
        }

        current.count += 1;
        return next();
    }

    middleware.reset = () => {
        hits.clear();
    };

    return middleware;
}
