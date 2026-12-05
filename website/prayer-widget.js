/**
 * Adhani — Widget en vivo del próximo rezo (landing).
 * Recrea la tarjeta de "Hoy" de la app: pide la ubicación, captura la hora
 * actual del visitante y calcula el próximo rezo con la escuela Ya'fari,
 * idéntica al core PrayTimes C de la aplicación (Fajr 16°, Maghrib = atardecer
 * + 4 min, Isha 14°, Asr con factor de sombra 1).
 *
 * Estados (regla de producto):
 *  - idle:             botón "Ver mi próximo rezo".
 *  - locating:         pidiendo geolocalización (botón deshabilitado).
 *  - manual:           permiso denegado o sin soporte → formulario lat/lng.
 *  - ready:            tarjeta visible con próximo rezo + countdown en vivo.
 *  - error:            coordenadas inválidas → mensaje, vuelve a manual.
 * El cálculo es 100% local: las coordenadas nunca salen del navegador.
 */

(function () {
  'use strict';

  var root = document.getElementById('live-prayer-widget');
  if (!root) return;

  var btnRequest = document.getElementById('lw-request');
  var permitMsg = document.getElementById('lw-permit');
  var card = document.getElementById('lw-card');
  var manual = document.getElementById('lw-manual');
  var latInput = document.getElementById('lw-lat');
  var lngInput = document.getElementById('lw-lng');
  var elPrayerEs = document.getElementById('lw-prayer-es');
  var elPrayerAr = document.getElementById('lw-prayer-ar');
  var elCity = document.getElementById('lw-city');
  var elClock = document.getElementById('lw-clock');
  var elCountdown = document.getElementById('lw-countdown');
  var btnChange = document.getElementById('lw-change');

  var PRAYERS = [
    { key: 'fajr', es: 'Fajr', ar: 'الفجر' },
    { key: 'dhuhr', es: 'Dhuhr', ar: 'الظهر' },
    { key: 'asr', es: 'Asr', ar: 'العصر' },
    { key: 'maghrib', es: 'Maghrib', ar: 'المغرب' },
    { key: 'isha', es: 'Isha', ar: 'العشاء' }
  ];

  // Escuela Ya'fari (Leva Institute, Qum): Fajr 16°, Isha 14°, Maghrib al alcanzar el sol
  // 4° bajo el horizonte. El core C usa la variante en minutos (sunset + 4); la landing
  // replica el parámetro angle-based de PrayTimes.js/alAdhan para que los horarios
  // publicados coincidan con los de la web.
  var JAFARI = { fajrAngle: 16, ishaAngle: 14, maghribAngle: 4 };
  var DNI_OFFSET_MS = 24 * 3600 * 1000;

  /* ---------------- Astronomía (Puerto fiel de PrayTimes.js 1.1 / core C) ---------------- */

  function fixAngle(a) { a = a % 360; return a < 0 ? a + 360 : a; }
  function fixHour(h) { h = h - 24 * Math.floor(h / 24); return h < 0 ? h + 24 : h; }
  function dtr(d) { return d * Math.PI / 180; }
  function rtd(r) { return r * 180 / Math.PI; }
  function dsin(d) { return Math.sin(dtr(d)); }
  function dcos(d) { return Math.cos(dtr(d)); }
  function dtan(d) { return Math.tan(dtr(d)); }
  function darcsin(x) { return rtd(Math.asin(x)); }
  function darccos(x) { return rtd(Math.acos(x)); }
  function darctan2(y, x) { return rtd(Math.atan2(y, x)); }
  function darccot(x) { return rtd(Math.atan(1 / x)); }

  function julian(year, month, day) {
    if (month <= 2) { year -= 1; month += 12; }
    var A = Math.floor(year / 100);
    var B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + B - 1524.5;
  }

  // Equivalente a PrayTimes.sunPosition(jd).
  function sunPosition(jd) {
    var D = jd - 2451545.0;
    var g = fixAngle(357.529 + 0.98560028 * D);
    var q = fixAngle(280.459 + 0.98564736 * D);
    var L = fixAngle(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g));
    var e = 23.439 - 0.00000036 * D;
    var RA = darctan2(dcos(e) * dsin(L), dcos(L)) / 15;
    return {
      declination: darcsin(dsin(e) * dsin(L)),
      equation: q / 15 - fixHour(RA)
    };
  }

  // Estado mutable del cálculo, como instancia de PrayTimes (this.jDate / this.lat).
  var jDate = 0;
  var curLat = 0;

  function midDay(time) {
    return fixHour(12 - sunPosition(jDate + time).equation);
  }

  function riseSetAngle() {
    return 0.833; // elevación 0 (igual que la app para la landing)
  }

  function sunAngleTime(angle, time, direction) {
    var decl = sunPosition(jDate + time).declination;
    var noon = midDay(time);
    var num = -dsin(angle) - dsin(decl) * dsin(curLat);
    var den = dcos(decl) * dcos(curLat);
    var x = num / den;
    if (x > 1 || x < -1) return NaN; // ángulo inalcanzable ese día, como en PrayTimes
    var t = (1 / 15) * darccos(x);
    return noon + (direction === 'ccw' ? -t : t);
  }

  function asrTime(factor, time) {
    var decl = sunPosition(jDate + time).declination;
    var angle = -darccot(factor + dtan(Math.abs(curLat - decl)));
    return sunAngleTime(angle, time);
  }

  // computePrayerTimes(times) de PrayTimes, solo las claves necesarias.
  function computePrayerTimes(times) {
    return {
      fajr: sunAngleTime(JAFARI.fajrAngle, times.fajr / 24, 'ccw'),
      sunrise: sunAngleTime(riseSetAngle(), times.sunrise / 24, 'ccw'),
      dhuhr: midDay(times.dhuhr / 24),
      asr: asrTime(1, times.asr / 24), // Jafari: Shurafa' al-Sadiq, factor de sombra 1
      sunset: sunAngleTime(riseSetAngle(), times.sunset / 24, false),
      maghrib: sunAngleTime(JAFARI.maghribAngle, times.maghrib / 24, false),
      isha: sunAngleTime(JAFARI.ishaAngle, times.isha / 24, false)
    };
  }

  /**
   * Horarios del día de `date` (fecha local del visitante) en lat/lng, como horas
   * decimales del huso local. tz = desplazamiento UTC (este-positivo); por defecto
   * se toma del dispositivo, igual que la app usa la zona del sistema.
   * Réplica de PrayTimes.getTimes + computeTimes + adjustTimes con método Jafari
   * y ajuste AngleBased para altas latitudes.
   */
  function prayerTimes(date, lat, lng, tz) {
    if (tz === undefined) tz = -date.getTimezoneOffset() / 60;
    curLat = lat;
    jDate = julian(date.getFullYear(), date.getMonth() + 1, date.getDate()) - lng / 360;

    // Una iteración (numIterations=1 de PrayTimes): parte de horarios por defecto.
    var times = computePrayerTimes({ imsak: 5, fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, maghrib: 18, isha: 18 });

    // Orden de adjustTimes: altas latitudes sobre los horarios crudos -> corrimiento al huso local.
    times = adjustHighLatimes(times);
    for (var k in times) times[k] += tz - lng / 15;
    return times;
  }

  // highLatMethods: AngleBased (1/60 del ángulo de la noche), el rule más extendido en
  // portales como alAdhan y suficiente para una previsualización honesta en la landing.
  var HIGH_LATS = 'AngleBased';

  function nightPortion(angle, night) {
    var portion = 1 / 2; // NightMiddle
    if (HIGH_LATS === 'AngleBased') portion = angle / 60;
    else if (HIGH_LATS === 'OneSeventh') portion = 1 / 7;
    return portion * night;
  }

  function adjustHLTime(time, base, angle, night, direction) {
    var portion = nightPortion(angle, night);
    var diff = (direction === 'ccw') ? fixHour(base - time) : fixHour(time - base);
    if (isNaN(time) || diff > portion) {
      time = base + (direction === 'ccw' ? -portion : portion);
    }
    return time;
  }

  function adjustHighLatimes(times) {
    var nightTime = fixHour(times.sunrise - times.sunset); // sunset -> sunrise
    times.fajr = adjustHLTime(times.fajr, times.sunrise, JAFARI.fajrAngle, nightTime, 'ccw');
    times.isha = adjustHLTime(times.isha, times.sunset, JAFARI.ishaAngle, nightTime);
    // Maghrib: en el linaje PrayTimes.js (fuente de alAdhan) el parámetro es un ángulo de
    // 4°, no minutos; se corrige por altas latitudes junto con Fajr/Isha.
    times.maghrib = adjustHLTime(times.maghrib, times.sunset, JAFARI.maghribAngle, nightTime);
    return times;
  }

  /* ---------------- Lógica del widget ---------------- */

  var state = 'idle';
  var coords = null;       // { lat, lng, label }
  var timerId = null;

  function toLocalTime(date, times, key) {
    var h = ((times[key] % 24) + 24) % 24;
    var hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    if (mm === 60) { mm = 0; hh += 1; }
    hh = hh % 24;
    var t = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh, mm, 0);
    if (t.getTime() - date.getTime() >= 12 * 3600 * 1000) t = new Date(t.getTime() - DNI_OFFSET_MS);
    return t;
  }

  function formatHM(t) {
    var h = ('' + t.getHours()).padStart(2, '0');
    var m = ('' + t.getMinutes()).padStart(2, '0');
    return h + ':' + m;
  }

  function formatDelta(ms) {
    var total = Math.max(0, Math.round(ms / 60000));
    var h = Math.floor(total / 60), m = total % 60;
    if (h > 0) return 'en ' + h + 'h ' + m + 'm';
    if (m > 0) return 'en ' + m + ' min';
    return 'ahora mismo';
  }

  function tick(now) {
    if (!coords) return;
    try {
      var times = prayerTimes(now, coords.lat, coords.lng);
      var best = null;
      for (var i = 0; i < PRAYERS.length; i++) {
        var t = toLocalTime(now, times, PRAYERS[i].key);
        if (t.getTime() > now.getTime()) {
          best = { p: PRAYERS[i], t: t };
          break;
        }
      }
      if (!best) {
        // Ya pasó Isha: el próximo es el Fajr de mañana.
        var tomorrow = new Date(now.getTime() + DNI_OFFSET_MS);
        var t2 = prayerTimes(tomorrow, coords.lat, coords.lng);
        best = { p: PRAYERS[0], t: toLocalTime(tomorrow, t2, 'fajr') };
        if (best.t.getTime() <= now.getTime()) {
          best.t = new Date(best.t.getTime() + DNI_OFFSET_MS);
        }
      }
      elPrayerEs.textContent = best.p.es;
      elPrayerAr.textContent = best.p.ar;
      elClock.textContent = formatHM(best.t);
      elCountdown.textContent = formatDelta(best.t.getTime() - now.getTime());
    } catch (err) {
      elCountdown.textContent = 'no se pudo calcular esta ubicación';
    }
  }

  function showCard() {
    setState('ready');
    tick(new Date());
    if (timerId) clearInterval(timerId);
    timerId = setInterval(function () { tick(new Date()); }, 20000);
  }

  // Geocodificación inversa: nombre real de la ciudad vía Nominatim (OpenStreetMap).
  // Solo se consulta con la ubicación ya confirmada por el visitante; si falla,
  // la tarjeta conserva coordenadas o "Tu ciudad".
  var CITY_CACHE_KEY = 'adhani_widget_city_v1';

  function cityFromCoords(lat, lng) {
    return [Math.round(lat * 100) / 100, Math.round(lng * 100) / 100].join(',');
  }

  function setCityName(name) {
    elCity.textContent = name || 'Tu ciudad';
  }

  function resolveCityName(lat, lng, done) {
    var key = cityFromCoords(lat, lng);
    try {
      var cached = JSON.parse(localStorage.getItem(CITY_CACHE_KEY) || 'null');
      if (cached && cached.key === key && cached.name) {
        setCityName(cached.name);
        if (coords) { coords.label = cached.name; persist(); }
        if (done) done(cached.name);
        return;
      }
    } catch (_) {}

    if (!window.fetch) { if (done) done(null); return; }
    var url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + lat +
      '&lon=' + lng + '&zoom=12&accept-language=es';
    fetch(url, { headers: { 'Accept': 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) {
        var a = j.address || {};
        var name = a.city || a.town || a.village || a.municipality || a.county || a.state || '';
        if (name) {
          setCityName(name);
          if (coords) { coords.label = name; persist(); }
          try { localStorage.setItem(CITY_CACHE_KEY, JSON.stringify({ key: key, name: name })); } catch (_) {}
        }
        if (done) done(name || null);
      })
      .catch(function () { if (done) done(null); });
  }

  function setState(s) {
    state = s;
    manual.classList.toggle('lw-manual-visible', s === 'manual' || s === 'error');
    btnRequest.classList.toggle('lw-hidden', !(s === 'ask' || s === 'locating'));
    permitMsg.classList.toggle('lw-hidden', s !== 'ask');
    if (s === 'ask') {
      btnRequest.disabled = false;
      btnRequest.querySelector('span').textContent = 'Usar mi ubicación';
      elPrayerEs.textContent = '—';
      elPrayerAr.textContent = '—';
      elClock.textContent = '--:--';
      elCountdown.textContent = 'esperando tu ubicación';
      setCityName(coords ? coords.label : 'Tu ciudad');
    } else if (s === 'locating') {
      btnRequest.disabled = true;
      btnRequest.querySelector('span').textContent = 'Buscando tu ubicación…';
      elCountdown.textContent = 'calculando…';
    } else if (s === 'manual' || s === 'error') {
      btnRequest.disabled = false;
      btnRequest.querySelector('span').textContent = 'Usar mi ubicación actual';
    }
    manual.classList.toggle('lw-error', s === 'error');
  }

  function persist() {
    try { localStorage.setItem('adhani_widget_coords', JSON.stringify(coords)); } catch (_) {}
  }

  function useLocation(lat, lng, label) {
    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) {
      setState('error');
      return;
    }
    coords = { lat: lat, lng: lng, label: label };
    persist();
    showCard();
    resolveCityName(lat, lng);
  }

  function requestGeo() {
    if (!navigator.geolocation) { setState('manual'); return; }
    setState('locating');
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        useLocation(
          Math.round(pos.coords.latitude * 10000) / 10000,
          Math.round(pos.coords.longitude * 10000) / 10000,
          'Tu ciudad'
        );
      },
      function () { setState('ask'); setCityName('Permite la ubicación o ingresa tus coordenadas'); },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }
    );
  }

  btnRequest.addEventListener('click', requestGeo);

  btnChange.addEventListener('click', function () {
    if (state === 'ready' && timerId) { clearInterval(timerId); timerId = null; }
    setState('manual');
  });

  manual.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var lat = parseFloat(latInput.value.replace(',', '.'));
    var lng = parseFloat(lngInput.value.replace(',', '.'));
    if (isNaN(lat) || isNaN(lng)) { setState('error'); return; }
    useLocation(lat, lng, lat.toFixed(2) + ', ' + lng.toFixed(2));
  });
  // Restaurar ubicación recordada (regla de reconstruir estado al abrir). Si no hay
  // datos guardados, la tarjeta queda visible en estado "ask" esperando confirmación.
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem('adhani_widget_coords') || 'null'); } catch (_) {}
  if (saved && typeof saved.lat === 'number' && typeof saved.lng === 'number') {
    coords = { lat: saved.lat, lng: saved.lng, label: saved.label };
    showCard();
    resolveCityName(saved.lat, saved.lng);
  } else {
    setState('ask');
    // Pedir permiso automáticamente una vez al cargar (el navegador decide si muestra el aviso).
    if (navigator.geolocation && navigator.permissions) {
      navigator.permissions.query({ name: 'geolocation' }).then(function (p) {
        if (p.state === 'granted') requestGeo();
      }).catch(function () {});
    } else if (navigator.geolocation) {
      requestGeo();
    }
  }
})();
