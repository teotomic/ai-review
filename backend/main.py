import os
import subprocess
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles

app = FastAPI()

REPO_PATH = os.environ.get("REPO_PATH", "/repo")


@app.get("/api/info")
def get_info():
    try:
        branch = subprocess.check_output(
            ["git", "rev-parse", "--abbrev-ref", "HEAD"],
            cwd=REPO_PATH, text=True, stderr=subprocess.PIPE,
        ).strip()
        head_hash = subprocess.check_output(
            ["git", "rev-parse", "HEAD"],
            cwd=REPO_PATH, text=True, stderr=subprocess.PIPE,
        ).strip()
        head_message = subprocess.check_output(
            ["git", "log", "-1", "--pretty=%s"],
            cwd=REPO_PATH, text=True, stderr=subprocess.PIPE,
        ).strip()
        return {
            "branch": branch,
            "headHash": head_hash,
            "headMessage": head_message,
            "repoPath": REPO_PATH,
        }
    except subprocess.CalledProcessError as e:
        raise HTTPException(status_code=500, detail=f"Git error: {e.stderr}")


@app.get("/api/diff")
def get_diff():
    try:
        diff = subprocess.check_output(
            ["git", "diff", "HEAD"],
            cwd=REPO_PATH, text=True, stderr=subprocess.PIPE,
        )
        return PlainTextResponse(diff)
    except subprocess.CalledProcessError as e:
        raise HTTPException(status_code=500, detail=f"Git error: {e.stderr}")


# Serve Vite build — must be mounted after API routes
dist_dir = Path(__file__).parent / "dist"
if dist_dir.exists():
    app.mount("/", StaticFiles(directory=str(dist_dir), html=True), name="static")
