// The ten Lesson 1 labs, in syllabus order.
export const LABS = [
  {n: 1, id: 'controls', file: 'lab01_controls.js', title: 'The airplane and its controls', type: 'Explore', minutes: 8,
    blurb: 'Move the yoke, rudder, trim and flaps and watch what each one does to the airplane.'},
  {n: 2, id: 'preflight', file: 'lab02_preflight.js', title: 'Preflight walk-around', type: 'Explore', minutes: 10,
    blurb: 'Walk around the C172 station by station: documents, fuel, oil, controls, and a planted fault to find.'},
  {n: 3, id: 'cockpit', file: 'lab03_cockpit.js', title: 'Instruments and engine start', type: 'Explore', minutes: 8,
    blurb: 'What each of the six flight instruments tells you, and the engine start with a checklist.'},
  {n: 4, id: 'exchange', file: 'lab04_exchange.js', title: 'Exchange of controls and radio calls', type: 'Explore', minutes: 6,
    blurb: 'The three-step handover, and how a radio call to Denton Ground and Tower is put together.'},
  {n: 5, id: 'taxi', file: 'lab05_taxi.js', title: 'Taxiing and the before-takeoff check', type: 'Explore', minutes: 8,
    blurb: 'Positioning the controls for wind while taxiing, airport markings, and the run-up.'},
  {n: 6, id: 'takeoff', file: 'lab06_takeoff.js', title: 'Takeoff and climb', type: 'Replay', minutes: 8,
    blurb: 'Runway 36L to Vy. The four forces, the left-turning tendencies, and rotating at the right speed.'},
  {n: 7, id: 'pitchpower', file: 'lab07_pitchpower.js', title: 'Pitch + power = performance', type: 'Explore', minutes: 10,
    blurb: 'Straight-and-level, climbs, descents and level-offs: what pitch does, what power does.'},
  {n: 8, id: 'turns', file: 'lab08_turns.js', title: 'Medium-banked turns', type: 'Replay', minutes: 8,
    blurb: 'Why a turn needs back pressure, what load factor is, and how to keep the ball centred.'},
  {n: 9, id: 'pattern', file: 'lab09_pattern.js', title: 'Traffic pattern, approach and landing', type: 'Replay', minutes: 12,
    blurb: 'A left pattern to 36L at Denton: downwind, base, final, the PAPI, the flare and the touchdown.'},
  {n: 10, id: 'goaround', file: 'lab10_goaround.js', title: 'Go-around and after landing', type: 'Replay', minutes: 8,
    blurb: 'When and how to go around (power, attitude, flaps), then clearing the runway and securing.'},
];

// Flight hazards: weather and other threats, each a short lesson of its own.
export const HAZARD_LABS = [
  {n: 1, id: 'microburst', file: 'hazard01_microburst.js', title: 'Microburst on short final', type: 'Replay', minutes: 10,
    blurb: 'A thunderstorm over the approach to 36L. Headwind, downdraft, tailwind: what each one does and when to go around.'},
];

// The lessons on the home page. key is the link prefix: #lab-3 opens Lesson 1, lab 3; #hazard-1 the first hazard lab.
export const LESSONS = [
  {id: 'lesson1', key: 'lab', n: 1, kicker: 'Private Pilot · Lesson 1', title: 'Dual Local', short: 'Lesson 1', labs: LABS,
    blurb: 'Ten short labs that walk through everything in Lesson 1, from the preflight to the landing at Denton.'},
  {id: 'windshear', key: 'hazard', n: 2, kicker: 'Flight Hazards', title: 'Windshear', short: 'Flight Hazards', labs: HAZARD_LABS,
    blurb: 'What a microburst does to a light aircraft on final, recreated on the approach to 36L at Denton.'},
];
for (const L of LESSONS) for (const lab of L.labs) lab.lesson = L;
