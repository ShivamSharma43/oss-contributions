#!/usr/bin/env python3
"""Fetch ShivamSharma43's upstream pull requests into site/data/contributions.json.

Uses the GraphQL search API (public data only). Needs GITHUB_TOKEN or GH_TOKEN.
Closed-without-merge pull requests and pull requests to the author's own,
team or internship repositories are left out.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

AUTHOR = "ShivamSharma43"
EXCLUDE_OWNERS = {AUTHOR.lower(), "amazon-ml-challenge-2026", "mojingo"}
OUT = Path(__file__).resolve().parents[1] / "site" / "data" / "contributions.json"
TOKEN = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")

QUERY = """
query($q: String!, $after: String) {
  search(query: $q, type: ISSUE, first: 100, after: $after) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        number title url state createdAt mergedAt additions deletions
        repository {
          nameWithOwner url description stargazerCount
          primaryLanguage { name color }
          owner { login avatarUrl url ... on Organization { name } }
        }
      }
    }
  }
}
"""


def gql(variables: dict) -> dict:
    body = json.dumps({"query": QUERY, "variables": variables}).encode()
    req = urllib.request.Request(
        "https://api.github.com/graphql",
        data=body,
        headers={"Authorization": f"Bearer {TOKEN}", "User-Agent": f"{AUTHOR}-oss-contributions"},
    )
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = json.load(r)
            if "errors" in data and not data.get("data"):
                raise RuntimeError(data["errors"])
            return data["data"]
        except (urllib.error.HTTPError, urllib.error.URLError, RuntimeError) as e:
            if attempt == 4:
                raise
            print(f"retrying after error: {e}", file=sys.stderr)
            time.sleep(10 * (attempt + 1))
    raise RuntimeError("unreachable")


def search(q: str) -> list[dict]:
    nodes, after = [], None
    while True:
        res = gql({"q": q, "after": after})["search"]
        nodes += [n for n in res["nodes"] if n]
        if not res["pageInfo"]["hasNextPage"]:
            return nodes
        after = res["pageInfo"]["endCursor"]


def main() -> None:
    if not TOKEN:
        sys.exit("Set GITHUB_TOKEN or GH_TOKEN")
    # GitHub search returns at most 1000 results per query, so split by state.
    raw = search(f"author:{AUTHOR} is:pr is:merged -user:{AUTHOR}")
    raw += search(f"author:{AUTHOR} is:pr is:open -user:{AUTHOR}")

    repos: dict[str, dict] = {}
    prs: list[dict] = []
    seen = set()
    for n in raw:
        repo = n["repository"]
        name = repo["nameWithOwner"]
        if repo["owner"]["login"].lower() in EXCLUDE_OWNERS or (name, n["number"]) in seen:
            continue
        seen.add((name, n["number"]))
        lang = repo.get("primaryLanguage") or {}
        repos[name] = {
            "name": name,
            "url": repo["url"],
            "description": (repo.get("description") or "").strip(),
            "stars": repo["stargazerCount"],
            "language": lang.get("name"),
            "languageColor": lang.get("color"),
            "owner": repo["owner"]["login"],
            "ownerName": repo["owner"].get("name") or repo["owner"]["login"],
            "ownerUrl": repo["owner"]["url"],
            "avatar": repo["owner"]["avatarUrl"],
        }
        prs.append({
            "repo": name,
            "number": n["number"],
            "title": n["title"],
            "url": n["url"],
            "state": "merged" if n["mergedAt"] else "open",
            "createdAt": n["createdAt"],
            "mergedAt": n["mergedAt"],
            "additions": n["additions"],
            "deletions": n["deletions"],
        })

    prs.sort(key=lambda p: p["mergedAt"] or p["createdAt"], reverse=True)
    data = {
        "author": AUTHOR,
        "updatedAt": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
        "searchUrl": f"https://github.com/search?type=pullrequests&q=is%3Apr+is%3Amerged+author%3A{AUTHOR}+-user%3A{AUTHOR}",
        "repos": sorted(repos.values(), key=lambda r: r["name"].lower()),
        "pullRequests": prs,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    merged = sum(p["state"] == "merged" for p in prs)
    print(f"{merged} merged, {len(prs) - merged} open, {len(repos)} repos")


if __name__ == "__main__":
    main()
