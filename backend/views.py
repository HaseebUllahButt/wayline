import json
import math
import time

from django.http import JsonResponse
from django.urls import path
from django.views.decorators.http import require_http_methods
from services import Unavailable, corridor, forecasts, locate, routes, sample_tracks
from trips import checkpoints, recommend, summarize


def plan(data, sample=False):
    start = int(time.time()) // 3600 * 3600
    for field in ("load", "interval", "departure"):
        if type(data.get(field)) is not int:
            raise ValueError(
                "Enter whole pounds, a checkpoint interval and a departure time."
            )
    load, interval, departure = data["load"], data["interval"], data["departure"]
    if not 0 <= load <= 1000000 or interval not in (10, 25, 50):
        raise ValueError("Check your load and sampling distance.")
    if not start <= departure <= start + 7 * 86400:
        raise ValueError(
            "Choose a departure from this hour through the next seven days."
        )
    if sample:
        origin, destination = "Chicago, IL", "Detroit, MI"
        paths = sample_tracks()
    else:
        for key in ("origin", "destination"):
            if (
                not isinstance(data.get(key), str)
                or not 1 <= len(data[key].strip()) <= 100
            ):
                raise ValueError("Enter an origin and a destination.")
        origin, a = locate(data["origin"].strip())
        destination, b = locate(data["destination"].strip())
        paths = routes(a, b)
    groups = [checkpoints(track, departure, interval) for _, track in paths]
    hours = max(49, 1 + math.ceil((max(g[-1]["eta"] for g in groups) - start) / 3600))
    if hours > 380:
        raise ValueError("The journey extends beyond the forecast window.")
    weather = forecasts(corridor(groups), start, hours, sample)
    results = [
        summarize(name, track, group, weather, start, load)
        for (name, track), group in zip(paths, groups)
    ]
    field = [
        {
            "pos": pos,
            "hourly": [
                [round(w, 1), round(r, 4), round(s, 4)] for w, r, s in values[:49]
            ],
        }
        for pos, values in weather.items()
    ]
    return dict(
        sample=sample,
        origin=origin,
        destination=destination,
        start=start,
        load=load,
        interval=interval,
        departure=departure,
        routes=results,
        best=recommend(results),
        field=field,
    )


@require_http_methods(["GET", "POST"])
def trip(request):
    try:
        if request.method == "GET":
            data = dict(
                load=35000, interval=25, departure=(int(time.time()) // 3600 + 1) * 3600
            )
            return JsonResponse(plan(data, True))
        if request.content_type != "application/json":
            return JsonResponse({"error": "Expected JSON."}, status=415)
        data = json.loads(request.body)
        if not isinstance(data, dict):
            raise ValueError("Enter trip details.")
        return JsonResponse(plan(data))
    except Unavailable as e:
        return JsonResponse({"error": str(e)}, status=503)
    except ValueError as e:
        return JsonResponse({"error": str(e)}, status=400)
    except (KeyError, TypeError, IndexError):
        return JsonResponse(
            {"error": "A provider sent incomplete data. Try again."}, status=502
        )


urlpatterns = [path("api/trip", trip)]
