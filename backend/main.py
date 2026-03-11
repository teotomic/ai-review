import os
import re
import subprocess
from datetime import date as date_module
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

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


@app.get("/api/commits")
def get_commits():
    try:
        output = subprocess.check_output(
            ["git", "log", "--pretty=format:%H|%h|%as|%s", "-50"],
            cwd=REPO_PATH, text=True, stderr=subprocess.PIPE,
        ).strip()
        commits = []
        for line in output.splitlines():
            parts = line.split("|", 3)
            if len(parts) >= 4:
                commits.append({
                    "hash": parts[0],
                    "shortHash": parts[1],
                    "date": parts[2],
                    "message": parts[3],
                })
        return commits
    except subprocess.CalledProcessError as e:
        raise HTTPException(status_code=500, detail=f"Git error: {e.stderr}")


@app.get("/api/diff")
def get_diff(base: str = "HEAD", target: str = "working"):
    try:
        args = ["git", "diff", base] if target == "working" else ["git", "diff", base, target]
        diff = subprocess.check_output(
            args, cwd=REPO_PATH, text=True, stderr=subprocess.PIPE,
        )
        return PlainTextResponse(diff)
    except subprocess.CalledProcessError as e:
        raise HTTPException(status_code=500, detail=f"Git error: {e.stderr}")


@app.get("/api/tree")
def get_tree():
    try:
        output = subprocess.check_output(
            ["git", "ls-files"],
            cwd=REPO_PATH, text=True, stderr=subprocess.PIPE,
        ).strip()
        files = [f for f in output.splitlines() if f]
        return {"files": files}
    except subprocess.CalledProcessError as e:
        raise HTTPException(status_code=500, detail=f"Git error: {e.stderr}")


@app.get("/api/file")
def get_file(path: str):
    try:
        full_path = (Path(REPO_PATH) / path).resolve()
        repo_root = Path(REPO_PATH).resolve()
        full_path.relative_to(repo_root)  # raises ValueError if outside repo
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid path")
    if not full_path.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    try:
        content = full_path.read_text(errors="replace")
        return PlainTextResponse(content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class ReviewPayload(BaseModel):
    hash: str
    shortHash: str
    date: str
    base: str
    target: str
    body: str


@app.post("/api/review")
def save_review(payload: ReviewPayload):
    # Validate shortHash is alphanumeric (no path traversal)
    if not re.match(r'^[a-f0-9]+$', payload.shortHash):
        raise HTTPException(status_code=400, detail="Invalid shortHash")

    review_dir = Path(REPO_PATH) / ".ai-review"
    review_dir.mkdir(exist_ok=True)

    # Construct filename server-side from date and shortHash
    try:
        date_str = payload.date[:10]  # YYYY-MM-DD from ISO string
    except Exception:
        date_str = str(date_module.today())

    filename = f"{date_str}-{payload.shortHash}.md"
    filepath = review_dir / filename

    frontmatter = f"---\nhash: {payload.hash}\ndate: {payload.date}\nbase: {payload.base}\ntarget: {payload.target}\n---\n\n"
    filepath.write_text(frontmatter + payload.body)

    return {"path": f".ai-review/{filename}"}


# Serve Vite build — must be mounted after API routes
dist_dir = Path(__file__).parent / "dist"
if dist_dir.exists():
    app.mount("/", StaticFiles(directory=str(dist_dir), html=True), name="static")
