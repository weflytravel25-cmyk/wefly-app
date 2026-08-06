"""Iteration 4 tests: travel_dates field + /api/itineraries/{id}/refine endpoint."""
import os
import time
from datetime import datetime, timedelta, timezone

import pytest
import requests

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")).rstrip("/")


# ------------------ helpers ------------------
def _gen_single(api_client, dest="Rome", days=3, dates=None, headers=None):
    payload = {
        "destination": dest,
        "duration_days": days,
        "budget": "smart",
        "interests": ["food", "culture"],
        "departure_city": "Milan",
        "language": "en",
    }
    if dates:
        payload["travel_dates"] = dates
    r = api_client.post(f"{BASE_URL}/api/itineraries/generate", json=payload,
                        headers=headers or {}, timeout=120)
    return r


# ------------------ travel_dates on generate ------------------
class TestTravelDates:
    """travel_dates optional field on single-city and road-trip generate."""

    def test_generate_with_travel_dates_persists(self, api_client, mongo_db):
        r = _gen_single(api_client, dest="Rome", days=2, dates="June 2026")
        assert r.status_code == 200, r.text
        data = r.json()
        assert data.get("travel_dates") == "June 2026"
        assert data.get("language") == "en"
        # Mongo persistence
        doc = mongo_db.itineraries.find_one({"itinerary_id": data["itinerary_id"]})
        assert doc and doc.get("travel_dates") == "June 2026"
        # cleanup
        mongo_db.itineraries.delete_one({"itinerary_id": data["itinerary_id"]})

    def test_generate_without_travel_dates_optional(self, api_client, mongo_db):
        r = _gen_single(api_client, dest="Lisbon", days=2, dates=None)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data.get("travel_dates") in (None, "")
        mongo_db.itineraries.delete_one({"itinerary_id": data["itinerary_id"]})

    def test_roadtrip_with_travel_dates(self, api_client, mongo_db):
        payload = {
            "stops": [{"city": "Prague", "days": 2}, {"city": "Vienna", "days": 2}],
            "budget": "smart",
            "interests": ["culture"],
            "departure_city": "Milan",
            "language": "en",
            "travel_dates": "10-17 September 2026",
        }
        r = api_client.post(f"{BASE_URL}/api/road-trips/generate", json=payload, timeout=180)
        assert r.status_code == 200, r.text
        data = r.json()
        doc = mongo_db.itineraries.find_one({"itinerary_id": data["itinerary_id"]})
        assert doc and doc.get("travel_dates") == "10-17 September 2026"
        mongo_db.itineraries.delete_one({"itinerary_id": data["itinerary_id"]})


# ------------------ refine endpoint ------------------
@pytest.fixture(scope="module")
def anon_itinerary(mongo_db):
    """Generate one anonymous itinerary reused across refine tests."""
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE_URL}/api/itineraries/generate", json={
        "destination": "Rome",
        "duration_days": 3,
        "budget": "smart",
        "interests": ["food"],
        "departure_city": "Milan",
        "language": "en",
        "travel_dates": "May 2026",
    }, timeout=120)
    assert r.status_code == 200, r.text
    data = r.json()
    yield data
    mongo_db.itineraries.delete_one({"itinerary_id": data["itinerary_id"]})


