// Radar de IA: lee los JSON que exporta el pipeline y arma la página (index.html en español, en/index.html en inglés).
const ACCENT = "#b31b1b";
const GREY = "#c3c8d1";
const BAR = "#7b8394";
// Colores validados con el script de dataviz (contraste y daltonismo) sobre el fondo #f9fafb.
const WORD_COLORS = ["#b31b1b", "#2457c5", "#1f8a70"];
const UP = "#2457c5", DOWN = "#c4621a";  // sube azul, baja naranja
const STYLE = { fontFamily: "inherit", fontSize: "13px", color: "#5d6370" };
const PAGE = 15;
const EN = document.documentElement.lang === "en";
const LOCALE = EN ? "en-US" : "es-AR";
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const tr = (es, en) => (EN ? en : es);

const TASKS = {
  "text-generation": "Generación de texto",
  "image-text-to-text": "Imagen y texto a texto",
  "text-to-image": "Texto a imagen",
  "image-to-image": "Imagen a imagen",
  "text-to-video": "Texto a video",
  "image-to-video": "Imagen a video",
  "text-to-speech": "Texto a voz",
  "automatic-speech-recognition": "Voz a texto",
  "audio-to-audio": "Audio a audio",
  "feature-extraction": "Embeddings",
  "sentence-similarity": "Similitud de frases",
  "text-classification": "Clasificación de texto",
  "any-to-any": "Cualquier formato",
  "image-to-text": "Imagen a texto",
  "robotics": "Robótica",
  "depth-estimation": "Estimación de profundidad",
  "mask-generation": "Segmentación de imágenes",
  "sin tarea": "Sin tarea declarada",
};
// En inglés casi todas las tareas se leen bien tal como las nombra Hugging Face; solo se aclaran estas.
const TASKS_EN = {
  "image-text-to-text": "Image and text to text",
  "automatic-speech-recognition": "Speech to text",
  "feature-extraction": "Embeddings",
  "mask-generation": "Image segmentation",
  "sin tarea": "No task listed",
};

// Los temas y los controles vienen del SQL en español; acá se traducen por id.
// Un tema nuevo sin traducción se muestra en español.
const TOPICS_EN = {
  agentes: ["Agents", "Systems that plan and use tools on their own."],
  razonamiento: ["Reasoning", "Models that solve problems step by step."],
  rag: ["Search and RAG", "Answers grounded in documents retrieved on the fly."],
  seguridad: ["Safety and alignment", "Making models do what is intended without causing harm."],
  multimodal: ["Multimodal", "Models that combine text with images, video or audio."],
  eficiencia: ["Efficiency", "Smaller, faster or cheaper models to run."],
  difusion: ["Diffusion", "Generating images, video and more with diffusion models."],
  robotica: ["Robotics", "AI that acts in the physical world."],
  evaluacion: ["Evaluation", "How we measure what a model can do."],
  audio: ["Speech and audio", "Recognizing and generating speech and sound."],
};
const CHECKS_EN = {
  complete_paper: "Every paper has a title, a summary and a date",
  has_papers: "There are papers to show (an empty page is never published)",
  hf_unique_rank: "No two models share the same place on the Hugging Face list",
  known_topic: "Every topic given to a paper exists, and so does the paper",
  share_range: "No percentage is below 0 or above 100",
  unique_paper: "No paper is repeated",
  warn_freshness: "Data is less than 5 days old",
  weekly_volume: "No week has far fewer papers than usual (that would mean something failed to download)",
};
const WORD_IDEAS = ["agent, llm", "diffusion, transformer", "reasoning", "robot", "safety", "benchmark"];

const nf = new Intl.NumberFormat(LOCALE);
const pct = (x, digits = 1) => `${(x * 100).toLocaleString(LOCALE, { maximumFractionDigits: digits, minimumFractionDigits: digits })}${tr(" %", "%")}`;
const signed = (v) => (Math.abs(v) < 0.05 ? "0" : `${v > 0 ? "+" : ""}${v.toLocaleString(LOCALE, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}`);
const asDate = (s) => new Date(`${s}T00:00:00Z`);
const longDate = (s) => asDate(s).toLocaleDateString(LOCALE, { day: "numeric", month: "long", timeZone: "UTC" });
const shortDate = (s) => asDate(s).toLocaleDateString(LOCALE, { day: "numeric", month: "short", timeZone: "UTC" });
const monthName = (s) => asDate(s).toLocaleDateString(LOCALE, { month: "long", timeZone: "UTC" });
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const lower = (s) => s[0].toLowerCase() + s.slice(1);  // solo la primera letra: "Búsqueda y RAG" → "búsqueda y RAG"
const taskName = (t) => (EN ? TASKS_EN[t] ?? capital(t.replaceAll("-", " ")) : TASKS[t] ?? t.replaceAll("-", " "));
const stem = (w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);  // misma regla que export.py
const $ = (id) => document.getElementById(id);
const per100 = (x) => (x < 0.005 ? tr("menos de 1", "fewer than 1") : String(Math.round(x * 100)));
const trend = (c) => (c >= 0.005 ? tr("Sube", "Up") : c <= -0.005 ? tr("Baja", "Down") : tr("Estable", "Flat"));
// Con un decimal: redondeado, "de 3 a 3" parecería que no cambió nada.
const of100 = (x) => (x * 100).toLocaleString(LOCALE, { maximumFractionDigits: 1 });
const fromTo = (t) => tr(`de ${of100(t.share_start)} a ${of100(t.share_end)} de cada 100 estudios`, `from ${of100(t.share_start)} to ${of100(t.share_end)} of every 100 papers`);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}

