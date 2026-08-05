"""WeFly v1.3 backend tests: Community trips, Road Trip AI, Group Packages + Stripe Checkout."""
import os
import time
import uuid
import json
from datetime import datetime, timedelta, timezone

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")
load_dotenv(BACKEND_DIR.parent / "frontend" / ".env", override=False)

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL") or "").rstrip("/")
assert BASE_URL, "EXPO_PUBLIC_BACKEND_URL required"


# ------------------------- fixtures -------------------------
@pytest.fixture(scope="module")
def db():
    client = MongoClient(os.environ["MONGO_URL"])
    yield client[os.environ["DB_NAME"]]
    client.close()


@pytest.fixture(scope="module")
def user_a(db):
    """Second synthetic user (in addition to conftest 'synthetic_user'). Used for join/leave."""
    worker = os.environ.get("PYTEST_XDIST_WORKER", "solo")
    uid = f"user_TESTv3_a_{worker}_{uuid.uuid4().hex[:6]}"
    tok = f"TEST-v3-a-{uuid.uuid4().hex[:10]}"
    db.users.insert_one({"user_id": uid, "email": f"TEST_{uid}@wefly.dev",
                          "name": "Alex Test", "picture": "https://i.pravatar.cc/200?img=5",
                          "created_at": datetime.now(timezone.utc)})
    db.user_sessions.insert_one({"session_token": tok, "user_id": uid,
                                  "created_at": datetime.now(timezone.utc),
                                  "expires_at": datetime.now(timezone.utc) + timedelta(days=1)})
    yield {"user_id": uid, "token": tok}
    db.user_sessions.delete_many({"user_id": uid})
    db.users.delete_many({"user_id": uid})
    db.bookings.delete_many({"user_id": uid})
    db.itineraries.delete_many({"user_id": uid})
    db.community_trips.delete_many({"creator_user_id": uid})
    # Cleanup: remove user_a from any joined trips
    db.community_trips.update_many({}, {"$pull": {"participants": {"user_id": uid}}})


@pytest.fixture(scope="module")
def user_b(db):
    worker = os.environ.get("PYTEST_XDIST_WORKER", "solo")
    uid = f"user_TESTv3_b_{worker}_{uuid.uuid4().hex[:6]}"
    tok = f"TEST-v3-b-{uuid.uuid4().hex[:10]}"
    db.users.insert_one({"user_id": uid, "email": f"TEST_{uid}@wefly.dev",
                          "name": "Bea Test", "picture": None,
                          "created_at": datetime.now(timezone.utc)})
    db.user_sessions.insert_one({"session_token": tok, "user_id": uid,
                                  "created_at": datetime.now(timezone.utc),
                                  "expires_at": datetime.now(timezone.utc) + timedelta(days=1)})
    yield {"user_id": uid, "token": tok}
    db.user_sessions.delete_many({"user_id": uid})
    db.users.delete_many({"user_id": uid})
    db.community_trips.update_many({}, {"$pull": {"participants": {"user_id": uid}}})


def _h(tok): return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# ============================================================
# PACKAGES
# ============================================================
class TestPackages:
    def test_list_returns_six(self):
        r = requests.get(f"{BASE_URL}/api/packages", timeout=15)
        assert r.status_code == 200
        pkgs = r.json()["packages"]
        assert len(pkgs) == 6
        required = {"package_id", "title", "subtitle", "destination", "duration_days",
                    "price_eur_cents", "spots_available", "spots_total", "date_from",
                    "date_to", "cover_image_url", "highlights", "vibe"}
        for p in pkgs:
            assert required.issubset(p.keys()), f"Missing fields in {p['package_id']}"
            assert isinstance(p["price_eur_cents"], int)
            assert isinstance(p["highlights"], list)

    def test_get_single(self):
        r = requests.get(f"{BASE_URL}/api/packages/interrail-balkans-10", timeout=15)
        assert r.status_code == 200
        assert r.json()["package_id"] == "interrail-balkans-10"

    def test_get_404(self):
        r = requests.get(f"{BASE_URL}/api/packages/does-not-exist", timeout=15)
        assert r.status_code == 404

    def test_no_id_leak(self):
        r = requests.get(f"{BASE_URL}/api/packages", timeout=15)
        # Check no Mongo _id key (exclude legitimate *_id keys like package_id)
        def has_mongo_id(obj):
            if isinstance(obj, dict):
                if "_id" in obj:
                    return True
                return any(has_mongo_id(v) for v in obj.values())
            if isinstance(obj, list):
                return any(has_mongo_id(v) for v in obj)
            return False
        assert not has_mongo_id(r.json())


