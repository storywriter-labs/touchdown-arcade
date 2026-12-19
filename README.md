# Touchdown Arcade

Pick your team and your position, then head for the end zone as a wide receiver or a running back. It's a 3D game for Windows.

![Title screen](docs/title.png)

| Play as Philadelphia | Or as Buffalo |
| --- | --- |
| ![Philadelphia lined up](docs/presnap.png) | ![Buffalo lined up](docs/buffalo.png) |

| Get open | Go up and get it |
| --- | --- |
| ![Running a route](docs/route.png) | ![Leaping catch](docs/leap.png) |
| **Run through the gap** | **Juke the linebacker** |
| ![Running back heading for the gap](docs/rb-gap.png) | ![A linebacker missing the tackle](docs/rb-juke.png) |
| **Take it to the house** | **Watch the replay** |
| ![Touchdown](docs/touchdown.png) | ![Instant replay](docs/replay.png) |

## Download

Get `TouchdownArcade-Setup.exe` from the [latest release](https://github.com/storywriter-labs/touchdown-arcade/releases/latest) and run it.

Windows may say it doesn't recognize the app, because the installer isn't signed. Click **More info**, then **Run anyway**.

## How to play

Pick Philadelphia or Buffalo on the title screen. You play against the other one, and the game remembers your team.

You get 10 plays, and the defense gets better each time. Each position keeps its own best score.

### Wide receiver

1. **Hike** the ball.
2. **Get open.** He can run with you in a straight line, so cut hard to lose him. The ring under your feet is red when you're covered and green when you're open.
3. **Call for the ball.** If you wait too long, the quarterback throws anyway.
4. **Run to the ring** on the grass and **leap** when it turns green.
5. **Juke** tacklers on your way to the end zone.

### Running back

1. **Hike** the ball and run forward to take the handoff.
2. **Follow the arrow.** It shows where your linemen are opening a gap. They can't hold their blocks for long, so don't wait.
3. **Juke** when a defender gets close. Time it right and he misses you.
4. **Run** for the end zone.

### Controls

| Control | What it does |
| --- | --- |
| W A S D or arrow keys | Run |
| Mouse | Look around |
| Click or Space | Hike, call for the ball, leap, juke |
| Esc | Pause |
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

## Build it

You need Node 22 or newer.

```sh
npm install
npm test             # checks the game rules
npm run dist         # makes dist/TouchdownArcade-Setup.exe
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
| `electron/main.cjs` | The Windows app window |

This game isn't connected to any real league, team or player.

## License

[MIT](LICENSE)
