# Orbit capture job

Run by the "Update from Orbit" button in the private catalogue page. Needs `ORBIT_EMAIL` and
`ORBIT_PASSWORD` in the `unifyapps-use-case-dashboard` environment (use a view-only Orbit account).

For each use case marked for capture it signs in, opens the demo's main page, saves a screenshot
and the visible text, uploads the screenshot to the catalogue and flags the use case so the page's
agents rewrite the profile from what the demo really shows.
