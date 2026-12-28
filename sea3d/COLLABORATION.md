# Blue Horizon - voyage development branch

This branch is an original, local single-player 3D voyage development build. Run a local HTTP server at the repository root, then open /sea3d/. HTML file double-click is not supported. The fixed Three.js 0.170.0 module is bundled; game rendering does not require a CDN.

Integrated modules: procedural ship and ocean, deterministic fictional weather, geographic game-map utilities, local victory state and accessible voyage UI. Discovery of the synthetic Atlantic navigation marker is currently the playable goal. Other victory targets and battle entry remain disabled until their actual game reducers are connected. Local prototype clock is accelerated, not a real 7/30-day multiplayer room. Map is approximate and never real navigation guidance. No payment or live multiplayer feature is included.

- node --test sea3d/systems/*.test.mjs
- Public reference: integration guides in sea3d/systems.
