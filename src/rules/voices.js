// Voices: what the squad says. Each android wingman has a temperament of its own (by its seed, so
// it keeps it) and speaks in it at the moments a party member in an RPG would: joining, a fight won,
// a hard one won, being shot down, the leader's hull low, a level reached. One line, in the event
// log (game/squad.js bark), now and then, so the squad reads as people who fly with you rather
// than ships that follow you.
//
//   Voices.TEMPERS[id]           { id, name, note }
//   Voices.temper(seed) -> id    a member's temperament
//   Voices.line(temper, event, roll) -> text | null   roll: 0..1 picks among its lines
//   Voices.EVENTS                hired, won, boss, down, cover, level
// ES module (`Voices`); also runs in Node (the tests).

const Voices = (() => {
  const TEMPERS = {
    precise: { name: 'Precise', note: 'logs everything, and says so' },
    eager: { name: 'Eager', note: 'overclocked, and glad of it' },
    dry: { name: 'Dry', note: 'unimpressed, mostly' },
  };
  for (const [id, t] of Object.entries(TEMPERS)) t.id = id;
  const IDS = Object.keys(TEMPERS);
  const temper = (seed) => IDS[Math.abs(Math.floor(seed || 0)) % IDS.length];

  const LINES = {
    hired: {
      precise: ['Designation logged. Awaiting your first order.'],
      eager: ['Finally, a pilot who flies somewhere! Where are we going?'],
      dry: ['I come with the ship. Try not to break either of us.'],
    },
    won: {
      precise: ['Hostiles neutralised. Efficiency within tolerance.', 'Engagement closed. Logging the salvage.', 'Their formation had three faults. I have noted all of them.'],
      eager: ['Did you see that? Again! Let\'s do that again!', 'That was the best one yet!', 'They never stood a chance against us.'],
      dry: ['They seemed nice. Briefly.', 'Another wreck. Not ours, for once.', 'I would celebrate, but I was built without that.'],
    },
    boss: {
      precise: ['Priority target destroyed. This one stays in the logs.'],
      eager: ['We beat THAT? We beat that!'],
      dry: ['Big ship. Big explosion. Proportional, at least.'],
    },
    down: {
      precise: ['Hull integrity zero. Withdrawing. Repair at the next dock, please.'],
      eager: ['I\'m out! Get them for me!'],
      dry: ['I\'ll just be over here. Drifting.'],
    },
    cover: {
      precise: ['Your hull is under a third. I recommend being shot less.'],
      eager: ['You\'re hurt! Hold on, I\'ve got your back!'],
      dry: ['You are leaking. I mention it in case it matters.'],
    },
    level: {
      precise: ['Upgrade applied. Projected performance up four percent.'],
      eager: ['I feel faster! Am I faster? I feel faster.'],
      dry: ['I have learned something. It was mostly about getting shot.'],
    },
  };
  const EVENTS = Object.keys(LINES);
  function line(t, event, roll = 0) {
    const list = LINES[event]?.[t];
    return list && list.length ? list[Math.min(list.length - 1, Math.floor(Math.max(0, roll) * list.length))] : null;
  }

  return { TEMPERS, EVENTS, temper, line };
})();

export { Voices };
