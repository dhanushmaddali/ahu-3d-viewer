# AHU • Smart Digital Twin (3D)

A standalone 3D view of the air handling units. It runs in **Demo** mode on its own,
or connects to the AHU backend in **Live** mode.

## Run it
From this folder:

```bash
python -m http.server 8080
```

Open http://127.0.0.1:8080 in a browser. Demo mode works straight away.

## Live data (optional)
1. Start the backend with this page's address allowed:
   ```bat
   set IBMS_CORS_ORIGINS=http://127.0.0.1:8080
   set IBMS_API_KEY=change-me
   uvicorn server:app --host 127.0.0.1 --port 8000
   ```
2. Click **Connect**, choose **Live**, enter `http://127.0.0.1:8000` and the API key, then **Test** and **Save**.

## Controls
- **Drag** to rotate, **scroll** to zoom, **tap a unit** to fly to it and see its readings.
- **Floor**: both floors, 12F only, or 11F only.
- **Labels**, **Auto-rotate**, **Reset view**.
- The badge at the top shows **DEMO**, **LIVE** or **OFFLINE**.

## Animations
- Intro fly-in with the logo, and the floors rise into place one by one.
- Units pop in in sequence, and switching floors scales them in or out.
- Fans spin faster as airflow increases. Supply air (blue) leaves each fan, and return air (purple) comes back.
- Alarm units pulse red with an expanding halo. The status bar and panel values flash when they change.
- Tapping a unit glides the camera to it, and a teal ring marks the selection.

Animations are switched off automatically if the device has reduced-motion turned on.

## Files
| File | Purpose |
|---|---|
| `index.html` | Layout, status bar, legend, panel, settings |
| `styles.css` | Day theme, glass panels, keyframe animations |
| `app.js` | 3D scene, animation engine, demo and live data sources |

Three.js is loaded from jsDelivr, so the browser needs internet access.
