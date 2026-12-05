# Caddy with the rate limit plugin. The standard Caddy build does not have it.
# All versions are pinned. Change the three Caddy versions together.
FROM caddy:2.10.2-builder AS build
RUN xcaddy build v2.10.2 \
    --with github.com/mholt/caddy-ratelimit@v0.1.0

FROM caddy:2.10.2
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
