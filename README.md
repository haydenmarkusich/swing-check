# Swing Check

Checks a golf swing from a video. It tracks the body, finds setup, top, impact and finish, and measures tempo plus four more things from the front, or four from the side. You choose the club, which sets the range for stance width and gives the head a little more room with a driver:

| | What it measures | Good |
|---|---|---|
| Tempo | Backswing time compared with downswing time | 2.5 to 4.5 |
| Stance width | Distance between the ankles compared with the shoulders | depends on the club |
| Head movement | Furthest the head drifts sideways before impact | under 20% of shoulder width |
| Sway | How far the hips slide away from the target in the backswing | under 15% of shoulder width |
| Lead arm | Elbow angle when the arm is level with the ground | 145° or more |
| Body tilt (side) | How far the upper body tilts forward at setup | 24° to 45° |
| Knee bend (side) | Knee angle at setup, 180° is straight | 140° to 168° |
| Posture lost (side) | Tilt lost between setup and impact | up to 6° |
| Hips toward the ball (side) | How far the hips move at the ball by impact, compared with upper body length | up to 12% |

The ranges are starting points based on common coaching advice. They are all in `RANGES` and `CLUBS` at the top of `js/swing.js`.

**Try it:** [haydenmarkusich.github.io/swing-check](https://haydenmarkusich.github.io/swing-check/). Tap the front or side view example to watch it check a swing.

## Lines only, and comparing swings

After a check, "Lines only" hides the video and shows the body lines on black. "Compare with" puts another swing's lines behind yours: one of your past swings, or a real LPGA pro's. They're fitted to your body size and feet position, mirrored if you're left-handed, and timed to your setup, top, impact and finish. Each result then also shows the other swing's number. The pro has iron and driver swings from the front and side.

Progress has "Compare two swings", which plays any two saved swings together without needing the videos.

To add a pro swing, open `/tests/make-pro.html`, pick a video, and paste the line it makes into `js/pro-data.js`. Only use videos whose license allows it, and slow motion works best: at normal speed the hands blur and can't be followed well enough to be a guide.

Height isn't asked for because it wouldn't change anything: every number is an angle, a ratio, or a share of the golfer's own body.

## Live recording

Tap Record live and lean the phone where it can see you from the front. It says when you're in frame, beeps when it's ready, stops by itself after a full swing, and plays the swing back in slow motion with the results. "Stop and check" ends it by hand. Tempo from a live recording is rougher than from an uploaded slow-motion video.

## Run it on a computer

Double-click `start.command`, or run `python3 -m http.server` here and open the address it prints. Opening `index.html` directly doesn't work, because browsers block parts of the app when it isn't served.

## Filming

From the front, face the golfer's chest. From the side, stand behind the hands and look toward the target. The app works out which view it is. Keep the phone still and the whole body in view, and use slow motion if possible.

## Progress

Every swing you check is added to Progress, with a chart for each measurement. The numbers and body lines are kept in the browser's local storage, and no video. The newest 300 swings keep their lines (about 4 KB each). Swings checked before lines were saved only have numbers. Checking the same video again adds the lines. "Save a backup" writes them to a file, and "Load a backup" adds them on another device.

## Privacy

Everything runs in the browser and no video is uploaded. The MediaPipe library sends usage statistics to Google by default. The `Content-Security-Policy` line in `index.html` blocks that, so keep it.

## Files

- `js/swing.js`: finds the swing and measures it. No browser code.
- `js/pose.js`: reads the video and tracks the body
- `js/live.js`: records from the camera and notices when a swing has finished
- `js/steady.js`: takes the twitching out of the drawn lines. Measurements use the original readings
- `js/draw.js`: draws the body lines and head rings
- `js/advice.js`: the words and drills for each result
- `js/history.js`: saves past results in the browser and works out trends
- `js/progress.js`: the progress charts and table
- `js/lines.js`: turns a swing into lines that can be kept, and fits them over another swing
- `js/compare.js`: the two-swing viewer in Progress
- `js/pro-data.js`: the pro's body points. from the same video as the examples (CC0)
- `js/app.js`: the screens
- `example/`: the example swing and angle photos, by Hut2026 on [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Suvichaya_Vinijchaitham_Golf_Swing_Slow_Mo_2026.webm), public domain (CC0)
- `tests/`: open `/tests/` in the browser to run them
- `vendor/mediapipe/`: Google's MediaPipe pose tracker 1.5.0 (Apache 2.0)

## Known limits

- The club and ball aren't tracked, so the app can't tell which club you're using. You choose it.
- The pro comparison is only as good as the camera angle. Filming from a slightly different spot shifts the lines.
- It's made for full swings, not putts, chips or pitches.
- At the top of the swing the lead shoulder turns under the chin, so the arms are partly guessed there. That's why the lead arm is measured earlier.
- Slow-motion clips need to be slowed for the whole swing. If the speed changes partway through, tempo will be wrong.

## Next

Club and swing path from the side, which needs a model trained to see the club.
