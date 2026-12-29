"""
Keeps the evals under the AI service's limit, which was about 40 requests a minute when tested.
"""
import os
import time

SECONDS_APART = 60 / float(os.getenv("EVAL_REQUESTS_PER_MINUTE", "30"))
_next_turn = 0.0


def wait_turn() -> None:
    """Call before each request to the AI service, and before starting any timer."""
    global _next_turn
    time.sleep(max(0.0, _next_turn - time.monotonic()))
    _next_turn = time.monotonic() + SECONDS_APART
