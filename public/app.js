'use strict';

const $ = id => document.getElementById(id);
const login = $('login');
const dashboard = $('dashboard');
const loginForm = $('login-form');
const days = $('days');
const activityFilter = $('activity-filter');
const chart = $('revenue-chart');
const pageSize = 8;
let dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
let integer = new Intl.NumberFormat('en-US');
let date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
let shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
let time = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
let report;
let activeRequest;
let page = 0;

async function request(path, options) {
  const response = await fetch(path, options);
  if (!response.headers.get('content-type')?.includes('application/json')) {
    const error = new Error('Open the preview link again and sign in to Coder if prompted.');
    error.status = response.status;
    throw error;
  }
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error);
    error.status = response.status;
    throw error;
  }
  return data;
}

function view(signedIn) {
  $('startup').hidden = true;
  login.hidden = signedIn;
  dashboard.hidden = !signedIn;
  if (signedIn) {
    $('logout-status').textContent = '';
    showTab(property ? currentTab : 'connection');
  } else {
    activeRequest?.abort();
    property = null;
    $('properties').hidden = true;
    $('connect').hidden = false;
    report = undefined;
    $('report-content').hidden = true;
    $('activity-rows').replaceChildren();
    $('daily-rows').replaceChildren();
    $('email').focus();
  }
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = loginForm.querySelector('button');
  submit.disabled = true;
  $('login-status').textContent = '';
  try {
    await request('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('email').value.trim(), password: $('password').value }),
    });
    const { authenticated } = await request('/api/session');
    if (!authenticated) {
      $('login-status').textContent = 'The password was accepted, but this browser did not keep the session. Open the Coder preview directly in a browser tab.';
      return;
    }
    loginForm.reset();
    view(true);
    days.focus();
  } catch (error) {
    $('login-status').textContent = error.status ? translate(error.message) : 'Sign-in is unavailable. Try again.';
    $('password').select();
  } finally {
    submit.disabled = false;
  }
});

const resetForm = $('reset-form');

function showReset(show) {
  loginForm.hidden = show;
  resetForm.hidden = !show;
  $('login-status').textContent = '';
  $('reset-status').textContent = '';
  if (show) {
    $('reset-email').value = $('email').value;
    $('password').value = '';
    $('reset-email').focus();
  } else {
    resetForm.reset();
    $('email').focus();
  }
}

$('forgot-password').addEventListener('click', () => showReset(true));
$('back-to-login').addEventListener('click', () => showReset(false));
resetForm.addEventListener('submit', async event => {
  event.preventDefault();
  const status = $('reset-status');
  const password = $('reset-password').value;
  if (password !== $('confirm-password').value) {
    status.textContent = translate('Passwords do not match.');
    return;
  }
  const submit = resetForm.querySelector('button[type="submit"]');
  const back = $('back-to-login');
  submit.disabled = back.disabled = true;
  status.textContent = '';
  try {
    const email = $('reset-email').value.trim();
    await request('/api/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, code: $('reset-code').value.trim() }),
    });
    showReset(false);
    $('email').value = email;
    $('login-status').textContent = translate('Password updated. Sign in with your new password.');
    $('password').focus();
  } catch (error) {
    status.textContent = translate(error.status ? error.message : 'Password reset is unavailable. Try again.');
  } finally {
    submit.disabled = back.disabled = false;
  }
});

$('logout').addEventListener('click', async () => {
  const logout = $('logout');
  logout.disabled = true;
  $('logout-status').textContent = '';
  try {
    await request('/api/logout', { method: 'POST' });
    view(false);
  } catch {
    $('logout-status').textContent = 'Sign-out failed. Try again.';
  } finally {
    logout.disabled = false;
  }
});

