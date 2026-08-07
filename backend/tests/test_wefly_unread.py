# Community chat unread-summary & notifications backend tests (iteration_4)
import os
import time
from datetime import datetime, timezone, timedelta

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://build-mobile-app-116.preview.emergentagent.com").rstrip("/")

# Pre-seeded sessions (see review_request required_credentials)
TOKEN_A = "JznygscZwhawWDgPC-GXyrb-NVq6scGJXU5lp1iVy9A"  # user_37fabfa21d2b (Francesco)
TOKEN_B = "Cox0heC9QJ5h0TWVOjXDzM2WDb1S7E5yUbYZWeYZIeg"  # user_5918f3a56971  (Luca)
USER_A = "user_37fabfa21d2b"
USER_B = "user_5918f3a56971"
TRIP_LISBON = "ctrip_seed_lisbon"   # both A and B are participants
TRIP_BERLIN = "ctrip_seed_berlin"   # only A is participant


def _hdrs(tok: str):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# ---- Auth guards ---------------------------------------------------

class TestUnreadAuth:
    def test_summary_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/community/unread-summary", json={"reads": []})
        assert r.status_code in (401, 403), r.text

    def test_post_message_requires_participant(self):
        """Non-participant (user B in Berlin) posting a message must 403."""
        r = requests.post(
            f"{BASE_URL}/api/community/trips/{TRIP_BERLIN}/messages",
            json={"content": "TEST_should_not_post"},
            headers=_hdrs(TOKEN_B),
        )
        assert r.status_code == 403, f"expected 403 for non-participant, got {r.status_code}: {r.text}"


# ---- Basic summary shape -------------------------------------------