// --- Movimiento: secciones que aparecen al llegar, números que cuentan, líneas que se dibujan ---

document.documentElement.classList.add("js");
let animate = !CALM;  // en false al redibujar por cambio de tamaño, para no repetir animaciones

function watchReveal() {
  const sections = document.querySelectorAll(".reveal");
  if (CALM || !("IntersectionObserver" in window)) { sections.forEach((s) => s.classList.add("shown")); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("shown"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -10% 0px" });
  sections.forEach((s) => io.observe(s));
}

function countUp(node, to, format = (n) => nf.format(n)) {
  if (CALM) { node.textContent = format(to); return; }
  const start = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - start) / 1100);
    node.textContent = format(Math.round(to * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Barras que crecen desde el cero (las negativas hacia la izquierda).
function growBars(plot, data, value) {
  if (!animate) return;
  plot.classList.add("grow");
  plot.querySelectorAll('g[data-mark="bar"] rect').forEach((r, i) => { r.style.transformOrigin = value(data[i]) < 0 ? "right" : "left"; });
}

// Línea que se dibuja de izquierda a derecha.
function drawLine(path) {
  if (!animate || !path) return;
  path.setAttribute("pathLength", "1");
  path.classList.add("draw");
}

// Para el lector de pantalla cada gráfico es una imagen con una sola descripción. Plot pone aria-label ("line", "dot")
// en cada grupo, que es inválido en un <g> y solo suma ruido: pasa a data-mark, que es lo que usan growBars y drawLine.
function describe(plot, text) {
  for (const g of plot.querySelectorAll("[aria-label]")) {
    g.dataset.mark = g.getAttribute("aria-label");
    g.removeAttribute("aria-label");
  }
  plot.setAttribute("role", "img");
  plot.setAttribute("aria-label", text);
}

// --- Datos y arranque ---

const state = { topic: null, query: "", all: false, shown: PAGE, task: "", models: PAGE, quiz: null };
let radar, papers, words, topics, weekTotals, taskCounts;
const wordColor = new Map();

async function main() {
  watchReveal();
  const [radarFile, ...rest] = ["data/radar.json", "data/papers.json", "data/words.json"]
    .map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); }));
  rest.forEach((p) => p.catch(() => {}));  // si falla radar.json no se esperan los otros: que no queden como errores sin atender
  try {
    radar = await radarFile;
    // La apertura solo necesita radar.json (27 KB): se muestra sin esperar los estudios (casi 500 KB).
    topics = new Map(radar.topics.map((t) => [t.id, t]));
    if (EN) for (const t of radar.topics) [t.name, t.description] = TOPICS_EN[t.id] ?? [t.name, t.description];
    renderOpening(radar.topics[0]);  // ya viene ordenado del tema más frecuente al menos frecuente
    renderStats();
    [papers, words] = await Promise.all(rest);
  } catch {
    document.body.classList.remove("loading");
    $("dek").textContent = tr("No se pudieron cargar los datos. Recargá la página en unos minutos.", "Couldn't load the data. Reload the page in a few minutes.");
    return;
  }
  if (EN) for (const c of radar.pipeline.checks) c.description = CHECKS_EN[c.name] ?? c.description;
  weekTotals = new Map(radar.weekly.map((d) => [d.week, d.total]));
  state.topic = radar.topics[0].id;

  renderFindings();
  renderQuiz();
  renderTopicList();
  renderTopic();
  renderWordIdeas();
  $("words-input").value = WORD_IDEAS[0];
  renderWords();
  renderModels();
  renderHow();
  document.body.classList.remove("loading");

  $("search").addEventListener("input", (e) => { state.query = e.target.value.trim().toLowerCase(); state.shown = PAGE; renderPapers(); });
  $("all-topics").addEventListener("change", (e) => { state.all = e.target.checked; state.shown = PAGE; renderPapers(); });
  $("more").addEventListener("click", () => { state.shown += PAGE; renderPapers(); });
  $("task").addEventListener("change", (e) => { setTask(e.target.value); });
  $("more-models").addEventListener("click", () => { state.models += PAGE; renderModelRows(); });
  let typing;
  $("words-input").addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(renderWords, 200); });
  // En el celular, esconder la barra del navegador también dispara "resize": solo se redibuja si cambia el ancho.
  let resize, lastWidth = innerWidth;
  addEventListener("resize", () => {
    clearTimeout(resize);
    resize = setTimeout(() => {
      if (innerWidth === lastWidth) return;
      lastWidth = innerWidth;
      animate = false;
      renderChart();
      renderWords();
      if (state.quiz) renderGrowth();
      if (taskCounts) renderTasks();
      animate = !CALM;
    }, 150);
  });
}

