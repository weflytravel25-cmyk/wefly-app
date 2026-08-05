import asyncio
from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorClient
import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")


async def seed():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    users = [
        {"user_id": "user_demo_maya", "email": "maya@wefly.demo", "name": "Maya",
         "picture": "https://i.pravatar.cc/200?img=47", "created_at": datetime.now(timezone.utc)},
        {"user_id": "user_demo_luca", "email": "luca@wefly.demo", "name": "Luca",
         "picture": "https://i.pravatar.cc/200?img=12", "created_at": datetime.now(timezone.utc)},
        {"user_id": "user_demo_sara", "email": "sara@wefly.demo", "name": "Sara",
         "picture": "https://i.pravatar.cc/200?img=32", "created_at": datetime.now(timezone.utc)},
    ]
    for u in users:
        await db.users.update_one({"user_id": u["user_id"]}, {"$setOnInsert": u}, upsert=True)

    now = datetime.now(timezone.utc)
    trips = [
        {
            "trip_id": "ctrip_seed_lisbon",
            "creator_user_id": "user_demo_maya", "creator_name": "Maya",
            "creator_picture": "https://i.pravatar.cc/200?img=47",
            "title": "Lisbon Surf Week", "destination": "Lisbon",
            "country": "Portugal", "start_date": "2026-05-18", "end_date": "2026-05-25",
            "max_participants": 8,
            "description": "Surf lessons in Costa da Caparica, fado nights in Alfama, sunsets at Miradouro. Looking for chill vibes and good energy.",
            "vibe": "chill",
            "cover_image_url": "https://images.unsplash.com/photo-1555881400-74d7acaacd8b?auto=format&fit=crop&w=1400&q=80",
            "participants": [{"user_id": "user_demo_maya", "name": "Maya",
                              "picture": "https://i.pravatar.cc/200?img=47", "joined_at": now}],
            "created_at": now,
        },
        {
            "trip_id": "ctrip_seed_berlin",
            "creator_user_id": "user_demo_luca", "creator_name": "Luca",
            "creator_picture": "https://i.pravatar.cc/200?img=12",
            "title": "Berlin Techno Weekend", "destination": "Berlin",
            "country": "Germany", "start_date": "2026-03-27", "end_date": "2026-03-30",
            "max_participants": 6,
            "description": "Berghain queue Friday night, brunch at Prenzlauer Berg, Watergate on Saturday. Party crew wanted.",
            "vibe": "party",
            "cover_image_url": "https://images.unsplash.com/photo-1524824267900-2fa9cbf7a506?auto=format&fit=crop&w=1400&q=80",
            "participants": [
                {"user_id": "user_demo_luca", "name": "Luca",
                 "picture": "https://i.pravatar.cc/200?img=12", "joined_at": now},
                {"user_id": "user_demo_sara", "name": "Sara",
                 "picture": "https://i.pravatar.cc/200?img=32", "joined_at": now},
            ],
            "created_at": now,
        },
        {
            "trip_id": "ctrip_seed_prague",
            "creator_user_id": "user_demo_sara", "creator_name": "Sara",
            "creator_picture": "https://i.pravatar.cc/200?img=32",
            "title": "Prague & Vienna Culture Hop", "destination": "Prague · Vienna",
            "country": "Czechia · Austria", "start_date": "2026-06-10", "end_date": "2026-06-16",
            "max_participants": 5,
            "description": "Museums, opera, Kafka landmarks. Chill traveler group welcome.",
            "vibe": "cultural",
            "cover_image_url": "https://images.unsplash.com/photo-1543779090-2b06f7515fee?auto=format&fit=crop&w=1400&q=80",
            "participants": [{"user_id": "user_demo_sara", "name": "Sara",
                              "picture": "https://i.pravatar.cc/200?img=32", "joined_at": now}],
            "created_at": now,
        },
    ]
    for t in trips:
        await db.community_trips.update_one({"trip_id": t["trip_id"]}, {"$set": t}, upsert=True)
    print(f"Seeded {len(trips)} community trips.")


if __name__ == "__main__":
    asyncio.run(seed())
