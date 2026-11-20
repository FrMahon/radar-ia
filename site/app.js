// Radar de IA: lee los JSON que exporta el pipeline y arma la página (index.html en español, en/index.html en inglés).
const ACCENT = "#b31b1b";
const GREY = "#c3c8d1";
const PAGE = 15;
const EN = document.documentElement.lang === "en";
const LOCALE = EN ? "en-US" : "es-AR";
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
  complete_paper: "Every paper has a title, abstract and date",
  has_papers: "There are arXiv papers to show (with no data, an empty page is never published)",
  hf_unique_rank: "In each Hugging Face snapshot, one rank per model and one model per rank",
  known_topic: "Every tag points to a topic in the taxonomy and to an existing paper",
  share_range: "Weekly shares are between 0 and 1",
  unique_paper: "Each paper appears only once",
  warn_freshness: "Data is less than 5 days old",
  weekly_volume: "No week has less than 40% of the average volume (that would be a gap in the extraction)",
};

const nf = new Intl.NumberFormat(LOCALE);
const pct = (x, digits = 1) => `${(x * 100).toLocaleString(LOCALE, { maximumFractionDigits: digits, minimumFractionDigits: digits })}${tr(" %", "%")}`;
const asDate = (s) => new Date(`${s}T00:00:00Z`);
const longDate = (s) => asDate(s).toLocaleDateString(LOCALE, { day: "numeric", month: "long", timeZone: "UTC" });
const shortDate = (s) => asDate(s).toLocaleDateString(LOCALE, { day: "numeric", month: "short", timeZone: "UTC" });
const monthName = (s) => asDate(s).toLocaleDateString(LOCALE, { month: "long", timeZone: "UTC" });
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const lower = (s) => s[0].toLowerCase() + s.slice(1);  // solo la primera letra: "Búsqueda y RAG" → "búsqueda y RAG"
const taskName = (t) => (EN ? TASKS_EN[t] ?? capital(t.replaceAll("-", " ")) : TASKS[t] ?? t.replaceAll("-", " "));
const $ = (id) => document.getElementById(id);
const per100 = (x) => (x < 0.005 ? tr("menos de 1", "fewer than 1") : String(Math.round(x * 100)));
const trend = (c) => (c >= 0.005 ? tr("Sube", "Up") : c <= -0.005 ? tr("Baja", "Down") : tr("Estable", "Flat"));

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}

const state = { topic: null, query: "", all: false, shown: PAGE, task: "", models: PAGE };
let radar, papers, topics;

async function main() {
  try {
    [radar, papers] = await Promise.all(
      ["data/radar.json", "data/papers.json"].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); }))
    );
  } catch {
    $("dek").textContent = tr("No se pudieron cargar los datos. Recargá la página en unos minutos.", "Couldn't load the data. Reload the page in a few minutes.");
    return;
  }
  if (EN) {
    for (const t of radar.topics) [t.name, t.description] = TOPICS_EN[t.id] ?? [t.name, t.description];
    for (const c of radar.pipeline.checks) c.description = CHECKS_EN[c.name] ?? c.description;
  }
  topics = new Map(radar.topics.map((t) => [t.id, t]));
  const top = radar.topics[0];  // ya viene ordenado del tema más frecuente al menos frecuente
  state.topic = top.id;

  renderOpening(top);
  renderFindings();
  renderTopicList();
  renderTopic();
  renderModels();
  renderHow();

  $("search").addEventListener("input", (e) => { state.query = e.target.value.trim().toLowerCase(); state.shown = PAGE; renderPapers(); });
  $("all-topics").addEventListener("change", (e) => { state.all = e.target.checked; state.shown = PAGE; renderPapers(); });
  $("more").addEventListener("click", () => { state.shown += PAGE; renderPapers(); });
  $("task").addEventListener("change", (e) => { state.task = e.target.value; state.models = PAGE; renderModelRows(); });
  $("more-models").addEventListener("click", () => { state.models += PAGE; renderModelRows(); });
  let resize;
  addEventListener("resize", () => { clearTimeout(resize); resize = setTimeout(renderChart, 150); });
}

function renderOpening(top) {
  $("headline").textContent = tr(
    `De cada 100 estudios nuevos sobre inteligencia artificial, ${per100(top.share_end)} tratan sobre ${lower(top.name)}`,
    `Out of every 100 new AI research papers, ${per100(top.share_end)} are about ${lower(top.name)}`);
  $("dek").textContent = tr(
    `Es el tema más frecuente entre los ${nf.format(radar.papers_total)} estudios publicados desde el ${longDate(radar.coverage.first_day)} en arXiv, el sitio donde investigadores de todo el mundo comparten su trabajo. Abajo podés ver los demás temas, los estudios de esta semana y los modelos de IA más populares del momento. Se actualiza solo todos los días.`,
    `It's the most common topic among the ${nf.format(radar.papers_total)} papers posted on arXiv since ${longDate(radar.coverage.first_day)}. arXiv is where researchers around the world share their work. Below are the other topics, this week's papers and the most popular AI models right now. It updates itself every day.`);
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
  $("findings").replaceChildren(...items.map((t) => el("li", {}, t)));
}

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
    style: { fontFamily: "inherit", fontSize: "13px", color: "#5d6370" },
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
  plot.setAttribute("aria-label", tr(
    `Cuántos de cada 100 estudios por semana tratan cada tema. Resaltado: ${topics.get(state.topic).name}.`,
    `How many of every 100 papers each week are about each topic. Highlighted: ${topics.get(state.topic).name}.`));
  plot.addEventListener("click", () => { if (plot.value) selectTopic(plot.value.topic); });
  box.replaceChildren(plot);
}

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

