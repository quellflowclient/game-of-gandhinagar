# Driving, road surfaces and mobile workload — 4 December 2026

## Speed and movement

The old 50 ms frame cap slowed real movement below 20 FPS while the speedometer still divided by simulated time. Active driving now uses elapsed seconds up to a bounded 250 ms recovery step, and the display measures actual travelled metres per real second. Full vehicle footprints still sweep in steps no longer than 12 cm. Wheel rotation uses signed travelled distance.

`npm run test:speed` passed 84 forward/reverse runs across 10, 15, 24, 30, 60 and 144 FPS for four car designs, bike, scooter and rickshaw. At 80 km/h, a car travels 266.67 metres in 12 seconds at every tested frame rate. Tests also cover blocked partial movement, bounded recovery after a two-second stall, and accident slow motion. Existing acceleration/braking, speed caps, reverse, collision and rider-contact tests passed.

## Road geometry and colour

Different-width public roads previously used different elevations, preventing their junction surfaces from merging. Default public asphalt now shares a 0.252 m plane, including the LDRP crossover. Explicit campus elevations and underpasses remain authored. Driving, walking, raised footpaths, parking entry ramps and district navigation use the same heights as rendering.

Public asphalt uses continuous world-space texture coordinates, including underpass/deck ribbons; lane paint has a depth offset. LDRP concrete drives, yards and forecourts now merge into one paving area instead of overlapping ribbons/slabs with conflicting UVs. Tests preserve roundabout islands, bridge separation, clear junction paint, site boundaries and parking exits.

## Performance changes

- Static camera collision uses a bounds hierarchy and a small swept-area filter; five lens probes still protect the near plane. A 120,000-triangle wall benchmark gave matching ray hits and reduced 100-ray CPU work from approximately 797 ms to 5 ms in one run. These are CPU benchmark figures, not phone frame-rate measurements.
- Parked college buses share batched geometry/materials and have empty interiors. Site regression geometry fell from 1,078,474 to approximately 759,604 vertices before the final paving union.
- Phones draw the nearest 48 detailed parked two-wheelers within 40 m. All parking records remain. The dense-lot test preserved 250 anchors while reducing submitted geometry from 1,338,020 to 256,302 triangles. Off-screen lots submit none.
- Traffic submits only visible instances. Hidden types no longer draw zero-scale instances. Motion matrices reuse scratch objects instead of allocating matrices for every vehicle part on every frame.
- Mobile rendering is capped at 30 FPS and 750,000 pixels, with a shorter far plane and matching fog/sky. Adaptive quality considers slow frame cadence as well as CPU work. The title preview runs at 12 FPS on phones; menus and hidden pages pause the 3D simulation.

## Verification

The full regression run passed 44/44 test commands; the subsequently added traffic-render regression also passed, for 45 passing commands in total. Production build and whitespace validation passed. Full-run details are in the local `tmp/speed-road-qa/results.json` and individual logs.

ChatGPT in-app browser checks covered the LDRP vehicle scene, Swarnim crossing/underpass view and Swagat road frontage, plus driving controls and safe stopping. No console errors were observed. One LDRP comparison dropped submitted draw calls from about 847 to 707 and triangles from about 1.57 million to 1.18 million; exact counts vary with camera and traffic.

The desktop in-app browser's idle rendering cadence was throttled, so its FPS is not a reliable phone benchmark. Physical Android/iPhone temperature, battery use and a sustained hardware frame-rate test have not been measured. These changes reduce CPU/GPU work; zero heating or a fixed FPS on every phone cannot be guaranteed without device testing.
