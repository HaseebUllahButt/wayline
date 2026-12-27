import json
import math
import os
import re
from collections import Counter
from pathlib import Path
from threading import Lock
from time import monotonic, sleep

import requests
from django.core.cache import cache

ROUTER = os.getenv("ROUTER_URL", "https://router.project-osrm.org")
STATES = "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split()
NAMES = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia".split(
    "|"
)
STATE_NAMES = dict(zip(STATES, NAMES))
router_lock = Lock()
last_call = 0


class Unavailable(Exception):
    pass


def fetch(service, url, **params):
    # The free weather service allows about 600 places a minute. Wait for the
    # next minute so that a long trip can finish.
    for _ in range(4):
        response = request(service, url, params)
        if response.status_code != 429 or "Minutely" not in response.text:
            break
        sleep(20)
    if response.status_code == 429:
        raise Unavailable(f"{service} reached its request limit. Try again later.")
    if service == "Routing" and response.status_code == 400:
        return {}
    try:
        response.raise_for_status()
        return response.json()
    except requests.RequestException as exc:
        raise Unavailable(f"{service} is unavailable. Please try again.") from exc


def request(service, url, params):
    try:
        for attempt in range(2):
            try:
                response = requests.get(
                    url,
                    params=params,
                    timeout=(4, 12),
                    headers={"User-Agent": "Wayline-RoutePlanner/1.0"},
                )
                if response.status_code < 500 or attempt:
                    return response
            except (requests.ConnectionError, requests.Timeout):
                if attempt:
                    raise
            sleep(1.1)
    except requests.RequestException as exc:
        raise Unavailable(f"{service} is unavailable. Please try again.") from exc


def locate(text):
    # Accept "Chicago, IL, USA", "Chicago, USA" and "Chicago IL".
    query = re.sub(r"(?i)(,.+),\s*(USA|US|United States)$", r"\1", text)
    city, _, region = query.partition(",")
    region = region.strip()
    region = "US" if region.upper() == "USA" else region
    if not region and city[-3:-2] == " " and city[-2:] in STATE_NAMES:
        city, region = city[:-3], city[-2:]
    if region:
        try:
            lat, lon = float(city), float(region)
            if -85 <= lat <= 85 and -180 <= lon <= 180:
                return text, (lon, lat)
        except ValueError:
            pass
    key = "city:" + city.strip().casefold().replace(" ", "_")
    data = cache.get(key)
    if data is None:
        data = fetch(
            "Place search",
            "https://geocoding-api.open-meteo.com/v1/search",
            name=city.strip(),
            count=50,
            language="en",
        )
        cache.set(key, data, 86400)
    state = STATE_NAMES.get(region.upper())
    for row in data.get("results", []):
        admin = row.get("admin1", "")
        country = row.get("country_code", "")
        if state and (admin != state or country != "US"):
            continue
        if (
            region
            and not state
            and region.lower()
            not in (admin.lower(), country.lower(), row.get("country", "").lower())
        ):
            continue
        label = (
            dict(zip(NAMES, STATES)).get(admin, country) if country == "US" else country
        )
        return f"{row['name']}, {label}", (row["longitude"], row["latitude"])
    raise ValueError(
        f"Could not find “{text}”. Enter a city, city and state, or latitude and longitude."
    )


def drop_detour(track, middle):
    """Cut the out-and-back stretch that only serves to reach the via point."""
    later = {tuple(p[:2]): i for i, p in enumerate(track[middle:], middle)}
    for i, p in enumerate(track[:middle]):
        if tuple(p[:2]) in later:
            return track[: i + 1] + track[later[tuple(p[:2])] + 1 :]
    return track


def directions(locations):
    global last_call
    coords = ";".join(f"{x:.5f},{y:.5f}" for x, y in locations)
    key = "roads:" + coords
    if (cached := cache.get(key)) is not None:
        return cached
    with router_lock:
        sleep(max(0, last_call + 1.05 - monotonic()))
        last_call = monotonic()
        response = fetch(
            "Routing",
            f"{ROUTER}/route/v1/driving/{coords}",
            overview="full",
            geometries="geojson",
            annotations="distance,duration",
            alternatives="3" if len(locations) == 2 else "false",
            steps="true",
        )
    results = []
    for route in response.get("routes", []):
        ds, ts = [0], [0]
        roads = Counter()
        for leg in route["legs"]:
            ds.extend(leg["annotation"]["distance"])
            ts.extend(leg["annotation"]["duration"])
            for step in leg["steps"]:
                if ref := step.get("ref") or step.get("name"):
                    roads[ref.split(";")[0]] += step["distance"]
        # OSRM excludes turn delays from its edge times. Preserve the route total.
        factor = route["duration"] / (sum(ts) or 1)
        ts = [t * factor for t in ts]
        line = route["geometry"]["coordinates"]
        track = [[x, y, d, t] for (x, y), d, t in zip(line, ds, ts, strict=True)]
        if len(locations) > 2:
            track = drop_detour(track, len(route["legs"][0]["annotation"]["distance"]))
        names = [
            road
            for road, length in roads.most_common(2)
            if length > route["distance"] * 0.1
        ]
        results.append((" / ".join(names) if names else "Local roads", track))
    cache.set(key, results, 86400)
    return results


