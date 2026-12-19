# Touchdown Arcade

You're the wide receiver, number 6. Beat the cornerback, call for the ball and make the catch. It's a 3D game for Windows.

![Title screen](docs/title.png)

| Get open | Go up and get it |
| --- | --- |
| ![Running a route](docs/route.png) | ![Leaping catch](docs/leap.png) |
| **Take it to the house** | **Watch the replay** |
| ![Touchdown](docs/touchdown.png) | ![Instant replay](docs/replay.png) |

## How to play

You get 10 plays. The cornerback gets better each time.

1. **Hike** the ball.
2. **Get open.** He can run with you in a straight line, so cut hard to lose him. The ring under your feet is red when you're covered and green when you're open.
3. **Call for the ball.** If you wait too long, the quarterback throws anyway.
4. **Run to the ring** on the grass and **leap** when it turns green.
5. **Juke** tacklers on your way to the end zone.

| Control | What it does |
| --- | --- |
| W A S D or arrow keys | Run |
| Mouse | Look around |
| Click or Space | Hike, call for the ball, leap, juke |
| Esc | Pause |
| M | Sound on or off |
| F11 | Full screen |

| Points | |
| --- | --- |
| Catch | 10 |
| Each yard gained | 1 |
| Catch with the cornerback on you | 10 extra |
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
| `src/main.js` | Cameras, controls, scoreboard, replay |
| `src/player.js` | The players and how they move |
| `src/world.js` | The stadium |
| `src/audio.js` | Sound |
| `electron/main.cjs` | The Windows app window |

The teams and players are made up. This game isn't connected to any real league, team or player.
