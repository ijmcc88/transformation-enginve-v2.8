import {
  VERSION, MEAL_KEYS, MEAL_LABELS, SHIFTS, EQUIPMENT, CONSTRAINTS, IMPACTS, WORKOUT_STATUSES, MEAL_STATUSES, ALCOHOL_STATUSES,
  PROGRAMME_MODES, WORKOUT_TEMPLATES, DIET_TEMPLATES, MEALS,
  makeRows, tomorrowIso, formatDate, isPast, isWeekend, generateTrainingPlan, generateDietPlan, mealNutrition, mealDetails,
  roundNutrition, classifyDietDay, offPlanWarnings, buildShoppingList, validateReport, reportSummary, tailorWorkout
} from './engine.mjs';

const STORAGE_KEY = 'transformation-engine-v2-8-state';
const app = document.getElementById('app');

function defaultState() {
  const mode = 'hardShred';
  const settings = { startDate: tomorrowIso(), weeks: 1, mode, workoutTemplate: PROGRAMME_MODES[mode].workoutTemplate, dietTemplate: PROGRAMME_MODES[mode].dietTemplate };
  const rows = makeRows(settings.startDate, settings.weeks);
  return {
    settings,
    rows,
    workoutStatus: {},
    mealStatus: {},
    partialReasons: {},
    report: { alcoholStatus: '', alcoholNote: '', subjectiveNote: '' },
    ui: { tab: 'plan', openWorkoutDate: '', collapsedDietDays: {}, shoppingDates: rows.slice(0, 7).map((r) => r.date), shoppingChecked: {}, hideChecked: false, generatedReport: '' },
    notice: '',
  };
}

let state = loadState();
render();

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...defaultState(), ...JSON.parse(saved) };
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
  return defaultState();
}
function saveState(message = '') {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (message) state.notice = message;
}
function setState(mutator, message = '') {
  mutator(state);
  saveState(message);
  render();
}
function updateDraftState(mutator) {
  mutator(state);
  saveState();
}
function bindDraftText(selector, updater) {
  document.querySelectorAll(selector).forEach((el) => {
    el.addEventListener('input', (e) => updateDraftState((s) => updater(s, e)));
    el.addEventListener('blur', (e) => {
      const y = window.scrollY;
      updateDraftState((s) => updater(s, e));
      render();
      requestAnimationFrame(() => window.scrollTo(0, y));
    });
  });
}
function computed() {
  const trainingPlan = generateTrainingPlan(state.rows);
  const dietPlan = generateDietPlan(state.rows, trainingPlan, state.settings);
  const shopping = buildShoppingList(dietPlan, state.mealStatus, state.ui.shoppingDates, state.ui.shoppingChecked);
  const validation = validateReport({ trainingPlan, dietPlan, workoutStatus: state.workoutStatus, mealStatus: state.mealStatus, partialReasons: state.partialReasons, alcoholStatus: state.report.alcoholStatus, subjectiveNote: state.report.subjectiveNote });
  const summary = reportSummary({ trainingPlan, dietPlan, workoutStatus: state.workoutStatus, mealStatus: state.mealStatus, partialReasons: state.partialReasons });
  const warnings = offPlanWarnings(dietPlan, state.mealStatus);
  return { trainingPlan, dietPlan, shopping, validation, summary, warnings };
}
function esc(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
}
function money(n) { return Math.round(n); }
function selectedOption(value, option) { return value === option ? 'selected' : ''; }
function checked(value) { return value ? 'checked' : ''; }

