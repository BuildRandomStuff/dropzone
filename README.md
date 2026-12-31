# Dropzone

A VR war game that runs in a headset browser. Made for Quest 3 and 3S. No install, no app store.

**Play:** https://buildrandomstuff.github.io/dropzone/ (needs GitHub Pages turned on: Settings, Pages, Deploy from a branch, `main`, `/ (root)`)

## The war so far: The Trenches

Jump out of the plane, parachute in, and steal the launch code from the pinboard at the back of the enemy bunker. Carry it home, type it on the computer in your command bunker, and get clear.

## Headset controls

| Do this | How |
| --- | --- |
| Move | Push off the ground and walls with your hands |
| Turn | Right stick |
| Draw a gun | Reach over your shoulder, squeeze grip |
| Reload | Grab a magazine from your left hip, knock the old one out with it, push it in, pull the charging handle |
| Knife | Right hip |
| Grenade | Y, lift it to your mouth, trigger to pull the pin, squeeze grip, throw |
| Parachute | Grab your chest strap or press A |
| Vehicles | Grab the levers. B gets you out |
| Health, coins, settings | Turn your left wrist toward your face |

## Solo test mode

On the keypad in the plane, type **1942** and press GO. No enemy soldiers and no enemy tank. Shells, guns, bunkers, vehicles, the code and the launch all still work.

## Run it yourself

`npm start`, then open http://localhost:8080. There is no build step.

`npm install` then `npm test` plays the game inside a virtual headset (needs Playwright with Chromium).

## Not built yet

Online play with friends, voice chat, the planes, and the other maps.

three.js is included under the MIT licence.
