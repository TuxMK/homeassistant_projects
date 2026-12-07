/*
 * Cards for the ViCare time programs
 *
 * custom:vicare-schedule-card   shows and edits a time program
 *                               (data: pyscript/vicare_schedule.py)
 * custom:vicare-corner-card     any card plus an icon in its top right corner;
 *                               with `standby` it labels the preset dropdown
 *                               (last feature row) while the heating is off
 *
 * Location: /config/www/vicare-schedule-card.js
 * Resource: /local/vicare-schedule-card.js (JavaScript module)
 */

const DAYS = [
  ["mon", "Montag", "Mo"],
  ["tue", "Dienstag", "Di"],
  ["wed", "Mittwoch", "Mi"],
  ["thu", "Donnerstag", "Do"],
  ["fri", "Freitag", "Fr"],
  ["sat", "Samstag", "Sa"],
  ["sun", "Sonntag", "So"],
];

// Name, icon and color per mode; the colors come from the Home Assistant theme
const MODES = {
  heating: {
    normal: ["Normal", "mdi:white-balance-sunny", "orange"],
    reduced: ["Reduziert", "mdi:weather-night", "blue"],
    fixed: ["Festwert", "mdi:thermometer-lines", "purple"],
    standby: ["Aus (nur Frostschutz)", "mdi:snowflake"],
  },
  dhw: {
    top: ["Oben", "mdi:water-boiler", "orange"],
    normal: ["Normal", "mdi:water", "red"],
    "temp-2": ["Zweite Temperatur", "mdi:water-thermometer", "purple"],
    off: ["Aus", "mdi:power"],
  },
};

const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toTime = (m) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// Creates an element; text always ends up as textContent, never as HTML
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "style") node.style.cssText = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "icon") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

const STYLE = `
  :host { display: block; }
  ha-card {
    display: block; padding: 8px 16px 16px; color: var(--primary-text-color);
    font-family: var(--ha-font-family-body, inherit);
    font-size: var(--ha-font-size-m, 14px); line-height: var(--ha-line-height-normal, 1.6);
    --off: color-mix(in srgb, var(--primary-text-color) 12%, transparent);
  }
  button { font: inherit; color: inherit; background: none; border: none; cursor: pointer; }
  button:focus-visible, select:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  button:disabled { opacity: .5; cursor: default; }
  .caption { margin: 16px 0 4px; font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); }
  .temp, .day { width: calc(100% + 16px); margin: 0 -8px; padding: 8px; display: block; text-align: left; border-radius: var(--ha-card-border-radius, 12px); }
  @media (hover: hover) {
    .temp:hover:enabled, .day:hover:enabled, .icon:hover:enabled { background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
  }
  .row { display: flex; align-items: center; gap: 10px; }
  .grow { flex: 1; min-width: 0; }
  .name { font-weight: var(--ha-font-weight-medium, 500); }
  .badge { width: 36px; height: 36px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center; color: var(--c); background: color-mix(in srgb, var(--c) 20%, transparent); }
  .muted, .next { color: var(--secondary-text-color); }
  .axis { display: flex; justify-content: space-between; font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
  .bar { position: relative; height: 28px; border-radius: 8px; overflow: hidden; background: var(--off); }
  .bar span { position: absolute; top: 0; bottom: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; color: #fff; --mdc-icon-size: 18px; }
  .bar span + span { box-shadow: -2px 0 0 var(--ha-card-background, var(--card-background-color, #fff)); }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: var(--ha-font-size-s, 12px); padding: 4px 0 8px; color: var(--secondary-text-color); }
  .legend i { display: inline-block; width: 12px; height: 12px; border-radius: 50%; margin-right: 6px; vertical-align: -2px; }
  .title { font-size: var(--ha-font-size-xl, 20px); }
  .slot { display: flex; align-items: center; gap: 6px; padding: 8px 0; }
  /* 16px keeps iOS from zooming into the field */
  select { font: inherit; font-size: 16px; height: 42px; padding: 0 2px; border: none; border-radius: 10px; color: var(--primary-text-color); background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
  option { color: var(--primary-text-color); background: var(--card-background-color, Canvas); }
  select.mode { flex: 1; min-width: 0; text-overflow: ellipsis; }
  .icon { flex: none; padding: 8px; display: inline-flex; border-radius: 50%; color: var(--secondary-text-color); }
  .chips { display: flex; gap: 6px; padding: 8px 0; }
  .chip { flex: 1; min-width: 0; height: 36px; padding: 0; border-radius: 10px; background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
  .chip.on { background: color-mix(in srgb, var(--primary-color) 25%, transparent); color: var(--primary-color); font-weight: var(--ha-font-weight-medium, 500); }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  .actions button { height: 40px; padding: 0 20px; border-radius: var(--ha-border-radius-pill, 9999px); color: var(--primary-color); font-weight: var(--ha-font-weight-medium, 500); }
  .actions .save { background: var(--primary-color); color: var(--text-primary-color, #fff); }
  .add { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px 0 12px; border-radius: var(--ha-border-radius-pill, 9999px); color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 15%, transparent); font-weight: var(--ha-font-weight-medium, 500); }
  .error { margin: 12px 0; padding: 12px; border-radius: 8px; background: color-mix(in srgb, var(--error-color, #db4437) 15%, transparent); }
`;

