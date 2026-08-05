# WeFly — Product Requirements Document (MVP)

## Vision
Democratizzare la mobilità giovanile europea con un'app mobile gratuita che genera itinerari di viaggio personalizzati tramite AI per Gen Z & Millennials (18-35 anni).

## Target
- Studenti universitari
- Giovani lavoratori
- Appassionati di viaggi low-cost / aviazione

## Core Features (MVP + v1.1 + v1.2 + v1.3)
1. **Login Google (Emergent OAuth)** — accesso rapido, sessione 7 giorni con Bearer token.
2. **Explore Feed** — destinazioni trending + **11 partner deals** + **Group Trips carousel** (4 pacchetti featured).
3. **AI Itinerary Generator** — form: destinazione, città partenza, durata, budget, interessi, lingua. **Single-city OR Road Trip multi-tappa**.
4. **Road Trip multi-tappa** — 2-6 tappe con giorni-per-tappa, AI genera itinerario multi-città con **FlixBus tratte** tra tappe (con affiliate URL).
5. **Trip Essentials + Affiliate Links** su ogni itinerario/attività (11 partner: Booking, Expedia, Skyscanner, GetYourGuide, FlixBus, GoOpti, Tripadvisor, Amazon, Revolut, Saily, NordVPN).
6. **Community Trips** 🆕 — sezione dedicata dove gli utenti creano viaggi di gruppo aperti a sconosciuti (Tablo-style). Crea/lista/dettaglio/join/leave, vibes (chill/party/cultural/adventure), avatar stack partecipanti, spots-left counter.
7. **Group Packages ready-to-buy** 🆕 — 6 pacchetti curati (Interrail Balkans, Amalfi Coast, Iceland Ring Road, Barcelona Beach, Lisbon Nomad, Alps Ski) con **Stripe Checkout** (test mode) + booking status polling.
8. **Itinerary Detail** — Boarding Pass card + Trip Essentials + timeline verticale con badge partner cliccabile.
9. **Saved Trips** — utente loggato salva/rimuove itinerari.
10. **Profile** — avatar Google, statistiche, **language switcher (5 lingue)**, logout.

## i18n
- 5 lingue supportate: 🇬🇧 English · 🇮🇹 Italiano · 🇪🇸 Español · 🇫🇷 Français · 🇩🇪 Deutsch
- Detezione automatica lingua + persistenza scelta utente

## Backend API endpoints
- Community: POST /api/community/trips, GET /api/community/trips (public + auth), GET /api/community/trips/{id}, /join, /leave, /mine
- Road Trip: POST /api/road-trips/generate (multi-stop AI)
- Packages: GET /api/packages, GET /api/packages/{id}
- Payments: POST /api/payments/checkout-session, GET /api/stripe/return, POST /api/stripe/webhook, GET /api/stripe/mock-checkout/{id} (dev fallback), GET /api/bookings/{id}, GET /api/bookings/mine/list

## Design System
- **Palette**: Deep Graphite `#0B1120` + Cockpit Yellow `#EAB308` + Slate surfaces
- **Typography**: Avenir Next / sans-serif-medium (display), Menlo/monospace (metadata)
- **Motif**: Boarding pass card con perforazioni e barcode, ticket-style, aviation-inspired
- **Navigation**: Bottom tabs (Explore, Generate, Saved, Profile) + Stack per detail

## Tech Stack
- **Backend**: FastAPI + Motor (MongoDB async) + emergentintegrations (Gemini 3 Flash) + httpx
- **Frontend**: Expo SDK 54 + expo-router + react-native-safe-area-context + expo-image + expo-blur + expo-linear-gradient + expo-web-browser + expo-secure-store
- **Auth**: Emergent Google OAuth (session_id → session_token exchange server-side)
- **LLM**: Gemini 3 Flash via Emergent Universal Key
- **DB**: MongoDB collections `users`, `user_sessions` (TTL), `itineraries`

## Backend API
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | /api/ | – | health |
| POST | /api/auth/session | – | exchange session_id for Bearer |
| GET | /api/auth/me | Bearer | current user |
| POST | /api/auth/logout | Bearer | destroy session |
| GET | /api/explore/trending | – | curated destinations |
| GET | /api/explore/deals | – | partner deals |
| POST | /api/itineraries/generate | optional | AI generate + persist |
| GET | /api/itineraries/{id} | – | retrieve |
| POST | /api/itineraries/save | Bearer | mark saved & link to user |
| DELETE | /api/itineraries/{id} | Bearer | unsave |
| GET | /api/itineraries/mine/list | Bearer | list user's saved |

## Monetization
- Affiliate deep links to Booking.com, GetYourGuide, Omio (mock URLs for MVP, real affiliate IDs future step)
- Sponsored featured placement in Explore feed (future)

## Roadmap
- **v1 (this MVP)**: Login, Generate, Save, Explore, Deals
- **v2**: Sponsored placements, real affiliate tracking, share itinerary, blog integration
- **v3**: Group trips, currency selector, in-app payments, push notifications
