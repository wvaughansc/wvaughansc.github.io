/* Old Tundra and Odyssey definitions, kept only for the one-time import.
   No other user sees these cars. The old pages still hold the live copies. */
window.CarLegacy = (function () {
  'use strict';
  var DEFS = {
  "tundra": {
    "id": "tundra",
    "short": "Tundra",
    "name": "2013 Toyota Tundra",
    "year": "2013",
    "detail": "4.6L V8 · 2WD · Double Cab",
    "tag": "",
    "vin": "",
    "severe": "Mostly short trips under 5 miles, towing, heavy loads, long idling, or dusty roads.",
    "specs": [
      [
        "Engine",
        "4.6L V8, 1UR-FE"
      ],
      [
        "Drive",
        "2WD, 6-speed automatic"
      ],
      [
        "Oil grade",
        "SAE 0W-20 (ILSAC GF-5)"
      ],
      [
        "Oil capacity",
        "7.9 qt with filter (7.5 qt without)"
      ],
      [
        "Oil filter",
        "Toyota 04152-YZZA4 (cartridge element)"
      ],
      [
        "Front rotors",
        "13.9 in (354 mm)"
      ],
      [
        "Rear rotors",
        "13.6 in (345 mm)"
      ],
      [
        "Lug pattern",
        "5 lug"
      ],
      [
        "Coolant",
        "Toyota Super Long Life, 50/50 premix"
      ]
    ],
    "tasks": [
      {
        "id": "oil",
        "name": "Engine oil & filter",
        "src": "Toyota guide",
        "miles": 5000,
        "months": 6,
        "sevMiles": 5000,
        "sevMonths": 6,
        "note": "0W-20, 7.9 qt with filter. Toyota 04152-YZZA4 cartridge element. Will chose 5,000 mi / 6 mo changes.",
        "cost": "≈ $45 parts"
      },
      {
        "id": "rotate",
        "name": "Tire rotation",
        "src": "Toyota guide",
        "miles": 5000,
        "months": 6,
        "note": "5 lug. Torque 83 ft-lb.",
        "cost": "free–$25"
      },
      {
        "id": "brakes",
        "name": "Brake inspection",
        "src": "Toyota guide",
        "miles": 5000,
        "months": 6,
        "note": "Visual check of pads and discs. Measure thickness and disc runout at the 30,000 mi services.",
        "cost": "$0"
      },
      {
        "id": "airfilter",
        "name": "Engine air filter",
        "src": "Toyota guide",
        "miles": 30000,
        "months": 36,
        "note": "Change at 30,000 mi / 36 mo. Inspect at 15,000 mi and change sooner on dusty roads.",
        "cost": "≈ $25"
      },
      {
        "id": "cabin",
        "name": "Cabin air filter",
        "src": "Toyota guide",
        "miles": 30000,
        "months": 36,
        "note": "Change at 30,000 mi / 36 mo. Inspect or clean at 15,000 mi.",
        "cost": "≈ $20"
      },
      {
        "id": "coolant",
        "name": "Engine coolant",
        "src": "Toyota guide",
        "firstMiles": 100000,
        "firstMonths": 120,
        "miles": 50000,
        "months": 60,
        "note": "First change at 100,000 mi / 120 mo. Then every 50,000 mi / 60 mo. Inspect at every 15,000 mi visit.",
        "cost": "≈ $40"
      },
      {
        "id": "plugs",
        "name": "Spark plugs",
        "src": "Toyota guide",
        "miles": 120000,
        "months": 144,
        "note": "Covered by the emissions warranty schedule.",
        "cost": "≈ $70"
      },
      {
        "id": "belt",
        "name": "Drive belt — inspect",
        "src": "Toyota guide",
        "firstMiles": 60000,
        "firstMonths": 72,
        "miles": 15000,
        "months": 18,
        "note": "First inspect at 60,000 mi / 72 mo, then every 15,000 mi / 18 mo. Replace if worn or cracked.",
        "cost": "≈ $45 if replaced"
      },
      {
        "id": "atf",
        "name": "Transmission fluid",
        "src": "Toyota guide",
        "miles": 60000,
        "months": 72,
        "sevMiles": 60000,
        "sevMonths": 72,
        "note": "Drain and refill every 60,000 mi / 72 mo.",
        "sevNote": "Towing: same 60,000 mi / 72 mo drain and refill.",
        "cost": "≈ $60 fluid"
      },
      {
        "id": "diff",
        "name": "Rear differential oil",
        "src": "Toyota guide",
        "miles": 30000,
        "months": 36,
        "sevMiles": 30000,
        "sevMonths": 36,
        "note": "Change every 30,000 mi / 36 mo.",
        "sevNote": "Towing: same 30,000 mi / 36 mo change.",
        "cost": "≈ $25"
      },
      {
        "id": "brakefluid",
        "name": "Brake fluid",
        "src": "Reminder",
        "months": 30,
        "note": "Toyota prints no brake fluid interval for this truck. Will chose every 30 months (about 2-3 years).",
        "warning": true,
        "cost": "≈ $15"
      },
      {
        "id": "sticker",
        "name": "Clemson year sticker (property tax)",
        "src": "To do",
        "once": true,
        "note": "Open item you keep meaning to do."
      },
      {
        "id": "airpump",
        "name": "AIR pump / secondary air injection",
        "src": "To do",
        "once": true,
        "note": "Open item: replace the secondary air injection pump."
      }
    ]
  },
  "odyssey": {
    "id": "odyssey",
    "short": "Odyssey",
    "name": "2012 Honda Odyssey",
    "year": "2012",
    "detail": "3.5L V6 · Touring Elite · 6-speed automatic",
    "tag": "",
    "vin": "",
    "severe": "Mostly short trips, towing, stop-and-go traffic, dust or soot in the air, or very hot or very cold weather.",
    "specs": [
      [
        "Engine",
        "3.5L V6, J35Z8"
      ],
      [
        "Drive",
        "Front wheel drive, 6-speed automatic"
      ],
      [
        "Trim",
        "Touring Elite"
      ],
      [
        "Oil grade",
        "SAE 0W-20"
      ],
      [
        "Oil capacity",
        "4.5 qt with filter (4.2 qt without)"
      ],
      [
        "Oil filter",
        "Honda 15400-PLM-A02 (spin-on)"
      ],
      [
        "Timing belt",
        "Yes — belt and water pump"
      ],
      [
        "Coolant",
        "Honda Long Life Type 2, 50/50 premix"
      ],
      [
        "Transmission fluid",
        "Honda ATF DW-1, 3.6 qt (Touring)"
      ],
      [
        "Spark plugs",
        "NGK DILZKR7A11G"
      ]
    ],
    "tasks": [
      {
        "id": "oil",
        "name": "Engine oil & filter",
        "src": "Minder A/B",
        "miles": 5000,
        "months": 6,
        "note": "0W-20, 4.5 qt with filter. Honda 15400-PLM-A02 spin-on. Will chose 5,000 mi / 6 mo changes, below the Minder.",
        "cost": "≈ $35 parts"
      },
      {
        "id": "rotate",
        "name": "Tire rotation",
        "src": "Minder 1",
        "miles": 5000,
        "months": 6,
        "note": "Check pressure and tread too.",
        "cost": "free–$25"
      },
      {
        "id": "airfilter",
        "name": "Engine air cleaner",
        "src": "Minder 2",
        "miles": 30000,
        "sevMiles": 15000,
        "note": "Change at 30,000 mi. Inspect at 15,000 mi; dusty roads: every 15,000 mi per the manual, use the Severe switch.",
        "cost": "≈ $20"
      },
      {
        "id": "cabin",
        "name": "Dust & pollen filter",
        "src": "Minder 2",
        "miles": 30000,
        "sevMiles": 15000,
        "note": "Change at 30,000 mi; inspect or clean at 15,000 mi. Sooty city air: every 15,000 mi per the manual, use the Severe switch.",
        "cost": "≈ $18"
      },
      {
        "id": "belt",
        "name": "Drive belt — inspect",
        "src": "Minder 2",
        "firstMiles": 60000,
        "firstMonths": 72,
        "miles": 15000,
        "months": 18,
        "note": "First inspect at 60,000 mi / 72 mo, then every 15,000 mi / 18 mo. Replace if cracked or glazed.",
        "cost": "≈ $40 if replaced"
      },
      {
        "id": "brakes",
        "name": "Brake inspection",
        "src": "Minder B",
        "miles": 10000,
        "months": 6,
        "note": "Front and rear pads, parking brake adjustment, brake hoses and lines.",
        "cost": "$0"
      },
      {
        "id": "atf",
        "name": "Transmission fluid (ATF DW-1)",
        "src": "Minder 3",
        "miles": 60000,
        "note": "Drain and refill with Honda ATF DW-1, 3.6 qt on the Touring.",
        "cost": "≈ $45"
      },
      {
        "id": "timing",
        "name": "Timing belt & water pump",
        "src": "Minder 4",
        "miles": 105000,
        "sevMiles": 60000,
        "note": "The Minder schedules this; the manual prints no fixed mileage. Very hot or very cold climates: every 60,000 mi. Do the water pump and tensioner with it.",
        "cost": "≈ $220 parts"
      },
      {
        "id": "plugs",
        "name": "Spark plugs",
        "src": "Minder 4",
        "miles": 105000,
        "note": "NGK DILZKR7A11G. Set with the timing belt service. Valve clearance check comes with this service.",
        "cost": "≈ $90"
      },
      {
        "id": "coolant",
        "name": "Engine coolant (Type 2)",
        "src": "Minder 5",
        "firstMiles": 100000,
        "firstMonths": 120,
        "miles": 50000,
        "months": 60,
        "note": "Honda Long Life Type 2, premixed. First at 100,000 mi / 10 yr, then every 50,000 mi / 5 yr.",
        "cost": "≈ $35"
      },
      {
        "id": "brakefluid",
        "name": "Brake fluid",
        "src": "Honda manual",
        "months": 30,
        "note": "Honda says every 3 years. Will chose every 30 months, independent of the Minder. DOT 3.",
        "cost": "≈ $15"
      }
    ]
  }
};
  var PARTS = {
  "tundra": {
    "id": "tundra",
    "tab": "2013 Tundra",
    "name": "2013 Toyota Tundra",
    "detail": "4.6L V8 · 2WD · Double Cab",
    "vin": "",
    "parts": [
      [
        "Engine",
        "Serpentine drive belt",
        "90916-A2033",
        "Runs the alternator and A/C. Inspect at 60,000 mi, then every 15,000; replace if cracked."
      ],
      [
        "Engine",
        "Engine oil (spec, no part number)",
        "SAE 0W-20",
        "7.9 qt with filter. Change with the oil filter."
      ],
      [
        "Filters",
        "Oil filter (cartridge element)",
        "04152-YZZA4",
        "Every oil change: 10,000 mi normal, 5,000 mi severe."
      ],
      [
        "Filters",
        "Engine air filter",
        "17801-0S010",
        "Replace every 30,000 mi or 36 months."
      ],
      [
        "Filters",
        "Cabin air filter",
        "87139-07010",
        "Replace at 30,000 mi or 36 months. Toyota’s chart lists this number; some catalogs show 87139-50100, so compare with the old filter.",
        "check the old filter"
      ],
      [
        "Ignition",
        "Spark plug, iridium (8 needed)",
        "90919-01191",
        "NGK SK20HR11. Replace at 120,000 mi or 144 months."
      ],
      [
        "Fuel",
        "Fuel filter",
        null,
        "Toyota lists no serviceable fuel filter for this truck; the filter sits in the tank. Ask the dealer with the VIN.",
        "check at dealer"
      ],
      [
        "Cooling",
        "Coolant, Super Long Life premix",
        "00272-SLLC2",
        "First change at 100,000 mi or 10 years, then every 50,000 mi or 5 years."
      ],
      [
        "Cooling",
        "Thermostat with water inlet",
        "16031-0S010",
        "Opens coolant to the radiator. Replace only on overheating or code P0128."
      ],
      [
        "Transmission",
        "Automatic transmission fluid WS",
        "00289-ATFWS",
        "6-speed automatic. Inspect at 30,000 mi; when towing, replace every 60,000 mi."
      ],
      [
        "Transmission",
        "Rear differential gear oil 75W-85 GL-5",
        "08885-02506",
        "2WD rear axle. Inspect every 15,000 mi; when towing, replace every 30,000 mi."
      ],
      [
        "Brakes",
        "Front brake pads",
        "04465-0C020",
        "Inspect every 5,000 mi; replace at the wear limit."
      ],
      [
        "Brakes",
        "Front rotor 13.9 in (each, 2 needed)",
        "43512-0C020",
        "Replace when below the thickness limit or warped."
      ],
      [
        "Brakes",
        "Rear brake pads",
        "04466-0C010",
        "Inspect every 5,000 mi."
      ],
      [
        "Brakes",
        "Rear rotor 13.6 in (each, 2 needed)",
        "42431-0C011",
        "Replace when below the thickness limit or warped."
      ],
      [
        "Suspension and steering",
        "Ball joints, tie rod ends, shocks",
        null,
        "No part number confirmed here. Ask the dealer with the VIN.",
        "check at dealer"
      ],
      [
        "Electrical and battery",
        "Battery, group 24F (575 CCA)",
        "00544-24F60-575",
        "Test every year. Group 27F is the Toyota heavy-duty option: 00544-27F60-710 (710 CCA)."
      ],
      [
        "Body and wipers",
        "Wiper blade, driver",
        "85222-0C030",
        "Whole blade assembly, about once a year."
      ],
      [
        "Body and wipers",
        "Wiper blade, passenger",
        "85212-0C030",
        "Whole blade assembly, about once a year."
      ],
      [
        "Tires and wheels",
        "Tires and wheels",
        null,
        "5 lug wheels. Use the tire size on the driver’s door placard.",
        "check at dealer"
      ]
    ]
  },
  "odyssey": {
    "id": "odyssey",
    "tab": "2012 Odyssey",
    "name": "2012 Honda Odyssey",
    "detail": "3.5L V6 · Touring Elite",
    "vin": "",
    "parts": [
      [
        "Engine",
        "Timing belt",
        "14400-RCA-A01",
        "Minder code 4, about 105,000 mi. Replace the water pump and tensioner at the same time."
      ],
      [
        "Engine",
        "Water pump",
        "19200-RDV-J01",
        "Do it with the timing belt."
      ],
      [
        "Engine",
        "Timing belt tensioner",
        "14520-RCA-A01",
        "Do it with the timing belt."
      ],
      [
        "Engine",
        "Drive belt",
        "56992-RV0-A05",
        "Inspect at the Minder 2 service; replace if cracked or glazed."
      ],
      [
        "Filters",
        "Oil filter (spin-on)",
        "15400-PLM-A02",
        "Every oil change."
      ],
      [
        "Filters",
        "Engine air cleaner element",
        "17220-RV0-A00",
        "Minder code 2, about 30,000 mi; 15,000 mi on dusty roads."
      ],
      [
        "Filters",
        "Dust and pollen filter",
        "80292-TZ3-A41",
        "Minder code 2, about 30,000 mi; 15,000 mi in sooty city air."
      ],
      [
        "Ignition",
        "Spark plug (6 needed)",
        "12290-R71-L01",
        "NGK DILZKR7A11G. Minder code 4, about 105,000 mi."
      ],
      [
        "Fuel",
        "Fuel filter",
        null,
        "Honda lists no serviceable fuel filter interval; the filter is in the tank. Ask the dealer with the VIN.",
        "check at dealer"
      ],
      [
        "Cooling",
        "Coolant, Long Life Type 2 premix",
        "OL999-9011",
        "Minder code 5. First change at 100,000 mi or 10 years, then every 50,000 mi or 5 years."
      ],
      [
        "Cooling",
        "Thermostat assembly",
        "19301-P8E-A10",
        "Replace only if it sticks open or the engine overheats."
      ],
      [
        "Transmission",
        "Automatic transmission fluid DW-1",
        "08200-9008",
        "Minder code 3. 3.6 qt for the Touring. Never mix with other fluid."
      ],
      [
        "Transmission",
        "Power steering fluid",
        "08206-9002",
        "Check at each fill; no change interval. Honda lists this number as discontinued, so ask the dealer what replaces it.",
        "check at dealer"
      ],
      [
        "Brakes",
        "Front brake pads",
        "45022-TK8-A01",
        "Inspect at every B service; replace at the wear limit."
      ],
      [
        "Brakes",
        "Front rotor (each, 2 needed)",
        "45251-TK8-A02",
        "Replace on the thickness or runout limit."
      ],
      [
        "Brakes",
        "Rear brake pads",
        "43022-TK8-A01",
        "Inspect at every B service."
      ],
      [
        "Brakes",
        "Rear rotor (each, 2 needed)",
        "42510-TK8-A01",
        "Replace on the thickness limit."
      ],
      [
        "Suspension and steering",
        "Ball joints, tie rod ends, struts",
        null,
        "No part number confirmed here. Ask the dealer with the VIN.",
        "check at dealer"
      ],
      [
        "Electrical and battery",
        "Battery, group 24F (630 CCA)",
        "31500-TK8-A2100M",
        "Test every year."
      ],
      [
        "Body and wipers",
        "Wiper blade, driver 26 in",
        "76620-SHJ-A01",
        "Whole blade about once a year; refill 76622-SDA-A01."
      ],
      [
        "Body and wipers",
        "Wiper blade, passenger 22 in",
        "76630-SHJ-A01",
        "Whole blade about once a year; refill 76632-SHJ-A01."
      ],
      [
        "Body and wipers",
        "Wiper blade, rear 16 in",
        "76730-TK8-A21",
        "Whole blade; refill 76622-S3Y-A01."
      ],
      [
        "Tires and wheels",
        "Tires and wheels",
        null,
        "Use the tire size on the driver’s door placard.",
        "check at dealer"
      ]
    ]
  }
};
  var PARTS_SOURCE = "Part numbers checked in December 2026 against Toyota's published parts charts (toyotapartsandservice.com), autoparts.toyota.com, and Honda OEM catalog pages (hondapartsnow.com, honda.oempartsonline.com). Always confirm the number by VIN at the counter before you buy.";
  var FOOTER = "Intervals from the 2013 Toyota Tundra Warranty & Maintenance Guide (T-MMS-13Tundra) and the 2012 Honda Odyssey owner's manual (Maintenance Minder), with Will's own choices where marked.";
  var ORDER = ['tundra', 'odyssey'];

  function uid(prefix) { return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function num(v, d) { var n = parseInt(v, 10); return isNaN(n) ? d : n; }
  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  function readVault() {
    try {
      var raw = localStorage.getItem('carVault.v1') || sessionStorage.getItem('carVault.v1') || '';
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function convert(oldState, vault) {
    if (!oldState || typeof oldState !== 'object' || !oldState.cars) return null;
    vault = vault && typeof vault === 'object' ? vault : {};
    var now = Date.now();
    var out = { version: 2, lastCar: '', cars: {}, _deleted: { c: [], h: [], o: [], p: [], j: [] }, updatedAt: now };
    ORDER.forEach(function (id) {
      var def = DEFS[id], old = oldState.cars[id], pdef = PARTS[id];
      if (!def || !old) return;
      var v = vault[id] && typeof vault[id] === 'object' ? vault[id] : {};
      var detail = String(def.detail || '').split(' · ');
      var vehicle = {
        year: String(def.year || ''),
        make: String(def.name || '').replace(/^\d{4}\s+/, '').split(' ')[0] || '',
        model: String(def.name || '').replace(/^\d{4}\s+\S+\s+/, ''),
        trim: id === 'odyssey' ? 'Touring Elite' : (detail[2] || ''),
        engine: detail[0] || '',
        drive: id === 'odyssey' ? 'Front wheel drive' : (detail[1] || ''),
        body: '',
        vin: typeof v.vin === 'string' ? v.vin : '',
        source: 'legacy'
      };
      var jobs = (def.tasks || []).map(function (t) {
        return {
          id: String(t.id), name: String(t.name || t.id), src: String(t.src || ''),
          miles: num(t.miles, 0), months: num(t.months, 0),
          firstMiles: num(t.firstMiles, 0), firstMonths: num(t.firstMonths, 0),
          sevMiles: num(t.sevMiles, 0), sevMonths: num(t.sevMonths, 0),
          once: !!t.once, warning: !!t.warning,
          note: String(t.note || ''), sevNote: String(t.sevNote || ''),
          cost: String(t.cost || ''), hidden: false, custom: false,
          starterId: '', legacy: true, updatedAt: now
        };
      });
      var jobInfo = {};
      var infoSrc = oldState.jobInfo && typeof oldState.jobInfo === 'object' ? oldState.jobInfo : {};
      Object.keys(infoSrc).forEach(function (k) {
        var bits = k.split(':');
        if (bits[0] !== id) return;
        var rec = infoSrc[k];
        if (!rec || typeof rec !== 'object') return;
        var notes = typeof rec.notes === 'string' ? rec.notes : '';
        var cost = typeof rec.cost === 'number' && isFinite(rec.cost) && rec.cost >= 0 ? rec.cost : null;
        var at = typeof rec.updatedAt === 'number' && isFinite(rec.updatedAt) ? rec.updatedAt : now;
        if (cost == null && !notes) return;
        jobInfo[bits.slice(1).join(':')] = { cost: cost, notes: notes, updatedAt: at };
      });
      var history = Array.isArray(old.history) ? old.history.filter(function (h) { return h && isDate(h.date) && typeof h.taskId === 'string'; }).map(function (h) {
        return {
          id: typeof h.id === 'string' && h.id ? h.id : uid('h'),
          taskId: h.taskId, taskName: String(h.taskName || ''), date: h.date,
          miles: num(h.miles, 0), notes: String(h.notes || ''),
          cost: typeof h.cost === 'number' && isFinite(h.cost) ? h.cost : null, updatedAt: now
        };
      }) : [];
      var odo = Array.isArray(old.odo) ? old.odo.filter(function (o) { return o && isDate(o.date); }).map(function (o) {
        return { id: 'odo-' + id + '-' + o.date, date: o.date, miles: num(o.miles, 0), updatedAt: now };
      }) : [];
      var parts = [];
      if (pdef && Array.isArray(pdef.parts)) {
        pdef.parts.forEach(function (p, i) {
          parts.push({
            id: 'legacy-' + id + '-part-' + i,
            group: String(p[0] || 'Other'), name: String(p[1] || ''), number: String(p[2] || ''),
            note: String(p[3] || ''), url: '', cost: null, tag: String(p[4] || ''), updatedAt: now
          });
        });
      }
      var baseline = old.baseline && isDate(old.baseline.date) ? { miles: num(old.baseline.miles, 0), date: old.baseline.date } : null;
      out.cars[id] = {
        id: id, created: old.mileageDate && isDate(old.mileageDate) ? old.mileageDate : todayISO(),
        nickname: '', shortName: String(def.short || ''),
        vehicle: vehicle, tag: typeof v.tag === 'string' ? v.tag : String(def.tag || ''),
        specs: Array.isArray(def.specs) ? def.specs.map(function (s) { return [String(s[0]), String(s[1])]; }) : [],
        scheduleMode: old.schedule === 'severe' ? 'severe' : 'normal',
        jobSet: 'legacy', sourceNote: FOOTER, partsSource: PARTS_SOURCE,
        mileage: num(old.mileage, 0), mileageDate: isDate(old.mileageDate) ? old.mileageDate : '', baseline: baseline,
        history: history, odo: odo, jobs: jobs, jobInfo: jobInfo, parts: parts,
        severityNote: String(def.severe || ''),
        updatedAt: old.updatedAt && typeof old.updatedAt === 'number' ? old.updatedAt : now
      };
    });
    var ids = Object.keys(out.cars);
    if (!ids.length) return null;
    out.lastCar = ids.indexOf(oldState.lastCar) !== -1 ? oldState.lastCar : ids[0];
    return out;
  }

  function summary(oldState) {
    if (!oldState || !oldState.cars) return null;
    var entries = 0, parts = 0, cars = 0;
    ORDER.forEach(function (id) {
      var c = oldState.cars[id];
      if (!c) return;
      cars++;
      if (Array.isArray(c.history)) entries += c.history.length;
      if (PARTS[id] && Array.isArray(PARTS[id].parts)) parts += PARTS[id].parts.length;
    });
    return cars ? { cars: cars, entries: entries, parts: parts } : null;
  }

  return { convert: convert, summary: summary, readVault: readVault, ORDER: ORDER };
})();
