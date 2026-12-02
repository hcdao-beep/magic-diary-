# magic diary — phone app

The phone app version of **magic diary**, a diary clock for keeping little moments.

## Put it on GitHub Pages

1. On github.com, click **+ → New repository**. Name it (for example `magic-diary-app`), set it to **Public**, and create it.
2. On the new repo page, click **uploading an existing file**.
3. Unzip `magic-diary-app.zip` and drag **everything inside the folder** (`index.html`, `README.md`, `manifest.webmanifest`, `apple-touch-icon.png` and the `app` folder) into the upload area. `index.html` must sit at the top level, not inside another folder.
4. Click **Commit changes**.
5. Go to **Settings → Pages**. Under *Build and deployment*, set **Source** to *Deploy from a branch*, choose **main** and **/ (root)**, then **Save**.
6. Wait a minute or two and refresh: the site appears at
   `https://<your-username>.github.io/<repo-name>/`

## What's inside

- `index.html` — the page shell
- `app/screens.js` — all 12 screens of the app (clock, friends feed, new moment, my page, my day, photo album, stickers, capsules, chat, mail, archive, profile)
- `app/runtime.js` — the small engine that draws the screens and handles the tab bar and links
- Your diary, stickers, capsules and theme are saved in the browser, so they stay on that device.

## On a phone

Open the link in Safari, tap **Share → Add to Home Screen**, and magic diary opens full screen like a real app. On a computer it shows at iPhone size in the middle of the page.
