# Wayline

Wayline helps a truck driver choose between three routes. It checks the weather at each part of the road for the time the truck will be there, applies the load limits, and recommends one route.

**Live app:** https://wayline-tau.vercel.app

It opens with a sample trip that uses real roads and made-up weather. Select **Get live forecast** or **Edit trip** to use real forecasts.

## Run it

You need Python 3.12 and Node 22.12 or newer. No API keys are needed.

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cd frontend && npm ci && npm run build && cd ..
.venv/bin/python backend/manage.py runserver 127.0.0.1:8175
```

Open http://127.0.0.1:8175. Django serves both the API and the built frontend.

To work on the frontend, keep Django running and start `npm run dev` in `frontend`.

Run the tests with `.venv/bin/python backend/manage.py test backend`. They do not use the network.

## How it works

**Routes.** The backend asks OSRM for routes between the two places. If it gets fewer than three different routes, it asks again through a point on one side of the trip, then the other side. It skips a route when 93% of the shorter one is the same road. If a route goes to that extra point and comes back on the same road, that part is cut out.

**Weather timing.** Checkpoints are placed every 10, 25 or 50 road miles, plus the destination. OSRM gives the driving time for each small piece of road, so each checkpoint gets its own arrival time. The app then reads the hourly forecast at that place and time. Wind is estimated between the two nearest hours. Rain and snow use the hourly total that covers the arrival time.

**Risk.** Each checkpoint takes the worst level from wind, rain and snow.

| Level | Wind (mph) | Rain (in/hr) | Snow (in/hr) |
| --- | --- | --- | --- |
| Low | under 25 | under 0.10 | under 0.5 |
| Moderate | 25 to under 35 | 0.10 to under 0.25 | 0.5 to under 1 |
| High | 35 to under 45 | 0.25 to under 0.50 | 1 to under 2 |
| Severe | 45 to under 55 | 0.50 to 1.00 | 2 to 3 |
| No travel | 55 or more | over 1.00 | over 3 |

Load rules: wind of 45 mph or more with a load over 30,000 lb is No travel. Wind of 35 to under 45 mph with a load over 40,000 lb is Severe.

**Recommendation.** A route with any No travel checkpoint cannot win. The others are compared by fewest Severe miles, then fewest High miles, then lowest average risk (0 to 4, weighted by miles), then shortest time. If all three routes are blocked, the app says so and recommends none. Each checkpoint counts for the road halfway to the checkpoints next to it.

**Heatmap.** The app also gets forecasts at points about 22 miles to each side of the routes. The browser blends these points into a map layer for wind, rain or snow. The slider covers now to 48 hours ahead. The truck icon shows where the truck would be at that hour.

## Where to look in the code

- `backend/trips.py`: checkpoints, risk rules, route summary and recommendation.
- `backend/services.py`: place search, routes and forecasts.
- `backend/views.py`: checks the input and builds the answer for `/api/trip`.
- `frontend/src/TripMap.tsx` and `field.ts`: the map and the heatmap.
- `frontend/src/main.tsx`: the form, route list and details.

## APIs

- [OSRM](https://project-osrm.org/) public server for routes.
- [Open-Meteo](https://open-meteo.com/) for forecasts and place search.
- [OpenStreetMap](https://www.openstreetmap.org/copyright) for map tiles and road data.

## Assumptions

- The task lists 0.25 in both the Moderate and High rain bands. A shared limit goes to the higher level, except 1.00 in/hr of rain and 3 in/hr of snow, which stay Severe because No travel is "more than".
- Wind bands have no gaps, so 34.5 mph is Moderate.
- Times are shown in the time zone of your device.
- Departure can be from this hour to seven days ahead.

## Known limits

- OSRM uses car driving times. It does not know truck height or weight limits, rest breaks or live traffic. Real truck trips will take longer.
- The slider always starts at the current hour. If the truck leaves more than 48 hours from now, the truck icon does not appear, but the risk still uses the forecast for the arrival times.
- For some places the app can find fewer than three different routes. It then shows the ones it found.
- The free forecast service allows about 600 places a minute. A trip across the whole country at 10 miles needs about 900, so it can take over a minute. Roads are kept in memory for a day and forecasts for up to an hour, so the same trip is fast the second time.
- Place search needs a city or coordinates. It does not know street addresses.

## Hosting

Vercel serves the React build and runs Django for `/api/trip`. Each running instance has its own forecast cache and routing request limit.

For a Linux server, set these environment variables and start Gunicorn from the project folder.

```sh
DJANGO_SECRET_KEY=...            # any long random text
DJANGO_ALLOWED_HOSTS=example.com # host names, separated by commas
ROUTER_URL=...                   # optional, your own OSRM server
```

```sh
cd backend
DJANGO_SETTINGS_MODULE=settings ../.venv/bin/gunicorn "django.core.wsgi:get_wsgi_application()" \
  --bind 127.0.0.1:8175 --workers 1 --threads 12 --timeout 120 --graceful-timeout 5
```

Use one worker. The saved forecasts and the limit of one route request a second live in its memory.
