from unittest.mock import patch
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_auth_and_isolation():
    reg = client.post(
        "/auth/register",
        json={"name": "Alice", "email": "alice@test.edu", "password": "secret123"},
    )
    assert reg.status_code in (201, 409)
    login = client.post(
        "/auth/login",
        json={"email": "alice@test.edu", "password": "secret123"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]

    unauth = client.get("/documents")
    assert unauth.status_code == 401

    auth_docs = client.get("/documents", headers={"Authorization": f"Bearer {token}"})
    assert auth_docs.status_code == 200


def test_quiz_submit_weak_topic_calculation():
    client.post(
        "/auth/register",
        json={"name": "Bob", "email": "bob@test.edu", "password": "secret123"},
    )
    login = client.post("/auth/login", json={"email": "bob@test.edu", "password": "secret123"})
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    res = client.post(
        "/quiz/submit",
        headers=headers,
        json={
            "items": [
                {
                    "topic": "TCP Handshake",
                    "question": "First step of TCP handshake?",
                    "options": ["SYN", "FIN", "RST", "ACK"],
                    "correctIndex": 0,
                    "selectedIndex": 1,
                }
            ]
        },
    )
    assert res.status_code == 201
    wt = client.get("/analytics/weak-topics", headers=headers)
    assert wt.status_code == 200
    assert len(wt.json()["weak_topics"]) >= 1
