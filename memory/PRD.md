# WeFly — Product Requirements Document (MVP)

## Vision
Democratizzare la mobilità giovanile europea con un'app mobile gratuita che genera itinerari di viaggio personalizzati tramite AI per Gen Z & Millennials (18-35 anni).

## Target
- Studenti universitari
- Giovani lavoratori
- Appassionati di viaggi low-cost / aviazione

## Core Features (MVP)
1. **Login Google (Emergent OAuth)** — accesso rapido, sessione 7 giorni con Bearer token.
2. **Explore Feed** — destinazioni trending (Paris, Tokyo, Lisbon, Barcelona, Reykjavík) + partner deals (Booking, GetYourGuide, Omio).
3. **AI Itinerary Generator** — form: destinazione, città partenza, durata (1-14 giorni), budget (Backpacker/Smart/Premium), interessi. Genera itinerario giorno-per-giorno con Gemini 3 Flash.
4. **Itinerary Detail** — Boarding Pass card + timeline verticale attività per giorno con orari, categorie, costi in EUR.
5. **Saved Trips** — utente loggato salva/rimuove itinerari, li rivede in libreria.
6. **Profile** — avatar Google, statistiche viaggi, logout.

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
