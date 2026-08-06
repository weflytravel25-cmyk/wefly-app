import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import * as Localization from "expo-localization";
import { storage } from "@/src/utils/storage";

export type Lang = "en" | "it" | "es" | "fr" | "de";

export const LANGS: { code: Lang; label: string; flag: string }[] = [
  { code: "en", label: "English", flag: "🇬🇧" },
  { code: "it", label: "Italiano", flag: "🇮🇹" },
  { code: "es", label: "Español", flag: "🇪🇸" },
  { code: "fr", label: "Français", flag: "🇫🇷" },
  { code: "de", label: "Deutsch", flag: "🇩🇪" },
];

type Dict = Record<string, string>;

const en: Dict = {
  // Login
  "login.brand": "WEFLY",
  "login.tagline": "I, You, WeFly",
  "login.title": "Ready for\ntakeoff?",
  "login.subtitle": "AI-crafted itineraries. Student prices. Zero fluff.",
  "login.google": "Continue with Google",
  "login.footer": "WF · GATE 24 · 07:35",

  // Onboarding
  "onboarding.title": "Travel your way, together.",
  "onboarding.subtitle": "AI itineraries, group trips with new friends, and ready-to-book adventures — all in one app.",
  "onboarding.f1.title": "AI trip designer",
  "onboarding.f1.sub": "Personalized day-by-day plans in seconds",
  "onboarding.f2.title": "Community trips",
  "onboarding.f2.sub": "Join fellow travelers on shared adventures",
  "onboarding.f3.title": "Curated group packages",
  "onboarding.f3.sub": "Ready-to-book experiences at Gen Z prices",
  "onboarding.cta": "Get started",
  "onboarding.legal": "By continuing you accept our Terms & Privacy",

  // Tabs
  "tab.explore": "Explore",
  "tab.generate": "Generate",
  "tab.saved": "Saved",
  "tab.profile": "Profile",

  // Explore
  "explore.welcome": "WELCOME ABOARD",
  "explore.greet": "Hi {name} ✈",
  "explore.gate": "GATE",
  "explore.hero.kicker": "AI TRIP DESIGNER",
  "explore.hero.title": "Your next\nflight plan.",
  "explore.hero.cta": "Powered by Gemini AI",
  "explore.trending.title": "Trending routes",
  "explore.trending.subtitle": "Where students are flying now",
  "explore.deals.title": "Partner deals",
  "explore.deals.subtitle": "Handpicked for Gen Z travelers",

  // Generate
  "gen.kicker": "WEFLY · AI FLIGHT PLANNER",
  "gen.title": "Design your\nnext trip.",
  "gen.field.dest": "Destination",
  "gen.ph.dest": "e.g. Lisbon, Tokyo, Barcelona",
  "gen.field.dep": "Departure city (optional)",
  "gen.ph.dep": "e.g. Milan",
  "gen.field.dur": "Duration (days)",
  "gen.field.dates": "Travel dates (approx.)",
  "gen.ph.dates": "e.g. June 2026 or 10-17 June",
  "gen.field.budget": "Cabin class (budget)",
  "gen.budget.backpacker": "Backpacker",
  "gen.budget.smart": "Smart",
  "gen.budget.premium": "Premium",
  "gen.field.interests": "Interests",
  "gen.interest.food": "Food",
  "gen.interest.nightlife": "Nightlife",
  "gen.interest.culture": "Culture",
  "gen.interest.nature": "Nature",
  "gen.interest.shopping": "Shopping",
  "gen.interest.adventure": "Adventure",
  "gen.interest.history": "History",
  "gen.interest.art": "Art",
  "gen.cta": "Generate Flight Plan",
  "gen.loading": "Calculating route…",
  "gen.error": "Turbulence detected. Retry.",

  // Itinerary detail
  "itin.header": "Flight plan",
  "itin.summary": "YOUR TRIP",
  "itin.day": "DAY",
  "itin.essentials": "TRIP ESSENTIALS",
  "itin.essentials.sub": "Book everything in one tap",
  "itin.book": "Book",
  "itin.footer": "AI-generated with Gemini · Prices are estimates",
  "itin.refine.title": "Modify with AI",
  "itin.refine.ph": "e.g. make day 2 more chill, replace lunch with a cheaper spot…",
  "itin.refine.send": "Send",
  "itin.refine.thinking": "AI is updating your trip…",

  // Saved
  "saved.kicker": "MY FLIGHT LOG",
  "saved.title": "Saved trips",
  "saved.empty.title": "No flights scheduled",
  "saved.empty.text": "Generate your first AI itinerary and save it here to always keep it handy.",
  "saved.empty.cta": "Generate a trip",

  // Profile
  "profile.kicker": "PASSENGER PROFILE",
  "profile.log": "FLIGHT LOG",
  "profile.stat.trips": "Saved trips",
  "profile.stat.dest": "Destinations",
  "profile.stat.plans": "AI plans",
  "profile.pref": "Preferences",
  "profile.lang": "Language",
  "profile.currency": "Currency",
  "profile.privacy": "Privacy",
  "profile.privacy.value": "Managed",
  "profile.logout": "Log out",
  "profile.langpicker.title": "Choose your language",

  // Community
  "community.title": "Community",
  "community.subtitle": "Travel with strangers, come back with friends",
  "community.empty.title": "No trips yet",
  "community.empty.text": "Be the first to create a group trip — meet like-minded travelers.",
  "community.create": "Create trip",
  "community.spots": "{n} spots left",
  "community.full": "Full",
  "community.join": "Join trip",
  "community.leave": "Leave trip",
  "community.joined": "You're in",
  "community.by": "By",
  "community.dates": "Dates",
  "community.vibe": "Vibe",
  "community.description": "About this trip",
  "community.participants": "Travelers ({n})",
  "community.new.title": "New trip",
  "community.form.title": "Title",
  "community.form.title.ph": "e.g. Lisbon Surf Week",
  "community.form.dest": "Destination",
  "community.form.dest.ph": "e.g. Lisbon",
  "community.form.start": "Start date",
  "community.form.end": "End date",
  "community.form.max": "Max travelers",
  "community.form.description": "Description",
  "community.form.description.ph": "Tell others about your trip vibe, plans, expectations",
  "community.form.vibe": "Vibe",
  "community.vibe.chill": "Chill",
  "community.vibe.party": "Party",
  "community.vibe.cultural": "Cultural",
  "community.vibe.adventure": "Adventure",
  "community.form.submit": "Publish trip",

  // Road trip
  "roadtrip.tab": "Road trip",
  "roadtrip.single.tab": "Single city",
  "roadtrip.title": "Multi-stop road trip",
  "roadtrip.stops": "Your stops",
  "roadtrip.add.stop": "Add stop",
  "roadtrip.days": "days",
  "roadtrip.cta": "Generate Road Trip",

  // Packages
  "packages.title": "Group trips",
  "packages.subtitle": "Ready-to-book adventures",
  "packages.see.all": "See all",
  "packages.spots.left": "{n} spots left",
  "packages.book.now": "Book now",
  "packages.highlights": "What's included",
  "packages.checkout.email": "Billing email",
  "packages.checkout.cta": "Proceed to payment",
  "packages.booking.confirmed": "Booking confirmed!",
  "packages.booking.pending": "Confirming your booking…",
  "packages.booking.failed": "Payment failed",

  // Flight Price Monitor
  "flights.title": "Flight price monitor",
  "flights.subtitle": "AI tells you when to book",
  "flights.form.origin": "From",
  "flights.form.origin.ph": "e.g. Milan",
  "flights.form.destination": "To",
  "flights.form.destination.ph": "e.g. Barcelona",
  "flights.form.month": "Travel month",
  "flights.form.month.ph": "e.g. June 2026",
  "flights.form.cta": "Check price",
  "flights.result.current": "Current price",
  "flights.result.low": "30-day low",
  "flights.result.high": "30-day high",
  "flights.result.avg": "Avg",
  "flights.result.history": "PRICE HISTORY · LAST 30 DAYS",
  "flights.result.reasons": "Why",
  "flights.result.best.day": "Booking tip",
  "flights.action.BUY_NOW": "BUY NOW",
  "flights.action.WAIT": "WAIT",
  "flights.action.WATCH": "MONITOR",
  "flights.book.cta": "Search on Skyscanner",
  "flights.watch.add": "Add to watchlist",
  "flights.watch.added": "Added to watchlist",
  "flights.trend.rising": "Rising",
  "flights.trend.falling": "Falling",
  "flights.trend.stable": "Stable",
  "explore.flights.card.title": "Prices going up?",
  "explore.flights.card.sub": "Let AI tell you when to book",
  "explore.flights.card.cta": "Monitor prices",
};