function renderModels() {
  const hf = radar.hf;
  if (!hf.length) { $("models-lead").textContent = tr("Todavía no hay fotos de Hugging Face.", "No Hugging Face snapshots yet."); $("models-wrap").hidden = true; $("task").parentElement.hidden = true; return; }
  const counts = d3.rollups(hf, (v) => v.length, (d) => d.task).sort((a, b) => b[1] - a[1]);
  const [topTask, topCount] = counts[0];
  const fresh = hf.filter((m) => m.previous_date && m.previous_rank == null).length;
  const task = lower(taskName(topTask));
  $("models-lead").textContent = tr(
    `Hugging Face es el sitio donde se comparten modelos de IA para que cualquiera los descargue y use. Estos son los 100 que más interés despiertan hoy; ${topCount} sirven para ${task}, el uso más común.` +
      (hf[0].previous_date ? ` ${fresh} son nuevos en la lista desde ayer.` : " Desde mañana vas a ver cuáles suben y cuáles bajan."),
    `Hugging Face is where AI models are shared for anyone to download and use. These are the 100 drawing the most interest today; ${topCount} are for ${task}, the most common use.` +
      (hf[0].previous_date ? ` ${fresh} are new to the list since yesterday.` : " Starting tomorrow you'll see which ones rise and fall."));
  $("models-table").classList.toggle("no-prev", !hf[0].previous_date);
  $("task").append(...counts.map(([task, n]) => el("option", { value: task }, `${taskName(task)} (${n})`)));
  renderModelRows();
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

function renderHow() {
  const n = radar.pipeline.tables;
  const b = (x) => el("b", {}, x);
  const steps = EN ? [
    ["Download", ["Every day it asks arXiv for new AI papers (", b(nf.format(radar.coverage.days)), " days collected so far) and records which models are trending on Hugging Face."]],
    ["Raw files", ["Stores everything exactly as it arrived, one file per day. If a run is cut short, the next one fills in only what's missing."]],
    ["Cleaning (staging)", ["Loads the data into a SQLite database and removes duplicates: ", b(nf.format(n.raw_arxiv)), " records become ", b(nf.format(n.stg_papers)), " unique papers."]],
    ["Topics", ["Looks for keywords in each title to tell what it's about: ", b(nf.format(n.fct_paper_topics)), " tags across ", b(String(radar.topics.length)), " topics."]],
    ["Summaries (marts)", ["Computes with SQL how much each topic weighs per week, whether it's rising or falling, and who's climbing the model ranking."]],
    ["Checks and publishing", ["Verifies the data is sound and publishes this page. The whole run takes ", b(`${nf.format(radar.pipeline.seconds)} seconds`), "."]],
  ] : [
    ["Descarga", ["Todos los días le pide a arXiv los estudios nuevos sobre IA (ya junta ", b(nf.format(radar.coverage.days)), " días) y anota qué modelos son tendencia en Hugging Face."]],
    ["Archivo original", ["Guarda todo tal como llegó, un archivo por día. Si algo se corta, la próxima vez completa solo lo que falta."]],
    ["Limpieza (staging)", ["Ordena los datos en una base SQLite y saca repetidos: ", b(nf.format(n.raw_arxiv)), " registros quedan en ", b(nf.format(n.stg_papers)), " estudios únicos."]],
    ["Temas", ["Busca palabras clave en cada título para saber de qué trata: ", b(nf.format(n.fct_paper_topics)), " etiquetas en ", b(String(radar.topics.length)), " temas."]],
    ["Resúmenes (marts)", ["Calcula con SQL cuánto pesa cada tema por semana, si sube o baja, y quién sube en el ranking de modelos."]],
    ["Controles y publicación", ["Revisa que los datos estén bien y publica esta página. Todo tarda ", b(`${nf.format(radar.pipeline.seconds)} segundos`), "."]],
  ];
  $("flow").replaceChildren(...steps.map(([step, what]) => el("li", {}, el("span", { class: "step" }, step), el("span", { class: "what" }, ...what))));
  $("checks").replaceChildren(...radar.pipeline.checks.map((c) => el("li", {},
    el("span", { class: `mark ${c.passed ? "ok" : "warn"}`, "aria-label": c.passed ? tr("Pasó", "Passed") : tr("Aviso", "Warning") }, c.passed ? "✓" : "!"),
    el("span", {}, c.description))));
  const when = new Date(radar.generated_at).toLocaleString(LOCALE, { dateStyle: "long", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
  $("updated").textContent = tr(`Actualizado el ${when} (hora de Argentina).`, `Updated ${when} (Argentina time).`);
}

main();
