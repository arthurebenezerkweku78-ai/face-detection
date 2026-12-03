# Facial Identification Web App (no-build, Vercel)

A **static** web app (plain HTML/CSS/JS) plus **one Vercel serverless function**.
No Node.js, no `npm install`, no `node_modules` are needed on your machine — Vercel
builds and serves everything in the cloud.

Users can **upload an image** or use their **webcam** to run your Ultralytics
facial-identification model. The API key stays on the server (in the function) and is
never exposed to the browser.

## Files

```
index.html          # UI (upload + webcam)
styles.css          # styling
app.js              # client logic: capture, upload, draw boxes
api/predict.js      # serverless function: proxies to Ultralytics (keeps key secret)
vercel.json         # function config
.env.example        # template for credentials
```

## How it works

1. Browser sends the raw image bytes to `POST /api/predict?conf=...`.
2. `api/predict.js` wraps the bytes in `multipart/form-data` and calls your
   Ultralytics endpoint with `Authorization: Bearer <key>`.
3. The function normalizes the boxes (0–1) and returns JSON.
4. The browser draws the boxes and lists detections.

## Deploy

### 1. Put the files on GitHub
Easiest (no git install needed):
1. Create a new empty repo on https://github.com/new (e.g. `facial-id-webapp`).
2. On the repo page choose **Add file > Upload files**, drag in all files from this
   folder (index.html, styles.css, app.js, api/, vercel.json, .env.example,
   .gitignore, README.md), then **Commit**.
   - Do **not** upload `.env.local`.

Or with git (if installed):
```bash
git init
git add .
git commit -m "Initial facial identification web app"
git branch -M main
git remote add origin https://github.com/<you>/facial-id-webapp.git
git push -u origin main
```

### 2. Import to Vercel
1. Go to https://vercel.com/new and import the GitHub repo.
2. Framework preset: **Other** (Vercel auto-detects the static files + `api/` function).
3. No build command / no output directory needed.
4. Add Environment Variables (Project > Settings > Environment Variables):
   - `ULTRALYTICS_ENDPOINT_URL`
   - `ULTRALYTICS_API_KEY`
   - (optional) `ULTRALYTICS_CONF`, `ULTRALYTICS_IOU`, `ULTRALYTICS_IMGSZ`
5. Click **Deploy**.

### 3. Verify
Open the deployed `https://<project>.vercel.app` URL, upload a photo or start the
webcam, and confirm boxes + labels appear. Webcam works because Vercel serves HTTPS.

## Local testing (optional)
With the Vercel CLI installed: copy `.env.example` to `.env.local`, fill it in, then
run `vercel dev` and open the printed localhost URL.

## Notes
- Endpoint URL must include the `/predict` path.
- API key format: `ul_` followed by 40 hex characters.
- If you get `401`, the key is wrong/expired or belongs to a different workspace than
  the deployment.