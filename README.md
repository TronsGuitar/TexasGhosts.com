# Texas Ghosts

[Explore the live map on GitHub Pages](https://tronsguitar.github.io/TexasGhosts.com/)

Search by place or county and toggle the history and story layers. **Explore History Near Me** requests a single browser position and sorts matches by straight-line distance within 5, 10, 25 or 50 miles. **Search from map center** works without location permission. Reset clears the search and location.

## Sources and scope

The [Texas Historical Commission GIS service](https://gis.thc.texas.gov/arcgis/rest/services/Historical/FeatureServer) supplies historical markers (2), National Register properties (3), cemeteries (5) and county boundaries (7). Atlas links use the source identifier where available.

- The importer reads every page and verifies source counts and unique object IDs. Marker geometry takes precedence over empty coordinate columns. County polygons resolve missing or misleading marker codes.
- Historic houses use English name patterns and exclusions. Some are former home sites. The selection is approximate and incomplete. A house marker appears under either relevant filter, once in the combined results. Separate listings and markers for one place remain separate records.
- House coordinates use two decimal places. The importer skips restricted National Register addresses and publishes no address field. Cemetery coordinates represent bounding box centers. Confirm access before visiting.
- Riley Pioneer Cemetery, Terlingua Ghost Town and Donkey Lady Bridge are local entries. GitHub issues are public. Share only public locations. A maintainer reviews stories before applying the approved-pin label.
- The browser computes distances locally. OpenStreetMap receives tile requests for the displayed area. The site does not persist device coordinates.

## Maintenance

Run **Sync Texas history data** from Actions on main to rebuild the snapshot and dispatch Pages after a change. No recurring service is required. The manifest indexes JSON rows in data/history with fields [kind, Atlas number, name, latitude, longitude, county]. Kinds 0 through 3 mean ordinary marker, National Register house, cemetery, and house marker.

For local development run the following commands from the repository root with Python 3, curl and Node installed. Skip the first command to use the checked-in snapshot.

```sh
python scripts/fetch_thc_data.py
python scripts/check_history.py
node --check app.js
python -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/ and test both permission outcomes. Simulate Plano at 33.0198, -96.6989 and verify increasing radius counts, ascending distances, house warnings, layer filters, reset, and Atlas links.
