/* Generic starter schedule. These are common jobs with general intervals only.
   They are NOT factory schedules for any car. Every job can be edited, hidden or
   replaced by the user, and a user's edits are marked "Your choice". */
window.CarSchedule = (function () {
  'use strict';

  var STARTER = [
    { id: 'starter-oil', name: 'Engine oil & filter', src: 'Starter guide', miles: 7500, months: 12,
      note: 'Generic starting point. Check your owner\u2019s manual or oil-life monitor. Some cars need shorter intervals.' },
    { id: 'starter-rotate', name: 'Tire rotation', src: 'Starter guide', miles: 7500, months: 12,
      note: 'Check tire pressure and tread too.' },
    { id: 'starter-brakes', name: 'Brake inspection', src: 'Starter guide', miles: 15000, months: 12,
      note: 'Check pads, rotors and brake parts.' },
    { id: 'starter-airfilter', name: 'Engine air filter', src: 'Starter guide', miles: 30000, months: 36,
      note: 'Inspect sooner on dusty roads.' },
    { id: 'starter-cabin', name: 'Cabin air filter', src: 'Starter guide', miles: 30000, months: 24,
      note: 'Change sooner if the air smells or airflow drops.' },
    { id: 'starter-belt', name: 'Drive belt inspection', src: 'Starter guide', miles: 15000, months: 18,
      firstMiles: 60000, firstMonths: 72,
      note: 'First check at 60,000 mi or 72 months, then every 15,000 mi or 18 months. Replace if worn or cracked.' },
    { id: 'starter-coolant', name: 'Engine coolant', src: 'Starter guide', miles: 50000, months: 60,
      firstMiles: 100000, firstMonths: 120,
      note: 'First change at 100,000 mi or 120 months, then every 50,000 mi or 60 months. Check the manual for the right coolant type. Skip if your car has no coolant.' },
    { id: 'starter-brakefluid', name: 'Brake fluid', src: 'Starter guide', months: 36,
      note: 'Many makers list a different interval. Check your owner\u2019s manual.' },
    { id: 'starter-plugs', name: 'Spark plugs', src: 'Starter guide', miles: 100000, months: 120,
      note: 'Skip for electric cars. Check the manual for your engine.' },
    { id: 'starter-trans', name: 'Transmission fluid', src: 'Starter guide', miles: 60000, months: 72,
      note: 'Some cars list no interval or a longer one. Check your owner\u2019s manual.' },
    { id: 'starter-battery', name: 'Battery check', src: 'Starter guide', months: 12,
      note: 'Test the battery and clean the terminals.' }
  ];

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function fresh() {
    return STARTER.map(function (t) {
      var c = clone(t);
      c.starterId = t.id;
      c.once = false;
      c.warning = false;
      c.sevNote = '';
      c.cost = '';
      c.hidden = false;
      c.custom = false;
      c.legacy = false;
      c.updatedAt = 0;
      return c;
    });
  }

  function byStarter(id) {
    for (var i = 0; i < STARTER.length; i++) if (STARTER[i].id === id) return STARTER[i];
    return null;
  }

  return { STARTER: STARTER, fresh: fresh, byStarter: byStarter };
})();
