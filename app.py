import html
import json
import os
import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

from flask import Flask, jsonify, request, send_from_directory


BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DEFAULT_FEEDS = ["https://12punto.com.tr/rss"]
MAX_ITEMS_PER_FEED = 30
REQUEST_TIMEOUT = 12
USER_AGENT = "HabeRss/1.0"

app = Flask(__name__, static_folder=str(STATIC_DIR), static_url_path="")


def strip_tag(tag: str) -> str:
    if "}" in tag:
        return tag.split("}", 1)[1]
    return tag


def child_text(element: ET.Element, *names: str) -> str:
    for child in list(element):
        if strip_tag(child.tag) in names:
            text = "".join(child.itertext())
            return text.strip()
    return ""


def first_child(element: ET.Element, *names: str) -> ET.Element | None:
    for child in list(element):
        if strip_tag(child.tag) in names:
            return child
    return None


def parse_datetime(value: str) -> datetime:
    if not value:
        return datetime.fromtimestamp(0, tz=timezone.utc)

    try:
        parsed = parsedate_to_datetime(value)
        if parsed.tzinfo is None:
            return parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except (TypeError, ValueError, IndexError):
        pass

    candidates = [
        value.replace("Z", "+00:00"),
        value.split(".")[0],
    ]

    for candidate in candidates:
        try:
            parsed = datetime.fromisoformat(candidate)
            if parsed.tzinfo is None:
                return parsed.replace(tzinfo=timezone.utc)
            return parsed.astimezone(timezone.utc)
        except ValueError:
            continue

    return datetime.fromtimestamp(0, tz=timezone.utc)


def summarize_text(value: str) -> str:
    if not value:
        return ""
    cleaned = re.sub(r"<[^>]+>", " ", html.unescape(value))
    compact = " ".join(cleaned.replace("\xa0", " ").split())
    return compact


def build_logo_url(url: str) -> str:
    domain = urlparse(url).netloc.strip().lower()
    if domain.startswith("www."):
        domain = domain[4:]
    if not domain:
        return ""
    return f"https://www.google.com/s2/favicons?domain={domain}&sz=64"


def extract_image_url(element: ET.Element, fallback_html: str = "") -> str:
    for child in element.iter():
        tag = strip_tag(child.tag).lower()

        if tag in {"content", "thumbnail"}:
            url = (child.attrib.get("url") or "").strip()
            media_type = (child.attrib.get("type") or "").lower()
            if url and (not media_type or media_type.startswith("image/")):
                return url

        if tag == "enclosure":
            url = (child.attrib.get("url") or "").strip()
            media_type = (child.attrib.get("type") or "").lower()
            if url and media_type.startswith("image/"):
                return url

    if fallback_html:
        match = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', fallback_html, flags=re.IGNORECASE)
        if match:
            return match.group(1).strip()

    return ""


def parse_rss_items(root: ET.Element, source_url: str) -> tuple[str, list[dict]]:
    channel = first_child(root, "channel")
    if channel is None:
        return urlparse(source_url).netloc or source_url, []

    source_name = child_text(channel, "title") or urlparse(source_url).netloc or source_url
    items: list[dict] = []

    for item in channel.findall(".//item"):
        title = child_text(item, "title") or "Basliksiz haber"
        link = child_text(item, "link")
        description = child_text(item, "description", "summary")
        raw_description = child_text(item, "description") or child_text(item, "summary")
        published_raw = (
            child_text(item, "pubDate")
            or child_text(item, "date")
            or child_text(item, "published")
            or child_text(item, "updated")
        )
        published_at = parse_datetime(published_raw)
        image_url = extract_image_url(item, raw_description)

        items.append(
            {
                "title": summarize_text(title),
                "description": summarize_text(description),
                "image_url": image_url,
                "logo_url": build_logo_url(link or source_url),
                "link": link,
                "source": source_name,
                "source_url": source_url,
                "published_at": published_at.isoformat(),
                "published_raw": published_raw,
                "timestamp": published_at.timestamp(),
            }
        )

        if len(items) >= MAX_ITEMS_PER_FEED:
            break

    return source_name, items


