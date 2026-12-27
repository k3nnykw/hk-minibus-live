# Minibus Live (69X & 58) — v2

Standalone light-mode iPhone/Android PWA showing **100% Pure-GPS** live ETAs for Hong Kong Green Minibus **69X** (Cyberport → Causeway Bay) and **58** (Aberdeen → Kennedy Town), sourced from the Hong Kong Transport Department (`data.etagmb.gov.hk`).

- **Zero timetable guesses:** buses still on the timetable (`Scheduled` / 未開出) are discarded, so every ETA shown is a real GPS-tracked minibus.
- **Real-time rush-hour insights:** detects bunching buses (≤ 90 s apart), live segment slowdowns, and stuck buses across polls, plus confidence ratings (High / Medium / Low) so you know how much to trust each ETA.
- **Auto-refreshes** every 25 seconds while open and pauses in the background.

## 4 Views
- **My Stop — 1. Clean Expanded:** your home stop for 69X & 58 with plain-English ETAs and confidence.
- **My Stop — 2. Decision Cards:** quick "which bus do I take?" cards with alerts.
- **Full Route — 3. Bus Timeline:** live buses positioned along the full route for any stop and direction.
- **Full Route — 4. Live Street Map:** road-snapped routes, live bus pins, and stop selection.

On iPhone, the 4 views are one thumb-tap away in the bottom tab bar (Expanded / Cards / Timeline / Map).

## Add to iPhone Home Screen
1. Open **https://k3nnykw.github.io/hk-minibus-live/** in **Safari**.
2. Tap **Share** (`↑`) → **Add to Home Screen** → **Add**.

## Live Traffic Map (Google Maps + Free Esri Fallback)
**4. Live Street Map** uses native Google Maps with a live traffic layer by default (via a referrer-restricted, daily-capped browser Maps JavaScript API key).
- Toggle **Light Streets** anytime in the top-right pill bar for the keyless Esri World Street Map, or tap `🔑` to toggle **Live Traffic** or enter your own optional override key (saved only in your device's `localStorage`).
- If Google Maps is unavailable or hits its daily free-tier cap, the map automatically falls back to free Light Streets (Esri).

## Privacy
No personal addresses, tower names, emails, or API keys are stored in this repository. Live GPS, traffic, and map requests go directly from your browser to the public Hong Kong government APIs and map tile providers.
