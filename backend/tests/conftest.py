import os
import sys
from pathlib import Path
from datetime import datetime, timedelta, timezone

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

# Load backend env for MongoDB access
BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")

FRONTEND_ENV = BACKEND_DIR.parent / "frontend" / ".env"
load_dotenv(FRONTEND_ENV, override=False)


@pytest.fixture(scope="session")
def base_url() -> str:
    url = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")
    assert url, "EXPO_PUBLIC_BACKEND_URL must be set in frontend/.env"
    return url.rstrip("/")


@pytest.fixture(scope="session")
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def mongo_db():
    mongo_url = os.environ["MONGO_URL"]
    db_name = os.environ["DB_NAME"]
    client = MongoClient(mongo_url)
    db = client[db_name]
    yield db
    client.close()


@pytest.fixture(scope="session")
def synthetic_user(mongo_db):
    """Insert a synthetic user + session directly in Mongo for auth tests."""
    # Unique per xdist worker to avoid teardown races when running with -n>1
    worker = os.environ.get("PYTEST_XDIST_WORKER", "solo")
    user_id = f"user_test_wefly_{worker}"
    email = f"TEST_pilot_{worker}@wefly.dev"
    token = f"TEST-token-wefly-{worker}"

    mongo_db.users.delete_many({"email": email})
    mongo_db.user_sessions.delete_many({"session_token": token})

    mongo_db.users.insert_one({
        "user_id": user_id,
        "email": email,
        "name": "Test Pilot",
        "picture": None,
        "created_at": datetime.now(timezone.utc),
        "last_login": datetime.now(timezone.utc),
    })
    mongo_db.user_sessions.insert_one({
        "session_token": token,
        "user_id": user_id,
        "created_at": datetime.now(timezone.utc),
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
    })

    yield {"user_id": user_id, "email": email, "token": token}

    # Cleanup
    mongo_db.user_sessions.delete_many({"user_id": user_id})
    mongo_db.users.delete_many({"user_id": user_id})
    mongo_db.itineraries.delete_many({"user_id": user_id})


@pytest.fixture
def auth_headers(synthetic_user):
    return {"Authorization": f"Bearer {synthetic_user['token']}"}
