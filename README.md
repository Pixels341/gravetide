# Gravetide

A survivors-style game for one to four players. Six levels, six bosses, six heroes, eight weapons that evolve. The whole game is one HTML file.

## Play

**In your browser:** https://pixels341.github.io/gravetide/

**As a file on your computer:**

1. Download [`launcher.html`](launcher.html) (open the link, then use the download button).
2. Double-click it. Chrome, Edge or Firefox all work.

The launcher fetches the newest `game.html` from this repository every time you open it, saves a copy, and starts it. If you are offline it starts the saved copy. You never need to download the launcher again.

You can also open `game.html` directly. It works on its own, but it won't update itself.

## Controls

| | |
|---|---|
| Move | WASD, arrow keys, or drag a finger |
| Choose an upgrade | 1, 2, 3, or click |
| Pause | Esc or P |

Weapons attack on their own.

## Co-op

One player picks **Host co-op** and reads out the 4-digit code. Up to three friends pick **Join with a code**. The host chooses the level and starts.

- Everyone needs the same version. Starting from the launcher takes care of that.
- The game runs on the host's computer, so the group ends if the host leaves.
- Players connect directly to each other, which means their browsers learn each other's IP addresses. Play with people you know.
- Three public MQTT relays (EMQX, HiveMQ, Mosquitto) carry the encrypted connection handshake, and Google and Cloudflare STUN servers help the two sides find each other. No game data goes through them.
- There is no relay server for the game itself, so some strict networks (certain VPNs, offices and mobile carriers) can't connect.

## Releasing an update

Change something in `src/`, then:

```
node tools/release.js                        # 1.0.0 -> 1.0.1
node tools/release.js 1.1.0 "What changed"
```

That rebuilds, runs the network test, commits and pushes. Launchers pick it up on their next start. GitHub usually serves the new file within a minute, and within about five at worst. Launchers never go back to a lower version number, so to undo a release, publish the old code under a higher number.

## Working on it

```
node tools/build.js      # src/ -> game.html and launcher.html
node tools/serve.js      # http://localhost:8123/game.html
node tools/simtest.js    # bots play every level and report balance
node tools/nettest.js    # checks network packets
```

No dependencies to install. Levels, enemies, weapons and prices are all in `src/data.js`; the pixel art is in `src/sprites.js`.