async function loadReport() {
  activeRequest?.abort();
  const controller = new AbortController();
  activeRequest = controller;
  const status = $('report-status');
  const content = $('report-content');
  $('retry').hidden = true;
  status.hidden = false;
  status.textContent = translate('Loading report...');
  content.hidden = true;
  $('report-period').textContent = 'USD / UTC';
  try {
    const data = await request('/api/report?days=' + encodeURIComponent(days.value) + '&property=' + encodeURIComponent(property), { signal: controller.signal });
    if (controller.signal.aborted || currentTab === 'connection') return;
    if (!data.points.length) {
      status.textContent = 'No transaction data is available for this date range.';
      return;
    }
    report = data;
    page = 0;
    status.hidden = true;
    content.hidden = false;
    renderReport();
    renderAlerts();
  } catch (error) {
    if (controller.signal.aborted || currentTab === 'connection') return;
    if (error.status === 401) {
      $('login-status').textContent = translate('Your preview session expired. Sign in again.');
      view(false);
      return;
    }
    content.hidden = true;
    status.hidden = false;
    status.textContent = translate('The report is unavailable. Try refreshing the data.');
    $('retry').hidden = false;
  }
}

function money(cents) {
  return dollars.format(cents / 100);
}

function cell(row, value, className = '') {
  const element = row.insertCell();
  element.textContent = value;
  element.className = className;
  return element;
}

function renderReport() {
  const { totals, points, activity, generatedAt } = report;
  const start = date.format(new Date(points[0].date));
  const end = date.format(new Date(points.at(-1).date));
  $('report-period').textContent = report.property + ' / ' + start + ' – ' + end + ' / USD / UTC';
  $('gross').textContent = money(totals.gross);
  $('purchases').textContent = integer.format(totals.purchases);
  $('refunded').textContent = money(totals.refunded);
  $('net').textContent = money(totals.gross - totals.refunded);
  $('refund-count').textContent = integer.format(totals.refunds) + ' ' + translate(totals.refunds === 1 ? 'refund event' : 'refund events');
  $('report-fetched').textContent = translate('Fetched') + ' ' + time.format(new Date(generatedAt)) + ' UTC / ' + translate('Sample data');
  $('activity-note').textContent = translate('Recent events:') + ' ' + integer.format(activity.length);
  chart.setAttribute('aria-label', 'Daily gross revenue and refunds from ' + start + ' to ' + end + '. Daily values are available in the table below.');
  const dailyRows = $('daily-rows');
  dailyRows.replaceChildren();
  for (const point of points) {
    const row = dailyRows.insertRow();
    cell(row, date.format(new Date(point.date)));
    cell(row, money(point.gross), 'amount');
    cell(row, money(point.refunded), 'amount');
  }
  renderPurchaseTrend(points);
  drawChart();
  renderActivity();
}

function renderPurchaseTrend(points) {
  const peak = Math.max(1, ...points.map(point => point.purchases));
  const rows = $('purchase-rows');
  rows.replaceChildren();
  $('purchase-plot').replaceChildren(...points.map(point => {
    const label = date.format(new Date(point.date));
    const row = rows.insertRow();
    cell(row, label);
    cell(row, integer.format(point.purchases), 'amount');
    const bar = document.createElement('meter');
    bar.max = peak;
    bar.value = point.purchases;
    bar.title = label + ' / ' + integer.format(point.purchases);
    return bar;
  }));
  $('plot-start').textContent = shortDate.format(new Date(points[0].date));
  $('plot-end').textContent = shortDate.format(new Date(points.at(-1).date));
}

function renderActivity() {
  if (!report) return;
  const filter = activityFilter.value;
  const events = filter === 'all' ? report.activity : report.activity.filter(event => event.type === filter);
  const offset = page * pageSize;
  const last = Math.min(offset + pageSize, events.length);
  const rows = $('activity-rows');
  rows.replaceChildren();
  for (const event of events.slice(offset, last)) {
    const row = rows.insertRow();
    cell(row, event.id);
    const pill = document.createElement('span');
    pill.className = event.type === 'Refund' ? 'event-pill refund' : 'event-pill';
    pill.textContent = translate(event.type);
    row.insertCell().append(pill);
    cell(row, time.format(new Date(event.time)));
    cell(row, money(event.amount), 'amount');
  }
  $('activity-empty').hidden = events.length > 0;
  $('pagination').hidden = events.length === 0;
  $('page-info').textContent = (offset + 1) + ' ' + translate('to') + ' ' + last + ' ' + translate('of') + ' ' + events.length;
  $('previous').disabled = page === 0;
  $('next').disabled = last === events.length;
}

