# React examples

- [`index.html`](index.html) uses the `@bokeh/react` adapter to embed a standalone
  plot. See [`src/App.tsx`](src/App.tsx) and the [framework examples guide](../README.md).
- [`live.html`](live.html) borrows one live server document and independently
  places its roots. See the [live session guide](README-live.md) for ASGI and
  Tornado setup and usage.
- [`server.html`](server.html) uses `server_document(app_url, target)` to embed
  the whole application without a framework. It uses the same backend and
  [setup commands](README-live.md).
- [`mui.html`](mui.html) places two Bokeh charts and a forecast control inside
  a Material UI fulfillment dashboard with `mount(doc, targets, {host_theme: "mui"})`.
  Use the Light and Dark buttons to see the charts and control share the page's
  colors and typography independently of the system setting. The fulfillment
  callouts use the status color pairs, and the capacity threshold on the
  shipment chart shares the warning palette. Tab to the Forecast control to
  see the focus outline, then press Space to see the selected styling change.
  Run `npx vite` from this directory and open `/mui.html` on the development server.
