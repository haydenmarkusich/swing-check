# Swing Check

Checks a golf swing from a video. It tracks the body, finds setup, top, impact and finish, and measures five things. You choose the club, which sets the range for stance width and gives the head a little more room with a driver:

| | What it measures | Good |
|---|---|---|
| Tempo | Backswing time compared with downswing time | 2.5 to 4.5 |
| Stance width | Distance between the ankles compared with the shoulders | depends on the club |
| Head movement | Furthest the head drifts sideways before impact | under 20% of shoulder width |
| Sway | How far the hips slide away from the target in the backswing | under 15% of shoulder width |
| Lead arm | Elbow angle when the arm is level with the ground | 145° or more |

The ranges are starting points based on common coaching advice. They are all in `RANGES` and `CLUBS` at the top of `js/swing.js`.

**Try it:** [haydenmarkusich.github.io/swing-check](https://haydenmarkusich.github.io/swing-check/). Tap "See an example" to watch it check a swing.

## Live recording

Tap Record live and lean the phone where it can see you from the front. It says when you're in frame, beeps when it's ready, stops by itself after a full swing, and plays the swing back in slow motion with the results. "Stop and check" ends it by hand. Tempo from a live recording is rougher than from an uploaded slow-motion video.

## Run it on a computer

Double-click `start.command`, or run `python3 -m http.server` here and open the address it prints. Opening `index.html` directly doesn't work, because browsers block parts of the app when it isn't served.

## Filming

Film facing the golfer's chest, phone still, whole body in view, in slow motion if possible. Tempo also works from the side, less exactly. The rest need the front view.

## Privacy

Everything runs in the browser and no video is uploaded. The MediaPipe library sends usage statistics to Google by default. The `Content-Security-Policy` line in `index.html` blocks that, so keep it.

## Files

- `js/swing.js`: finds the swing and measures it. No browser code.
- `js/pose.js`: reads the video and tracks the body
- `js/live.js`: records from the camera and notices when a swing has finished
- `js/draw.js`: draws the body lines and head rings
- `js/advice.js`: the words and drills for each result
- `js/app.js`: the screens
- `example/`: the example swing and angle photos, by Hut2026 on [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Suvichaya_Vinijchaitham_Golf_Swing_Slow_Mo_2026.webm), public domain (CC0)
- `tests/`: open `/tests/` in the browser to run them
- `vendor/mediapipe/`: Google's MediaPipe pose tracker 1.5.0 (Apache 2.0)

## Known limits

- The club and ball aren't tracked, so the app can't tell which club you're using. You choose it.
- It's made for full swings, not putts, chips or pitches.
- At the top of the swing the lead shoulder turns under the chin, so the arms can be drawn wrong there. That's why the lead arm is measured earlier.
- Slow-motion clips need to be slowed for the whole swing. If the speed changes partway through, tempo will be wrong.

## Next

Side-on (down-the-line) measurements and progress over time.
