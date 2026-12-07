"""
ViCare time programs (pyscript) for Home Assistant
==================================================

Reads and writes the heating and hot water time programs stored in the heat
pump. Uses the connection of the loaded ViCare integration, so no credentials
are needed.

Entities:  pyscript.vicare_schedule_heating, pyscript.vicare_schedule_dhw
           state `ok` or `error`, the program is in the attribute `entries`
Actions:   pyscript.vicare_set_schedule, pyscript.vicare_refresh_schedules

Location:  /config/pyscript/vicare_schedule.py
Requires:  `allow_all_imports: true` and `hass_is_global: true` (pyscript)
"""

import re

_FEATURES = {
    "heating": "heating.circuits.0.heating.schedule",
    "dhw": "heating.dhw.schedule",
}
_NAMES = {"heating": "Zeitprogramm Heizung", "dhw": "Zeitprogramm Warmwasser"}
_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$|^24:00$")

# Pauses before each check whether the cloud returns the new program
_CONFIRM_DELAYS = [5, 10, 15, 30]
# Programs being written right now, refreshes must not interfere
_writing = {}


@pyscript_executor
def _read(apis, feature, fresh):
    """Blocking read; returns the device index and the raw feature.

    `fresh` bypasses the PyViCare cache, which costs one API call.
    """
    from PyViCare.PyViCareUtils import PyViCareNotSupportedFeatureError

    if fresh:
        for api in apis:
            api.service.clear_cache()
    for index, api in enumerate(apis):
        try:
            return index, api.getProperty(feature)
        except PyViCareNotSupportedFeatureError:
            continue
    raise RuntimeError(f"No ViCare device provides {feature}")


@pyscript_executor
def _write(api, feature, schedule):
    """Blocking write of a complete week."""
    return api.setProperty(feature, "setSchedule", {"newSchedule": schedule})


def _apis():
    found = []
    for entry in hass.config_entries.async_loaded_entries("vicare"):
        for device in entry.runtime_data.devices:
            found.append(device.api)
    if not found:
        raise RuntimeError("The ViCare integration is not loaded")
    return found


def _parse(feature):
    limits = feature["commands"]["setSchedule"]["params"]["newSchedule"]["constraints"]
    week = feature["properties"]["entries"]["value"]
    entries = {}
    for day in _DAYS:
        entries[day] = [
            {"start": s["start"], "end": s["end"], "mode": s["mode"]}
            for s in week.get(day, [])
        ]
    return entries, {
        "modes": list(limits["modes"]),
        "default_mode": limits["defaultMode"],
        "max_entries": int(limits["maxEntries"]),
        "resolution": int(limits["resolution"]),
    }


def _publish(kind, entries, limits):
    attributes = dict(limits)
    attributes["friendly_name"] = _NAMES[kind]
    attributes["icon"] = "mdi:calendar-clock"
    attributes["entries"] = entries
    state.set(f"pyscript.vicare_schedule_{kind}", "ok", new_attributes=attributes)


def _minutes(value):
    return int(value[:2]) * 60 + int(value[3:])


def _check_day(slots, limits):
    """Return the sorted slots of one day or raise ValueError."""
    if not isinstance(slots, list):
        raise ValueError("A day has to be a list of time slots")
    if len(slots) > limits["max_entries"]:
        raise ValueError(f"Höchstens {limits['max_entries']} Zeiträume pro Tag")
    clean = []
    for slot in slots:
        start, end = str(slot["start"]), str(slot["end"])
        mode = str(slot["mode"])
        if not _TIME.match(start) or not _TIME.match(end):
            raise ValueError(f"Ungültige Uhrzeit: {start} - {end}")
        if _minutes(start) % limits["resolution"] or _minutes(end) % limits["resolution"]:
            raise ValueError(f"Nur Schritte von {limits['resolution']} Minuten möglich")
        if _minutes(end) <= _minutes(start):
            raise ValueError(f"Das Ende muss nach dem Beginn liegen: {start} - {end}")
        if mode not in limits["modes"]:
            raise ValueError(f"Unbekannter Modus: {mode}")
        clean.append([start, end, mode])
    # HH:MM sorts correctly as text
    clean.sort()
    for i in range(1, len(clean)):
        if clean[i][0] < clean[i - 1][1]:
            raise ValueError("Die Zeiträume überschneiden sich")
    return [{"start": c[0], "end": c[1], "mode": c[2]} for c in clean]


