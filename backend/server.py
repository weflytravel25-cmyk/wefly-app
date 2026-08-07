import os
import base64
import re
import json
import uuid
import logging
from datetime import datetime, timedelta, timezone, date
from pathlib import Path
from typing import List, Optional, Any, Dict, Tuple
from urllib.parse import urlencode, quote_plus, urlparse, quote

import httpx
import stripe
from fastapi import FastAPI, APIRouter, HTTPException, Header, Depends, Request
from fastapi.responses import RedirectResponse, Response, StreamingResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr
from dotenv import load_dotenv

from emergentintegrations.llm.chat import LlmChat, UserMessage


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
STRIPE_API_KEY = os.environ.get("STRIPE_API_KEY", "")
STRIPE_WEBHOOK_SECRET = os.environ.get("STRIPE_WEBHOOK_SECRET", "")
PUBLIC_API_URL = os.environ.get("PUBLIC_API_URL", "").rstrip("/")

# Stripe is only "live" when we have a real test/live secret (sk_test_51... or sk_live_...).
# Otherwise fall back to an in-app mock checkout that mimics the same redirect flow.
STRIPE_LIVE = STRIPE_API_KEY.startswith(("sk_test_51", "sk_live_"))
stripe.api_key = STRIPE_API_KEY if STRIPE_LIVE else ""

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="WeFly API")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("wefly")


# ------------------------------------------------------------------
# Models
# ------------------------------------------------------------------
class SessionExchangeIn(BaseModel):
    session_id: str


class UserOut(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None


class GenerateItineraryIn(BaseModel):
    destination: str
    duration_days: int = Field(ge=1, le=14)
    budget: str  # "backpacker" | "smart" | "premium"
    interests: List[str] = []
    departure_city: Optional[str] = None
    language: str = "en"  # "en" | "it" | "es" | "fr" | "de"
    travel_dates: Optional[str] = None  # e.g. "June 2026" or "10-17 June 2026"


class Activity(BaseModel):
    time: str
    title: str
    description: str
    category: str
    estimated_cost_eur: float
    location: Optional[str] = None
    partner: Optional[str] = None
    affiliate_url: Optional[str] = None


class ItineraryDay(BaseModel):
    day: int
    title: str
    activities: List[Activity]


class EssentialPick(BaseModel):
    kind: str  # "stay" | "transport" | "tour" | "connectivity" | "finance"
    name: str
    subtitle: str
    partner: str
    affiliate_url: str
    icon: str


class ChatMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str
    at: datetime


class Itinerary(BaseModel):
    itinerary_id: str
    user_id: Optional[str] = None
    destination: str
    origin_code: str
    destination_code: str
    duration_days: int
    budget: str
    interests: List[str]
    days: List[ItineraryDay]
    essentials: List[EssentialPick] = []
    total_estimated_cost_eur: float
    summary: str
    created_at: datetime
    saved: bool = False
    travel_dates: Optional[str] = None
    language: Optional[str] = None
    chat_history: List[ChatMessage] = []


class SaveItineraryIn(BaseModel):
    itinerary_id: str


# ------------------------------------------------------------------
# Auth helpers
# ------------------------------------------------------------------
async def get_current_user(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    token = authorization.split(" ", 1)[1].strip()
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    expires_at = session["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


# ------------------------------------------------------------------
# Auth endpoints
# ------------------------------------------------------------------
@api.post("/auth/session")
async def auth_session(payload: SessionExchangeIn):
    session_id = payload.session_id.strip()
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing session_id")

    async with httpx.AsyncClient(timeout=15.0) as http:
        try:
            resp = await http.get(
                "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": session_id},
            )
        except Exception as e:
            logger.exception("Emergent auth call failed")
            raise HTTPException(status_code=401, detail="Auth backend unreachable") from e

    if resp.status_code != 200:
        logger.warning("Emergent auth returned %s: %s", resp.status_code, resp.text[:200])
        raise HTTPException(status_code=401, detail="Invalid session_id")

    data = resp.json()
    email = data.get("email")
    name = data.get("name") or (email.split("@")[0] if email else "Traveler")
    picture = data.get("picture")
    session_token = data.get("session_token")

    if not email or not session_token:
        raise HTTPException(status_code=401, detail="Malformed auth response")

    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": name, "picture": picture, "last_login": datetime.now(timezone.utc)}},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one(
            {
                "user_id": user_id,
                "email": email,
                "name": name,
                "picture": picture,
                "created_at": datetime.now(timezone.utc),
                "last_login": datetime.now(timezone.utc),
            }
        )

    await db.user_sessions.insert_one(
        {
            "session_token": session_token,
            "user_id": user_id,
            "created_at": datetime.now(timezone.utc),
            "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        }
    )

    return {
        "session_token": session_token,
        "user": {"user_id": user_id, "email": email, "name": name, "picture": picture},
    }


@api.get("/auth/me", response_model=UserOut)
async def auth_me(user=Depends(get_current_user)):
    return UserOut(**{k: user.get(k) for k in ["user_id", "email", "name", "picture"]})


@api.post("/auth/logout")
async def auth_logout(authorization: Optional[str] = Header(None)):
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1].strip()
        await db.user_sessions.delete_one({"session_token": token})
    return {"ok": True}


@api.delete("/auth/account")
async def delete_account(user=Depends(get_current_user)):
    """Full user erasure — GDPR "right to be forgotten".

    Removes:
      • the user document
      • all sessions (invalidates the current token)
      • their itineraries
      • their community-trip participation + created trips + chat messages
      • their flight watches
      • their bookings (kept anonymized for financial-audit reasons)
    """
    uid = user["user_id"]

    # 1. Wipe sessions (this invalidates the token used to call this endpoint)
    await db.user_sessions.delete_many({"user_id": uid})

    # 2. Delete generated itineraries
    await db.itineraries.delete_many({"user_id": uid})

    # 3. Community: remove participation from all trips
    await db.community_trips.update_many(
        {"participants.user_id": uid},
        {"$pull": {"participants": {"user_id": uid}}},
    )
    # Delete trips they created
    await db.community_trips.delete_many({"creator_user_id": uid})
    # Delete their chat messages
    await db.community_messages.delete_many({"user_id": uid})

    # 4. Flight watches
    await db.flight_watches.delete_many({"user_id": uid})

    # 5. Anonymize bookings (keep records for accounting but strip PII)
    await db.bookings.update_many(
        {"user_id": uid},
        {"$set": {
            "user_id": None,
            "billing_email": "deleted@wefly.local",
            "deleted_at": datetime.now(timezone.utc),
        }},
    )

    # 6. Finally delete the user document
    await db.users.delete_one({"user_id": uid})

    return {"ok": True, "deleted_user_id": uid}


# ------------------------------------------------------------------
# Explore feed (curated trending destinations + partner deals)
# ------------------------------------------------------------------
TRENDING_DESTINATIONS = [
    {
        "slug": "paris",
        "city": "Paris",
        "country": "France",
        "code": "CDG",
        "tagline": "La Ville Lumière",
        "image_url": "https://images.pexels.com/photos/30379456/pexels-photo-30379456.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940",
        "avg_price_eur": 320,
        "badge": "Trending",
    },
    {
        "slug": "tokyo",
        "city": "Tokyo",
        "country": "Japan",
        "code": "NRT",
        "tagline": "Neon nights & shrines",
        "image_url": "https://images.unsplash.com/photo-1573455494060-c5595004fb6c?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2NzR8MHwxfHNlYXJjaHwxfHx0b2t5byUyMGNpdHklMjBzdHJlZXR8ZW58MHx8fHwxNzg1ODM1MTQxfDA&ixlib=rb-4.1.0&q=85",
        "avg_price_eur": 780,
        "badge": "Hot",
    },
    {
        "slug": "lisbon",
        "city": "Lisbon",
        "country": "Portugal",
        "code": "LIS",
        "tagline": "Tiles, trams & sunsets",
        "image_url": "https://images.unsplash.com/photo-1555881400-74d7acaacd8b?auto=format&fit=crop&w=1200&q=80",
        "avg_price_eur": 210,
        "badge": "Low-cost",
    },
    {
        "slug": "barcelona",
        "city": "Barcelona",
        "country": "Spain",
        "code": "BCN",
        "tagline": "Gaudí & beach vibes",
        "image_url": "https://images.unsplash.com/photo-1583422409516-2895a77efded?auto=format&fit=crop&w=1200&q=80",
        "avg_price_eur": 240,
        "badge": "Student pick",
    },
    {
        "slug": "reykjavik",
        "city": "Reykjavík",
        "country": "Iceland",
        "code": "KEF",
        "tagline": "Aurora & geothermal",
        "image_url": "https://images.unsplash.com/photo-1504829857797-ddff29c27927?auto=format&fit=crop&w=1200&q=80",
        "avg_price_eur": 690,
        "badge": "Adventure",
    },
]

PARTNER_DEALS = [
    {
        "partner": "Booking.com",
        "title": "-15% on hostels & hotels",
        "subtitle": "For Gen Z members",
        "cta": "Book stay",
        "url": "https://www.booking.com/",
        "color": "#003580",
    },
    {
        "partner": "Expedia",
        "title": "Package deals",
        "subtitle": "Flight + hotel bundles",
        "cta": "Explore",
        "url": "https://www.expedia.com/",
        "color": "#FDB714",
    },
    {
        "partner": "Skyscanner",
        "title": "Cheapest flights",
        "subtitle": "Compare 1,200+ airlines",
        "cta": "Find flight",
        "url": "https://www.skyscanner.com/",
        "color": "#0770E3",
    },
    {
        "partner": "GetYourGuide",
        "title": "Skip-the-line tours",
        "subtitle": "Free cancellation 24h",
        "cta": "Explore tours",
        "url": "https://www.getyourguide.com/",
        "color": "#FF5533",
    },
    {
        "partner": "FlixBus",
        "title": "Bus from €4.99",
        "subtitle": "Green travel across EU",
        "cta": "Find route",
        "url": "https://www.flixbus.com/",
        "color": "#73D700",
    },
    {
        "partner": "GoOpti",
        "title": "Airport transfers",
        "subtitle": "Door-to-door shared rides",
        "cta": "Book transfer",
        "url": "https://www.goopti.com/",
        "color": "#00A9E0",
    },
    {
        "partner": "Tripadvisor",
        "title": "Top-rated restaurants",
        "subtitle": "Trusted by millions",
        "cta": "See reviews",
        "url": "https://www.tripadvisor.com/",
        "color": "#00AF87",
    },
    {
        "partner": "Amazon",
        "title": "Travel gear kit",
        "subtitle": "Adapters, packing cubes",
        "cta": "Shop gear",
        "url": "https://www.amazon.com/",
        "color": "#FF9900",
    },
    {
        "partner": "Revolut",
        "title": "No FX fees abroad",
        "subtitle": "Multi-currency wallet",
        "cta": "Sign up",
        "url": "https://www.revolut.com/",
        "color": "#0075EB",
    },
    {
        "partner": "Saily",
        "title": "eSIM data plans",
        "subtitle": "Stay connected globally",
        "cta": "Get eSIM",
        "url": "https://saily.com/",
        "color": "#4C3FC0",
    },
    {
        "partner": "NordVPN",
        "title": "Secure your Wi-Fi",
        "subtitle": "Airport & café safe",
        "cta": "Protect",
        "url": "https://nordvpn.com/",
        "color": "#4687FF",
    },
]


@api.get("/explore/trending")
async def get_trending():
    return {"destinations": TRENDING_DESTINATIONS}


@api.get("/explore/deals")
async def get_deals():
    # Apply UTM tracking + real affiliate URLs where available
    enriched = []
    for d in PARTNER_DEALS:
        p = d["partner"].lower()
        campaign = "explore-deals"
        if "booking" in p:
            url = url_booking("Europe", campaign)
        elif "expedia" in p:
            url = url_expedia("Europe", campaign)
        elif "skyscanner" in p:
            url = url_skyscanner("Europe", campaign)
        elif "getyourguide" in p:
            url = url_getyourguide("Europe", campaign)
        elif "flixbus" in p:
            url = url_flixbus("Europe", campaign)
        elif "goopti" in p:
            url = url_goopti("Europe", campaign)
        elif "tripadvisor" in p:
            url = url_tripadvisor("Europe restaurants", campaign)
        elif "amazon" in p:
            url = url_amazon(campaign)
        elif "revolut" in p:
            url = url_revolut(campaign)
        elif "saily" in p:
            url = url_saily(campaign)
        elif "nordvpn" in p:
            url = url_nordvpn(campaign)
        else:
            url = with_utm(d["url"], campaign)
        enriched.append({**d, "url": url})
    return {"deals": enriched}


# ------------------------------------------------------------------
# AI Itinerary generation
# ------------------------------------------------------------------
IATA_CODE_MAP = {
    "paris": "CDG", "tokyo": "NRT", "lisbon": "LIS", "barcelona": "BCN",
    "rome": "FCO", "milan": "MXP", "london": "LHR", "amsterdam": "AMS",
    "berlin": "BER", "madrid": "MAD", "athens": "ATH", "prague": "PRG",
    "vienna": "VIE", "dublin": "DUB", "budapest": "BUD", "reykjavik": "KEF",
    "new york": "JFK", "los angeles": "LAX", "bangkok": "BKK",
}


def infer_iata(city_name: str) -> str:
    key = city_name.lower().strip()
    return IATA_CODE_MAP.get(key, "".join([c for c in city_name.upper() if c.isalpha()])[:3] or "XXX")


async def generate_with_gemini(payload: GenerateItineraryIn) -> Dict[str, Any]:
    """Call Gemini 3 Flash to produce a structured JSON itinerary."""
    interests_str = ", ".join(payload.interests) if payload.interests else "generalist"

    lang_names = {
        "en": "English",
        "it": "Italian (Italiano)",
        "es": "Spanish (Español)",
        "fr": "French (Français)",
        "de": "German (Deutsch)",
    }
    target_lang = lang_names.get(payload.language, "English")

    system = (
        "You are WeFly, a young, savvy European travel planner for Gen Z & Millennials. "
        "You craft realistic, day-by-day itineraries with authentic local experiences, "
        "low-cost tips, and precise cost estimates in EUR. "
        "You MUST include for every trip: (a) a recommended accommodation covering the whole stay, "
        "(b) the main transport option to reach the destination, and (c) at least one guided tour/activity "
        "per day when relevant. "
        f"ALL user-facing text (titles, descriptions, day themes, summary) MUST be written in {target_lang}. "
        "Keep the JSON schema keys in English. Respond in strict JSON only (no markdown, no code fences)."
    )

    schema = {
        "summary": f"string (in {target_lang}) - 1-2 sentence trip summary",
        "days": [
            {
                "day": 1,
                "title": f"string (in {target_lang}) - day theme",
                "activities": [
                    {
                        "time": "e.g. 09:00",
                        "title": f"activity title (in {target_lang})",
                        "description": f"1-2 sentences (in {target_lang})",
                        "category": "one of: food, culture, nightlife, nature, transport, stay, shopping, activity, tour, transfer",
                        "estimated_cost_eur": 0.0,
                        "location": "neighborhood or landmark",
                        "partner": "OPTIONAL - one of: Booking.com, Expedia, Skyscanner, GetYourGuide, FlixBus, GoOpti, Tripadvisor, Amazon, Revolut, Saily, NordVPN"
                    }
                ]
            }
        ],
        "recommended_stay": {
            "name": f"hotel/hostel name (in {target_lang})",
            "subtitle": f"1 line description (in {target_lang})"
        },
        "recommended_transport": {
            "name": f"e.g. Direct flight, TGV train, FlixBus overnight (in {target_lang})",
            "subtitle": f"1 line, e.g. From Milan (in {target_lang})"
        },
        "recommended_tour": {
            "name": f"guided tour name (in {target_lang})",
            "subtitle": f"1 line (in {target_lang})"
        },
        "total_estimated_cost_eur": 0.0
    }

    prompt = (
        f"Generate a {payload.duration_days}-day itinerary for {payload.destination}. "
        f"Budget tier: {payload.budget} (backpacker=~50€/day, smart=~120€/day, premium=~250€/day). "
        f"User interests: {interests_str}. "
        f"Departure city: {payload.departure_city or 'Milan (default)'}. "
        f"{('Travel dates: ' + payload.travel_dates + '. Take season into account (weather, events, seasonal food). ') if payload.travel_dates else ''}"
        f"Include 4-6 activities per day mixing food (suggest specific restaurants), culture, and interest-specific spots. "
        f"On day 1 include a 'transport' activity (arrival) and a 'stay' activity (check-in). "
        f"Use realistic times and prices. "
        f"IMPORTANT: For each activity, when relevant, set the 'partner' field to the appropriate platform: "
        f"stay→Booking.com or Expedia; food→Tripadvisor; tour/activity→GetYourGuide; "
        f"transport (bus)→FlixBus; transport (flight)→Skyscanner; transfer→GoOpti; shopping→Amazon. "
        f"Also fill 'recommended_stay', 'recommended_transport', 'recommended_tour' at the top level. "
        f"ALL descriptive text MUST be in {target_lang}. Respond ONLY in JSON matching this schema (no extra text):\n"
        f"{json.dumps(schema)}"
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"wefly-{uuid.uuid4().hex[:8]}",
        system_message=system,
    ).with_model("gemini", "gemini-3-flash-preview")

    response_text = ""
    from emergentintegrations.llm.chat import TextDelta, StreamDone
    async for ev in chat.stream_message(UserMessage(text=prompt)):
        if isinstance(ev, TextDelta):
            response_text += ev.content
        elif isinstance(ev, StreamDone):
            break

    cleaned = response_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(json)?", "", cleaned).strip()
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3].strip()

    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if not match:
            raise HTTPException(status_code=502, detail="AI returned invalid JSON")
        data = json.loads(match.group(0))

    return data


