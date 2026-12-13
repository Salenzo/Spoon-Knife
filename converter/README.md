# Subscription formats

Cloudflare Pages serves one URL per existing numeric alias at `/sub/<id>`.
The default uses the User-Agent. For clients that send a generic User-Agent,
append `?format=qx`, `?format=shadowrocket` or `?format=clash`.
Existing `/docs/<id>.yml` paths are unchanged. GitHub Pages only serves static files.

- Clash and unknown clients receive the full original YAML.
- Shadowrocket receives a proxies-only YAML subscription.
- Quantumult X receives native node lines. Disable any additional resource parser for this URL.
  TLS certificate verification remains enabled. Endpoints with invalid certificates may fail.
  Conversion targets the current feed's VMess WS, AnyTLS, Hysteria2 and plain Shadowsocks.
- Both node lists put OpenAI names first. Failover is a separate client policy.

The worker only reads the matching static asset in this deployment. It never accepts
an upstream URL. Missing aliases and expired subscriptions cannot select a different feed.
No access control is added to the existing public assets.

The upstream publisher supplies static aliases under docs: <id>.yml,
<id>-sr.yml and <id>-qx.txt. GitHub Pages serves these at its site root.
The root Worker only selects an asset. No build step is required.
