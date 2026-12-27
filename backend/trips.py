"""All distances in the response are miles. Times are Unix seconds in UTC."""

from bisect import bisect_left, bisect_right
from itertools import accumulate
from math import ceil

MILE = 1609.344
LOW, MODERATE, HIGH, SEVERE, STOP = range(5)


def risk(wind, rain, snow, load):
    wind_level = bisect_right([25, 35, 45, 55], wind)
    if wind >= 45 and load > 30000:
        wind_level = STOP
    elif wind >= 35 and load > 40000:
        wind_level = max(wind_level, SEVERE)
    # Shared precipitation boundaries belong to the higher band.
    rain_level = STOP if rain > 1 else bisect_right([0.1, 0.25, 0.5], rain)
    snow_level = STOP if snow > 3 else bisect_right([0.5, 1, 2], snow)
    return max(wind_level, rain_level, snow_level)


def checkpoints(track, departure, interval):
    # Track rows contain longitude, latitude, meters and seconds since the last vertex.
    distances = list(accumulate(p[2] for p in track))
    times = list(accumulate(p[3] for p in track))
    end = distances[-1]
    if end < 100:
        raise ValueError("Choose two places farther apart.")
    if end / MILE > 4500:
        raise ValueError("Split trips over 4,500 miles into shorter legs.")
    points = []
    for n in range(ceil(end / (interval * MILE)) + 1):
        target = min(n * interval * MILE, end)
        i = max(1, bisect_left(distances, target))
        fraction = (target - distances[i - 1]) / (distances[i] - distances[i - 1] or 1)
        x, y = track[i - 1][:2]
        lon, lat, _, seconds = track[i]
        points.append(
            {
                "pos": [
                    round(x + fraction * (lon - x), 5),
                    round(y + fraction * (lat - y), 5),
                ],
                "mile": target / MILE,
                "eta": departure + round(times[i - 1] + fraction * seconds),
            }
        )
    return points


def forecast_at(hours, elapsed):
    # Hourly precipitation covers the preceding hour. Wind is instantaneous.
    i = max(0, ceil(elapsed))
    wind, rain, snow = hours[i]
    if i and elapsed < i:
        wind += (hours[i - 1][0] - wind) * (i - elapsed)
    # Judge the same wind value that the app shows.
    return [round(wind, 1), rain, snow]


def summarize(name, track, points, forecasts, start, load):
    miles = [0.0] * 5
    for i, p in enumerate(points):
        weather = forecast_at(forecasts[tuple(p["pos"])], (p["eta"] - start) / 3600)
        p.update(weather=weather, risk=risk(*weather, load))
        # Assign each mile to the nearest checkpoint along the road.
        before = points[max(i - 1, 0)]["mile"]
        after = points[min(i + 1, len(points) - 1)]["mile"]
        miles[p["risk"]] += (after - before) / 2
    distance = points[-1]["mile"]
    # Rounding lets routes with equal exposure tie, so the next rule can decide.
    miles = [round(m, 3) for m in miles]
    return dict(
        name=name,
        line=[p[:2] for p in track],
        points=points,
        miles=miles,
        duration=points[-1]["eta"] - points[0]["eta"],
        distance=distance,
        average=round(sum(i * m for i, m in enumerate(miles)) / distance, 4),
        peak=max(p["risk"] for p in points),
    )


def recommend(routes):
    eligible = [i for i, r in enumerate(routes) if r["peak"] < STOP]

    def score(i):
        r = routes[i]
        return (r["miles"][SEVERE], r["miles"][HIGH], r["average"], r["duration"])

    return min(eligible, key=score, default=None)
