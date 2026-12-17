// What the galaxy's jobs say and ask (story/jobs.js places them and works out what they pay): the
// briefing that opens one, its steps (with any lines said on the comms as a step opens), and the
// debrief that closes it, with what came of it. Three kinds, by tier:
//   STATION[type]       a station's own concerns, by its type: local trouble, local stakes. Each
//                       station gets one or two of its type's.
//   SITUATION[id][i]    the job for hook i of a system's local situation, in the hooks' order: a
//                       system's politics, with sides to take.
//   FACTION[id]         a faction's concern across known space: long, far and well paid.
// For now every station posts contracts (CONTRACTS, the same for every type of station). Most are
// fights: hunting raiders, destroying a turret battery or a pirate outpost (in the station's system
// or a nearby one), holding off waves attacking the station, and an elite strike further out. Each
// has a difficulty (story/jobs.js DIFFICULTY) that sets how tough its hostiles are, what it pays
// and the gear it rewards (rules/loot.js). Four are not fights (difficulty 'calm': flying, no
// gear, less pay): a dispatch run to another station, a survey of points in the system, wreckage to
// recover, and stores the station is short of. The system and faction tables are empty for now.
// A job is written by a function of its context (story/jobs.js places(): the system, the
// station or situation, helpers that find points, rocks, derelicts and stations), returning
//   { name, from?, briefing, steps, debrief, escort?, deliver?, provided?, report? }
// or null where the system doesn't have what it needs. Steps are made with go(), fight(),
// take(), bring(), mine() and gas() below; deliver: handed in at the station the last step docks
// at; escort: { name, culture, from?, until? } (it joins once step `from` is done, if given, and
// stays behind once step `until` is, if given).
//   STATION[type]: [[id, write(c)]] (c.st is the station, c.owner its faction)
//   SITUATION[id]: [write(c)] (c.main: the system's main station; c.vars: its places by name; c.sit, c.hook)
//   FACTION[id]: [{ id, where(ctx), write(c) }]: where picks the system it happens in and the
//     station it starts from ({ system, from }), or null; write is given c.plan and c.home
// Lines may use **bold**. ES module (`JobTexts`); also runs in Node (the tests).