class VicareScheduleCard extends HTMLElement {
  setConfig(config) {
    if (!MODES[config.kind]) throw new Error("kind muss heating oder dhw sein");
    this._config = config;
    this._entity = config.entity || `pyscript.vicare_schedule_${config.kind}`;
    this._edit = null;
    this._key = null;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._card = el("ha-card");
      this.shadowRoot.append(el("style", { textContent: STYLE }), this._card);
    }
  }

  connectedCallback() {
    // Read the program again whenever the pop-up becomes visible
    this._observer = new IntersectionObserver((items) => {
      const visible = items[items.length - 1].isIntersecting;
      if (visible && !this._visible) this._refresh();
      this._visible = visible;
    });
    this._observer.observe(this);
  }

  disconnectedCallback() {
    if (this._observer) this._observer.disconnect();
    this._visible = false;
  }

  _refresh() {
    // At most once per 30 seconds, the API calls are limited
    if (!this._hass || Date.now() - (this._refreshed || 0) < 30000) return;
    this._refreshed = Date.now();
    this._hass.callService("pyscript", "vicare_refresh_schedules", {}, undefined, false).catch(() => {});
  }

  set hass(hass) {
    this._hass = hass;
    // Never redraw below the user's fingers while editing
    if (this._edit) return;
    const watched = [this._entity, ...(this._config.temperatures || []).map((t) => t.entity)];
    const states = watched.map((id) => hass.states[id]);
    const today = new Date().getDay();
    if (this._key && this._key.today === today && states.every((s, i) => s === this._key.states[i])) return;
    this._key = { states, today };
    this._render();
  }

  getCardSize() {
    return 12;
  }

  getGridOptions() {
    return { columns: "full" };
  }

  _mode(mode) {
    const [name, icon, color] = MODES[this._config.kind][mode] || [mode, "mdi:help", "grey"];
    return { name, icon, color: color ? `var(--${color}-color)` : "var(--off)" };
  }

  _bar(slots) {
    return el(
      "div",
      {},
      el(
        "div",
        { class: "bar" },
        ...slots.map((s) => {
          const from = toMinutes(s.start) / 14.4;
          const width = toMinutes(s.end) / 14.4 - from;
          return el("span", {
            style: `left:${from}%;width:${width}%;background:${this._mode(s.mode).color}`,
            title: `${s.start} – ${s.end} ${this._mode(s.mode).name}`,
          }, width > 8 ? el("ha-icon", { icon: this._mode(s.mode).icon }) : null);
        })
      ),
      el("div", { class: "axis" }, ...["00:00", "06:00", "12:00", "18:00", "24:00"].map((t) => el("span", {}, t)))
    );
  }

  _render() {
    if (!this._hass) return;
    // Makes the native select lists follow the theme
    this._card.style.colorScheme = this._hass.themes && this._hass.themes.darkMode ? "dark" : "light";
    this._card.replaceChildren(...(this._edit ? this._editor() : this._overview()));
  }

  _overview() {
    const state = this._hass.states[this._entity];
    const attr = state && state.attributes;
    if (!attr || !attr.entries) {
      return [
        el("div", { class: "error" },
          state && attr.error
            ? `Das Zeitprogramm konnte nicht gelesen werden: ${attr.error}`
            : "Das Zeitprogramm ist noch nicht geladen. Läuft das Pyscript vicare_schedule?"),
      ];
    }
    const out = [];
    const temps = this._config.temperatures || [];
    if (temps.length) out.push(el("div", { class: "caption" }, "Wunschtemperaturen"));
    for (const temp of temps) {
      const s = this._hass.states[temp.entity];
      const value = !s ? "–" : this._hass.formatEntityState ? this._hass.formatEntityState(s) : s.state;
      out.push(
        el(
          "button",
          {
            class: "temp",
            onclick: () =>
              this.dispatchEvent(
                new CustomEvent("hass-more-info", { detail: { entityId: temp.entity }, bubbles: true, composed: true })
              ),
          },
          el(
            "div",
            { class: "row" },
            el("span", { class: "badge", style: `--c:${this._mode(temp.mode).color}` }, el("ha-icon", { icon: this._mode(temp.mode).icon })),
            el("span", { class: "grow name" }, temp.name),
            el("span", { class: "muted" }, value),
            el("ha-icon", { class: "next", icon: "mdi:chevron-right" })
          )
        )
      );
    }

    out.push(el("div", { class: "caption" }, "Zeitprogramm"));
    if (state.state !== "ok") {
      out.push(el("div", { class: "error" },
        "Gerade keine Verbindung zu Viessmann. Angezeigt wird der letzte bekannte Stand."));
    }
    const shown = [...attr.modes, attr.default_mode];
    out.push(
      el("div", { class: "legend" },
        ...shown.map((m) =>
          el("span", {},
            el("i", { style: `background:${this._mode(m).color}` }),
            this._mode(m).name)))
    );
    const today = (new Date().getDay() + 6) % 7;
    DAYS.forEach(([key, name], index) => {
      out.push(
        el(
          "button",
          { class: "day", disabled: state.state !== "ok", onclick: () => this._open(key) },
          el(
            "div",
            { class: "row" },
            el("span", { class: "grow name" }, name, index === today ? el("span", { class: "muted" }, " (Heute)") : null),
            el("ha-icon", { class: "next", icon: "mdi:chevron-right" })
          ),
          this._bar(attr.entries[key] || [])
        )
      );
    });
    return out;
  }

  _open(day) {
    const { entries, ...limits } = this._hass.states[this._entity].attributes;
    this._edit = {
      day,
      days: new Set([day]),
      slots: (entries[day] || []).map((s) => ({ ...s })),
      limits,
      error: null,
      busy: false,
    };
    this._render();
  }

  _close() {
    this._edit = null;
    this._key = null;
    this._render();
  }

  _editor() {
    const e = this._edit;
    const redraw = () => {
      e.error = null;
      this._render();
    };
    const step = e.limits.resolution || 10;
    const times = (from, to) => {
      const list = [];
      for (let m = from; m <= to; m += step) list.push(toTime(m));
      return list;
    };
    const select = (slot, field, options, label, cls = "") =>
      el(
        "select",
        {
          class: cls,
          "aria-label": label,
          disabled: e.busy,
          onchange: (ev) => {
            slot[field] = ev.target.value;
            redraw();
          },
        },
        ...options.map(([value, text]) => el("option", { value, selected: slot[field] === value }, text))
      );
    const same = (list) => list.map((t) => [t, t]);
    const name = DAYS.find((d) => d[0] === e.day)[1];

    return [
      el(
        "div",
        { class: "row" },
        el("button", { class: "icon", title: "Zurück", disabled: e.busy, onclick: () => this._close() },
          el("ha-icon", { icon: "mdi:arrow-left" })),
        el("span", { class: "title grow" }, name)
      ),
      this._bar(e.slots),
      el("div", { class: "caption" }, "Zeiträume"),
      ...e.slots.map((slot, i) =>
        el(
          "div",
          { class: "slot" },
          select(slot, "start", same(times(0, 1440 - step)), "Beginn"),
          "–",
          select(slot, "end", same(times(step, 1440)), "Ende"),
          select(slot, "mode", e.limits.modes.map((m) => [m, this._mode(m).name]), "Modus", "mode"),
          el(
            "button",
            {
              class: "icon",
              title: "Zeitraum löschen",
              disabled: e.busy,
              onclick: () => {
                e.slots.splice(i, 1);
                redraw();
              },
            },
            el("ha-icon", { icon: "mdi:delete-outline" })
          )
        )
      ),
      el("div", { class: "legend" },
        `Außerhalb der Zeiträume: ${this._mode(e.limits.default_mode).name}`),
      e.slots.length < e.limits.max_entries
        ? el(
            "button",
            {
              class: "add",
              disabled: e.busy,
              onclick: () => {
                this._add();
              },
            },
            el("ha-icon", { icon: "mdi:plus" }),
            "Zeitraum hinzufügen"
          )
        : null,
      el("div", { class: "caption" }, "Speichern für"),
      el(
        "div",
        { class: "chips" },
        ...DAYS.map(([key, , short]) =>
          el(
            "button",
            {
              class: `chip ${e.days.has(key) ? "on" : ""}`,
              "aria-pressed": String(e.days.has(key)),
              disabled: e.busy || key === e.day,
              style: key === e.day ? "opacity:1" : "",
              onclick: () => {
                if (!e.days.delete(key)) e.days.add(key);
                redraw();
              },
            },
            short
          )
        )
      ),
      e.error ? el("div", { class: "error", role: "alert" }, e.error) : null,
      el(
        "div",
        { class: "actions" },
        el("button", { disabled: e.busy, onclick: () => this._close() }, "Abbrechen"),
        el("button", { class: "save", disabled: e.busy, onclick: () => this._save() },
          e.busy ? "Speichert …" : "Speichern")
      ),
    ].filter((n) => n !== null);
  }

  // Put the new slot into the first free gap of the day
  _add() {
    const e = this._edit;
    const sorted = [...e.slots].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    let start = 0;
    let end = 1440;
    for (const s of sorted) {
      if (toMinutes(s.start) > start) {
        end = toMinutes(s.start);
        break;
      }
      start = Math.max(start, toMinutes(s.end));
    }
    if (start >= 1440) {
      e.error = "Der Tag ist schon voll belegt. Kürze zuerst einen Zeitraum.";
    } else {
      const modes = e.limits.modes;
      const mode = sorted.length ? sorted[0].mode : modes.includes("normal") ? "normal" : modes[0];
      e.slots.push({ start: toTime(start), end: toTime(end), mode });
      e.slots.sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
      e.error = null;
    }
    this._render();
  }

  _check() {
    const slots = this._edit.slots;
    slots.sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    for (const [i, s] of slots.entries()) {
      if (toMinutes(s.end) <= toMinutes(s.start)) return `Das Ende muss nach dem Beginn liegen: ${s.start} – ${s.end}`;
      if (i && toMinutes(s.start) < toMinutes(slots[i - 1].end)) return "Die Zeiträume überschneiden sich.";
    }
    return null;
  }

  async _save() {
    const e = this._edit;
    e.error = this._check();
    e.busy = !e.error;
    this._render();
    if (e.error) return;
    try {
      const days = {};
      for (const day of e.days) days[day] = e.slots.map(({ start, end, mode }) => ({ start, end, mode }));
      const result = await this._hass.callService(
        "pyscript", "vicare_set_schedule", { kind: this._config.kind, days }, undefined, false, true);
      const response = result && result.response;
      if (!response || !response.ok) throw new Error((response && response.error) || "Keine Antwort vom Pyscript");
    } catch (err) {
      e.busy = false;
      e.error = err.message || String(err);
      if (this._edit === e) this._render();
      return;
    }
    this.dispatchEvent(
      new CustomEvent("hass-notification", { detail: { message: "Zeitprogramm gespeichert" }, bubbles: true, composed: true })
    );
    if (this._edit === e) this._close();
  }
}