const it: Dict = {
  "login.brand": "WEFLY",
  "login.tagline": "I, You, WeFly",
  "login.title": "Pronto al\ndecollo?",
  "login.subtitle": "Itinerari con AI. Prezzi da studente. Zero fronzoli.",
  "login.google": "Continua con Google",
  "login.footer": "WF · GATE 24 · 07:35",

  "onboarding.title": "Viaggia a modo tuo, insieme.",
  "onboarding.subtitle": "Itinerari AI, viaggi di gruppo con nuovi amici e avventure pronte da prenotare — tutto in un'app.",
  "onboarding.f1.title": "AI trip designer",
  "onboarding.f1.sub": "Piani giornalieri personalizzati in secondi",
  "onboarding.f2.title": "Viaggi community",
  "onboarding.f2.sub": "Unisciti ad altri viaggiatori nelle avventure condivise",
  "onboarding.f3.title": "Pacchetti di gruppo curati",
  "onboarding.f3.sub": "Esperienze pronte da prenotare a prezzi Gen Z",
  "onboarding.cta": "Inizia",
  "onboarding.legal": "Continuando accetti Termini e Privacy",

  "tab.explore": "Esplora",
  "tab.generate": "Crea",
  "tab.saved": "Salvati",
  "tab.profile": "Profilo",

  "explore.welcome": "BENVENUTO A BORDO",
  "explore.greet": "Ciao {name} ✈",
  "explore.gate": "GATE",
  "explore.hero.kicker": "AI TRIP DESIGNER",
  "explore.hero.title": "Il tuo\nprossimo volo.",
  "explore.hero.cta": "Powered by Gemini AI",
  "explore.trending.title": "Rotte del momento",
  "explore.trending.subtitle": "Dove viaggiano gli studenti ora",
  "explore.deals.title": "Offerte partner",
  "explore.deals.subtitle": "Selezionate per i Gen Z",

  "gen.kicker": "WEFLY · AI FLIGHT PLANNER",
  "gen.title": "Crea il tuo\nprossimo viaggio.",
  "gen.field.dest": "Destinazione",
  "gen.ph.dest": "es. Lisbona, Tokyo, Barcellona",
  "gen.field.dep": "Città di partenza (opzionale)",
  "gen.ph.dep": "es. Milano",
  "gen.field.dur": "Durata (giorni)",
  "gen.field.dates": "Date del viaggio (indicative)",
  "gen.ph.dates": "es. Giugno 2026 o 10-17 Giugno",
  "gen.field.budget": "Classe (budget)",
  "gen.budget.backpacker": "Backpacker",
  "gen.budget.smart": "Smart",
  "gen.budget.premium": "Premium",
  "gen.field.interests": "Interessi",
  "gen.interest.food": "Cibo",
  "gen.interest.nightlife": "Vita notturna",
  "gen.interest.culture": "Cultura",
  "gen.interest.nature": "Natura",
  "gen.interest.shopping": "Shopping",
  "gen.interest.adventure": "Avventura",
  "gen.interest.history": "Storia",
  "gen.interest.art": "Arte",
  "gen.cta": "Genera Piano di Volo",
  "gen.loading": "Calcolo la rotta…",
  "gen.error": "Turbolenza rilevata. Riprova.",

  "itin.header": "Piano di volo",
  "itin.summary": "IL TUO VIAGGIO",
  "itin.day": "GIORNO",
  "itin.essentials": "ESSENZIALI DEL VIAGGIO",
  "itin.essentials.sub": "Prenota tutto con un tap",
  "itin.book": "Prenota",
  "itin.footer": "Generato con Gemini · Prezzi indicativi",
  "itin.refine.title": "Modifica con l'AI",
  "itin.refine.ph": "es. rendi il giorno 2 più chill, cambia il pranzo con un posto più economico…",
  "itin.refine.send": "Invia",
  "itin.refine.thinking": "L'AI sta aggiornando il viaggio…",

  "saved.kicker": "IL MIO REGISTRO DI VOLO",
  "saved.title": "Viaggi salvati",
  "saved.empty.title": "Nessun volo in programma",
  "saved.empty.text": "Genera il tuo primo itinerario AI e salvalo qui per averlo sempre a portata di mano.",
  "saved.empty.cta": "Crea un viaggio",

  "profile.kicker": "PROFILO PASSEGGERO",
  "profile.log": "REGISTRO DI VOLO",
  "profile.stat.trips": "Viaggi salvati",
  "profile.stat.dest": "Destinazioni",
  "profile.stat.plans": "Piani AI",
  "profile.pref": "Preferenze",
  "profile.lang": "Lingua",
  "profile.currency": "Valuta",
  "profile.privacy": "Privacy",
  "profile.privacy.value": "Gestita",
  "profile.logout": "Esci",
  "profile.langpicker.title": "Scegli la lingua",

  "community.title": "Community",
  "community.subtitle": "Viaggia con sconosciuti, torna con amici",
  "community.empty.title": "Nessun viaggio ancora",
  "community.empty.text": "Sii il primo a creare un viaggio di gruppo — trova viaggiatori affini.",
  "community.create": "Crea viaggio",
  "community.spots": "{n} posti liberi",
  "community.full": "Pieno",
  "community.join": "Unisciti",
  "community.leave": "Esci dal viaggio",
  "community.joined": "Sei dentro",
  "community.by": "Creato da",
  "community.dates": "Date",
  "community.vibe": "Vibe",
  "community.description": "Info sul viaggio",
  "community.participants": "Partecipanti ({n})",
  "community.new.title": "Nuovo viaggio",
  "community.form.title": "Titolo",
  "community.form.title.ph": "es. Lisbon Surf Week",
  "community.form.dest": "Destinazione",
  "community.form.dest.ph": "es. Lisbona",
  "community.form.start": "Data inizio",
  "community.form.end": "Data fine",
  "community.form.max": "Max partecipanti",
  "community.form.description": "Descrizione",
  "community.form.description.ph": "Racconta il tuo viaggio: vibe, programma, aspettative",
  "community.form.vibe": "Vibe",
  "community.vibe.chill": "Chill",
  "community.vibe.party": "Party",
  "community.vibe.cultural": "Culturale",
  "community.vibe.adventure": "Avventura",
  "community.form.submit": "Pubblica",

  "roadtrip.tab": "Road trip",
  "roadtrip.single.tab": "Città singola",
  "roadtrip.title": "Road trip multi-tappa",
  "roadtrip.stops": "Le tue tappe",
  "roadtrip.add.stop": "Aggiungi tappa",
  "roadtrip.days": "giorni",
  "roadtrip.cta": "Genera Road Trip",

  "packages.title": "Viaggi di gruppo",
  "packages.subtitle": "Avventure pronte da prenotare",
  "packages.see.all": "Vedi tutti",
  "packages.spots.left": "{n} posti liberi",
  "packages.book.now": "Prenota",
  "packages.highlights": "Cosa è incluso",
  "packages.checkout.email": "Email di fatturazione",
  "packages.checkout.cta": "Vai al pagamento",
  "packages.booking.confirmed": "Prenotazione confermata!",
  "packages.booking.pending": "Confermiamo la prenotazione…",
  "packages.booking.failed": "Pagamento fallito",

  "flights.title": "Monitor prezzi voli",
  "flights.subtitle": "L'AI ti dice quando prenotare",
  "flights.form.origin": "Da",
  "flights.form.origin.ph": "es. Milano",
  "flights.form.destination": "A",
  "flights.form.destination.ph": "es. Barcellona",
  "flights.form.month": "Mese del viaggio",
  "flights.form.month.ph": "es. Giugno 2026",
  "flights.form.cta": "Controlla prezzo",
  "flights.result.current": "Prezzo attuale",
  "flights.result.low": "Min 30 gg",
  "flights.result.high": "Max 30 gg",
  "flights.result.avg": "Media",
  "flights.result.history": "STORICO PREZZI · ULTIMI 30 GIORNI",
  "flights.result.reasons": "Perché",
  "flights.result.best.day": "Consiglio prenotazione",
  "flights.action.BUY_NOW": "ACQUISTA ORA",
  "flights.action.WAIT": "ASPETTA",
  "flights.action.WATCH": "MONITORA",
  "flights.book.cta": "Cerca su Skyscanner",
  "flights.watch.add": "Aggiungi alla watchlist",
  "flights.watch.added": "Aggiunto alla watchlist",
  "flights.trend.rising": "In salita",
  "flights.trend.falling": "In discesa",
  "flights.trend.stable": "Stabile",
  "explore.flights.card.title": "Prezzi in aumento?",
  "explore.flights.card.sub": "Fatti dire dall'AI quando prenotare",
  "explore.flights.card.cta": "Monitora i prezzi",
};

