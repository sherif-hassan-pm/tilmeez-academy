#!/usr/bin/env python3
"""Refresh videos.json from the Tilmeez Academy YouTube channel feed.

Runs daily from .github/workflows/videos.yml. Reads the channel's public RSS
feed (no API key needed), maps each video to an academy subject, merges with
the videos already listed in videos.json so older uploads are never dropped,
and writes the file back. The workflow commits it only when something changed.
"""
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

CHANNEL_ID = "UC-eCmDTHYZuKF1xj90VnQEg"
CHANNEL_HANDLE = "@TilmeezAcademy"
FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=" + CHANNEL_ID
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "videos.json")
NS = {
    "a": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}

# Priority order matters: the first subject with a hit wins, so the more
# specific labels sit above the broader ones (Islamic before Science, etc).
RULES = [
    ("qu", ["#القرآن", "#قرآن", "#سورة", "#تجويد", "#حفظ_القرآن"]),
    ("is", ["#الإسلامية", "#إسلامية", "#اسلامية", "#أركان_الإسلام", "#السيرة", "#الحديث", "#الفقه", "#تعاليم"]),
    ("so", ["#الاجتماعيات", "#دراسات_اجتماعية", "#الإمارات", "#الاتحاد", "#جغرافيا", "#تاريخ"]),
    ("fr", ["#الفرنسية", "#فرنسية", "français", "les salutations"]),
    ("ma", ["#الرياضيات", "#رياضيات", "#الكسور", "#جمع_الكسور", "fractions", "#المعادلات", "#الجبر"]),
    ("sc", ["#العلوم", "#علوم", "#دورة_الماء", "water cycle", "#الخلية", "#الطاقة", "#التجارب"]),
    ("en", ["#الإنجليزية", "#الانجليزية", "#إنجليزي", "english", "present simple", "present continuous", "#grammar"]),
    ("ar", ["#العربية", "#اللغة_العربية", "#همزة_القطع", "#همزة_الوصل", "#النحو", "#الإعراب", "#الإملاء"]),
]


def subject_for(title, description):
    blob = ((title or "") + "\n" + (description or "")).lower()
    for code, keys in RULES:
        for k in keys:
            if k.lower() in blob:
                return code
    return "other"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "tilmeez-videos-bot/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def parse(raw):
    root = ET.fromstring(raw)
    out = []
    for e in root.findall("a:entry", NS):
        vid = e.findtext("yt:videoId", default="", namespaces=NS)
        if not vid:
            continue
        title = e.findtext("a:title", default="", namespaces=NS).strip()
        published = e.findtext("a:published", default="", namespaces=NS).strip()
        group = e.find("media:group", NS)
        desc = group.findtext("media:description", default="", namespaces=NS) if group is not None else ""
        out.append({
            "id": vid,
            "title": title,
            "published": published,
            "subject": subject_for(title, desc),
            "url": "https://www.youtube.com/watch?v=" + vid,
        })
    return out


def main():
    path = os.path.normpath(OUT)
    existing = {}
    before = []
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8") as f:
                before = json.load(f).get("videos") or []
            for v in before:
                if v.get("id"):
                    existing[v["id"]] = v
        except Exception as exc:  # a broken file should not stop the refresh
            print("could not read existing videos.json:", exc, file=sys.stderr)

    fresh = parse(fetch(FEED))
    merged = dict(existing)
    for v in fresh:
        old = existing.get(v["id"])
        # keep a subject that was already resolved if this run fell back to "other"
        if old and old.get("subject") and v["subject"] == "other":
            v["subject"] = old["subject"]
        merged[v["id"]] = v

    videos = sorted(merged.values(), key=lambda v: v.get("published") or "", reverse=True)

    # Only rewrite when the list itself changes, so a quiet day makes no commit.
    sig = lambda rows: sorted((v.get("id"), v.get("title"), v.get("subject")) for v in rows)
    if sig(before) == sig(videos):
        print("videos.json unchanged (%d videos)" % len(videos))
        return
    data = {
        "updated": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "channel": {
            "id": CHANNEL_ID,
            "handle": CHANNEL_HANDLE,
            "url": "https://www.youtube.com/" + CHANNEL_HANDLE,
        },
        "videos": videos,
    }
    body = json.dumps(data, ensure_ascii=False, indent=1) + "\n"

    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            if f.read() == body:
                print("videos.json unchanged (%d videos)" % len(videos))
                return
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    print("videos.json written: %d videos (%d from the feed this run)" % (len(videos), len(fresh)))


if __name__ == "__main__":
    main()
