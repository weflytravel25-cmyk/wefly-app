import os
import re
import json
import uuid
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional, Any, Dict
from urllib.parse import urlencode, quote_plus

import httpx
from fastapi import FastAPI, APIRouter, HTTPException, Header, Depends, Request
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from emergentintegrations.llm.chat import LlmChat, UserMessage


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]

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
    }

    await db.itineraries.insert_one({**itin_doc})
    # Remove _id (mongo mutated)
    itin_doc.pop("_id", None)
    return Itinerary(**itin_doc)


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


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
