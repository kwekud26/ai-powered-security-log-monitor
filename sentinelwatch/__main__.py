"""Run a single bounded SentinelWatch process."""

import os

import uvicorn

if __name__ == "__main__":
    uvicorn.run(
        "sentinelwatch.api:app",
        host=os.environ.get("SENTINELWATCH_HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "8000")),
        limit_concurrency=48,
        timeout_keep_alive=5,
    )
