(() => {
  function bounds(years, year) {
    const {end} = years.get(year);
    return {start: `${year}-01-01`, end, month: `${end.slice(0,7)}-01`};
  }

  function picker(before, years, initial, onChange) {
    const label = document.createElement(`label`);
    label.className = `sales-year-picker`;

    const select = document.createElement(`select`);
    select.setAttribute(`aria-label`, `Sales year`);
    for (const year of [...years.keys()].sort().reverse()) select.add(new Option(year, year));
    select.value = initial;
    select.onchange = () => onChange(select.value);
    label.append(select);
    before.classList.add(`sales-period-toolbar`);
    before.prepend(label);
    const dates = before.querySelector(`.dates`);
    const toggle = document.createElement(`button`);
    toggle.type = `button`;
    toggle.className = `period-dates-toggle`;
    toggle.textContent = `Dates`;
    toggle.setAttribute(`aria-expanded`, `false`);
    dates.hidden = true;
    toggle.onclick = () => {
      dates.hidden = !dates.hidden;
      toggle.setAttribute(`aria-expanded`, String(!dates.hidden));
    };
    dates.before(toggle);
    return select;
  }

  function updatePeriod(toolbar, from, to) {
    const button = toolbar.querySelector(`.period-dates-toggle`);
    if (!button) return;
    const valid = from && to && from <= to;
    const format = new Intl.DateTimeFormat(`en-GB`,{day:`numeric`,month:`short`,timeZone:`UTC`});
    const formatDate = date => format.format(new Date(`${date}T00:00:00Z`));
    button.textContent = valid ? `${formatDate(from)} – ${formatDate(to)}` : `Dates`;
    button.setAttribute(`aria-label`, valid ? `Edit dates: ${from} to ${to}` : `Edit dates`);
  }

  function monthLabel(year, latest, years) {
    if (year === latest.slice(0,4)) return `This month`;
    const {end} = years.get(year);
    return new Intl.DateTimeFormat(`en-GB`,{month:`long`,timeZone:`UTC`}).format(new Date(`${end}T00:00:00Z`));
  }

  window.SalesYears = {bounds, picker, updatePeriod, monthLabel};
})();