function drawChart() {
  if (!report || currentTab !== 'revenue' || $('report-content').hidden) return;
  const { points } = report;
  const { width, height } = chart.getBoundingClientRect();
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  chart.width = Math.round(width * scale);
  chart.height = Math.round(height * scale);
  const context = chart.getContext('2d');
  if (!context) return;
  context.scale(scale, scale);

  const left = 46;
  const right = width - 8;
  const bottom = height - 31;
  const top = 14;
  const step = (right - left) / points.length;
  const barWidth = Math.min(24, step * .34);
  const peak = Math.max(100_000, Math.ceil(Math.max(...points.map(point => point.gross)) / 100_000) * 100_000);
  const valueY = amount => bottom - (bottom - top) * amount / peak;
  const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
  context.font = '12px sans-serif';
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--muted');
  context.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--line');
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  for (let tick = 0; tick <= 4; tick++) {
    const value = peak * tick / 4;
    const y = valueY(value);
    context.fillText('$' + compact.format(value / 100), left - 7, y);
    context.beginPath();
    context.moveTo(left, y + .5);
    context.lineTo(right, y + .5);
    context.stroke();
  }

  const labelStep = Math.max(1, Math.ceil(62 / step));
  context.textAlign = 'center';
  for (const [index, point] of points.entries()) {
    const x = left + (index + .5) * step;
    const grossY = valueY(point.gross);
    const refundY = valueY(point.refunded);
    context.fillStyle = '#356990';
    context.fillRect(x - barWidth, grossY, barWidth, bottom - grossY);
    context.fillStyle = '#ad5834';
    context.fillRect(x + 1, refundY, barWidth, bottom - refundY);
    if (index % labelStep === 0) {
      context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--muted');
      context.fillText(shortDate.format(new Date(point.date)), x, bottom + 16);
    }
  }
}

let property = null;
let currentTab = 'connection';
const tabs = [...document.querySelectorAll('[data-tab]')];
const panels = [...document.querySelectorAll('[data-view]')];

function showTab(tab) {
  currentTab = tab;
  const connection = tab === 'connection';
  $('connection').hidden = !connection;
  $('date-control').hidden = connection;
  $('view-title').textContent = translate(tabs.find(button => button.dataset.tab === tab).dataset.english);
  for (const button of tabs) {
    button.disabled = !property && button.dataset.tab !== 'connection';
    if (button.dataset.tab === tab) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  for (const panel of panels) panel.hidden = panel.dataset.view !== tab;
  if (connection) {
    activeRequest?.abort();
    $('report-content').hidden = true;
    $('report-status').hidden = true;
    $('retry').hidden = true;
    $('report-period').textContent = '';
  } else {
    loadReport();
  }
}

for (const tab of tabs) {
  tab.dataset.english = tab.textContent.trim();
  tab.addEventListener('click', () => showTab(tab.dataset.tab));
}
$('open-revenue').addEventListener('click', () => {
  showTab('revenue');
  $('view-title').focus();
});
$('connect').addEventListener('click', () => {
  $('properties').hidden = false;
  $('connect').hidden = true;
  $('properties').querySelector('button').focus();
});
for (const button of document.querySelectorAll('[data-property]')) {
  button.addEventListener('click', () => {
    property = button.dataset.property;
    showTab('overview');
    $('view-title').focus();
  });
}

const rules = [
  ['red', 'Critical', 'Zero purchases on a completed reporting day after an active baseline.'],
  ['red', 'Critical', 'Gross revenue falls 50% or more against the recent daily baseline.'],
  ['orange', 'Warning', 'Purchase volume falls 25% or more against the recent daily baseline.'],
  ['orange', 'Warning', 'Refunds exceed 10% of gross revenue for the reporting day.'],
  ['green', 'Notice', 'Above baseline: gross revenue is at least 20% higher.'],
  ['green', 'Notice', 'No refund events were recorded on the reporting day.'],
];

function renderAlerts() {
  $('alert-list').replaceChildren(...rules.map(([color, severity, description]) => {
    const row = document.createElement('li');
    const label = document.createElement('strong');
    label.className = color;
    label.textContent = translate(severity);
    const detail = document.createElement('span');
    detail.textContent = translate(description);
    row.append(label, detail);
    return row;
  }));
}

days.addEventListener('change', loadReport);
$('retry').addEventListener('click', loadReport);
activityFilter.addEventListener('change', () => {
  page = 0;
  renderActivity();
});
$('previous').addEventListener('click', () => {
  page--;
  renderActivity();
});
$('next').addEventListener('click', () => {
  page++;
  renderActivity();
});
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(drawChart).observe($('chart'));
} else {
  window.addEventListener('resize', drawChart);
}