# ============================================================
# COMMUNITY TRIPS
# ============================================================
class TestCommunity:
    def test_list_public_no_auth(self):
        r = requests.get(f"{BASE_URL}/api/community/trips", timeout=15)
        assert r.status_code == 200
        trips = r.json()["trips"]
        seed_ids = {t["trip_id"] for t in trips}
        assert "ctrip_seed_lisbon" in seed_ids
        assert "ctrip_seed_berlin" in seed_ids
        assert "ctrip_seed_prague" in seed_ids
        for t in trips:
            assert t["joined_by_me"] is False
            assert t["spots_left"] == max(0, t["max_participants"] - t["participants_count"])
            # No sensitive data in participants
            for p in t["participants"]:
                assert set(p.keys()) <= {"user_id", "name", "picture", "joined_at"}
                assert "email" not in p

    def test_get_single_trip(self):
        r = requests.get(f"{BASE_URL}/api/community/trips/ctrip_seed_berlin", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["destination"] == "Berlin"
        assert len(d["participants"]) == 2

    def test_get_404(self):
        r = requests.get(f"{BASE_URL}/api/community/trips/ctrip_nope", timeout=15)
        assert r.status_code == 404

    def test_create_trip_auth(self, user_a):
        payload = {
            "title": "TEST Paris weekend",
            "destination": "Paris", "country": "France",
            "start_date": "2026-09-10", "end_date": "2026-09-13",
            "max_participants": 4,
            "description": "TEST trip", "vibe": "cultural",
        }
        r = requests.post(f"{BASE_URL}/api/community/trips", json=payload,
                          headers=_h(user_a["token"]), timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["creator_user_id"] == user_a["user_id"]
        assert d["participants_count"] == 1
        assert d["spots_left"] == 3
        assert d["joined_by_me"] is True
        assert d["trip_id"].startswith("ctrip_")

    def test_create_unauth(self):
        r = requests.post(f"{BASE_URL}/api/community/trips", json={
            "title": "TEST no auth", "destination": "X",
            "start_date": "2026-01-01", "end_date": "2026-01-02",
            "max_participants": 2, "description": "x"
        }, timeout=15)
        assert r.status_code in (401, 403)

    def test_join_leave_idempotent(self, user_a, user_b, db):
        # user_a creates
        r = requests.post(f"{BASE_URL}/api/community/trips", json={
            "title": "TEST Rome", "destination": "Rome",
            "start_date": "2026-08-01", "end_date": "2026-08-05",
            "max_participants": 3, "description": "TEST", "vibe": "chill",
        }, headers=_h(user_a["token"]), timeout=15)
        assert r.status_code == 200
        trip_id = r.json()["trip_id"]

        # user_b joins
        r = requests.post(f"{BASE_URL}/api/community/trips/{trip_id}/join",
                          headers=_h(user_b["token"]), timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["participants_count"] == 2
        assert d["joined_by_me"] is True
        assert d["spots_left"] == 1

        # Second join = idempotent
        r = requests.post(f"{BASE_URL}/api/community/trips/{trip_id}/join",
                          headers=_h(user_b["token"]), timeout=15)
        assert r.status_code == 200
        assert r.json()["participants_count"] == 2

        # Creator cannot leave
        r = requests.post(f"{BASE_URL}/api/community/trips/{trip_id}/leave",
                          headers=_h(user_a["token"]), timeout=15)
        assert r.status_code == 400

        # user_b leaves
        r = requests.post(f"{BASE_URL}/api/community/trips/{trip_id}/leave",
                          headers=_h(user_b["token"]), timeout=15)
        assert r.status_code == 200
        assert r.json()["participants_count"] == 1

        # cleanup
        db.community_trips.delete_one({"trip_id": trip_id})

    def test_join_full_rejects(self, user_a, user_b, db):
        # Seed a trip with max=1 (only creator)
        trip_id = f"ctrip_TEST_full_{uuid.uuid4().hex[:6]}"
        db.community_trips.insert_one({
            "trip_id": trip_id, "creator_user_id": user_a["user_id"],
            "creator_name": "Alex", "creator_picture": None,
            "title": "TEST Full", "destination": "Nowhere",
            "start_date": "2026-01-01", "end_date": "2026-01-02",
            "max_participants": 1, "description": "full",
            "vibe": "chill", "cover_image_url": None,
            "participants": [{"user_id": user_a["user_id"], "name": "Alex",
                              "picture": None, "joined_at": datetime.now(timezone.utc)}],
            "created_at": datetime.now(timezone.utc),
        })
        r = requests.post(f"{BASE_URL}/api/community/trips/{trip_id}/join",
                          headers=_h(user_b["token"]), timeout=15)
        assert r.status_code == 400
        db.community_trips.delete_one({"trip_id": trip_id})

    def test_mine_returns_creator_and_joined(self, user_a):
        r = requests.get(f"{BASE_URL}/api/community/trips/mine",
                         headers=_h(user_a["token"]), timeout=15)
        assert r.status_code == 200
        trips = r.json()["trips"]
        # user_a created "TEST Paris weekend" earlier — should be in mine
        assert any(t["creator_user_id"] == user_a["user_id"] for t in trips)


# ============================================================
# ROAD TRIP AI
# ============================================================
class TestRoadTrip:
    def test_generate_multi_stop(self):
        payload = {
            "stops": [
                {"city": "Milan", "days": 2},
                {"city": "Vienna", "days": 2},
                {"city": "Budapest", "days": 2},
            ],
            "language": "en",
            "budget": "mid",
            "interests": ["culture"],
        }
        r = requests.post(f"{BASE_URL}/api/road-trips/generate", json=payload, timeout=180)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["trip_type"] == "road_trip"
        assert d["duration_days"] == 6
        assert len(d["stops"]) == 3
        # Verify transport activities exist with FlixBus
        transport_partners = []
        for day in d["days"]:
            for a in day.get("activities", []):
                if a.get("category") == "transport":
                    transport_partners.append(a.get("partner"))
                    if a.get("partner") == "FlixBus":
                        url = a.get("affiliate_url", "")
                        assert ("flixbus.com" in url) or ("awin1.com" in url), f"unexpected url {url}"
                        assert "utm_" in url
        assert "FlixBus" in transport_partners, f"No FlixBus transport found; partners={transport_partners}"

    @pytest.mark.parametrize("lang", ["it", "es", "fr", "de"])
    def test_generate_language(self, lang):
        payload = {
            "stops": [{"city": "Rome", "days": 2}, {"city": "Florence", "days": 1}],
            "language": lang, "budget": "mid", "interests": [],
        }
        r = requests.post(f"{BASE_URL}/api/road-trips/generate", json=payload, timeout=180)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["duration_days"] == 3
        assert d["trip_type"] == "road_trip"


# ============================================================
# PAYMENTS / STRIPE
# ============================================================
class TestPayments:
    def test_checkout_success(self, user_a, db):
        payload = {
            "package_id": "amalfi-coast-7",
            "billing_email": "TEST_buyer@wefly.dev",
            "app_redirect_url": "wefly://booking/return",
        }
        r = requests.post(f"{BASE_URL}/api/payments/checkout-session", json=payload,
                          headers=_h(user_a["token"]), timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "booking_id" in data
        # Real Stripe returns checkout.stripe.com; mock flow returns our own mock-checkout URL
        assert data["checkout_url"].startswith("https://") and (
            "stripe.com" in data["checkout_url"] or "mock-checkout" in data["checkout_url"]
        )
        # Booking persisted
        b = db.bookings.find_one({"booking_id": data["booking_id"]})
        assert b is not None
        assert b["status"] == "pending"
        assert b["amount_eur_cents"] == 67000

    def test_checkout_unknown_package(self, user_a):
        r = requests.post(f"{BASE_URL}/api/payments/checkout-session", json={
            "package_id": "nope-x", "billing_email": "TEST@wefly.dev",
            "app_redirect_url": "wefly://x",
        }, headers=_h(user_a["token"]), timeout=15)
        assert r.status_code == 404

    def test_checkout_invalid_redirect(self, user_a):
        # empty string
        r = requests.post(f"{BASE_URL}/api/payments/checkout-session", json={
            "package_id": "amalfi-coast-7", "billing_email": "TEST@wefly.dev",
            "app_redirect_url": "",
        }, headers=_h(user_a["token"]), timeout=15)
        assert r.status_code == 400

    def test_checkout_unauth(self):
        r = requests.post(f"{BASE_URL}/api/payments/checkout-session", json={
            "package_id": "amalfi-coast-7", "billing_email": "TEST@wefly.dev",
            "app_redirect_url": "wefly://x",
        }, timeout=15)
        assert r.status_code in (401, 403)

    def test_booking_owner_only(self, user_a, user_b, db):
        # Create booking directly in Mongo (bypasses Stripe misconfig)
        booking_id = f"bk_TEST_{uuid.uuid4().hex[:8]}"
        db.bookings.insert_one({
            "booking_id": booking_id, "user_id": user_a["user_id"],
            "package_id": "alps-ski-3", "amount_eur_cents": 34000,
            "status": "pending", "created_at": datetime.now(timezone.utc),
        })

        # owner can GET
        r = requests.get(f"{BASE_URL}/api/bookings/{booking_id}",
                         headers=_h(user_a["token"]), timeout=15)
        assert r.status_code == 200
        assert r.json()["booking_id"] == booking_id

        # other user gets 404
        r = requests.get(f"{BASE_URL}/api/bookings/{booking_id}",
                         headers=_h(user_b["token"]), timeout=15)
        assert r.status_code == 404
        db.bookings.delete_one({"booking_id": booking_id})

    def test_mine_bookings_list(self, user_a):
        r = requests.get(f"{BASE_URL}/api/bookings/mine/list",
                         headers=_h(user_a["token"]), timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json()["bookings"], list)

    def test_webhook_marks_paid(self, user_a, db):
        # Create pending booking directly in Mongo (Stripe API may be misconfigured in dev)
        booking_id = f"bk_TEST_{uuid.uuid4().hex[:8]}"
        db.bookings.insert_one({
            "booking_id": booking_id,
            "user_id": user_a["user_id"],
            "package_id": "barcelona-beach-5",
            "amount_eur_cents": 39000,
            "status": "pending",
            "created_at": datetime.now(timezone.utc),
        })
        # Simulate webhook event (STRIPE_WEBHOOK_SECRET is empty → dev mode)
        payload = {
            "id": f"evt_TEST_{uuid.uuid4().hex[:8]}",
            "type": "checkout.session.completed",
            "data": {"object": {
                "id": "cs_test_fake",
                "payment_status": "paid",
                "payment_intent": "pi_test_fake",
                "metadata": {"booking_id": booking_id, "user_id": user_a["user_id"]},
            }},
        }
        r = requests.post(f"{BASE_URL}/api/stripe/webhook", json=payload, timeout=15)
        assert r.status_code == 200
        assert r.json()["received"] is True

        # Verify booking marked paid
        b = db.bookings.find_one({"booking_id": booking_id})
        assert b["status"] == "paid"
        db.bookings.delete_one({"booking_id": booking_id})