def parse_atom_entries(root: ET.Element, source_url: str) -> tuple[str, list[dict]]:
    source_name = child_text(root, "title") or urlparse(source_url).netloc or source_url
    items: list[dict] = []

    for entry in root.findall(".//{*}entry"):
        title = child_text(entry, "title") or "Basliksiz haber"
        summary = child_text(entry, "summary", "content")
        raw_summary = child_text(entry, "summary") or child_text(entry, "content")
        updated = child_text(entry, "updated", "published")
        link = ""

        for link_node in entry.findall(".//{*}link"):
            href = link_node.attrib.get("href", "").strip()
            rel = link_node.attrib.get("rel", "alternate")
            if href and rel == "alternate":
                link = href
                break
            if href and not link:
                link = href

        published_at = parse_datetime(updated)
        image_url = extract_image_url(entry, raw_summary)

        items.append(
            {
                "title": summarize_text(title),
                "description": summarize_text(summary),
                "image_url": image_url,
                "logo_url": build_logo_url(link or source_url),
                "link": link,
                "source": source_name,
                "source_url": source_url,
                "published_at": published_at.isoformat(),
                "published_raw": updated,
                "timestamp": published_at.timestamp(),
            }
        )

        if len(items) >= MAX_ITEMS_PER_FEED:
            break

    return source_name, items


def fetch_feed(url: str) -> dict:
    request_obj = Request(url, headers={"User-Agent": USER_AGENT})
    with urlopen(request_obj, timeout=REQUEST_TIMEOUT) as response:
        content = response.read()

    root = ET.fromstring(content)
    root_name = strip_tag(root.tag).lower()

    if root_name == "rss":
        source_name, items = parse_rss_items(root, url)
    elif root_name == "feed":
        source_name, items = parse_atom_entries(root, url)
    else:
        raise ValueError("Desteklenmeyen feed formati")

    return {
        "url": url,
        "source": source_name,
        "items": items,
        "count": len(items),
    }


def aggregate_feeds(urls: list[str]) -> dict:
    cleaned_urls = []
    for url in urls:
        value = (url or "").strip()
        if value and value not in cleaned_urls:
            cleaned_urls.append(value)

    if not cleaned_urls:
        cleaned_urls = DEFAULT_FEEDS.copy()

    all_items: list[dict] = []
    sources: list[dict] = []
    errors: list[dict] = []

    for url in cleaned_urls:
        try:
            feed = fetch_feed(url)
            all_items.extend(feed["items"])
            sources.append(
                {
                    "url": feed["url"],
                    "source": feed["source"],
                    "count": feed["count"],
                }
            )
        except (HTTPError, URLError, TimeoutError, ValueError, ET.ParseError) as exc:
            errors.append({"url": url, "message": str(exc)})

    all_items.sort(key=lambda item: item["timestamp"], reverse=True)

    return {
        "items": all_items,
        "sources": sources,
        "errors": errors,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/")
def index():
    return send_from_directory(STATIC_DIR, "index.html")


@app.get("/index.html")
def index_alias():
    return send_from_directory(STATIC_DIR, "index.html")


@app.get("/styles.css")
def styles():
    return send_from_directory(STATIC_DIR, "styles.css")


@app.get("/app.js")
def script():
    return send_from_directory(STATIC_DIR, "app.js")


@app.get("/api/default-feeds")
def default_feeds():
    return jsonify({"feeds": DEFAULT_FEEDS})


@app.get("/api/health")
def health():
    return jsonify({"status": "ok"})


@app.post("/api/aggregate")
def aggregate():
    payload = request.get_json(silent=True) or {}
    urls = payload.get("urls", [])
    if not isinstance(urls, list):
        return jsonify({"error": "`urls` bir liste olmali."}), 400
    return jsonify(aggregate_feeds(urls))


def run() -> None:
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    print(f"RSS uygulamasi http://{host}:{port} adresinde hazir.")
    app.run(host=host, port=port, debug=False)


if __name__ == "__main__":
    run()
