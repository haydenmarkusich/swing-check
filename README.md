# Swing Check

Checks a golf swing from a video. It tracks the body, finds setup, top, impact and finish, and measures tempo plus six more things from the front or the side. In slow motion from the side, it follows the club too. You choose the club, which sets the range for stance width and gives the head a little more room with a driver:

| | What it measures | Good |
|---|---|---|
| Tempo | Backswing time compared with downswing time | 2.5 to 4.5 |
| Stance width | Distance between the ankles compared with the shoulders | depends on the club |
| Head movement | Furthest the head drifts sideways before impact | under 20% of shoulder width |
| Sway | How far the hips slide away from the target in the backswing | under 15% of shoulder width |
| Weight shift | How far the hips have moved toward the target by impact, and whether the head went with them | 14% to 50% of shoulder width |
| Lead arm | Elbow angle when the arm is level with the ground | 145° or more |
| Hand path (side) | How far outside the line of the backswing the hands come down, compared with upper body length | 33% inside to 20% outside |
| Body tilt (side) | How far the upper body tilts forward at setup | 24° to 45° |
| Knee bend (side) | Knee angle at setup, 180° is straight | 140° to 168° |
| Posture lost (side) | Tilt lost between setup and impact | up to 6° |
| Hips toward the ball (side) | How far the hips move at the ball by impact, compared with upper body length | up to 12% |
| Club line (side, slow motion) | Where the club points on the way down, compared with a line from the hands to the ball | within 15° |
| Finish balance | How much the back foot or hips move in the second after the finish, compared with upper body length | up to 15% |

The ranges are starting points based on common coaching advice. They are all in `RANGES` and `CLUBS` at the top of `js/swing.js`.