# ------------------------------------------------------------------
# Affiliate link enrichment
# ------------------------------------------------------------------
class AffiliateConfig:
    """Reads affiliate IDs from environment. Empty defaults => public search URLs still work."""
    BOOKING_AID = os.getenv("BOOKING_AID", "").strip()
    GETYOURGUIDE_PARTNER_ID = os.getenv("GETYOURGUIDE_PARTNER_ID", "").strip()
    SKYSCANNER_ASSOCIATE_ID = os.getenv("SKYSCANNER_ASSOCIATE_ID", "").strip()
    AMAZON_TAG = os.getenv("AMAZON_TAG", "").strip()
    TRIPADVISOR_PARTNER_ID = os.getenv("TRIPADVISOR_PARTNER_ID", "").strip()
    FLIXBUS_AWIN_IDS = os.getenv("FLIXBUS_AWIN_IDS", "").strip()  # "mid,affid"
    EXPEDIA_SITEID = os.getenv("EXPEDIA_SITEID", "").strip()
    EXPEDIA_CAMREF = os.getenv("EXPEDIA_CAMREF", "").strip()
    GOOPTI_AWIN_IDS = os.getenv("GOOPTI_AWIN_IDS", "").strip()  # "mid,affid"
    REVOLUT_REFERRAL_URL = os.getenv("REVOLUT_REFERRAL_URL", "https://www.revolut.com/").strip()
    SAILY_REFERRAL_URL = os.getenv("SAILY_REFERRAL_URL", "https://saily.com/").strip()
    NORDVPN_REFERRAL_URL = os.getenv("NORDVPN_REFERRAL_URL", "https://nordvpn.com/").strip()


def with_utm(url: str, campaign: str, content: Optional[str] = None) -> str:
    """Append UTM tracking parameters to any URL. Always active regardless of affiliate IDs."""
    utm = {
        "utm_source": "wefly",
        "utm_medium": "app",
        "utm_campaign": campaign or "explore",
    }
    if content:
        utm["utm_content"] = content
    sep = "&" if "?" in url else "?"
    return url + sep + urlencode(utm)


def _awin_wrap(mid_affid: str, target_url: str) -> str:
    """Wrap a target URL through the Awin deep-link tracker."""
    if not mid_affid or "," not in mid_affid:
        return target_url
    mid, affid = [x.strip() for x in mid_affid.split(",", 1)]
    if not mid or not affid:
        return target_url
    return (
        f"https://www.awin1.com/cread.php?"
        f"awinmid={quote_plus(mid)}&awinaffid={quote_plus(affid)}"
        f"&ued={quote_plus(target_url)}"
    )


# Individual URL builders — each returns a real affiliate URL when its ID is set,
# otherwise falls back to the platform's public search URL.

def url_booking(destination: str, campaign: str) -> str:
    base = f"https://www.booking.com/searchresults.html?ss={quote_plus(destination)}"
    if AffiliateConfig.BOOKING_AID:
        base += f"&aid={quote_plus(AffiliateConfig.BOOKING_AID)}&label=wefly-{quote_plus(campaign)}"
    return with_utm(base, campaign, "stay")


def url_expedia(destination: str, campaign: str) -> str:
    base = f"https://www.expedia.com/Hotel-Search?destination={quote_plus(destination)}"
    if AffiliateConfig.EXPEDIA_SITEID and AffiliateConfig.EXPEDIA_CAMREF:
        base += (
            f"&siteid={quote_plus(AffiliateConfig.EXPEDIA_SITEID)}"
            f"&camref={quote_plus(AffiliateConfig.EXPEDIA_CAMREF)}"
        )
    return with_utm(base, campaign, "expedia")


def url_skyscanner(destination: str, campaign: str) -> str:
    base = f"https://www.skyscanner.com/transport/flights-to/{quote_plus(destination)}/"
    if AffiliateConfig.SKYSCANNER_ASSOCIATE_ID:
        base += f"?associateid={quote_plus(AffiliateConfig.SKYSCANNER_ASSOCIATE_ID)}"
    return with_utm(base, campaign, "flight")


def url_google_flights(
    origin: str,
    destination: str,
    campaign: str,
    departure_date: Optional[str] = None,
    return_date: Optional[str] = None,
    travel_month: Optional[str] = None,
    cabin_class: Optional[str] = None,
) -> str:
    """Deep-link into Google Flights search. No affiliate program — pure UTM tracking.

    Google Flights accepts a natural-language `q` parameter and localizes results
    from the visitor's browser locale (hl not required)."""
    origin_s = (origin or "").strip()
    dest_s = (destination or "").strip()
    parts: List[str] = ["Flights"]
    if origin_s:
        parts.append(f"from {origin_s}")
    if dest_s:
        parts.append(f"to {dest_s}")
    if departure_date:
        parts.append(f"on {departure_date}")
        if return_date:
            parts.append(f"returning {return_date}")
    elif (travel_month or "").strip():
        parts.append(f"in {travel_month.strip()}")
    # Append cabin class as natural-language hint (Google Flights parses this)
    cabin_map = {
        "economy": None,  # default, no suffix
        "premium_economy": "Premium Economy",
        "business": "Business class",
        "first": "First class",
    }
    cabin_suffix = cabin_map.get((cabin_class or "").lower())
    if cabin_suffix:
        parts.append(cabin_suffix)
    query = " ".join(parts) if parts else f"Flights to {dest_s or 'destination'}"
    base = f"https://www.google.com/travel/flights?q={quote_plus(query)}&curr=EUR"
    return with_utm(base, campaign, "google-flights")


def url_getyourguide(destination: str, campaign: str) -> str:
    base = f"https://www.getyourguide.com/s/?q={quote_plus(destination)}"
    if AffiliateConfig.GETYOURGUIDE_PARTNER_ID:
        base += f"&partner_id={quote_plus(AffiliateConfig.GETYOURGUIDE_PARTNER_ID)}&cmp=wefly-{quote_plus(campaign)}"
    return with_utm(base, campaign, "tour")


def url_flixbus(destination: str, campaign: str) -> str:
    target = f"https://www.flixbus.com/bus/{quote_plus(destination.lower())}"
    target = with_utm(target, campaign, "bus")
    return _awin_wrap(AffiliateConfig.FLIXBUS_AWIN_IDS, target)


def url_goopti(destination: str, campaign: str) -> str:
    target = f"https://www.goopti.com/en/search/?to={quote_plus(destination)}"
    target = with_utm(target, campaign, "transfer")
    return _awin_wrap(AffiliateConfig.GOOPTI_AWIN_IDS, target)


def url_tripadvisor(query: str, campaign: str) -> str:
    q = quote_plus(query) if query else "restaurants"
    base = f"https://www.tripadvisor.com/Search?q={q}"
    if AffiliateConfig.TRIPADVISOR_PARTNER_ID:
        base += f"&p={quote_plus(AffiliateConfig.TRIPADVISOR_PARTNER_ID)}"
    return with_utm(base, campaign, "food")


def url_amazon(campaign: str) -> str:
    base = "https://www.amazon.com/s?k=travel+essentials"
    if AffiliateConfig.AMAZON_TAG:
        base += f"&tag={quote_plus(AffiliateConfig.AMAZON_TAG)}"
    return with_utm(base, campaign, "shopping")


def url_revolut(campaign: str) -> str:
    return with_utm(AffiliateConfig.REVOLUT_REFERRAL_URL, campaign, "finance")


def url_saily(campaign: str) -> str:
    return with_utm(AffiliateConfig.SAILY_REFERRAL_URL, campaign, "connectivity")


def url_nordvpn(campaign: str) -> str:
    return with_utm(AffiliateConfig.NORDVPN_REFERRAL_URL, campaign, "security")


def build_affiliate_url(
    partner: Optional[str],
    category: str,
    destination: str,
    title: str = "",
    campaign: str = "explore",
) -> tuple[str, str]:
    """
    Returns (partner_name, affiliate_url). If partner is provided use it,
    else infer from category. URLs are REAL affiliate URLs when program IDs are set
    in .env — otherwise valid public URLs. UTM tracking is always applied.
    """
    p = (partner or "").lower()
    cat = category.lower()

    if "booking" in p or (not partner and cat in ("stay", "hotel", "accommodation")):
        return "Booking.com", url_booking(destination, campaign)
    if "expedia" in p:
        return "Expedia", url_expedia(destination, campaign)
    if "skyscanner" in p or (not partner and cat == "flight"):
        return "Skyscanner", url_skyscanner(destination, campaign)
    if "getyourguide" in p or (not partner and cat in ("tour", "activity", "guide")):
        return "GetYourGuide", url_getyourguide(destination, campaign)
    if "flixbus" in p or (not partner and cat == "transport"):
        return "FlixBus", url_flixbus(destination, campaign)
    if "goopti" in p or (not partner and cat == "transfer"):
        return "GoOpti", url_goopti(destination, campaign)
    if "tripadvisor" in p or (not partner and cat in ("food", "restaurant")):
        q = f"{title} {destination}".strip() if title else f"{destination} restaurants"
        return "Tripadvisor", url_tripadvisor(q, campaign)
    if "amazon" in p or (not partner and cat == "shopping"):
        return "Amazon", url_amazon(campaign)
    if "revolut" in p:
        return "Revolut", url_revolut(campaign)
    if "saily" in p:
        return "Saily", url_saily(campaign)
    if "nordvpn" in p:
        return "NordVPN", url_nordvpn(campaign)
    return "", ""


def enrich_with_affiliates(
    ai_data: Dict[str, Any],
    destination: str,
    campaign: str = "explore",
) -> tuple[List[dict], List[EssentialPick]]:
    """Attach affiliate_url + partner to each activity, and build the Essentials block."""
    days = ai_data.get("days", []) or []
    for day in days:
        for act in day.get("activities", []) or []:
            partner_name, aff_url = build_affiliate_url(
                act.get("partner"),
                act.get("category", ""),
                destination,
                act.get("title", ""),
                campaign,
            )
            if aff_url:
                act["partner"] = partner_name
                act["affiliate_url"] = aff_url
            else:
                act["partner"] = None
                act["affiliate_url"] = None

    essentials: List[EssentialPick] = []

    stay = ai_data.get("recommended_stay") or {}
    if stay.get("name"):
        essentials.append(EssentialPick(
            kind="stay",
            name=stay.get("name", ""),
            subtitle=stay.get("subtitle", ""),
            partner="Booking.com",
            affiliate_url=url_booking(destination, campaign),
            icon="bed-outline",
        ))

    transport = ai_data.get("recommended_transport") or {}
    if transport.get("name"):
        tname = transport.get("name", "").lower()
        if "bus" in tname or "flix" in tname:
            partner_name = "FlixBus"
            aff_url = url_flixbus(destination, campaign)
        elif "train" in tname or "rail" in tname or "tgv" in tname or "treno" in tname:
            partner_name = "Skyscanner"
            aff_url = url_skyscanner(destination, campaign)
        else:
            partner_name = "Skyscanner"
            aff_url = url_skyscanner(destination, campaign)
        essentials.append(EssentialPick(
            kind="transport",
            name=transport.get("name", ""),
            subtitle=transport.get("subtitle", ""),
            partner=partner_name,
            affiliate_url=aff_url,
            icon="airplane-outline",
        ))

    tour = ai_data.get("recommended_tour") or {}
    if tour.get("name"):
        essentials.append(EssentialPick(
            kind="tour",
            name=tour.get("name", ""),
            subtitle=tour.get("subtitle", ""),
            partner="GetYourGuide",
            affiliate_url=url_getyourguide(destination, campaign),
            icon="ticket-outline",
        ))

    essentials.append(EssentialPick(
        kind="connectivity",
        name="Local eSIM",
        subtitle="Stay online with data plan",
        partner="Saily",
        affiliate_url=url_saily(campaign),
        icon="wifi-outline",
    ))
    essentials.append(EssentialPick(
        kind="finance",
        name="Travel wallet",
        subtitle="No FX fees abroad",
        partner="Revolut",
        affiliate_url=url_revolut(campaign),
        icon="card-outline",
    ))

    return days, essentials