// --- Apertura ---

function renderOpening(top) {
  const n = el("span", { class: "big" }, "0");
  $("headline").replaceChildren(...(EN
    ? ["Out of every 100 new AI research papers, ", n, ` are about ${lower(top.name)}`]
    : ["De cada 100 estudios nuevos sobre inteligencia artificial, ", n, ` tratan sobre ${lower(top.name)}`]));
  if (top.share_end < 0.005) n.textContent = per100(top.share_end);
  else countUp(n, Math.round(top.share_end * 100), String);
}

function renderStats() {
  const items = [
    [radar.papers_total, tr("estudios leídos", "papers read")],
    [radar.coverage.days, tr("días de datos", "days of data")],
    [radar.hf.length, tr("modelos seguidos hoy", "models tracked today")],
  ].filter(([n]) => n > 0);
  $("stats").replaceChildren(...items.map(([n, label]) => {
    const num = el("span", { class: "num" }, "0");
    countUp(num, n);
    return el("p", {}, num, el("span", { class: "label" }, label));
  }));
}

// Lo importante en frases cortas, para quien no va a mirar el gráfico.
function renderFindings() {
  const since = monthName(radar.weekly[0]?.week ?? radar.coverage.first_day);
  const byChange = radar.topics.filter((t) => t.change != null).sort((a, b) => b.change - a.change);
  const up = byChange[0], down = byChange.at(-1);
  const items = [tr(`En los últimos 7 días se publicaron ${nf.format(papers.length)} estudios nuevos sobre IA.`, `${nf.format(papers.length)} new AI papers were posted in the last 7 days.`)];
  if (up && up.change >= 0.005) items.push(tr(`${up.name} es el tema que más crece desde ${since}.`, `${up.name} is the fastest-growing topic since ${since}.`));
  if (down && down.change <= -0.005) items.push(tr(`${down.name} es el que más baja.`, `${down.name} is falling the most.`));
  const model = radar.hf[0];
  if (model) {
    const name = model.model_id.split("/").pop(), task = lower(taskName(model.task));
    items.push(tr(`El modelo más popular hoy en Hugging Face es ${name}, que sirve para ${task}.`, `The most popular model on Hugging Face today is ${name}, used for ${task}.`));
  }
  $("findings").replaceChildren(...items.map((t, i) => el("li", { style: `--i: ${i}` }, t)));
}

// --- Juego: ¿qué tema creció más? ---

function renderQuiz() {
  const ranked = radar.topics.filter((t) => t.change != null).sort((a, b) => b.change - a.change);
  if (!ranked.length) { $("quiz-title").parentElement.hidden = true; return; }
  $("quiz-question").textContent = tr(
    `¿Qué tema creés que creció más desde ${monthName(radar.weekly[0].week)}? Elegí uno.`,
    `Which topic do you think grew the most since ${monthName(radar.weekly[0].week)}? Pick one.`);
  const options = [...ranked].sort((a, b) => a.name.localeCompare(b.name, LOCALE));
  $("quiz-options").replaceChildren(...options.map((t) => {
    const b = el("button", { type: "button", class: "chip", "aria-pressed": "false", "data-topic": t.id }, t.name);
    b.addEventListener("click", () => answerQuiz(ranked, t));
    return b;
  }));
  $("quiz-skip").addEventListener("click", () => answerQuiz(ranked, null));
}