class TestUnreadShape:
    def test_summary_shape_and_scope(self):
        r = requests.post(
            f"{BASE_URL}/api/community/unread-summary",
            json={"reads": []},
            headers=_hdrs(TOKEN_A),
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert "trips" in data and "total_unread" in data
        assert isinstance(data["trips"], list)
        assert isinstance(data["total_unread"], int)

        trip_ids = [t["trip_id"] for t in data["trips"]]
        # A is participant of both seed trips
        assert TRIP_LISBON in trip_ids
        assert TRIP_BERLIN in trip_ids

        for t in data["trips"]:
            for k in (
                "trip_id", "title", "unread_count", "last_message",
                "last_message_at", "last_message_by_me",
            ):
                assert k in t, f"missing key {k} in trip {t}"
            assert "_id" not in t

    def test_summary_scope_only_participant_trips_for_B(self):
        """B is participant of Lisbon only (not Berlin per seed)."""
        r = requests.post(
            f"{BASE_URL}/api/community/unread-summary",
            json={"reads": []},
            headers=_hdrs(TOKEN_B),
        )
        assert r.status_code == 200, r.text
        trip_ids = [t["trip_id"] for t in r.json()["trips"]]
        assert TRIP_LISBON in trip_ids
        assert TRIP_BERLIN not in trip_ids, "B is NOT a participant of Berlin; must not leak"


# ---- Cross-user delta (A posts -> B sees unread go up) -------------

class TestUnreadDelta:
    def test_cross_user_delta_lisbon(self):
        """
        A posts in Lisbon -> B's unread_count for Lisbon must increase by 1
        (using an old last_read_at to force the new msg to count).
        """
        old_ts = (datetime.now(timezone.utc) - timedelta(days=365)).isoformat()

        # 1) Baseline for B with old last_read_at.
        r0 = requests.post(
            f"{BASE_URL}/api/community/unread-summary",
            json={"reads": [{"trip_id": TRIP_LISBON, "last_read_at": old_ts}]},
            headers=_hdrs(TOKEN_B),
        )
        assert r0.status_code == 200, r0.text
        b0 = next(t for t in r0.json()["trips"] if t["trip_id"] == TRIP_LISBON)
        total0 = r0.json()["total_unread"]

        # 2) A posts a new message
        content = f"TEST_delta {int(time.time())}"
        rp = requests.post(
            f"{BASE_URL}/api/community/trips/{TRIP_LISBON}/messages",
            json={"content": content},
            headers=_hdrs(TOKEN_A),
        )
        assert rp.status_code == 200, rp.text
        msg = rp.json()
        assert msg["content"] == content
        assert msg["user_id"] == USER_A
        assert "message_id" in msg
        assert "_id" not in msg

        # 3) B refreshes and expects unread_count = b0+1
        r1 = requests.post(
            f"{BASE_URL}/api/community/unread-summary",
            json={"reads": [{"trip_id": TRIP_LISBON, "last_read_at": old_ts}]},
            headers=_hdrs(TOKEN_B),
        )
        assert r1.status_code == 200, r1.text
        b1 = next(t for t in r1.json()["trips"] if t["trip_id"] == TRIP_LISBON)
        assert b1["unread_count"] == b0["unread_count"] + 1, (
            f"expected +1, got {b0['unread_count']} -> {b1['unread_count']}"
        )
        assert r1.json()["total_unread"] == total0 + 1
        # Preview snippet is the most recent message; authored by A -> not by B
        assert b1["last_message"] == content
        assert b1["last_message_by_me"] is False
        assert b1["last_message_name"]  # non-empty

    def test_author_own_message_not_in_own_unread(self):
        """A posts -> A's own unread_count for that trip does NOT increase,
        and last_message_by_me becomes True."""
        old_ts = (datetime.now(timezone.utc) - timedelta(days=365)).isoformat()

        # baseline for A
        r0 = requests.post(
            f"{BASE_URL}/api/community/unread-summary",
            json={"reads": [{"trip_id": TRIP_LISBON, "last_read_at": old_ts}]},
            headers=_hdrs(TOKEN_A),
        )
        assert r0.status_code == 200
        a0 = next(t for t in r0.json()["trips"] if t["trip_id"] == TRIP_LISBON)

        content = f"TEST_selfpost {int(time.time())}"
        rp = requests.post(
            f"{BASE_URL}/api/community/trips/{TRIP_LISBON}/messages",
            json={"content": content},
            headers=_hdrs(TOKEN_A),
        )
        assert rp.status_code == 200, rp.text

        r1 = requests.post(
            f"{BASE_URL}/api/community/unread-summary",
            json={"reads": [{"trip_id": TRIP_LISBON, "last_read_at": old_ts}]},
            headers=_hdrs(TOKEN_A),
        )
        assert r1.status_code == 200
        a1 = next(t for t in r1.json()["trips"] if t["trip_id"] == TRIP_LISBON)
        assert a1["unread_count"] == a0["unread_count"], (
            f"A's own unread must NOT grow, got {a0['unread_count']} -> {a1['unread_count']}"
        )
        assert a1["last_message"] == content
        assert a1["last_message_by_me"] is True

    def test_last_read_at_cuts_off_older_messages(self):
        """After posting a fresh message, using a last_read_at in the future -> unread=0."""
        # A posts
        content = f"TEST_cutoff {int(time.time())}"
        rp = requests.post(
            f"{BASE_URL}/api/community/trips/{TRIP_LISBON}/messages",
            json={"content": content},
            headers=_hdrs(TOKEN_A),
        )
        assert rp.status_code == 200

        # B reads with far-future last_read_at -> unread should be 0 for Lisbon
        future_ts = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
        r = requests.post(
            f"{BASE_URL}/api/community/unread-summary",
            json={"reads": [{"trip_id": TRIP_LISBON, "last_read_at": future_ts}]},
            headers=_hdrs(TOKEN_B),
        )
        assert r.status_code == 200
        b = next(t for t in r.json()["trips"] if t["trip_id"] == TRIP_LISBON)
        assert b["unread_count"] == 0
