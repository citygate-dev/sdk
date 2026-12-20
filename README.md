<p align="center">
  <a href="https://citygate.dev"><img src="https://raw.githubusercontent.com/citygate-dev/.github/main/profile/logo.png" alt="Citygate" width="96"></a>
</p>

<h1 align="center">Citygate SDK</h1>

<p align="center">Everything a world needs to connect to Citygate, the metaverse router.</p>

<p align="center">
  <a href="https://citygate.dev">Website</a> · <a href="https://citygate.dev/docs/">Docs</a> · <a href="https://citygate.dev/worlds/">Worlds</a> · <a href="https://discord.gg/QwhcDttCq">Discord</a>
</p>

[Citygate](https://citygate.dev) is the metaverse router. A player walks into a gate in one world and steps out in another, with a name, an avatar and items. This repository holds everything a world needs: the SDK, the avatar, item and traveler standards, and examples. The Citygate service itself is run separately.

## Connect a world

**With a coding agent.** Open your world’s project and paste the following prompt into your coding agent.

```
Install a Citygate portal in this world. Instructions: https://citygate.dev/api/guide
```

Or add the MCP server: `https://citygate.dev/api/mcp`.

**Without code.** Register at [citygate.dev/connect](https://citygate.dev/connect/), then add one tag to your page:

```html
<script src="https://citygate.dev/sdk/gate.js" data-world="your-world-id" defer></script>
```

**Install the SDK and CLI** from the [Citygate downloads](https://citygate.dev/docs/build/engines/).

```sh
npm install https://citygate.dev/downloads/citygate.tgz
npx citygate --help
```

```js
import * as Citygate from 'citygate';
Citygate.configure({origin: 'https://citygate.dev'});

const pass = Citygate.arrival({world: 'my-world'});      // someone came through a gate
if (pass) placePlayer(pass.to.gate, pass.traveler, pass.avatar, pass.items);

Citygate.leave({world: 'my-world', gate: 'main', name, avatar, items});   // send them on
```

## What is here

| Path | What |
| --- | --- |
| `sdk/citygate.js` | Arrival, leaving, pass verification, the directory, Sign in with Citygate. No dependencies. |
| `cli/citygate.mjs` | Installable CLI. Run `npx citygate doctor` in a connected project with owner or administrator access. |
| `web/` | TypeScript declarations and optional Three.js, React Three Fiber, A-Frame, Babylon.js, PlayCanvas, platform and Vibe Jam modules. |
| `sdk/citygate-journey.js` | Optional trip controls via `citygate/journey`. |
| `sdk/gate.js` | The one-tag gate: a button and an arrival greeting for any page. |
| `sdk/citygate-avatar.js` | Reference implementation of the avatar standard: `parse`, `project`, `encode`. |
| `standard/` | Avatar 1.0, item 1.0 and traveler 1.0, with JSON schemas, profiles and examples. |
| `examples/` | One tag, SDK, Three.js and React Three Fiber. Serve this folder's parent over HTTP and open `/examples/three.html` or `/examples/r3f.html`. |

See [engine integrations](ENGINES.md) for the native bridges and the independent [protocol kit](https://citygate.dev/downloads/citygate-protocol.zip). The 3D examples load their rendering libraries from esm.sh. Set the body’s `data-world` to your connected world ID to enable navigation.

The 3D gate, the tunnel and the waiting screen live in [citygate-dev/gate-kit](https://github.com/citygate-dev/gate-kit). They are optional: a world may draw its gates any way it likes.

## What a world must do

One thing: a traveler who arrives can always leave. Keep a gate where arrivals stand. Names, avatars, items and multiplayer are up to the world; when a world uses them, the standards here keep them working in the next world.

Documentation: [citygate.dev/docs](https://citygate.dev/docs/).

## License

MIT. The standards may be implemented by anyone, in any world, with or without Citygate.