function answerQuiz(ranked, pick) {
  const best = ranked[0];
  for (const b of $("quiz-options").children) b.setAttribute("aria-pressed", String(b.dataset.topic === pick?.id));
  $("quiz-verdict").textContent = !pick
    ? tr(`El que más creció es ${best.name}: pasó ${fromTo(best)}.`, `The one that grew the most is ${best.name}: it went ${fromTo(best)}.`)
    : pick === best
      ? tr(`¡Acertaste! ${best.name} es el que más creció: pasó ${fromTo(best)}.`, `You got it! ${best.name} grew the most: it went ${fromTo(best)}.`)
      : tr(`Casi. El que más creció es ${best.name} (${fromTo(best)}). ${pick.name} pasó ${fromTo(pick)}.`,
           `Not quite. ${best.name} grew the most (${fromTo(best)}). ${pick.name} went ${fromTo(pick)}.`);
  $("quiz-verdict").classList.toggle("right", pick === best);
  $("quiz-result").hidden = false;
  state.quiz = { ranked, pick };
  renderGrowth();
}

function renderGrowth() {
  const { ranked, pick } = state.quiz;
  const box = $("growth-chart");
  const width = box.clientWidth || 640;
  const data = ranked.map((t) => ({ ...t, points: t.change * 100, label: t === pick ? `${t.name} ← ${tr("vos", "you")}` : t.name }));
  const longest = Math.max(...data.map((d) => d.label.length));
  const plot = Plot.plot({
    width,
    height: data.length * 34 + 50,
    marginLeft: Math.min(width * 0.45, 12 + longest * 7.5),
    marginRight: 44,
    style: STYLE,
    color: { type: "identity" },
    x: { label: null, grid: true, tickFormat: signed, ticks: width < 500 ? 3 : 6, insetLeft: 30 },
    y: { label: null, domain: data.map((d) => d.label), tickSize: 0 },
    marks: [
      Plot.barX(data, { x: "points", y: "label", fill: (d) => (d.points >= 0 ? UP : DOWN), insetTop: 5, insetBottom: 5 }),
      Plot.ruleX([0], { stroke: "#5d6370" }),
      Plot.text(data.filter((d) => d.points >= 0), { x: "points", y: "label", text: (d) => signed(d.points), textAnchor: "start", dx: 6, fill: "#171a21" }),
      Plot.text(data.filter((d) => d.points < 0), { x: "points", y: "label", text: (d) => signed(d.points), textAnchor: "end", dx: -6, fill: "#171a21" }),
      Plot.tip(data, Plot.pointerY({ x: "points", y: "label", title: (d) => `${d.name}\n${capital(fromTo(d))}\n${tr("Tocá para verlo en detalle", "Click to see it in detail")}` })),
    ],
  });
  describe(plot, tr("Cuánto subió o bajó cada tema.", "How much each topic rose or fell."));
  plot.addEventListener("click", () => {
    if (!plot.value) return;
    selectTopic(plot.value.id);
    $("topics-title").scrollIntoView();
  });
  growBars(plot, data, (d) => d.points);
  box.replaceChildren(plot);
  $("growth-note").textContent = tr(
    "Azul: el tema sube. Naranja: baja. El número dice cuántos estudios de cada 100 ganó o perdió. Tocá una barra para ver ese tema en detalle.",
    "Blue: the topic is rising. Orange: falling. The number is how many papers out of every 100 it gained or lost. Click a bar to see that topic in detail.");
}

// --- Temas ---

function renderTopicList() {
  const list = $("topic-list");
  list.replaceChildren(...radar.topics.map((t) => {
    const change = t.change == null ? "" : trend(t.change);
    const b = el("button", { type: "button", role: "radio", "data-topic": t.id },
      el("span", { class: "name" }, t.name),
      el("span", { class: "share" }, t.share_end == null ? "" : pct(t.share_end, 0)),
      el("span", { class: "change" }, change));
    b.addEventListener("click", () => selectTopic(t.id));
    return b;
  }));
  // Flechas del teclado para moverse entre temas, como en cualquier grupo de opciones.
  list.addEventListener("keydown", (e) => {
    const ids = radar.topics.map((t) => t.id);
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = ids[(ids.indexOf(state.topic) + step + ids.length) % ids.length];
    selectTopic(next);
    list.querySelector(`[data-topic="${next}"]`).focus();
  });
}

function selectTopic(id) {
  if (id === state.topic) return;
  state.topic = id;
  state.shown = PAGE;
  renderTopic();
}

