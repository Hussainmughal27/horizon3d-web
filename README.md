# Horizon 3D

Premium website studio landing page with a WebGL black-hole hero (scroll dive),
Silver / Orange theme switch, USD pricing packages and an inquiry form.

Plain HTML, CSS and JavaScript. No build step, no frameworks.

## Run locally
Open `index.html` in a browser, or serve the folder:

    python3 -m http.server 8000

## Deploy (GitHub Pages)
Repo Settings -> Pages -> Source: "Deploy from a branch" -> Branch: `main` / root.

## Pricing
Prices are stored in PKR in `app.js` (`PLANS`) and converted to USD with `PKR_PER_USD`.
Update that rate when needed.