@api.post("/itineraries/generate", response_model=Itinerary)
async def generate_itinerary(payload: GenerateItineraryIn, request: Request):
    # Optional user (works even if not logged in)
    user_id = None
    auth = request.headers.get("authorization")
    if auth and auth.startswith("Bearer "):
        token = auth.split(" ", 1)[1].strip()
        session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
        if session:
            user_id = session["user_id"]

    ai_data = await generate_with_gemini(payload)

    itinerary_id = f"itin_{uuid.uuid4().hex[:12]}"
    enriched_days, essentials = enrich_with_affiliates(ai_data, payload.destination, itinerary_id)

    origin_code = infer_iata(payload.departure_city) if payload.departure_city else "MXP"
    dest_code = infer_iata(payload.destination)

    itin_doc = {
        "itinerary_id": itinerary_id,
        "user_id": user_id,
        "destination": payload.destination,
        "origin_code": origin_code,
        "destination_code": dest_code,
        "duration_days": payload.duration_days,
        "budget": payload.budget,
        "interests": payload.interests,
        "days": enriched_days,
        "essentials": [e.dict() for e in essentials],
        "total_estimated_cost_eur": float(ai_data.get("total_estimated_cost_eur", 0)),
        "summary": ai_data.get("summary", ""),
        "created_at": datetime.now(timezone.utc),
        "saved": False,
        "travel_dates": payload.travel_dates,
        "language": payload.language,
        "chat_history": [],
    }

    await db.itineraries.insert_one({**itin_doc})
    # Remove _id (mongo mutated)
    itin_doc.pop("_id", None)
    return Itinerary(**itin_doc)


class RefineIn(BaseModel):
    message: str = Field(min_length=2, max_length=500)


async def refine_with_gemini(itinerary_doc: Dict[str, Any], user_message: str) -> Dict[str, Any]:
    """Ask Gemini to modify an existing itinerary based on a user request."""
    lang_names = {
        "en": "English", "it": "Italian (Italiano)", "es": "Spanish (Español)",
        "fr": "French (Français)", "de": "German (Deutsch)",
    }
    target_lang = lang_names.get(itinerary_doc.get("language") or "en", "English")

    # Compact the existing itinerary to send as context (drop affiliate URLs/UUIDs/timestamps)
    compact_days = []
    for day in itinerary_doc.get("days", []) or []:
        compact_days.append({
            "day": day.get("day"),
            "title": day.get("title"),
            "stop_city": day.get("stop_city"),
            "activities": [
                {
                    "time": a.get("time"),
                    "title": a.get("title"),
                    "description": a.get("description"),
                    "category": a.get("category"),
                    "estimated_cost_eur": a.get("estimated_cost_eur"),
                    "location": a.get("location"),
                    "partner": a.get("partner"),
                } for a in (day.get("activities") or [])
            ],
        })

    # Compact chat history (last 6 messages max)
    chat_hist = itinerary_doc.get("chat_history", [])[-6:]
    history_text = ""
    if chat_hist:
        history_text = "Previous refinements (context):\n" + "\n".join(
            [f"- {m.get('role', 'user')}: {m.get('content', '')[:200]}" for m in chat_hist]
        ) + "\n"

    current_itinerary_json = {
        "destination": itinerary_doc.get("destination"),
        "summary": itinerary_doc.get("summary"),
        "duration_days": itinerary_doc.get("duration_days"),
        "days": compact_days,
        "recommended_stay": {"name": "", "subtitle": ""},
        "recommended_transport": {"name": "", "subtitle": ""},
        "recommended_tour": {"name": "", "subtitle": ""},
        "total_estimated_cost_eur": itinerary_doc.get("total_estimated_cost_eur"),
    }

    schema_hint = {
        "summary": f"updated summary in {target_lang}",
        "assistant_note": f"1-sentence explanation of what you changed, in {target_lang}",
        "days": [{
            "day": 1, "title": "…", "stop_city": "optional",
            "activities": [{
                "time": "09:00", "title": "…", "description": "…",
                "category": "food|culture|nightlife|nature|transport|stay|shopping|activity|tour|transfer",
                "estimated_cost_eur": 0.0, "location": "…",
                "partner": "OPTIONAL Booking.com|Expedia|Skyscanner|GetYourGuide|FlixBus|GoOpti|Tripadvisor|Amazon"
            }]
        }],
        "recommended_stay": {"name": "…", "subtitle": "…"},
        "recommended_transport": {"name": "…", "subtitle": "…"},
        "recommended_tour": {"name": "…", "subtitle": "…"},
        "total_estimated_cost_eur": 0.0
    }

    system = (
        "You are WeFly, a travel planner. The user has an existing itinerary and wants to modify it. "
        "Apply the user's requested changes to the existing itinerary while KEEPING the overall structure "
        "(same destination, same duration in days unless the user asks otherwise, same day count). "
        "Only change what the user asks for. Keep other days/activities intact. "
        f"ALL text must be in {target_lang}. Respond in strict JSON only."
    )

    prompt = (
        f"CURRENT ITINERARY (JSON):\n{json.dumps(current_itinerary_json, ensure_ascii=False)}\n\n"
        f"{history_text}"
        f"USER MODIFICATION REQUEST: {user_message}\n\n"
        f"Return the FULL UPDATED itinerary as JSON following this schema exactly (no extra text):\n"
        f"{json.dumps(schema_hint)}"
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"wefly-refine-{uuid.uuid4().hex[:8]}",
        system_message=system,
    ).with_model("gemini", "gemini-3-flash-preview")

    response_text = ""
    from emergentintegrations.llm.chat import TextDelta, StreamDone
    async for ev in chat.stream_message(UserMessage(text=prompt)):
        if isinstance(ev, TextDelta):
            response_text += ev.content
        elif isinstance(ev, StreamDone):
            break

    cleaned = response_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(json)?", "", cleaned).strip()
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3].strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        m = re.search(r"\{[\s\S]*\}", cleaned)
        if not m:
            raise HTTPException(status_code=502, detail="AI returned invalid JSON")
        return json.loads(m.group(0))