const es: Dict = {
  "login.brand": "WEFLY",
  "login.tagline": "I, You, WeFly",
  "login.title": "¿Listo para\ndespegar?",
  "login.subtitle": "Itinerarios con IA. Precios de estudiante. Cero relleno.",
  "login.google": "Continuar con Google",
  "login.footer": "WF · GATE 24 · 07:35",

  "tab.explore": "Explorar",
  "tab.generate": "Crear",
  "tab.saved": "Guardados",
  "tab.profile": "Perfil",

  "explore.welcome": "BIENVENIDO A BORDO",
  "explore.greet": "Hola {name} ✈",
  "explore.gate": "GATE",
  "explore.hero.kicker": "AI TRIP DESIGNER",
  "explore.hero.title": "Tu próximo\nplan de vuelo.",
  "explore.hero.cta": "Powered by Gemini AI",
  "explore.trending.title": "Rutas del momento",
  "explore.trending.subtitle": "Adónde vuelan los estudiantes",
  "explore.deals.title": "Ofertas partner",
  "explore.deals.subtitle": "Elegidas para Gen Z",

  "gen.kicker": "WEFLY · AI FLIGHT PLANNER",
  "gen.title": "Diseña tu\npróximo viaje.",
  "gen.field.dest": "Destino",
  "gen.ph.dest": "ej. Lisboa, Tokio, Barcelona",
  "gen.field.dep": "Ciudad de origen (opcional)",
  "gen.ph.dep": "ej. Madrid",
  "gen.field.dur": "Duración (días)",
  "gen.field.budget": "Clase (presupuesto)",
  "gen.budget.backpacker": "Mochilero",
  "gen.budget.smart": "Smart",
  "gen.budget.premium": "Premium",
  "gen.field.interests": "Intereses",
  "gen.interest.food": "Comida",
  "gen.interest.nightlife": "Vida nocturna",
  "gen.interest.culture": "Cultura",
  "gen.interest.nature": "Naturaleza",
  "gen.interest.shopping": "Compras",
  "gen.interest.adventure": "Aventura",
  "gen.interest.history": "Historia",
  "gen.interest.art": "Arte",
  "gen.cta": "Generar Plan de Vuelo",
  "gen.loading": "Calculando ruta…",
  "gen.error": "Turbulencia detectada. Reintenta.",

  "itin.header": "Plan de vuelo",
  "itin.summary": "TU VIAJE",
  "itin.day": "DÍA",
  "itin.essentials": "ESENCIALES DEL VIAJE",
  "itin.essentials.sub": "Reserva todo con un toque",
  "itin.book": "Reservar",
  "itin.footer": "Generado con Gemini · Precios estimados",

  "saved.kicker": "MI DIARIO DE VUELO",
  "saved.title": "Viajes guardados",
  "saved.empty.title": "Sin vuelos programados",
  "saved.empty.text": "Genera tu primer itinerario IA y guárdalo aquí para tenerlo siempre a mano.",
  "saved.empty.cta": "Crear un viaje",

  "profile.kicker": "PERFIL DEL PASAJERO",
  "profile.log": "DIARIO DE VUELO",
  "profile.stat.trips": "Viajes guardados",
  "profile.stat.dest": "Destinos",
  "profile.stat.plans": "Planes IA",
  "profile.pref": "Preferencias",
  "profile.lang": "Idioma",
  "profile.currency": "Divisa",
  "profile.privacy": "Privacidad",
  "profile.privacy.value": "Gestionada",
  "profile.logout": "Cerrar sesión",
  "profile.langpicker.title": "Elige el idioma",
};

