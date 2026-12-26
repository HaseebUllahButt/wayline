# Wayline

Compare up to three driving routes by weather exposure, load and journey time. This is a planning prototype. OSRM uses a car profile. Check truck restrictions, road closures and official weather warnings separately.

## Run locally

Use Python 3.12 and Node 22.12 or newer. Run the API from the repository root.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python backend/manage.py runserver 127.0.0.1:8175
```

Run the frontend in another terminal.

```sh
cd frontend
npm ci
npm run dev -- --port 5175
```

Open http://localhost:5175. The first view uses three saved OSRM routes with simulated weather. Select **Get live forecast** to check the same trip with current forecasts.

Select **Edit trip** to change the trip details. Select **Compare routes** to run a live search. Select **Use the sample trip** to restore the example.

Try a city and state like Chicago, IL or coordinates like 41.8781, -87.6298. Check the resolved locations before using the results. The first matching place wins when several have the same name.

## Read the application

1. Start in [main.tsx](frontend/src/main.tsx). The form converts device time to Unix seconds. Vite forwards requests under `/api` to Django.
2. Follow [views.py](backend/views.py) from `trip` to `plan`. GET returns the sample. POST accepts JSON with origin, destination, departure, load in pounds and interval in miles. Departure can range from the current hour to seven days ahead.
3. Read [services.py](backend/services.py). Open-Meteo resolves places. OSRM supplies road coordinates, distances and durations. If direct alternatives fall short, the planner tries intermediate points on either side of the route. It skips paths that share at least 93% of the smaller set of rounded coordinate cells. These detours can include local roads or backtracking. The planner shows fewer routes when it cannot find three.
4. Follow [trips.py](backend/trips.py). The planner scales segment times to the route total to account for turn delays. It locates checkpoints by cumulative road distance and estimates elapsed time within each segment. It includes both endpoints and the final partial interval.
5. Open-Meteo supplies hourly wind, rain, showers and snow in batches of up to 40 locations. Wind uses mph. The planner interpolates wind at arrival and uses precipitation for the hour ending at or after arrival. It combines rain and showers in millimeters and converts snowfall from centimeters. Missing forecasts stop the comparison. Weather stays in process memory for 15 minutes and directions for one hour.
6. Inspect [TripMap.tsx](frontend/src/TripMap.tsx) and [field.ts](frontend/src/field.ts). Leaflet draws routes and checkpoints. The canvas blends nearby samples by distance, including samples beside the roads. Playback uses 49 hourly frames from the current hour through hour 48. During the trip, the truck marker shows the estimated position at the selected hour. Changing the frame leaves arrival risk unchanged. The heatmap estimates conditions between observations.
7. Select a route to highlight it. Select the checkpoint count on that route to see the arrival forecast and exposure summary. Compare the colored strip against the table. The route strip follows road distance from origin to destination.

## Decision rules

Risk takes the highest level across wind, rain and snow. The risk guide shows the exact bands. Shared precipitation boundaries use the higher band. Exactly 1 in/hr of rain and 3 in/hr of snow remain severe. Wind speeds use continuous ranges. Load comparisons use strict greater-than thresholds.

Each checkpoint represents half the distance to each neighbor. This gives short final segments their correct weight. Scores run from 0 for low to 4 for no travel. The planner excludes any route with a no-travel checkpoint. It compares severe miles, high miles, distance-weighted average risk and travel time in that order. If every route is blocked, none wins.

## Checks

```sh
.venv/bin/python backend/manage.py test backend
cd frontend
npm run build
```

Tests use sample data and mocked forecasts. Check live service availability separately. The public services can throttle requests. The planner limits each route to 4,500 miles. Trips must fit the available forecast window.

## Data and hosting

- [Open-Meteo forecast](https://open-meteo.com/en/docs) and [geocoding](https://open-meteo.com/en/docs/geocoding-api) with place data from GeoNames.
- [OSRM](https://project-osrm.org/docs/v5.24.0/api/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The sample stores simplified roads via Kalamazoo, South Bend and Fort Wayne. Map tiles follow the [OpenStreetMap usage policy](https://operations.osmfoundation.org/policies/tiles/).
- Live searches send place names or coordinates to external providers. No account, database or provider key is required for the local demo.
- For hosting, serve the frontend build and proxy `/api` to a production Django server under the same origin. Set `DJANGO_SECRET_KEY` and `DJANGO_ALLOWED_HOSTS`. Configure `ROUTER_URL` for a dedicated OSRM instance. Check provider terms and add request limits before public use.