@api.post("/itineraries/{itinerary_id}/refine")
async def refine_itinerary(itinerary_id: str, payload: RefineIn, request: Request):
    doc = await db.itineraries.find_one({"itinerary_id": itinerary_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")

    # If itinerary is saved and has a user_id, require that user to be authenticated
    me = await _optional_user(request)
    if doc.get("user_id") and doc.get("saved") and (not me or me["user_id"] != doc["user_id"]):
        raise HTTPException(status_code=403, detail="Forbidden")

    user_msg = payload.message.strip()
    ai_data = await refine_with_gemini(doc, user_msg)
    enriched_days, essentials = enrich_with_affiliates(ai_data, doc["destination"], itinerary_id)

    now = datetime.now(timezone.utc)
    new_history = list(doc.get("chat_history", []) or [])
    new_history.append({"role": "user", "content": user_msg, "at": now})
    assistant_note = ai_data.get("assistant_note") or "Updated your itinerary."
    new_history.append({"role": "assistant", "content": assistant_note, "at": now})

    updates = {
        "days": enriched_days,
        "essentials": [e.dict() for e in essentials],
        "summary": ai_data.get("summary", doc.get("summary", "")),
        "total_estimated_cost_eur": float(
            ai_data.get("total_estimated_cost_eur", doc.get("total_estimated_cost_eur", 0))
        ),
        "chat_history": new_history,
        "updated_at": now,
    }
    await db.itineraries.update_one({"itinerary_id": itinerary_id}, {"$set": updates})

    fresh = await db.itineraries.find_one({"itinerary_id": itinerary_id}, {"_id": 0})
    return fresh


@api.get("/itineraries/{itinerary_id}", response_model=Itinerary)
async def get_itinerary(itinerary_id: str):
    doc = await db.itineraries.find_one({"itinerary_id": itinerary_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    return Itinerary(**doc)


@api.get("/itineraries/mine/list")
async def list_my_itineraries(user=Depends(get_current_user)):
    cursor = db.itineraries.find(
        {"user_id": user["user_id"], "saved": True}, {"_id": 0}
    ).sort("created_at", -1)
    items = await cursor.to_list(200)
    return {"itineraries": items}


@api.post("/itineraries/save")
async def save_itinerary(payload: SaveItineraryIn, user=Depends(get_current_user)):
    result = await db.itineraries.update_one(
        {"itinerary_id": payload.itinerary_id},
        {"$set": {"saved": True, "user_id": user["user_id"]}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"ok": True}


@api.delete("/itineraries/{itinerary_id}")
async def unsave_itinerary(itinerary_id: str, user=Depends(get_current_user)):
    await db.itineraries.update_one(
        {"itinerary_id": itinerary_id, "user_id": user["user_id"]},
        {"$set": {"saved": False}},
    )
    return {"ok": True}


@api.get("/")
async def root():
    return {"service": "WeFly API", "status": "ok"}


# ==================================================================
# I18N — On-the-fly LLM translation with persistent cache
# ==================================================================

import hashlib

_SUPPORTED_LANGS = {"en", "it", "es", "fr", "de"}
_LANG_NAMES = {
    "en": "English",
    "it": "Italian",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
}


class TranslateItem(BaseModel):
    key: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=4000)


class TranslateIn(BaseModel):
    items: List[TranslateItem] = Field(default_factory=list, max_length=80)
    target_lang: str = Field(pattern=r"^(en|it|es|fr|de)$")


def _cache_key(text: str, target_lang: str) -> str:
    """Content-addressed cache key: sha1(text) + target lang. Case-insensitive text hash."""
    h = hashlib.sha1(text.strip().encode("utf-8")).hexdigest()
    return f"{h}:{target_lang}"


@api.post("/i18n/translate")
async def translate_batch(payload: TranslateIn):
    """Translate a batch of short strings (titles / destinations / descriptions) to the
    caller's UI language. Batches strings into a single Gemini-flash call and caches the
    result per-string in `translations_cache` so subsequent requests are instant.
    """
    target = payload.target_lang.lower()
    if target not in _SUPPORTED_LANGS:
        raise HTTPException(status_code=400, detail="Unsupported target_lang")

    # Deduplicate by (text, target_lang) — many trips share the same destination string.
    dedupe: Dict[str, List[str]] = {}  # cache_key -> [keys pointing to it]
    original_by_key: Dict[str, str] = {}  # key -> normalized text
    for it in payload.items:
        text = (it.text or "").strip()
        if not text:
            continue
        ck = _cache_key(text, target)
        original_by_key[it.key] = text
        dedupe.setdefault(ck, []).append(it.key)

    if not dedupe:
        return {"translations": {}}

    # 1. Read cache for known translations
    cached_rows = await db.translations_cache.find(
        {"cache_key": {"$in": list(dedupe.keys())}}, {"_id": 0}
    ).to_list(len(dedupe))
    cached_by_ck = {row["cache_key"]: row["translated"] for row in cached_rows}

    # 2. Anything missing goes to LLM
    missing: List[Tuple[str, str]] = []  # (cache_key, text)
    for ck, _keys in dedupe.items():
        if ck not in cached_by_ck:
            # Use ANY one of the keys to look up the original text
            any_key = _keys[0]
            missing.append((ck, original_by_key[any_key]))

    if missing:
        try:
            translated_by_ck = await _llm_translate_batch(
                [(ck, txt) for ck, txt in missing], target
            )
            # Persist the fresh translations (best-effort, ignore duplicate-key errors)
            now = datetime.now(timezone.utc)
            docs = [
                {
                    "cache_key": ck,
                    "translated": tr,
                    "target_lang": target,
                    "created_at": now,
                }
                for ck, tr in translated_by_ck.items()
                if tr
            ]
            if docs:
                try:
                    await db.translations_cache.insert_many(docs, ordered=False)
                except Exception:
                    # Ignore duplicate key errors from parallel requests
                    pass
            cached_by_ck.update(translated_by_ck)
        except Exception as e:
            logger.warning(f"translate_batch: LLM failed, falling back to originals: {e}")
            # Fall back to originals for missing entries
            for ck, txt in missing:
                cached_by_ck[ck] = txt

    # 3. Build the response dict: caller_key -> translated_text
    out: Dict[str, str] = {}
    for ck, keys in dedupe.items():
        translated = cached_by_ck.get(ck) or original_by_key[keys[0]]
        for k in keys:
            out[k] = translated

    return {"translations": out}


async def _llm_translate_batch(pairs: List[Tuple[str, str]], target_lang: str) -> Dict[str, str]:
    """Translate a list of (cache_key, text) tuples via Gemini in ONE call. Returns
    {cache_key: translated_text}. Preserves proper-noun place names verbatim.
    """
    lang_name = _LANG_NAMES.get(target_lang, "English")
    # Build a numbered list so the model preserves ordering
    numbered = "\n".join(f"{i+1}. {p[1]}" for i, p in enumerate(pairs))
    prompt = (
        f"Translate the following short travel-app strings into {lang_name}. "
        f"Rules:\n"
        f"- Preserve proper nouns exactly (city names, brand names, people names).\n"
        f"- Keep emojis and punctuation.\n"
        f"- Do NOT translate ISO country codes / airport codes (CDG, LIS, JFK, ...).\n"
        f"- If a string is ALREADY in {lang_name}, return it unchanged.\n"
        f"- Do NOT add quotes, prefixes, or explanations.\n"
        f"- Output ONLY a JSON array of the same length, in the same order, "
        f"where each element is the translated string.\n\n"
        f"Strings:\n{numbered}"
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"wefly-i18n-{uuid.uuid4().hex[:8]}",
        system_message=(
            f"You are a professional translator for a travel app. "
            f"Target language: {lang_name}. Output only a JSON array of strings."
        ),
    ).with_model("gemini", "gemini-3-flash-preview")

    response_text = ""
    from emergentintegrations.llm.chat import TextDelta, StreamDone
    async for ev in chat.stream_message(UserMessage(text=prompt)):
        if isinstance(ev, TextDelta):
            response_text += ev.content
        elif isinstance(ev, StreamDone):
            break

    cleaned = response_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(json)?", "", cleaned).strip()
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3].strip()

    try:
        arr = json.loads(cleaned)
    except json.JSONDecodeError:
        m = re.search(r"\[[\s\S]*\]", cleaned)
        if not m:
            raise HTTPException(status_code=502, detail="Translator returned invalid JSON")
        arr = json.loads(m.group(0))

    if not isinstance(arr, list):
        raise HTTPException(status_code=502, detail="Translator returned non-array")

    result: Dict[str, str] = {}
    for (ck, original), translated in zip(pairs, arr):
        tr = (translated if isinstance(translated, str) else str(translated)).strip()
        result[ck] = tr or original
    return result


# ==================================================================
# COMMUNITY TRIPS  — users organize trips with strangers
# ==================================================================
class CommunityTripCreate(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    destination: str = Field(min_length=2, max_length=80)
    country: Optional[str] = None
    start_date: str  # ISO string yyyy-mm-dd
    end_date: str
    max_participants: int = Field(ge=2, le=30)
    description: str = Field(max_length=1000)
    vibe: Optional[str] = None  # "chill" | "party" | "cultural" | "adventure"
    cover_image_url: Optional[str] = None


class CommunityTripOut(BaseModel):
    trip_id: str
    creator_user_id: str
    creator_name: str
    creator_picture: Optional[str] = None
    title: str
    destination: str
    country: Optional[str] = None
    start_date: str
    end_date: str
    max_participants: int
    description: str
    vibe: Optional[str] = None
    cover_image_url: Optional[str] = None
    participants: List[Dict[str, Any]]
    participants_count: int
    spots_left: int
    created_at: datetime
    joined_by_me: bool = False


DEFAULT_COVERS = {
    "party": "https://images.unsplash.com/photo-1524824267900-2fa9cbf7a506?auto=format&fit=crop&w=1200&q=80",
    "chill": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1200&q=80",
    "cultural": "https://images.unsplash.com/photo-1543779090-2b06f7515fee?auto=format&fit=crop&w=1200&q=80",
    "adventure": "https://images.unsplash.com/photo-1533130061792-64b345e4a833?auto=format&fit=crop&w=1200&q=80",
}


def _trip_to_out(doc: Dict[str, Any], me_id: Optional[str]) -> CommunityTripOut:
    parts = doc.get("participants", []) or []
    return CommunityTripOut(
        trip_id=doc["trip_id"],
        creator_user_id=doc["creator_user_id"],
        creator_name=doc.get("creator_name", "Traveler"),
        creator_picture=doc.get("creator_picture"),
        title=doc["title"],
        destination=doc["destination"],
        country=doc.get("country"),
        start_date=doc["start_date"],
        end_date=doc["end_date"],
        max_participants=doc["max_participants"],
        description=doc["description"],
        vibe=doc.get("vibe"),
        cover_image_url=doc.get("cover_image_url"),
        participants=parts,
        participants_count=len(parts),
        spots_left=max(0, doc["max_participants"] - len(parts)),
        created_at=doc["created_at"],
        joined_by_me=bool(me_id and any(p.get("user_id") == me_id for p in parts)),
    )


async def _optional_user(request: Request) -> Optional[Dict[str, Any]]:
    auth = request.headers.get("authorization")
    if not auth or not auth.startswith("Bearer "):
        return None
    token = auth.split(" ", 1)[1].strip()
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        return None
    expires_at = session["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        return None
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    return user


@api.post("/community/trips", response_model=CommunityTripOut)
async def create_community_trip(payload: CommunityTripCreate, user=Depends(get_current_user)):
    trip_id = f"ctrip_{uuid.uuid4().hex[:12]}"
    cover = payload.cover_image_url or DEFAULT_COVERS.get(payload.vibe or "chill", DEFAULT_COVERS["chill"])
    doc = {
        "trip_id": trip_id,
        "creator_user_id": user["user_id"],
        "creator_name": user.get("name", "Traveler"),
        "creator_picture": user.get("picture"),
        "title": payload.title,
        "destination": payload.destination,
        "country": payload.country,
        "start_date": payload.start_date,
        "end_date": payload.end_date,
        "max_participants": payload.max_participants,
        "description": payload.description,
        "vibe": payload.vibe,
        "cover_image_url": cover,
        "participants": [{
            "user_id": user["user_id"],
            "name": user.get("name", "Traveler"),
            "picture": user.get("picture"),
            "joined_at": datetime.now(timezone.utc),
        }],
        "created_at": datetime.now(timezone.utc),
    }
    await db.community_trips.insert_one({**doc})
    doc.pop("_id", None)
    return _trip_to_out(doc, user["user_id"])


@api.get("/community/trips")
async def list_community_trips(request: Request, limit: int = 50):
    me = await _optional_user(request)
    me_id = me["user_id"] if me else None
    cursor = db.community_trips.find({}, {"_id": 0}).sort("created_at", -1)
    docs = await cursor.to_list(limit)
    return {"trips": [_trip_to_out(d, me_id).dict() for d in docs]}


@api.get("/community/trips/mine")
async def list_my_community_trips(user=Depends(get_current_user)):
    cursor = db.community_trips.find(
        {"$or": [
            {"creator_user_id": user["user_id"]},
            {"participants.user_id": user["user_id"]},
        ]}, {"_id": 0}
    ).sort("created_at", -1)
    docs = await cursor.to_list(200)
    return {"trips": [_trip_to_out(d, user["user_id"]).dict() for d in docs]}


@api.get("/community/trips/{trip_id}", response_model=CommunityTripOut)
async def get_community_trip(trip_id: str, request: Request):
    me = await _optional_user(request)
    me_id = me["user_id"] if me else None
    doc = await db.community_trips.find_one({"trip_id": trip_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    return _trip_to_out(doc, me_id)


@api.post("/community/trips/{trip_id}/join", response_model=CommunityTripOut)
async def join_community_trip(trip_id: str, user=Depends(get_current_user)):
    doc = await db.community_trips.find_one({"trip_id": trip_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    parts = doc.get("participants", []) or []
    if any(p.get("user_id") == user["user_id"] for p in parts):
        return _trip_to_out(doc, user["user_id"])
    if len(parts) >= doc["max_participants"]:
        raise HTTPException(status_code=400, detail="No spots left")
    new_entry = {
        "user_id": user["user_id"],
        "name": user.get("name", "Traveler"),
        "picture": user.get("picture"),
        "joined_at": datetime.now(timezone.utc),
    }
    await db.community_trips.update_one(
        {"trip_id": trip_id},
        {"$push": {"participants": new_entry}},
    )
    doc = await db.community_trips.find_one({"trip_id": trip_id}, {"_id": 0})
    return _trip_to_out(doc, user["user_id"])


@api.post("/community/trips/{trip_id}/leave", response_model=CommunityTripOut)
async def leave_community_trip(trip_id: str, user=Depends(get_current_user)):
    doc = await db.community_trips.find_one({"trip_id": trip_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    if doc["creator_user_id"] == user["user_id"]:
        raise HTTPException(status_code=400, detail="Creator cannot leave own trip")
    await db.community_trips.update_one(
        {"trip_id": trip_id},
        {"$pull": {"participants": {"user_id": user["user_id"]}}},
    )
    doc = await db.community_trips.find_one({"trip_id": trip_id}, {"_id": 0})
    return _trip_to_out(doc, user["user_id"])


# ---- Community CHAT ------------------------------------------------

class CommunityMessageIn(BaseModel):
    content: str = Field(min_length=1, max_length=500)


async def _require_participant(trip_id: str, user_id: str) -> Dict[str, Any]:
    doc = await db.community_trips.find_one({"trip_id": trip_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    parts = doc.get("participants", []) or []
    if not any(p.get("user_id") == user_id for p in parts):
        raise HTTPException(status_code=403, detail="Only participants can access chat")
    return doc


@api.post("/community/trips/{trip_id}/messages")
async def post_community_message(
    trip_id: str, payload: CommunityMessageIn, user=Depends(get_current_user)
):
    await _require_participant(trip_id, user["user_id"])
    msg = {
        "message_id": f"cmsg_{uuid.uuid4().hex[:12]}",
        "trip_id": trip_id,
        "user_id": user["user_id"],
        "name": user.get("name", "Traveler"),
        "picture": user.get("picture"),
        "content": payload.content.strip(),
        "created_at": datetime.now(timezone.utc),
    }
    await db.community_messages.insert_one({**msg})
    msg.pop("_id", None)
    return msg


@api.get("/community/trips/{trip_id}/messages")
async def list_community_messages(
    trip_id: str, user=Depends(get_current_user), limit: int = 100, since: Optional[str] = None
):
    await _require_participant(trip_id, user["user_id"])
    query: Dict[str, Any] = {"trip_id": trip_id}
    if since:
        try:
            since_dt = datetime.fromisoformat(since.replace("Z", "+00:00"))
            query["created_at"] = {"$gt": since_dt}
        except Exception:
            pass
    cursor = db.community_messages.find(query, {"_id": 0}).sort("created_at", 1)
    items = await cursor.to_list(limit)
    return {"messages": items}


# ---- Unread-summary for community trip chats -----------------------

class UnreadReadEntry(BaseModel):
    trip_id: str
    last_read_at: Optional[str] = None  # ISO8601 timestamp


class UnreadSummaryIn(BaseModel):
    reads: List[UnreadReadEntry] = Field(default_factory=list)


@api.post("/community/unread-summary")
async def community_unread_summary(payload: UnreadSummaryIn, user=Depends(get_current_user)):
    """Return per-trip unread message counts for all trips the user participates in.

    The client keeps `last_read_at` timestamps in local storage and posts them here.
    Only messages authored by OTHER users after `last_read_at` are counted.
    """
    reads = {r.trip_id: r.last_read_at for r in (payload.reads or [])}

    cursor = db.community_trips.find(
        {"participants.user_id": user["user_id"]},
        {"_id": 0, "trip_id": 1, "title": 1, "destination": 1, "cover_image_url": 1},
    )
    trips = await cursor.to_list(300)

    results: List[Dict[str, Any]] = []
    total_unread = 0
    for t in trips:
        tid = t["trip_id"]
        last_read_iso = reads.get(tid)
        q: Dict[str, Any] = {
            "trip_id": tid,
            "user_id": {"$ne": user["user_id"]},
        }
        if last_read_iso:
            try:
                dt = datetime.fromisoformat(last_read_iso.replace("Z", "+00:00"))
                q["created_at"] = {"$gt": dt}
            except Exception:
                pass
        unread = await db.community_messages.count_documents(q)

        # Fetch the most-recent message (from anyone) for the preview snippet
        last_msg = await db.community_messages.find_one(
            {"trip_id": tid}, {"_id": 0}, sort=[("created_at", -1)]
        )
        last_created = None
        if last_msg and last_msg.get("created_at"):
            ca = last_msg["created_at"]
            last_created = ca.isoformat() if hasattr(ca, "isoformat") else str(ca)

        results.append({
            "trip_id": tid,
            "title": t.get("title"),
            "destination": t.get("destination"),
            "cover_image_url": t.get("cover_image_url"),
            "unread_count": unread,
            "last_message": ((last_msg or {}).get("content") or "")[:140],
            "last_message_at": last_created,
            "last_message_name": (last_msg or {}).get("name"),
            "last_message_by_me": bool(last_msg and last_msg.get("user_id") == user["user_id"]),
        })
        total_unread += unread

    # Sort by most-recent chat activity first
    results.sort(key=lambda r: r["last_message_at"] or "", reverse=True)
    return {"trips": results, "total_unread": total_unread}


# ---- AI itinerary assistant for community trip creation ------------

class CommunityAssistIn(BaseModel):
    destination: str = Field(min_length=2, max_length=60)
    start_date: str
    end_date: str
    vibe: Optional[str] = None
    hint: Optional[str] = Field(default=None, max_length=200)
    language: str = "en"


@api.post("/community/assist-itinerary")
async def community_assist_itinerary(payload: CommunityAssistIn, user=Depends(get_current_user)):
    lang_names = {
        "en": "English", "it": "Italian", "es": "Spanish",
        "fr": "French", "de": "German",
    }
    target_lang = lang_names.get(payload.language, "English")

    system = (
        "You help travelers write a friendly, authentic pitch for a community group trip they're "
        "organizing on WeFly. Keep it energetic but honest, Gen Z friendly, no cliches. "
        f"ALL text must be in {target_lang}. Respond in strict JSON only."
    )

    schema = {
        "title_suggestion": f"a punchy title (in {target_lang}, 3-6 words)",
        "description": f"warm 3-4 sentence group-trip pitch (in {target_lang}, ~300 chars, first person plural 'we')",
        "highlights": [
            f"6-8 concrete daily bullets in {target_lang}",
            "each bullet 5-9 words",
        ]
    }

    vibe_line = f"Vibe: {payload.vibe}. " if payload.vibe else ""
    hint_line = f"Extra user notes: {payload.hint}. " if payload.hint else ""

    prompt = (
        f"Trip: {payload.destination}, from {payload.start_date} to {payload.end_date}. "
        f"{vibe_line}{hint_line}"
        f"Write a group-trip pitch (JSON only) using this schema:\n{json.dumps(schema)}"
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"wefly-comm-{uuid.uuid4().hex[:8]}",
        system_message=system,
    ).with_model("gemini", "gemini-3-flash-preview")

    response_text = ""
    from emergentintegrations.llm.chat import TextDelta, StreamDone
    async for ev in chat.stream_message(UserMessage(text=prompt)):
        if isinstance(ev, TextDelta):
            response_text += ev.content
        elif isinstance(ev, StreamDone):
            break

    cleaned = response_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(json)?", "", cleaned).strip()
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3].strip()
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError:
        m = re.search(r"\{[\s\S]*\}", cleaned)
        data = json.loads(m.group(0)) if m else {}

    highlights = data.get("highlights") or []
    if isinstance(highlights, str):
        highlights = [highlights]
    highlights = [str(h).strip() for h in highlights if h][:8]

    return {
        "title_suggestion": (data.get("title_suggestion") or "").strip(),
        "description": (data.get("description") or "").strip(),
        "highlights": highlights,
    }


# ==================================================================
# COMMUNITY COVER IMAGE — AI-generated destination photo
# ==================================================================
class CommunityCoverIn(BaseModel):
    destination: str = Field(min_length=2, max_length=80)
    vibe: Optional[str] = None
    hint: Optional[str] = Field(default=None, max_length=200)


def _cover_prompt(destination: str, vibe: Optional[str], hint: Optional[str]) -> str:
    """Build a photorealistic prompt for the destination cover image."""
    vibe_mood = {
        "chill": "relaxed golden-hour warm light, wide open composition, dreamy",
        "party": "vibrant nightlife or festival, string lights, dusk energy, cinematic",
        "cultural": "historic architecture, warm afternoon light, editorial travel magazine style",
        "adventure": "epic natural landscape, dramatic sky, wide angle, moody",
    }
    mood = vibe_mood.get((vibe or "chill").lower(), vibe_mood["chill"])
    extra = f" Include a hint of: {hint}." if hint else ""
    return (
        f"Ultra-realistic cinematic travel photograph of {destination}. "
        f"{mood}. Iconic landmarks, characteristic architecture and landscape recognizable "
        f"as {destination}. Landscape orientation, 16:9, high resolution, sharp focus, "
        f"vivid but natural colors, no text, no watermarks, no people close to camera, "
        f"the destination itself is the hero of the shot.{extra}"
    )


async def _generate_cover_image_b64(destination: str, vibe: Optional[str], hint: Optional[str]) -> Tuple[bytes, str]:
    """Call Gemini Nano Banana via the Emergent LLM key. Returns (image_bytes, mime_type)."""
    from emergentintegrations.llm.chat import LlmChat as _LlmChat, UserMessage as _UserMessage

    prompt = _cover_prompt(destination, vibe, hint)
    chat = _LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"wefly-cover-{uuid.uuid4().hex[:8]}",
        system_message=(
            "You are an expert travel photographer. Return ONE landscape photograph "
            "of the requested destination. No text overlays, no people posing."
        ),
    ).with_model("gemini", "gemini-3.1-flash-image-preview").with_params(modalities=["image", "text"])

    _, images = await chat.send_message_multimodal_response(_UserMessage(text=prompt))
    if not images:
        raise HTTPException(status_code=502, detail="AI cover generation returned no image")
    img = images[0]
    b64 = img.get("data") or ""
    mime = img.get("mime_type") or "image/png"
    if not b64:
        raise HTTPException(status_code=502, detail="AI cover generation returned empty data")
    return base64.b64decode(b64), mime


@api.post("/community/assist-cover")
async def community_assist_cover(
    payload: CommunityCoverIn,
    request: Request,
    user=Depends(get_current_user),
):
    """Generate a photorealistic cover image for a community trip's destination.

    The image is stored in the `community_cover_images` collection and can be fetched
    by the returned `cover_url` (public, no auth required). This makes it referenceable
    from anywhere in the app (WebView, share previews, etc.) once the trip is created.
    """
    image_bytes, mime = await _generate_cover_image_b64(
        payload.destination, payload.vibe, payload.hint,
    )

    cover_id = f"cover_{uuid.uuid4().hex[:12]}"
    await db.community_cover_images.insert_one({
        "cover_id": cover_id,
        "user_id": user["user_id"],
        "destination": payload.destination,
        "vibe": payload.vibe,
        "mime_type": mime,
        "image_b64": base64.b64encode(image_bytes).decode("ascii"),
        "size_bytes": len(image_bytes),
        "created_at": datetime.now(timezone.utc),
    })

    # Build absolute-ish URL — the frontend prepends its own EXPO_BACKEND_URL when it's a
    # relative path, so returning a `/api/...` path keeps this environment-portable.
    cover_url = f"/api/community/covers/{cover_id}"
    return {
        "cover_id": cover_id,
        "cover_url": cover_url,
        "mime_type": mime,
        "destination": payload.destination,
    }


@api.get("/community/covers/{cover_id}")
async def get_community_cover(cover_id: str):
    """Serve a previously-generated community cover image. Public (no auth)."""
    doc = await db.community_cover_images.find_one({"cover_id": cover_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Cover not found")
    try:
        img_bytes = base64.b64decode(doc["image_b64"])
    except Exception:
        raise HTTPException(status_code=500, detail="Cover corrupted")
    return Response(
        content=img_bytes,
        media_type=doc.get("mime_type") or "image/png",
        headers={"Cache-Control": "public, max-age=604800, immutable"},
    )


# ==================================================================
# ROAD TRIP — multi-stop AI itinerary with FlixBus segments
# ==================================================================
class RoadTripStop(BaseModel):
    city: str
    days: int = Field(ge=1, le=7)


class RoadTripGenerateIn(BaseModel):
    stops: List[RoadTripStop] = Field(min_length=2, max_length=6)
    budget: str = "smart"
    interests: List[str] = []
    departure_city: Optional[str] = None
    language: str = "en"
    travel_dates: Optional[str] = None


async def generate_roadtrip_with_gemini(payload: RoadTripGenerateIn) -> Dict[str, Any]:
    lang_names = {
        "en": "English", "it": "Italian (Italiano)", "es": "Spanish (Español)",
        "fr": "French (Français)", "de": "German (Deutsch)",
    }
    target_lang = lang_names.get(payload.language, "English")
    stops_desc = " → ".join([f"{s.city} ({s.days}d)" for s in payload.stops])

    system = (
        "You are WeFly, a road-trip planner for Gen Z & Millennials. "
        "You design multi-stop European road trips with FlixBus/train legs between cities. "
        "For each stop, produce a day-by-day plan. Between stops, include a 'transport' activity "
        "showing the FlixBus route (e.g. Prague → Vienna, 4h30, €19). "
        f"ALL user-facing text must be in {target_lang}. Respond in strict JSON only."
    )

    schema = {
        "summary": f"string in {target_lang}",
        "total_estimated_cost_eur": 0.0,
        "days": [
            {
                "day": 1,
                "title": f"string in {target_lang}",
                "stop_city": "current city",
                "activities": [
                    {
                        "time": "e.g. 09:00",
                        "title": f"activity title in {target_lang}",
                        "description": f"in {target_lang}",
                        "category": "one of: food, culture, nightlife, nature, transport, stay, shopping, activity, tour, transfer",
                        "estimated_cost_eur": 0.0,
                        "location": "neighborhood",
                        "partner": "OPTIONAL: FlixBus | Booking.com | GetYourGuide | Tripadvisor | Skyscanner | GoOpti"
                    }
                ]
            }
        ],
        "recommended_stay": {"name": f"string in {target_lang}", "subtitle": ""},
        "recommended_transport": {"name": f"e.g. FlixBus multi-city pass", "subtitle": ""},
        "recommended_tour": {"name": f"string in {target_lang}", "subtitle": ""}
    }

    interests_str = ", ".join(payload.interests) if payload.interests else "generalist"
    prompt = (
        f"Plan a road trip visiting these cities in order (with days per stop): {stops_desc}. "
        f"Departure city: {payload.departure_city or payload.stops[0].city}. "
        f"Budget: {payload.budget}. Interests: {interests_str}. "
        f"{('Travel dates: ' + payload.travel_dates + '. Take season into account (weather, seasonal events). ') if payload.travel_dates else ''}"
        f"For every transition between cities, add a day (or a morning activity) with category='transport', "
        f"partner='FlixBus', title referring to the bus route (e.g. 'FlixBus: {payload.stops[0].city} → {payload.stops[1].city if len(payload.stops)>1 else '...'}'). "
        f"Total days = sum of days per stop. Structure days sequentially, marking `stop_city` for each day. "
        f"ALL text in {target_lang}. Respond ONLY in JSON:\n{json.dumps(schema)}"
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"wefly-rt-{uuid.uuid4().hex[:8]}",
        system_message=system,
    ).with_model("gemini", "gemini-3-flash-preview")

    response_text = ""
    from emergentintegrations.llm.chat import TextDelta, StreamDone
    async for ev in chat.stream_message(UserMessage(text=prompt)):
        if isinstance(ev, TextDelta):
            response_text += ev.content
        elif isinstance(ev, StreamDone):
            break

    cleaned = response_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(json)?", "", cleaned).strip()
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3].strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        m = re.search(r"\{[\s\S]*\}", cleaned)
        if not m:
            raise HTTPException(status_code=502, detail="AI returned invalid JSON")
        return json.loads(m.group(0))


@api.post("/road-trips/generate")
async def generate_roadtrip(payload: RoadTripGenerateIn, request: Request):
    user_id: Optional[str] = None
    me = await _optional_user(request)
    if me:
        user_id = me["user_id"]

    ai_data = await generate_roadtrip_with_gemini(payload)
    itinerary_id = f"itin_{uuid.uuid4().hex[:12]}"
    # Enrichment based on last stop city (or per-day if stop_city set)
    dest_label = " · ".join([s.city for s in payload.stops])
    enriched_days, essentials = enrich_with_affiliates(ai_data, payload.stops[-1].city, itinerary_id)
    # Also enrich per-day stop_city-based transport activities
    for d in enriched_days:
        stop_city = d.get("stop_city") or payload.stops[-1].city
        for act in d.get("activities", []) or []:
            if act.get("category") == "transport":
                p_name, url = build_affiliate_url("FlixBus", "transport", stop_city, act.get("title", ""), itinerary_id)
                if url:
                    act["partner"] = "FlixBus"
                    act["affiliate_url"] = url

    origin_code = infer_iata(payload.departure_city or payload.stops[0].city)
    dest_code = infer_iata(payload.stops[-1].city)
    total_days = sum(s.days for s in payload.stops)

    itin_doc = {
        "itinerary_id": itinerary_id,
        "user_id": user_id,
        "destination": dest_label,
        "origin_code": origin_code,
        "destination_code": dest_code,
        "duration_days": total_days,
        "budget": payload.budget,
        "interests": payload.interests,
        "days": enriched_days,
        "essentials": [e.dict() for e in essentials],
        "total_estimated_cost_eur": float(ai_data.get("total_estimated_cost_eur", 0)),
        "summary": ai_data.get("summary", ""),
        "created_at": datetime.now(timezone.utc),
        "saved": False,
        "trip_type": "road_trip",
        "stops": [s.dict() for s in payload.stops],
        "travel_dates": payload.travel_dates,
        "language": payload.language,
        "chat_history": [],
    }
    await db.itineraries.insert_one({**itin_doc})
    itin_doc.pop("_id", None)
    return itin_doc


# ==================================================================
# GROUP PACKAGES — curated ready-to-buy tours
# ==================================================================
GROUP_PACKAGES: List[Dict[str, Any]] = [
    {
        "package_id": "interrail-balkans-10",
        "title": "Interrail Balkans",
        "subtitle": "10-day rail adventure across 5 countries",
        "destination": "Ljubljana · Zagreb · Belgrade · Sofia · Athens",
        "duration_days": 10,
        "price_eur_cents": 49000,
        "spots_available": 8,
        "spots_total": 12,
        "date_from": "2026-05-14",
        "date_to": "2026-05-23",
        "cover_image_url": "https://images.unsplash.com/photo-1509475826633-fed577a2c71b?auto=format&fit=crop&w=1400&q=80",
        "highlights": ["Interrail Global Pass included", "Hostel accommodation", "Local food tours", "Small group (12 max)"],
        "vibe": "adventure",
    },
    {
        "package_id": "amalfi-coast-7",
        "title": "Rome → Amalfi Coast",
        "subtitle": "Sun, pasta and cliffside sunsets",
        "destination": "Rome · Naples · Positano · Sorrento",
        "duration_days": 7,
        "price_eur_cents": 67000,
        "spots_available": 3,
        "spots_total": 10,
        "date_from": "2026-06-08",
        "date_to": "2026-06-14",
        "cover_image_url": "https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=1400&q=80",
        "highlights": ["Boat tour to Capri", "Cooking class in Naples", "Boutique B&B stays", "Group dinner every night"],
        "vibe": "chill",
    },
    {
        "package_id": "iceland-ring-8",
        "title": "Iceland Ring Road",
        "subtitle": "Northern lights & geothermal magic",
        "destination": "Reykjavík · Vík · Höfn · Akureyri",
        "duration_days": 8,
        "price_eur_cents": 89000,
        "spots_available": 6,
        "spots_total": 8,
        "date_from": "2026-10-04",
        "date_to": "2026-10-11",
        "cover_image_url": "https://images.unsplash.com/photo-1504829857797-ddff29c27927?auto=format&fit=crop&w=1400&q=80",
        "highlights": ["4x4 group rental", "Aurora forecast alerts", "Blue Lagoon entry", "Local guide included"],
        "vibe": "adventure",
    },
    {
        "package_id": "barcelona-beach-5",
        "title": "Barcelona Beach Camp",
        "subtitle": "Gaudí by day, beach clubs by night",
        "destination": "Barcelona · Sitges",
        "duration_days": 5,
        "price_eur_cents": 39000,
        "spots_available": 12,
        "spots_total": 16,
        "date_from": "2026-07-10",
        "date_to": "2026-07-14",
        "cover_image_url": "https://images.unsplash.com/photo-1583422409516-2895a77efded?auto=format&fit=crop&w=1400&q=80",
        "highlights": ["Beachfront hostel", "Tapas tour", "Sagrada Família skip-the-line", "Boat party"],
        "vibe": "party",
    },
    {
        "package_id": "lisbon-nomad-14",
        "title": "Lisbon Digital Nomad",
        "subtitle": "Work from cafés with a view",
        "destination": "Lisbon · Sintra · Cascais",
        "duration_days": 14,
        "price_eur_cents": 82000,
        "spots_available": 4,
        "spots_total": 8,
        "date_from": "2026-04-05",
        "date_to": "2026-04-18",
        "cover_image_url": "https://images.unsplash.com/photo-1555881400-74d7acaacd8b?auto=format&fit=crop&w=1400&q=80",
        "highlights": ["Coworking membership", "Private studio in Alfama", "Surf weekend in Cascais", "Community dinners"],
        "vibe": "chill",
    },
    {
        "package_id": "alps-ski-3",
        "title": "Alps Ski Weekend",
        "subtitle": "Powder, chalets & après-ski",
        "destination": "Chamonix (Mont Blanc)",
        "duration_days": 3,
        "price_eur_cents": 34000,
        "spots_available": 10,
        "spots_total": 20,
        "date_from": "2027-01-16",
        "date_to": "2027-01-18",
        "cover_image_url": "https://images.unsplash.com/photo-1551524559-8af4e6624178?auto=format&fit=crop&w=1400&q=80",
        "highlights": ["3-day lift pass", "Ski rental included", "Shared chalet", "Fondue night"],
        "vibe": "adventure",
    },
]


@api.get("/packages")
async def list_packages():
    return {"packages": GROUP_PACKAGES}


@api.get("/packages/{package_id}")
async def get_package(package_id: str):
    for p in GROUP_PACKAGES:
        if p["package_id"] == package_id:
            return p
    raise HTTPException(status_code=404, detail="Not found")


# ==================================================================
# PAYMENTS — Stripe Checkout for packages
# ==================================================================
class CheckoutIn(BaseModel):
    package_id: str
    billing_email: EmailStr
    app_redirect_url: str


def valid_redirect(value: str) -> bool:
    p = urlparse(value)
    if p.scheme in {"exp", "exps"} and p.netloc:
        return True
    if p.scheme in {"http", "https"}:
        return True
    if p.scheme and p.scheme.isalnum():  # custom scheme e.g. wefly://
        return True
    return False


@api.post("/payments/checkout-session")
async def create_checkout(body: CheckoutIn, user=Depends(get_current_user)):
    pkg = next((p for p in GROUP_PACKAGES if p["package_id"] == body.package_id), None)
    if not pkg:
        raise HTTPException(status_code=404, detail="Unknown package")
    if not valid_redirect(body.app_redirect_url):
        raise HTTPException(status_code=400, detail="Invalid redirect")

    booking_id = f"bk_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc)
    await db.bookings.insert_one({
        "booking_id": booking_id,
        "user_id": user["user_id"],
        "package_id": pkg["package_id"],
        "package_title": pkg["title"],
        "amount_eur_cents": pkg["price_eur_cents"],
        "billing_email": str(body.billing_email),
        "status": "pending",
        "created_at": now,
    })

    if not STRIPE_LIVE:
        # Mock flow: return an in-app URL that presents a fake test card and
        # marks the booking as paid on submit.
        mock_session_id = f"cs_mock_{uuid.uuid4().hex[:12]}"
        await db.bookings.update_one(
            {"booking_id": booking_id},
            {"$set": {"stripe_session_id": mock_session_id, "mock": True}},
        )
        checkout_url = (
            f"{PUBLIC_API_URL}/api/stripe/mock-checkout/{booking_id}"
            f"?redirect_uri={quote(body.app_redirect_url, safe='')}"
        )
        return {"booking_id": booking_id, "checkout_url": checkout_url, "mock": True}

    success_url = (
        f"{PUBLIC_API_URL}/api/stripe/return?session_id={{CHECKOUT_SESSION_ID}}"
        f"&booking_id={booking_id}&redirect_uri={quote(body.app_redirect_url, safe='')}"
    )
    cancel_url = f"{PUBLIC_API_URL}/api/stripe/cancel"

    try:
        session = stripe.checkout.Session.create(
            mode="payment",
            line_items=[{
                "price_data": {
                    "currency": "eur",
                    "unit_amount": pkg["price_eur_cents"],
                    "product_data": {
                        "name": pkg["title"],
                        "description": f"WeFly · {pkg['destination']} · {pkg['duration_days']} days",
                    },
                },
                "quantity": 1,
            }],
            customer_email=str(body.billing_email),
            success_url=success_url,
            cancel_url=cancel_url,
            metadata={"booking_id": booking_id, "user_id": user["user_id"]},
        )
    except Exception as e:
        logger.exception("Stripe session create failed")
        await db.bookings.update_one({"booking_id": booking_id}, {"$set": {"status": "failed"}})
        raise HTTPException(status_code=502, detail=f"Checkout error: {e}")

    await db.bookings.update_one(
        {"booking_id": booking_id},
        {"$set": {"stripe_session_id": session.id}},
    )
    return {"booking_id": booking_id, "checkout_url": session.url, "mock": False}


@api.get("/stripe/mock-checkout/{booking_id}")
async def stripe_mock_checkout_page(booking_id: str, redirect_uri: str):
    """Mock Stripe Checkout page — only served when STRIPE_LIVE is False."""
    if STRIPE_LIVE:
        raise HTTPException(status_code=404, detail="Not available")
    if not valid_redirect(redirect_uri):
        raise HTTPException(status_code=400, detail="Invalid redirect")
    doc = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Booking not found")
    amount_eur = doc["amount_eur_cents"] / 100
    from fastapi.responses import HTMLResponse
    complete_url = (
        f"{PUBLIC_API_URL}/api/stripe/mock-complete?booking_id={booking_id}"
        f"&redirect_uri={quote(redirect_uri, safe='')}"
    )
    html = f"""<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>WeFly · Checkout</title>
<style>
  * {{ box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }}
  body {{ background:#F1F5F9; margin:0; padding:32px 16px; min-height:100vh; display:flex; align-items:center; justify-content:center; }}
  .card {{ max-width:400px; width:100%; background:#fff; border-radius:16px; padding:28px; box-shadow:0 12px 32px rgba(11,17,32,.08); }}
  .brand {{ font-weight:800; letter-spacing:3px; color:#0B1120; font-size:12px; margin-bottom:6px; }}
  h1 {{ font-size:22px; color:#0B1120; margin:4px 0 20px; }}
  .amount {{ font-size:40px; font-weight:800; color:#0B1120; margin-bottom:8px; }}
  .desc {{ color:#475569; font-size:14px; margin-bottom:24px; }}
  .field {{ margin-bottom:14px; }}
  label {{ display:block; font-size:11px; letter-spacing:1.4px; color:#94A3B8; margin-bottom:6px; text-transform:uppercase; font-weight:600; }}
  input {{ width:100%; padding:14px 12px; border:1px solid #E2E8F0; border-radius:10px; font-size:15px; }}
  .row {{ display:flex; gap:12px; }} .row .field {{ flex:1; }}
  button {{ width:100%; padding:16px; background:#EAB308; color:#0B1120; border:none; border-radius:999px; font-weight:800; font-size:15px; cursor:pointer; letter-spacing:.3px; margin-top:8px; }}
  button:hover {{ opacity:.9; }} button:disabled {{ opacity:.5; }}
  .note {{ background:#FEF08A; color:#713F12; padding:10px 12px; border-radius:8px; font-size:12px; margin-bottom:16px; font-weight:600; }}
  .footer {{ text-align:center; font-size:11px; color:#94A3B8; margin-top:16px; letter-spacing:1px; }}
</style></head>
<body><div class="card">
  <div class="brand">WEFLY · SECURE CHECKOUT</div>
  <h1>{doc["package_title"]}</h1>
  <div class="amount">€{amount_eur:.2f}</div>
  <div class="desc">Billed to {doc["billing_email"]}</div>
  <div class="note">🧪 TEST MODE · No real money will be charged</div>
  <form id="pay">
    <div class="field"><label>Card number</label><input value="4242 4242 4242 4242" readonly></div>
    <div class="row">
      <div class="field"><label>Expiry</label><input value="12 / 30" readonly></div>
      <div class="field"><label>CVC</label><input value="123" readonly></div>
    </div>
    <div class="field"><label>Name on card</label><input placeholder="Your name" id="name"></div>
    <button type="submit">Pay €{amount_eur:.2f}</button>
  </form>
  <div class="footer">Powered by WeFly · TEST MODE</div>
</div>
<script>
  document.getElementById('pay').addEventListener('submit', function(e){{
    e.preventDefault();
    e.target.querySelector('button').textContent = 'Processing…';
    e.target.querySelector('button').disabled = true;
    window.location.href = "{complete_url}";
  }});
</script></body></html>"""
    return HTMLResponse(content=html)


@api.get("/stripe/mock-complete")
async def stripe_mock_complete(booking_id: str, redirect_uri: str):
    if STRIPE_LIVE:
        raise HTTPException(status_code=404, detail="Not available")
    if not valid_redirect(redirect_uri):
        raise HTTPException(status_code=400, detail="Invalid redirect")
    await db.bookings.update_one(
        {"booking_id": booking_id, "status": {"$ne": "paid"}},
        {"$set": {
            "status": "paid",
            "stripe_payment_intent_id": f"pi_mock_{uuid.uuid4().hex[:12]}",
            "paid_at": datetime.now(timezone.utc),
        }},
    )
    separator = "&" if "?" in redirect_uri else "?"
    return RedirectResponse(f"{redirect_uri}{separator}booking_id={quote(booking_id)}&mock=1")


@api.get("/stripe/return")
async def stripe_return(session_id: str, booking_id: str, redirect_uri: str):
    if not valid_redirect(redirect_uri):
        raise HTTPException(status_code=400, detail="Invalid redirect")
    try:
        session = stripe.checkout.Session.retrieve(session_id)
    except Exception:
        raise HTTPException(status_code=502, detail="Session retrieve failed")
    if session.metadata.get("booking_id") != booking_id:
        raise HTTPException(status_code=400, detail="Booking mismatch")

    # In test mode without a webhook secret we optimistically mark paid based on Stripe's session state
    if session.get("payment_status") == "paid":
        await db.bookings.update_one(
            {"booking_id": booking_id, "status": {"$ne": "paid"}},
            {"$set": {
                "status": "paid",
                "stripe_payment_intent_id": session.get("payment_intent"),
                "paid_at": datetime.now(timezone.utc),
            }},
        )

    separator = "&" if "?" in redirect_uri else "?"
    return RedirectResponse(f"{redirect_uri}{separator}session_id={quote(session_id)}&booking_id={quote(booking_id)}")


@api.get("/stripe/cancel")
async def stripe_cancel():
    return {"message": "Payment cancelled"}


@api.post("/stripe/webhook")
async def stripe_webhook(request: Request):
    payload = await request.body()
    signature = request.headers.get("stripe-signature", "")
    event: Dict[str, Any]
    if STRIPE_WEBHOOK_SECRET:
        try:
            event = stripe.Webhook.construct_event(payload, signature, STRIPE_WEBHOOK_SECRET)
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid signature")
    else:
        try:
            event = json.loads(payload.decode("utf-8"))
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid payload")

    event_id = event.get("id", f"evt_{uuid.uuid4().hex}")
    try:
        await db.stripe_events.insert_one({
            "event_id": event_id,
            "type": event.get("type"),
            "received_at": datetime.now(timezone.utc),
        })
    except Exception:
        return {"received": True, "duplicate": True}

    if event.get("type") == "checkout.session.completed":
        session = (event.get("data") or {}).get("object") or {}
        booking_id = ((session.get("metadata") or {}).get("booking_id"))
        if booking_id and session.get("payment_status") == "paid":
            await db.bookings.update_one(
                {"booking_id": booking_id, "status": {"$ne": "paid"}},
                {"$set": {
                    "status": "paid",
                    "stripe_payment_intent_id": session.get("payment_intent"),
                    "paid_at": datetime.now(timezone.utc),
                }},
            )
    return {"received": True}


@api.get("/bookings/{booking_id}")
async def get_booking(booking_id: str, user=Depends(get_current_user)):
    doc = await db.bookings.find_one({"booking_id": booking_id, "user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    return doc


# ==================================================================
# BOOKING RECEIPT PDF
# ==================================================================
def _build_receipt_pdf(booking: Dict[str, Any], user: Dict[str, Any],
                       package: Optional[Dict[str, Any]]) -> bytes:
    """Render a nicely-styled A4 PDF receipt using reportlab. Returns raw bytes."""
    import io
    from reportlab.lib.pagesizes import A4
    from reportlab.lib import colors as rl_colors
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.lib.enums import TA_LEFT, TA_RIGHT, TA_CENTER
    from reportlab.platypus import (
        SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    )

    BRAND_PRIMARY = rl_colors.HexColor("#0B1120")
    BRAND_SECONDARY = rl_colors.HexColor("#9BCFA5")
    BRAND_TERTIARY = rl_colors.HexColor("#E7F3EA")
    INK = rl_colors.HexColor("#111827")
    MUTED = rl_colors.HexColor("#6B7280")
    LINE = rl_colors.HexColor("#E5E7EB")

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=18 * mm, rightMargin=18 * mm,
        topMargin=18 * mm, bottomMargin=18 * mm,
        title=f"WeFly receipt {booking['booking_id']}",
        author="WeFly",
    )

    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name="Kicker",
        fontName="Helvetica-Bold",
        fontSize=8, leading=10, textColor=BRAND_SECONDARY,
        alignment=TA_LEFT,
    ))
    styles.add(ParagraphStyle(
        name="H1",
        fontName="Helvetica-Bold",
        fontSize=28, leading=32, textColor=INK,
    ))
    styles.add(ParagraphStyle(
        name="H2",
        fontName="Helvetica-Bold",
        fontSize=14, leading=18, textColor=INK,
    ))
    styles.add(ParagraphStyle(
        name="Label",
        fontName="Helvetica",
        fontSize=8, leading=10, textColor=MUTED,
        alignment=TA_LEFT, spaceAfter=2,
    ))
    styles.add(ParagraphStyle(
        name="Value",
        fontName="Helvetica-Bold",
        fontSize=11, leading=14, textColor=INK,
    ))
    styles.add(ParagraphStyle(
        name="RightLabel", parent=styles["Label"], alignment=TA_RIGHT,
    ))
    styles.add(ParagraphStyle(
        name="RightValue", parent=styles["Value"], alignment=TA_RIGHT,
    ))
    styles.add(ParagraphStyle(
        name="FooterSmall",
        fontName="Helvetica",
        fontSize=8, leading=11, textColor=MUTED,
        alignment=TA_CENTER,
    ))

    story: List[Any] = []

    # ---------- Header: WeFly logo (text) + "RECEIPT" badge ----------
    logo_para = Paragraph(
        '<font name="Helvetica-Bold" size="24" color="#0B1120">Wefly</font>'
        '<font name="Helvetica-Bold" size="24" color="#9BCFA5"> ✈</font>',
        styles["Normal"],
    )
    receipt_badge = Paragraph(
        '<para align="right">'
        '<font name="Helvetica-Bold" size="9" color="#9BCFA5">RECEIPT</font><br/>'
        f'<font name="Helvetica" size="9" color="#6B7280">'
        f'No. {booking["booking_id"].upper()}</font>'
        '</para>',
        styles["Normal"],
    )
    header_tbl = Table([[logo_para, receipt_badge]], colWidths=[100 * mm, 74 * mm])
    header_tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(header_tbl)
    story.append(Spacer(1, 4 * mm))

    # Divider
    story.append(_pdf_hr(LINE))
    story.append(Spacer(1, 6 * mm))

    # ---------- Title ----------
    tagline = "Thanks for booking with WeFly."
    story.append(Paragraph(tagline, styles["H1"]))
    story.append(Spacer(1, 8 * mm))

    # ---------- Two-column meta ----------
    def kv(label: str, value: str, right: bool = False) -> Any:
        return [
            Paragraph(label.upper(), styles["RightLabel" if right else "Label"]),
            Paragraph(value or "—", styles["RightValue" if right else "Value"]),
        ]

    def _fmt_dt(iso_or_dt: Any) -> str:
        if not iso_or_dt:
            return "—"
        try:
            if isinstance(iso_or_dt, str):
                d = iso_or_dt.split("T")[0]
                y, m, day = d.split("-")
                return f"{int(day):02d} {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][int(m)-1]} {y}"
            # datetime
            return iso_or_dt.strftime("%d %b %Y")
        except Exception:
            return str(iso_or_dt)

    customer_name = user.get("name") or booking.get("billing_email") or "—"
    customer_email = user.get("email") or booking.get("billing_email") or "—"
    booked_on = _fmt_dt(booking.get("paid_at") or booking.get("created_at"))

    meta_rows = [
        [
            Paragraph("BILLED TO", styles["Label"]),
            Paragraph("BOOKING DATE", styles["RightLabel"]),
        ],
        [
            Paragraph(f"<b>{customer_name}</b><br/>{customer_email}", styles["Normal"]),
            Paragraph(f"<para align='right'><b>{booked_on}</b></para>", styles["Normal"]),
        ],
    ]
    meta_tbl = Table(meta_rows, colWidths=[87 * mm, 87 * mm])
    meta_tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 4),
        ("TOPPADDING", (0, 1), (-1, 1), 0),
    ]))
    story.append(meta_tbl)
    story.append(Spacer(1, 8 * mm))
    story.append(_pdf_hr(LINE))
    story.append(Spacer(1, 6 * mm))

    # ---------- Line items table ----------
    pkg_title = (package or {}).get("title") or booking.get("description") or "WeFly booking"
    pkg_destination = (package or {}).get("destination") or ""
    duration_days = (package or {}).get("duration_days")
    start_d = _fmt_dt((package or {}).get("start_date"))
    end_d = _fmt_dt((package or {}).get("end_date"))
    date_range = f"{start_d} → {end_d}" if start_d != "—" and end_d != "—" else "—"

    currency = booking.get("currency") or "EUR"
    amount_cents = int(booking.get("amount_eur_cents") or 0)
    amount = amount_cents / 100.0
    amount_fmt = f"€{amount:,.2f}" if currency == "EUR" else f"{amount:,.2f} {currency}"

    description_para = Paragraph(
        f"<b>{pkg_title}</b><br/>"
        f"<font size='9' color='#6B7280'>"
        f"{pkg_destination}"
        + (f" · {duration_days} days" if duration_days else "")
        + (f"<br/>{date_range}" if date_range != "—" else "")
        + "</font>",
        styles["Normal"],
    )

    line_items = [
        [
            Paragraph("<b>Description</b>", styles["Label"]),
            Paragraph("<b>Qty</b>", styles["RightLabel"]),
            Paragraph("<b>Amount</b>", styles["RightLabel"]),
        ],
        [
            description_para,
            Paragraph("<para align='right'>1</para>", styles["Normal"]),
            Paragraph(f"<para align='right'>{amount_fmt}</para>", styles["Value"]),
        ],
    ]
    items_tbl = Table(line_items, colWidths=[110 * mm, 20 * mm, 44 * mm])
    items_tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, 0), 0.6, LINE),
        ("TOPPADDING", (0, 1), (-1, 1), 8),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 8),
        ("LINEBELOW", (0, 1), (-1, 1), 0.6, LINE),
    ]))
    story.append(items_tbl)
    story.append(Spacer(1, 4 * mm))

    # ---------- Totals ----------
    total_rows = [
        [Paragraph("Subtotal", styles["Label"]),
         Paragraph(f"<para align='right'>{amount_fmt}</para>", styles["Normal"])],
        [Paragraph("VAT (included)", styles["Label"]),
         Paragraph("<para align='right'>—</para>", styles["Normal"])],
        [Paragraph("<b>TOTAL PAID</b>", styles["Value"]),
         Paragraph(f"<para align='right'><b>{amount_fmt}</b></para>", styles["H2"])],
    ]
    totals_tbl = Table(total_rows, colWidths=[130 * mm, 44 * mm])
    totals_tbl.setStyle(TableStyle([
        ("LINEABOVE", (0, 2), (-1, 2), 0.8, BRAND_PRIMARY),
        ("TOPPADDING", (0, 2), (-1, 2), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(totals_tbl)
    story.append(Spacer(1, 12 * mm))

    # ---------- Payment method box ----------
    paid_status = (booking.get("status") or "paid").upper()
    method = (booking.get("provider") or "Stripe (mock)").title()
    payment_box_content = Table([
        [Paragraph("PAYMENT STATUS", styles["Label"]),
         Paragraph("PAYMENT METHOD", styles["Label"])],
        [
            Paragraph(f'<font name="Helvetica-Bold" color="#065F46">{paid_status}</font>', styles["Value"]),
            Paragraph(method, styles["Value"]),
        ],
    ], colWidths=[85 * mm, 89 * mm])
    payment_box_content.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), BRAND_TERTIARY),
        ("BOX", (0, 0), (-1, -1), 0, BRAND_TERTIARY),
        ("LEFTPADDING", (0, 0), (-1, -1), 12),
        ("RIGHTPADDING", (0, 0), (-1, -1), 12),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    story.append(payment_box_content)
    story.append(Spacer(1, 12 * mm))

    # ---------- Footer text ----------
    story.append(_pdf_hr(LINE))
    story.append(Spacer(1, 4 * mm))
    story.append(Paragraph(
        "WeFly · I, You, WeFly<br/>"
        "This receipt has been issued electronically and is valid without a signature.<br/>"
        "For assistance contact support@wefly.travel — quote your booking reference above.",
        styles["FooterSmall"],
    ))

    doc.build(story)
    return buf.getvalue()


def _pdf_hr(color) -> Any:
    """Return a thin horizontal rule (via a 1-cell Table) that plays well with reportlab flow."""
    from reportlab.platypus import Table, TableStyle
    t = Table([[""]], colWidths=[174 * 2.83464567])  # mm→pt
    t.setStyle(TableStyle([
        ("LINEBELOW", (0, 0), (-1, -1), 0.6, color),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
    ]))
    return t


@api.get("/bookings/{booking_id}/receipt.pdf")
async def get_booking_receipt(booking_id: str, user=Depends(get_current_user)):
    """Return a PDF receipt for a paid booking. Only the owner can download it."""
    booking = await db.bookings.find_one(
        {"booking_id": booking_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Not found")
    if booking.get("status") != "paid":
        raise HTTPException(status_code=409, detail="Booking not yet paid")

    package = next(
        (p for p in GROUP_PACKAGES if p.get("package_id") == booking.get("package_id")),
        None,
    )

    pdf_bytes = _build_receipt_pdf(booking, user, package)
    filename = f"WeFly-receipt-{booking_id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "private, max-age=60",
        },
    )


@api.get("/bookings/mine/list")
async def list_my_bookings(
    user=Depends(get_current_user),
    status: Optional[str] = None,
):
    """Return the current user's bookings, most-recent first.

    `status` can be "paid" to filter only successfully-purchased trips.
    Each booking is enriched with the referenced package title + cover image
    when a package_id is present so the client can render nice cards without
    additional round-trips.
    """
    q: Dict[str, Any] = {"user_id": user["user_id"]}
    if status:
        q["status"] = status
    cursor = db.bookings.find(q, {"_id": 0}).sort("created_at", -1)
    items = await cursor.to_list(100)

    # Bulk-fetch referenced packages (in-memory curated list, not a DB collection)
    pkg_ids = {b.get("package_id") for b in items if b.get("package_id")}
    pkgs: Dict[str, Dict[str, Any]] = {
        p["package_id"]: p
        for p in GROUP_PACKAGES
        if p.get("package_id") in pkg_ids
    }

    enriched: List[Dict[str, Any]] = []
    for b in items:
        pkg = pkgs.get(b.get("package_id") or "")
        enriched.append({
            **b,
            "package": {
                "package_id": pkg["package_id"],
                "title": pkg.get("title"),
                "destination": pkg.get("destination"),
                "cover_image_url": pkg.get("cover_image_url"),
                "start_date": pkg.get("start_date"),
                "end_date": pkg.get("end_date"),
                "duration_days": pkg.get("duration_days"),
            } if pkg else None,
        })
    return {"bookings": enriched}


# ==================================================================
# FLIGHT PRICE MONITOR — simulated data + AI recommendation
# ==================================================================
class FlightMonitorIn(BaseModel):
    origin_city: str = Field(min_length=2, max_length=60)
    destination_city: str = Field(min_length=2, max_length=60)
    # New precise-date fields
    departure_date: Optional[str] = None  # YYYY-MM-DD
    return_date: Optional[str] = None     # YYYY-MM-DD (only for round-trip)
    trip_type: str = "round_trip"         # "one_way" | "round_trip"
    # Cabin class: "economy" | "premium_economy" | "business" | "first"
    cabin_class: str = "economy"
    # Legacy fallback (still accepted): travel_month like "June 2026"
    travel_month: Optional[str] = None
    language: str = "en"


# Rough base prices for common European/global routes (EUR, round-trip economy)
_ROUTE_BASE_PRICES: Dict[str, int] = {
    # Europe intra
    "milan-london": 130, "milan-paris": 110, "milan-barcelona": 95,
    "milan-berlin": 150, "milan-lisbon": 160, "milan-amsterdam": 140,
    "rome-paris": 130, "rome-london": 150, "rome-barcelona": 110,
    "milan-athens": 180, "milan-madrid": 130, "milan-prague": 145,
    "milan-vienna": 130, "milan-budapest": 165, "milan-dublin": 175,
    "milan-reykjavik": 340, "milan-copenhagen": 195,
    # Long haul
    "milan-new york": 480, "milan-tokyo": 720, "milan-bangkok": 580,
    "milan-los angeles": 620, "milan-dubai": 380, "milan-cairo": 240,
}


# Month index -> multiplier (0 = January)
_MONTH_MULT = [
    0.75, 0.75, 0.85, 0.95, 1.05, 1.25,
    1.45, 1.50, 1.05, 0.90, 0.80, 1.35,
]

# Cabin class multiplier vs base economy
_CABIN_CLASS_MULT: Dict[str, float] = {
    "economy": 1.0,
    "premium_economy": 1.65,
    "business": 3.50,
    "first": 6.20,
}


def _cabin_multiplier(cabin_class: Optional[str]) -> float:
    return _CABIN_CLASS_MULT.get((cabin_class or "economy").lower(), 1.0)


# Departure weekday multiplier (Mon=0 .. Sun=6). Fri/Sun are pricier, Tue/Wed cheaper.
_DEP_WEEKDAY_MULT = [0.97, 0.92, 0.93, 1.02, 1.12, 1.05, 1.10]
# Return weekday multiplier — Sunday returns are most expensive
_RET_WEEKDAY_MULT = [1.00, 0.95, 0.96, 1.02, 1.08, 1.02, 1.15]


def _slugify_route(a: str, b: str) -> str:
    return f"{a.strip().lower()}-{b.strip().lower()}"


def _base_price(origin: str, destination: str) -> int:
    key = _slugify_route(origin, destination)
    if key in _ROUTE_BASE_PRICES:
        return _ROUTE_BASE_PRICES[key]
    reverse = _slugify_route(destination, origin)
    if reverse in _ROUTE_BASE_PRICES:
        return _ROUTE_BASE_PRICES[reverse]
    # Heuristic default (short-haul EU)
    return 175


_LEGACY_SEASON_MULT = {
    "january": 0.75, "february": 0.75, "march": 0.85, "april": 0.95,
    "may": 1.05, "june": 1.25, "july": 1.45, "august": 1.5,
    "september": 1.05, "october": 0.9, "november": 0.8, "december": 1.35,
}


def _season_multiplier_from_month_str(month_str: str) -> float:
    m = (month_str or "").lower()
    for k, v in _LEGACY_SEASON_MULT.items():
        if k in m:
            return v
    return 1.0


def _parse_iso(d: Optional[str]) -> Optional[date]:
    if not d:
        return None
    try:
        return date.fromisoformat(d.strip())
    except Exception:
        return None


def _days_until(target: date) -> int:
    today = date.today()
    return (target - today).days


def _advance_purchase_multiplier(days_until_departure: int) -> float:
    """Prices are cheapest in the ~4-8 weeks window before departure, spike close to departure,
    and are slightly elevated far in advance."""
    d = days_until_departure
    if d <= 0:
        return 1.60           # departure day / past — spot price is very high
    if d <= 3:
        return 1.45           # last-minute
    if d <= 7:
        return 1.28
    if d <= 14:
        return 1.15
    if d <= 28:
        return 1.03
    if d <= 56:
        return 0.94           # sweet spot 4-8 weeks
    if d <= 90:
        return 0.98
    if d <= 180:
        return 1.05
    return 1.10               # very far → still slightly elevated (award seats gone)


def build_price_history(
    origin: str,
    destination: str,
    departure_date: Optional[date],
    return_date: Optional[date],
    trip_type: str,
    cabin_class: str = "economy",
    fallback_month: Optional[str] = None,
) -> Dict[str, Any]:
    """Deterministic pseudo-random 30-day price history for THIS specific date pair.

    The chart shows how the price for the SAME departure/return dates has evolved
    over the past 30 days (i.e. at different days-until-departure values).
    """
    import random
    from math import sin, pi, cos

    base = _base_price(origin, destination)
    cabin_mult = _cabin_multiplier(cabin_class)

    # Seasonality: use departure month if provided, otherwise fallback text.
    if departure_date is not None:
        month_mult = _MONTH_MULT[departure_date.month - 1]
    else:
        month_mult = _season_multiplier_from_month_str(fallback_month or "")

    # Weekday multipliers (departure + return combo for round-trip)
    weekday_mult = 1.0
    if departure_date is not None:
        weekday_mult *= _DEP_WEEKDAY_MULT[departure_date.weekday()]
    if trip_type == "round_trip" and return_date is not None:
        weekday_mult *= _RET_WEEKDAY_MULT[return_date.weekday()]
        # normalize the double multiplication slightly
        weekday_mult = weekday_mult ** 0.5 * 1.0
    # If one-way, apply a discount relative to round-trip base
    trip_type_mult = 0.62 if trip_type == "one_way" else 1.0

    # Duration factor for round-trip: very short (<3d) or very long (>21d) are pricier.
    duration_mult = 1.0
    duration_days: Optional[int] = None
    if trip_type == "round_trip" and departure_date and return_date:
        duration_days = max(1, (return_date - departure_date).days)
        if duration_days <= 2:
            duration_mult = 1.10
        elif duration_days <= 4:
            duration_mult = 1.02
        elif duration_days <= 7:
            duration_mult = 0.97
        elif duration_days <= 14:
            duration_mult = 1.00
        elif duration_days <= 21:
            duration_mult = 1.04
        else:
            duration_mult = 1.12

    # Deterministic seed for this specific query
    seed_str = "|".join([
        origin.lower(), destination.lower(),
        (departure_date.isoformat() if departure_date else fallback_month or ""),
        (return_date.isoformat() if return_date else ""),
        trip_type,
        (cabin_class or "economy").lower(),
    ])
    seed = sum(ord(c) * (i + 1) for i, c in enumerate(seed_str))
    rng = random.Random(seed)

    # Compute days_until_departure (positive = future, 0 = today)
    dtd_now = _days_until(departure_date) if departure_date else 45

    days = 30
    history: List[Dict[str, Any]] = []

    for i in range(days):
        offset = -(days - 1 - i)  # -29..0 (i.e. 29 days ago .. today)
        # At day `offset` in the past, days-until-departure was: dtd_now - offset
        dtd_at_that_time = dtd_now - offset
        # Base center price (cabin class applied once, top-level):
        center_route = base * month_mult * weekday_mult * duration_mult * trip_type_mult * cabin_mult
        # Advance-purchase curve
        ap_mult = _advance_purchase_multiplier(dtd_at_that_time)
        # Small sinusoidal + noise around this centered price
        wave = sin((i / days) * 2 * pi) * 0.06
        noise = (rng.random() - 0.5) * 0.10
        price = center_route * ap_mult * (1 + wave + noise)
        history.append({
            "day_offset": offset,
            "days_until_departure": max(0, dtd_at_that_time),
            "price_eur": round(price, 2),
        })

    prices = [h["price_eur"] for h in history]
    current_price = prices[-1]
    lowest = min(prices)
    highest = max(prices)
    avg = sum(prices) / len(prices)
    week_avg = sum(prices[-7:]) / 7
    prev_week_avg = sum(prices[-14:-7]) / 7
    change_pct = ((week_avg - prev_week_avg) / prev_week_avg) * 100 if prev_week_avg else 0.0

    if change_pct <= -3:
        trend_dir = "falling"
    elif change_pct >= 3:
        trend_dir = "rising"
    else:
        trend_dir = "stable"

    # Sweet-spot heuristic informed by dtd_now:
    # - Departure is imminent (<7d): almost always BUY_NOW
    # - Sweet spot 21-56d + price near/below average and not rising → BUY_NOW
    # - Very far (>90d) + not clearly cheap → WAIT
    # - Otherwise MONITOR
    if dtd_now <= 3:
        rec_action = "BUY_NOW"
    elif dtd_now <= 7 and trend_dir != "falling":
        rec_action = "BUY_NOW"
    elif current_price <= lowest * 1.05 and trend_dir != "rising":
        rec_action = "BUY_NOW"
    elif dtd_now >= 90 and current_price >= avg:
        rec_action = "WAIT"
    elif trend_dir == "falling" and dtd_now > 14:
        rec_action = "WAIT"
    elif trend_dir == "rising" and current_price >= avg:
        rec_action = "BUY_NOW"
    else:
        rec_action = "WATCH"

    # Best weekday to fly out (cheapest DEP weekday × cheapest RET weekday if round-trip)
    dep_idx_sorted = sorted(range(7), key=lambda i: _DEP_WEEKDAY_MULT[i])
    best_dep_weekday = dep_idx_sorted[0]
    best_ret_weekday: Optional[int] = None
    if trip_type == "round_trip":
        ret_idx_sorted = sorted(range(7), key=lambda i: _RET_WEEKDAY_MULT[i])
        best_ret_weekday = ret_idx_sorted[0]

    return {
        "history": history,
        "current_price_eur": round(current_price, 2),
        "lowest_price_eur": round(lowest, 2),
        "highest_price_eur": round(highest, 2),
        "average_price_eur": round(avg, 2),
        "week_change_pct": round(change_pct, 1),
        "trend": trend_dir,
        "recommendation_heuristic": rec_action,
        "days_until_departure": dtd_now,
        "duration_days": duration_days,
        "best_dep_weekday": best_dep_weekday,
        "best_ret_weekday": best_ret_weekday,
    }


async def _gemini_flight_reasoning(
    origin: str, destination: str,
    trip_type: str,
    departure_date: Optional[date], return_date: Optional[date],
    cabin_class: str,
    stats: Dict[str, Any], language: str,
) -> Dict[str, Any]:
    """Ask Gemini for a short recommendation + specific reasons + weekday & booking window advice."""
    lang_names = {
        "en": "English", "it": "Italian", "es": "Spanish",
        "fr": "French", "de": "German",
    }
    target_lang = lang_names.get(language, "English")

    weekday_names_en = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    best_dep_wd = weekday_names_en[stats["best_dep_weekday"]]
    best_ret_wd = weekday_names_en[stats["best_ret_weekday"]] if stats.get("best_ret_weekday") is not None else None

    dtd = stats["days_until_departure"]
    duration = stats.get("duration_days")

    cabin_readable = {
        "economy": "Economy",
        "premium_economy": "Premium Economy",
        "business": "Business",
        "first": "First",
    }.get((cabin_class or "economy").lower(), "Economy")

    system = (
        "You are WeFly's flight price advisor. You get real numeric stats + specific travel dates + cabin class. "
        "Provide a concise BUY_NOW / WAIT / WATCH recommendation with 2-3 short bullet reasons "
        "that reference the specific numbers (%, €, days), plus a best day-of-week to fly, "
        "and a best booking-window tip. "
        f"ALL text must be in {target_lang}. Respond in strict JSON only."
    )

    schema = {
        "action": "one of: BUY_NOW | WAIT | WATCH",
        "headline": f"3-6 word punchy headline in {target_lang}",
        "reasons": [
            f"specific reason 1 in {target_lang} referencing an actual number",
            f"specific reason 2 in {target_lang}",
            f"specific reason 3 in {target_lang}",
        ],
        "best_day_of_week": f"day-of-week advice in {target_lang}, e.g. 'Fly Wed→Tue for cheapest fares'",
        "best_booking_window": f"booking-window advice in {target_lang}, e.g. 'Book within 2 weeks' or 'Wait 3-4 more weeks'"
    }

    trip_desc = (
        f"Round-trip {departure_date} → {return_date} ({duration} days total)"
        if trip_type == "round_trip" and departure_date and return_date
        else f"One-way departing {departure_date}"
        if departure_date
        else "Dates flexible"
    )

    prompt = (
        f"Route: {origin} → {destination}. Trip: {trip_desc}. Cabin class: {cabin_readable}. "
        f"Days until departure: {dtd}. "
        f"Current price: €{stats['current_price_eur']} ({cabin_readable} class simulated). "
        f"30-day low: €{stats['lowest_price_eur']}, high: €{stats['highest_price_eur']}, avg: €{stats['average_price_eur']}. "
        f"Weekly trend: {stats['trend']} ({stats['week_change_pct']:+.1f}%). "
        f"Cheapest departure weekday historically: {best_dep_wd}. "
        + (f"Cheapest return weekday: {best_ret_wd}. " if best_ret_wd else "")
        + f"Heuristic suggests: {stats['recommendation_heuristic']}. "
        f"Give the traveler a clear recommendation and 3 short specific reasons "
        f"(mention {cabin_readable} class if relevant, e.g. business fares are less volatile). "
        f"Respond ONLY in JSON matching this schema:\n{json.dumps(schema)}"
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"wefly-flt-{uuid.uuid4().hex[:8]}",
        system_message=system,
    ).with_model("gemini", "gemini-3-flash-preview")

    response_text = ""
    from emergentintegrations.llm.chat import TextDelta, StreamDone
    async for ev in chat.stream_message(UserMessage(text=prompt)):
        if isinstance(ev, TextDelta):
            response_text += ev.content
        elif isinstance(ev, StreamDone):
            break

    cleaned = response_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(json)?", "", cleaned).strip()
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3].strip()
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError:
        m = re.search(r"\{[\s\S]*\}", cleaned)
        if not m:
            data = {}
        else:
            try:
                data = json.loads(m.group(0))
            except Exception:
                data = {}
    # Sanitize
    action = (data.get("action") or stats["recommendation_heuristic"]).upper().strip()
    if action not in ("BUY_NOW", "WAIT", "WATCH"):
        action = stats["recommendation_heuristic"]
    return {
        "action": action,
        "headline": (data.get("headline") or "").strip() or {
            "en": "Save on your flight", "it": "Risparmia sul volo",
        }.get(language, "Save on your flight"),
        "reasons": data.get("reasons") or [],
        "best_day_of_week": (data.get("best_day_of_week") or "").strip(),
        "best_booking_window": (data.get("best_booking_window") or "").strip(),
        # legacy alias for older frontend
        "best_day_hint": (
            (data.get("best_day_of_week") or "").strip()
            or (data.get("best_booking_window") or "").strip()
        ),
    }


@api.post("/flights/monitor")
async def monitor_flight(payload: FlightMonitorIn):
    trip_type = payload.trip_type if payload.trip_type in ("one_way", "round_trip") else "round_trip"
    cabin_class = (payload.cabin_class or "economy").lower()
    if cabin_class not in _CABIN_CLASS_MULT:
        cabin_class = "economy"
    departure_date = _parse_iso(payload.departure_date)
    return_date = _parse_iso(payload.return_date) if trip_type == "round_trip" else None

    stats = build_price_history(
        payload.origin_city, payload.destination_city,
        departure_date, return_date, trip_type,
        cabin_class=cabin_class,
        fallback_month=payload.travel_month,
    )
    ai = await _gemini_flight_reasoning(
        payload.origin_city, payload.destination_city,
        trip_type, departure_date, return_date,
        cabin_class,
        stats, payload.language,
    )

    campaign = (
        f"flight-monitor-{payload.origin_city.lower().replace(' ', '-')}"
        f"-{payload.destination_city.lower().replace(' ', '-')}"
    )
    google_flights_url = url_google_flights(
        payload.origin_city, payload.destination_city, campaign,
        departure_date=departure_date.isoformat() if departure_date else None,
        return_date=return_date.isoformat() if return_date else None,
        travel_month=payload.travel_month,
        cabin_class=cabin_class,
    )

    return {
        "origin_city": payload.origin_city,
        "destination_city": payload.destination_city,
        "origin_code": infer_iata(payload.origin_city),
        "destination_code": infer_iata(payload.destination_city),
        "trip_type": trip_type,
        "cabin_class": cabin_class,
        "departure_date": departure_date.isoformat() if departure_date else None,
        "return_date": return_date.isoformat() if return_date else None,
        "travel_month": payload.travel_month,
        "duration_days": stats.get("duration_days"),
        "days_until_departure": stats["days_until_departure"],
        "current_price_eur": stats["current_price_eur"],
        "lowest_price_eur": stats["lowest_price_eur"],
        "highest_price_eur": stats["highest_price_eur"],
        "average_price_eur": stats["average_price_eur"],
        "week_change_pct": stats["week_change_pct"],
        "trend": stats["trend"],
        "history": stats["history"],
        "recommendation": ai,
        "google_flights_url": google_flights_url,
        "skyscanner_url": google_flights_url,  # legacy alias
    }


class FlightWatchIn(BaseModel):
    origin_city: str
    destination_city: str
    departure_date: Optional[str] = None
    return_date: Optional[str] = None
    trip_type: str = "round_trip"
    cabin_class: str = "economy"
    travel_month: Optional[str] = None
    target_price_eur: Optional[float] = None


@api.post("/flights/watchlist")
async def add_flight_watch(payload: FlightWatchIn, user=Depends(get_current_user)):
    watch_id = f"fw_{uuid.uuid4().hex[:12]}"
    await db.flight_watches.insert_one({
        "watch_id": watch_id,
        "user_id": user["user_id"],
        "origin_city": payload.origin_city,
        "destination_city": payload.destination_city,
        "departure_date": payload.departure_date,
        "return_date": payload.return_date,
        "trip_type": payload.trip_type,
        "cabin_class": payload.cabin_class,
        "travel_month": payload.travel_month,
        "target_price_eur": payload.target_price_eur,
        "created_at": datetime.now(timezone.utc),
    })
    return {"watch_id": watch_id}


@api.get("/flights/watchlist")
async def list_flight_watches(user=Depends(get_current_user)):
    cursor = db.flight_watches.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1)
    items = await cursor.to_list(100)
    return {"watches": items}


@api.delete("/flights/watchlist/{watch_id}")
async def remove_flight_watch(watch_id: str, user=Depends(get_current_user)):
    await db.flight_watches.delete_one({"watch_id": watch_id, "user_id": user["user_id"]})
    return {"ok": True}


# ------------------------------------------------------------------
# App wiring
# ------------------------------------------------------------------
app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def on_startup():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("user_id", unique=True)
    await db.user_sessions.create_index("session_token", unique=True)
    await db.user_sessions.create_index("user_id")
    await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.itineraries.create_index("itinerary_id", unique=True)
    await db.itineraries.create_index("user_id")
    await db.community_trips.create_index("trip_id", unique=True)
    await db.community_trips.create_index("creator_user_id")
    await db.community_trips.create_index("participants.user_id")
    await db.bookings.create_index("booking_id", unique=True)
    await db.bookings.create_index("user_id")
    await db.bookings.create_index("stripe_session_id", unique=True, sparse=True)
    await db.stripe_events.create_index("event_id", unique=True)
    await db.flight_watches.create_index("watch_id", unique=True)
    await db.flight_watches.create_index("user_id")
    await db.translations_cache.create_index("cache_key", unique=True)

    # Kick off a background warmup so first-time visitors don't pay LLM latency
    # for seed content (packages / trending destinations / partner deals).
    import asyncio as _asyncio
    _asyncio.create_task(_warmup_translation_cache())


async def _warmup_translation_cache():
    """Pre-populate the translations cache for all seed content in all supported
    languages. Runs in the background; failures are silently ignored."""
    try:
        # Give the app a couple of seconds to finish serving initial requests first.
        import asyncio as _asyncio
        await _asyncio.sleep(4)

        # Gather every user-visible string from the seed content
        texts: List[str] = []
        for p in GROUP_PACKAGES:
            for k in ("title", "subtitle", "destination"):
                v = p.get(k)
                if v: texts.append(str(v))
            for h in (p.get("highlights") or []):
                if h: texts.append(str(h))
        for d in TRENDING_DESTINATIONS:
            for k in ("city", "country", "tagline", "badge"):
                v = d.get(k)
                if v: texts.append(str(v))
        for deal in PARTNER_DEALS:
            for k in ("title", "subtitle", "cta"):
                v = deal.get(k)
                if v: texts.append(str(v))

        # De-duplicate
        unique_texts = list({t.strip() for t in texts if t and t.strip()})
        if not unique_texts:
            return

        for lang in ("it", "en", "es", "fr", "de"):
            # Only translate missing entries — respect the persistent cache.
            missing: List[str] = []
            for t in unique_texts:
                ck = _cache_key(t, lang)
                cached = await db.translations_cache.find_one({"cache_key": ck}, {"_id": 0})
                if not cached:
                    missing.append(t)
            if not missing:
                continue
            logger.info(f"[warmup] translating {len(missing)} strings to {lang}")
            # Process in chunks of 8
            CHUNK = 8
            for i in range(0, len(missing), CHUNK):
                chunk = missing[i:i + CHUNK]
                try:
                    pairs = [(_cache_key(t, lang), t) for t in chunk]
                    translated_by_ck = await _llm_translate_batch(pairs, lang)
                    now = datetime.now(timezone.utc)
                    docs = [
                        {"cache_key": ck, "translated": tr, "target_lang": lang, "created_at": now}
                        for ck, tr in translated_by_ck.items() if tr
                    ]
                    if docs:
                        try:
                            await db.translations_cache.insert_many(docs, ordered=False)
                        except Exception:
                            pass
                except Exception as e:
                    logger.warning(f"[warmup] chunk failed for {lang}: {e}")
        logger.info("[warmup] translation cache warmup complete")
    except Exception as e:
        logger.warning(f"[warmup] failed: {e}")


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