const fr: Dict = {
  "login.brand": "WEFLY",
  "login.tagline": "I, You, WeFly",
  "login.title": "Prêt au\ndécollage ?",
  "login.subtitle": "Itinéraires IA. Prix étudiants. Zéro superflu.",
  "login.google": "Continuer avec Google",
  "login.footer": "WF · GATE 24 · 07:35",

  "tab.explore": "Explorer",
  "tab.generate": "Créer",
  "tab.saved": "Sauvés",
  "tab.profile": "Profil",

  "explore.welcome": "BIENVENUE À BORD",
  "explore.greet": "Salut {name} ✈",
  "explore.gate": "GATE",
  "explore.hero.kicker": "AI TRIP DESIGNER",
  "explore.hero.title": "Ton prochain\nplan de vol.",
  "explore.hero.cta": "Powered by Gemini AI",
  "explore.trending.title": "Destinations du moment",
  "explore.trending.subtitle": "Où voyagent les étudiants",
  "explore.deals.title": "Offres partenaires",
  "explore.deals.subtitle": "Sélection Gen Z",

  "gen.kicker": "WEFLY · AI FLIGHT PLANNER",
  "gen.title": "Conçois ton\nprochain voyage.",
  "gen.field.dest": "Destination",
  "gen.ph.dest": "ex. Lisbonne, Tokyo, Barcelone",
  "gen.field.dep": "Ville de départ (facultatif)",
  "gen.ph.dep": "ex. Paris",
  "gen.field.dur": "Durée (jours)",
  "gen.field.budget": "Classe (budget)",
  "gen.budget.backpacker": "Backpacker",
  "gen.budget.smart": "Smart",
  "gen.budget.premium": "Premium",
  "gen.field.interests": "Centres d'intérêt",
  "gen.interest.food": "Gastronomie",
  "gen.interest.nightlife": "Vie nocturne",
  "gen.interest.culture": "Culture",
  "gen.interest.nature": "Nature",
  "gen.interest.shopping": "Shopping",
  "gen.interest.adventure": "Aventure",
  "gen.interest.history": "Histoire",
  "gen.interest.art": "Art",
  "gen.cta": "Générer le plan de vol",
  "gen.loading": "Calcul de la route…",
  "gen.error": "Turbulence détectée. Réessaie.",

  "itin.header": "Plan de vol",
  "itin.summary": "TON VOYAGE",
  "itin.day": "JOUR",
  "itin.essentials": "ESSENTIELS DU VOYAGE",
  "itin.essentials.sub": "Réserve tout en un clic",
  "itin.book": "Réserver",
  "itin.footer": "Généré avec Gemini · Prix estimés",

  "saved.kicker": "MON JOURNAL DE VOL",
  "saved.title": "Voyages sauvegardés",
  "saved.empty.title": "Aucun vol prévu",
  "saved.empty.text": "Génère ton premier itinéraire IA et sauvegarde-le ici pour le retrouver facilement.",
  "saved.empty.cta": "Créer un voyage",

  "profile.kicker": "PROFIL PASSAGER",
  "profile.log": "JOURNAL DE VOL",
  "profile.stat.trips": "Voyages",
  "profile.stat.dest": "Destinations",
  "profile.stat.plans": "Plans IA",
  "profile.pref": "Préférences",
  "profile.lang": "Langue",
  "profile.currency": "Devise",
  "profile.privacy": "Confidentialité",
  "profile.privacy.value": "Gérée",
  "profile.logout": "Se déconnecter",
  "profile.langpicker.title": "Choisis ta langue",
};

