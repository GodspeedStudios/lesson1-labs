// Lab 4: Positive exchange of flight controls, and talking to Denton (explore). Draft for CFI review: the
// frequencies are from the FAA Chart Supplement at the time of writing; check the current one. No taxi routes
// are given because the academy's own ramp and routes should be used.
import {PARK, groundUp} from './util.js';

// the first three parts must come in order (who you call, who you are, where you are); the rest in any order
const CALL = ['Denton Ground', 'Cessna 3AB', 'at the academy ramp', 'ready to taxi', 'VFR to the north', 'with information Alpha'];
const STRICT = 3;
const DECOYS = ['cleared for takeoff', 'Denton Tower'];
export default {
  mode: 'explore', item: 'Positive Exchange of Flight Controls · Radio Communications · ATC Light Signals',
  views: ['free', 'cockpit', 'tower'], defaultView: 'free', freeCam: {target: [0, 0.6, 0], pos: [-6, 2.6, -8]},
  hud: [],
  intro: {lead: 'Who has', emph: 'the controls?', body: 'Two things have to be crystal clear in the airplane: who is flying, and what ATC told you. This lab practises both.',
    goals: ['Use the three-step exchange of flight controls', 'Build a call in the right order', 'Know what you must read back']},
  mount(api) {
    const st = api.state; st.built = []; st.done = {};
    api.setPose(PARK.n, PARK.e, groundUp(api, PARK.n, PARK.e), PARK.hdg, 0, 0);
    api.ac.setControls({rpm: 1000});
    const radio = api.dock.html('<label>Radio</label><p class="radio"></p>'), radioText = radio.querySelector('.radio');
    st.bubble = (text) => { radio.style.display = text ? '' : 'none'; radioText.textContent = text || ''; };
    st.bubble('');
    st.showBuilder = () => {
      if (st.builder) { st.builder.style.display = ''; return; }
      st.builder = api.dock.html('<label>Build the call: click the pieces in order</label><div class="row chips"></div><div class="row"><button id="call-reset">Start again</button></div>');
      const row = st.builder.querySelector('.chips');
      const pieces = [...CALL, ...DECOYS].map((t, i) => ({t, i})).sort((a, b) => ((a.i * 5 + 2) % 8) - ((b.i * 5 + 2) % 8));
      const btns = pieces.map(({t}) => {
        const b = document.createElement('button'); b.textContent = t;
        b.onclick = () => {
          const n = st.built.length, ok = n < STRICT ? t === CALL[n] : CALL.slice(STRICT).includes(t) && !st.built.includes(t);
          if (ok) { st.built.push(t); b.disabled = true; b.classList.add('on'); st.bubble(`You: "${st.built.join(', ')}${st.built.length === CALL.length ? '.' : ', ...'}"`); if (st.built.length === CALL.length) { st.done.call = true; api.say('Nice call. Ground will now give you a taxi clearance.', 3); } }
          else api.say(DECOYS.includes(t) ? 'That does not belong in this call.' : 'Not yet: who are you calling, who are you, where are you, what do you want?', 3, true);
        };
        row.appendChild(b); return b;
      });
      st.builder.querySelector('#call-reset').onclick = () => { st.built = []; st.done.call = false; btns.forEach((b) => { b.disabled = false; b.classList.remove('on'); }); st.bubble(''); };
    };
    st.hideBuilder = () => { if (st.builder) st.builder.style.display = 'none'; };
    return {};
  },
  steps: [
    {title: 'You have the flight controls', enter: (api) => { api.state.hideBuilder(); api.state.bubble(''); },
      body: 'Whenever control passes between you and your instructor, use the three-step exchange, out loud, every time.',
      rows: [['Instructor', '"You have the flight controls."'], ['Student', '"I have the flight controls."'], ['Instructor', '"You have the flight controls."']],
      predict: {q: 'Your instructor says "You have the flight controls." What do you say?', options: ['"I have the flight controls."', '"OK."', 'Nothing, just take the yoke', '"Roger."'], answer: 0,
        reveal: '"I have the flight controls." Then the instructor confirms. Look as well: there should be a visual check that the other person has let go.'},
      why: 'Accidents have happened with two pilots each thinking the other was flying. The exchange removes any doubt.'},
    {title: 'Taking them back', enter: (api) => api.state.bubble('Instructor: "I have the flight controls."'),
      body: 'The same three steps when the instructor takes over. If the instructor says "I have the flight controls", let go straight away and reply.',
      predict: {q: 'Your instructor says "I have the flight controls." What do you do?', options: ['Let go and say "You have the flight controls."', 'Keep a hand on the yoke to help', 'Ask why'], answer: 0,
        reveal: 'Let go and reply "You have the flight controls." Ask questions later, once the airplane is under control.'}},
    {title: 'Denton frequencies', enter: (api) => api.state.bubble(''),
      body: 'KDTO has a control tower. Listen to ATIS first, then call Ground to taxi and Tower when you are ready to go.',
      rows: [['ATIS', '119.325 · weather and the active runway, with a letter code'], ['Ground', '123.95 · taxi'], ['Tower', '119.95 · takeoff, landing, the pattern']],
      trap: 'Calling before you have listened. Listen to the frequency first so you do not talk over someone else.',
      why: 'Check the current Chart Supplement: frequencies can change.'},
    {title: 'Build a call', enter: (api) => { api.state.bubble(''); api.state.showBuilder(); },
      body: 'Every first call has four parts, in order: who you are calling, who you are, where you are, and what you want. Add the ATIS letter so they know you have the weather.',
      task: 'Build the ground call to taxi.', done: (api) => !!api.state.done.call},
    {title: 'Read it back', enter: (api) => { api.state.hideBuilder(); api.state.bubble('Tower: "Cessna 3AB, Runway 36L, cleared for takeoff."'); },
      body: 'Read back runway assignments, any clearance to take off, land, enter or cross a runway, and every hold-short instruction.',
      predict: {q: 'Tower says "Cessna 3AB, Runway 36L, cleared for takeoff." What is the best reply?', options: ['"Runway 36L, cleared for takeoff, Cessna 3AB."', '"Roger, 3AB."', '"Cleared for takeoff."', '"Wilco."'], answer: 0,
        reveal: 'Runway, clearance, call sign. Read back the runway so a mistake on either side gets caught.'}},
    {title: 'Hold short', enter: (api) => api.state.bubble('Ground: "Cessna 3AB, hold short of Runway 36L."'),
      predict: {q: 'Ground says "Cessna 3AB, hold short of Runway 36L." Must you read it back?', options: ['Yes, always: "Hold short of Runway 36L, Cessna 3AB."', 'No, "Roger" is enough', 'Only if the tower asks'], answer: 0,
        reveal: 'Yes. Hold-short instructions must always be read back. Never cross a hold-short line without a clearance.'},
      trap: 'Saying "Roger" to a hold-short instruction. Roger only means "I received your transmission".'},
    {title: 'Light gun signals', enter: (api) => api.state.bubble(''),
      body: 'If your radio fails, the tower can still talk to you with a light gun. Know them for the ground and in the air.',
      rows: [['Steady green', 'Ground: cleared for takeoff · Air: cleared to land'], ['Flashing green', 'Ground: cleared to taxi · Air: return for landing'], ['Steady red', 'Ground: stop · Air: give way, keep circling'],
        ['Flashing red', 'Ground: taxi clear of the runway · Air: airport unsafe, do not land'], ['Flashing white', 'Ground: return to starting point'], ['Alternating red and green', 'Exercise extreme caution']]},
  ],
  quiz: [
    {q: 'What is the correct reply to "You have the flight controls"?', options: ['"I have the flight controls."', '"Roger."', '"Got it."', 'Nothing'], answer: 0, why: 'The three-step exchange: you have, I have, you have.'},
    {q: 'What is the right order for an initial call?', options: ['Who you call, who you are, where you are, what you want', 'Who you are, what you want, where you are', 'What you want, who you call, who you are'], answer: 0, why: 'Who, who, where, what.'},
    {q: 'Which instruction must always be read back?', options: ['Hold short', 'Traffic information', 'Wind check', 'Frequency change only if asked'], answer: 0, why: 'Hold-short instructions must always be read back.'},
    {q: 'On the ground you see a flashing green light from the tower. What does it mean?', options: ['Cleared to taxi', 'Cleared for takeoff', 'Stop', 'Return to the start point'], answer: 0, why: 'Flashing green on the ground: cleared to taxi. Steady green: cleared for takeoff.'},
  ],
};
