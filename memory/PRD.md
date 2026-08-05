# WeFly — Product Requirements Document (MVP)

## Vision
Democratizzare la mobilità giovanile europea con un'app mobile gratuita che genera itinerari di viaggio personalizzati tramite AI per Gen Z & Millennials (18-35 anni).

## Target
- Studenti universitari
- Giovani lavoratori
- Appassionati di viaggi low-cost / aviazione

## Core Features (MVP + v1.1)
1. **Login Google (Emergent OAuth)** — accesso rapido, sessione 7 giorni con Bearer token.
2. **Explore Feed** — destinazioni trending (Paris, Tokyo, Lisbon, Barcelona, Reykjavík) + **11 partner deals**: Booking.com, Expedia, Skyscanner, GetYourGuide, FlixBus, GoOpti, Tripadvisor, Amazon, Revolut, Saily, NordVPN.
3. **AI Itinerary Generator** — form: destinazione, città partenza, durata (1-14 giorni), budget (Backpacker/Smart/Premium), interessi, **lingua**. Genera itinerario giorno-per-giorno con Gemini 3 Flash in **5 lingue** (EN/IT/ES/FR/DE).
4. **Trip Essentials** — ogni itinerario include automaticamente **5 servizi essenziali** cliccabili con link affiliate: alloggio (Booking.com), trasporto (Skyscanner/FlixBus), tour (GetYourGuide), connettività (Saily), portafoglio (Revolut).
5. **Affiliate Links su ogni attività** — ogni voce del programma ha partner e URL affiliate pre-compilato basato sulla categoria (food→Tripadvisor, tour→GetYourGuide, transport→Skyscanner/FlixBus, transfer→GoOpti, shopping→Amazon).
6. **Itinerary Detail** — Boarding Pass card + Trip Essentials + timeline verticale con badge partner cliccabile su ogni attività.
7. **Saved Trips** — utente loggato salva/rimuove itinerari.
8. **Profile** — avatar Google, statistiche, **language switcher (5 lingue)** con modal bottom-sheet, logout.

## i18n
- Detezione automatica lingua browser/device (fallback EN)
- Persistenza scelta utente via storage
- 5 lingue supportate: 🇬🇧 English · 🇮🇹 Italiano · 🇪🇸 Español · 🇫🇷 Français · 🇩🇪 Deutsch
- La lingua è passata al backend che istruisce Gemini a generare i contenuti localizzati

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