const de: Dict = {
  "login.brand": "WEFLY",
  "login.tagline": "I, You, WeFly",
  "login.title": "Bereit zum\nAbheben?",
  "login.subtitle": "KI-Reisepläne. Studentenpreise. Kein Blabla.",
  "login.google": "Mit Google fortfahren",
  "login.footer": "WF · GATE 24 · 07:35",

  "tab.explore": "Entdecken",
  "tab.generate": "Erstellen",
  "tab.saved": "Gespeichert",
  "tab.profile": "Profil",

  "explore.welcome": "WILLKOMMEN AN BORD",
  "explore.greet": "Hallo {name} ✈",
  "explore.gate": "GATE",
  "explore.hero.kicker": "AI TRIP DESIGNER",
  "explore.hero.title": "Dein nächster\nFlugplan.",
  "explore.hero.cta": "Powered by Gemini AI",
  "explore.trending.title": "Trend-Ziele",
  "explore.trending.subtitle": "Wo Studenten gerade hinfliegen",
  "explore.deals.title": "Partner-Deals",
  "explore.deals.subtitle": "Handverlesen für Gen Z",

  "gen.kicker": "WEFLY · AI FLIGHT PLANNER",
  "gen.title": "Plane deine\nnächste Reise.",
  "gen.field.dest": "Reiseziel",
  "gen.ph.dest": "z. B. Lissabon, Tokio, Barcelona",
  "gen.field.dep": "Startstadt (optional)",
  "gen.ph.dep": "z. B. Berlin",
  "gen.field.dur": "Dauer (Tage)",
  "gen.field.budget": "Klasse (Budget)",
  "gen.budget.backpacker": "Backpacker",
  "gen.budget.smart": "Smart",
  "gen.budget.premium": "Premium",
  "gen.field.interests": "Interessen",
  "gen.interest.food": "Essen",
  "gen.interest.nightlife": "Nachtleben",
  "gen.interest.culture": "Kultur",
  "gen.interest.nature": "Natur",
  "gen.interest.shopping": "Shopping",
  "gen.interest.adventure": "Abenteuer",
  "gen.interest.history": "Geschichte",
  "gen.interest.art": "Kunst",
  "gen.cta": "Flugplan generieren",
  "gen.loading": "Berechne Route…",
  "gen.error": "Turbulenzen erkannt. Erneut versuchen.",

  "itin.header": "Flugplan",
  "itin.summary": "DEINE REISE",
  "itin.day": "TAG",
  "itin.essentials": "REISE-ESSENTIALS",
  "itin.essentials.sub": "Alles mit einem Tipp buchen",
  "itin.book": "Buchen",
  "itin.footer": "Mit Gemini generiert · Preise geschätzt",

  "saved.kicker": "MEIN FLUGBUCH",
  "saved.title": "Gespeicherte Reisen",
  "saved.empty.title": "Keine Flüge geplant",
  "saved.empty.text": "Generiere deinen ersten KI-Reiseplan und speichere ihn hier.",
  "saved.empty.cta": "Reise erstellen",

  "profile.kicker": "PASSAGIERPROFIL",
  "profile.log": "FLUGBUCH",
  "profile.stat.trips": "Gespeichert",
  "profile.stat.dest": "Ziele",
  "profile.stat.plans": "KI-Pläne",
  "profile.pref": "Einstellungen",
  "profile.lang": "Sprache",
  "profile.currency": "Währung",
  "profile.privacy": "Datenschutz",
  "profile.privacy.value": "Verwaltet",
  "profile.logout": "Abmelden",
  "profile.langpicker.title": "Sprache wählen",
};

const DICTS: Record<Lang, Dict> = { en, it, es, fr, de };

const LANG_KEY = "wefly_lang";

type I18nCtx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18nCtx | undefined>(undefined);

function detectDefaultLang(): Lang {
  try {
    const locales = Localization.getLocales();
    const code = (locales?.[0]?.languageCode || "en").toLowerCase();
    if (["en", "it", "es", "fr", "de"].includes(code)) return code as Lang;
  } catch {}
  return "en";
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const stored = await storage.getItem<string>(LANG_KEY, "");
      if (stored && ["en", "it", "es", "fr", "de"].includes(stored)) {
        setLangState(stored as Lang);
      } else {
        setLangState(detectDefaultLang());
      }
      setReady(true);
    })();
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    storage.setItem(LANG_KEY, l);
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const dict = DICTS[lang] || DICTS.en;
      let str = dict[key] || DICTS.en[key] || key;
      if (vars) {
        Object.keys(vars).forEach((k) => {
          str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(vars[k]));
        });
      }
      return str;
    },
    [lang]
  );

  if (!ready) return null;

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nCtx {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be inside I18nProvider");
  return ctx;
}
