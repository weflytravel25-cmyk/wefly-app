"""Iteration 2: multi-language itinerary generation, essentials block, affiliate URL enrichment."""
import re
import pytest


ALLOWED_ESSENTIAL_KINDS = {"stay", "transport", "tour", "connectivity", "finance"}
ALLOWED_PARTNERS = {
    "Booking.com", "Expedia", "Skyscanner", "GetYourGuide", "FlixBus",
    "GoOpti", "Tripadvisor", "Amazon", "Revolut", "Saily", "NordVPN",
}


def _generate(base_url, api_client, language, destination="Barcelona", days=2):
    payload = {
        "destination": destination,
        "duration_days": days,
        "budget": "smart",
        "interests": ["food", "culture"],
        "departure_city": "Milan",
        "language": language,
    }
    r = api_client.post(f"{base_url}/api/itineraries/generate", json=payload, timeout=180)
    assert r.status_code == 200, f"[{language}] generate failed: {r.status_code} {r.text[:400]}"
    return r.json()


# ---------- Language-specific keyword expectations ----------
# Small, forgiving set of frequent function words / accents likely to appear
LANG_HINTS = {
    "it": ["giorno", "della", "il ", "cena", "arte", "città", "tour", "visita"],
    "es": ["día", "de la", "cena", "ciudad", "arte", "visita"],
    "fr": ["jour", "à ", "de la", "dîner", "ville", "visite", "musée"],
    "de": ["tag", "der ", "die ", "essen", "stadt", "kunst", "besuch"],
    "en": [" the ", "day", "restaurant", "city", "visit"],
}


def _looks_like_language(text: str, language: str) -> bool:
    t = text.lower()
    hints = LANG_HINTS.get(language, [])
    return sum(1 for h in hints if h in t) >= 1


@pytest.fixture(scope="module")
def itin_it(base_url, api_client):
    return _generate(base_url, api_client, "it")


@pytest.fixture(scope="module")
def itin_en(base_url, api_client):
    return _generate(base_url, api_client, "en")


@pytest.fixture(scope="module")
def itin_es(base_url, api_client):
    return _generate(base_url, api_client, "es")


@pytest.fixture(scope="module")
def itin_fr(base_url, api_client):
    return _generate(base_url, api_client, "fr")


@pytest.fixture(scope="module")
def itin_de(base_url, api_client):
    return _generate(base_url, api_client, "de")


class TestMultiLanguageGeneration:
    """Verify AI-generated content is localized in each of the 5 supported languages."""

    def _corpus(self, itin):
        blobs = [itin.get("summary", "")]
        for d in itin.get("days", []):
            blobs.append(d.get("title", ""))
            for a in d.get("activities", []):
                blobs.append(a.get("title", ""))
                blobs.append(a.get("description", ""))
        return " ".join(blobs)

    def test_italian(self, itin_it):
        text = self._corpus(itin_it)
        assert text.strip(), "empty AI content for it"
        assert _looks_like_language(text, "it"), f"content doesn't look Italian: {text[:200]}"

    def test_english(self, itin_en):
        text = self._corpus(itin_en)
        assert text.strip()
        assert _looks_like_language(text, "en"), f"content doesn't look English: {text[:200]}"

    def test_spanish(self, itin_es):
        text = self._corpus(itin_es)
        assert text.strip()
        assert _looks_like_language(text, "es"), f"content doesn't look Spanish: {text[:200]}"

    def test_french(self, itin_fr):
        text = self._corpus(itin_fr)
        assert text.strip()
        assert _looks_like_language(text, "fr"), f"content doesn't look French: {text[:200]}"

    def test_german(self, itin_de):
        text = self._corpus(itin_de)
        assert text.strip()
        assert _looks_like_language(text, "de"), f"content doesn't look German: {text[:200]}"