function renderTopic() {
  for (const b of $("topic-list").children) {
    const on = b.dataset.topic === state.topic;
    b.setAttribute("aria-checked", on);
    b.tabIndex = on ? 0 : -1;
  }
  const t = topics.get(state.topic);
  const note = $("topic-note");
  note.replaceChildren(el("strong", {}, t.name), `: ${t.description} `);
  if (t.share_end != null) {
    const since = monthName(radar.weekly[0].week);
    note.append(tr(
      `Hoy aparece en ${per100(t.share_end)} de cada 100 estudios; a principios de ${since}, en ${per100(t.share_start)} de cada 100.`,
      `Today it shows up in ${per100(t.share_end)} of every 100 papers; in early ${since}, in ${per100(t.share_start)} of every 100.`));
  }
  renderChart();
  renderPapers();
}

function renderChart() {
  const box = $("chart");
  const width = box.clientWidth || 640;
  const data = radar.weekly.map((d) => ({ ...d, date: asDate(d.week), name: topics.get(d.topic).name }));
  const sel = data.filter((d) => d.topic === state.topic);
  const plot = Plot.plot({
    width,
    height: Math.max(260, Math.min(400, width * 0.55)),
    marginLeft: 44,
    marginRight: 12,
    style: STYLE,
    x: { type: "utc", label: null, tickFormat: (d) => d.toLocaleDateString(LOCALE, { day: "numeric", month: "short", timeZone: "UTC" }), ticks: width < 500 ? 4 : 8 },
    y: { label: tr("% de los estudios de cada semana", "% of each week's papers"), grid: true, tickFormat: (d) => `${Math.round(d * 100)}${tr(" %", "%")}`, domain: [0, Math.max(...data.map((d) => d.share)) * 1.08] },
    marks: [
      Plot.lineY(data.filter((d) => d.topic !== state.topic), { x: "date", y: "share", z: "topic", stroke: GREY, strokeWidth: 1.2, curve: "monotone-x" }),
      Plot.lineY(sel, { x: "date", y: "share", stroke: ACCENT, strokeWidth: 2.6, curve: "monotone-x" }),
      Plot.dot(sel.slice(-1), { x: "date", y: "share", fill: ACCENT, r: 4 }),
      Plot.text(sel.slice(-1), { x: "date", y: "share", text: (d) => pct(d.share, 0), dy: -14, fill: ACCENT, fontWeight: 700, fontSize: 14 }),
      Plot.tip(data, Plot.pointer({
        x: "date", y: "share", z: "topic",
        title: (d) => tr(
          `${d.name}\nSemana del ${shortDate(d.week)}: ${pct(d.share)}\n${nf.format(d.papers)} de ${nf.format(d.total)} estudios\nTocá para elegir este tema`,
          `${d.name}\nWeek of ${shortDate(d.week)}: ${pct(d.share)}\n${nf.format(d.papers)} of ${nf.format(d.total)} papers\nClick to pick this topic`),
      })),
    ],
  });
  describe(plot, tr(
    `Cuántos de cada 100 estudios por semana tratan cada tema. Resaltado: ${topics.get(state.topic).name}.`,
    `How many of every 100 papers each week are about each topic. Highlighted: ${topics.get(state.topic).name}.`));
  plot.addEventListener("click", () => { if (plot.value) selectTopic(plot.value.topic); });
  drawLine(plot.querySelectorAll('g[data-mark="line"] path')[radar.topics.length - 1]);
  box.replaceChildren(plot);
}

// --- Buscar palabras ---

function renderWordIdeas() {
  const ideas = WORD_IDEAS.filter((idea) => idea.split(", ").every((w) => words.words[stem(w)]));
  $("words-suggest").replaceChildren(el("span", { class: "hint" }, tr("Probá:", "Try:")), ...ideas.map((idea) => {
    const b = el("button", { type: "button", class: "chip" }, idea);
    b.addEventListener("click", () => { $("words-input").value = idea; renderWords(); });
    return b;
  }));
}