const JobTexts = (() => {
  // ---------- Steps ----------
  // points: stations (docking counts) or points in space; at: a point; o: { say, twist, ... }.
  const go = (points, label, o = {}) => ({ type: 'go', points, label, ...o });
  // o: { crew (Jobs.CREWS), rush (they come for the ship once the step opens), up, tier, say, twist }
  const fight = (at, n, label, o = {}) => ({ type: 'fight', at, n, label, ...o });
  const take = (at, item, kind, label, o = {}) => ({ type: 'take', at, item, kind, label, ...o });
  const bring = (kind, n, label, o = {}) => ({ type: 'bring', kind, n, label, ...o });
  const mine = (at, n, label, o = {}) => ({ type: 'mine', at, n, label, ...o });
  const gas = (nebula, n, label, o = {}) => ({ type: 'gas', nebula, n, label, ...o });
  // o: { outpost (a pirate station, else a turret battery), turrets, guards (ships), crew, up, say, twist }
  const assault = (at, label, o = {}) => ({ type: 'assault', at, label, ...o });
  // at: the station attacked; o: { waves, size (ships in the first wave; every second wave one more), crew, up }
  const defend = (at, label, o = {}) => ({ type: 'defend', at, label, ...o });

  // ---------- Combat contracts, at every station ----------
  // c: the station's places (story/jobs.js places()), c.st the station, c.owner its faction.
  const where = (p) => (p ? p.name : 'out there');
  const CONTRACTS = [
    ['patrol', (c) => {
      const at = c.space(c.st, 4000, 9000);
      const n = c.n(2, 3);
      return at && {
        name: 'Raider patrol', difficulty: 'easy',
        briefing: [`Raiders have been seen ${where(at)}, picking off traffic bound for **${c.st.name}**.`, `${n} ships. Drive them off for good and the station pays.`],
        steps: [fight(at, n, 'Destroy the raiders')],
        debrief: ['The lanes are quiet again. Good flying.'],
      };
    }],
    ['battery', (c) => {
      const at = c.space(c.st, 5000, 12000);
      return at && {
        name: 'Silence the battery', difficulty: 'normal',
        briefing: [`Pirates have set up a turret battery ${where(at)}, covering the approach to **${c.st.name}**.`, 'Take out every turret. Expect a few ships guarding it.'],
        steps: [assault(at, 'Destroy the turret battery', { turrets: c.n(2, 3), guards: c.n(1, 2) })],
        debrief: ['Battery down. Traffic is moving again.'],
      };
    }],
    ['siege', (c) => {
      const waves = c.n(3, 4);
      return {
        name: 'Hold the line', difficulty: waves > 3 ? 'hard' : 'normal',
        briefing: [`Raiders are massing to hit **${c.st.name}** in waves.`, `Hold off ${waves} waves. The station's own turrets will fire with you.`],
        steps: [defend({ ...c.st, key: c.st.key }, 'Hold off the attack', { waves, size: 2 })],
        debrief: ['They broke off. The station owes you.'],
      };
    }],
    ['outpost', (c) => {
      // Half the time in a nearby system, where the pirates feel safe.
      const far = c.r() < 0.5 ? c.nearby() : null, P = far || c;
      const at = P.space(far ? P.sys.origin : c.st, far ? 6000 : 7000, far ? 18000 : 14000);
      return at && {
        name: far ? `Raid on ${P.sys.name}` : 'Burn the outpost', difficulty: 'hard',
        briefing: [`A pirate outpost ${where(at)}${far ? ` in the **${P.sys.name}** system` : ''} is where the raids on **${c.st.name}** come from.`, 'Destroy the outpost and its turrets. It will be guarded.'],
        steps: [assault(at, 'Destroy the outpost and its turrets', { outpost: true, turrets: c.n(2, 3), guards: c.n(2, 3) })],
        debrief: ['The outpost is a cloud of scrap. That will set them back months.'],
      };
    }],
    ['convoy', (c) => {
      // A freighter to see to another station of the system; raiders come for it on the way.
      const to = c.pick(c.stations((s) => s.key !== c.st.key) || []);
      const mid = to && c.space({ x: (c.st.x + to.x) / 2, y: (c.st.y + to.y) / 2 }, 1500, 5000);
      return mid && {
        name: `Convoy to ${to.name}`, difficulty: 'normal', deliver: true,
        escort: { name: `${c.owner?.name || 'Station'} freighter`, culture: c.st.culture },
        briefing: [`A freighter leaves **${c.st.name}** for **${to.name}** and raiders have been watching the lane.`, 'Fly with it, keep it in one piece, and the cargo masters pay at the other end.'],
        steps: [go([mid], 'Escort the freighter along the lane'), fight(mid, c.n(2, 3), 'Fight off the ambush', { rush: true, twist: true, say: ['Contacts on the lane! They\'re going for the freighter.'] }), go([to], `See the freighter to ${to.name}`)],
        debrief: ['Cargo delivered, crew alive. The lane owes you one.'],
      };
    }],
    ['strike', (c) => {
      const P = c.nearby();
      const at = P && P.space(P.sys.origin, 8000, 20000);
      return at && {
        name: `Strike on ${P.sys.name}`, difficulty: 'elite',
        briefing: [`Our scouts found a fortified pirate outpost ${where(at)} in the **${P.sys.name}** system.`, 'Heavy turrets and a strong guard. Only take this with a squad and good gear.'],
        steps: [fight(at, c.n(2, 3), 'Break the outer patrol', { up: 0 }), assault(at, 'Destroy the fortified outpost', { outpost: true, turrets: 3, guards: c.n(2, 3) })],
        debrief: ['Clean work. Word of this will reach every pirate in the sector.'],
      };
    }],
  ];
  // Contracts that are not fights (difficulty 'calm').
  const CALM = [
    ['dispatch', (c) => {
      // Sealed mail to another station: in this system, else the first of a nearby one.
      const far = c.nearby();
      const to = c.pick(c.stations((s) => s.key !== c.st.key)) || (far && far.stations()[0]) || null;
      return to && {
        name: `Dispatches for ${to.name}`, difficulty: 'calm', deliver: true,
        briefing: [`Sealed dispatches from **${c.st.name}** are due at **${to.name}**${to.system !== c.st.system ? ` in the **${far.sys.name}** system` : ''}, and the relay can't be trusted with them.`, 'Carry them over and hand them in there. No trouble expected.'],
        steps: [go([to], `Carry the dispatches to ${to.name}`)],
        debrief: ['Signed for. The clerks thank you for the quick run.'],
      };
    }],
    ['survey', (c) => {
      const at = [c.space(c.st, 3000, 8000, { keep: false }), c.space(c.st, 6000, 13000, { keep: false }), c.space(c.sys.origin, 4000, 16000, { keep: false })];
      return at.every(Boolean) && {
        name: 'Lane survey', difficulty: 'calm',
        briefing: [`The charts round **${c.st.name}** are out of date: drifting rock, new wrecks, old beacons gone quiet.`, 'Fly to three marked points, in any order. Your scanner logs each one as you reach it.'],
        steps: [go(at, 'Reach the survey points')],
        debrief: ['Readings received. The lane charts are good for another season.'],
      };
    }],
    ['recovery', (c) => {
      const n = c.n(2, 3), base = c.space(c.st, 4000, 11000, { keep: false });
      const at = base && Array.from({ length: n }, () => ({ ...base, x: base.x + Math.round((c.r() - 0.5) * 900), y: base.y + Math.round((c.r() - 0.5) * 900) }));
      return at && {
        name: 'Wreck recovery', difficulty: 'calm',
        briefing: [`A freighter broke up ${where(base)} and its cargo is adrift.`, `Collect the ${n} containers before the raiders find them, and bring them back to **${c.st.name}**.`],
        steps: [take(at, 'Cargo container', 'electronics', 'Collect the drifting containers', { spread: 0 })],
        debrief: ['All accounted for. The owners will be relieved.'],
      };
    }],
    ['stores', (c) => {
      const want = c.wanted(c.st), n = c.n(2, 3);
      return want && {
        name: `Short of ${want.name.toLowerCase()}`, difficulty: 'calm',
        briefing: [`**${c.st.name}** is running short of ${want.name.toLowerCase()} and the next freighter is weeks out.`, `Bring ${n} units. **${want.at.name}**${want.at.system !== c.st.system ? ', a system over,' : ''} sells it. The station pays over the market price.`],
        steps: [bring(want.kind, n, `Bring ${want.name.toLowerCase()}`)],
        debrief: ['That keeps the lights on. Thank you.'],
      };
    }],
  ];
  CONTRACTS.push(...CALM);
  const STATION_TYPES = ['capital', 'major', 'minor', 'mining camp', 'salvage yard', 'transport hub', 'waystation'];

  // ---------- Stations ----------
  const STATION = Object.fromEntries(STATION_TYPES.map((t) => [t, CONTRACTS]));
  // The templates a station draws from: its type's (every one with an id and a writer), else the contracts.
  function forStation(st) {
    const type = st.waystation ? 'waystation' : st.market.type;
    return (STATION[type] || CONTRACTS).map(([id, write]) => ({ id, write }));
  }

  // ---------- Systems: one job per situation hook ----------
  const SITUATION = {};
  const forHook = (situation, i) => (SITUATION[situation] || [])[i] || null;

  // ---------- Factions ----------
  const FACTION = {};
  const forFaction = (id) => FACTION[id] || [];

  // ---------- The main story ----------
  // Chapters in order, each opening once the one before is done and the pilot has reached its
  // `level` (game/jobs.js), offered at every station. Each happens in a system of `sysLevel` (the
  // first such system that has what it needs), further out as it goes, and ends at the galactic core.
  // A chapter comes every three levels, so the story is never far off while the pilot grows.
  // giver: the faction that asks (world/factions.js), from: who says it. The factions as they are:
  // Wedge, security and order, and the rules that come with it; Block, industry and progress, with
  // little care for who gets hurt; Shard, research held as a faith; the Drifters, freedom at any
  // price; the Androids, neutral to the point of not caring; the aliens, past understanding.
  // The cast (CAST): one voice for each faction, the same person every time they ask (and the same
  // face: game/jobs.js gives each `from` one), so the story is told by people, not by offices.
  // The thread: Prospector B-7, a Block survey drone lost past the frontier, which drilled into
  // something at the core that was not rock. The raiders pushed inward, the signal, the ships
  // nobody has a word for: all of it follows from that, and each chapter shows a little more.
  // Two chapters end in a choice, made as they're handed in (`choice`: game/jobs.js completeJob):
  // what becomes of the slavers' ledger (crews: burn it with the outpost, for the Drifters; or send
  // it to Wedge, which puts Block's yards in the dock), and whose plan the last chapter follows
  // (core: Kade's, to destroy the station at the core; or Sall's, to give back what B-7 took).
  // Each option moves the factions' regard (`regard`); the first is answered in the lines of later
  // chapters, the second decides the last chapter itself (`branch`: two chapters 9, one offered)
  // and the job that comes after it.
  // A line may be { text, choice, pick }: said only once that choice was made that way.
  //   STORY: [{ id, level, sysLevel, giver, from, write(c), choice?, branch?: { choice, pick } }]
  //   choice: { id, ask, options: [{ value, label, note, regard: { [faction]: d } }] }
  const when = (choice, pick, text) => ({ text, choice, pick });
  const CAST = {
    wedge: 'Director Anselm Kade, Wedge Security',
    block: 'Supervisor Ilse Varga, Block yards',
    shard: 'Archivist Oren Sall, Shard observatory',
    drifter: 'Captain Rhea Moss, Drifter',
    android: 'Custodian Nine, waystation relay',
  };
  const STORY = [
    {
      id: 'papers', level: 1, sysLevel: 1, giver: 'wedge', from: CAST.wedge,
      write: (c) => {
        const at = c.space(c.home, 5000, 11000);
        return at && {
          name: 'Papers in order', difficulty: 'normal',
          briefing: ['Director Kade. Every ship in Wedge space flies a registered route. Three contacts out there do not.', `They're ${where(at)}. Find out what they are, and if they won't answer, make sure they never fly unregistered again.`, 'Order is not a favour, pilot. It is the only thing between us and the dark.'],
          steps: [go([at], 'Inspect the unregistered contacts'), fight(at, 3, 'Destroy the raiders', { say: ['They\'re armed, and they\'re not stopping. Weapons free.'], twist: true })],
          debrief: ['Raiders, carrying cargo stolen from the inner lanes. Filed, closed.', 'They came from further out than raiders like to fly. Something out past the frontier is pushing them in. Block\'s yards have noticed too: Supervisor Varga has been asking for escorts, which she never does.'],
        };
      },
    },
    {
      id: 'overtime', level: 3, sysLevel: 1, giver: 'block', from: CAST.block,
      write: (c) => {
        const st = c.stations()[0];
        return st && {
          name: 'Overtime', difficulty: 'normal',
          briefing: [`Varga. The raiders Kade keeps chasing have found **${st.name}**. The crews want to evacuate.`, 'They will not. Quotas do not stop for weather, and they do not stop for pirates. Hold the station until the shift ends.', 'Losses are budgeted for. The output is not.'],
          steps: [defend({ ...st, key: st.key }, `Hold off the attack on ${st.name}`, { waves: 3, size: 2 })],
          debrief: ['Output held. Three crew injured, within tolerance.', 'Our survey drones logged where the raiders ran from: ships out past the frontier, flying in formations no pirate uses. We lost a drone out that way last year. Prospector B-7. It was over budget anyway. Shard has been asking about the formations; let them ask.'],
        };
      },
    },
    {
      id: 'readings', level: 6, sysLevel: 2, giver: 'shard', from: CAST.shard,
      write: (c) => {
        const a = c.space(c.home, 6000, 12000), b = a && c.space(a, 4000, 9000);
        return b && {
          name: 'Readings', difficulty: 'normal',
          briefing: ['Archivist Sall, of the observatory. Two sources in this system are emitting on a band nothing human uses. The pattern repeats every eleven minutes, and it has never once repeated exactly.', 'Take readings at both. Knowledge is the only true devotion, and this is a chance to be devout.'],
          steps: [go([a, b], 'Take readings at both sources'), fight(b, 3, 'Drive off the scavengers', { rush: true, say: ['Drifters, here for the same thing. They\'ll sell it to whoever pays.'], twist: true })],
          debrief: ['The readings are extraordinary. Whatever made them does not think in numbers the way we do.', 'And yet one strand of it we know. It is a Block survey transponder\'s code, played back. Someone out past the frontier has been listening to a Block drone, and has learnt to answer it.'],
        };
      },
    },
    {
      id: 'custody', level: 9, sysLevel: 2, giver: 'wedge', from: CAST.wedge,
      write: (c) => {
        const to = c.pick(c.stations((s) => s.key !== c.home.key) || []);
        const mid = to && c.space({ x: (c.home.x + to.x) / 2, y: (c.home.y + to.y) / 2 }, 1500, 5000);
        return mid && {
          name: 'Chain of custody', difficulty: 'normal', deliver: true,
          escort: { name: 'Shard data courier', culture: c.home.culture },
          briefing: ['Kade. Shard has been broadcasting back at that signal. Unlicensed contact with an unknown power: in Wedge space, that is not devotion, it is a breach.', `Their readings go to the Directorate office at **${to.name}**, on a Shard courier, with you flying beside it. Drifter brokers have put a price on that data. Do not let them collect.`],
          steps: [go([mid], 'Escort the courier along the lane'), fight(mid, 3, 'Fight off the brokers\' crews', { rush: true, twist: true, say: ['Contacts on the lane, and they want the courier. Someone sold its route.'] }), go([to], `See the courier to ${to.name}`)],
          debrief: ['Received and sealed. Sall will complain to the council; let them.', 'The transponder in that signal is B-7\'s. Block filed the drone as lost to pirates. A Drifter captain past the frontier, Rhea Moss, says that is not how it went, and she wants paying to say more. Pay her. In work, not credits.'],
        };
      },
    },
    {
      id: 'no-masters', level: 12, sysLevel: 3, giver: 'drifter', from: CAST.drifter,
      write: (c) => {
        const at = c.space(c.home, 7000, 15000);
        return at && {
          name: 'No masters', difficulty: 'hard',
          briefing: ['Moss. You want to know about the strange ships, and about Varga\'s drone. I know. I\'ll tell you, too, once you\'ve done something for me.', `There's an outpost ${where(at)}. A crew that sells other crews to the Block yards. Burn it. Nobody owns anybody out here.`],
          steps: [assault(at, 'Destroy the slavers\' outpost', { outpost: true, turrets: 3, guards: 3 })],
          report: ['Burned. And look what didn\'t: their ledger. Every crew they sold, and every Block yard that paid for one.', 'Kade would hang half of Varga\'s supervisors with that. Or it goes in the fire, and the crews go free with no names on any record. Your call. You flew it.'],
          debrief: [when('crews', 'burn', 'Good. No names, no records. Those crews are free now, and free to starve if they like. That\'s the deal out here.'), when('crews', 'wedge', 'Kade\'s, then. The crews are on a Wedge register now: safe, and owned by a different kind of paper. I won\'t forget it.'),
            'Your drone came through here a year back. Full hold of core samples, flying inward, not out. Varga\'s people paid us not to log it. The strange ships started a few weeks later. They come from the deep systems, past the androids\' stations.'],
        };
      },
      choice: {
        id: 'crews', ask: 'The slavers\' ledger names every Block yard that bought a crew. What becomes of it?',
        options: [
          { value: 'burn', label: 'Burn it', note: 'The crews go free, with no names on record. Moss keeps her word.', regard: { drifter: 4, wedge: -2 } },
          { value: 'wedge', label: 'Send it to Kade', note: 'The yards that bought crews answer for it. Block will remember.', regard: { wedge: 4, block: -3, drifter: -2 } },
        ],
      },
    },
    {
      id: 'write-off', level: 15, sysLevel: 3, giver: 'block', from: CAST.block,
      write: (c) => {
        const at = c.space(c.home, 7000, 15000);
        return at && {
          name: 'Write-off', difficulty: 'hard',
          briefing: ['Varga. You have been asking about B-7. Stop asking, and fetch it.',
            when('crews', 'wedge', 'Kade\'s auditors are in my yards because of a ledger you handed him. I have not forgotten it. Neither will my accountants. You will still do this, because you want to know.'),
            when('crews', 'burn', 'Moss tells anyone who\'ll listen that you burned a ledger with my yards\' names in it. It saved us an audit. Do not expect thanks; expect work.'), `Its flight recorder is still pinging ${where(at)}. The recorder is Block property, and so is everything on it. Recover it before Moss sells it, or Kade seizes it.`, 'You will not read it. You will be paid not to.'],
          steps: [go([at], 'Find B-7\'s beacon'), fight(at, 3, 'Drive off what is guarding it', { crew: 'aliens', say: ['The beacon isn\'t alone. Something has been sitting on it, and it doesn\'t answer on any band.'], twist: true }), take([at], 'B-7 flight recorder', 'electronics', 'Recover the flight recorder', { spread: 0 })],
          debrief: ['Recorder received. Its contents are proprietary. Payment has cleared.', 'You read it anyway. B-7 drilled for eleven days into something at the galactic core that was not rock. On the twelfth day the drill came back up warm, and the first of the strange ships left the core.'],
        };
      },
    },
    {
      id: 'logged', level: 18, sysLevel: 4, giver: 'android', from: CAST.android,
      write: (c) => {
        const at = c.space(c.home, 6000, 14000);
        return at && {
          name: 'Logged, not reported', difficulty: 'hard',
          briefing: ['Custodian Nine. Correct. The vessels have passed this system four hundred and twelve times. Each passage is logged.', 'No one asked for the logs. Reporting is not our function. Neither is preventing.', `You may take the logs from the relay ${where(at)}. Whether you are able to is not our concern.`],
          steps: [go([at], 'Recover the logs from the relay'), fight(at, 3, 'Survive the scouts', { crew: 'aliens', say: ['The relay is being watched. Contacts closing, and they don\'t answer on any band.'], twist: true })],
          debrief: [when('crews', 'burn', 'Captain Moss asked that we log you as a friend of the Drifters. We do not log friendship. We have logged the request.'), 'The logs are yours. The first passage is logged two hundred and eleven days ago: the day after a Block drone passed this relay going inward. We note the correlation. We do not assess it.', 'The passages have grown more frequent. Every one points the same way: inward, to the galactic core.'],
        };
      },
    },
    {
      id: 'contact', level: 21, sysLevel: 4, giver: 'shard', from: CAST.shard,
      write: (c) => {
        const at = c.space(c.home, 8000, 16000);
        return at && {
          name: 'Contact', difficulty: 'elite',
          briefing: ['Sall. Kade can seal what he likes; the observatory never stopped listening. They are not raiders. They are not anything we have a word for.', `One of their ships holds still ${where(at)}, as if waiting. Go to it. Record everything. If it speaks, listen. If it fires, survive.`, 'We would give anything to understand them. Do not make us give you.'],
          steps: [go([at], 'Approach the waiting ship'), fight(at, 4, 'Survive the encounter', { crew: 'aliens', up: 1, say: ['It answered. Not with words. Every gun it has.'], twist: true })],
          report: ['We have the recording. It is not a language. It is B-7\'s transponder code, played back at us, faster each time, from every ship at once. A question, perhaps. Is this yours?', 'Kade wants to end it at the source and break the station at the core. Varga agrees, for once. I want to answer the question: take B-7\'s recorder back to where it drilled, and see what they do. Only one of us can have you.'],
          debrief: [when('core', 'strike', 'Kade\'s plan, then. I will pray, in my way, that the question did not matter.'), when('core', 'return', 'Thank you. Varga will call it theft and Kade will call it treason. They will both be watching to see if it works.'),
            'Whatever you find at the core, record it. Someone should understand this, even if it is too late.'],
        };
      },
      choice: {
        id: 'core', ask: 'Kade wants the station at the core destroyed. Sall wants B-7\'s recorder given back. Whose plan do you fly?',
        options: [
          { value: 'strike', label: 'Kade\'s: break the station', note: 'End it at the source. Wedge and Block stand behind you; Shard will not forgive it soon.', regard: { wedge: 4, block: 3, shard: -3 } },
          { value: 'return', label: 'Sall\'s: give back what was taken', note: 'Answer the question. Shard and the Androids approve; Wedge calls it a betrayal.', regard: { shard: 4, android: 3, wedge: -3, block: -2 } },
        ],
      },
    },
    {
      id: 'the-core', level: 24, sysLevel: 5, giver: 'wedge', from: CAST.wedge, branch: { choice: 'core', pick: 'strike' },
      write: (c) => {
        const at = c.space(c.sys.origin, 8000, 20000);
        return at && {
          name: 'The core', difficulty: 'elite',
          briefing: ['Kade. Every faction has signed off on this, which has never happened before. Do not mistake that for agreement.', `The aliens' station ${where(at)}, at the heart of the galaxy, is where every one of their ships comes from, and where B-7 drilled. Break its guard, then break it.`, 'Bring a squad. Bring everything.'],
          steps: [fight(at, 4, 'Break the outer guard', { crew: 'aliens', up: 1 }), assault(at, 'Destroy the alien station', { outpost: true, turrets: 3, guards: 3, crew: 'aliens', up: 1 })],
          debrief: ['It is done, or it is paused. With them, we may never know which.', 'Kade calls it security. Varga calls it opportunity. Sall calls it a lesson. Moss calls it none of her business, and Nine has logged it.', 'You flew all of it. Whatever comes next, the galaxy knows your name.'],
        };
      },
    },
    {
      id: 'return', level: 24, sysLevel: 5, giver: 'shard', from: CAST.shard, branch: { choice: 'core', pick: 'return' },
      write: (c) => {
        const at = c.space(c.sys.origin, 8000, 20000), gate = at && c.space(at, 5000, 9000);
        return gate && {
          name: 'Return to sender', difficulty: 'elite',
          briefing: ['Sall. The recorder is aboard. Varga has reported it stolen; Kade has not stopped you, which is as close to a blessing as he gives.', `Their station ${where(at)} is where B-7 drilled. Fly to it and hold still before it while it reads what you carry. Do not fire on the station. Whatever else fires on you is fair.`, 'Not all of them will want to listen. Neither did we.'],
          steps: [go([gate], 'Fly in toward the core'), fight(gate, 4, 'Survive the ships that will not listen', { crew: 'aliens', up: 1, say: ['Contacts, and they are not waiting to be asked. Get through them.'], twist: true }), go([at], 'Hold before the station while it reads the recorder')],
          debrief: ['It took the recorder. Every ship at the core turned from us at once, and the signal stopped. For the first time in two hundred days, the band is quiet.', 'Kade calls it surrender. Varga calls it a write-off. Sall calls it a conversation. Moss calls it none of her business, and Nine has logged it.', 'You flew all of it, and you chose how it ended. The galaxy knows your name.'],
        };
      },
    },
  ];

  // After the story: the job that follows its last chapter, at the core, and is asked again every
  // day (story/jobs.js `repeat`), so the end of the story isn't the end of the fights worth having:
  // one for each ending (`branch`, as the last chapter's).
  const AFTER = [
    {
      id: 'incursion', level: 24, giver: 'wedge', from: CAST.wedge, branch: { choice: 'core', pick: 'strike' },
      write: (c) => {
        const at = c.space(c.sys.origin, 8000, 20000);
        return at && {
          name: 'Core incursion', difficulty: 'elite',
          briefing: ['Paused, then. Their ships are gathering at the core again: fewer than before, in the same formations.', `A wing of them holds ${where(at)}. Break it before it grows.`, 'We will ask again tomorrow, pilot, and the day after. So will they.'],
          steps: [fight(at, 4, 'Break the alien wing', { crew: 'aliens', up: 1 })],
          debrief: ['Broken, for today. The core is quiet.', 'Come back tomorrow. They will.'],
        };
      },
    },
    {
      id: 'quiet', level: 24, giver: 'shard', from: CAST.shard, branch: { choice: 'core', pick: 'return' },
      write: (c) => {
        const at = c.space(c.sys.origin, 8000, 20000);
        return at && {
          name: 'Keep the quiet', difficulty: 'elite',
          briefing: ['The core is quiet, and everyone with a drill has noticed. Salvagers are flying in to strip what B-7 left behind.', `A crew is working ${where(at)}. Turn them back before they cut into anything. If anyone drills there again, we start over.`, 'We will ask again tomorrow. There is always someone with a drill.'],
          steps: [fight(at, 4, 'Turn back the salvagers', { up: 1 })],
          debrief: ['Turned back, for today. The band is still quiet.', 'Come back tomorrow. They will.'],
        };
      },
    },
  ];

  return { STATION, SITUATION, FACTION, CONTRACTS, CAST, STORY, AFTER, forStation, forHook, forFaction, go, fight, take, bring, mine, gas, assault, defend };
})();

export { JobTexts };