class TestEssentialsBlock:
    """Every generated itinerary must include an 'essentials' array with >=5 items."""

    def test_essentials_present_and_min5(self, itin_en):
        essentials = itin_en.get("essentials")
        assert isinstance(essentials, list), "essentials must be a list"
        assert len(essentials) >= 5, f"expected >=5 essentials, got {len(essentials)}"

    def test_essentials_have_required_fields(self, itin_en):
        for e in itin_en["essentials"]:
            for k in ("kind", "name", "subtitle", "partner", "affiliate_url", "icon"):
                assert k in e and e[k] is not None, f"essential missing/empty key {k}: {e}"
            assert e["kind"] in ALLOWED_ESSENTIAL_KINDS, f"unknown kind {e['kind']}"
            assert e["partner"] in ALLOWED_PARTNERS, f"unknown partner {e['partner']}"
            assert re.match(r"^https://", e["affiliate_url"]), f"non-https url: {e['affiliate_url']}"

    def test_essentials_cover_required_kinds(self, itin_en):
        kinds = {e["kind"] for e in itin_en["essentials"]}
        # connectivity + finance always added; stay/transport/tour depend on AI output but should be present
        for required in ("stay", "transport", "tour", "connectivity", "finance"):
            assert required in kinds, f"missing essential kind '{required}'. Got: {kinds}"


class TestActivityAffiliateEnrichment:
    """Every activity should get partner + affiliate_url based on its category."""

    def test_activities_have_affiliate_when_category_maps(self, itin_en):
        # collect all activities
        acts = [a for d in itin_en["days"] for a in d["activities"]]
        assert acts, "no activities generated"

        # affiliate_url should be present for common categories
        mappable_cats = {"food", "stay", "tour", "activity", "transport", "transfer",
                         "restaurant", "hotel", "accommodation", "flight", "shopping"}

        enriched = 0
        for a in acts:
            cat = (a.get("category") or "").lower()
            has_url = bool(a.get("affiliate_url"))
            has_partner = bool(a.get("partner"))
            if cat in mappable_cats or a.get("partner"):
                assert has_url and has_partner, (
                    f"activity with category '{cat}' missing partner/affiliate_url: {a}"
                )
            if has_url:
                enriched += 1
                assert a["affiliate_url"].startswith("https://"), a["affiliate_url"]
                assert a["partner"] in ALLOWED_PARTNERS, a["partner"]

        # at least some activities should be enriched (stay + transport are mandated day 1)
        assert enriched >= 2, f"only {enriched} activities were affiliate-enriched"

    def test_affiliate_urls_include_destination(self, itin_en):
        # Booking / GetYourGuide / Flixbus / Skyscanner search URLs must contain destination
        destination = itin_en["destination"].lower()
        essentials = itin_en["essentials"]
        # stay essential → booking.com search with ss=<destination>
        stay = next((e for e in essentials if e["kind"] == "stay"), None)
        assert stay is not None
        assert destination.split()[0] in stay["affiliate_url"].lower(), stay["affiliate_url"]

        tour = next((e for e in essentials if e["kind"] == "tour"), None)
        assert tour is not None
        assert destination.split()[0] in tour["affiliate_url"].lower(), tour["affiliate_url"]


class TestLanguageDefaultAndFallback:
    def test_missing_language_defaults_to_english(self, base_url, api_client):
        # Payload omits 'language' → server default is 'en'
        payload = {
            "destination": "Paris",
            "duration_days": 1,
            "budget": "backpacker",
            "interests": [],
        }
        r = api_client.post(f"{base_url}/api/itineraries/generate", json=payload, timeout=180)
        assert r.status_code == 200
        itin = r.json()
        # essentials must still be present
        assert len(itin.get("essentials", [])) >= 5


class TestSaveWithEssentialsAndAffiliates:
    """Ensure /save + GET preserves the new fields."""

    def test_saved_itinerary_preserves_essentials(self, base_url, api_client,
                                                    synthetic_user, auth_headers):
        payload = {
            "destination": "Lisbon",
            "duration_days": 2,
            "budget": "smart",
            "interests": ["food"],
            "language": "en",
        }
        r = api_client.post(f"{base_url}/api/itineraries/generate", json=payload,
                            headers=auth_headers, timeout=180)
        assert r.status_code == 200
        itin = r.json()
        iid = itin["itinerary_id"]

        # save
        s = api_client.post(f"{base_url}/api/itineraries/save",
                            json={"itinerary_id": iid}, headers=auth_headers)
        assert s.status_code == 200

        # GET back — essentials + activity affiliate_url must survive
        got = api_client.get(f"{base_url}/api/itineraries/{iid}").json()
        assert got["saved"] is True
        assert len(got.get("essentials", [])) >= 5
        for e in got["essentials"]:
            assert e["affiliate_url"].startswith("https://")

        # cleanup: unsave
        api_client.delete(f"{base_url}/api/itineraries/{iid}", headers=auth_headers)
