import time, requests

endpoints = [
    ("GET /books/", "http://127.0.0.1:8000/books/"),
    ("GET /papers/", "http://127.0.0.1:8000/papers/"),
    ("GET /analytics/summary", "http://127.0.0.1:8000/analytics/summary"),
    ("POST /auth/login", None),
]

for label, url in endpoints:
    if url is None:
        t = time.time()
        r = requests.post("http://127.0.0.1:8000/auth/login",
                          data={"username": "admin@libraai.edu", "password": "password123"})
        elapsed = time.time() - t
        status = r.status_code
        result = "ok" if status == 200 else r.text[:60]
        label = "POST /auth/login"
    else:
        t = time.time()
        r = requests.get(url, timeout=15)
        elapsed = time.time() - t
        status = r.status_code
        body = r.json()
        result = str(len(body)) + " items" if isinstance(body, list) else "obj"

    speed = "SLOW" if elapsed > 2 else ("OK" if elapsed < 0.5 else "MODERATE")
    print(f"[{speed}] {label}: {elapsed:.2f}s  status={status}  {result}")