function renderWords() {
  const asked = [...new Set($("words-input").value.toLowerCase().split(",").map((w) => w.trim()).filter(Boolean))].slice(0, 3);
  const found = asked.filter((w) => words.words[stem(w)]);
  const missing = asked.filter((w) => !words.words[stem(w)]);
  // Cada palabra conserva su color mientras siga en la búsqueda.
  for (const w of [...wordColor.keys()]) if (!found.includes(w)) wordColor.delete(w);
  for (const w of found) if (!wordColor.has(w)) wordColor.set(w, WORD_COLORS.find((c) => ![...wordColor.values()].includes(c)));

  const note = $("words-note");
  const box = $("words-chart");
  const lines = found.map((w) => {
    const counts = words.words[stem(w)];
    return el("span", { class: "legend" }, el("i", { style: `background: ${wordColor.get(w)}` }),
      tr(`“${w}” aparece en ${nf.format(d3.sum(counts))} títulos en estas ${words.weeks.length} semanas.`,
         `“${w}” shows up in ${nf.format(d3.sum(counts))} titles over these ${words.weeks.length} weeks.`));
  });
  const misses = missing.map((w) => el("span", { class: "legend" },
    tr(`“${w}” casi no aparece en los títulos (menos de 15 veces). Probá con otra palabra en inglés.`,
       `“${w}” barely shows up in titles (fewer than 15 times). Try another word.`)));
  note.replaceChildren(...lines, ...misses);
  if (!asked.length) note.replaceChildren(tr("Escribí una palabra para empezar.", "Type a word to start."));
  if (!found.length) { box.replaceChildren(el("p", { class: "empty-chart" }, tr("Acá vas a ver el gráfico.", "The chart will show up here."))); return; }

  const data = found.flatMap((w) => words.words[stem(w)].map((n, i) => {
    const week = words.weeks[i], total = weekTotals.get(week);
    return { word: w, n, total, week, date: asDate(week), share: n / total, color: wordColor.get(w) };
  }));
  const last = data.filter((d) => d.week === words.weeks.at(-1));
  const width = box.clientWidth || 640;
  const plot = Plot.plot({
    width,
    height: Math.max(240, Math.min(360, width * 0.5)),
    marginLeft: 44,
    marginRight: 12 + Math.max(...found.map((w) => w.length)) * 8,
    style: STYLE,
    color: { type: "identity" },
    x: { type: "utc", label: null, tickFormat: (d) => d.toLocaleDateString(LOCALE, { day: "numeric", month: "short", timeZone: "UTC" }), ticks: width < 500 ? 4 : 8 },
    y: { label: tr("% de los estudios de cada semana", "% of each week's papers"), grid: true, zero: true, tickFormat: (d) => `${(d * 100).toLocaleString(LOCALE, { maximumFractionDigits: 1 })}${tr(" %", "%")}` },
    marks: [
      Plot.lineY(data, { x: "date", y: "share", z: "word", stroke: "color", strokeWidth: 2.4, curve: "monotone-x" }),
      Plot.dot(last, { x: "date", y: "share", fill: "color", r: 4 }),
      Plot.text(last, { x: "date", y: "share", text: "word", textAnchor: "start", dx: 8, fill: "#171a21", fontWeight: 600 }),
      Plot.tip(data, Plot.pointer({
        x: "date", y: "share", z: "word",
        title: (d) => tr(
          `“${d.word}”, semana del ${shortDate(d.week)}\n${nf.format(d.n)} de ${nf.format(d.total)} estudios (${pct(d.share)})`,
          `“${d.word}”, week of ${shortDate(d.week)}\n${nf.format(d.n)} of ${nf.format(d.total)} papers (${pct(d.share)})`),
      })),
    ],
  });
  describe(plot, tr(`Qué porcentaje de los estudios usa en el título: ${found.join(", ")}.`, `Share of papers whose title uses: ${found.join(", ")}.`));
  plot.querySelectorAll('g[data-mark="line"] path').forEach(drawLine);
  box.replaceChildren(plot);
}

// --- Estudios de la semana ---

function renderPapers() {
  const t = topics.get(state.topic);
  const pool = state.all ? papers : papers.filter((p) => p.topics.includes(state.topic));
  const hits = state.query ? pool.filter((p) => p.title.toLowerCase().includes(state.query)) : pool;
  const days = papers.length ? tr(`entre el ${longDate(papers.at(-1).date)} y el ${longDate(papers[0].date)}`, `between ${longDate(papers.at(-1).date)} and ${longDate(papers[0].date)}`) : "";
  $("papers-lead").textContent = EN
    ? (state.all
      ? `${nf.format(papers.length)} papers posted ${days}. Click one to read it on arXiv.`
      : `${nf.format(pool.length)} of the ${nf.format(papers.length)} papers posted ${days} are about ${lower(t.name)}. Click one to read it on arXiv.`)
    : (state.all
      ? `${nf.format(papers.length)} estudios publicados ${days}. Los títulos están en inglés, como se publicaron. Tocá uno para leerlo en arXiv.`
      : `${nf.format(pool.length)} de los ${nf.format(papers.length)} estudios publicados ${days} tratan sobre ${lower(t.name)}. Los títulos están en inglés, como se publicaron. Tocá uno para leerlo en arXiv.`);

  const list = $("paper-list");
  if (!hits.length) {
    list.replaceChildren(el("li", { class: "empty" }, state.query
      ? tr(`Ningún título contiene “${state.query}”. Probá con otra palabra o marcá “Todos los temas”.`, `No title contains “${state.query}”. Try another word or check “All topics”.`)
      : tr("No hay estudios de este tema en los últimos días.", "No papers on this topic in the last few days.")));
  } else {
    list.replaceChildren(...hits.slice(0, state.shown).map((p) => el("li", {},
      el("a", { href: `https://arxiv.org/abs/${p.id}`, target: "_blank", rel: "noopener" }, p.title),
      el("div", { class: "meta" }, `${shortDate(p.date)}, ${p.category}${p.topics.length ? `. ${tr("Temas", "Topics")}: ${p.topics.map((id) => lower(topics.get(id).name)).join(", ")}` : ""}`))));
  }
  const more = $("more");
  more.hidden = hits.length <= state.shown;
  more.textContent = tr(`Ver más estudios (quedan ${nf.format(Math.max(0, hits.length - state.shown))})`, `Show more papers (${nf.format(Math.max(0, hits.length - state.shown))} left)`);
}