const dutch = {
  'Purchases, refunds, and revenue in one place.': 'Aankopen, terugbetalingen en omzet op een plek.',
  'Forgot password?': 'Wachtwoord vergeten?', 'Reset password': 'Wachtwoord herstellen',
  'Run this command in your Coder project terminal to generate a reset code. It expires in 10 minutes.': 'Voer dit commando uit in de terminal van je Coder-project. De herstelcode is 10 minuten geldig.',
  'Reset code': 'Herstelcode', 'New password': 'Nieuw wachtwoord',
  'Confirm password': 'Bevestig wachtwoord', 'Back to sign in': 'Terug naar aanmelden',
  'Passwords do not match.': 'De wachtwoorden komen niet overeen.',
  'Choose a password with at least 15 characters.': 'Kies een wachtwoord van minstens 15 tekens.',
  'Email or reset code is invalid or expired.': 'Het e-mailadres of de herstelcode is ongeldig of verlopen.',
  'Password updated. Sign in with your new password.': 'Wachtwoord gewijzigd. Meld je aan met je nieuwe wachtwoord.',
  'Password reset is unavailable. Try again.': 'Wachtwoordherstel is niet beschikbaar. Probeer het opnieuw.', 
  'Purchase volume': 'Aankoopvolume', 'Daily purchase events': 'Aankopen per dag', 'View revenue': 'Bekijk omzet',
  'Language': 'Taal', 'Dark mode': 'Donkere modus', 'Light mode': 'Lichte modus',
  'Transaction monitor': 'Transactiemonitor', 'Sign in to the preview.': 'Meld je aan bij de demo.',
  'Email address': 'E-mailadres', 'Password': 'Wachtwoord', 'Sign in': 'Aanmelden',
  'Sign out': 'Afmelden', 'GA4 demo property': 'GA4-demo',
  'Checking your preview session...': 'Je demosessie wordt gecontroleerd...',
  'GA4 connection': 'GA4-koppeling', 'Overview': 'Overzicht', 'Transactions': 'Transacties',
  'Revenue': 'Omzet', 'Alerts': 'Meldingen', 'Connect to GA4 demo': 'Verbinden met GA4-demo',
  'Sample data preview. Google authorization will be available when live access is configured.': 'Demo met voorbeeldgegevens. Google-autorisatie volgt zodra live toegang is ingesteld.',
  'Date range': 'Datumbereik', 'Last 7 days': 'Afgelopen 7 dagen', 'Last 14 days': 'Afgelopen 14 dagen',
  'Last 30 days': 'Afgelopen 30 dagen', 'Retry report': 'Rapport opnieuw laden',
  'Gross revenue': 'Bruto-omzet', 'Before refunds': 'Vóór terugbetalingen', 'Purchases': 'Aankopen',
  'Purchase': 'Aankoop', 'Refund': 'Terugbetaling', 'Purchase events': 'Aankoopgebeurtenissen',
  'Refunded amount': 'Terugbetaald bedrag', 'Net revenue': 'Netto-omzet', 'Gross revenue less refunds': 'Bruto-omzet min terugbetalingen',
  'Recent transactions': 'Recente transacties', 'Transaction type': 'Transactietype',
  'All activity': 'Alle activiteit', 'Refunds': 'Terugbetalingen', 'Transaction ID': 'Transactie-ID',
  'Event': 'Gebeurtenis', 'Date (UTC)': 'Datum (UTC)', 'Amount': 'Bedrag',
  'No matching transactions.': 'Geen overeenkomende transacties.', 'Previous': 'Vorige', 'Next': 'Volgende',
  'Revenue trend': 'Omzettrend', 'View daily values': 'Bekijk dagwaarden',
  'Monitoring rules': 'Meldingsregels', 'Example rules for live monitoring.': 'Voorbeeldregels voor live monitoring.',
  "Evaluate completed reporting days after the property's reporting delay.": 'Beoordeel afgeronde dagen nadat de rapportagevertraging is verstreken.',
  'Critical': 'Kritiek', 'Warning': 'Waarschuwing', 'Notice': 'Informatie', 'Fetched': 'Opgehaald', 'Sample data': 'Voorbeeldgegevens',
  'Zero purchases on a completed reporting day after an active baseline.': 'Geen aankopen op een afgeronde dag na een periode met aankopen.',
  'Gross revenue falls 50% or more against the recent daily baseline.': 'De bruto-omzet daalt minstens 50% ten opzichte van het recente daggemiddelde.',
  'Purchase volume falls 25% or more against the recent daily baseline.': 'Het aankoopvolume daalt minstens 25% ten opzichte van het recente daggemiddelde.',
  'Refunds exceed 10% of gross revenue for the reporting day.': 'Terugbetalingen zijn meer dan 10% van de bruto-omzet op die dag.',
  'Above baseline: gross revenue is at least 20% higher.': 'De bruto-omzet ligt minstens 20% boven het daggemiddelde.',
  'No refund events were recorded on the reporting day.': 'Er zijn op die dag geen terugbetalingen geregistreerd.',
  'Loading report...': 'Rapport laden...', 'Email or password is incorrect.': 'E-mailadres of wachtwoord is onjuist.',
  'Your preview session expired. Sign in again.': 'Je demosessie is verlopen. Meld je opnieuw aan.',
  'The report is unavailable. Try refreshing the data.': 'Het rapport is niet beschikbaar. Probeer het opnieuw te laden.',
  'refund event': 'terugbetaling', 'refund events': 'terugbetalingen',
  'Recent events:': 'Recente gebeurtenissen:', 'to': 't/m', 'of': 'van',
};