def routes(a, b):
    if a == b:
        raise ValueError("Choose different start and end points.")
    options, footprints = [], []
    factor = math.cos(math.radians((a[1] + b[1]) / 2))
    dx, dy = (b[0] - a[0]) * factor, b[1] - a[1]
    # Roads may converge near the midpoint. Try other parts of the corridor
    # only if the original search still has fewer than three distinct paths.
    probes = [(0.5, offset) for offset in (0, 0.13, -0.13, 0.22, -0.22)]
    probes.extend((along, side) for along in (0.25, 0.75) for side in (0.15, -0.15))
    for along, offset in probes:
        if not offset:
            candidates = directions([a, b])
            if not candidates:
                raise ValueError("No connecting roads found. Check your locations.")
        else:
            via = (
                a[0] + (along * dx - offset * dy) / factor,
                a[1] + along * dy + offset * dx,
            )
            try:
                candidates = directions([a, via, b])
            except Unavailable:
                break
        for name, track in candidates:
            cells = {(round(x, 3), round(y, 3)) for x, y, _, _ in track}
            if any(
                len(cells & old) >= 0.93 * min(len(cells), len(old))
                for old in footprints
            ):
                continue
            footprints.append(cells)
            options.append((name, track))
            if len(options) == 3:
                return options
    return options


def sample_tracks():
    tracks = json.loads(Path(__file__).with_name("sample.json").read_text())
    return list(zip(["Kalamazoo", "South Bend", "Fort Wayne"], tracks))


def corridor(groups):
    # Include each checkpoint, then sample both flanks for the map overlay.
    positions = dict.fromkeys(tuple(p["pos"]) for group in groups for p in group)
    for group in groups:
        for i in range(0, len(group), max(1, math.ceil(len(group) / 10))):
            x, y = group[i]["pos"]
            x1, y1 = group[max(0, i - 1)]["pos"]
            x2, y2 = group[min(len(group) - 1, i + 1)]["pos"]
            factor = math.cos(math.radians(y))
            angle = math.atan2(y2 - y1, (x2 - x1) * factor)
            for side in (-0.32, 0.32):
                pos = (
                    round(x - side * math.sin(angle) / factor, 4),
                    round(y + side * math.cos(angle), 4),
                )
                if abs(pos[0]) <= 180 and abs(pos[1]) <= 85:
                    positions[pos] = None
    return list(positions)


def sample_weather(x, y, h):
    # An illustrative front moves east over the sample roads.
    band = math.exp(-((x + 85.5 - h * 0.14 + (y - 41.8) * 0.48) ** 2 / 0.64))
    wind = 11 + 4 * math.sin(2 * x + y + h * 0.28) + band * (16 + 16 * max(0, 42.1 - y))
    rain = 0.41 * band * math.exp(-((y - 41.15) ** 2 / 0.29))
    snow = (
        1.4
        * band
        * math.exp(-((y - 42.5) ** 2 / 0.26))
        * max(0, math.sin(h * 0.19 - 1.6))
    )
    return [round(wind, 1), round(rain, 3), round(snow, 3)]


def forecasts(positions, start, hours, sample):
    if sample:
        return {
            (x, y): [sample_weather(x, y, h) for h in range(hours)]
            for x, y in positions
        }
    result = {}
    missing = []
    for pos in positions:
        cached = cache.get(f"weather:{start}:{pos}".replace(" ", ""))
        if cached and len(cached) >= hours:
            result[pos] = cached
        else:
            missing.append(pos)
    for j in range(0, len(missing), 100):
        batch = missing[j : j + 100]
        rows = fetch(
            "Weather",
            "https://api.open-meteo.com/v1/forecast",
            latitude=",".join(str(y) for x, y in batch),
            longitude=",".join(str(x) for x, y in batch),
            hourly="wind_speed_10m,rain,showers,snowfall",
            wind_speed_unit="mph",
            timeformat="unixtime",
            past_hours=1,
            forecast_hours=hours + 1,
        )
        if isinstance(rows, dict):
            rows = [rows]
        for pos, row in zip(batch, rows, strict=True):
            hourly = row["hourly"]
            times = hourly["time"]
            if start not in times or times[-1] < start + (hours - 1) * 3600:
                raise Unavailable(
                    "The forecast does not cover this trip. Try an earlier departure."
                )
            i = times.index(start)
            values = []
            for k in range(i, i + hours):
                wind, rain, showers, snow = [
                    hourly[key][k]
                    for key in ("wind_speed_10m", "rain", "showers", "snowfall")
                ]
                if None in (wind, rain, showers, snow):
                    raise Unavailable(
                        "Forecast data is incomplete. Try another departure."
                    )
                # Rounding removes float noise at the exact risk limits.
                rain = round((rain + showers) / 25.4, 4)
                values.append([wind, rain, round(snow / 2.54, 4)])
            result[pos] = values
            cache.set(f"weather:{start}:{pos}".replace(" ", ""), values, 3600)
    return result