// --- Modelos ---

function renderModels() {
  const hf = radar.hf;
  if (!hf.length) {
    $("models-lead").textContent = tr("Todavía no hay fotos de Hugging Face.", "No Hugging Face snapshots yet.");
    for (const id of ["models-wrap", "tasks-chart"]) $(id).closest(".table-wrap, figure").hidden = true;
    $("task").parentElement.hidden = true;
    return;
  }
  taskCounts = d3.rollups(hf, (v) => v.length, (d) => d.task).sort((a, b) => b[1] - a[1]);
  const [topTask, topCount] = taskCounts[0];
  const fresh = hf.filter((m) => m.previous_date && m.previous_rank == null).length;
  const task = lower(taskName(topTask));
  $("models-lead").textContent = tr(
    `Hugging Face es el sitio donde se comparten modelos de IA para que cualquiera los descargue y use. Estos son los 100 que más interés despiertan hoy; ${topCount} sirven para ${task}, el uso más común.` +
      (hf[0].previous_date ? ` ${fresh} son nuevos en la lista desde ayer.` : " Desde mañana vas a ver cuáles suben y cuáles bajan."),
    `Hugging Face is where AI models are shared for anyone to download and use. These are the 100 drawing the most interest today; ${topCount} are for ${task}, the most common use.` +
      (hf[0].previous_date ? ` ${fresh} are new to the list since yesterday.` : " Starting tomorrow you'll see which ones rise and fall."));
  $("models-table").classList.toggle("no-prev", !hf[0].previous_date);
  $("task").append(...taskCounts.map(([task, n]) => el("option", { value: task }, `${taskName(task)} (${n})`)));
  renderTasks();
  renderModelRows();
}

function setTask(task) {
  state.task = task;
  state.models = PAGE;
  $("task").value = task;
  const was = animate;
  animate = false;  // al filtrar no se repite la animación de las barras
  renderTasks();
  animate = was;
  renderModelRows();
}

function renderTasks() {
  const box = $("tasks-chart");
  const width = box.clientWidth || 640;
  const data = taskCounts.slice(0, 8).map(([task, n]) => ({ task, n, name: taskName(task) }));
  const longest = Math.max(...data.map((d) => d.name.length));
  const plot = Plot.plot({
    width,
    height: data.length * 30 + 20,
    marginLeft: Math.min(width * 0.5, 12 + longest * 7.5),
    marginRight: 36,
    style: STYLE,
    color: { type: "identity" },
    x: { axis: null },
    y: { label: null, domain: data.map((d) => d.name), tickSize: 0 },
    marks: [
      Plot.barX(data, { x: "n", y: "name", fill: (d) => (d.task === state.task ? ACCENT : BAR), insetTop: 4, insetBottom: 4 }),
      Plot.text(data, { x: "n", y: "name", text: (d) => String(d.n), textAnchor: "start", dx: 6, fill: "#171a21" }),
      Plot.tip(data, Plot.pointerY({
        x: "n", y: "name",
        title: (d) => tr(`${d.name}: ${d.n} modelos\n${d.task === state.task ? "Tocá para ver todos" : "Tocá para ver solo estos"}`,
                         `${d.name}: ${d.n} models\n${d.task === state.task ? "Click to see all" : "Click to see only these"}`),
      })),
    ],
  });
  describe(plot, tr("Cuántos de los 100 modelos sirven para cada tarea.", "How many of the 100 models are for each task."));
  plot.addEventListener("click", () => { if (plot.value) setTask(plot.value.task === state.task ? "" : plot.value.task); });
  growBars(plot, data, (d) => d.n);
  box.replaceChildren(plot);
}

