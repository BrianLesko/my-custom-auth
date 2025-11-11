const { RateLimiterMemory } = require("rate-limiter-flexible");

// Default rate limiter for backwards compatibility (5 requests per minute)
const defaultRateLimiter = new RateLimiterMemory({
  points: 5,
  duration: 60,
});

// Default middleware function for backwards compatibility
const defaultRateLimiterMiddleware = (req, res, next) => {
  // Get client IP address with fallbacks
  const clientIP =
    req.socket?.remoteAddress ||
    req.connection?.remoteAddress ||
    req.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.headers?.["x-real-ip"] ||
    "127.0.0.1"; // fallback to localhost

  defaultRateLimiter
    .consume(clientIP)
    .then(() => {
      next();
    })
    .catch(() => {
      res.writeHead(429, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Too Many Requests" }));
    });
};

// Factory function to create rate limiter middleware with configurable limits
const createRateLimiterMiddleware = (requestsPerMinute = 5) => {
  const rateLimiter = new RateLimiterMemory({
    points: requestsPerMinute,
    duration: 60, // 60 seconds = 1 minute
  });

  return (req, res, next) => {
    // Get client IP address with fallbacks
    const clientIP =
      req.socket?.remoteAddress ||
      req.connection?.remoteAddress ||
      req.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() ||
      req.headers?.["x-real-ip"] ||
      "127.0.0.1"; // fallback to localhost

    rateLimiter
      .consume(clientIP)
      .then(() => {
        next();
      })
      .catch(() => {
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "Too Many Requests",
            message: `Rate limit exceeded. Maximum ${requestsPerMinute} requests per minute allowed.`,
          })
        );
      });
  };
};

// Backwards compatible export: can be used directly as middleware OR as a factory function
const middlewareExport = function (reqOrRequestsPerMinute, res, next) {
  // If called with 3 arguments (req, res, next), use as direct middleware
  if (arguments.length === 3 && res && next) {
    return defaultRateLimiterMiddleware(reqOrRequestsPerMinute, res, next);
  }
  // If called with 1 or 0 arguments, use as factory function
  else {
    return createRateLimiterMiddleware(reqOrRequestsPerMinute);
  }
};

module.exports = middlewareExport;
