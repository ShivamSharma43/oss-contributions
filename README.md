# Open-source contributions

**Live: https://shivamsharma43.github.io/oss-contributions/**

Every pull request I've had merged into other people's open-source projects, plus the ones still in review. The page shows totals, merges per week and per organization, a merge calendar with streaks, every project, and a searchable list of pull requests.

## How it works

- `scripts/fetch_contributions.py` queries the GitHub GraphQL search API for pull requests by `ShivamSharma43` outside my own repositories and writes `site/data/contributions.json`.
- `.github/workflows/update.yml` runs it every day at 06:10 IST, commits the data if it changed, and deploys `site/` to GitHub Pages.
- The site is plain HTML, CSS and JavaScript with no build step. Run it locally with `python3 -m http.server -d site`.
