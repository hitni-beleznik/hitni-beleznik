# Instructions for agents and contributors

- The product is for schools in Serbia: the UI is Serbian, Cyrillic by default, with a Latin toggle (Cyrillic→Latin transliteration). Code, comments and commits are in English.
- Independent tool: never copy code, images, logos or wording from any official e-register, and never present the app as official.
- Colours and sizes come only from tokens (design/tokens.json → design/tokens.css, design/tailwind-theme.css via `python3 design/gen_css.py`). No raw hex in components.
- Zero runtime network calls: no analytics, no external fonts or CDNs, no telemetry. Data stays on the device.
- Accessibility: keyboard, visible focus, labelled fields, touch targets of at least 44 px.
- Before a commit: `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm e2e`.