function movement(m) {
  if (!m.previous_date) return el("span", { class: "same" }, "");
  if (m.previous_rank == null) return el("span", { class: "new" }, tr("nuevo", "new"));
  const d = m.previous_rank - m.rank;
  if (d > 0) return el("span", { class: "up", title: tr(`Subió ${d} puestos`, `Up ${d} places`) }, `▲ ${d}`);
  if (d < 0) return el("span", { class: "down", title: tr(`Bajó ${-d} puestos`, `Down ${-d} places`) }, `▼ ${-d}`);
  return el("span", { class: "same", title: tr("Mismo puesto", "Same place") }, "=");
}

function renderModelRows() {
  const rows = radar.hf.filter((m) => !state.task || m.task === state.task);
  const more = $("more-models");
  more.hidden = rows.length <= state.models;
  more.textContent = tr(`Ver más modelos (quedan ${rows.length - state.models})`, `Show more models (${rows.length - state.models} left)`);
  $("models-table").tBodies[0].replaceChildren(...rows.slice(0, state.models).map((m) => {
    const [author, name] = m.model_id.includes("/") ? m.model_id.split("/") : ["", m.model_id];
    return el("tr", {},
      el("td", {}, String(m.rank)),
      el("td", { class: "move" }, movement(m)),
      el("td", { class: "model" }, el("a", { href: `https://huggingface.co/${m.model_id}`, target: "_blank", rel: "noopener" },
        author ? el("span", { class: "author" }, `${author}/`) : "", name)),
      el("td", {}, taskName(m.task)),
      el("td", { class: "num" }, nf.format(m.likes ?? 0)),
      el("td", { class: "num" }, nf.format(m.days_trending)));
  }));
}

// --- Cómo está hecho ---

function renderHow() {
  const n = radar.pipeline.tables;
  const b = (x) => el("b", {}, x);
  const steps = EN ? [
    ["Download", ["Every day it asks arXiv for new AI papers (", b(nf.format(radar.coverage.days)), " days collected so far) and records which models are trending on Hugging Face."]],
    ["Raw files", ["Stores everything exactly as it arrived, one file per day. If a run is cut short, the next one fills in only what's missing."]],
    ["Cleaning", ["Puts the data in order and removes duplicates: ", b(nf.format(n.raw_arxiv)), " records become ", b(nf.format(n.stg_papers)), " unique papers."]],
    ["Topics", ["Looks for keywords in each title to tell what it's about: ", b(nf.format(n.fct_paper_topics)), " tags across ", b(String(radar.topics.length)), " topics."]],
    ["Summaries", ["Works out how much each topic weighs each week, whether it's rising or falling, and which models are climbing the list."]],
    ["Checks and publishing", ["Verifies the data is sound and publishes this page. The whole run takes ", b(`${nf.format(radar.pipeline.seconds)} seconds`), "."]],
  ] : [
    ["Descarga", ["Todos los días le pide a arXiv los estudios nuevos sobre IA (ya junta ", b(nf.format(radar.coverage.days)), " días) y anota qué modelos son tendencia en Hugging Face."]],
    ["Archivo original", ["Guarda todo tal como llegó, un archivo por día. Si algo se corta, la próxima vez completa solo lo que falta."]],
    ["Limpieza", ["Ordena los datos y saca los repetidos: ", b(nf.format(n.raw_arxiv)), " registros quedan en ", b(nf.format(n.stg_papers)), " estudios únicos."]],
    ["Temas", ["Busca palabras clave en cada título para saber de qué trata: ", b(nf.format(n.fct_paper_topics)), " etiquetas en ", b(String(radar.topics.length)), " temas."]],
    ["Resúmenes", ["Calcula cuánto pesa cada tema cada semana, si sube o baja, y qué modelos suben en la lista."]],
    ["Controles y publicación", ["Revisa que los datos estén bien y publica esta página. Todo tarda ", b(`${nf.format(radar.pipeline.seconds)} segundos`), "."]],
  ];
  $("flow").replaceChildren(...steps.map(([step, what], i) => el("li", { style: `--i: ${i}` }, el("span", { class: "step" }, step), el("span", { class: "what" }, ...what))));
  $("checks").replaceChildren(...radar.pipeline.checks.map((c) => el("li", {},
    el("span", { class: `mark ${c.passed ? "ok" : "warn"}`, "aria-label": c.passed ? tr("Pasó", "Passed") : tr("Aviso", "Warning") }, c.passed ? "✓" : "!"),
    el("span", {}, c.description))));
  const when = new Date(radar.generated_at).toLocaleString(LOCALE, { dateStyle: "long", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
  $("updated").textContent = tr(`Actualizado el ${when} (hora de Argentina).`, `Updated ${when} (Argentina time).`);
}

main();