class VicareCornerCard extends HTMLElement {
  setConfig(config) {
    if (!config.card || !config.navigation_path) throw new Error("card und navigation_path fehlen");
    this._config = config;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._holder = el("div", { class: "holder" });
      this._button = el(
        "button",
        {
          onclick: () => {
            history.pushState(null, "", this._config.navigation_path);
            window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
          },
        },
        el("ha-icon")
      );
      this.shadowRoot.append(
        el("style", {
          textContent: `
            :host { display: block; position: relative; height: 100%; }
            .holder { height: 100%; }
            button { position: absolute; z-index: 1; top: 0; right: 44px; width: 48px; height: 48px; padding: 12px;
              border: none; border-radius: 50%; background: none; cursor: pointer; color: var(--secondary-text-color); }
            button:focus-visible { outline: 2px solid var(--primary-color); }
            /* Covers the dropdown in the last feature row, taps still reach it */
            .standby { position: absolute; z-index: 1; bottom: 12px; left: 12px; right: 12px; height: var(--feature-height, 42px);
              box-sizing: border-box; padding: 0 10px; display: flex; align-items: center; gap: 10px; pointer-events: none;
              border-radius: var(--feature-border-radius, 12px); color: var(--primary-text-color);
              font-family: var(--ha-font-family-body, inherit); font-size: var(--ha-font-size-m, 14px);
              font-weight: var(--ha-font-weight-medium, 500); --mdc-icon-size: 20px;
              background: color-mix(in srgb, var(--disabled-color, #bdbdbd) 20%, var(--card-background-color, #fff)); }
            .standby[hidden] { display: none; }
            .standby span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
          `,
        }),
        this._holder,
        (this._standby = el(
          "div",
          { class: "standby", hidden: true },
          el("ha-icon", { icon: "mdi:snowflake" }),
          el("span", {}, "Aus (Frostschutz aktiv)"),
          el("ha-icon", { icon: "mdi:menu-down" })
        )),
        this._button
      );
    }
    this._button.title = config.title || "Öffnen";
    this._button.firstChild.setAttribute("icon", config.icon || "mdi:calendar-clock");
    this._build();
    if (this._hass) this._updateStandby();
  }

  async _build() {
    const config = this._config;
    const helpers = await window.loadCardHelpers();
    if (config !== this._config) return;
    const inner = helpers.createCardElement(config.card);
    const rebuild = (ev) => {
      ev.stopPropagation();
      this._build();
    };
    inner.addEventListener("ll-rebuild", rebuild, { once: true });
    inner.addEventListener("ll-upgrade", () => {
      if (this._hass) inner.hass = this._hass;
    });
    if (this._hass) inner.hass = this._hass;
    if (this._layout) inner.layout = this._layout;
    this._inner = inner;
    this._holder.replaceChildren(inner);
  }

  set hass(hass) {
    this._hass = hass;
    if (this._inner) this._inner.hass = hass;
    this._updateStandby();
  }

  // Standby is no preset in Home Assistant, so the dropdown would stay empty
  _updateStandby() {
    const config = this._config && this._config.standby;
    const climate = config && this._hass.states[config.entity];
    this._standby.hidden = !(climate && climate.attributes.active_vicare_program === "standby");
  }

  set layout(layout) {
    this._layout = layout;
    if (this._inner) this._inner.layout = layout;
  }

  getCardSize() {
    return this._inner && this._inner.getCardSize ? this._inner.getCardSize() : 5;
  }
}

if (!customElements.get("vicare-schedule-card")) customElements.define("vicare-schedule-card", VicareScheduleCard);
if (!customElements.get("vicare-corner-card")) customElements.define("vicare-corner-card", VicareCornerCard);