function render() {
  const c = computed();
  const tabs = [
    ['plan', 'Plan'], ['calendar', 'Calendar'], ['workouts', 'Workouts'], ['diet', 'Diet'], ['shopping', 'Shopping'], ['report', 'Weekly report'], ['settings', 'Settings'],
  ];
  app.innerHTML = `
    <div class="shell">
      <header class="hero">
        <div>
          <div class="eyebrow">Fitness Programme</div>
          <h1>Transformation Engine <span>v${VERSION}</span></h1>
          <p>Live rota-aware training, meal-level diet planning, shopping and weekly reporting.</p>
        </div>
        <div class="heroActions">
          <button data-action="save" class="secondary">Save locally</button>
          <button data-action="reset" class="dangerGhost">Reset</button>
        </div>
      </header>
      ${state.notice ? `<div class="notice">${esc(state.notice)}</div>` : ''}
      <section class="stats">
        <div class="stat dark"><span>Planned lifts</span><strong>${c.summary.plannedLifts}</strong><small>${c.summary.completedLifts} confirmed</small></div>
        <div class="stat blue"><span>Cardio/swim</span><strong>${c.summary.plannedCardio}</strong><small>${c.summary.completedCardio} confirmed</small></div>
        <div class="stat green"><span>Diet days</span><strong>${c.summary.fullDietDays}</strong><small>full on-plan confirmed</small></div>
        <div class="stat amber"><span>Report blockers</span><strong>${c.validation.blockers.length}</strong><small>${c.validation.flags.length} warning flags</small></div>
      </section>
      <nav class="tabs">${tabs.map(([id, label]) => `<button class="${state.ui.tab === id ? 'active' : ''}" data-tab="${id}">${label}</button>`).join('')}</nav>
      <main>${renderTab(c)}</main>
    </div>`;
  bindGlobalEvents();
}
function renderTab(c) {
  if (state.ui.tab === 'plan') return renderPlanTab();
  if (state.ui.tab === 'calendar') return renderCalendarTab(c);
  if (state.ui.tab === 'workouts') return renderWorkoutTab(c);
  if (state.ui.tab === 'diet') return renderDietTab(c);
  if (state.ui.tab === 'shopping') return renderShoppingTab(c);
  if (state.ui.tab === 'report') return renderReportTab(c);
  return renderSettingsTab();
}
function section(title, subtitle, body) {
  return `<section class="section"><div class="sectionHead"><div><div class="eyebrow">Transformation Engine</div><h2>${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ''}</div></div>${body}</section>`;
}
function card(content, extra = '') { return `<div class="card ${extra}">${content}</div>`; }
function selectHtml(value, options, dataAttr, placeholder = '') {
  return `<select ${dataAttr}>${options.map((option) => `<option value="${esc(option)}" ${selectedOption(value, option)}>${esc(option || placeholder)}</option>`).join('')}</select>`;
}

