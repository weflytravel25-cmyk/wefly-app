"""WeFly backend API integration tests."""
import pytest
import requests
from datetime import datetime, timedelta, timezone


# ---------- Health & Explore ----------
class TestHealthAndExplore:
    def test_health_root(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/")
        assert r.status_code == 200
        data = r.json()
        assert data.get("status") == "ok"
        assert data.get("service") == "WeFly API"

    def test_trending_shape(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/explore/trending")
        assert r.status_code == 200
        payload = r.json()
        dests = payload["destinations"]
        assert isinstance(dests, list) and len(dests) == 5
        required = {"slug", "city", "country", "code", "image_url", "avg_price_eur", "badge"}
        for d in dests:
            missing = required - set(d.keys())
            assert not missing, f"Missing keys in destination: {missing}"
            assert isinstance(d["avg_price_eur"], (int, float))
            # No mongo _id
            assert "_id" not in d

    def test_deals_partners(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/explore/deals")
        assert r.status_code == 200
        deals = r.json()["deals"]
        partners = {d["partner"] for d in deals}
        expected = {
            "Booking.com", "Expedia", "Skyscanner", "GetYourGuide",
            "FlixBus", "GoOpti", "Tripadvisor", "Amazon",
            "Revolut", "Saily", "NordVPN",
        }
        missing = expected - partners
        assert not missing, f"Missing partners: {missing}. Got: {partners}"
        assert len(deals) == 11, f"Expected 11 partner deals, got {len(deals)}"
        for d in deals:
            assert d.get("url", "").startswith("http")
            for k in ("title", "subtitle", "cta", "color"):
                assert k in d, f"deal missing key {k}"


# ---------- Auth ----------
class TestAuth:
    def test_me_without_token_returns_401(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/auth/me")
        assert r.status_code == 401, f"expected 401, got {r.status_code}"

    def test_me_with_synthetic_token(self, base_url, api_client, synthetic_user, auth_headers):
        r = api_client.get(f"{base_url}/api/auth/me", headers=auth_headers)
        assert r.status_code == 200
        data = r.json()
        assert data["email"] == synthetic_user["email"]
        assert data["user_id"] == synthetic_user["user_id"]
        assert data["name"] == "Test Pilot"
        assert "_id" not in data

    def test_me_with_invalid_token(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/auth/me", headers={"Authorization": "Bearer nonsense-xxx"})
        assert r.status_code == 401

    def test_expired_session_returns_401(self, base_url, api_client, mongo_db, synthetic_user):
        token = f"TEST-expired-{synthetic_user['user_id']}"
        mongo_db.user_sessions.delete_many({"session_token": token})
        mongo_db.user_sessions.insert_one({
            "session_token": token,
            "user_id": synthetic_user["user_id"],
            "created_at": datetime.now(timezone.utc) - timedelta(days=10),
            "expires_at": datetime.now(timezone.utc) - timedelta(days=1),
        })
        r = api_client.get(f"{base_url}/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        mongo_db.user_sessions.delete_many({"session_token": token})
        assert r.status_code == 401


# ---------- Itinerary generation (uses Gemini - slow) ----------
class TestItineraryGeneration:
    @pytest.fixture(scope="class")
    def generated_itinerary_anon(self, base_url, api_client):
        payload = {
            "destination": "Lisbon",
            "duration_days": 2,
            "budget": "smart",
            "interests": ["food", "culture"],
            "departure_city": "Milan",
        }
        r = api_client.post(f"{base_url}/api/itineraries/generate", json=payload, timeout=180)
        assert r.status_code == 200, f"generate failed: {r.status_code} {r.text[:400]}"
        return r.json()

    def test_generate_anonymous_shape(self, generated_itinerary_anon):
        itin = generated_itinerary_anon
        assert itin["itinerary_id"].startswith("itin_")
        assert itin.get("user_id") is None
        assert itin["origin_code"] == "MXP"
        assert itin["destination_code"] == "LIS"
        assert itin["duration_days"] == 2
        assert isinstance(itin["days"], list) and len(itin["days"]) == 2
        # First day has activities with required keys
        for day in itin["days"]:
            assert "day" in day and "activities" in day
            assert len(day["activities"]) >= 1
            for a in day["activities"]:
                for k in ("time", "title", "description", "category", "estimated_cost_eur"):
                    assert k in a, f"activity missing key {k}"
        assert "_id" not in itin

    def test_get_itinerary_by_id(self, base_url, api_client, generated_itinerary_anon):
        iid = generated_itinerary_anon["itinerary_id"]
        r = api_client.get(f"{base_url}/api/itineraries/{iid}")
        assert r.status_code == 200
        got = r.json()
        assert got["itinerary_id"] == iid
        assert "_id" not in got

    def test_get_missing_itinerary_404(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/itineraries/itin_doesnotexist")
        assert r.status_code == 404


# ---------- Save / list / delete (auth) ----------
class TestSavedItineraries:
    @pytest.fixture(scope="class")
    def owned_itinerary(self, base_url, api_client, synthetic_user):
        # Generate with Bearer, so user_id is populated on server side
        headers = {"Authorization": f"Bearer {synthetic_user['token']}"}
        payload = {
            "destination": "Barcelona",
            "duration_days": 2,
            "budget": "backpacker",
            "interests": ["food"],
            "departure_city": "Rome",
        }
        r = api_client.post(f"{base_url}/api/itineraries/generate", json=payload,
                            headers=headers, timeout=180)
        assert r.status_code == 200, f"gen failed: {r.status_code} {r.text[:300]}"
        return r.json()

    def test_generated_has_user_id_when_authed(self, owned_itinerary, synthetic_user):
        assert owned_itinerary["user_id"] == synthetic_user["user_id"]
        assert owned_itinerary["origin_code"] == "FCO"
        assert owned_itinerary["destination_code"] == "BCN"

    def test_save_unauth_returns_401(self, base_url, api_client, owned_itinerary):
        r = api_client.post(f"{base_url}/api/itineraries/save",
                            json={"itinerary_id": owned_itinerary["itinerary_id"]})
        assert r.status_code == 401

    def test_save_itinerary(self, base_url, api_client, owned_itinerary, auth_headers):
        r = api_client.post(f"{base_url}/api/itineraries/save",
                            json={"itinerary_id": owned_itinerary["itinerary_id"]},
                            headers=auth_headers)
        assert r.status_code == 200
        assert r.json().get("ok") is True

        # Verify persistence via GET
        r2 = api_client.get(f"{base_url}/api/itineraries/{owned_itinerary['itinerary_id']}")
        assert r2.status_code == 200
        assert r2.json()["saved"] is True

    def test_list_mine(self, base_url, api_client, owned_itinerary, auth_headers):
        r = api_client.get(f"{base_url}/api/itineraries/mine/list", headers=auth_headers)
        assert r.status_code == 200
        items = r.json()["itineraries"]
        ids = [i["itinerary_id"] for i in items]
        assert owned_itinerary["itinerary_id"] in ids
        for i in items:
            assert i["saved"] is True
            assert "_id" not in i

    def test_delete_unsaves(self, base_url, api_client, owned_itinerary, auth_headers):
        iid = owned_itinerary["itinerary_id"]
        r = api_client.delete(f"{base_url}/api/itineraries/{iid}", headers=auth_headers)
        assert r.status_code == 200

        # After unsave, mine/list should no longer contain it
        r2 = api_client.get(f"{base_url}/api/itineraries/mine/list", headers=auth_headers)
        ids = [i["itinerary_id"] for i in r2.json()["itineraries"]]
        assert iid not in ids

        # But itinerary still exists
        r3 = api_client.get(f"{base_url}/api/itineraries/{iid}")
        assert r3.status_code == 200
        assert r3.json()["saved"] is False


# ---------- Logout ----------
class TestLogout:
    def test_logout_invalidates_session(self, base_url, api_client, mongo_db, synthetic_user):
        # Create a dedicated session so we don't blow up other tests
        from datetime import datetime, timedelta, timezone
        token = f"TEST-logout-{synthetic_user['user_id']}"
        user_id = synthetic_user["user_id"]
        mongo_db.user_sessions.delete_many({"session_token": token})
        mongo_db.user_sessions.insert_one({
            "session_token": token,
            "user_id": user_id,
            "created_at": datetime.now(timezone.utc),
            "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
        })
        headers = {"Authorization": f"Bearer {token}"}

        # /me works first
        r = api_client.get(f"{base_url}/api/auth/me", headers=headers)
        assert r.status_code == 200

        # Logout
        r = api_client.post(f"{base_url}/api/auth/logout", headers=headers)
        assert r.status_code == 200
        assert r.json().get("ok") is True

        # /me should now 401
        r = api_client.get(f"{base_url}/api/auth/me", headers=headers)
        assert r.status_code == 401
