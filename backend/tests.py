from unittest.mock import patch

from django.test import SimpleTestCase
from services import forecasts
from trips import MILE, checkpoints, forecast_at, recommend, risk, summarize


class TripTests(SimpleTestCase):
    def test_wind_and_load_cutoffs(self):
        for wind, load, expected in [
            (24.99, 50000, 0),
            (25, 50000, 1),
            (34.9, 50000, 1),
            (35, 40000, 2),
            (35, 40001, 3),
            (44.99, 40001, 3),
            (45, 30000, 3),
            (45, 30001, 4),
            (55, 0, 4),
        ]:
            with self.subTest(wind=wind, load=load):
                self.assertEqual(risk(wind, 0, 0, load), expected)

    def test_precipitation_boundaries(self):
        for rain, snow, expected in [
            (0.099, 0.499, 0),
            (0.10, 0.5, 1),
            (0.25, 1, 2),
            (0.5, 2, 3),
            (1, 3, 3),
            (1.001, 3.001, 4),
        ]:
            self.assertEqual(risk(0, rain, 0, 0), expected)
            self.assertEqual(risk(0, 0, snow, 0), expected)
        self.assertEqual(risk(35, 0.9, 1, 30000), 3)

    def test_interpolation_and_endpoint_mileage(self):
        track = [[0, 0, 0, 0], [1, 0, 10 * MILE, 600], [1, 1, 15 * MILE, 1800]]
        points = checkpoints(track, 0, 10)
        self.assertEqual([p["eta"] for p in points], [0, 600, 1800, 2400])
        self.assertEqual(points[2]["pos"], [1, 0.66667])
        readings = {
            tuple(p["pos"]): [[wind, 0, 0]] * 2
            for p, wind in zip(points, [0, 25, 35, 55])
        }
        result = summarize("Route", track, points, readings, 0, 0)
        for miles, expected in zip(result["miles"], [5, 10, 7.5, 0, 2.5]):
            self.assertAlmostEqual(miles, expected)
        self.assertIsNone(recommend([result]))

    def test_ranking_in_priority_order(self):
        def route(severe, high, avg, duration, peak=3):
            return dict(
                miles=[0, 0, high, severe, 0], peak=peak, average=avg, duration=duration
            )

        routes = [
            route(0, 0, 0, 1, 4),
            route(1, 0, 0.1, 5),
            route(0, 5, 0.2, 10),
            route(0, 2, 0.9, 15),
            route(0, 2, 0.5, 30),
            route(0, 2, 0.5, 20),
        ]
        for size in range(2, 7):
            self.assertEqual(recommend(routes[:size]), size - 1)

    @patch("services.fetch")
    def test_hourly_units_and_time_selection(self, fetch):
        fetch.return_value = {
            "hourly": {
                "time": [-3600, 0, 3600],
                "wind_speed_10m": [0, 10, 30],
                "rain": [0, 0, 20],
                "showers": [0, 0, 5.4],
                "snowfall": [0, 0, 2.54],
            }
        }
        hours = forecasts([(1, 2)], 0, 2, False)[(1, 2)]
        self.assertEqual(forecast_at(hours, 0), [10, 0, 0])
        self.assertEqual(forecast_at(hours, 0.5), [20, 1, 1])

    def test_sample_and_invalid_submission(self):
        trip = self.client.get("/api/trip").json()
        self.assertTrue(trip["sample"])
        self.assertEqual(len(trip["routes"]), 3)
        self.assertEqual(len(trip["field"][0]["hourly"]), 49)
        for route in trip["routes"]:
            self.assertAlmostEqual(sum(route["miles"]), route["distance"])
            self.assertEqual(
                route["points"][-1]["eta"], trip["departure"] + route["duration"]
            )
        bad = self.client.post(
            "/api/trip",
            {"interval": 25, "load": -1, "departure": trip["departure"]},
            content_type="application/json",
        )
        self.assertEqual(bad.status_code, 400)