function renderPlanTab() {
  const mode = PROGRAMME_MODES[state.settings.mode];
  return section('Plan setup', 'Set the date range and programme frame before generating the live plan.', `
    ${card(`
      <div class="grid two">
        <label>Start date<input type="date" value="${state.settings.startDate}" data-plan="startDate" /></label>
        <label>Plan length<select data-plan="weeks">${[1,2,3,4].map((w) => `<option value="${w}" ${Number(state.settings.weeks) === w ? 'selected' : ''}>${w} week${w > 1 ? 's' : ''}</option>`).join('')}</select></label>
        <label>Programme mode<select data-plan="mode">${Object.entries(PROGRAMME_MODES).map(([key, val]) => `<option value="${key}" ${state.settings.mode === key ? 'selected' : ''}>${val.label}</option>`).join('')}</select></label>
        <label>Workout template<select data-plan="workoutTemplate">${Object.entries(WORKOUT_TEMPLATES).map(([key, label]) => `<option value="${key}" ${state.settings.workoutTemplate === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <label>Diet template<select data-plan="dietTemplate">${Object.entries(DIET_TEMPLATES).map(([key, label]) => `<option value="${key}" ${state.settings.dietTemplate === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      </div>
      <div class="infoBox">Programme mode currently maps to <strong>${WORKOUT_TEMPLATES[mode.workoutTemplate]}</strong> and <strong>${DIET_TEMPLATES[mode.dietTemplate]}</strong>. You can override either template.</div>
      <div class="actions"><button data-action="generate-plan">Generate new live plan</button><button data-action="regenerate-future" class="secondary">Regenerate future schedule only</button></div>
    `)}
  `);
}
function renderCalendarTab({ trainingPlan, dietPlan, warnings }) {
  const warningHtml = warnings.length ? `<div class="warningPanel">${warnings.map((w) => `<p>${esc(w.message)}</p>`).join('')}</div>` : '';
  return section('Calendar', 'Set rota, equipment, constraints and which meals should be generated. Off-plan ceiling warnings appear here, not as report blockers.', `
    ${warningHtml}
    ${card(`<div class="tableWrap"><table><thead><tr><th>Date</th><th>Shift</th><th>Equipment</th><th>Constraint</th><th>Meals to generate</th><th>Generated training</th><th>Diet warning</th></tr></thead><tbody>${trainingPlan.map((row, i) => renderCalendarRow(row, dietPlan[i], i)).join('')}</tbody></table></div>`)}
  `);
}
function renderCalendarRow(row, dietDay, i) {
  const partial = dietDay.noMeals ? 'No planned meals / untracked day' : dietDay.isPartial ? `Partial diet day: ${dietDay.nutrition.kcal} kcal / ${dietDay.nutrition.protein}g protein planned` : `${dietDay.nutrition.kcal} kcal / ${dietDay.nutrition.protein}g protein`;
  return `<tr class="${isPast(row.date) ? 'past' : ''}">
    <td><input type="date" value="${row.date}" data-row="${i}" data-field="date" /><small>${formatDate(row.date)}${isPast(row.date) ? ' · locked history' : ''}</small></td>
    <td>${selectHtml(row.shift, SHIFTS, `data-row="${i}" data-field="shift"`, 'Select shift')}</td>
    <td>${selectHtml(row.equipment, EQUIPMENT, `data-row="${i}" data-field="equipment"`, 'Select equipment')}</td>
    <td>${selectHtml(row.constraint, CONSTRAINTS, `data-row="${i}" data-field="constraint"`, 'None')}</td>
    <td>${mealChooser(row, i)}</td>
    <td><button class="sessionPill ${statusClass(row.session)}" data-open-workout="${row.date}"><strong>${row.session}</strong>${row.warning ? `<small>${esc(row.warning)}</small>` : ''}</button></td>
    <td><span class="smallTag ${dietDay.isPartial || dietDay.noMeals ? 'warn' : 'ok'}">${esc(partial)}</span></td>
  </tr>`;
}
function mealChooser(row, i) {
  const checks = MEAL_KEYS.map((key) => `<label class="miniCheck"><input type="checkbox" data-meal-toggle="${key}" data-row="${i}" ${checked(row.meals?.[key])} ${row.mealsMode === 'select' ? '' : 'disabled'} />${MEAL_LABELS[key]}</label>`).join('');
  return `<div class="mealChooser"><select data-row="${i}" data-field="mealsMode"><option value="full" ${selectedOption(row.mealsMode, 'full')}>Full diet plan</option><option value="select" ${selectedOption(row.mealsMode, 'select')}>Select meals</option><option value="none" ${selectedOption(row.mealsMode, 'none')}>No planned meals</option></select><div class="miniChecks">${checks}</div></div>`;
}

function renderWorkoutTab({ trainingPlan }) {
  const workouts = trainingPlan.filter((r) => r.session !== 'Rest / flexible');
  return section('Workouts', 'Expandable, date-specific workouts tailored to the equipment selected in the calendar.', `
    ${workouts.map((row) => renderWorkoutPanel(row)).join('') || card('No workouts generated yet.')}
  `);
}
function renderWorkoutPanel(row) {
  const open = state.ui.openWorkoutDate === row.date;
  const items = tailorWorkout(row.session, row.equipment, state.settings.workoutTemplate);
  return `<details class="workoutPanel" ${open ? 'open' : ''} data-workout-date="${row.date}"><summary><span>${formatDate(row.date)} · ${row.session}</span><small>${row.equipment || 'No equipment selected'}</small></summary>${items.map((item) => `<div class="exercise"><div><strong>${esc(item.name)}</strong><p>${esc(item.notes)}</p></div><span>${esc(item.prescription)}</span></div>`).join('')}</details>`;
}

function renderDietTab({ dietPlan }) {
  const sorted = [...dietPlan].sort((a, b) => {
    const ac = state.ui.collapsedDietDays[a.date] ? 1 : 0;
    const bc = state.ui.collapsedDietDays[b.date] ? 1 : 0;
    if (ac !== bc) return ac - bc;
    const today = new Date().toISOString().slice(0, 10);
    if (a.date === today) return -1;
    if (b.date === today) return 1;
    return a.date.localeCompare(b.date);
  });
  return section('Diet plan', 'Ingredient-level plan. Completion/adherence is confirmed in the weekly report tab.', `
    <div class="dietGrid">${sorted.map((day) => renderDietDay(day)).join('')}</div>
  `);
}
function renderDietDay(day) {
  const collapsed = state.ui.collapsedDietDays[day.date];
  if (collapsed) return card(`<div class="collapsedDay"><strong>${formatDate(day.date)}</strong><span>${day.nutrition.kcal ? `${day.nutrition.kcal} kcal / ${day.nutrition.protein}g protein planned` : 'No generated meals'}</span><button data-uncollapse-day="${day.date}" class="secondary">Reopen</button></div>`, 'collapsed');
  return card(`
    <div class="cardTop"><div><h3>${formatDate(day.date)}</h3><p>${classifyDietDay(day, state.mealStatus, state.partialReasons[day.date] || '')}${day.templateName ? ' · ' + esc(day.templateName) : ''}</p></div><div class="macro">${day.noMeals ? 'Not tracked' : `${day.nutrition.kcal} kcal<br>${day.nutrition.protein}g protein`}</div></div>
    ${day.noMeals ? `<div class="infoBox">No meals generated for this day. It will need an explanation in the weekly report.</div>` : day.selectedMeals.map((key) => renderMeal(day.date, key, day.meals[key])).join('')}
    <div class="actions"><button data-collapse-day="${day.date}" class="secondary">Mark day complete in diet view</button></div>
  `);
}
function renderMeal(date, key, mealId) {
  const meal = MEALS[mealId];
  const n = roundNutrition(mealNutrition(mealId));
  const details = mealDetails(mealId).map((line) => `<li><strong>${esc(line.qtyText)}</strong> ${esc(line.label)} <span>${esc(line.guidance)}</span></li>`).join('');
  return `<div class="mealCard"><div class="mealHead"><div><strong>${MEAL_LABELS[key]} · ${esc(meal.name)}</strong><small>${n.kcal} kcal / ${n.protein}g protein</small></div></div><ul>${details}</ul></div>`;
}

function renderShoppingTab({ dietPlan, shopping }) {
  return section('Shopping list', 'Defaults to the current full week. Completed/locked report meals are excluded from live shopping demand.', `
    ${card(`<div class="actions"><button data-action="shopping-week">Full week</button><button data-action="shopping-plan" class="secondary">Full plan</button><button data-action="shopping-clear" class="secondary">Clear</button><label class="inline"><input type="checkbox" data-action="shopping-hide" ${checked(state.ui.hideChecked)} /> Hide checked</label></div><div class="dateChips">${dietPlan.map((d) => `<label><input type="checkbox" data-shopping-date="${d.date}" ${checked(state.ui.shoppingDates.includes(d.date))} />${formatDate(d.date)}</label>`).join('')}</div>`)}
    ${card(`<div class="shoppingList">${shopping.filter((item) => !state.ui.hideChecked || !item.checked).map((item) => `<label class="shopItem"><input type="checkbox" data-shop-item="${item.id}" ${checked(item.checked)} /><div><strong>${esc(item.label)}</strong><span>${esc(item.amount)}</span><small>${esc(item.guidance)}</small></div></label>`).join('') || '<p>No shopping items for the selected dates/statuses.</p>'}</div>`)}
  `);
}

function renderReportTab(c) {
  return section('Weekly report', 'Confirm workouts, meals, partial days, alcohol and subjective note before generating the report.', `
    ${renderValidation(c.validation)}
    ${card(renderSummary(c.summary), 'summaryCard')}
    ${card(renderWorkoutConfirmation(c.trainingPlan))}
    ${card(renderMealConfirmation(c.dietPlan))}
    ${card(renderReportMeta())}
    ${card(`<div class="actions"><button data-action="generate-report" ${c.validation.canGenerate ? '' : 'disabled'}>Generate weekly report</button><button data-action="copy-report" class="secondary">Copy report</button></div><textarea readonly class="reportBox">${esc(state.ui.generatedReport || buildReportText(c))}</textarea>`)}
  `);
}
function renderValidation(validation) {
  const block = validation.blockers.length ? `<div class="blocked"><strong>Report blocked until resolved</strong>${validation.blockers.map((b) => `<p>${esc(b)}</p>`).join('')}</div>` : `<div class="okPanel"><strong>Report fields complete</strong><p>Warnings may still appear, but they do not block generation.</p></div>`;
  const flags = validation.flags.length ? `<div class="warningPanel"><strong>Validation flags / planning warnings</strong>${validation.flags.map((f) => `<p>${esc(f)}</p>`).join('')}</div>` : '';
  return block + flags;
}
function renderSummary(s) {
  return `<h3>Weekly adherence summary</h3><div class="summaryGrid"><span>Planned lifting sessions: <strong>${s.completedLifts}/${s.plannedLifts}</strong></span><span>Cardio/swim: <strong>${s.completedCardio}/${s.plannedCardio}</strong></span><span>Diet days fully completed: <strong>${s.fullDietDays}</strong></span><span>Partial diet days: <strong>${s.partialDietDays}</strong></span><span>Flexible/off-plan days: <strong>${s.flexibleDietDays}</strong></span><span>No-meal/untracked days: <strong>${s.noMealDays}</strong></span></div>`;
}
function renderWorkoutConfirmation(trainingPlan) {
  const rows = trainingPlan.filter((r) => r.session !== 'Rest / flexible');
  return `<h3>Workout completion</h3>${rows.map((row) => { const rec = state.workoutStatus[row.date] || { status: 'unconfirmed', note: '' }; return `<div class="confirmRow"><div><strong>${formatDate(row.date)} · ${row.session}</strong><small>${row.equipment || ''}</small></div><select data-workout-status="${row.date}">${WORKOUT_STATUSES.map((s) => `<option value="${s}" ${selectedOption(rec.status, s)}>${s.replaceAll('_', ' ')}</option>`).join('')}</select><input placeholder="Note if useful / required" value="${esc(rec.note || '')}" data-workout-note="${row.date}" /></div>`; }).join('')}`;
}
function renderMealConfirmation(dietPlan) {
  return `<h3>Diet completion</h3>${dietPlan.map((day) => `<div class="reportDay"><div class="reportDayHead"><strong>${formatDate(day.date)}</strong><span>${classifyDietDay(day, state.mealStatus, state.partialReasons[day.date] || '')} · ${day.noMeals ? 'Not tracked' : `${day.nutrition.kcal} kcal / ${day.nutrition.protein}g protein`}</span></div>${day.isPartial || day.noMeals ? `<input class="full" placeholder="Required explanation for partial/untracked day" value="${esc(state.partialReasons[day.date] || '')}" data-partial-reason="${day.date}" />` : ''}${day.selectedMeals.map((key) => renderMealConfirmRow(day, key)).join('')}</div>`).join('')}`;
}
function renderMealConfirmRow(day, key) {
  const rec = state.mealStatus[`${day.date}:${key}`] || { status: 'unconfirmed', note: '' };
  return `<div class="confirmRow"><div><strong>${MEAL_LABELS[key]}</strong><small>${MEALS[day.meals[key]]?.name || ''}</small></div><select data-meal-status="${day.date}:${key}">${MEAL_STATUSES.map((s) => `<option value="${s}" ${selectedOption(rec.status, s)}>${s.replaceAll('_', ' ')}</option>`).join('')}</select><input placeholder="Reason if off-plan/skipped" value="${esc(rec.note || '')}" data-meal-note="${day.date}:${key}" /></div>`;
}
function renderReportMeta() {
  return `<h3>Alcohol and subjective note</h3><div class="grid two"><label>Alcohol status<select data-report="alcoholStatus">${ALCOHOL_STATUSES.map((s) => `<option value="${s}" ${selectedOption(state.report.alcoholStatus, s)}>${s || 'Select alcohol status'}</option>`).join('')}</select></label><label>Alcohol note<input data-report="alcoholNote" value="${esc(state.report.alcoholNote || '')}" placeholder="Optional note" /></label></div><label>Subjective physique/performance note<textarea data-report="subjectiveNote" placeholder="Felt leaner, puffy, strong, flat, hungry, stressed, etc.">${esc(state.report.subjectiveNote || '')}</textarea></label>`;
}
function buildReportText(c) {
  const s = c.summary;
  const settings = state.settings;
  const lines = [];
  lines.push('TRANSFORMATION ENGINE WEEKLY REPORT FOR CHATGPT');
  lines.push('');
  lines.push('PROGRAMME SETTINGS');
  lines.push(`Programme mode: ${PROGRAMME_MODES[settings.mode].label}`);
  lines.push(`Workout template: ${WORKOUT_TEMPLATES[settings.workoutTemplate]}`);
  lines.push(`Diet template: ${DIET_TEMPLATES[settings.dietTemplate]}`);
  lines.push(`Start date: ${settings.startDate}`);
  lines.push(`Plan length: ${settings.weeks} week(s)`);
  lines.push('');
  lines.push('WEEKLY ADHERENCE SUMMARY');
  lines.push(`Planned lifting sessions: ${s.completedLifts}/${s.plannedLifts} completed`);
  lines.push(`Cardio/swim: ${s.completedCardio}/${s.plannedCardio} completed`);
  lines.push(`Diet days fully completed: ${s.fullDietDays}/${c.dietPlan.length}`);
  lines.push(`Partial diet days: ${s.partialDietDays}/${c.dietPlan.length}`);
  lines.push(`Flexible/off-plan days: ${s.flexibleDietDays}/${c.dietPlan.length}`);
  lines.push(`No-meal/untracked days: ${s.noMealDays}/${c.dietPlan.length}`);
  lines.push(`Alcohol status: ${state.report.alcoholStatus}${state.report.alcoholNote ? ' | note: ' + state.report.alcoholNote : ''}`);
  lines.push(`Subjective note: ${state.report.subjectiveNote}`);
  lines.push('Sleep/body composition screenshots: attached separately');
  lines.push('');
  lines.push('PLANNED CALENDAR');
  c.trainingPlan.forEach((r) => lines.push(`${formatDate(r.date)} | ${r.shift || 'Blank/free'} | ${r.equipment || 'No equipment selected'} | ${r.constraint || 'No constraint'} | ${r.session}${r.warning ? ' | warning: ' + r.warning : ''}`));
  lines.push('');
  lines.push('WORKOUT COMPLETION');
  c.trainingPlan.filter((r) => r.session !== 'Rest / flexible').forEach((r) => { const rec = state.workoutStatus[r.date] || {}; lines.push(`${formatDate(r.date)} | ${r.session} | ${rec.status || 'unconfirmed'}${rec.note ? ' | note: ' + rec.note : ''}`); });
  lines.push('');
  lines.push('DIET COMPLETION');
  c.dietPlan.forEach((d) => { lines.push(`${formatDate(d.date)} | ${classifyDietDay(d, state.mealStatus, state.partialReasons[d.date] || '')}${d.templateName ? ' | template: ' + d.templateName : ''} | ${d.noMeals ? 'not tracked' : `${d.nutrition.kcal} kcal / ${d.nutrition.protein}g protein planned`}${state.partialReasons[d.date] ? ' | explanation: ' + state.partialReasons[d.date] : ''}`); d.selectedMeals.forEach((key) => { const rec = state.mealStatus[`${d.date}:${key}`] || {}; lines.push(`  - ${MEAL_LABELS[key]}: ${MEALS[d.meals[key]]?.name || ''} | ${rec.status || 'unconfirmed'}${rec.note ? ' | note: ' + rec.note : ''}`); }); });
  lines.push('');
  lines.push('VALIDATION FLAGS');
  if (c.validation.flags.length) c.validation.flags.forEach((f) => lines.push(`- ${f}`)); else lines.push('No validation flags.');
  lines.push('');
  lines.push('INTERPRETATION REQUEST');
  lines.push('- Assess whether the week stayed compatible with the current cut/physique target');
  lines.push('- Identify whether training/diet variance needs adjustment next week');
  lines.push('- Interpret alongside Samsung sleep, energy, body composition and activity screenshots');
  return lines.join('\n');
}
function renderSettingsTab() { return section('Settings', 'v2.8 final-for-now build assumptions.', card(`<p>This app is a standalone local-first planner. The weekly report is the main longitudinal archive to paste into the ChatGPT Fitness Programme.</p><p>Macro data is based on explicit ingredient assumptions and label-check flags. Lidl product labels should override app assumptions where they differ.</p>`)); }

function statusClass(session) { if (session === 'Rest / flexible') return 'rest'; if (session === 'Cardio/Swim') return 'cardio'; if (session === 'Lower + Core') return 'lower'; return 'upper'; }

function bindGlobalEvents() {
  document.querySelectorAll('[data-tab]').forEach((btn) => btn.addEventListener('click', () => setState((s) => { s.ui.tab = btn.dataset.tab; })));
  document.querySelector('[data-action="save"]')?.addEventListener('click', () => setState(() => {}, 'Saved locally.'));
  document.querySelector('[data-action="reset"]')?.addEventListener('click', () => { if (confirm('Reset the local v2.8 app state?')) { state = defaultState(); saveState('Reset complete.'); render(); } });
  document.querySelectorAll('[data-plan]').forEach((input) => input.addEventListener('change', (e) => setState((s) => { const field = e.target.dataset.plan; s.settings[field] = field === 'weeks' ? Number(e.target.value) : e.target.value; if (field === 'mode') { s.settings.workoutTemplate = PROGRAMME_MODES[e.target.value].workoutTemplate; s.settings.dietTemplate = PROGRAMME_MODES[e.target.value].dietTemplate; } })));
  document.querySelector('[data-action="generate-plan"]')?.addEventListener('click', () => setState((s) => { s.rows = makeRows(s.settings.startDate, s.settings.weeks); s.workoutStatus = {}; s.mealStatus = {}; s.partialReasons = {}; s.ui.shoppingDates = s.rows.slice(0, 7).map((r) => r.date); s.ui.collapsedDietDays = {}; s.ui.generatedReport = ''; }, 'New live plan generated.'));
  document.querySelector('[data-action="regenerate-future"]')?.addEventListener('click', () => setState((s) => { const today = new Date().toISOString().slice(0, 10); const fresh = makeRows(s.settings.startDate, s.settings.weeks); s.rows = s.rows.map((row, i) => row.date < today ? row : { ...fresh[i], shift: row.shift, equipment: row.equipment, constraint: row.constraint, mealsMode: row.mealsMode, meals: row.meals }); }, 'Future schedule regenerated; past dates preserved.'));
  document.querySelectorAll('[data-row][data-field]').forEach((el) => el.addEventListener('change', (e) => setState((s) => { const i = Number(e.target.dataset.row); const field = e.target.dataset.field; s.rows[i][field] = e.target.value; if (field === 'mealsMode' && e.target.value === 'full') s.rows[i].meals = { breakfast: true, lunch: true, snack: true, dinner: true }; })));
  document.querySelectorAll('[data-meal-toggle]').forEach((el) => el.addEventListener('change', (e) => setState((s) => { const i = Number(e.target.dataset.row); const key = e.target.dataset.mealToggle; s.rows[i].meals[key] = e.target.checked; })));
  document.querySelectorAll('[data-open-workout]').forEach((el) => el.addEventListener('click', (e) => setState((s) => { s.ui.tab = 'workouts'; s.ui.openWorkoutDate = e.currentTarget.dataset.openWorkout; })));
  document.querySelectorAll('[data-collapse-day]').forEach((el) => el.addEventListener('click', (e) => setState((s) => { s.ui.collapsedDietDays[e.target.dataset.collapseDay] = true; })));
  document.querySelectorAll('[data-uncollapse-day]').forEach((el) => el.addEventListener('click', (e) => setState((s) => { delete s.ui.collapsedDietDays[e.target.dataset.uncollapseDay]; })));
  document.querySelectorAll('[data-shopping-date]').forEach((el) => el.addEventListener('change', (e) => setState((s) => { const date = e.target.dataset.shoppingDate; if (e.target.checked) s.ui.shoppingDates = [...new Set([...s.ui.shoppingDates, date])]; else s.ui.shoppingDates = s.ui.shoppingDates.filter((d) => d !== date); })));
  document.querySelector('[data-action="shopping-week"]')?.addEventListener('click', () => setState((s) => { s.ui.shoppingDates = s.rows.slice(0, 7).map((r) => r.date); }));
  document.querySelector('[data-action="shopping-plan"]')?.addEventListener('click', () => setState((s) => { s.ui.shoppingDates = s.rows.map((r) => r.date); }));
  document.querySelector('[data-action="shopping-clear"]')?.addEventListener('click', () => setState((s) => { s.ui.shoppingDates = []; }));
  document.querySelector('[data-action="shopping-hide"]')?.addEventListener('change', (e) => setState((s) => { s.ui.hideChecked = e.target.checked; }));
  document.querySelectorAll('[data-shop-item]').forEach((el) => el.addEventListener('change', (e) => setState((s) => { s.ui.shoppingChecked[e.target.dataset.shopItem] = e.target.checked; })));
  document.querySelectorAll('[data-workout-status]').forEach((el) => el.addEventListener('change', (e) => setState((s) => { const date = e.target.dataset.workoutStatus; s.workoutStatus[date] = { ...(s.workoutStatus[date] || {}), status: e.target.value }; })));
  bindDraftText('[data-workout-note]', (s, e) => { const date = e.target.dataset.workoutNote; s.workoutStatus[date] = { ...(s.workoutStatus[date] || { status: 'unconfirmed' }), note: e.target.value }; });
  document.querySelectorAll('[data-meal-status]').forEach((el) => el.addEventListener('change', (e) => setState((s) => { const id = e.target.dataset.mealStatus; s.mealStatus[id] = { ...(s.mealStatus[id] || {}), status: e.target.value }; })));
  bindDraftText('[data-meal-note]', (s, e) => { const id = e.target.dataset.mealNote; s.mealStatus[id] = { ...(s.mealStatus[id] || { status: 'unconfirmed' }), note: e.target.value }; });
  bindDraftText('[data-partial-reason]', (s, e) => { s.partialReasons[e.target.dataset.partialReason] = e.target.value; });
  document.querySelectorAll('[data-report]').forEach((el) => {
    if (el.tagName === 'SELECT') {
      el.addEventListener('change', (e) => setState((s) => { s.report[e.target.dataset.report] = e.target.value; }));
    } else {
      bindDraftText(`[data-report="${el.dataset.report}"]`, (s, e) => { s.report[e.target.dataset.report] = e.target.value; });
    }
  });
  document.querySelector('[data-action="generate-report"]')?.addEventListener('click', () => setState((s) => { s.ui.generatedReport = buildReportText(computed()); }, 'Weekly report generated.'));
  document.querySelector('[data-action="copy-report"]')?.addEventListener('click', () => { const text = state.ui.generatedReport || buildReportText(computed()); navigator.clipboard?.writeText(text); setState((s) => { s.notice = 'Weekly report copied.'; }); });
}
