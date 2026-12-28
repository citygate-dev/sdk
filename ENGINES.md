# Citygate engine integrations

A web game can read arrivals and send travelers onward. A native game can open a link in the browser. An external platform may support only an incoming link. Choose the level that matches what travelers can actually do.

## Install

Use Node 22 or newer. The SDK includes a command line tool and TypeScript declarations. The basic browser module has no dependencies.

```sh
npm install https://citygate.dev/downloads/citygate.tgz
npx citygate --help
```

After [connecting the world](https://citygate.dev/connect/) run `npx citygate doctor` with owner or administrator access. Keep CLI credentials off the public site. Set the routes for your gates in the world settings. The examples below use a gate called `main`.

| Download | Contents |
| --- | --- |
| [SDK and CLI](https://citygate.dev/downloads/citygate.tgz) | Installable package with examples, types and optional engine bindings |
| [Gate kit](https://citygate.dev/downloads/citygate-gate-kit.tgz) | Standalone Three.js ring, tunnel and waiting screen |
| [Engine files](https://citygate.dev/downloads/citygate-engines.zip) | Godot scene, Unity prefab, Unreal plugin, web bridge, native landing page, external links and return scripts |
| [Protocol kit](https://citygate.dev/downloads/citygate-protocol.zip) | Specification, JSON schemas, independent receiver, conformance tests and proposal process |

For editor validation, point `$schema` in the host manifest at [manifest.schema.json](https://citygate.dev/downloads/manifest.schema.json). Validate the owner’s `features` object separately with [capabilities.schema.json](https://citygate.dev/downloads/capabilities.schema.json).

## Web games

Call the SDK once when the page loads, before a framework takes over the address bar. Give each arrival a safe spawn near an exit. Confirm that the scene is playable with `ready()` after loading. Keep an accessible exit button for keyboard and touch.

```js
import * as Citygate from 'citygate';
const world = 'harbor';
Citygate.configure({origin: 'https://citygate.dev'});
const pass = Citygate.arrival({world});
const spawn = pass?.to?.gate === 'pier' ? 'pier' : 'main';
document.querySelector('#leave').onclick = () => Citygate.leave({world, gate: 'main'});
```

Use the gate ID only to select a known spawn point. A preview has no token. Before trusting identity or items, check `!pass.preview` and use [pass verification](https://citygate.dev/docs/build/sdk/). An ordinary visit has no pass. Call `void Citygate.ready()` when the scene and its controls are available. For optional trip controls call `showJourney(pass)` from `citygate/journey`. It uses the address given to `configure()`.

## Three.js

Install `three` alongside the SDK. For a runnable example, serve the installed `node_modules/citygate` folder over HTTP and open `/examples/three.html`. Set `data-world` on the demo's body to your own world ID to enable live departures. The examples load their rendering libraries from esm.sh.

```js
import {createPortal} from 'citygate/three';
const gate = createPortal({world: 'harbor', gate: 'main', style: {size: 4}});
gate.group.position.set(0, 0, -6);
scene.add(gate.group);
renderer.setAnimationLoop(ms => {
  gate.update(ms / 1000, camera);
  renderer.render(scene, camera);
});
```

The group's origin sits on the ground. The gate detects a crossing through the opening, even after rotation or a long frame. Not every browser has WebGL. Keep a plain button that calls `Citygate.leave({world, gate})`, as the example does, so travelers can leave without the scene. Pass an object at eye or torso height. Omit it for a button-only gate and call `gate.enter()`. Walking in opens the gate only while it and its parents are visible. Set `gate.enabled` to `true` or `false` to decide that yourself, for example while the game loads. `gate.enter()` always works. Call `gate.dispose()` when removing the scene. An optional `onEnter(route)` callback replaces navigation so you can ask first and call `Citygate.leave(route)` after confirmation.

## React Three Fiber

Use `react`, `react-dom`, `three` and a compatible `@react-three/fiber` in your app. TypeScript projects using Three.js also need `@types/three`. The second runnable example lives at `/examples/r3f.html` in the served package.

```jsx
import {Canvas} from '@react-three/fiber';
import {CitygatePortal} from 'citygate/r3f';

export function Scene() {
  return <Canvas camera={{position: [0, 0, 7.3], fov: 54}}>
    <ambientLight intensity={2} />
    <CitygatePortal world="harbor" gate="main" position={[0, -1.54, 0]} walk />
  </Canvas>;
}
```

Clicking the gate works without movement controls. The optional `walk` prop checks the camera by default. For a third-person view, pass a ref to a chest-height object in `traveler`.

A gate that is hidden with `visible={false}`, on itself or on a parent, opens neither on a click nor on walking in. Pass `enabled={ready}` to switch both off while the gate stays in view, or `enabled` to keep a hidden gate working.

## A-Frame, Babylon.js and PlayCanvas

Register the A-Frame component once after A-Frame loads. Add a cursor or a controller ray that delivers click events.

```js
import {registerAFrame} from 'citygate/engines';
registerAFrame(window.AFRAME);
```

```html
<a-torus position="0 1.8 -6" radius="1.6" radius-tubular="0.12"
  citygate-portal="world: harbor; gate: main"></a-torus>
```

Choose the matching binding for a pickable Babylon mesh or a PlayCanvas trigger with a local rigidbody. Each call returns a cleanup function to run when unloading the scene.

```js
import {bindBabylon, bindPlayCanvas} from 'citygate/engines';
const route = {world: 'harbor', gate: 'main'};
const stopPicking = bindBabylon(mesh, route);
const stopTrigger = bindPlayCanvas(gateEntity, travelerEntity, route);
```

## Unity, Godot and Unreal

Unpack [the engine files](https://citygate.dev/downloads/citygate-engines.zip) and follow the included README.

- **Godot 4** · Instance `CitygatePortal.tscn`. Set the world and gate IDs. Add the local body to the `traveler` group.
- **Unity** · Copy the Unity folder into Assets, including its .meta file. Place `CitygatePortal.prefab`, set IDs and assign the local traveler.
- **Unreal Engine 5** · Put the plugin in `Plugins/Citygate`, rebuild the C++ project and call **Open Citygate** from a local button.

Unity and Godot web exports use `bridge.js` and `citygate.js` beside their page. Load `bridge.js` as a module before starting the game. The engine sees a gate match and whether the trip is a sandbox preview, so it can skip saves and rewards. The SDK handles the pass. Use a single arrival handler on each page.

Native exports open the system browser. For arrival on a device, host the included `native.html` on your verified site and replace its app link with an HTTPS link associated with your app. Provide a web fallback. Choose **listed** for a link-only page. Leave passes and cargo out of native URLs.

## External platforms

Host your own landing page and let the traveler decide when to open the next app. A link-only world receives no pass. SDK links are built from explicit settings. They never accept a pass as a destination.

```js
import {destination} from 'citygate/platforms';
const target = destination({platform: 'secondlife', region: 'Pooley', x: 128, y: 128, z: 44});
const link = document.querySelector('#launch');
link.href = target.url;
link.rel = 'noreferrer';
document.querySelector('#fallback').textContent = target.fallback;
```

| Platform | Other fields for `destination` | Return options |
| --- | --- | --- |
| `decentraland` | `realm` like `harbor.dcl.eth` | [Open the world](https://docs.decentraland.org/creator/scenes-sdk7/publishing/publishing#accessing-a-world) or copy the fallback chat command. A [click on an entity](https://docs.decentraland.org/creator/scenes-sdk7/interactivity/external-links) can open the web. See `decentraland.ts`. |
| `secondlife` | `region`, optional `x`, `y`, `z` | [SLurl](https://wiki.secondlife.com/wiki/Linden_Lab_Official%3AMap_API_SLurl_Technical_Details) and [llLoadURL](https://wiki.secondlife.com/wiki/LlLoadURL) with a confirmation. See `return.lsl`. |
| `opensim` | `grid` like `grid.example.org:8002`, `region`, optional `x`, `y`, `z` | [Hypergrid link](https://conference.opensimulator.org/2023/live-schedule/) with a viewer map fallback. Confirm that the viewer supports `hop:` and the grid permits web prompts before using `return.lsl`. |
| `vrchat` | `worldId` beginning with `wrld_` | Opens the world page. The [native portal](https://creators.vrchat.com/worlds/components/vrc_portalmarker/) leads to another VRChat world. |
| `roblox` | `shareUrl` like `https://www.roblox.com/games/123` | Only public experience links on www.roblox.com. [Roblox](https://about.roblox.com/community-standards) restricts links out of experiences. |
| `vibejam` | No additional fields | A separate, optional [Vibe Jam 2026](https://vibejam.com/) exit. |

The Decentraland and LSL return actions open a configured public world through the directory and its access rules. Opening any app link says nothing about whether the traveler arrived.

### Vibe Jam

Offer this route separately, with a clear label. `vibeURL()` sends no parameters by default. To support returning to a partner, supply the complete approved game addresses. Ignore untrusted names and colors for identity or access.

```js
import {vibeArrival, vibeURL} from 'citygate/vibejam';
const allowedGames = ['https://gallery.example.org/play/'];
const visit = vibeArrival(location.href, allowedGames);
const ref = 'https://harbor.example.org/';
document.querySelector('#jam').href = vibeURL({ref});
if (visit?.back) {
  const link = document.querySelector('#back');
  link.href = vibeURL({ref, back: visit.back, allowedGames});
  link.rel = 'noreferrer';
  link.hidden = false;
}
```

## Check your export

Run the private sandbox before opening a gate. Test normal arrival, a closed gate, a return, a blocked app launch and an unsupported device. The automated tests cover package installation, types, scene logic and bridge calls. Confirm rendering, user consent, platform policy and app launches on each device before advertising support.