class TestRefine:
    def test_refine_404_for_unknown(self, api_client):
        r = api_client.post(f"{BASE_URL}/api/itineraries/itin_doesnotexist/refine",
                            json={"message": "make cheaper"}, timeout=30)
        assert r.status_code == 404

    def test_refine_rejects_short_message(self, api_client, anon_itinerary):
        r = api_client.post(f"{BASE_URL}/api/itineraries/{anon_itinerary['itinerary_id']}/refine",
                            json={"message": "a"}, timeout=30)
        assert r.status_code == 422

    def test_refine_rejects_long_message(self, api_client, anon_itinerary):
        r = api_client.post(f"{BASE_URL}/api/itineraries/{anon_itinerary['itinerary_id']}/refine",
                            json={"message": "x" * 501}, timeout=30)
        assert r.status_code == 422

    def test_refine_success_returns_full_itinerary_with_chat_history(
        self, api_client, anon_itinerary, mongo_db
    ):
        itin_id = anon_itinerary["itinerary_id"]
        day2_before = anon_itinerary["days"][1] if len(anon_itinerary["days"]) > 1 else None

        r = api_client.post(
            f"{BASE_URL}/api/itineraries/{itin_id}/refine",
            json={"message": "replace day 2 lunch with a cheaper street food option"},
            timeout=180,
        )
        assert r.status_code == 200, r.text
        updated = r.json()

        # Full itinerary shape
        assert updated["itinerary_id"] == itin_id
        assert isinstance(updated.get("days"), list) and len(updated["days"]) >= 1
        assert isinstance(updated.get("summary"), str) and updated["summary"]

        # Chat history: 2 entries (user + assistant), correct fields
        ch = updated.get("chat_history") or []
        assert len(ch) >= 2, ch
        assert ch[-2]["role"] == "user"
        assert ch[-1]["role"] == "assistant"
        for m in ch[-2:]:
            assert "content" in m and m["content"]
            assert "at" in m

        # updated_at is set
        doc = mongo_db.itineraries.find_one({"itinerary_id": itin_id})
        assert doc.get("updated_at") is not None
        assert len(doc.get("chat_history") or []) == len(ch)

        # Affiliates re-attached: at least one activity has partner+affiliate_url with UTM=itin_id
        found_aff = False
        for d in updated["days"]:
            for a in (d.get("activities") or []):
                if a.get("affiliate_url"):
                    assert "utm_source=wefly" in a["affiliate_url"]
                    assert f"utm_campaign={itin_id}" in a["affiliate_url"]
                    found_aff = True
                    break
            if found_aff:
                break
        assert found_aff, "No activity got affiliate_url re-attached"

        # Day 2 activities differ from before (at least titles or count changed) — best effort
        if day2_before and len(updated["days"]) > 1:
            day2_after = updated["days"][1]
            titles_before = [a.get("title") for a in (day2_before.get("activities") or [])]
            titles_after = [a.get("title") for a in (day2_after.get("activities") or [])]
            # Not a strict equality assertion — model may keep some. Just verify at least 1 changed
            # OR summary changed (soft check).
            changed = titles_before != titles_after or updated["summary"] != anon_itinerary.get("summary")
            assert changed, "Refine did not modify anything visible"

    def test_refine_appends_history_not_overwrites(self, api_client, anon_itinerary):
        itin_id = anon_itinerary["itinerary_id"]
        # Get current count
        r0 = api_client.get(f"{BASE_URL}/api/itineraries/{itin_id}", timeout=30)
        assert r0.status_code == 200
        prev_len = len(r0.json().get("chat_history") or [])

        r = api_client.post(
            f"{BASE_URL}/api/itineraries/{itin_id}/refine",
            json={"message": "add a nightlife tip on day 1"},
            timeout=180,
        )
        assert r.status_code == 200, r.text
        new_len = len(r.json().get("chat_history") or [])
        assert new_len == prev_len + 2, f"expected +2 entries, got {new_len} vs {prev_len}"

    def test_get_itinerary_after_refine_has_chat_history(self, api_client, anon_itinerary):
        r = api_client.get(f"{BASE_URL}/api/itineraries/{anon_itinerary['itinerary_id']}", timeout=30)
        assert r.status_code == 200
        assert len(r.json().get("chat_history") or []) >= 2


# ------------------ refine + auth (403 across users) ------------------
class TestRefineAuth:
    @pytest.fixture(scope="class")
    def two_users(self, mongo_db):
        now = datetime.now(timezone.utc)
        u_a = {"user_id": "user_TESTrefA", "email": "TEST_refA@wefly.dev",
               "name": "A", "picture": None, "created_at": now, "last_login": now}
        u_b = {"user_id": "user_TESTrefB", "email": "TEST_refB@wefly.dev",
               "name": "B", "picture": None, "created_at": now, "last_login": now}
        s_a = {"session_token": "TEST-refine-token-A", "user_id": "user_TESTrefA",
               "created_at": now, "expires_at": now + timedelta(days=7)}
        s_b = {"session_token": "TEST-refine-token-B", "user_id": "user_TESTrefB",
               "created_at": now, "expires_at": now + timedelta(days=7)}
        mongo_db.users.delete_many({"user_id": {"$in": [u_a["user_id"], u_b["user_id"]]}})
        mongo_db.user_sessions.delete_many({"user_id": {"$in": [u_a["user_id"], u_b["user_id"]]}})
        mongo_db.users.insert_many([u_a, u_b])
        mongo_db.user_sessions.insert_many([s_a, s_b])
        yield {"a_token": s_a["session_token"], "b_token": s_b["session_token"],
               "a_id": u_a["user_id"], "b_id": u_b["user_id"]}
        mongo_db.user_sessions.delete_many({"user_id": {"$in": [u_a["user_id"], u_b["user_id"]]}})
        mongo_db.users.delete_many({"user_id": {"$in": [u_a["user_id"], u_b["user_id"]]}})
        mongo_db.itineraries.delete_many({"user_id": {"$in": [u_a["user_id"], u_b["user_id"]]}})

    def test_userA_saves_and_userB_cannot_refine(self, api_client, two_users, mongo_db):
        # User A generates + saves
        r = _gen_single(api_client, dest="Barcelona", days=2, dates="July 2026",
                        headers={"Authorization": f"Bearer {two_users['a_token']}"})
        assert r.status_code == 200, r.text
        itin = r.json()
        itin_id = itin["itinerary_id"]

        s = api_client.post(f"{BASE_URL}/api/itineraries/save",
                            json={"itinerary_id": itin_id},
                            headers={"Authorization": f"Bearer {two_users['a_token']}"}, timeout=30)
        assert s.status_code == 200

        # User B tries to refine → 403
        r2 = api_client.post(
            f"{BASE_URL}/api/itineraries/{itin_id}/refine",
            json={"message": "make it fancier"},
            headers={"Authorization": f"Bearer {two_users['b_token']}"},
            timeout=30,
        )
        assert r2.status_code == 403, f"Expected 403, got {r2.status_code}: {r2.text}"

    def test_anonymous_can_refine_anonymous_itinerary(self, api_client):
        r = _gen_single(api_client, dest="Lisbon", days=2)
        assert r.status_code == 200
        itin_id = r.json()["itinerary_id"]
        r2 = api_client.post(f"{BASE_URL}/api/itineraries/{itin_id}/refine",
                             json={"message": "add a beach day"}, timeout=180)
        assert r2.status_code == 200, r2.text