function preference(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

let language = preference('language') === 'nl' ? 'nl' : 'en';
let theme = preference('theme') === 'dark' ? 'dark' : 'light';
const labels = [...document.querySelectorAll('h1,h2,p,label,summary,th,option,button,span,small,a')]
  .filter(node => !node.children.length && Object.hasOwn(dutch, node.textContent.trim()))
  .map(node => [node, node.textContent.trim()]);

function translate(value) {
  return language === 'nl' ? dutch[value] ?? value : value;
}

function applyPreferences() {
  document.documentElement.lang = language;
  document.documentElement.dataset.theme = theme;
  $('language').value = language;
  $('language').setAttribute('aria-label', translate('Language'));
  $('theme').setAttribute('aria-pressed', String(theme === 'dark'));
  for (const [node, label] of labels) node.textContent = translate(label);
  $('theme').textContent = translate(theme === 'dark' ? 'Light mode' : 'Dark mode');
  $('view-title').textContent = translate(tabs.find(button => button.dataset.tab === currentTab).dataset.english);
  const locale = language === 'nl' ? 'nl-NL' : 'en-US';
  dollars = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' });
  integer = new Intl.NumberFormat(locale);
  date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  shortDate = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  if (report) renderReport();
  renderAlerts();
}

$('language').addEventListener('change', () => {
  language = $('language').value;
  preference('language', language);
  applyPreferences();
});
$('theme').addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  preference('theme', theme);
  applyPreferences();
});
applyPreferences();

request('/api/session').then(({ authenticated }) => view(authenticated)).catch(error => {
  view(false);
  $('login-status').textContent = error.status ? translate(error.message) : 'The preview server is unavailable. Try refreshing the page.';
});