def _sorted_week(entries):
    """Comparable form of a week, independent of the slot order."""
    week = []
    for day in _DAYS:
        slots = [[s["start"], s["end"], s["mode"]] for s in entries[day]]
        slots.sort()
        week.append(slots)
    return week


def _refresh(kind, fresh=False):
    if _writing.get(kind):
        return
    try:
        _, feature = _read(_apis(), _FEATURES[kind], fresh)
        entries, limits = _parse(feature)
        # A save may have started while this read was running
        if _writing.get(kind):
            return
        _publish(kind, entries, limits)
    except Exception as err:
        log.error(f"vicare_schedule: reading {kind} failed: {err}")
        # Keep the last known program, the card only blocks editing
        state.set(f"pyscript.vicare_schedule_{kind}", "error",
                  friendly_name=_NAMES[kind], error=str(err))


@time_trigger("startup")
def _vicare_schedule_startup():
    # The ViCare integration may finish loading after pyscript
    for _ in range(12):
        try:
            _apis()
            break
        except Exception:
            task.sleep(10)
    for kind in _FEATURES:
        _refresh(kind)


@time_trigger("cron(*/10 * * * *)")
def _vicare_schedule_poll():
    for kind in _FEATURES:
        _refresh(kind)


@service
def vicare_refresh_schedules():
    """yaml
name: Refresh ViCare time programs
description: Reads the heating and hot water time programs again.
"""
    # One fetch returns both programs, so only the first bypasses the cache
    fresh = True
    for kind in _FEATURES:
        _refresh(kind, fresh)
        fresh = False


@service(supports_response="optional")
def vicare_set_schedule(kind=None, days=None):
    """yaml
name: Set ViCare time program
description: >-
  Writes a time program to the heat pump. Days that are not passed stay
  unchanged, an empty list clears a day. Waits until Viessmann returns the new
  program. Response: ok, error.
fields:
  kind:
    description: Which time program to change.
    required: true
    example: heating
    selector:
      select:
        options:
          - heating
          - dhw
  days:
    description: Time slots per day (mon, tue, wed, thu, fri, sat, sun).
    required: true
    example: '{"mon": [{"start": "07:00", "end": "22:30", "mode": "normal"}]}'
    selector:
      object:
"""
    try:
        if kind not in _FEATURES:
            raise ValueError(f"Unknown time program: {kind}")
        if not isinstance(days, dict) or not days:
            raise ValueError("No days were passed")
        for day in days:
            if day not in _DAYS:
                raise ValueError(f"Unknown day: {day}")

        if _writing.get(kind):
            raise RuntimeError("Es wird gerade schon gespeichert")
    except Exception as err:
        return {"ok": False, "error": f"Nicht gespeichert: {err}"}

    _writing[kind] = True
    try:
        apis = _apis()
        index, feature = _read(apis, _FEATURES[kind], True)
        entries, limits = _parse(feature)
        for day in days:
            entries[day] = _check_day(days[day], limits)

        schedule = {}
        for day in _DAYS:
            schedule[day] = [
                {"start": s["start"], "end": s["end"], "mode": s["mode"], "position": i}
                for i, s in enumerate(entries[day])
            ]
        result = _write(apis[index], _FEATURES[kind], schedule)
        # PyViCare may return API errors instead of raising, so insist on success
        reply = result if isinstance(result, dict) else {}
        data = reply.get("data") if isinstance(reply.get("data"), dict) else reply
        if data.get("success") is not True:
            raise RuntimeError(f"Viessmann antwortet: {result}")

        # Accepted is not applied: read back what Viessmann really stores
        for delay in _CONFIRM_DELAYS:
            task.sleep(delay)
            try:
                _, feature = _read(apis, _FEATURES[kind], True)
                stored, limits = _parse(feature)
            except Exception as err:
                log.warning(f"vicare_schedule: checking {kind} failed: {err}")
                continue
            _publish(kind, stored, limits)
            if _sorted_week(stored) == _sorted_week(entries):
                return {"ok": True}
        log.error(f"vicare_schedule: {kind} not confirmed, response: {result}, "
                  f"sent: {schedule}, stored: {feature['properties']['entries']['value']}")
        return {"ok": False, "error": "Viessmann hat die Änderung angenommen, "
                "liefert aber noch das alte Zeitprogramm. Bitte später prüfen."}
    except Exception as err:
        log.error(f"vicare_schedule: writing {kind} failed: {err}")
        return {"ok": False, "error": f"Nicht gespeichert: {err}"}
    finally:
        _writing[kind] = False
