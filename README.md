# Touchdown Arcade

Pick your team and your position, then head for the end zone as a wide receiver or a running back, or stop the other team as a cornerback. It's a 3D game for iPad, phones and Windows.

![Title screen](docs/title.png)

| Play as Philadelphia | Or as Buffalo |
| --- | --- |
| ![Philadelphia lined up](docs/presnap.png) | ![Buffalo lined up](docs/buffalo.png) |

| Get open | Go up and get it |
| --- | --- |
| ![Running a route](docs/route.png) | ![Leaping catch](docs/leap.png) |
| **Run through the gap** | **Juke the linebacker** |
| ![Running back heading for the gap](docs/rb-gap.png) | ![A linebacker missing the tackle](docs/rb-juke.png) |
| **Cover the receiver** | **Knock it down or take it away** |
| ![Cornerback covering a receiver](docs/cb-cover.png) | ![Cornerback leaping for the ball](docs/cb-leap.png) |
| **Take it to the house** | **Watch the replay** |
| ![Touchdown](docs/touchdown.png) | ![Instant replay](docs/replay.png) |

## Play on an iPad or phone

Open [storywriter-labs.github.io/touchdown-arcade](https://storywriter-labs.github.io/touchdown-arcade/) and hold the screen sideways. On an iPad or iPhone, tap **Share**, then **Add to Home Screen** to play it full screen. After the first visit it also works without internet.

Run with your left thumb and tap the right side for everything else. The big button shows what a tap does.

## Download for Windows

Get `TouchdownArcade-Setup.exe` from the [latest release](https://github.com/storywriter-labs/touchdown-arcade/releases/latest) and run it.

Windows may say it doesn't recognize the app, because the installer isn't signed. Click **More info**, then **Run anyway**.

## How to play

Pick Philadelphia or Buffalo on the title screen. You play against the other one, and the game remembers your team.

You get 10 plays, and the other team gets better each time. Each position keeps its own best score.

### Wide receiver

1. **Hike** the ball.
2. **Get open.** He can run with you in a straight line, so cut hard to lose him. The ring under your feet is red when you're covered and green when you're open.
3. **Call for the ball.** If you wait too long, the quarterback throws anyway.
4. **Run to the ring** on the grass and **leap** when it turns green.
5. **Juke** tacklers on your way to the end zone.

### Running back

1. **Hike** the ball and run forward to take the handoff.
2. **Follow the arrow.** It shows where your linemen are opening a gap. They can't hold their blocks for long, so don't wait.
3. **Juke** when a defender gets close. Time it right and he usually misses you, but tacklers get wiser as the game goes on.
4. **Run** for the end zone.

### Cornerback

1. **Get set.** The other team decides when to snap the ball, so be ready. Then **stay close** to the receiver. The ring under him is green when he's covered and red when he's open.
2. **Turn and run with him.** The camera turns by itself. Keys you're holding keep you going the same way until you change them.
3. **Run to the ring** when the ball is thrown and **leap** when it turns green.
4. **Run it back** if you intercept it. Juke anyone who gets close.
5. **Dive** to tackle him if he makes the catch. If you miss, you're on the ground for a moment.

### Controls

| Control | What it does |
| --- | --- |
| W A S D or arrow keys | Run |
| Mouse | Look around (not as a cornerback) |
| Click or Space | Hike, call for the ball, leap, juke, dive |
| Esc | Pause, or go back to the main menu |
| M | Sound on or off |
| F11 | Full screen |

### Points

| Wide receiver | Points |
| --- | --- |
| Catch | 10 |
| Each yard gained | 1 |
| Catch with the cornerback on you | 10 extra |
| Touchdown | 50 extra |

| Running back | Points |
| --- | --- |
| Each yard gained | 2 |
| Each broken tackle | 10 |
| Run of 10 yards or more | 10 extra |
| Touchdown | 50 extra |

| Cornerback | Points |
| --- | --- |
| Incomplete pass | 20 |
| Pass knocked down | 30 |
| Interception | 60 |
| Each yard you run it back | 1 |
| Run it back for a touchdown | 50 extra |
| Your tackle after a short catch | 12, minus the yards he gained |

## Build it

You need Node 22 or newer.

```sh
npm install
npm test             # checks the game rules
npm run dist         # makes dist/TouchdownArcade-Setup.exe
npm run web          # makes the web version in dist/web
npm run screenshots  # replays a game and retakes the pictures (needs Chrome)
```

`npm run dist` builds the Windows installer from Linux or WSL.

| File | What's in it |
| --- | --- |
| `src/sim.js` | Game rules, with no graphics |
| `src/teams.js` | The teams: cities, colors and numbers |
| `src/main.js` | Cameras, controls, scoreboard, replay |
| `src/player.js` | The players and how they move |
| `src/world.js` | The stadium |
| `src/audio.js` | Sound |
| `src/sharpness.js` | Keeps the picture smooth on slower iPads and phones |
| `app/` | The web page, and `sw.js`, which lets it play without internet |
| `electron/main.cjs` | The Windows app window |

This game isn't connected to any real league, team or player.

## License

[MIT](LICENSE)
