/* Wappoo workshop — house upkeep tracker. Data stays in this browser. */
(function () {
  'use strict';

  var STORE = 'houseUpkeep.v1';
  var DAY = 86400000;

  var CATS = [
    ['hvac', 'Heating & air'],
    ['plumbing', 'Plumbing'],
    ['electrical', 'Electrical'],
    ['exterior', 'Exterior & roof'],
    ['gutters', 'Gutters'],
    ['yard', 'Yard & landscaping'],
    ['appliances', 'Appliances'],
    ['safety', 'Safety'],
    ['pest', 'Pest'],
    ['seasonal', 'Seasonal'],
    ['long', 'Long term']
  ];

  /* m = how often in months, a = usual month (1-12), d = day of month,
     s = keep it in the usual month. */
  var JOBS = [
    /* heating and air */
    { id: 'hvac-filter', name: 'Change the HVAC filter', cat: 'hvac', m: 3, a: 1, d: 1,
      why: 'A dirty filter cuts airflow and runs the bill up.',
      cost: '$12–$25, DIY', how: 'Slide the old one out, match the size on the frame, put the new one in with the arrow toward the unit.' },
    { id: 'hvac-service', name: 'HVAC tune-up', cat: 'hvac', m: 12, a: 3,
      why: 'A spring check finds a weak capacitor or a low charge before July.',
      cost: '$90–$150', how: 'Book a licensed tech. Ask for the coil, the drain line and the refrigerant check.' },
    { id: 'condensate', name: 'Flush the condensate drain', cat: 'hvac', m: 6, a: 5,
      why: 'Algae plugs the line and water backs up into the ceiling.',
      cost: 'DIY', how: 'Pour a cup of white vinegar down the drain pan line at the indoor unit.' },
    { id: 'condenser', name: 'Rinse the outdoor unit', cat: 'hvac', m: 12, a: 5,
      why: 'Pollen and grass clippings on the coil cut cooling.',
      cost: 'DIY', how: 'Cut the power at the disconnect. Rinse the fins with a hose, top down. Do not bend them.' },
    { id: 'furnace', name: 'Check the furnace before winter', cat: 'hvac', m: 12, a: 10,
      why: 'A failed igniter is a cold night in January.',
      cost: 'DIY look, $90 service', how: 'Look at the flame, listen for odd sounds, and change the filter. Book a service if the flame is yellow.' },
    { id: 'thermostat', name: 'Change thermostat batteries', cat: 'hvac', m: 12, a: 11,
      why: 'A dead battery means no heat and no cooling.',
      cost: '$5', how: 'Pull the thermostat off the wall plate and swap the batteries. Set the clock again.' },

    /* plumbing */
    { id: 'wh-flush', name: 'Flush the water heater', cat: 'plumbing', m: 12, a: 4,
      why: 'Sediment insulates the burner and shortens the tank life.',
      cost: 'DIY or $100–$150', how: 'Turn the gas or power off, hook a hose to the drain valve, run it until the water clears.' },
    { id: 'anode', name: 'Check the water heater anode rod', cat: 'plumbing', m: 36, a: 6,
      why: 'The rod takes the rust so the tank does not.',
      cost: '$30, DIY', how: 'Unscrew the hex head on top. If the rod is mostly gone, fit a new one.' },
    { id: 'wh-filter', name: 'Change the whole-house water filter', cat: 'plumbing', m: 6, a: 3,
      why: 'A clogged cartridge drops the pressure at every tap.',
      cost: '$15–$30', how: 'Close the valve, spin the housing off with the wrench, swap the cartridge, open the valve slowly.' },
    { id: 'drains', name: 'Clear the sink and tub stoppers', cat: 'plumbing', m: 3, a: 9,
      why: 'Hair and soap scum turn into a slow drain.',
      cost: 'DIY', how: 'Lift the stopper out, pull the hair, rinse. A zip tool reaches the trap.' },
    { id: 'main-valve', name: 'Test the water main shut-off', cat: 'plumbing', m: 12, a: 5,
      why: 'A valve that will not close is useless in a burst pipe.',
      cost: 'DIY', how: 'Close it, open a tap to confirm the water stops, then open it again. If it is stiff, call a plumber.' },
    { id: 'aerators', name: 'Clean the faucet aerators', cat: 'plumbing', m: 12, a: 7,
      why: 'Grit in the screen cuts flow and sprays sideways.',
      cost: 'DIY', how: 'Unscrew the tip, rinse the screen, soak it in vinegar, screw it back.' },
    { id: 'toilet', name: 'Check toilet flappers and fill valves', cat: 'plumbing', m: 24, a: 8,
      why: 'A silent leak can waste hundreds of gallons a day.',
      cost: '$15', how: 'Put a drop of food dye in the tank. If color shows in the bowl in 15 minutes, change the flapper.' },
    { id: 'sump', name: 'Test the sump pump', cat: 'plumbing', m: 6, a: 9,
      why: 'It only matters on the one day it rains hard.',
      cost: 'DIY', how: 'Pour a bucket of water into the pit and watch the float start the pump. Check the check valve.' },

    /* electrical */
    { id: 'gfci', name: 'Test the GFCI outlets', cat: 'electrical', m: 6, a: 3,
      why: 'The trip is what protects you near water.',
      cost: 'DIY', how: 'Press TEST on each outlet, then RESET. A dead one gets replaced.' },
    { id: 'afci', name: 'Test the AFCI breakers', cat: 'electrical', m: 12, a: 7,
      why: 'Arc faults are a common cause of house fires.',
      cost: 'DIY', how: 'Press the test button on each breaker marked AFCI, then reset it.' },
    { id: 'panel', name: 'Check the breaker panel labels', cat: 'electrical', m: 36, a: 2,
      why: 'You want the right breaker off in a hurry.',
      cost: 'DIY', how: 'Flip one breaker at a time and note what goes dark. Write the labels in pencil.' },
    { id: 'lights', name: 'Dust the light fixtures', cat: 'electrical', m: 12, a: 1,
      why: 'Dust on a hot bulb smells and dulls the light.',
      cost: 'DIY', how: 'Power off, dust the shades and the bulbs, check for cracked sockets.' },
    { id: 'cords', name: 'Inspect cords and plugs', cat: 'electrical', m: 12, a: 5,
      why: 'A cracked cord behind a couch is a fire waiting.',
      cost: 'DIY', how: 'Look for cuts, crushed ends and warm plugs. Replace, do not tape.' },

    /* exterior and roof */
    { id: 'roof', name: 'Look over the roof', cat: 'exterior', m: 12, a: 4,
      why: 'One lifted shingle lets water into the sheathing.',
      cost: 'DIY from the ground', how: 'Use binoculars. Look for lifted or missing shingles, dark streaks and grit in the gutters.' },
    { id: 'attic', name: 'Attic check for leaks', cat: 'exterior', m: 12, a: 10,
      why: 'A stain in the attic is cheap. A stain on the ceiling is not.',
      cost: 'DIY', how: 'Take a light. Look at the decking under the roof for stains, daylight and damp insulation.' },
    { id: 'caulk', name: 'Caulk windows and doors', cat: 'exterior', m: 24, a: 10,
      why: 'Cracked caulk lets water in and cool air out.',
      cost: '$20, DIY', how: 'Cut out the old bead, clean, and run a new bead of exterior caulk. Smooth it with a finger.' },
    { id: 'grading', name: 'Check the grading and downspouts', cat: 'exterior', m: 12, a: 3,
      why: 'Water must run away from the slab, not under it.',
      cost: 'DIY', how: 'Walk the perimeter after rain. Add soil where it ponds and extend the downspouts past 6 feet.' },
    { id: 'crawl', name: 'Crawl space moisture check', cat: 'exterior', m: 12, a: 4,
      why: 'Damp crawl spaces grow mold and rot joists.',
      cost: 'DIY', how: 'Look for standing water and condensation. Fix the vapor barrier and any dripping pipe.' },
    { id: 'deck', name: 'Deck board and fastener check', cat: 'exterior', m: 24, a: 5,
      why: 'A soft board or a lifted nail is a fall.',
      cost: 'DIY', how: 'Walk it barefoot or with a screwdriver. Push on the rail posts. Drive any proud nails.' },
    { id: 'reseal', name: 'Reseal the deck', cat: 'exterior', m: 36, a: 6,
      why: 'Sealer keeps the wood from checking and greying.',
      cost: '$60–$120, DIY', how: 'Clean and let it dry two days, then roll on a sealer in the shade.' },
    { id: 'drive', name: 'Seal driveway cracks', cat: 'exterior', m: 36, a: 8,
      why: 'Water in a crack freezes and splits the slab.',
      cost: '$25, DIY', how: 'Blow the crack clean, fill with crack sealer, and smooth it flat.' },

    /* gutters */
    { id: 'gutters', name: 'Clean the gutters', cat: 'gutters', m: 6, a: 11, s: true,
      why: 'Full gutters send water down the wall and into the foundation.',
      cost: 'DIY or $150', how: 'Scoop with a trowel, bag the debris, flush each run with a hose from the top.' },
    { id: 'downspout', name: 'Flush the downspouts', cat: 'gutters', m: 12, a: 3,
      why: 'A blocked downspout backs water up under the shingles.',
      cost: 'DIY', how: 'Run a hose into the top of each downspout and watch the water leave at the bottom.' },
    { id: 'gutter-fix', name: 'Check gutter fasteners', cat: 'gutters', m: 24, a: 5,
      why: 'A sagging run pools water and pulls loose.',
      cost: 'DIY', how: 'Push up on each run. Tighten the hangers and reset the slope toward the downspout.' },

    /* yard */
    { id: 'mulch', name: 'Refresh the mulch', cat: 'yard', m: 12, a: 4,
      why: 'Mulch holds moisture and keeps weeds down through summer.',
      cost: '$150–$300', how: 'Two to three inches deep, kept back from the siding and the tree trunks.' },
    { id: 'prune', name: 'Prune shrubs and small trees', cat: 'yard', m: 12, a: 2,
      why: 'Late winter cuts heal fast and the shape holds.',
      cost: 'DIY', how: 'Cut dead wood first, then shape. Do not top the crepe myrtles.' },
    { id: 'mower', name: 'Service the mower', cat: 'yard', m: 12, a: 3,
      why: 'Old oil and a dull blade stress the engine and the lawn.',
      cost: '$30, DIY', how: 'Change the oil, new plug, sharpen or swap the blade, fresh fuel.' },
    { id: 'irrigation', name: 'Check irrigation heads', cat: 'yard', m: 6, a: 4,
      why: 'A head aimed at the house or the street wastes water.',
      cost: 'DIY', how: 'Run each zone. Swap broken heads and reset the spray away from the walls.' },
    { id: 'backflow', name: 'Irrigation backflow test', cat: 'yard', m: 12, a: 6,
      why: 'Some water systems require the yearly test on record.',
      cost: '$50–$100', how: 'A certified tester does this one. Keep the tag and the paperwork.' },
    { id: 'limbs', name: 'Check limbs over the roof', cat: 'yard', m: 12, a: 6,
      why: 'A summer storm drops the weak limb on the shingles.',
      cost: 'DIY or $300', how: 'Look up. Cut back anything within 6 feet of the roof and away from the power drop.' },
    { id: 'leaves', name: 'Leaf clean-up', cat: 'yard', m: 12, a: 12, s: true,
      why: 'Leaves smother the lawn and clog the gutters.',
      cost: 'DIY', how: 'Rake or blow the beds and the roof valleys. Bag them for the county pickup.' },

    /* appliances */
    { id: 'fridge-coils', name: 'Clean the refrigerator coils', cat: 'appliances', m: 12, a: 10,
      why: 'Dusty coils make the compressor work harder.',
      cost: 'DIY', how: 'Pull the fridge out, vacuum the coils or the front grille, and put it back.' },
    { id: 'dishwasher', name: 'Clean the dishwasher filter', cat: 'appliances', m: 6, a: 2,
      why: 'A clogged filter leaves grit on the glasses.',
      cost: 'DIY', how: 'Twist the filter out at the bottom, rinse it, and run a hot cycle with a cup of vinegar.' },
    { id: 'washer-hoses', name: 'Check washing machine hoses', cat: 'appliances', m: 12, a: 7,
      why: 'A burst hose floods the room fast.',
      cost: '$25', how: 'Look for bulges and rust at the fittings. Swap to braided steel every 5 years.' },
    { id: 'disposal', name: 'Clean the garbage disposal', cat: 'appliances', m: 3, a: 6,
      why: 'Food film is what smells in a closed kitchen.',
      cost: 'DIY', how: 'Grind ice and a cut lemon. Never put your hand in.' },
    { id: 'fridge-filter', name: 'Change the fridge water filter', cat: 'appliances', m: 6, a: 9,
      why: 'The light on the door is not the only sign. Taste is.',
      cost: '$20–$50', how: 'Twist the old cartridge out, fit the new one, run two gallons through.' },

    /* safety */
    { id: 'smoke-test', name: 'Test the smoke alarms', cat: 'safety', m: 1, a: 1, d: 5,
      why: 'A dead alarm gives no warning at all.',
      cost: 'DIY', how: 'Press and hold the test button on each alarm until it sounds. First week of the month.' },
    { id: 'smoke-batt', name: 'Change smoke alarm batteries', cat: 'safety', m: 12, a: 1,
      why: 'One cheap battery per alarm, once a year.',
      cost: '$15', how: 'Swap every battery on the same day. Date the back of each alarm.' },
    { id: 'co-test', name: 'Test the CO alarms', cat: 'safety', m: 6, a: 1,
      why: 'Carbon monoxide has no smell and no color.',
      cost: 'DIY', how: 'Press the test button. Check the date on the back.' },
    { id: 'co-replace', name: 'Replace CO alarms', cat: 'safety', m: 84, a: 2,
      why: 'The sensor wears out after about 7 years.',
      cost: '$25 each', how: 'Pull the old unit, twist the new one onto the same plate, test it.' },
    { id: 'extinguisher', name: 'Check the fire extinguisher', cat: 'safety', m: 6, a: 2,
      why: 'A gauge in the red is a can with nothing in it.',
      cost: 'DIY', how: 'Check the gauge is in the green, the pin and seal are in place, and the hose is not cracked.' },
    { id: 'dryer-vent', name: 'Clean the dryer vent', cat: 'safety', m: 12, a: 5,
      why: 'Lint in the duct is the top cause of dryer fires.',
      cost: 'DIY or $120', how: 'Pull the dryer out, unhook the duct, clear it with a brush, and vacuum the outside flap.' },
    { id: 'escape', name: 'Practice the escape plan', cat: 'safety', m: 12, a: 10,
      why: 'Everyone should know two ways out in the dark.',
      cost: 'DIY', how: 'Walk the routes with the family. Check that the window latches open.' },

    /* pest */
    { id: 'termite', name: 'Termite inspection', cat: 'pest', m: 12, a: 9,
      why: 'South Carolina is heavy termite country.',
      cost: '$100–$150', how: 'A licensed inspector checks the sill, the crawl space and any mud tubes. Keep the report.' },
    { id: 'pest-spray', name: 'Perimeter pest spray', cat: 'pest', m: 6, a: 11,
      why: 'A barrier keeps ants and roaches outside.',
      cost: '$60 or DIY', how: 'Spray the foundation line and the door thresholds on a dry, calm day.' },
    { id: 'rodents', name: 'Check for rodent entry', cat: 'pest', m: 12, a: 10,
      why: 'Mice come in when the nights cool.',
      cost: 'DIY', how: 'Look for droppings and chewed foam around the garage, the crawl space and the pipes.' },
    { id: 'mosquitoes', name: 'Dump standing water', cat: 'pest', m: 1, a: 6, d: 10,
      why: 'A bottle cap of water breeds mosquitoes.',
      cost: 'DIY', how: 'Walk the yard after rain. Tip out buckets, saucers, tarps and the wheelbarrow.' },

    /* seasonal */
    { id: 'spring-clean', name: 'Spring clean-up', cat: 'seasonal', m: 12, a: 3, s: true,
      why: 'Wash the winter off the windows and the screens.',
      cost: 'DIY', how: 'Wash the glass, hose the screens, clear the pollen off the porch and the outdoor furniture.' },
    { id: 'fall-clean', name: 'Fall roof and porch clean', cat: 'seasonal', m: 12, a: 11, s: true,
      why: 'Debris in the valleys holds water into winter.',
      cost: 'DIY', how: 'Clear the roof valleys and the porch roof with a soft broom from a ladder. Stay off a wet roof.' },
    { id: 'freeze', name: 'Freeze prep', cat: 'seasonal', m: 12, a: 12, s: true,
      why: 'A hard freeze splits an exposed pipe or a hose bib.',
      cost: 'DIY', how: 'Disconnect the hoses, shut the bib valves off and drain them, and cover the outdoor spigots.' },
    { id: 'storm', name: 'Storm season prep', cat: 'seasonal', m: 12, a: 6, s: true,
      why: 'June starts the storm season here.',
      cost: 'DIY', how: 'Trim the weak limbs, check the roof ties and the shutters, and restock water, batteries and tarps.' },

    /* long term */
    { id: 'paint-in', name: 'Touch up interior paint', cat: 'long', m: 48, a: 1,
      why: 'Small patches now save a full repaint later.',
      cost: '$40', how: 'Keep the wall color in the garage. Patch the scuffs and the nail holes.' },
    { id: 'sewer', name: 'Sewer line inspection', cat: 'long', m: 36, a: 9,
      why: 'Roots in the line show up as a wet spot, not a warning.',
      cost: '$150–$300', how: 'A plumber runs a camera from the clean-out. Ask for the video and the notes.' },
    { id: 'wh-replace', name: 'Plan the water heater replacement', cat: 'long', m: 120, a: 6,
      why: 'Tanks last 8 to 12 years. Plan it before it leaks.',
      cost: '$1,200–$2,500', how: 'Check the date on the tank. Budget for a replacement when it passes 10 years.' }
  ];

  var FACTS = [
    ['whType', 'Water heater', 'Gas or electric? Year installed?'],
    ['whAge', 'Water heater age', 'Years in service'],
    ['filterSize', 'HVAC filter size', 'e.g. 20 x 25 x 1'],
    ['battery', 'Smoke alarm battery', 'e.g. 9V, or sealed 10 year'],
    ['mainValve', 'Water main shut-off', 'Where it is'],
    ['panel', 'Breaker panel', 'Where it is'],
    ['hoseBib', 'Hose bib shut-offs', 'Where they are'],
    ['irrigation', 'Irrigation shut-off', 'Where it is']
  ];

  /* ---------- helpers ---------- */
  function num(v, d) { var n = parseInt(v, 10); return isNaN(n) ? d : n; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addMonthsISO(fromISO, months) {
    var p = fromISO.split('-'), y = +p[0], m = +p[1] - 1, day = +p[2];
    var t = new Date(y, m + months, 1);
    var last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    t.setDate(Math.min(day, last));
    return iso(t);
  }
  function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / DAY); }
  function withDay(isoDate, day) {
    var p = isoDate.split('-');
    var last = new Date(+p[0], +p[1], 0).getDate();
    return p[0] + '-' + p[1] + '-' + pad(Math.min(day || 1, last));
  }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function fmtDate(s) {
    if (!isDate(s)) return '—';
    var d = parseISO(s);
    return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }
  function money(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '';
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function catName(id) {
    var c = CATS.filter(function (x) { return x[0] === id; })[0];
    return c ? c[1] : 'Other';
  }
  function everyText(job) {
    var m = num(job.m, 12);
    if (m === 1) return 'every month';
    if (m === 12) return 'every year';
    if (m % 12 === 0) return 'every ' + (m / 12) + ' years';
    return 'every ' + m + ' months';
  }
  function relText(days) {
    if (days === 0) return 'today';
    if (days < 0) {
      var late = -days;
      return late < 60 ? late + (late === 1 ? ' day late' : ' days late') : Math.round(late / 30.44) + ' months late';
    }
    if (days <= 60) return 'in ' + days + (days === 1 ? ' day' : ' days');
    return 'in ' + Math.round(days / 30.44) + ' months';
  }

  /* ---------- state ---------- */
  function blank() {
    return {
      version: 1,
      custom: [],
      hidden: [],
      edits: {},
      jobInfo: {},
      history: [],
      facts: {},
      view: { sort: 'due', cat: 'all', status: 'all', q: '' }
    };
  }

  function normJobInfo(src) {
    var out = {};
    if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
    Object.keys(src).forEach(function (k) {
      var r = src[k];
      if (!r || typeof r !== 'object' || Array.isArray(r)) return;
      var cost = typeof r.cost === 'number' && isFinite(r.cost) && r.cost >= 0 ? Math.round(r.cost * 100) / 100 : null;
      var notes = typeof r.notes === 'string' ? r.notes : '';
      var at = typeof r.updatedAt === 'number' && isFinite(r.updatedAt) ? r.updatedAt : 0;
      if (cost == null && !notes && !at) return;
      out[k] = { cost: cost, notes: notes, updatedAt: at };
    });
    return out;
  }

  function load() {
    var base = blank(), saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch (e) { saved = null; }
    if (!saved || typeof saved !== 'object') return base;
    base.custom = Array.isArray(saved.custom) ? saved.custom.filter(function (j) {
      return j && typeof j.id === 'string' && typeof j.name === 'string';
    }).map(function (j) {
      return {
        id: j.id, name: String(j.name), cat: typeof j.cat === 'string' ? j.cat : 'hvac',
        m: num(j.m, 12), a: num(j.a, 1), d: num(j.d, 1),
        first: isDate(j.first) ? j.first : todayISO(),
        why: typeof j.why === 'string' ? j.why : '',
        cost: typeof j.cost === 'string' ? j.cost : '',
        how: typeof j.how === 'string' ? j.how : ''
      };
    }) : [];
    base.hidden = Array.isArray(saved.hidden) ? saved.hidden.filter(function (x) { return typeof x === 'string'; }) : [];
    base.edits = saved.edits && typeof saved.edits === 'object' ? saved.edits : {};
    base.history = Array.isArray(saved.history) ? saved.history.filter(function (h) {
      return h && typeof h === 'object' && isDate(h.date) && typeof h.jobId === 'string';
    }).map(function (h) {
      return {
        id: typeof h.id === 'string' ? h.id : uid(),
        jobId: h.jobId,
        jobName: typeof h.jobName === 'string' ? h.jobName : '',
        date: h.date,
        cost: typeof h.cost === 'number' && isFinite(h.cost) ? h.cost : null,
        notes: typeof h.notes === 'string' ? h.notes : ''
      };
    }) : [];
    base.facts = saved.facts && typeof saved.facts === 'object' ? saved.facts : {};
    base.jobInfo = normJobInfo(saved.jobInfo);
    if (saved.view && typeof saved.view === 'object') {
      var v = saved.view;
      base.view.sort = ['due', 'done', 'name', 'cat', 'cost'].indexOf(v.sort) !== -1 ? v.sort : 'due';
      base.view.cat = typeof v.cat === 'string' ? v.cat : 'all';
      base.view.status = ['all', 'overdue', 'soon', 'season'].indexOf(v.status) !== -1 ? v.status : 'all';
      base.view.q = typeof v.q === 'string' ? v.q : '';
    }
    return base;
  }

  var state = load();

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); }
    catch (e) { alert('Could not save. Browser storage may be full.'); }
    queuePush();
  }

  /* Tell the sync module that an entry was deleted on purpose, so a merge from
     another device cannot bring it back. The sync module keeps the marker. */
  function markDeleted(kind, id) {
    if (window.MaintSync && typeof window.MaintSync.deleted === 'function') {
      window.MaintSync.deleted(kind, id);
    }
  }

  /* ---------- jobs ---------- */
  function builtins() {
    return JOBS.map(function (j) {
      var e = state.edits[j.id] || {};
      var out = {};
      Object.keys(j).forEach(function (k) { out[k] = j[k]; });
      ['name', 'cat', 'why', 'cost', 'how'].forEach(function (k) {
        if (typeof e[k] === 'string' && e[k] !== '') out[k] = e[k];
      });
      if (e.m) out.m = num(e.m, out.m);
      if (typeof e.a === 'number') out.a = e.a;
      out.builtin = true;
      return out;
    });
  }

  function allJobs() {
    return builtins().concat(state.custom);
  }

  function jobById(id) {
    return allJobs().filter(function (j) { return j.id === id; })[0] || null;
  }

  /* Job-level cost and notes, kept for every future service of that job. */
  function getJobInfo(jobId) {
    var r = state.jobInfo && state.jobInfo[jobId];
    return r ? { cost: r.cost, notes: r.notes } : { cost: null, notes: '' };
  }
  function linkify(text) {
    var safe = esc(text || '');
    return safe.replace(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/g, function (m) {
      var trail = '';
      while (/[.,;:!?)]$/.test(m)) { trail = m.slice(-1) + trail; m = m.slice(0, -1); }
      var url = /^www\./i.test(m) ? 'https://' + m : m;
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + m + '</a>' + trail;
    });
  }
  function jobInfoTags(jobId) {
    var info = getJobInfo(jobId), bits = [];
    if (typeof info.cost === 'number') bits.push('<span class="jobCostTag">Cost ' + esc(money(info.cost)) + '</span>');
    if (info.notes) {
      var first = info.notes.replace(/\s+/g, ' ').trim();
      var prev = first.length > 54 ? first.slice(0, 52) + '…' : first;
      bits.push('<span class="jobNoteTag">Note</span><span class="jobNotePrev">' + esc(prev) + '</span>');
    }
    return bits.length ? '<div class="jobInfoLine">' + bits.join('') + '</div>' : '';
  }

  function isHidden(id) { return state.hidden.indexOf(id) !== -1; }

  function lastDone(jobId) {
    var best = null;
    state.history.forEach(function (h) {
      if (h.jobId !== jobId) return;
      if (!best || h.date > best.date) best = h;
    });
    return best;
  }

  function firstAnchor(job) {
    var t = todayISO(), y = +t.slice(0, 4), mo = +t.slice(5, 7), d = num(job.d, 1);
    if (!job.s && job.m && num(job.m, 12) === 1) {
      /* a monthly job starts on its day this month or next */
      var thisMonth = withDay(y + '-' + pad(mo) + '-01', d);
      if (thisMonth >= t) return thisMonth;
      return withDay(addMonthsISO(y + '-' + pad(mo) + '-01', 1), d);
    }
    var a = num(job.a, 1);
    for (var k = 0; k < 3; k++) {
      var cand = withDay((y + k) + '-' + pad(a) + '-01', d);
      if (cand >= t) return cand;
    }
    return t;
  }

  /* Seasonal jobs stay in their usual month: walk the sequence forward. */
  function seasonalDue(job, lastISO) {
    var m = num(job.m, 12);
    if (!job.a) return addMonthsISO(lastISO, m);
    var a = num(job.a, 1), d = num(job.d, 1);
    var y = +lastISO.slice(0, 4) - 1;
    var start = withDay(y + '-' + pad(a) + '-01', d);
    while (addMonthsISO(start, m) <= lastISO) start = addMonthsISO(start, m);
    var due = addMonthsISO(start, m);
    while (due <= lastISO) due = addMonthsISO(due, m);
    return due;
  }

  function dueOf(job) {
    var last = lastDone(job.id);
    if (last) {
      if (job.s && job.a) return seasonalDue(job, last.date);
      var due = addMonthsISO(last.date, num(job.m, 12));
      return job.d ? withDay(due, num(job.d, 1)) : due;
    }
    if (isDate(job.first)) return job.first;
    return firstAnchor(job);
  }

  function jobCost(jobId) {
    var total = 0;
    state.history.forEach(function (h) { if (h.jobId === jobId && typeof h.cost === 'number') total += h.cost; });
    return total;
  }

  function statusOf(due) {
    var days = daysBetween(todayISO(), due);
    if (days < 0) return 'overdue';
    if (days <= 30) return 'soon';
    return 'later';
  }

  function rows() {
    return allJobs().filter(function (j) { return !isHidden(j.id); }).map(function (j) {
      var due = dueOf(j), last = lastDone(j.id);
      return {
        job: j, due: due, last: last, days: daysBetween(todayISO(), due),
        status: statusOf(due), spent: jobCost(j.id)
      };
    });
  }

  var $ = function (id) { return document.getElementById(id); };

  function flash(text) {
    var el = $('note');
    el.textContent = text;
    clearTimeout(flash.t);
    flash.t = setTimeout(function () { el.textContent = ''; }, 2400);
  }

  /* ---------- views ---------- */
  function visibleRows() {
    var v = state.view, list = rows();
    if (v.cat !== 'all') list = list.filter(function (r) { return r.job.cat === v.cat; });
    if (v.status === 'overdue') list = list.filter(function (r) { return r.status === 'overdue'; });
    if (v.status === 'soon') list = list.filter(function (r) { return r.days >= 0 && r.days <= 30; });
    if (v.status === 'season') list = list.filter(function (r) { return r.days <= 90; });
    if (v.q) {
      var q = v.q.toLowerCase();
      list = list.filter(function (r) {
        return (r.job.name + ' ' + catName(r.job.cat) + ' ' + (r.job.how || '') + ' ' + (r.job.why || '')).toLowerCase().indexOf(q) !== -1;
      });
    }
    var sort = v.sort;
    list.sort(function (a, b) {
      if (sort === 'name') return a.job.name.localeCompare(b.job.name);
      if (sort === 'done') {
        if (!a.last && !b.last) return a.due < b.due ? -1 : 1;
        if (!a.last) return 1;
        if (!b.last) return -1;
        return a.last.date < b.last.date ? 1 : a.last.date > b.last.date ? -1 : 0;
      }
      if (sort === 'cost') return b.spent - a.spent || (a.due < b.due ? -1 : 1);
      if (sort === 'cat') {
        var ca = CATS.map(function (c) { return c[0]; }).indexOf(a.job.cat);
        var cb = CATS.map(function (c) { return c[0]; }).indexOf(b.job.cat);
        return ca - cb || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
      }
      return a.due < b.due ? -1 : a.due > b.due ? 1 : a.job.name.localeCompare(b.job.name);
    });
    return list;
  }

  function renderHead() {
    var v = null;
    try {
      v = JSON.parse(localStorage.getItem('houseVault.v1') || sessionStorage.getItem('houseVault.v1') || 'null');
    } catch (e) { v = null; }
    $('houseAddress').textContent = (v && v.address) ? v.address : 'House';
  }

  function renderSummary(all) {
    var late = all.filter(function (r) { return r.status === 'overdue'; });
    var soon = all.filter(function (r) { return r.days >= 0 && r.days <= 30; });
    $('sumOverdue').textContent = late.length;
    $('sumSoon').textContent = soon.length;
    $('sumOverdueWrap').setAttribute('data-zero', late.length ? 'no' : 'yes');
    $('sumSoonWrap').setAttribute('data-zero', soon.length ? 'no' : 'yes');
    var together = late.concat(soon).sort(function (a, b) { return a.due < b.due ? -1 : 1; });
    $('sumList').innerHTML = together.length
      ? together.slice(0, 4).map(function (r) {
          return '<li><span>' + esc(r.job.name) + '</span><em>' + fmtDate(r.due) + '</em></li>';
        }).join('')
      : '<li class="quiet">Nothing due in the next 30 days.</li>';
    $('sumMore').textContent = together.length > 4 ? '+' + (together.length - 4) + ' more' : '';
  }

  function renderChips() {
    var v = state.view, counts = {};
    rows().forEach(function (r) { counts[r.job.cat] = (counts[r.job.cat] || 0) + 1; });
    $('catChips').innerHTML = ['all'].concat(CATS.map(function (c) { return c[0]; })).map(function (id) {
      var label = id === 'all' ? 'All' : catName(id);
      var on = v.cat === id;
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-cat="' + esc(id) + '" aria-pressed="' + on + '">' +
        esc(label) + (id !== 'all' && counts[id] ? ' <b>' + counts[id] + '</b>' : '') + '</button>';
    }).join('');
    var st = [['all', 'Any time'], ['overdue', 'Overdue'], ['soon', 'Next 30 days'], ['season', 'This season']];
    $('statusChips').innerHTML = st.map(function (s) {
      var on = v.status === s[0];
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-status="' + s[0] + '" aria-pressed="' + on + '">' + s[1] + '</button>';
    }).join('');
    $('sortSel').value = v.sort;
  }

  function jobRow(r) {
    var cls = 'job' + (r.status === 'overdue' ? ' is-late' : r.status === 'soon' ? ' is-soon' : '');
    return '<article class="' + cls + '" data-id="' + esc(r.job.id) + '">' +
      '<button type="button" class="tick" data-action="tick" data-id="' + esc(r.job.id) + '" aria-haspopup="dialog" aria-label="Log ' + esc(r.job.name) + ' as done"><span class="box" aria-hidden="true"></span></button>' +
      '<button type="button" class="jobOpen" data-action="job-info" data-id="' + esc(r.job.id) + '" aria-haspopup="dialog">' +
        '<div class="jobMain">' +
          '<h3 class="jobName">' + esc(r.job.name) + '</h3>' +
          '<p class="jobMeta">' + esc(catName(r.job.cat)) + ' <span class="dot">·</span> ' + esc(everyText(r.job)) + '</p>' +
          jobInfoTags(r.job.id) +
        '</div>' +
        '<div class="jobDue"><span class="dueDate">' + fmtDate(r.due) + '</span><span class="dueRel">' + esc(relText(r.days)) + '</span></div>' +
      '</button>' +
    '</article>';
  }

  function renderList(all) {
    var list = visibleRows();
    var head = '<div class="listHead"><h2 class="label">Jobs</h2><span class="listCount">' + list.length + ' of ' + all.length + '</span></div>';
    $('jobList').innerHTML = head + (list.length
      ? '<div class="jobs">' + list.map(jobRow).join('') + '</div>'
      : '<p class="empty">No job matches. Clear a filter or the search.</p>');
  }

  function renderHistory() {
    var h = state.history.slice().sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
    });
    $('histCount').textContent = h.length ? h.length + (h.length === 1 ? ' entry' : ' entries') : '';
    $('historyBody').innerHTML = h.length ? h.map(function (e) {
      var job = jobById(e.jobId);
      var name = e.jobName || (job ? job.name : 'Job');
      return '<div class="hist"><div class="histMain"><div class="histName">' + esc(name) + '</div>' +
        '<div class="histMeta">' + fmtDate(e.date) + (typeof e.cost === 'number' ? ' · ' + money(e.cost) : '') + '</div>' +
        (e.notes ? '<div class="histNote">' + esc(e.notes) + '</div>' : '') + '</div>' +
        '<div class="histBtns"><button type="button" class="iconBtn" data-action="edit-hist" data-id="' + esc(e.id) + '">Edit</button>' +
        '<button type="button" class="iconBtn del" data-action="del-hist" data-id="' + esc(e.id) + '" aria-label="Delete entry">✕</button></div></div>';
    }).join('') : '<p class="empty">Nothing logged yet. Tick a job to start.</p>';
  }

  function renderManage() {
    var all = allJobs();
    var shown = all.filter(function (j) { return !isHidden(j.id); });
    var hidden = all.filter(function (j) { return isHidden(j.id); });
    function line(j, isHiddenJob) {
      return '<div class="mng"><div class="mngMain"><span class="mngName">' + esc(j.name) + '</span>' +
        '<span class="mngMeta">' + esc(catName(j.cat)) + ' · ' + esc(everyText(j)) + '</span></div>' +
        '<div class="mngBtns">' +
          '<button type="button" class="iconBtn" data-action="edit-job" data-id="' + esc(j.id) + '">Edit</button>' +
          (isHiddenJob
            ? '<button type="button" class="iconBtn" data-action="show-job" data-id="' + esc(j.id) + '">Show</button>'
            : '<button type="button" class="iconBtn del" data-action="hide-job" data-id="' + esc(j.id) + '">Hide</button>') +
        '</div></div>';
    }
    $('manageBody').innerHTML =
      shown.map(function (j) { return line(j, false); }).join('') +
      (hidden.length ? '<p class="mngHead">Hidden</p>' + hidden.map(function (j) { return line(j, true); }).join('') : '');
    $('manageCount').textContent = shown.length + ' shown';
  }

  function renderFacts() {
    $('factsBody').innerHTML = FACTS.map(function (f) {
      return '<label class="fact"><span>' + esc(f[1]) + '</span>' +
        '<input type="text" data-fact="' + esc(f[0]) + '" value="' + esc(state.facts[f[0]] || '') + '" placeholder="' + esc(f[2]) + '"></label>';
    }).join('');
  }

  function renderData() {
    $('dataStats').textContent = state.history.length + ' service entries stored. ' +
      (state.custom.length ? state.custom.length + ' custom jobs. ' : '') +
      'Export before you change phones.';
  }

  function renderAll() {
    var all = rows();
    renderHead();
    renderSummary(all);
    renderChips();
    renderList(all);
    renderHistory();
    renderManage();
    renderFacts();
    renderData();
    renderRemind();
    renderAddJob();
  }

  /* ---------- log dialog ---------- */
  var dlg = $('jobDialog');
  var mode = { kind: null, jobId: null, histId: null };

  function openLog(job) {
    mode = { kind: 'new', jobId: job.id, histId: null };
    $('dlgTitle').textContent = 'Mark it done';
    $('dlgTask').textContent = job.name;
    $('dlgDate').value = todayISO();
    $('dlgCost').value = '';
    $('dlgNotes').value = '';
    $('dlgDelete').hidden = true;
    $('dlgSave').textContent = 'Save';
    dlg.showModal();
  }

  function openEditHist(entry) {
    mode = { kind: 'edit', jobId: entry.jobId, histId: entry.id };
    $('dlgTitle').textContent = 'Edit entry';
    $('dlgTask').textContent = entry.jobName || 'Job';
    $('dlgDate').value = entry.date;
    $('dlgCost').value = typeof entry.cost === 'number' ? entry.cost : '';
    $('dlgNotes').value = entry.notes || '';
    $('dlgDelete').hidden = false;
    $('dlgSave').textContent = 'Save change';
    dlg.showModal();
  }

  $('dlgCancel').addEventListener('click', function () { dlg.close(); });

  $('jobForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var date = isDate($('dlgDate').value) ? $('dlgDate').value : todayISO();
    var costRaw = $('dlgCost').value.trim(), cost = null;
    if (costRaw !== '') {
      var p = parseFloat(costRaw);
      if (isFinite(p) && p >= 0) cost = Math.round(p * 100) / 100;
    }
    var notes = $('dlgNotes').value.trim();
    if (mode.kind === 'new') {
      var job = jobById(mode.jobId);
      if (!job) return;
      state.history.push({ id: uid(), jobId: job.id, jobName: job.name, date: date, cost: cost, notes: notes });
    } else {
      state.history.forEach(function (h) {
        if (h.id === mode.histId) { h.date = date; h.cost = cost; h.notes = notes; }
      });
    }
    save();
    dlg.close();
    renderAll();
    flash(mode.kind === 'new' ? 'Saved. The next date moved.' : 'Entry updated');
  });

  $('dlgDelete').addEventListener('click', function () {
    if (!mode.histId) return;
    if (!confirm('Delete this entry?')) return;
    markDeleted('h', mode.histId);
    state.history = state.history.filter(function (h) { return h.id !== mode.histId; });
    save();
    dlg.close();
    renderAll();
    flash('Entry deleted');
  });

  /* ---------- job editor ---------- */
  var edlg = $('editDialog');
  var editing = { id: null };

  function fillCats(sel, value) {
    sel.innerHTML = CATS.map(function (c) {
      return '<option value="' + c[0] + '">' + esc(c[1]) + '</option>';
    }).join('');
    sel.value = value;
  }
  function fillMonths(sel, value) {
    sel.innerHTML = '<option value="0">No set month</option>' + MONTHS.map(function (m, i) {
      return '<option value="' + (i + 1) + '">' + m + '</option>';
    }).join('');
    sel.value = String(value || 0);
  }

  function openJobEditor(job) {
    editing.id = job ? job.id : null;
    $('edTitle').textContent = job ? 'Edit job' : 'New job';
    $('edName').value = job ? job.name : '';
    fillCats($('edCat'), job ? job.cat : 'hvac');
    $('edEvery').value = job ? num(job.m, 12) : 12;
    fillMonths($('edMonth'), job ? (job.a || 0) : 0);
    $('edFirst').value = job && job.first ? job.first : todayISO();
    $('edFirstWrap').hidden = !!job;
    $('edWhy').value = job ? (job.why || '') : '';
    $('edCost').value = job ? (job.cost || '') : '';
    $('edHow').value = job ? (job.how || '') : '';
    $('edHide').hidden = !job;
    $('edDelete').hidden = !(job && !job.builtin);
    edlg.showModal();
  }

  $('edCancel').addEventListener('click', function () { edlg.close(); });

  $('editForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('edName').value.trim();
    if (!name) { $('edName').focus(); return; }
    var data = {
      name: name,
      cat: $('edCat').value,
      m: Math.max(1, num($('edEvery').value, 12)),
      a: num($('edMonth').value, 0) || 0,
      why: $('edWhy').value.trim(),
      cost: $('edCost').value.trim(),
      how: $('edHow').value.trim()
    };
    if (editing.id && jobById(editing.id).builtin) {
      state.edits[editing.id] = data;
    } else if (editing.id) {
      state.custom.forEach(function (j) {
        if (j.id === editing.id) {
          j.name = data.name; j.cat = data.cat; j.m = data.m; j.a = data.a;
          j.why = data.why; j.cost = data.cost; j.how = data.how;
        }
      });
    } else {
      state.custom.push({
        id: 'c-' + uid(), name: data.name, cat: data.cat, m: data.m, a: data.a || 1,
        first: isDate($('edFirst').value) ? $('edFirst').value : todayISO(),
        why: data.why, cost: data.cost, how: data.how
      });
    }
    save();
    edlg.close();
    renderAll();
    flash('Job saved');
  });

  $('edHide').addEventListener('click', function () {
    if (!editing.id) return;
    hideJob(editing.id);
    edlg.close();
    renderAll();
    flash('Job hidden. You can bring it back in Jobs and custom items.');
  });

  $('edDelete').addEventListener('click', function () {
    if (!editing.id) return;
    if (!confirm('Delete this custom job? Its history stays in the log.')) return;
    markDeleted('c', editing.id);
    state.custom = state.custom.filter(function (j) { return j.id !== editing.id; });
    state.hidden = state.hidden.filter(function (x) { return x !== editing.id; });
    save();
    edlg.close();
    renderAll();
    flash('Job deleted');
  });

  function hideJob(id) {
    if (isHidden(id)) return;
    state.hidden.push(id);
    save();
  }

  /* ---------- job details dialog ---------- */
  var infoDlg = $('jobInfoDialog');
  var infoKey = null;

  function renderNotePreview() {
    var text = $('jiNotes').value.trim();
    var box = $('jiPreview');
    if (!text) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<span class="notePrevLbl">Shown like this</span>' + linkify(text).replace(/\n/g, '<br>');
  }

  function openJobInfo(job) {
    infoKey = job.id;
    var info = getJobInfo(infoKey);
    $('jiTitle').textContent = 'Job details';
    $('jiJob').textContent = job.name;
    $('jiCost').value = typeof info.cost === 'number' ? info.cost : '';
    $('jiNotes').value = info.notes || '';
    renderNotePreview();
    infoDlg.showModal();
  }

  $('jiNotes').addEventListener('input', renderNotePreview);
  $('jiCancel').addEventListener('click', function () { infoDlg.close(); });

  $('jobInfoForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!infoKey) return;
    var costRaw = $('jiCost').value.trim(), cost = null;
    if (costRaw !== '') {
      var p = parseFloat(costRaw);
      if (isFinite(p) && p >= 0) cost = Math.round(p * 100) / 100;
    }
    var notes = $('jiNotes').value.trim();
    if (!state.jobInfo) state.jobInfo = {};
    state.jobInfo[infoKey] = { cost: cost, notes: notes, updatedAt: Date.now() };
    save();
    infoDlg.close();
    renderAll();
    flash('Job details saved');
  });

  /* ---------- print ---------- */
  var printMode = 'checklist';

  function printChecklist() {
    var list = rows().filter(function (r) { return r.days <= 90; }).sort(function (a, b) { return a.due < b.due ? -1 : 1; });
    var html = '<section class="sheet"><h1>House checklist</h1>' +
      '<p class="sheetSub">Jobs due in the next 90 days · printed ' + fmtDate(todayISO()) + '</p>' +
      '<table class="printTable"><thead><tr><th class="cBox"></th><th>Job</th><th>Area</th><th>Due</th><th>Done</th><th>Cost</th></tr></thead><tbody>' +
      (list.length ? list.map(function (r) {
        return '<tr><td class="cBox"><span class="pbox"></span></td>' +
          '<td><b>' + esc(r.job.name) + '</b><div class="pnote">' + esc(r.job.how || '') + '</div></td>' +
          '<td>' + esc(catName(r.job.cat)) + '</td>' +
          '<td class="mono">' + fmtDate(r.due) + '</td>' +
          '<td class="fill"></td><td class="fill"></td></tr>';
      }).join('') : '<tr><td colspan="6">Nothing due in the next 90 days.</td></tr>') +
      '</tbody></table><p class="sheetFoot">Wappoo workshop — house upkeep</p></section>';
    doPrint(html);
  }

  function printLog() {
    var h = state.history.slice().sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    });
    var total = 0;
    h.forEach(function (e) { if (typeof e.cost === 'number') total += e.cost; });
    var html = '<section class="sheet"><h1>House maintenance log</h1>' +
      '<p class="sheetSub">Printed ' + fmtDate(todayISO()) + ' · ' + h.length + (h.length === 1 ? ' entry' : ' entries') + '</p>' +
      '<table class="printTable"><thead><tr><th>Date</th><th>Job</th><th>Notes</th><th class="right">Cost</th></tr></thead><tbody>' +
      (h.length ? h.map(function (e) {
        var job = jobById(e.jobId);
        return '<tr><td class="mono">' + fmtDate(e.date) + '</td><td>' + esc(e.jobName || (job ? job.name : '')) +
          '</td><td>' + esc(e.notes || '') + '</td><td class="right mono">' + (typeof e.cost === 'number' ? money(e.cost) : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="4">No entries yet.</td></tr>') +
      '</tbody></table><p class="sheetFoot">Parts and work recorded: ' + money(total) + '</p></section>';
    doPrint(html);
  }

  function doPrint(html) {
    $('printOut').innerHTML = html;
    document.body.classList.add('printing');
    var done = function () {
      document.body.classList.remove('printing');
      window.removeEventListener('afterprint', done);
      clearTimeout(done.t);
    };
    window.addEventListener('afterprint', done);
    done.t = setTimeout(done, 60000);
    window.print();
  }

  /* ---------- monthly email ---------- */
  var REMIND = 'houseReminder.v1';
  var REMIND_TO = 'will102.mail@gmail.com';
  var pushTimer = null;

  function remindCfg() {
    try {
      var v = JSON.parse(localStorage.getItem(REMIND) || '{}');
      return { url: typeof v.url === 'string' ? v.url : '', synced: typeof v.synced === 'string' ? v.synced : '' };
    } catch (e) { return { url: '', synced: '' }; }
  }
  function saveRemind(cfg) {
    try { localStorage.setItem(REMIND, JSON.stringify(cfg)); } catch (e) {}
  }

  function reminderPayload() {
    var jobs = rows().map(function (r) {
      return { name: r.job.name, category: catName(r.job.cat), dueDate: r.due, every: everyText(r.job) };
    });
    return { email: REMIND_TO, place: 'house', jobs: jobs };
  }

  function pushReminder(sendNow) {
    var cfg = remindCfg();
    if (!cfg.url) return false;
    var body = reminderPayload();
    if (sendNow) body.sendNow = true;
    try {
      fetch(cfg.url, {
        method: 'POST', mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body), keepalive: true
      }).catch(function () {});
    } catch (e) { return false; }
    if (!sendNow) { cfg.synced = todayISO(); saveRemind(cfg); }
    return true;
  }

  function queuePush() {
    if (!remindCfg().url) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { if (pushReminder(false)) renderRemind(); }, 4000);
  }

  function renderRemind() {
    var cfg = remindCfg(), inp = $('remindUrl');
    if (!inp) return;
    if (document.activeElement !== inp) inp.value = cfg.url;
    $('remindCount').textContent = cfg.url ? 'on' : 'off';
    $('remindNote').textContent = cfg.url
      ? 'Linked to the script. ' + (cfg.synced ? 'Last list sent ' + fmtDate(cfg.synced) + '.' : 'The list is sent when you save a change.')
      : 'Not linked yet. Copy the script, run it once, then paste the web app link here.';
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      ok ? resolve() : reject(new Error('copy failed'));
    });
  }

  $('copyScript').addEventListener('click', function () {
    fetch('reminder.gs', { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(copyText)
      .then(function () { $('remindNote').textContent = 'Script copied. Paste it into script.new.'; })
      .catch(function () { $('remindNote').textContent = 'Could not copy. Open reminder.gs on GitHub and copy it.'; });
  });

  $('remindSave').addEventListener('click', function () {
    var url = $('remindUrl').value.trim(), cfg = remindCfg();
    if (url && !/^https:\/\/script\.google\.com\/macros\/s\/[^\s/]+\/exec$/.test(url)) {
      $('remindNote').textContent = 'That is not a web app link. Copy the link that ends in /exec.';
      return;
    }
    cfg.url = url;
    saveRemind(cfg);
    if (url) pushReminder(false);
    renderRemind();
    flash(url ? 'Email link saved' : 'Email link removed');
  });

  $('remindNow').addEventListener('click', function () {
    var cfg = remindCfg();
    if (!cfg.url) { $('remindNote').textContent = 'Save the web app link first.'; return; }
    pushReminder(true);
    $('remindNote').textContent = 'Sent. Check ' + REMIND_TO + '. It can take a minute.';
  });

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action],[data-cat],[data-status]');
    if (!el) return;

    if (el.hasAttribute('data-cat')) {
      state.view.cat = el.getAttribute('data-cat');
      save();
      renderChips();
      renderList(rows());
      return;
    }
    if (el.hasAttribute('data-status')) {
      state.view.status = el.getAttribute('data-status');
      save();
      renderChips();
      renderList(rows());
      return;
    }

    var action = el.getAttribute('data-action'), id = el.getAttribute('data-id');
    if (action === 'tick') {
      var job = jobById(id);
      if (job) openLog(job);
    } else if (action === 'job-info') {
      var jInfo = jobById(id);
      if (jInfo) openJobInfo(jInfo);
    } else if (action === 'edit-hist') {
      var entry = state.history.filter(function (h) { return h.id === id; })[0];
      if (entry) openEditHist(entry);
    } else if (action === 'del-hist') {
      if (!confirm('Delete this entry?')) return;
      markDeleted('h', id);
      state.history = state.history.filter(function (h) { return h.id !== id; });
      save();
      renderAll();
      flash('Entry deleted');
    } else if (action === 'edit-job') {
      var j = jobById(id);
      if (j) openJobEditor(j);
    } else if (action === 'hide-job') {
      hideJob(id);
      renderAll();
      flash('Job hidden');
    } else if (action === 'show-job') {
      state.hidden = state.hidden.filter(function (x) { return x !== id; });
      save();
      renderAll();
      flash('Job shown again');
    } else if (action === 'print-checklist') {
      printChecklist();
    } else if (action === 'print-log') {
      printLog();
    }
  });

  $('q').addEventListener('input', function () {
    state.view.q = this.value;
    save();
    renderList(rows());
  });

  $('sortSel').addEventListener('change', function () {
    state.view.sort = this.value;
    save();
    renderList(rows());
  });

  $('addJob').addEventListener('change', function () {
    var v = this.value;
    this.value = '';
    if (!v) return;
    if (v === '__new') { openJobEditor(null); return; }
    state.hidden = state.hidden.filter(function (x) { return x !== v; });
    save();
    renderAll();
    flash('Job added back');
  });

  document.addEventListener('input', function (e) {
    var f = e.target.getAttribute && e.target.getAttribute('data-fact');
    if (!f) return;
    state.facts[f] = e.target.value;
    save();
  });

  /* ---------- export / import ---------- */
  $('exportBtn').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'house-upkeep-' + todayISO() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    flash('Exported');
  });

  $('importBtn').addEventListener('click', function () { $('importFile').click(); });

  $('importFile').addEventListener('change', function () {
    var file = this.files && this.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result)); }
      catch (err) { alert('That file is not valid JSON.'); return; }
      if (!data || typeof data !== 'object' || !Array.isArray(data.history)) {
        alert('That file is not a house upkeep backup.'); return;
      }
      if (!confirm('Import ' + data.history.length + ' entries? This replaces the data on this device.')) return;
      localStorage.setItem(STORE, JSON.stringify(data));
      state = load();
      renderAll();
      flash('Imported');
    };
    reader.readAsText(file);
    this.value = '';
  });

  /* ---------- add job select ---------- */
  function renderAddJob() {
    var hidden = allJobs().filter(function (j) { return isHidden(j.id); });
    var opts = '<option value="">Pick a job to add…</option><option value="__new">+ Add a custom job…</option>';
    if (hidden.length) {
      opts += '<optgroup label="Not tracked">' + hidden.map(function (j) {
        return '<option value="' + esc(j.id) + '">' + esc(j.name) + '</option>';
      }).join('') + '</optgroup>';
    }
    $('addJob').innerHTML = opts;
  }

  /* ---------- start ---------- */
  /* The sync module calls this after a merge so the lists repaint in place,
     with no page reload. */
  window.MaintApp = {
    reload: function () {
      state = load();
      renderAll();
    }
  };

  $('q').value = state.view.q;
  renderAll();
  setTimeout(function () { if (pushReminder(false)) renderRemind(); }, 2500);
})();