**Try it:** [haydenmarkusich.github.io/swing-check](https://haydenmarkusich.github.io/swing-check/). Tap an example to watch it check a pro. It has three screens: Check, Practice and Progress.

## How sure a number is

Each number is shown as a range, such as 32–44% outside. That's about how much it moves when the same swing is read again or filmed with fewer pictures, so the range is wider at normal speed (`OFF_BY` in `js/advice.js`). The range covers the reading, not a camera in the wrong place. A backswing that starts very slowly is hard to time, so a tempo over 4.5 gets extra room on the low side.

## Several swings together

With 3 or more swings from the same side with the same club, "Work on this first" goes by the middle numbers of the newest 5 from the last 30 days, so one odd swing or rough reading doesn't decide it. Until then it goes by the one swing, and says so.

## Over the top

From the side, the app draws where the hands go back (green) and come down (pink). In an over-the-top swing, the hands go out toward the ball as the downswing starts, so the pink line is on the ball side of the green one. Only the first part of the downswing counts, from 90% of the way up down to 55%, because near the ball everyone's hands are farther out than they were going back. The LPGA pro in the examples is on the line with an iron and about 11% inside it with a driver.

This is a clue from the hands and not a measurement of the club's path. The good range comes from the famous golfers in the app: in 14 side swings their hands came down between 32% inside and 19% outside. Up to 45% inside or 30% outside is called close, and only more than that needs work.

At normal speed there are only about six pictures of a downswing, so the number can be off by 10 or so, and sometimes more. The app shows a wider range and says so when there are too few pictures or the camera wasn't straight behind the hands. Slow motion fixes the first one.

## Following the club

The club is a blur at normal speed, so it's only followed in an uploaded side video with at least 24 pictures of the downswing, which means slow motion. `js/club.js` looks for a thin straight line that starts at the hands, leaves out lines that were already there earlier, and picks the directions that fit the whole swing best. It doesn't work from the front, where people and trees behind the golfer look too much like a shaft.

"Club line" is the middle angle between the club and a line from the hands to the ball while the hands come down. Flat means the club points past the ball, and steep means it points between the ball and the feet. It was clear in 10 of 12 side videos of the famous golfers, all between 15° steep and 13° flat, and the good range comes from those. When it isn't clear, the app says so and draws nothing. The clubhead and ball aren't followed.

## How tempo is timed

Setup, top and impact usually fall between two pictures, so each is worked out from the curve the hands follow (`startOfMove`, `startOfDrop` and `lowest` in `js/swing.js`). Near the top one wrist is often hidden and its reading jumps around, so the app follows whichever reading moves smoothly. Some golfers start back so slowly that a pause looks like the start, so the hands also have to have stayed in one place before it. At normal speed it also jumps to each picture from setup to impact, because a playing video sometimes hands over the wrong one. Reading the same clip again changes tempo by about 0.1, or 0.2 to 0.3 in a video with 24 or 30 pictures a second. Swings saved before January 2027 were timed a different way and mostly read lower, especially from the front. Their tempo is still listed with the swing, but it's left out of charts, averages and goals (`TIMING` in `js/history.js`).

A tempo under 1.2 or over 8 can't be right, so it isn't shown. If a slow-motion video gives a tempo under 2 or over 5.5, the app points out that only part of the swing may be slowed down, which is how phones often save them, and doesn't give advice based on it.

## Lines only, and comparing swings

After a check, "Lines only" hides the video and shows the body lines on black. "Compare with" puts another swing's lines behind yours: one of your past swings, a golfer you added, a famous golfer's, or an LPGA pro's. Legs, back, shoulders and arms are each set to your size, and the whole body is placed once, where the two overlap best from setup to impact, so a sway or dip still shows. The lines are mirrored if you're left-handed and timed to your setup, top, impact and finish. Each result then also shows the other swing's number. The LPGA pro has iron and driver swings from the front and side.

"Compare" in Progress plays any two saved swings together without needing the videos.

### Biggest difference

When you compare with someone, one sentence says where you differ the most, and "Show me" goes to that moment. It looks at the tilt, legs, arms, head and hands at setup, halfway down, the top and impact. A difference only counts when it's bigger than the famous golfers differ from each other, so sometimes there's nothing to say (`js/differ.js`).

### Adding a golfer you admire

Tap "Golfers to compare with" on the Check screen, enter a name and club, and choose a video of their swing. The app turns it into lines, which then show up in Compare for swings from the same view. Add one from the front and one from the side to cover both. Slow motion from one still camera works best, and TV clips that cut, zoom or follow the ball often won't work.

The lines stay in that browser, aren't counted in your own progress, and are included in a backup. The video isn't kept. Up to 60 swings can be added.

"Load golfers from a file" adds several at once. The file is a backup, or any JSON in the same shape with an empty `swings` list.

### Famous golfers

Rory McIlroy, Nelly Korda, Scottie Scheffler and Tiger Woods are built in (`js/golfer-data.js`), with driver, iron and wedge from the side and the front.

Their lines were measured from slow-motion videos other people posted online, which aren't free to reuse, so no pictures or video from them are in this repository. Three of the swings have no tempo, because the clips aren't evenly slowed or don't show a clear start. In two of them, some arm and leg positions were placed by hand where the app misread the picture. Tiger's clips are from different years. None of the golfers or video makers are connected with this app. If you're one of them and want something removed, open an issue.

### Adding a built-in pro

To add a swing everyone gets, open `/tests/make-pro.html`, pick a video, and paste the line it makes into `js/pro-data.js`. Only use videos whose license allows it, and slow motion works best: at normal speed the hands blur and can't be followed well enough to be a guide.

Height isn't asked for because it wouldn't change anything: every number is an angle, a ratio, or a share of the golfer's own body.

## Front and side together

Each result is paired with your closest swing from the other side with the same club. Both sets of numbers show in one card with one thing to work on, and you can pick a different swing to pair with. They're two different swings, so check a few of each.

## Live recording

Tap Record a swing and lean the phone where it can see you from the front or side. It says when you're in frame, warns you if the phone is leaning or at an in-between angle, beeps when it's ready, stops by itself after a full swing, and plays the swing back in slow motion with the results. From the side the lean comes from the phone's motion sensor, so iPhones ask to use it. If you say no, everything else still works. "Stop and check" ends it by hand. Tempo from a live recording is rougher than from an uploaded slow-motion video.

## Practice session

Open Practice, tap Start session, set the phone down, and hit balls. It records and checks each swing, then gets ready for the next. The last result shows in numbers you can read from the ball, and you can mark the shot as good, left, right or a mishit. You can change clubs at any time, and it counts from the next swing. "End session" shows your averages for each club and every swing. The newest 20 videos can be watched until the app is closed or a new session is started. They're never saved unless you save them.

Results are read out loud in a session. The speaker button turns that off. Only voices built into the device are used, because some browsers send the text to a server for other voices.

## Consistency, good shots and goals

- **Consistency** scores how alike your last swings with one club measured, out of 100. It needs 5 swings.
- **Your good shots** compares the swings you marked good with the rest, and only calls something different when the gap is big and steady. It needs 5 of each with one club.
- **Practice goal** tracks one measurement for 1 or 2 weeks and gives you a drill for it. Set it in Practice or from a result.

## Practice swings without a club

Choose "No club, practice swing" in the club list. Without a club's weight the downswing is much faster, so tempo reads high. It's shown but not graded, and neither is stance width, which depends on the club. Everything else is judged as usual. These swings are listed in Progress and have their own averages, but they stay out of "All clubs", goals and the advice for real clubs. The choice is forgotten after 12 hours. If a saved swing has the wrong club, open it under Swings and change it.

## Does a drill help?

"Check if the drill helps" on a result remembers that number. Do the drill, film 1 to 3 more swings from the same side with the same club, and the app shows before and after. It only says "Better" when the change is bigger than what happens by itself, which depends on how exact the video is, how much swings vary, and how many there are (`drillResult` in `js/insights.js`). Swings from the same day count as "before", and a check ends after a week. It can't tell whether a change lasts, so check again another day.

## Reporting a problem

"Report a problem" is on the Check screen, under every result, and next to a video that couldn't be read. It writes a message with what went wrong and, unless that's switched off, the browser, app version, last errors and the open swing's numbers. All of it can be read first. It's then shared as a message, copied, or opened as a GitHub issue. The app sends nothing by itself, and the video and its name are never included. The version is in `js/version.js`, and `git log -S <version> -- js/version.js` finds the commit.

## Saving the video

"Save or share with lines" on a result makes a video of the swing with the lines drawn on it. It's made in the browser by playing the swing once, so it takes about as long as the clip. Browsers that can't record video say so.

## Straightening a video

A phone that leaned while filming tilts every angle. "Straighten the video" on a result has a slider and a grid to line up with a tree, wall or the horizon, and the measurements follow. From the front, the app points out a video that looks like it leans, because the golfer's feet should be level. From the side it can't tell, so check it yourself.

## Uploading

A video of a minute or less is checked right away, and the swing in it is found by itself. "Check another swing in this video" lets you mark a different part. Longer videos ask for the part first.

## Without signal

After the first visit the app keeps itself on the device, including the body tracker (about 12 MB), so it opens quickly and works with no signal. New versions are downloaded in the background, and the app offers to switch.

**After changing any file, run `stamp.command`.** It updates the file list in `sw.js`, which is how phones notice there's a new version. The tests fail if it was forgotten. This is switched off on `localhost`, unless you add `?offline` to the address.

## Run it on a computer

Run `python3 -m http.server` in this folder, then open http://localhost:8000. Opening `index.html` directly doesn't work, because browsers block parts of the app when it isn't served.

## Filming

From the front, face the golfer's chest. From the side, stand behind the hands and look toward the target. The app works out which view it is, and a side view that's a little off still counts. Keep the phone still and the whole body in view, and use slow motion if possible.

## Progress

Every swing you check is added to Progress. Trends has a chart for each measurement, Compare plays two swings together, and Swings lists them all. The numbers and body lines are kept in the browser's local storage, and no video. The newest 300 swings keep their lines (about 4 KB each). Swings checked before lines were saved only have numbers. Checking the same video again adds the lines. "Save a backup" writes them to a file with your shot marks, goal and added golfers, and "Load a backup" adds them on another device. After every 10 swings that aren't backed up, the app reminds you.

## Privacy

Everything runs in the browser and no video is uploaded. The MediaPipe library sends usage statistics to Google by default. The `Content-Security-Policy` line in `index.html` blocks that, so keep it. The tracker runs in a background worker, which only follows that line because `js/tracker.js` starts it from a blob. `js/track-worker.js` and `sw.js` also refuse any other site.

## Files

- `js/swing.js`: finds the swing and measures it. No browser code.
- `js/club.js`: follows the club in slow-motion side videos
- `js/pose.js`: reads the video. It reads about 30 pictures a second, then every picture around the downswing
- `js/tracker.js`, `js/track-worker.js`: the body tracker, in the background where the browser allows it
- `js/home.js`: the start screen
- `js/figure.js`: saved swings as moving lines
- `js/offline.js`, `sw.js`: keep the app on the device
- `js/live.js`: records from the camera and notices when a swing has finished
- `js/level.js`: reads the motion sensor to tell whether the phone is leaning
- `js/practice.js`: the practice screen and session summary
- `js/voice.js`: reads results out loud
- `js/share.js`: makes the video with the lines on it
- `js/insights.js`: consistency, good shots and goal progress. No browser code
- `js/goal.js`: the practice goal
- `js/drill.js`: compares a number before and after a drill
- `js/report.js`, `js/version.js`: problem reports, and the version they mention
- `js/dom.js`, `js/save.js`: small helpers for page elements and saving files
- `stamp.command`: run after every change, see above
- `js/steady.js`: takes the twitching out of the drawn lines. Measurements use the original readings
- `js/draw.js`: draws the body lines and head rings
- `js/advice.js`: the words and drills for each result
- `js/history.js`: saves past results in the browser and works out trends
- `js/progress.js`: the progress charts and list of swings
- `js/lines.js`: turns a swing into lines that can be kept, and fits them over another swing
- `js/compare.js`: the two-swing viewer in Progress
- `js/differ.js`: finds the biggest difference between two swings. No browser code
- `js/both.js`: pairs a front and a side swing
- `js/backup.js`: saves a backup and reminds you to
- `js/golfers.js`: the golfers you add to compare with
- `js/golfer-data.js`: the famous golfers' body lines
- `js/pro-data.js`: the pro's body points. from the same video as the examples (CC0)
- `js/app.js`: the screens
- `example/`: the example swing and angle photos, by Hut2026 on [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Suvichaya_Vinijchaitham_Golf_Swing_Slow_Mo_2026.webm), public domain (CC0)
- `tests/`: open `/tests/` in the browser to run them
- `vendor/mediapipe/`: Google's MediaPipe pose tracker 1.5.0 (Apache 2.0)

## Known limits

- The app can't tell which club you're using. You choose it.
- Shoulder turn isn't measured. It was tested on the famous golfers, and from one camera it read 33° to 72° for turns that are really about 90°.
- Weight shift is how the hips move. A video can't show how much weight is on each foot.
- The pro comparison is only as good as the camera angle. Filming from a slightly different spot shifts the lines.
- It's made for full swings, not putts, chips or pitches.
- At the top of the swing the lead shoulder turns under the chin, so the arms are partly guessed there. That's why the lead arm is measured earlier.
- Slow-motion clips need to be slowed for the whole swing. If the speed changes partway through, tempo will be wrong. The app catches the clear cases, not all of them.
- A golfer who looks small in the picture can't be followed well. The app says so under 150 pixels from ankles to shoulders.
- From the side, a phone that leans changes body tilt by the same number of degrees. Live recording warns about it from 4 degrees, if the phone has a motion sensor and you allow it. An uploaded side video can't be checked for this, so use "Straighten the video" if it looks tilted.
