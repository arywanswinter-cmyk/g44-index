const RoomDiscovery = (() => {
// Use catalogue memberships, never text in biographies, to connect artists.
// Names serve only to *exclude* possible duplicates across school records.
function createDiscovery({ artists, shows = [], places = [], wall = [] }) {
  const byId = new Map(artists.map((a) => [a.handle, a]));
  const names = new Map();
  const covers = new Map(wall);
  const evidence = new Map();
  const practices = new Map();
  const programmes = new Map();
  const placeLabels = {
    "exhibition-organiser": "Organiser",
    "explicit-representation": "Gallery",
    "gallery-relationship": "Gallery",
    "public-collection": "Collection",
  };

  function record(kind, index, row, label, title) {
    if (!label || !title) return;
    const members = [...new Set(row.artistHandles)].filter((k) => byId.has(k)).sort();
    if (members.length < 2) return;
    const group = { members, context: { kind, index, reason: label + " · " + title } };
    for (const k of members) {
      if (!evidence.has(k)) evidence.set(k, []);
      evidence.get(k).push(group);
    }
  }
  shows.forEach((s, i) => record("show", i, s, "Exhibition", s.title));
  places.forEach((p, i) => record("place", i, p, placeLabels[p.type], p.name));

  function programme(a) {
    return a.school && a.course && a.year && JSON.stringify([a.school, a.course, a.year]);
  }
  for (const handle of [...byId.keys()].sort()) {
    const a = byId.get(handle);
    names.set(handle, a.name.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
    for (const tag of new Set(a.disciplines)) {
      if (!tag) continue;
      if (!practices.has(tag))
        practices.set(tag, { members: [], context: { kind: "discipline", tag, reason: "Practice · " + tag } });
      practices.get(tag).members.push(handle);
    }
    const key = programme(a);
    if (!key) continue;
    if (!programmes.has(key))
      programmes.set(key, {
        members: [],
        context: { kind: "programme", reason: "Same programme and year · " + a.course },
      });
    programmes.get(key).members.push(handle);
  }

  // Rotate the starting point for equivalent peers. The order stays stable
  // across visits and is independent of grades, thumbnail availability and
  // the order in which the schools were imported.
  function startAt(key, length) {
    let value = 2166136261;
    for (const char of key) value = Math.imul(value ^ char.codePointAt(0), 16777619);
    return (value >>> 0) % length;
  }

  return function discover(artist) {
    const a = byId.get(artist?.handle);
    if (!a) return [];
    const result = [];
    const seen = new Set([names.get(a.handle)]);
    const years = new Set([a.year]);
    const schools = new Set([a.school]);

    function choose({ members, context }) {
      const peers = members.filter((k) => !seen.has(names.get(k))).map((k) => byId.get(k));
      if (!peers.length) return;
      // Look beyond the starting school if the first three share it. Rotate
      // within the eligible set, avoiding bias towards the first record in
      // a school or year when handles sort in contiguous blocks.
      const otherSchool = result.length === 3 && schools.size === 1
        ? peers.filter((p) => p.school && !schools.has(p.school))
        : [];
      const otherYears = peers.filter((p) => p.year && !years.has(p.year));
      const pool = otherSchool.length ? otherSchool : otherYears.length ? otherYears : peers;
      return pool[startAt(a.handle + "/" + result.length + "/" + context.reason, pool.length)];
    }

    // One per distinct record or discipline before drawing a second from it.
    function fill(groups) {
      let before;
      do {
        before = result.length;
        for (const group of groups) {
          if (result.length === 4) return;
          const peer = choose(group);
          if (!peer) continue;
          const handle = peer.handle;
          seen.add(names.get(handle));
          years.add(peer.year);
          schools.add(peer.school);
          result.push({ handle, imageIndex: covers.get(handle) ?? 0, ...group.context });
        }
      } while (before !== result.length);
    }

    fill(evidence.get(a.handle) || []);
    const tags = [...new Set(a.disciplines)].filter(Boolean);
    fill(tags.map((tag) => practices.get(tag)).sort((x, y) => x.members.length - y.members.length));
    const course = programmes.get(programme(a));
    if (!result.length && course) fill([course]);
    return result;
  };
}

function relatedMarkup(a, candidates, { byId, h, artistLink, image, icon, local, slides, firstSlide }) {
  const entries = candidates.filter((c) => c.handle !== a.handle && byId.has(c.handle));
  if (!entries.length) return "";
  const first = entries[0];
  const common = entries.every(
    (c) => c.kind === first.kind && c.index === first.index && c.reason === first.reason,
  );
  function context(c) {
    const reason = h(c.reason);
    if (c.kind === "programme") return `<span class="discovery-cohort">${reason}</span>`;
    const action = c.kind === "discipline"
      ? `data-do="discipline" data-tag="${h(c.tag)}"`
      : `data-do="${h(c.kind)}" data-n="${h(c.index)}"`;
    return `<button ${action}><span>${reason}</span>${icon("right")}</button>`;
  }
  function entry(c) {
    const peer = byId.get(c.handle);
    const pictures = slides ? slides(peer) : peer.gallery;
    const n = firstSlide ? firstSlide(peer) : pictures?.[c.imageIndex] ? c.imageIndex : 0;
    const work = pictures?.[n];
    const preview = work && (!peer.works?.placeholder || work.label) && (local(work) || /^https?:\/\//i.test(work.image))
      ? image(peer, n, 'loading="lazy" decoding="async" referrerpolicy="no-referrer"')
      : "";
    const url = artistLink(peer) + (preview ? "/" + n : "");
    return `<li><span class="tile-art" aria-hidden="true">${preview}</span>
      <div><h3><a href="${h(url)}">${h(peer.name)}</a></h3>
      <small>${h([peer.school, peer.year].filter(Boolean).join(" · "))}</small>
      ${common ? "" : context(c)}</div></li>`;
  }
  return `<section class="discovery" aria-labelledby="discovery-title">
    <div class="discovery-head"><h2 id="discovery-title">Explore further</h2>${common ? context(first) : ""}</div>
    <ul role="list">${entries.map(entry).join("")}</ul></section>`;
}

return Object.freeze({ createDiscovery, relatedMarkup });
})();
    const RoomColour = (() => {
// The measurements describe the photographed image, which can include
// the surrounding gallery. They are never used to score an artist.
const tones = [
  ["Red", "#b73930", 64],
  ["Orange", "#d37233", 88],
  ["Yellow", "#ddba43", 54],
  ["Green", "#446f52", 34],
  ["Blue", "#345d9e", 55],
  ["Violet", "#775196", 30],
  ["Pink", "#d28da4", 40],
  ["Light", "#e7e3d8", 205],
  ["Grey", "#939391", 196],
  ["Dark", "#262725", 176],
];

function colourCollection({ wall, colours }, byId, portfolioOnly = false) {
  const all = [];
  if (colours) {
    // Deal one image per artist before repeating. Begin with the wall edit
    // and rotate through every file without duplicating the cover.
    const size = Math.max(...wall.map(([handle]) => colours[handle]?.length || 0));
    for (let i = 0; i < size; i++)
      for (const [handle, cover] of wall) {
        const items = colours[handle];
        if (!items || i >= items.length) continue;
        const n = (cover + i) % items.length;
        if (portfolioOnly && byId.get(handle).gallery[n]?.contextOnly) continue;
        const [ratio, hex] = items[n];
        all.push({
          a: byId.get(handle),
          n,
          ratio: ratio / 1000,
          bins: hex.match(/../g).map((v) => parseInt(v, 16)),
        });
      }
  }
  function select(path) {
    const [, slug, k, frame] = path.split("/");
    const tone = tones.findIndex(([name]) => name.toLowerCase() === slug);
    if (tone >= 0) {
      const [name, , cutoff] = tones[tone];
      const items = all
        .filter((x) => x.bins[tone] >= cutoff)
        .sort((x, y) => y.bins[tone] - x.bins[tone]);
      // Spread near-identical shots of one installation across the edit,
      // keeping the strongest colour match first for each artist.
      const appearances = new Map();
      const varied = items
        .map((item) => {
          const count = appearances.get(item.a) || 0;
          appearances.set(item.a, count + 1);
          return { item, count };
        })
        .sort((a, b) => a.count - b.count)
        .map((row) => row.item);
      return { name, items: varied, tone };
    }
    if (slug === "like") {
      const seed = all.find((item) => item.a.handle === k && String(item.n) === frame);
      if (seed) {
        // Each bin is already square-root scaled. Compare all ten bins,
        // then keep one photograph per other artist.
        const others = new Map();
        for (const x of all) {
          if (x.a.handle === k) continue;
          const distance = x.bins.reduce((sum, v, i) => sum + (v - seed.bins[i]) ** 2, 0);
          if (!others.has(x.a) || others.get(x.a).distance > distance) others.set(x.a, { x, distance });
        }
        return {
          name: "Similar colours",
          seed,
          items: [...others.values()]
            .sort((x, y) => x.distance - y.distance)
            .slice(0, 24)
            .map((x) => x.x),
        };
      }
    }
    return { name: "All colours", items: all };
  }
  return { all, select };
}

function createColourView(
  catalogue,
  { byId, h, image, artistLink, icon, external, player, saveButton, num },
) {
  const { all, select } = colourCollection(catalogue, byId, true);
  const size = 24;
  const allowed = new Set(all.map((x) => x.a.handle));
  let group,
    offset = 0,
    openIndex = -1;
  const mark = `<span aria-hidden="true" class="colour-mark">${[0, 2, 3, 4, 6].map((i) => `<i style="--paint:${tones[i][1]}"></i>`).join("")}</span>`;
  function entry() {
    return all.length
      ? `<a class="colour-link" href="#colour">${mark}Browse by colour${icon("right")}</a>`
      : "";
  }
  function similar(a, n) {
    return allowed.has(a.handle) && !a.gallery[n]?.contextOnly
      ? `<a href="#colour/like/${a.handle}/${n}" class="colour-link">${mark}Similar colours</a>`
      : "";
  }
  function selectPage(hash, page = 0) {
    group = select(hash);
    offset = Math.max(0, Math.min(Math.floor((group.items.length - 1) / size), page)) * size;
    openIndex = -1;
  }
  function band(links) {
    return `<div class="colour-band">${links}</div>`;
  }
  function tile({ a, n, ratio }, i) {
    const uri = artistLink(a) + "/" + n;
    return `<article style="--aspect:${Math.min(1.7, Math.max(0.84, ratio))}">
      <button class="colour-photo" data-do="enlarge-colour" data-n="${i}" aria-label="Enlarge ${h(a.name)}, image ${n + 1} of ${a.gallery.length}">${image(a, n, 'loading="lazy" decoding="async"', true)}</button>
      <div class="colour-caption"><a href="${uri}"><h3>${h(a.name)}</h3><small>${a.year} · Image&nbsp;${num(n + 1)}</small></a>${saveButton(a, n)}</div>
    </article>`;
  }
  function pager(bottom = false) {
    const length = group.items.length;
    const desc = offset + 1 + "–" + Math.min(offset + size, length) + " of " + length;
    return `<div class="colour-pages${bottom ? " bottom" : ""}">
      <span${bottom ? "" : ' role="status"'}>${desc}</span>
      ${length > size ? `<div class="arrows"><button data-do="colour-page" data-n="-1" aria-label="Previous page" ${offset ? "" : "disabled"}>${icon("left")}</button><button data-do="colour-page" data-n="1" aria-label="Next page" ${offset + size < length ? "" : "disabled"}>${icon("right")}</button></div>` : ""}</div>`;
  }
  function display() {
    const pageItems = group.items.slice(offset, offset + size);
    const pairs = [];
    for (let i = 0; i < pageItems.length; i += 2) {
      const html = pageItems
        .slice(i, i + 2)
        .map((item, n) => tile(item, i + n + offset))
        .join("");
      pairs.push(`<div class="colour-pair">${html}</div>`);
    }
    const rows = [];
    for (let i = 0; i < pairs.length; i += 2) rows.push(band(pairs.slice(i, i + 2).join("")));
    const { seed, name, tone } = group;
    const choices = tones
      .map(
        ([label, colour], i) =>
          `<a style="--paint:${colour}" href="#colour/${label.toLowerCase()}" ${i === tone ? 'aria-current="true"' : ""}><i></i>${label}</a>`,
      )
      .join("");
    const heading = seed
      ? `<a class="colour-seed" href="${artistLink(seed.a)}/${seed.n}">${image(seed.a, seed.n, 'loading="lazy"')}<span>Similar colours to ${h(seed.a.name)} · ${num(seed.n + 1)}</span></a>`
      : `<h2>${name}</h2>`;
    return `<section class="colours">
       <div class="pagehead"><h1>Colour index</h1><p>${all.length} portfolio images · ${allowed.size} artists from RA Schools</p></div>
       <div role="group" aria-label="Browse images by colour" class="swatches">${choices}</div>
       <div class="colour-bar"><div>${heading}${seed || tone !== undefined ? '<a class="under" href="#colour">All colours</a>' : ""}</div>${pager()}</div>
       <div id="colour-grid">${rows.join("")}</div>
       ${group.items.length > size ? pager(true) : ""}
       <a class="endlink" href="#room">Viewing room ${icon("right")}</a>
       </section>`;
  }
  function open(index) {
    openIndex = (index + group.items.length) % group.items.length;
    const { a, n } = group.items[openIndex];
    return `<div class="lightart">${image(a, n)}</div>
      <div class="lightbar colour-light"><div><a href="${artistLink(a)}/${n}"><h3 id="dt">${h(a.name)} ${icon("right")}</h3></a>
      <span>${openIndex + 1} / ${group.items.length} &nbsp; ${external(a.gallery[n].source || a.source, "Image source")}</span></div>
      <div>${saveButton(a, n)}${player("next-colour", "image")}</div></div>`;
  }
  return {
    display,
    selectPage,
    open,
    entry,
    similar,
    total: all.length,
    get page() {
      return offset / size;
    },
    get index() {
      return openIndex;
    },
    get openPage() {
      return Math.floor(openIndex / size);
    },
    get name() {
      return group?.name;
    },
  };
}

return Object.freeze({ colourCollection, createColourView });
})();
    const RoomStudies = (() => {
// Interpretive scores belong only to individual study entries. Missing
// dimensions stay open, without silently redistributing their weights.
const dimensions = [
  ["Originality", 25],
  ["Execution", 20],
  ["Conceptual depth", 15],
  ["Consistency", 10],
  ["Recent momentum", 10],
  ["Institutional recognition", 10],
  ["Distinctiveness", 10],
];

function studyScore(study) {
  const values = study?.scores;
  if (!values || values.length !== dimensions.length ||
      !values.every(v => Number.isInteger(v) && v > 0 && v <= 10)) return null;
  return values.reduce((total, value, i) => total + dimensions[i][1] * value, 0) / 100;
}

const sectionNames = {
  index: "Studies",
  gems: "Hidden gems",
  rising: "Rising stars",
  market: "Acquisition radar",
  watch: "Artists to watch",
  all: "All records",
};
const descriptions = {
  index: "Read the work, follow the sources and see who might show together.",
  gems: "Editorial picks graded A− or higher with at most one qualifying public presentation and no confirmed public holding or representation in the ledger. Coverage may be incomplete.",
  rising: "The career ledger flags strong recent activity. This estimate reflects documented presentations in 2024–26.",
  market: "Price enquiries, published offers and auction records. Confirm availability and terms with the seller.",
  watch: "Your shortlist in this browser. Mark a file as read to track changes in later editions.",
  all: "Search the full archive by artist, practice, material, venue or project.",
};

// Use the artist's work credits and captions. Do not turn the wording of
// a review or a peer's work into a new material attribution.
const materialTerms = [
  ["Oil paint", /\boils? (?:on|paint|and|stick|pastel)|\boil,|\boils?$/iu],
  ["Acrylic", /\bacrylics?\b/iu], ["Canvas", /\bcanvas(?:es)?\b/iu],
  ["Paper", /\bpaper\b/iu], ["Ink", /\bink\b/iu], ["Graphite", /\bgraphite\b/iu],
  ["Charcoal", /\bcharcoal\b/iu], ["Watercolour", /\bwatercolou?rs?\b/iu],
  ["Clay", /\bclay\b/iu], ["Ceramic", /\b(?:ceramics?|porcelain|stoneware)\b/iu],
  ["Plaster", /\bplaster\b/iu], ["Resin", /\bresin\b/iu], ["Glass", /\bglass\b/iu],
  ["Bronze", /\bbronze\b/iu], ["Metal", /\b(?:metal|steel|alumini?um|copper|brass|iron)\b/iu],
  ["Wood", /\b(?:wood(?:en)?|plywood|timber|oak|pine|mdf)\b/iu],
  ["Textile", /\b(?:textiles?|fabric|woven|wool|cotton|linen|silk|embroidery|crochet|yarn)\b/iu],
  ["Film", /\b(?:film|16mm|35mm|super 8)\b/iu], ["Video", /\bvideo\b/iu],
  ["Sound", /\b(?:sound|audio)\b/iu], ["Photograph", /\b(?:photograph(?:y|s|ic)?|c[ -]type)\b/iu],
];

function captionTerms(a) {
  const text = [...(a.works?.labels || []).map(x => x[1]),
    ...a.gallery.flatMap(g => [g.medium, g.description])].filter(Boolean).join(" · ");
  return materialTerms.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

// Keep local read markers small even when the entire index is saved.
// Two independent 32-bit checksums are sufficient for change detection.
// They are never used for security or as evidence of authenticity.
function marker(value) {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b, 33) ^ c;
  }
  return (a >>> 0).toString(36) + "." + (b >>> 0).toString(36);
}

function changedKeys(a) {
  // Track the facts themselves. A new edition can add an old exhibition.
  // A reordering of the same facts must never count as a new show.
  const keys = [
    ...(a.events || []).filter(e => e.type !== "degree_show").map(e => [e.type, e.year, e.title, e.source]),
    ...(a.research?.holdings || []).map(e => ["collection", e.name, e.work, e.source]),
    ...(a.research?.prices || []).map(e => ["market", e.workTitle, e.source, e.transactionClass, e.amounts]),
    ...(a.study ? [["study", a.study]] : []),
  ];
  return keys.map(item => JSON.stringify(item));
}

function createStudies({ artists, byId, places, shows, h, date, fmt, icon, artistLink, external,
  fold, normalize, matches, saveButton, isSaved, school, tags, field, choose, pageHead, notify }) {
  const trackingKey = "g44.viewing-room.read.1";
  let read = {};
  function reloadRead() {
    try {
      const stored = JSON.parse(localStorage.getItem(trackingKey) || "{}");
      if (stored && typeof stored === "object" && !Array.isArray(stored)) read = stored;
    } catch { /* The current session can still track changes. */ }
  }
  reloadRead();

  const links = new Map();
  for (const r of [...places, ...shows]) {
    for (const handle of r.artistHandles || []) {
      if (!links.has(handle)) links.set(handle, []);
      links.get(handle).push(r);
    }
  }
  function keyList(a) {
    return [...new Set([...changedKeys(a), ...(links.get(a.handle) || []).map(x =>
      JSON.stringify([x.type, x.name, x.title, x.start, x.end, x.detail, x.url]))].map(marker))];
  }
  function updates(a) {
    const old = read[a.handle];
    if (!Array.isArray(old)) return null;
    const seen = new Set(old);
    const latest = new Set(keyList(a));
    // Include withdrawn entries so removing a report cannot be shown as current.
    return [...latest].filter(value => !seen.has(value)).length + [...seen].filter(value => !latest.has(value)).length;
  }
  function mark(a) {
    read[a.handle] = keyList(a);
    try {
      const prior = JSON.parse(localStorage.getItem(trackingKey) || "{}");
      if (prior && typeof prior === "object" && !Array.isArray(prior)) read = { ...prior, [a.handle]: read[a.handle] };
      localStorage.setItem(trackingKey, JSON.stringify(read));
      notify("Marked as read in this browser");
    } catch { notify("Marked as read for this session"); }
  }
  function group(a, lane) {
    if (lane === "all") return true;
    if (lane === "gems") return /^A[−+]?$/u.test(a.rating?.grade) && a.research?.presentations <= 1 && !a.study?.collection && !a.research?.holdings && !a.research?.representation;
    if (lane === "rising") return a.research?.momentum === "Strong recent activity";
    if (lane === "market") return !!(a.research?.prices?.length || a.study?.market);
    if (lane === "watch") return isSaved(a.handle);
    return !!a.study;
  }
  const paragraphs = ["bio", "practice", "work", "reception", "trajectory", "gallery", "collection", "market"];
  const search = new Map();
  const mentions = new Map();
  function mentioned(a) {
    if (!mentions.has(a.handle)) mentions.set(a.handle, captionTerms(a));
    return mentions.get(a.handle);
  }
  function terms(a) {
    if (!search.has(a.handle)) search.set(a.handle, normalize([
      a.query, a.bio, ...a.gallery.map(p => p.description), ...(a.study?.sources || []).map(s => s[0]),
      ...(a.study?.themes || []), ...paragraphs.map(key => a.study?.[key]?.[0]),
      ...(a.events || []).flatMap(e => [e.title, e.organisation, e.location, e.year]),
      ...(a.research?.prices || []).map(x => x.workTitle),
      ...(links.get(a.handle) || []).flatMap(x => [x.name, x.title]),
    ].join(" ")));
    return search.get(a.handle);
  }
  function current(id) {
    return Object.hasOwn(sectionNames, id) ? id : "index";
  }
  function tabs(id) {
    const lane = current(id);
    return '<div class="study-links" role="navigation" aria-label="Research selections">' +
      Object.entries(sectionNames).map(([k, label]) =>
        `<a href="#studies/${k}" ${k === lane ? 'aria-current="page"' : ""}>${h(label)} <span>${fmt(artists.filter(a => group(a, k)).length)}</span></a>`
      ).join("") + "</div>" + `<p class="study-deck">${h(descriptions[lane])}</p>`;
  }
  function index(id) {
    const list = artists.filter(a => group(a, current(id)));
    const materials = [...new Set(list.flatMap(mentioned))].sort();
    return pageHead("Artist studies", "Gallery 44 research & criticism") +
      `<div id="study-lanes">${tabs(id)}</div><div class="bar study-bar">${field("Search artists, works or venues")}<div class="filters">${
        choose("discipline", "All disciplines", [...new Set(list.flatMap(a => a.disciplines))].sort())
      }${materials.length ? choose("medium", "Caption mentions", materials) : ""}${choose("evidence", "All evidence", ["Study", "Five or more cited pages", "Single-source study", "Complete assessment", "Work review", "Collection note", "Price record", "Career ledger", "Biography needed"])}</div></div><div id="results"></div>`;
  }
  function select(a, id, s, q) {
    if (!group(a, current(id)) || (q && !matches(terms(a), q))) return false;
    if (s.medium && !mentioned(a).includes(s.medium)) return false;
    switch (s.evidence) {
      case "Study": return !!a.study;
      case "Five or more cited pages": return a.study?.sources.length >= 5;
      case "Single-source study": return a.study?.sources.length === 1;
      case "Complete assessment": return studyScore(a.study) !== null;
      case "Work review": return !!a.research?.review;
      case "Collection note": return !!(a.research?.holdings || a.study?.collection);
      case "Price record": return !!a.research?.prices;
      case "Career ledger": return a.events.some(e => e.type !== "degree_show");
      case "Biography needed": return !a.study?.bio && !a.bio;
      default: return true;
    }
  }
  function priceLabel(p) {
    if (p.recordClass === "public-asking-price") return "Asking price";
    if (p.transactionClass === "sold-with-published-price") return "Published sale";
    return p.transactionClass === "unsold" ? "Unsold lot" : "Auction offer";
  }
  function money(p) {
    const basis = {
      "publisher-asking-price": "Asking",
      "publisher-asking-price-range": "Asking",
      "publisher-estimate-range": "Estimate",
      "publisher-hammer-price": "Hammer",
      "hammer-plus-buyers-premium": "Including buyer’s premium",
      "publisher-reported-sold-for": "Sold · premium basis unconfirmed",
    }[p.priceBasis] || "Publisher figure";
    const amount = p.amount == null ? [p.low, p.high].map(fmt).join("–") : fmt(p.amount);
    return basis + " " + p.currency + " " + amount;
  }
  function record(a, id) {
    const r = a.research;
    const lane = current(id);
    const evidence = new Set([
      a.source, a.works?.url, ...(a.references || []).map(x => x.url), ...a.sources.map(s => s.url),
      ...(a.study?.sources || []).map(s => s[1]),
    ].filter(Boolean).map(u => a.works && !a.works.film && u === a.source ? a.works.url : u)).size;
    const prices = r?.prices || [];
    const lead = a.study?.practice?.[0] || a.study?.work?.[0] || a.bio || a.gallery.find(p => p.description)?.description ||
      a.works?.labels?.flat().filter(Boolean).join(" · ") || tags(a);
    const tracker = lane === "watch" ? updates(a) : null;
    const latest = a.events.filter(e => e.type !== "degree_show").sort((x,y) => (Number(y.year)||0) - (Number(x.year)||0))[0];
    const caption = lane === "market" && !prices.length ? "Market note" : lane === "market" ? [...new Set(prices.map(priceLabel))].join(" · ") + " · " +
      prices.length + (prices.length === 1 ? " record" : " records") :
      lane === "watch" ? tracker === null ? "Unread" : tracker ? tracker + (tracker === 1 ? " change" : " changes") : "Up to date in this edition" :
      lane === "rising" ? r.recent + " recent presentations" :
      lane === "gems" ? "Editorial " + a.rating.grade :
      a.study ? a.study.sources.length === 1 ? "Catalogue reading" : "Artist study" : r?.review ? "Work review" : "Catalogue";
    const summary = lane === "market" && !prices.length ? a.study.market[0] : lane === "market" ? [prices[0].workTitle, ...prices[0].amounts.map(money)].join(" · ") :
      (lane === "rising" || lane === "watch") && latest ? [latest.year, latest.title, latest.organisation].filter(Boolean).join(" · ") : lead;
    return `<article class="study-row"><a class="study-link" href="${artistLink(a)}"><div><h3>${h(a.name)}</h3><small>${h(school(a))}</small></div>
      <p>${h(summary)}</p><div><span>${h(caption)}</span><small>${evidence} ${evidence === 1 ? "source" : "sources"}${a.study ? " · " + h(date(a.study.checked)) : ""}</small></div></a>${saveButton(a)}</article>`;
  }

  function prose(a, key) {
    if (!a.study?.[key]) return "";
    const [text, ...indices] = a.study[key];
    return `<p class="cited">${h(text)} ${indices.map(i => {
      const [label, url] = a.study.sources[i-1];
      return `<a class="footnote" title="${h(label)}" aria-label="Source ${i}, ${h(label)}" target="_blank" rel="noopener noreferrer" href="${h(url)}">${i}</a>`;
    }).join(" ")}</p>`;
  }
  function bio(a) {
    if (a.study?.bio) return prose(a,"bio");
    if (!a.bio) return "";
    return `<p>${h(a.bio)}</p>` + (a.research?.bioSource ? external(a.research.bioSource, "Biography source") : "");
  }
  const label = title => `<span class="study-label">${h(title)}</span>`;
  function lead(a) {
    const s = a.study;
    if (!s) return "";
    return `<section class="study-intro"><a href="#studies">Artist studies ${icon("right")}</a><small>${h(date(s.checked))}</small>
      <h3>Gallery 44’s view</h3><p>${h(s.verdict)}</p>${s.themes.length ? `<small>${s.themes.map(h).join(" &nbsp; / &nbsp; ")}</small>` : ""}</section>`;
  }
  function review(a) {
    const r = a.research?.review;
    if (!r) return "";
    return fold("Close reading", `<small>Based on the documented images · ${h(date(r.assessedAt))}</small>
      <p>${h(r.criticalReview)}</p>${label("Limits of the images")}<p>${h(r.cannotAssess)}</p>`);
  }
  function scorecard(s) {
    if (!s?.scores) return "";
    const score = studyScore(s);
    return fold("Editorial assessment", `<p>${score == null ? "The overall score stays open while evidence is missing." : "Weighted score " + score.toFixed(2) + " / 10."} An AI-assisted editorial opinion, separate from the archive grade and evidence score.</p>` +
      dimensions.map(([name, weight], i) => `<div class="dimension"><span>${name} <small>${weight}%</small></span><b>${s.scores[i] == null ? "Open" : s.scores[i] + " / 10"}</b><p>${h(s.notes[i])}</p></div>`).join("") +
      `<small>Each dimension uses a ten-point scale. The first four assess the work. Momentum and recognition draw on the career record. Distinctiveness considers this practice alongside its peers. This is an editorial estimate without panel review.</small>`);
  }
  function market(a) {
    const r = a.research;
    const prices = r?.prices || [];
    if (!prices.length && !a.study) return "";
    return fold("Market evidence", prose(a,"market") + (prices.length ?
      `<p>Historical publisher figures. An asking price or estimate does not establish a sale or current availability.</p>` +
      prices.map(p => `<div class="market-entry">${label(priceLabel(p))}
        ${external(p.source, [p.workTitle, p.workYear].filter(Boolean).join(", ") || p.saleTitle || "Publisher")}
        <small>${h([p.auctionHouse, p.saleTitle, p.lotNumber ? "Lot " + p.lotNumber : "", date(p.saleEndDate || p.saleStartDate)].filter(Boolean).join(" · "))}</small>
        ${p.amounts.map(o => `<p>${h(money(o))}${o.source !== p.source ? " " + external(o.source,"Source") : ""}</p>`).join("")}
        ${p.checked ? `<small>Checked ${h(date(p.checked))}</small>` : ""}</div>`).join("")
      : !a.study?.market ? "<p>The price ledger has no verified offer or auction result for this file. Sales and availability remain open questions.</p>" : ""), prices.length);
  }
  function sections(a) {
    const s = a.study;
    const r = a.research;
    if (!r) return "";
    const pair = s?.pair && byId.get(s.pair[0]);
    const holdings = r.holdings || [];
    const practice = prose(a,"practice") + (s?.work ? label("Work in focus") + prose(a,"work") : "");
    const linkList = links.get(a.handle) || [];
    const represented = linkList.some(x => x.type === "explicit-representation");
    const gallery = linkList.filter(x => ["explicit-representation","gallery-relationship"].includes(x.type));
    const institutional = prose(a,"gallery") + gallery.map(x =>
      `<div class="entry">${label(x.type === "explicit-representation" ? "Representation" : "Gallery relationship")}
        ${external(x.sources?.find(y => y.artistHandles.includes(a.handle))?.url || x.url, x.name)}<p>${h(x.detail)}</p>
        ${x.checkedAt ? `<small>Checked ${h(date(x.checkedAt))}</small>` : ""}</div>`).join("") +
      (!represented && s && !s.gallery ? "<p>Current representation is unconfirmed in the gallery ledger.</p>" : "") +
      prose(a,"collection") + holdings.map(x => `<div class="entry">${label("Public collection")}
        ${external(x.source, x.name)}<p>${h([x.work, x.year].filter(Boolean).join(" · "))}</p>
        ${x.checked ? `<small>Checked ${h(date(x.checked))}</small>` : ""}</div>`).join("") +
      (!holdings.length && s && !s.collection ? "<p>The collection ledger has no verified public holding for this file.</p>" : "");
    return (practice ? fold("Practice & selected work", practice) : "") +
      (s?.reception ? fold("Critical reception", prose(a,"reception")) : "") +
      (s?.trajectory ? fold("Career trajectory", prose(a,"trajectory")) : "") +
      (institutional ? fold("Galleries & collections", institutional) : "") + market(a) +
      review(a) + scorecard(s) +
      (s ? fold("Curatorial notes", `${label("Studio question")}<p>${h(s.question)}</p>
        ${label("Next step")}<p>${h(s.action)}</p>${pair ? `${label("Exhibition pairing")}<a class="out" href="${artistLink(pair)}">${h(pair.name)} ${icon("right")}</a><p>${h(s.pair[1])}</p>` : ""}`) : "");
  }
  function coverage(a) {
    const r = a.research;
    if (!r) return "";
    const gaps = [!a.bio && !a.study?.bio && "Biography", !a.study?.practice && "Practice statement",
      !a.events.some(e => e.type !== "degree_show") && !a.study?.trajectory && "Career beyond the degree show",
      !r.review && "Image review", !a.study?.reception && "Reception",
      !r.prices && "Verified asking or auction price in the ledger"].filter(Boolean);
    const tracker = updates(a);
    const hasActivity = r.momentum !== "Not researched yet";
    const status = tracker === null ? "Mark as read" : tracker ? "Mark changes as read" : "Marked as read";
    const hosts = new Set(a.study?.sources.map(([, url]) => new URL(url).hostname.replace(/^www\./, ""))).size;
    const studyScope = a.study ? [
      a.study.sources.length + (a.study.sources.length === 1 ? " cited page" : " cited pages"),
      hosts + (hosts === 1 ? " website" : " distinct websites"),
    ] : [];
    return fold("Research coverage", `${a.study ? `<div>${label("Study evidence")}<p>${h(studyScope.join(" · "))}. ${a.study.sources.length === 1 ? "This reading relies on a single source." : "Several pages can come from the same publisher."}</p></div>` : ""}<p>${h(r.confidence)} confidence in the underlying file · ${r.independent} independent source ${r.independent === 1 ? "domain" : "domains"}. Last researched ${h(date(r.historyAsOf))}.</p>
      ${a.study ? `<p>The study was reviewed separately on ${h(date(a.study.checked))}. Its sources and editorial assessment do not change the underlying confidence rating.</p>` : ""}
      ${hasActivity ? `<div>${label("Career estimate · " + r.year)}<p>${h(r.momentum)} · ${r.recent} qualifying public ${r.recent === 1 ? "presentation" : "presentations"} in ${r.year-2}–${r.year}.</p></div>` : ""}
      ${gaps.length ? `<div>${label("Still open")}<p>${h(gaps.join(" · "))}</p></div>` : ""}
      <small>Gaps describe the sources on file. Work can exist beyond these records.</small>
      <div>${label("Career tracker")}<p>${tracker ? tracker + (tracker === 1 ? " change" : " changes") + " since you marked this file. " : ""}Compare future editions for changes to career events, gallery links, holdings, prices and studies.</p></div>
      <button class="outline track-study" data-do="read" ${tracker === 0 ? "disabled" : ""}>${status}</button>`);
  }
  // Themes are editorial links, unlike the shared venues in Explore
  // further. Show only explicit overlaps and suppress possible self-matches.
  function connections(a) {
    const s = a.study;
    if (!s) return "";
    const normalizeTag = value => normalize(value);
    const tags = new Set(s.themes.map(normalizeTag));
    const peers = artists.filter(x => x.study && x !== a && x.handle !== s.pair?.[0] &&
      normalize(a.name) !== normalize(x.name) && !a.otherRecords?.includes(x.handle)).map(x => ({
      artist: x,
      themes: x.study.themes.filter(tag => tags.has(normalizeTag(tag))),
    })).filter(x => x.themes.length).sort((x,y) => y.themes.length - x.themes.length ||
      x.artist.name.localeCompare(y.artist.name, "en")).slice(0,3);
    if (!peers.length) return "";
    return fold("Related studies", peers.map(x => `<div class="entry">
      ${externalStudy(x.artist)}<small>${h(x.themes.join(" · "))}</small></div>`).join(""), peers.length);
  }
  function externalStudy(a) {
    return `<a class="out" href="${artistLink(a)}">${h(a.name)} ${icon("right")}</a>`;
  }
  // Build a self-contained, script-free record of just the chosen files.
  // Never infer that the bookmarked image depicts a previously priced work.
  function acquisition(rows, graded = false) {
    if (rows.length < 1 || rows.length > 3) throw Error("Choose one to three artists");
    const text = parts => h(parts.filter(Boolean).join(" · "));
    const note = value => value ? `<p>${h(value)}</p>` : "";
    const group = (heading, html) => html ? `<section><h3>${h(heading)}</h3>${html}</section>` : "";
    const list = items => items.length ? `<ul>${items.map(x => "<li>" + x + "</li>").join("")}</ul>` : "";
    const articles = rows.map(({ artist:a, slide, position }, i) => {
      const s = a.study, r = a.research || {};
      const ref = (url, label) => external(url, label) || h(label);
      const credit = slide?.metadata || [slide?.title,slide?.year,slide?.medium,slide?.dimensions].filter(Boolean).join(" · ");
      const captions = [...new Set([credit,slide?.description].filter(Boolean))];
      const media = !slide ? note("No saved image. Confirm the exact work with the artist or lender.") :
        `<p>${ref(slide.source || a.source, (slide.contextOnly ? "Context image" : slide.label || "Image") + " " + (position+1))}</p>` +
        (slide.contextOnly ? note("This image is a reference. Select a specific work before making enquiries.") :
          captions.length ? captions.map(note).join("") : note("No individual object credit on file. Confirm title, date, medium and dimensions."));
      const next = s ? note(s.action) + `<blockquote>${h(s.question)}</blockquote>` :
        note("Request a dated portfolio and ask which work the artist would propose for this collection.");
      const evidence = [...new Set([a.works?.url, a.source].filter(Boolean))];
      const works = (a.works?.labels || []).map(row => text(row)).filter(Boolean);
      const history = (a.events || []).filter(e => e.type !== "degree_show").slice()
        .sort((a,b) => Number(b.year || 0)-Number(a.year || 0));
      const career = history.map(e => text([e.year, e.qualifier]) + " " + ref(e.source, e.title || e.organisation || "Source") +
        (e.organisation && e.title ? " · " + h(e.organisation) : ""));
      const relationships = (links.get(a.handle) || []).filter(g =>
        g.type === "explicit-representation" || g.type === "gallery-relationship").map(g =>
        ref(g.sources?.find(y => y.artistHandles.includes(a.handle))?.url || g.url, g.name) +
        " · " + text([g.type === "explicit-representation" ? "Representation" : "Gallery relationship", g.detail, date(g.checkedAt)]));
      const holdings = (r.holdings || []).map(x => ref(x.source,x.name) + " " + text([x.work,x.year]));
      const prices = (r.prices || []).map(p =>
        `<div class="lot"><small>${h(priceLabel(p))}</small><b>${ref(p.source,[p.workTitle,p.workYear].filter(Boolean).join(", ") || p.saleTitle || "Published figure")}</b>
        ${note([p.auctionHouse,p.saleTitle,p.lotNumber ? "Lot " + p.lotNumber : "",date(p.saleEndDate || p.saleStartDate)].filter(Boolean).join(" · "))}
        ${p.amounts.map(o=>"<p>" + ref(o.source || p.source,money(o)) + "</p>").join("")}
        ${p.checked ? "<small>Checked " + h(date(p.checked)) + "</small>" : ""}</div>`);
      const total = studyScore(s);
      const assessment = !graded ? "" : group("Editorial opinion",
        note(a.rating?.grade && "Archive grade " + a.rating.grade) +
        (s ? note(total === null ? "Overall assessment open." : "Weighted score " + total.toFixed(2) + " / 10.") +
        list(dimensions.map(([name, weight], n) => name + " (" + weight + "%) · " +
          (s.scores[n] ? s.scores[n] + " / 10" : "Open") + " · " + h(s.notes[n]))) : ""));
      const institutional = prose(a,"gallery") + list(relationships) + prose(a,"collection") + list(holdings);
      const priceContext = prose(a,"market") + prices.join("") +
        (prices.length ? "" : note("The price ledger has no verified asking price or auction figure for this file."));
      return `<article><header><b>Gallery 44</b><span>Acquisition brief &nbsp; ${i+1} / ${rows.length}</span></header>
        <h1>${h(a.name)}</h1><small>${text([school(a), a.course])}</small>
        <p class="credit">${text([s && "Study checked " + date(s.checked), r.historyAsOf && "Archive checked " + date(r.historyAsOf), r.confidence && r.confidence + " archive confidence"])}</p>
        ${group("Saved reference", media)}
        ${group("Next step",next)}
        ${group("Artist and practice",bio(a)+prose(a,"practice"))}
        ${group("Work in focus",prose(a,"work"))}
        ${group("Programme credits", list(works))}
        ${s ? group("Gallery 44’s view",note(s.verdict) + "<small>AI-assisted editorial opinion</small>") : ""}
        ${group("Reception",prose(a,"reception"))}
        ${group("Career record",prose(a,"trajectory")+list(career))}
        ${group("Galleries and collections",institutional || note("Verify representation and collection history directly."))}
        ${group("Market evidence",note("Figures refer to the named works. They cannot establish the value or availability of the saved image. An asking price or estimate does not confirm a sale.") + priceContext)}
        ${assessment}
        ${group("Before committing",list(["Match the object to its title, date, dimensions, materials, edition and certificate.",
        "Confirm ownership history, condition, display requirements and any rights attached to the work.",
        "Request current availability and an itemised quote with currency, fees, tax, framing, delivery and expiry."]))}
        ${group("Sources",list(evidence.map((u,n)=>ref(u,n ? "School record" : "Programme source")))+references(a))}
        <footer>Gallery 44 &nbsp; / &nbsp; Research copy · Availability and terms require confirmation</footer></article>`;
    });
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
      <title>Gallery 44 · ${rows.map(x=>h(x.artist.name)).join(" · ")}</title><style>
      *{box-sizing:border-box}body{background:#efeee9;margin:0;color:#211f1c;font:16px/1.55 Georgia,serif}
      article{max-width:820px;background:#fffefa;margin:28px auto;padding:clamp(18px,6vw,64px);overflow-wrap:anywhere}
      header,footer,small,.credit,h3,.study-label{font:13px/1.5 Arial,sans-serif}
      header,footer{display:flex;gap:12px;flex-wrap:wrap;border-bottom:1px solid;padding-bottom:12px;justify-content:space-between}
      header b{font:24px Georgia,serif;letter-spacing:-.05em}header span{align-self:center}
      h1{font:normal clamp(35px,7vw,64px)/1.04 Georgia,serif;letter-spacing:-.045em;margin:34px 0 10px}
      small,.credit{color:#635e55;display:block}section{margin-top:24px;border-top:1px solid #d0cbc1;padding-top:14px}
      h3{font-weight:bold;letter-spacing:.06em;text-transform:uppercase;margin:0 0 8px}
      a{color:#274d4d;text-underline-offset:3px}.out{display:inline}svg{display:none}
      p{margin:6px 0}ul{margin:8px 0;padding-left:19px}li{margin:3px 0}
      .footnote{font:12px Arial,sans-serif;vertical-align:super;padding:0 2px}
      blockquote{font-size:21px;line-height:1.3;margin:14px 0 0;border-left:2px solid #63837c;padding-left:15px}
      .lot{padding:12px 0;border-top:1px dotted #bab4a9}.lot p{margin:0}
      .study-bibliography a{display:block}.study-label{display:none}footer{margin-top:24px;border-top:1px solid;border-bottom:0;padding-top:12px}
      @page{margin:16mm}@media print{article,body{margin:0;background:white;max-width:none;padding:0;font-size:11pt}
      article+article{break-before:page}a{color:inherit}h1,h3,small,header{break-after:avoid}li,.lot,blockquote{break-inside:avoid}
      .study-bibliography a:after{content:"  " attr(href);font:8pt Arial,sans-serif;color:#555}p{widows:3;orphans:3}}
      </style></head><body>${articles.join("")}</body></html>`;
  }


  function references(a) {
    if (!a.study) return "";
    return `<div class="study-bibliography">${label("Study sources")}${a.study.sources.map(([name,url], i) => external(url, (i+1) + ". " + name)).join("")}</div>`;
  }
  return { acquisition, trackingKey, reloadRead, index, select, record, bio, lead, sections, coverage, references, connections, tabs, mark, updates };
}

return Object.freeze({ studyScore, captionTerms, createStudies });
})();
    const RoomRuntime = (() => {
const { createStudies } = RoomStudies;
const { createDiscovery, relatedMarkup } = RoomDiscovery;
const { createColourView } = RoomColour;
// Both renderers mount the same archive. Isolate its styles and events from
// the research desk and return a cleanup function for React remounts.
function mountViewingRoom(hostNode, catalogue, styles) {
  const { artists, shows, places, people, featured, wall } = catalogue;
  const restoration = history.scrollRestoration;
  const abort = new AbortController(),
    { signal } = abort;
  const surface = document.createElement("div");
  const root = surface.attachShadow({ mode: "open" });
  const $ = (s) => root.querySelector(s),
    $$ = (s) => [...root.querySelectorAll(s)];
  const sheet = document.createElement("style");
  sheet.textContent = styles;
  root.innerHTML = `<a href="#main" class="skip">Skip to content</a>
<header><div class="shell head">
<a class="brand" href="#room" aria-label="Gallery 44, viewing room"></a>
<nav aria-label="Main" id="nav"></nav><div id="utilities"></div>
</div></header>
<main id="main" tabindex="-1" class="shell"></main>
<footer class="shell"><span>Gallery 44</span><a href="#artists">Artist index</a><a href="?workspace=briefing">Research desk</a><button data-do="top">Back to top ↑</button></footer>
<dialog id="popup" aria-labelledby="dt"></dialog>
<div id="message" role="status"></div>
`;
  root.prepend(sheet);
  // The masthead already contains both resolutions, including in offline builds.
  $(".brand").style.backgroundImage = getComputedStyle(document.body, "::before").backgroundImage;
  hostNode.replaceChildren(surface);
  for (const a of artists) a.disciplines ??= [];
  const discover = createDiscovery(catalogue);
  const studyHandles = new Set(catalogue.studyHandles);
  const byId = new Map(artists.map((a) => [a.handle, a])),
    cover = new Map(wall);
  // Keep catalogue positions stable for old bookmarks and shared links.
  // A programme image follows the original slides. A placeholder or a file
  // with no gallery can use position zero. Resolve credits after hydration.
  function slides(a) {
    if (!a) return [];
    const ref = a.preview;
    if (!ref) return a.gallery;
    if (ref.kind === "current") return [{ ...a.gallery[0], image: ref.image }, ...a.gallery.slice(1)];
    const label = ref.kind === "video" ? "Video poster" : "Programme image";
    const poster = { ...ref, label, alt: label + " · " + ref.title + " · " + a.name };
    return a.works?.placeholder ? [poster] : [...a.gallery, poster];
  }
  function sequence(a, n) {
    const pics = slides(a);
    const context = Boolean(pics[n]?.contextOnly);
    const order = pics.map((_, pos) => pos).filter(pos => Boolean(pics[pos].contextOnly) === context);
    const position = order.indexOf(n);
    return {
      context, order, position,
      opposite: pics.findIndex(item => Boolean(item.contextOnly) !== context),
      shift: d => order[loop(position + d, order.length)],
    };
  }
  function firstSlide(a) {
    if (a.preview && a.preview.kind !== "current") return slides(a).length - 1;
    return cover.get(a.handle) ?? 0;
  }
  const main = $("#main"),
    pop = $("#popup"),
    storeKey = "g44.viewing-room.shortlist.1";
  const h = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const normalize = (x) =>
    String(x ?? "")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/['’]/gu, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  // Match word starts while typing. Keep a single number or completed
  // initial distinct, so "Untitled 2" cannot match "Untitled 1, 2026".
  const matches = (text, q) =>
    !q ||
    q.split(" ").every((word, i, words) => {
      const whole = word.length === 1 && words.length > 1 && (i < words.length - 1 || /\d/u.test(word));
      return (" " + text + " ").includes(" " + word + (whole ? " " : ""));
    });
  const schoolTerms = new Map([
    ["ra", "royal academy schools"],
    ["ra schools", "royal academy schools"],
    ["rca", "royal college of art"],
    ["csm", "central saint martins"],
  ]);
  // Stable ties preserve the catalogue order. A full work title or an
  // artist's complete name in either order beats incidental metadata.
  function ranked(items, q) {
    if (!q || items.length < 2) return items;
    const words = q.split(" ").sort().join(" ");
    function score(x) {
      const name = normalize(x.name || x.title);
      if (name === q) return 0;
      if (x.works?.labels.some(([t]) => normalize(t) === q)) return 1;
      if (x.references?.some((r) => normalize(r.title) === q)) return 1;
      if (x.videoTitles?.some((label) => normalize(label) === q)) return 1;
      if (name.split(" ").sort().join(" ") === words) return 2;
      return name.startsWith(q) ? 3 : 4;
    }
    return items
      .map((x) => [score(x), x])
      .sort(([a], [b]) => a - b)
      .map(([, x]) => x);
  }
  const cmp = (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || b.year - a.year;
  const unique = (a) =>
    [...new Set(a.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "en"));
  const fmt = (n) => n.toLocaleString("en-GB"),
    num = (n) => ("0" + n).slice(-2),
    loop = (n, t) => (n + t) % t;
  const date = (x) =>
    x && /^\d{4}-\d\d-\d\d/.test(x)
      ? new Date(x.slice(0, 10) + "T12:00:00").toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : x || "";
  const range = ({ start, end }) => {
    if (!start && !end) return "Date unlisted";
    if (!start) return "Start unconfirmed · End " + date(end);
    if (!end) return "Start " + date(start) + " · End unconfirmed";
    return start === end ? date(start) : date(start) + " – " + date(end);
  };
  const typ = {
    "explicit-representation": "Representation",
    "gallery-relationship": "Gallery relationship",
    "exhibition-organiser": "Exhibition organiser",
    "public-collection": "Public collection",
  };
  // Disambiguate matching school listings without asserting shared identity.
  const listings = new Map(), recordNumbers = new Map();
  for (const a of artists) {
    const key = JSON.stringify([a.school, a.year, a.name]);
    if (!listings.has(key)) listings.set(key, []);
    listings.get(key).push(a.handle);
  }
  for (const keys of listings.values()) {
    if (keys.length < 2) continue;
    keys.sort().forEach((k, i) => recordNumbers.set(k, `Record ${i + 1} of ${keys.length}`));
  }
  const tags = (a) => a.disciplines.join(", ") || "Discipline unlisted",
    school = (a) => [a.school, a.year, recordNumbers.get(a.handle)].filter(Boolean).join(" · ");
  const names = (p) =>
    p.artistHandles
      .map((k) => byId.get(k)?.name)
      .filter(Boolean)
      .join(", ");
  const local = (i) =>
    !!i && /^(?:data:image\/|\/(?:artists|gallery)\/|\.\/assets\/art-)/i.test(i.image);
  const good = (u) => typeof u === "string" && /^https?:\/\/[^/\s]+/i.test(u);
  function host(u) {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return "Source";
    }
  }
  const sections = {
    room: "Viewing room",
    artists: "Artists",
    shows: "Exhibitions",
    directory: "Directory",
  };
  const paths = {
    menu: "M2 5h20M2 12h20M2 19h20",
    bookmark: "M5.5 3.5h13V21L12 16.4 5.5 21Z",
    search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5",
    right: "M3 12h18m-7-7 7 7-7 7",
    left: "M21 12H3m7 7-7-7 7-7",
    out: "M5 19 19 5M6 5h13v13",
    more: "m6 9 6 6 6-6",
    close: "M5 5l14 14M19 5 5 19",
    expand: "M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6",
    plus: "M12 4v16M4 12h16",
    check: "m4 12 5 5L20 6",
    up: "M12 21V3M5 10l7-7 7 7",
  };
  function icon(k, fill = false) {
    return `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.55" fill="${fill ? "currentColor" : "none"}"><path d="${paths[k]}"/></svg>`;
  }
  const external = (u, label, artist) =>
    good(u)
      ? `<a class="out"${artist ? ` aria-label="${h(label)} for ${h(artist.name)}"` : ""} target="_blank" rel="noopener noreferrer" href="${h(u)}">${h(label)} ${icon("out")}</a>`
      : "";
  const player = (k, n) =>
    `<div class="arrows"><button data-do="${k}" data-n="-1" aria-label="Previous ${n}">${icon("left")}</button><button data-do="${k}" data-n="1" aria-label="Next ${n}">${icon("right")}</button></div>`;
  const artistLink = (a) => "#artist/" + a.handle;
  const deskRecord = (a) => "?workspace=artists&artist=" + encodeURIComponent(a.handle);
  const empty = (message, action = "") => `<div class="blank"><h3>${h(message)}</h3>${action}</div>`;
  const showList = shows
    .map((x, i) => ({
      ...x,
      i,
      query: normalize([x.title, x.venue, x.organiser, x.place, names(x), x.start].join(" ")),
    }))
    .sort((a, b) => (b.start || "").localeCompare(a.start || ""));
  const entities = [
    ...places.map((x, i) => ({
      ...x,
      i,
      group: "place",
      label: typ[x.type],
      query: normalize([x.name, typ[x.type], x.place, names(x)].join(" ")),
    })),
    ...people.map((x, i) => ({
      ...x,
      i,
      group: "person",
      label: x.type,
      query: normalize([x.name, x.type, x.role, x.organisation, ...(x.specialties || [])].join(" ")),
    })),
  ].sort(cmp);
  const ordered = [...artists].sort(cmp);
  const listed = () =>
    sortBy === "Recent years"
      ? [...ordered].sort((a, b) => b.year - a.year)
      : sortBy === "School"
        ? [...ordered].sort((a, b) => a.school.localeCompare(b.school))
        : ordered;
  for (const a of artists) {
    a.query = normalize(
      [
        a.name,
        a.school,
        a.year,
        a.course,
        tags(a),
        a.handle,
        ...(a.works?.labels.flat() || []),
        ...(a.videoTitles || []),
        ...(a.references || []).map((r) => r.title),
      ].join(" "),
    );
  }
  function workMatch(a, q) {
    if (!q) return "";
    if (a.references) {
      const match = a.references.find((x) => matches(normalize(x.title), normalize(q)));
      return match && !matches(normalize(a.name), normalize(q)) ? match.title : "";
    }
    if (a.videoTitles) {
      q = normalize(q);
      return a.videoTitles.find((label) => normalize(label) === q) ||
        (!matches(normalize(a.name), q) && a.videoTitles.find((label) => matches(normalize(label), q))) || "";
    }
    if (!a.works?.labels.length) return "";
    q = normalize(q);
    const exact = a.works.labels.find(([title]) => normalize(title) === q);
    if (exact) return exact[0];
    if (!q || matches(normalize(a.name), q)) return "";
    return (
      a.works.labels.find(([title, detail]) => matches(normalize(title + " " + detail), q))?.[0] || ""
    );
  }
  let saved = new Map(),
    durable = true;
  try {
    for (let [k, v] of JSON.parse(localStorage.getItem(storeKey) || "[]"))
      if (byId.has(k) && Number.isSafeInteger(v) && v >= 0) saved.set(k, slides(byId.get(k))[v] ? v : 0);
  } catch {
    durable = false;
  }
  // Each tab can compare a different group from the shared shortlist.
  const compareKey = "g44.viewing-room.compare.1";
  function keepSelection(keys) {
    if (!Array.isArray(keys) || saved.size <= 3) return [...saved.keys()].slice(0, 3);
    return [...new Set(keys)].filter(k => saved.has(k)).slice(0, 3);
  }
  let chosen = keepSelection();
  try {
    chosen = keepSelection(JSON.parse(sessionStorage.getItem(compareKey) || "null"));
  } catch { /* This tab can still compare files. */ }
  function storeChoice() {
    try { sessionStorage.setItem(compareKey, JSON.stringify(chosen)); }
    catch { /* Private browsing can restrict this store. */ }
  }
  let refreshAfterDialog = false;
  window.addEventListener(
    "storage",
    (event) => {
      if (event.key === studies.trackingKey || event.key === null) {
        studies.reloadRead();
        if (event.key !== null) {
          if (!pop.open && (page === "studies" || page === "artist")) route(scrollY, -1, colours.page);
          else if (pop.open) refreshAfterDialog = true;
          return;
        }
      }
      if (event.key !== storeKey && event.key !== null) return;
      try {
        const next = new Map(JSON.parse(event.newValue || "[]"));
        saved = new Map(
          [...next].filter(
            ([k, n]) =>
              byId.has(k) && Number.isSafeInteger(n) && n >= 0 && (n === 0 || slides(byId.get(k))[n]),
          ),
        );
        chosen = keepSelection(chosen);
        storeChoice();
        if (!pop.open) {
          const key = root.activeElement?.dataset?.compare;
          route(scrollY, -1, colours.page).then(() => {
            if (page === "shortlist" && key && saved.has(key))
              $('[data-compare="' + key + '"]')?.focus({ preventScroll: true });
          });
        }
        else if (page === "colour" && pop.classList.contains("colour-viewer")) {
          const active = root.activeElement;
          $$("button.save").forEach((x) => {
            const focused = x === active;
            x.outerHTML = saveButton(byId.get(x.dataset.id), Number(x.dataset.n));
            if (focused) $("#popup .save")?.focus();
          });
          header();
        } else {
          // The visible dialog keeps its focus. Reconcile the underlying
          // shortlist and the pin on the open image before returning to it.
          refreshAfterDialog = true;
        }
      } catch {
        /* Ignore invalid data from other tabs. */
      }
    },
    { signal },
  );
  // Linked artwork remains at its source. Only an explicit choice to show
  // pictures requests third-party images, and that choice resets on reload.
  const linked = new Set();
  let imageView = false,
    sortBy = "Name",
    visibleOrder = [];
  let feature = 0,
    page = "",
    id = "",
    current = 0,
    enlarged = null,
    timer,
    showGrades = false;
  let settings = {
    room: { limit: 16 },
    artists: { limit: 60 },
    studies: { limit: 25 },
    captions: { limit: 30 },
    shows: { limit: 35 },
    directory: { limit: 45 },
  };
  const limits = { room: 16, artists: 60, studies: 25, captions: 30, shows: 35, directory: 45 };
  // Keep search text and filters in memory rather than browser history.
  const pages = new Map();
  const resultItems = () =>
    page === "colour" ? $$(".colour-caption a") :
      page === "studies" ? $$(".study-link") : page === "captions" ? $$(".passage h3 a") : $$("#results :is(.artistrow, .tile, .listitem)");
  const historyLinks = () => page === "shortlist" ? $$(".compare a") :
    page === "captions" ? $$(".passage a") : resultItems();
  const colours = createColourView(catalogue, {
    byId,
    h,
    image,
    artistLink,
    icon,
    external,
    player,
    saveButton,
    num,
  });
  const studies = createStudies({
    artists, byId, places, shows, h, date, fmt, icon, artistLink, external, fold, normalize, matches,
    saveButton, school, tags, field, choose, pageHead, notify, isSaved: k => saved.has(k),
  });
  const pageName = () =>
    page === "colour"
      ? "Colour index"
      : page === "artist"
        ? byId.get(id).name
        : page === "studies" ? "Artist studies" : page === "captions" ? "Image captions" : sections[page] || "Shortlist";
  function remember() {
    pages.set(history.state?.key, {
      settings: structuredClone(settings),
      schoolWall,
      colourPage: colours.page,
      feature,
      sortBy,
      imageView,
      resultIndex: root.activeElement?.matches(":focus-visible")
        ? historyLinks().indexOf(root.activeElement)
        : -1,
      y: scrollY,
    });
    if (pages.size > 80) pages.delete(pages.keys().next().value);
  }
  function notify(msg) {
    clearTimeout(timer);
    $("#message").textContent = msg;
    $("#message").classList.add("show");
    timer = setTimeout(() => $("#message").classList.remove("show"), 2200);
  }
  function saveButton(a, n = firstSlide(a), full = false) {
    const isPicture = page === "colour";
    const on = saved.has(a.handle) && (!isPicture || saved.get(a.handle) === n);
    const label = h([a.name, recordNumbers.get(a.handle)].filter(Boolean).join(", ")) + (isPicture ? ", image " + (n + 1) : "");
    return `<button data-do="save" data-id="${a.handle}" data-n="${n}" class="save ${full ? "full" : ""}" aria-pressed="${on}" aria-label="${on ? "Remove " + label + " from" : isPicture && saved.has(a.handle) ? "Use " + label + " in" : "Save " + label + " to"} shortlist">${icon("bookmark", on)}${full ? (on ? "Saved" : "Save") : ""}</button>`;
  }
  function header() {
    $("#nav").innerHTML = Object.entries(sections)
      .map(
        ([k, t]) =>
          `<a href="#${k}" ${page === k || (page === "colour" && k === "room") || ((page === "artist" || page === "studies" || page === "captions") && k === "artists") ? 'aria-current="page"' : ""}>${t}</a>`,
      )
      .join("");
    $("#utilities").innerHTML =
      `<button data-do="find" aria-label="Search archive">${icon("search")}<span>Search</span></button><a class="short" href="#shortlist" aria-label="Shortlist, ${saved.size} saved" ${page === "shortlist" ? 'aria-current="page"' : ""}>${icon("bookmark", saved.size > 0)}<span>Shortlist</span>${saved.size ? `<b>${saved.size}</b>` : ""}</a><button class="desk" data-do="desk" aria-label="Research desk" title="Research desk">${icon("menu")}</button>`;
  }
  // Only automatic thumbnails back off. An explicit profile view or retry
  // can always contact the source and immediately restore a healthy host.
  const unavailable = new Map();
  // Only remember an alternative after its load event. Keep its link, save
  // control and preview together when a filter rebuilds the grid.
  const alternatives = new Map();
  function deferred(url) {
    if (!good(url)) return false;
    const state = unavailable.get(host(url));
    if (!state) return false;
    if (state.until <= Date.now()) {
      unavailable.delete(host(url));
      return false;
    }
    return state.urls.has(url) || state.files.size >= 3;
  }
  function failedThumbnail(url, handle) {
    if (!good(url)) return;
    deferred(url); // Discard an expired window before recording this failure.
    const key = host(url);
    const state = unavailable.get(key) || { until: Date.now() + 60000, urls: new Set(), files: new Set() };
    if (state.files.size < 3) {
      state.urls.add(url);
      if (handle) state.files.add(handle);
    }
    unavailable.set(key, state);
  }
  function recovered(url) {
    if (!good(url)) return;
    const key = host(url);
    const state = unavailable.get(key);
    if (!state) return;
    // A successful sibling clears a provider outage, not a missing file.
    state.files.clear();
    state.urls.delete(url);
    if (!state.urls.size) unavailable.delete(key);
  }
  window.addEventListener("online", () => unavailable.clear(), { signal });
  // Native lazy loading can eagerly fetch the entire wall on fast networks.
  // Wait until a linked image approaches the viewport before starting
  // its timeout. Embedded images in the portable file load normally.
  const nearby =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(
          (entries) => {
            for (const { isIntersecting, target } of entries) {
              if (!isIntersecting || !target.isConnected || !target.dataset.near) continue;
              nearby.unobserve(target);
              if (deferred(target.dataset.near)) {
                target.remove();
                continue;
              }
              // IntersectionObserver has already made the visibility decision.
              target.loading = "eager";
              target.src = target.dataset.near;
              delete target.dataset.near;
              watchImage(target);
            }
          },
          { rootMargin: "180px 0px" },
        )
      : null;
  function image(a, n, attr = "", grid = false) {
    const i = slides(a)[n];
    const thumb = attr.includes('loading="lazy"') && i.preview && i.preview !== i.image;
    const url = thumb ? i.preview : i.image;
    if (grid && deferred(url)) return "";
    if (thumb && local(i)) attr += ` data-original="${h(i.image)}"`;
    const lazy = grid && nearby && (catalogue.details || good(url));
    return `<img ${attr} ${lazy ? "data-near" : "src"}="${h(url)}" alt="${h(i.alt || a.name + " · Image " + (n + 1))}">`;
  }
  // Cache eviction and no-store responses mean even a previously decoded
  // image can stall. Time each request from when it is actually started.
  function watchImage(img) {
    const src = img.getAttribute("src");
    if (!good(src) || img.complete) return;
    const timer = setTimeout(() => {
      if (!img.isConnected || img.complete || signal.aborted || img.getAttribute("src") !== src) return;
      // Removing a node alone leaves the transfer alive. Cancel it before
      // Retry can coalesce with the stalled request. The grid still needs
      // the previous URL to choose the next image from the same record.
      img.dataset.timedOut = src;
      img.removeAttribute("src");
      img.dispatchEvent(new Event("error"));
      delete img.dataset.timedOut;
    }, 12000);
    const done = () => {
      clearTimeout(timer);
      img.removeEventListener("load", done);
      img.removeEventListener("error", done);
    };
    img.addEventListener("load", done);
    img.addEventListener("error", done);
  }
  function watchPreview(url) {
    if (!good(url)) return false;
    queueMicrotask(() => {
      for (const img of $$(".waiting > img:not([data-pending])")) {
        img.dataset.pending = "";
        watchImage(img);
      }
    });
    return true;
  }
  const loadingLabel = '<span class="loading-label" role="status">Loading preview…</span>';
  function large(a, n) {
    const slow = watchPreview(slides(a)[n].image);
    return `<button data-do="zoom" data-id="${a.handle}" data-n="${n}" class="photo${slow ? " waiting" : ""}" aria-label="Enlarge image of ${h(a.name)}’s practice">${image(a, n)}${slow ? loadingLabel : ""}<span class="expand">${icon("expand")}</span></button>`;
  }
  function hero() {
    const [k, n] = featured[feature],
      a = byId.get(k);
    return `<div id="feature" class="feature">${large(a, n)}<div class="essay">
 <div class="intro" aria-live="polite" aria-atomic="true">
 <div class="kicker">${h(a.school)} <i></i> ${a.year}</div>
 <h1>${h(a.name)}</h1>
 <p>${h(a.bio)}</p>
 <div class="actions"><a class="primary" href="${artistLink(a)}/${n}">View artist ${icon("right")}</a>${saveButton(a, n, true)}</div>
 </div>
 <div class="control"><div class="counter">${num(feature + 1)} <span><i style="width:${(100 * (feature + 1)) / featured.length}%"></i></span> ${num(featured.length)}</div>${player("step", "featured artist")}</div>
 </div></div>`;
  }
  function choose(key, label, items) {
    return `<label class="select"><select aria-label="${h(label)}" data-filter="${key}"><option value="">${h(label)}</option>${items.map((v) => `<option ${String(v) === settings[page][key] ? "selected" : ""}>${h(v)}</option>`).join("")}</select>${icon("more")}</label>`;
  }
  function field(placeholder) {
    return `<label class="field">${icon("search")}<input type="search" autocomplete="off" placeholder="${h(placeholder)}" aria-label="${h(placeholder)}" value="${h(settings[page].q || "")}" data-filter="q"></label>`;
  }
  function filters(list) {
    return (
      choose("discipline", "All disciplines", unique(list.flatMap((a) => a.disciplines))) +
      choose("year", "All years", unique(list.map((a) => a.year)).reverse())
    );
  }
  const gradeSwitch = () =>
    `<label class="grade-switch"><input type="checkbox" id="grading" ${showGrades ? "checked" : ""}> Show ratings</label>`;
  function pageHead(title, subtitle) {
    return `<div class="pagehead"><h1>${h(title)}</h1><p>${h(subtitle)}</p></div>`;
  }
  const academy = byId.get(wall[0][0]).school;
  const schools = [academy, ...unique(artists.map((a) => a.school)).filter((name) => name !== academy)];
  // Show different graduation years together. This also keeps an outage at
  // one year's image host from blanking the whole first page of that school.
  function alternate(groups) {
    const output = [];
    const length = Math.max(...groups.map((items) => items.length));
    for (let i = 0; i < length; i++) {
      for (const items of groups) if (items[i]) output.push(items[i]);
    }
    return output;
  }
  const displays = new Map([[academy, wall]]);
  for (const name of schools.slice(1)) {
    const rows = ordered.filter((a) => a.school === name && slides(a).length);
    const years = unique(rows.map((a) => a.year));
    displays.set(
      name,
      alternate(years.map((year) => rows.filter((a) => a.year === year).map((a) => [a.handle, 0]))),
    );
  }
  displays.set("", alternate([...displays.values()]));
  let schoolWall = academy;
  function wallHeading() {
    const entries = displays.get(schoolWall).map(([k]) => byId.get(k));
    const years = entries.map((a) => Number(a.year));
    const title = (name) => (name === academy ? "RA Schools" : name || "All schools");
    const menu = `<label class="school-menu">${h(title(schoolWall))}${icon("more")}<select aria-label="Browse work by school" id="school-wall">${["", ...schools].map((s) => `<option value="${h(s)}" ${s === schoolWall ? "selected" : ""}>${h(s || "All schools")}</option>`).join("")}</select></label>`;
    const count = schoolWall === academy ? "artists" : "records";
    return `<div class="wall-head"><div><h2>${menu}</h2><span>${fmt(entries.length)} ${count} &nbsp; / &nbsp; ${Math.min(...years)}–${String(Math.max(...years)).slice(2)}</span></div><div class="filters">${filters(entries)}${colours.entry()}</div></div>`;
  }
  function homepage() {
    return (
      hero() +
      `<a class="study-feature" href="#studies"><span>Artist studies</span><span>${studyHandles.size} files &nbsp; ${icon("right")}</span></a>` +
      `<section class="wall" id="selection">${wallHeading()}<div id="results"></div><a class="endlink" href="#artists">Explore all ${fmt(artists.length)} artist records ${icon("right")}</a></section>`
    );
  }
  function card([k, n]) {
    const a = byId.get(k);
    return `<article><a href="${artistLink(a)}/${n}" class="tile">${image(a, n, 'loading="lazy" decoding="async"', true)}<h3>${h(a.name)}</h3><p>${h(tags(a))} <span class="keep">· ${a.year}</span></p></a>${saveButton(a, n)}</article>`;
  }
  function artistMode() {
    return `<div class="modes"><div class="display" role="group" aria-label="Display artists">
 <button data-do="list" aria-pressed="${!imageView}">List</button>
 <button data-do="images" title="Load images from the linked catalogues" aria-pressed="${imageView}">Images</button>
 <a href="#captions">Captions</a><a href="#studies">Studies</a></div>
 ${imageView ? `<label class="grade-switch storage-filter"><input type="checkbox" id="stored" ${settings.artists.stored ? "checked" : ""}>Stored images only</label>` : ""}
 ${choose("course", "All programmes", unique(artists.map((a) => a.course)))}
 <label class="select">Sort by <select aria-label="Sort artists" data-sort>${["Name", "Recent years", "School"].map((s) => `<option ${s === sortBy ? "selected" : ""}>${s}</option>`).join("")}</select>${icon("more")}</label></div>`;
  }
  function tileIndex(a) {
    const key = a.handle;
    if (saved.has(key)) return saved.get(key);
    const start = firstSlide(a);
    const alt = alternatives.get(key);
    return alt != null && deferred(slides(a)[start]?.image) && !deferred(slides(a)[alt]?.image) ? alt : start;
  }
  function illustrated(a) {
    const n = tileIndex(a),
      i = slides(a)[n];
    const title =
      workMatch(a, page === "artists" ? settings.artists.q : "") ||
      (i?.label && i.title) ||
      a.works?.labels[0]?.[0] ||
      a.videoTitles?.[0] ||
      a.references?.[0].title;
    const label = title
      ? i?.label || a.references?.find((x) => x.title === title)?.kind || (a.videoPage ? "Video" : "Catalogue")
      : a.videoPage ? "Video at Goldsmiths" : a.disciplines.length && a.course ? a.course : "School record";
    const fallback = `<span class="paper"><strong>${h(title || (a.disciplines.length ? tags(a) : a.course))}</strong><span>${h(label)}</span></span>`;
    return `<article><a href="${artistLink(a)}/${n}" class="tile"><div class="tile-art">${fallback}${i && (!a.works?.placeholder || i.label) ? image(a, n, 'loading="lazy" decoding="async" referrerpolicy="no-referrer"', true) : ""}</div><h3>${h(a.name)}</h3>
 <p>${h(school(a))}${showGrades ? " · " + grade(a) : ""}</p></a>${saveButton(a, n)}</article>`;
  }
  // The image index groups repeated descriptions only within a single file.
  // The links retain their exact gallery positions, even if the host is down.
  function credit(p) {
    return p.metadata || [p.title, p.year, p.medium, p.dimensions].filter(Boolean).join(" · ");
  }
  function imageNote(a, n, concise = false) {
    const p = slides(a)[n];
    if (!p?.description) return "";
    const title = credit(p);
    const label = "Catalogue caption" + (slides(a).length > 1 ? " · Image " + num(n + 1) : "");
    const content = `${title ? `<strong>${h(title)}</strong>` : ""}<p>${h(p.description)}</p>`;
    return concise || p.description.length > 320
      ? `<details class="image-note"><summary>${label} ${icon("plus")}</summary>${content}</details>`
      : `<div class="image-note"><small>${label}</small>${content}</div>`;
  }
  let entries;
  function captionIndex() {
    if (entries) return entries;
    const batches = [];
    for (const a of ordered) {
      const seen = new Map();
      slides(a).forEach((p, n) => {
        if (!p.description) return;
        const label = credit(p);
        const key = JSON.stringify([label, p.description]);
        if (seen.has(key)) {
          seen.get(key).numbers.push(n);
          return;
        }
        const row = {
          a, label, text: p.description, numbers: [n],
          query: normalize([a.name, a.school, a.year, a.course, label, p.description].join(" ")),
        };
        seen.set(key, row);
      });
      // Give each file a first appearance before repeating artists.
      [...seen.values()].forEach((row, i) => {
        (batches[i] ??= []).push(row);
      });
    }
    entries = batches.flatMap((batch) => batch.sort((a, b) => Number(!!b.label) - Number(!!a.label)));
    return entries;
  }
  function captionList() {
    const rows = captionIndex();
    const records = [...new Set(rows.map((row) => row.a))];
    const total = rows.reduce((n, row) => n + row.numbers.length, 0);
    return `<div class="backbar caption-back"><a href="#artists">${icon("left")} Artists</a></div>` +
      pageHead("Image captions", `${fmt(total)} images · ${fmt(records.length)} artist records`) +
      `<div class="bar">${field("Search by subject, material or artist")}<div class="filters">
      ${choose("school", "All schools", unique(records.map((a) => a.school)))}${filters(records)}
      </div></div><div class="suggestions"><span>Try</span>
      ${["Stained glass", "Forest", "Silk", "Mirror"].map((word) => `<button data-do="suggest" class="under">${word}</button>`).join("")}</div>
      <div id="results"></div>`;
  }
  function highlighted(text) {
    const q = normalize(settings.captions.q);
    if (!q) return h(text);
    const words = q.split(" ");
    return text.split(/([\p{L}\p{M}\p{N}’']+)/u).map((part, index) => {
      if (index % 2 === 0) return h(part);
      const word = normalize(part);
      return words.some((token) => word.startsWith(token))
        ? `<mark>${h(part)}</mark>` : h(part);
    }).join("");
  }
  function captionRow({ a, text, label, numbers }) {
    const first = artistLink(a) + "/" + numbers[0];
    return `<article class="passage">
      <div><h3><a href="${first}"><span>${h(a.name)}</span>${icon("right")}</a></h3><small>${h(school(a))}</small></div>
      <div>${label ? `<strong>${highlighted(label)}</strong>` : ""}<p>${highlighted(text)}</p></div>
      <div class="views">${numbers.map((n) =>
        `<a href="${artistLink(a)}/${n}" aria-label="Image ${n + 1} of ${slides(a).length} for ${h(a.name)}">Image ${num(n + 1)}</a>`
      ).join("")}</div>
    </article>`;
  }

  function listing() {
    if (page === "studies") return `<div class="backbar caption-back"><a href="#artists">${icon("left")} Artists</a></div>` + studies.index(id);
    if (page === "captions") return captionList();
    if (page === "artists")
      return (
        pageHead("Artists", fmt(artists.length) + " records · 4 schools · 2021–26") +
        `<div class="bar">${field("Artist, programme or work")}<div class="filters">${choose("school", "All schools", unique(artists.map((a) => a.school)))}${filters(artists)}${gradeSwitch()}</div></div>${artistMode()}<div id="results"></div>`
      );
    if (page === "shows")
      return (
        pageHead("Exhibitions", fmt(shows.length) + " exhibition records · Ordered by opening date") +
        `<div class="bar">${field("Search shows, venues, cities or artists")}<div class="filters">${choose("yr", "Opening year", unique(shows.map((s) => s.start?.slice(0, 4))).reverse())}</div></div><div id="results"></div>`
      );
    return (
      pageHead(
        "Directory",
        fmt(places.length) +
          " organisation records · " +
          fmt(people.length) +
          " curators and art advisers",
      ) +
      `<div class="bar">${field("Search names, places or interests")}<div class="filters">${choose("kind", "All roles", unique(entities.map((x) => x.label)))}</div></div><div id="results"></div>`
    );
  }
  function grade(a) {
    return h(a.rating?.grade || "Unrated");
  }
  function row(a) {
    return `<div class="row"><a href="${artistLink(a)}" class="artistrow ${showGrades ? "rated" : ""}"><h3>${h(a.name)}</h3><span>${h(workMatch(a, settings.artists.q) || tags(a))}</span><span class="row-school">${h(school(a))}</span>${showGrades ? `<strong>${grade(a)}</strong>` : ""}</a>${saveButton(a)}</div>`;
  }
  function showRow(s) {
    return `<button class="listitem" data-do="show" data-n="${s.i}"><span>${h(range(s))}</span><h3>${h(s.title)}</h3><span>${h(s.venue || s.organiser)}<small>${h(s.place)}</small></span>${icon("right")}</button>`;
  }
  function dirRow(x) {
    return `<button class="listitem" data-do="${x.group}" data-n="${x.i}"><span>${h(x.label)}</span><h3>${h(x.name)}</h3><span>${h(x.group === "place" ? x.place || names(x) : [x.role, x.organisation].filter(Boolean).join(" · "))}</span>${icon("right")}</button>`;
  }
  function results() {
    let s = settings[page],
      q = normalize(s.q),
      limit = s.limit,
      group,
      renderer;
    const filtersMatch = (a) =>
      (!s.school || a.school === s.school) &&
      (!s.year || String(a.year) === s.year) &&
      (!s.course || a.course === s.course) &&
      (!s.discipline || a.disciplines.includes(s.discipline));
    if (page === "studies") {
      group = ordered.filter(a => filtersMatch(a) && studies.select(a, id, s, schoolTerms.get(q) || q));
      if (id === "watch") group.sort((a,b) => (studies.updates(b) || 0) - (studies.updates(a) || 0));
      if (q) group = ranked(group, q);
      visibleOrder = group.map(a => a.handle);
      renderer = a => studies.record(a, id);
    }
    const valid = (a) => filtersMatch(a) && matches(a.query, schoolTerms.get(q) || q);
    if (page === "captions") {
      const term = schoolTerms.get(q) || q;
      group = captionIndex().filter((x) => filtersMatch(x.a) && matches(x.query, term));
      if (term) {
        const rank = (x) => normalize(x.label) === term ? 0 :
          normalize(x.text).includes(term) ? 1 : 2;
        group = group.map((x) => [rank(x), x]).sort(([a], [b]) => a - b).map(([, x]) => x);
      }
      renderer = captionRow;
    }
    if (page === "room") {
      group = displays.get(schoolWall).filter(([k]) => valid(byId.get(k)));
      renderer = schoolWall === academy ? card : ([key]) => illustrated(byId.get(key));
      visibleOrder = group.map(([key]) => key);
    }
    if (page === "artists") {
      group = listed().filter((a) => valid(a) && (!s.stored || cover.has(a.handle)));
      if (sortBy === "Name") group = ranked(group, q);
      renderer = imageView ? illustrated : row;
      visibleOrder = group.map((a) => a.handle);
    }
    if (page === "shows") {
      group = showList.filter((x) => matches(x.query, q) && (!s.yr || x.start?.startsWith(s.yr)));
      renderer = showRow;
    }
    if (page === "directory") {
      group = entities.filter((x) => matches(x.query, q) && (!s.kind || x.label === s.kind));
      renderer = dirRow;
    }
    const filtered = Object.keys(s).some((k) => k !== "limit" && s[k]),
      n = group.length,
      more = n - limit,
      clear = `<button data-do="clear" class="under">Clear filters</button>`;
    $("#results").innerHTML =
      `${filtered ? `<div class="summary"><span role="status">${fmt(n)} ${n === 1 ? "result" : "results"}</span>${clear}</div>` : ""}
 ${n ? `<div class="${page === "room" || (page === "artists" && imageView) ? "grid" : "list"}">${group.slice(0, limit).map(renderer).join("")}</div>` : empty(page === "studies" && id === "watch" && !saved.size ? "Save an artist to start tracking." : "No matches for these filters.")}
 ${more > 0 ? `<div class="load"><button data-do="more" class="outline">Show ${Math.min(limits[page], more)} more ${icon("plus")}</button><span>${fmt(limit)} of ${fmt(n)}</span></div>` : ""}`;
    if (nearby) {
      nearby.disconnect();
      for (const preview of $$("#results [data-near]")) nearby.observe(preview);
    } else {
      for (const preview of $$("#results .tile-art img[src]")) watchImage(preview);
    }
  }

  // Commit a new slide only after an alternative has actually decoded.
  // A failed thumbnail must not silently change what gets opened or saved.
  root.addEventListener(
    "load",
    (event) => {
      const img = event.target;
      if (img.tagName !== "IMG") return;
      const src = img.getAttribute("src");
      if (img.naturalWidth) recovered(src);
      const photo = img.closest(".photo, .lightart");
      if (photo) {
        photo.classList.remove("waiting");
        photo.querySelector(".loading-label")?.remove();
        if (good(img.getAttribute("src"))) linked.add(img.getAttribute("src"));
      }
      if (!img.dataset.alternative || !img.naturalWidth) return;
      const tile = img.closest("article,li");
      const link = tile?.querySelector('a[href^="#artist/"]');
      if (!link) return;
      const artist = byId.get(link.getAttribute("href").split("/")[1]);
      const n = Number(img.dataset.alternative);
      if (!artist || slides(artist)[n]?.image !== img.getAttribute("src")) return;
      const save = tile.querySelector("[data-do=save]");
      if (save && saved.has(artist.handle) && saved.get(artist.handle) !== n) {
        img.remove();
        return;
      }
      alternatives.set(artist.handle, n);
      link.href = artistLink(artist) + "/" + n;
      if (save) save.dataset.n = String(n);
    },
    true,
  );
  root.addEventListener(
    "error",
    (event) => {
      const img = event.target;
      if (img.tagName !== "IMG") return;
      // A failed thumbnail must never substitute a different artist or slide.
      if (img.dataset.original) {
        const original = img.dataset.original;
        delete img.dataset.original;
        img.src = original;
        return;
      }
      if (img.closest(".tile-art")) {
        // Fall through to another source image only in list previews. An
        // explicit image number in a profile or shortlist is never substituted.
        const tile = img.closest("article,li");
        const link = tile?.querySelector('a[href^="#artist/"]');
        const artist = link && byId.get(link.getAttribute("href").split("/")[1]);
        const src = img.dataset.timedOut || img.getAttribute("src");
        failedThumbnail(src, artist?.handle);
        const failed = Number(img.dataset.failures || 0);
        const pinned = artist && saved.has(artist.handle) && tile.querySelector("[data-do=save]");
        const pictures = slides(artist);
        const start = pictures.findIndex((item) => item.image === src);
        if (!pinned && start >= 0 && failed < 2) {
          const choices = pictures.slice(start + 1).concat(pictures.slice(0, start));
          const next = choices.find((item) => !item.contextOnly && good(item.image) && !deferred(item.image));
          if (next) {
            const n = pictures.indexOf(next);
            img.dataset.failures = String(failed + 1);
            img.alt = next.alt || artist.name + " · Image " + (n + 1);
            img.dataset.alternative = String(n);
            img.src = next.image;
            // Wait for the previous error event to finish dispatching.
            if (img.isConnected) queueMicrotask(() => watchImage(img));
            return;
          }
        }
        const note = tile?.querySelector(".paper span");
        if (note && !artist?.works?.labels.length && !artist?.references && !artist?.course)
          note.textContent = "View record →";
        img.remove();
        return;
      }
      const node = img.closest("button.photo");
      if (node) {
        const a = byId.get(node.dataset.id),
          n = Number(node.dataset.n);
        linked.delete(slides(a)[n]?.image);
        const active = root.activeElement === node;
        const frame = node.parentElement;
        node.outerHTML = remote(a, n, !!node.closest(".cmp-img"), true);
        if (active) frame.querySelector("[data-do=fetch],a")?.focus({ preventScroll: true });
      } else if (img.closest(".lightart")) {
        const frame = img.closest(".lightart");
        frame.classList.remove("waiting");
        frame.innerHTML = "<p>Image unavailable. Open the source below.</p>";
      }
    },
    true,
  );
  const counts = new Map();
  for (const a of artists) for (const d of a.disciplines) counts.set(d, (counts.get(d) || 0) + 1);
  function explore(a) {
    const ds = a.disciplines.filter((d) => counts.get(d) > 1);
    if (!ds.length) return "";
    return `<section class="across"><h3>Explore by discipline</h3>${ds.map((d) => `<button data-do="discipline" data-tag="${h(d)}">${h(d)}<small>${fmt(counts.get(d))} records</small>${icon("right")}</button>`).join("")}</section>`;
  }
  function facts(a) {
    const size =
      page === "artist" && a.course && a.school && a.year
        ? artists.filter((x) => x.school === a.school && x.year === a.year && x.course === a.course).length
        : 0;
    const browse = size > 1
      ? `<button class="cohort" data-do="programme" aria-label="View all ${size} records for ${h(a.course)}, ${h(a.school)}, ${a.year}">View all ${size} in ${a.year} ${icon("right")}</button>`
      : "";
    return `<dl>${[
      ["School", a.school],
      ["Programme", a.course],
      ["Year", a.year],
      ["Disciplines", tags(a)],
    ]
      .filter((r) => r[1])
      .map(([l, v]) => `<div><dt>${l}</dt><dd>${h(v)}${l === "Programme" ? browse : ""}</dd></div>`)
      .join("")}</dl>`;
  }
  function fold(title, content, count) {
    return `<details><summary>${h(title)}${count ? ` <em>${count}</em>` : ""}${icon("plus")}</summary><div class="fold">${content}</div></details>`;
  }
  function context(a) {
    const list = showList.filter((s) => s.artistHandles.includes(a.handle)),
      links = entities.filter((p) => p.artistHandles?.includes(a.handle) &&
        (page !== "artist" || !a.research || p.type === "exhibition-organiser"));
    return (
      list
        .map(
          (s) =>
            `<button data-do="show" data-n="${s.i}"><small>Exhibition · ${h(range(s))}</small>${h(s.title)} ${icon("right")}</button>`,
        )
        .join("") +
      links
        .map(
          (x) =>
            `<button data-do="place" data-n="${x.i}"><small>${h(x.label)}</small>${h(x.name)} ${icon("right")}</button>`,
        )
        .join("")
    );
  }
  function ratingText(a) {
    return `<p>Gallery 44 editorial rating &nbsp; <b>${grade(a)}</b>${a.rating?.asOf ? " · " + h(date(a.rating.asOf)) : ""}</p>${a.rating?.basis ? `<p>${h(a.rating.basis)}</p>` : ""}`;
  }
  function crossReferences(a) {
    const peers = (a.otherRecords || []).map((k) => byId.get(k)).filter(Boolean);
    if (!peers.length) return "";
    return `<div class="other-years"><h3>Also in the index</h3>${peers.map((peer) => `<a href="${artistLink(peer)}">${h([peer.course, peer.school, peer.year].filter(Boolean).join(" · "))} ${icon("right")}</a>`).join("")}</div>`;
  }
  function workCredits(a) {
    const ref = a.works;
    if (a.references) {
      const source = ref?.url || a.source;
      return `<section class="work-credits other-sources">
      <div class="kicker">Selected sources</div>
      <ul>${a.references.map((x) => `<li><p>${h([x.kind, x.year].filter(Boolean).join(" · "))}</p><h3>${external(x.url, x.title)}</h3></li>`).join("")}</ul>
      ${a.references.some((x) => x.url === source) ? "" : external(source, "View Goldsmiths catalogue")}
      </section>`;
    }
    if (!ref) return "";
    return `<section class="work-credits">
      <div class="kicker">${ref.film ? "Moving image" : "Degree show"} <i></i> ${h(a.year)}</div>
      ${ref.labels.length ? `<ul>${ref.labels.map(([title, detail]) => `<li><h3>${h(title)}</h3>${detail ? `<p>${h(detail)}</p>` : ""}</li>`).join("")}</ul>` : `<h3>${h(a.course || tags(a))}</h3>`}
      ${external(ref.url, ref.film ? "View film programme" : "View Goldsmiths catalogue")}
    </section>`;
  }
  function dossier(a) {
    // A corrected school permalink supersedes the retired one in this file.
    // A separate film programme remains an additional citation.
    const cite = (url) => (a.works && !a.works.film && url === a.source ? a.works.url : url);
    const sources = [
      ...new Set(
        [
          a.works?.url,
          a.source,
          ...(a.references || []).map((item) => item.url),
          ...a.sources.map((x) => x.url),
        ]
          .map(cite)
          .filter(good),
      ),
    ];
    const studyURLs = new Set(a.study?.sources.map(s => s[1]) || []);
    const archiveSources = sources.filter(u => !studyURLs.has(u));
    const events = a.events
      .slice()
      .sort((x, y) => String(y.year || "").localeCompare(String(x.year || "")));
    return `<div class="info"><div class="kicker">${h(a.school)} <i></i> ${a.year}</div>
 <h1>${h(a.name)}</h1>
 ${recordNumbers.has(a.handle) ? `<div class="namesake"><span>${recordNumbers.get(a.handle)} · Same name, school and year</span>${listings.get(JSON.stringify([a.school, a.year, a.name]))
    .filter((key) => key !== a.handle)
    .map((key) => `<a href="${artistLink(byId.get(key))}">View ${recordNumbers.get(key).toLowerCase()} ${icon("right")}</a>`)
    .join("")}</div>` : ""}
 ${studies.bio(a)}
 <div class="actions">${saveButton(a, current, true)}${a.website && a.website !== a.source ? external(a.website, "Website") : ""}${!a.works && slides(a).length && slides(a)[current]?.source !== a.source ? external(a.source, "Source") : ""}</div>
 ${studies.lead(a)}
 ${facts(a)}
 ${crossReferences(a)}
 ${studies.sections(a)}
 ${studies.connections(a)}
 <div class="linked">${context(a)}</div>
 ${events.length ? fold("Career history", events.map((ev) => `<div class="entry"><small>${h([ev.year, ev.type?.replaceAll("_", " "), ev.qualifier, ev.checked && "Checked " + date(ev.checked)].filter(Boolean).join(" · "))}</small>${external(cite(ev.source), ev.title) || h(ev.title)}<span>${h([ev.organisation, ev.location].filter(Boolean).join(" · "))}</span></div>`).join(""), events.length) : ""}
 ${studies.coverage(a)}
 ${fold(a.study ? "Archive grade" : "Editorial rating", ratingText(a))}
 ${fold(
   "Sources",
   studies.references(a) + archiveSources
     .map((u) => {
       let part = "";
       try {
         part = decodeURIComponent(new URL(u).pathname.split("/").filter(Boolean).pop() || "").replace(
           /[-_]+/g,
           " ",
         );
       } catch {
         /* host alone remains a valid label */
       }
       return external(
         u,
         host(u) + (part && sources.filter((t) => host(t) === host(u)).length > 1 ? " · " + part : ""),
       );
     })
     .join(""),
   archiveSources.length + studyURLs.size,
 )}
 <div class="live"><a href="${deskRecord(a)}" class="out">Full research file ${icon("right")}</a></div>${explore(a)}</div>`;
  }
  function remote(a, n, small = false, failed = false) {
    const i = slides(a)[n];
    const catalogue = external(
      i?.label ? i.source : a.works?.url || a.source,
      i?.kind === "programme" || a.works?.film ? "Film programme" : a.videoPage ? "View video" : "Catalogue",
      a,
    );
    if ((a.works?.placeholder && !i?.label) || (!i && (a.works || a.references)))
      return small ? `<div class="remote">${catalogue}</div>` : "";
    if (!failed && i && (page === "artist" || imageView || linked.has(i.image))) return large(a, n);
    const action = failed ? "Retry preview" : "Load image";
    const retry = `<button class="outline" data-do="fetch" aria-label="${action} for ${h(a.name)}, image ${n + 1}" data-id="${a.handle}" data-n="${n}">${action} ${icon("right")}</button>`;
    if ((a.works || i?.description || i?.label) && !small)
      return `<div class="remote credit-retry" data-remote><span role="status">Preview unavailable</span>${retry}</div>`;
    if (small) return `<div class="remote" data-remote>${i ? retry : ""}${catalogue}</div>`;
    if (a.videoTitles?.length) return filmList(a);
    const year = `<span class="kicker">${failed ? "Preview unavailable" : i ? "Linked image" : a.videoPage ? "Video at Goldsmiths" : "School record"}</span>`;
    const course = `<h3>${h(a.course || tags(a))}</h3>`;
    if (!i)
      return `<div class="remote">${year + course}${external(a.source, a.videoPage ? "View video on Goldsmiths" : "View school record")}</div>`;
    return `<div class="remote" data-remote>${year + course}
 ${retry}
 ${slides(a).length > 1 && a.source === i.source ? "" : external(a.source || i.source, "View school record")}</div>`;
  }
  function filmList(a) {
    return `<div class="remote film-list">${a.preview ? "" : '<div class="kicker">Video at Goldsmiths</div>'}
      <ul>${a.videoTitles.map((title) => `<li><h3>${h(title)}</h3></li>`).join("")}</ul>
      ${external(a.source, "View video on Goldsmiths")}</div>`;
  }
  function pin(a, n) {
    return saved.has(a.handle) && saved.get(a.handle) !== n
      ? `<button class="under" data-do="pin">Use this image in shortlist</button>`
      : "";
  }
  function mediaSource(a, pics, i, n) {
    if (!i) return "";
    if (i.kind === "video")
      return `<div class="poster-detail"><span>Video poster · </span>${h(i.title)}</div>`;
    const { order, position, context } = sequence(a, n);
    const multiple = order.length > 1;
    if (!local(i) && !i.label && !i.description && !multiple &&
        (a.works || !good(i.source) || i.source === a.source)) return "";
    const programme = a.preview?.kind === "programme";
    // The credited programme image is shown first, but the catalogue's
    // original slide keeps its old link. Identify these two by source.
    const number = multiple && !programme ? `${num(position + 1)} &nbsp; / &nbsp; ${num(order.length)} &nbsp; ` : "";
    const label = context ? "Reference source" : i.label || (local(i) ? "Image source" : "Original gallery");
    return `<div class="caption"><div>${number}${external(i.source || a.source, label)}</div>${multiple ? player("photo", "image") : ""}</div>`;
  }
  function strip(a, n) {
    const pics = slides(a);
    const { order, opposite, context } = sequence(a,n);
    const switcher = opposite < 0 ? "" : `<div class="reference-bar">
      <span>${context ? "Reference images" : "Portfolio"} · ${order.length}</span>
      <button data-do="switch-portfolio" data-n="${opposite}">${context ? "Portfolio" : "Reference images"} · ${pics.length - order.length} ${icon("right")}</button>
    </div>`;
    return switcher + (order.length < 2 ? "" : `<div class="strip">${order.map(t =>
      `<button data-do="pick" data-n="${t}" aria-label="Archive image ${t+1}" aria-pressed="${t === n}">${image(a,t,'loading="lazy"')}</button>`).join("")}</div>`);
  }
  function media(a, n) {
    const pics = slides(a),
      i = pics[n];
    return `<div class="artframe">${local(i) ? large(a, n) : remote(a, n)}</div>
 ${mediaSource(a, pics, i, n)}
 ${imageNote(a, n)}
 ${workCredits(a)}
 ${a.preview?.kind === "video" ? filmList(a) : ""}
 ${local(i) ? strip(a,n) : ""}
 <div class="image-actions"><div class="pin-slot">${pin(a, n)}</div>${colours.similar(a, n)}</div>`;
  }
  function continueLooking(a) {
    const rank = visibleOrder.indexOf(a.handle);
    if (
      rank < 0 ||
      visibleOrder.length < 2 ||
      !["Artists", "Artist studies", "Viewing room"].includes(history.state?.previous)
    )
      return "";
    return `<div class="neighbours">${[-1, 1]
      .map((d) => {
        const next = byId.get(visibleOrder[loop(rank + d, visibleOrder.length)]);
        return `<a data-neighbour href="${artistLink(next)}">${icon(d < 0 ? "left" : "right")}<div><small>${d < 0 ? "Previous artist" : "Next artist"}</small><h3>${h(next.name)}</h3></div></a>`;
      })
      .join("")}</div>`;
  }
  function profile(a) {
    const prior = history.state?.previous;
    return `<div class="backbar"><button data-do="back">${icon("left")} ${h(prior || "Artists")}</button>${saved.has(a.handle) ? `<a href="#shortlist">In shortlist ${icon("right")}</a>` : ""}</div><div class="profile ${cover.has(a.handle) ? "" : "linked-only"}"><div id="media">${media(a, current)}</div>${dossier(a)}</div>${relatedMarkup(a, discover(a), { byId, h, artistLink, image, icon, local, slides, firstSlide })}${continueLooking(a)}`;
  }
  function updateMedia(n) {
    const a = byId.get(id);
    current = loop(n, slides(a).length);
    $("#media").innerHTML = media(a, current);
    root.querySelector(".info .save").dataset.n = current;
    history.replaceState({ ...history.state, photo: current }, "", artistLink(a) + "/" + current);
  }
  function comparison(a) {
    const n = saved.get(a.handle),
      p = slides(a)[n];
    return `<article class="comp">
 <div class="cmp-img">${local(p) ? large(a, n) : remote(a, n, true)}</div>
 <div class="cmp-title"><a href="${artistLink(a)}/${n}"><h3>${h(a.name)} ${icon("right")}</h3></a>${saveButton(a, n)}</div>
 ${imageNote(a, n, true)}
 ${a.videoTitles?.length ? `<div class="comp-work"><small>Video at Goldsmiths</small>${a.videoTitles.map((title) => `<h3>${h(title)}</h3>`).join("")}</div>` : ""}
 ${a.works?.labels.length ? `<div class="comp-work"><small>${a.works.film ? "Film programme" : "Degree show"}</small>${a.works.labels.map(([title]) => `<h3>${h(title)}</h3>`).join("")}</div>` : ""}
 <div class="compact"><p>${h(school(a))}</p><p>${h(tags(a))}</p>${showGrades ? `<p>Rating &nbsp; <b>${grade(a)}</b></p>` : ""}<a class="out" href="${artistLink(a)}/${n}">View artist ${icon("right")}</a></div>
 <div class="cmp-more">${facts(a)}${showGrades ? `<div class="rating">${ratingText(a)}</div>` : ""}
 ${studies.bio(a)}${a.study ? `<p><b>Next step</b> ${h(a.study.action)}</p>` : ""}
 <div class="linked">${context(a)}</div>${external(a.works?.url || a.source, "Source")}</div></article>`;
  }
  function shortlist() {
    const list = [...saved.keys()].map((k) => byId.get(k));
    const explain = durable ? "saved in this browser" : "saved for this session";
    const top = pageHead(
      "Shortlist",
      saved.size ? fmt(saved.size) + " " + explain : "Choose up to three artists to compare.",
    );
    if (!saved.size)
      return (
        top +
        empty(
          "Save an artist to start a comparison.",
          `<a href="#room" class="primary">Viewing room ${icon("right")}</a>`,
        )
      );
    return (
      top +
      `<div class="compare-head"><h2>${chosen.length > 1 ? "Compare artists" : "Saved selection"}</h2>${gradeSwitch()}</div>
 ${chosen.length ? `<div class="brief-tools"><button class="outline" data-do="brief">Download acquisition brief</button><span>${chosen.length} selected · ${showGrades ? "With ratings" : "Without ratings"} · Printable HTML</span></div>` : ""}
 ${list.length > 3 ? `<div class="compare-pick"><p>Choose up to three artists.</p>${list.map((a) => `<div><label><input type="checkbox" data-compare="${a.handle}" ${chosen.includes(a.handle) ? "checked" : chosen.length >= 3 ? "disabled" : ""}>${h(a.name)} <small>${h(school(a))}</small></label>${saveButton(a)}</div>`).join("")}</div>` : ""}
 ${chosen.length ? `<div class="compare cols${chosen.length}">${chosen.map((k) => comparison(byId.get(k))).join("")}</div>` : empty("Choose an artist above.")}
 <a class="endlink" href="#artists">Explore the index ${icon("right")}</a>`
    );
  }
  function persist() {
    try {
      localStorage.setItem(storeKey, JSON.stringify([...saved]));
      durable = true;
    } catch {
      durable = false;
    }
  }
  function save(b) {
    let k = b.dataset.id,
      on = saved.has(k),
      n = Number(b.dataset.n);
    const replace = page === "colour" && on && saved.get(k) !== n;
    if (replace) saved.set(k, n);
    else if (on) {
      saved.delete(k);
      chosen = chosen.filter((t) => t !== k);
    } else {
      saved.set(k, n);
      if (chosen.length < 3) chosen.push(k);
    }
    if (saved.size <= 3) chosen = [...saved.keys()];
    storeChoice();
    persist();
    if (page === "artist") $(".pin-slot").innerHTML = pin(byId.get(k), current);
    if (page === "shortlist") main.innerHTML = shortlist();
    else if (page === "studies") {
      $("#study-lanes").innerHTML = studies.tabs(id);
      results();
    } else {
      $$("button.save")
        .filter((x) => x.dataset.id === k)
        .forEach((x) => {
          x.outerHTML = saveButton(byId.get(k), Number(x.dataset.n), x.classList.contains("full"));
        });
      if (page === "artist")
        $(".backbar").outerHTML =
          `<div class="backbar"><button data-do="back">${icon("left")} ${h(history.state?.previous || "Artists")}</button>${!on ? `<a href="#shortlist">In shortlist ${icon("right")}</a>` : ""}</div>`;
    }
    header();
    notify(
      replace
        ? "Shortlist image updated"
        : on
          ? "Removed from shortlist"
          : durable
            ? "Saved to shortlist"
            : "Saved for this session",
    );
  }
  function openDialog(content, kind = "detail") {
    document.documentElement.classList.add("viewing-modal");
    pop.className = kind;
    pop.innerHTML = `<button data-do="close" class="close" aria-label="Close">${icon("close")}</button>${content}`;
    if (!pop.open) pop.showModal();
    else pop.querySelector(".close")?.focus({ preventScroll: true });
    pop.scrollTop = 0;
  }
  function connected(p) {
    return `<h3>Linked artists</h3><div class="participants">${p.artistHandles
      .map((k) => {
        const a = byId.get(k);
        if (!a) return "";
        const sources = p.sources?.filter((s) => s.artistHandles?.includes(k)) || [];
        const links = sources.map((s, i) =>
          external(s.url, sources.length > 1 ? "Source " + (i + 1) : "Source"),
        );
        const evidence = links.length > 1 ? `<span>${links.join("<br>")}</span>` : links[0] || "";
        return `<div><a href="${artistLink(a)}">${h(a.name)} ${icon("right")}<small>${h(school(a))}</small></a>${evidence}</div>`;
      })
      .join("")}</div>`;
  }
  function detail(kind, n) {
    const x = { show: shows, person: people, place: places }[kind][n];
    const label = kind === "show" ? "Exhibition" : typ[x.type] || x.type;
    const meta =
      kind === "show"
        ? [range(x), x.venue || x.organiser, x.place]
        : kind === "place"
          ? [x.place, x.detail]
          : [x.role, x.organisation];
    openDialog(`<div class="kicker">${h(label)}</div><h2 id="dt">${h(x.title || x.name)}</h2>
 <div class="meta">${meta
   .filter(Boolean)
   .map((v) => `<p>${h(v)}</p>`)
   .join("")}</div>
 ${x.specialties?.length ? `<p>${h(x.specialties.join(" · "))}</p>` : ""}
 <div class="actions">${x.sources?.length ? "" : external(x.url, "View source")}${x.checkedAt ? `<small>Checked ${h(date(x.checkedAt))}</small>` : ""}</div>
 ${x.artistHandles ? connected(x) : ""}`);
  }
  function zoom(k, n) {
    const a = byId.get(k);
    n = loop(n, slides(a).length);
    const { order, position, context } = sequence(a,n);
    enlarged = [k, n];
    const slow = watchPreview(slides(a)[n].image);
    openDialog(
      `<div class="lightart${slow ? " waiting" : ""}">${image(a, n)}${slow ? loadingLabel : ""}</div><div class="lightbar"><div><h3 id="dt">${h(a.name)}</h3><span>${context ? "Reference · " : ""}${num(position + 1)} / ${num(order.length)} &nbsp; ${external(slides(a)[n].source || a.works?.url || a.source, slides(a)[n].label || "Image source")}</span>${imageNote(a, n, true)}</div>${order.length > 1 ? player("light", "image") : ""}</div>`,
      "light",
    );
    if (page === "artist" && id === k) updateMedia(n);
  }
  function desk() {
    const routes = [
      ["briefing", "Briefing"],
      ["artists", "Artist files"],
      ["applications", "Applications"],
      ["collectors", "Collectors"],
      ["curators", "Curators"],
      ["art-advisors", "Art advisors"],
      ["relationships", "Relationships"],
      ["galleries", "Galleries"],
      ["exhibitions", "Exhibitions"],
    ];
    openDialog(
      `<h2 id="dt">Research desk</h2><div class="quick desk-items"><a href="#studies">Artist studies ${icon("right")}</a>${routes.map(([route, label]) => `<a href="?workspace=${route}">${label} ${icon("right")}</a>`).join("")}</div>`,
      "find",
    );
  }
  function find() {
    openDialog(
      `<h2 id="dt">Search the archive</h2><label class="field">${icon("search")}<input id="search" aria-label="Search the archive" placeholder="Artist, work, exhibition or gallery" autocomplete="off" type="search"></label><div id="hits"></div>`,
      "find",
    );
    $("#search").focus();
    hits("");
  }
  function hits(q) {
    q = normalize(q);
    if (!q) {
      $("#hits").innerHTML = `<div class="quick">${[
        ["artists", "Artists", fmt(artists.length)],
        ...(colours.total ? [["colour", "Colour index", colours.total]] : []),
        ["captions", "Image captions"],
        ["shows", "Exhibitions", shows.length],
        ["directory", "Directory", entities.length],
      ]
        .map(
          ([k, t, n]) =>
            `<a href="#${k}">${t}<small>${k === "captions" ? "By subject or material" : n + (k === "colour" ? " images" : " records")} ${icon("right")}</small></a>`,
        )
        .join("")}</div>`;
      return;
    }
    const draw = (k, label, items) => {
      const term = k === "artists" ? schoolTerms.get(q) || q : q;
      const filtered = ranked(
        items.filter((x) => matches(x.query, term)),
        q,
      );
      if (!filtered.length) return "";
      return `<div class="hitgroup"><button data-do="all" data-group="${k}">${label} · ${fmt(filtered.length)} ${icon("right")}</button>${filtered
        .slice(0, 5)
        .map((x) => {
          const work = workMatch(x, q);
          const text = `${h(x.name || x.title)}<small>${h(work ? (x.references?.find((r) => r.title === work)?.kind || (x.videoPage ? "Video" : "Catalogue")) + " · " + work : x.school ? school(x) : x.label || x.venue || x.organiser)}</small>`;
          return x.handle
            ? `<a href="${artistLink(x)}">${text}</a>`
            : `<button data-do="${x.group || "show"}" data-n="${x.i}">${text}</button>`;
        })
        .join("")}</div>`;
    };
    const matchesFound = draw("artists", "Artists", ordered) +
      draw("shows", "Exhibitions", showList) + draw("directory", "Directory", entities);
    $("#hits").innerHTML = matchesFound +
      `<div class="hitgroup"><button data-do="all" data-group="captions">Search image captions ${icon("right")}</button></div>`;
  }

  function step(d) {
    feature = loop(feature + d, featured.length);
    $("#feature").outerHTML = hero();
  }
  function loadRemote(b) {
    const a = byId.get(b.dataset.id),
      n = Number(b.dataset.n),
      p = slides(a)[n],
      wrap = b.closest("[data-remote]");
    if (!p || (!local(p) && !good(p.image))) return;
    if (b.hasAttribute("aria-disabled")) return;
    b.setAttribute("aria-disabled", "true");
    b.textContent = "Loading…";
    const img = new Image();
    img.alt = p.alt || a.name;
    img.referrerPolicy = "no-referrer";
    const timeout = setTimeout(failed, 12000);
    function finish(markup) {
      clearTimeout(timeout);
      img.onload = null;
      img.onerror = null;
      if (!wrap.isConnected) return;
      const focused = root.activeElement === b;
      const frame = wrap.parentElement;
      wrap.outerHTML = markup;
      if (focused) frame.querySelector("button,a")?.focus({ preventScroll: true });
    }
    function failed() {
      finish(remote(a, n, !!wrap.closest(".cmp-img"), true));
      img.removeAttribute("src");
    }
    img.onload = () => {
      recovered(p.image);
      linked.add(p.image);
      finish(large(a, n));
    };
    img.onerror = failed;
    img.src = p.image;
  }
  // The hosted catalogue keeps full credits and biographies out of the
  // initial index. One shared request hydrates the records in place. Ignore
  // a late response after Back or a new navigation.
  let navigation = 0;
  function paintColours(requestedPage = 0) {
    nearby?.disconnect();
    colours.selectPage(location.hash, requestedPage);
    main.innerHTML = colours.display();
    document.title =
      (colours.name === "All colours" ? "" : colours.name + " · ") + "Colour index — Gallery 44";
    if (nearby) for (const img of $$("#colour-grid [data-near]")) nearby.observe(img);
  }
  function colourLight(index) {
    openDialog(colours.open(index), "light colour-viewer");
  }
  async function route(y = 0, resultIndex = -1, colourPage = 0) {
    const ticket = ++navigation;
    refreshAfterDialog = false;
    nearby?.disconnect();
    $("#message").classList.remove("show");
    if (pop.open) pop.close();
    const [k, v, n] = location.hash.slice(1).split("/");
    page =
      Object.hasOwn(sections, k) ||
      (k === "colour" && colours.total) ||
      k === "shortlist" ||
      k === "studies" ||
      k === "captions" ||
      (k === "artist" && byId.has(v))
        ? k
        : "room";
    id = v;
    const a = page === "artist" ? byId.get(id) : undefined;
    const needProfiles = catalogue.details && (page === "studies" || page === "captions" ||
      (a && !a.sources) ||
      (page === "shortlist" && [...saved.keys()].some(k => !byId.get(k).sources)));
    const needStudies = catalogue.readStudies && (page === "studies" || (a && studyHandles.has(id)) ||
      (page === "shortlist" && [...saved.keys()].some(k => studyHandles.has(k))));
    if (needProfiles || needStudies) {
      header();
      main.innerHTML = '<div class="blank" role="status">Opening records…</div>';
      try {
        await Promise.all([
          needProfiles && catalogue.details(),
          needStudies && catalogue.readStudies(),
        ]);
      } catch {
        if (ticket === navigation && !signal.aborted)
          main.innerHTML = empty(
            "The records couldn’t load.",
            '<button class="outline" data-do="retry">Try again</button>',
          );
        return;
      }
      if (ticket !== navigation || signal.aborted) return;
    }
    current = /^\d+$/.test(n) && slides(a)[n] ? Number(n) : (saved.get(id) ?? (a ? firstSlide(a) : 0));
    document.title = pageName() + " — Gallery 44";
    header();
    if (page === "colour") paintColours(colourPage);
    else
      main.innerHTML =
        page === "room"
          ? homepage()
          : page === "artist"
            ? profile(a)
            : page === "shortlist"
              ? shortlist()
              : listing();
    if (settings[page]) results();
    // Restore the keyboard position along with the original filters and scroll.
    const result = resultIndex >= 0 && historyLinks()[resultIndex];
    (result || main).focus({ preventScroll: true });
    window.scrollTo(0, y);
  }
  let stateID = 0;
  history.scrollRestoration = "manual";
  if (!history.state?.key) history.replaceState({ ...history.state, key: "start" }, "", location.href);
  function go(to) {
    if (to === "#main") {
      main.focus();
      return;
    }
    if (pop.open) pop.close();
    remember();
    if (location.hash !== to) {
      if (to.startsWith("#studies")) settings.studies = { limit: limits.studies };
      const previous = pageName();
      history.pushState({ key: "" + Date.now() + "-" + ++stateID, previous }, "", to);
    }
    route();
  }
  window.addEventListener(
    "popstate",
    () => {
      const last = pages.get(history.state?.key);
      if (last) {
        feature = last.feature;
        schoolWall = last.schoolWall;
        settings = last.settings;
        sortBy = last.sortBy;
        imageView = last.imageView;
      }
      route(last?.y || 0, last?.resultIndex, last?.colourPage);
    },
    { signal },
  );
  pop.addEventListener("close", () => {
    if (pop.open) return;
    document.documentElement.classList.remove("viewing-modal");
    if (refreshAfterDialog) route(scrollY, -1, colours.page);
    // Updating the underlying slide replaces the button that opened the dialog.
    if (page === "colour" && pop.classList.contains("colour-viewer")) {
      const index = colours.index;
      if (colours.openPage !== colours.page) paintColours(colours.openPage);
      const button = $('[data-do="enlarge-colour"][data-n="' + index + '"]');
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: "nearest" });
    }
    if (enlarged && page === "artist" && enlarged[0] === id)
      $("#media .artframe button")?.focus({ preventScroll: true });
    enlarged = null;
    pop.innerHTML = "";
  });
  pop.addEventListener("click", (e) => {
    if (e.target === pop) {
      const r = pop.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        pop.close();
    }
  });
  root.addEventListener("click", (e) => {
    if (e.target.closest('[data-do="retry"]')) return route();
    const link = e.target.closest('a[href^="#"]');
    if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      if (
        page === "colour" &&
        link.closest(".swatches, .colour-bar") &&
        link.hash.startsWith("#colour")
      ) {
        history.replaceState(history.state, "", link.hash);
        paintColours();
        const selected = $('.swatches a[aria-current="true"]') || $(".colour-bar h2");
        if (selected) {
          if (selected.tagName === "H2") selected.tabIndex = -1;
          selected.focus({ preventScroll: true });
        }
        return;
      }
      if (link.hasAttribute("data-neighbour")) {
        history.replaceState(history.state, "", link.getAttribute("href"));
        route();
      } else go(link.getAttribute("href"));
      return;
    }
    const b = e.target.closest("[data-do]");
    if (!b) return;
    const n = Number(b.dataset.n),
      op = b.dataset.do;
    const focused = b === root.activeElement && b.matches(":focus-visible");
    switch (op) {
      case "colour-page": {
        paintColours(colours.page + n);
        $(".colour-bar").scrollIntoView({ block: "start" });
        if (focused) $(".colour-photo")?.focus({ preventScroll: true });
        return;
      }
      case "enlarge-colour":
        colourLight(n);
        return;
      case "next-colour":
        colourLight(colours.index + n);
        if (focused) $('[data-do="next-colour"][data-n="' + n + '"]')?.focus();
        return;
      case "images":
      case "list": {
        imageView = op === "images";
        if (!imageView) delete settings.artists.stored;
        $(".modes").outerHTML = artistMode();
        settings.artists.limit = limits.artists;
        results();
        if (focused) $('[data-do="' + op + '"]').focus({ preventScroll: true });
        break;
      }
      case "find":
        find();
        break;
      case "desk":
        desk();
        break;
      case "close":
        pop.close();
        break;
      case "step":
        step(n);
        break;
      case "photo":
        updateMedia(sequence(byId.get(id), current).shift(n));
        break;
      case "switch-portfolio":
        updateMedia(n);
        if (focused) $('[data-do="switch-portfolio"]')?.focus({ preventScroll: true });
        return;
      case "pick":
        updateMedia(n);
        break;
      case "light":
        zoom(enlarged[0], sequence(byId.get(enlarged[0]), enlarged[1]).shift(n));
        break;
      case "zoom":
        if (!b.classList.contains("waiting")) zoom(b.dataset.id, n);
        break;
      case "save": {
        if (focused && page === "shortlist") {
          const selector = b.closest(".compare-pick") ? ".compare-pick .save" : ".cmp-title .save";
          const index = $$(selector).indexOf(b);
          save(b);
          const remaining = $$(selector);
          (
            remaining[index] ||
            remaining.at(-1) ||
            $(".cmp-title a, .blank a") ||
            $("#grading")
          )?.focus();
          return;
        }
        save(b);
        break;
      }
      case "brief": {
        if (page !== "shortlist" || !chosen.length) return;
        const rows = chosen.map(key => {
          const artist = byId.get(key), position = saved.get(key);
          return { artist, position, slide: slides(artist)[position] };
        });
        const html = studies.acquisition(rows, showGrades);
        const file = new Blob([html], { type: "text/html;charset=utf-8" });
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = "Gallery 44 - Acquisition brief - " + rows.map(row => row.artist.name)
          .join(", ").replace(/[^\p{L}\p{N} ,.-]/gu, "").slice(0, 62) + (showGrades ? " - Rated" : "") + ".html";
        root.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return;
      }
      case "read":
        studies.mark(byId.get(id));
        b.textContent = "Marked as read";
        b.disabled = true;
        return;
      case "pin":
        saved.set(id, current);
        persist();
        $(".pin-slot").innerHTML = "";
        if (focused) $(".info .save")?.focus({ preventScroll: true });
        notify(durable ? "Shortlist image updated" : "Image updated for this session");
        break;
      case "clear":
        settings[page] = { limit: limits[page] };
        if ($("#stored")) $("#stored").checked = false;
        $$("[data-filter]").forEach((x) => (x.value = ""));
        results();
        break;
      case "more": {
        const firstNew = settings[page].limit;
        settings[page].limit += limits[page];
        results();
        if (focused) resultItems()[firstNew]?.focus();
        break;
      }
      case "suggest": {
        const input = $('[data-filter="q"]');
        input.value = b.textContent;
        settings.captions = { limit: limits.captions, q: input.value };
        $$("select[data-filter]").forEach((field) => (field.value = ""));
        results();
        if (focused) resultItems()[0]?.focus();
        break;
      }
      case "programme": {
        const { school, course, year } = byId.get(id);
        settings.artists = { limit: limits.artists, school, course, year: String(year) };
        go("#artists");
        break;
      }
      case "discipline":
        settings.artists = { limit: limits.artists, discipline: b.dataset.tag };
        go("#artists");
        break;
      case "fetch":
        loadRemote(b);
        break;
      case "top":
        window.scrollTo(0, 0);
        main.focus({ preventScroll: true });
        break;
      case "back":
        if (history.state?.previous) history.back();
        else go("#artists");
        break;
      case "person":
      case "place":
      case "show":
        detail(op, n);
        break;
      case "all": {
        const k = b.dataset.group;
        settings[k] = { q: $("#search").value, limit: limits[k] };
        go("#" + k);
        break;
      }
    }
    if (focused && ["step", "photo", "pick", "light", "save"].includes(op)) {
      const newButton = $$((pop.open ? "#popup " : "") + 'button[data-do="' + op + '"]').find(
        (el) => el.dataset.n === b.dataset.n && el.dataset.id === b.dataset.id,
      );
      newButton?.focus({ preventScroll: true });
    }
  });
  root.addEventListener("input", (e) => {
    const b = e.target;
    if (b.id === "search") hits(b.value);
    if (b.dataset.filter) {
      const s = settings[page];
      s[b.dataset.filter] = b.value;
      s.limit = limits[page];
      results();
    }
  });
  root.addEventListener("change", (e) => {
    const b = e.target;
    if (b.id === "school-wall" && displays.has(b.value)) {
      schoolWall = b.value;
      settings.room = { limit: limits.room };
      $(".wall-head").outerHTML = wallHeading();
      results();
      $("#school-wall").focus({ preventScroll: true });
    }
    if (b.id === "stored") {
      settings.artists.stored = b.checked;
      settings.artists.limit = limits.artists;
      results();
    }
    if (b.hasAttribute("data-sort")) {
      sortBy = b.value;
      results();
    }
    if (b.id === "grading") {
      showGrades = b.checked;
      if (page === "artists") results();
      else {
        main.innerHTML = shortlist();
        $("#grading").focus({ preventScroll: true });
      }
    }
    if (b.dataset.compare) {
      const k = b.dataset.compare;
      chosen = b.checked ? [...chosen, k].slice(0, 3) : chosen.filter((t) => t !== k);
      storeChoice();
      main.innerHTML = shortlist();
      root.querySelector('[data-compare="' + k + '"]')?.focus({ preventScroll: true });
    }
  });
  function advance(d) {
    const active = root.activeElement;
    const keyboard = active?.matches(":focus-visible");
    const scope = pop.open ? "#popup" : page === "room" ? "#feature" : "#media";
    if (pop.open) {
      if (pop.classList.contains("colour-viewer")) colourLight(colours.index + d);
      else if (enlarged) zoom(enlarged[0], sequence(byId.get(enlarged[0]), enlarged[1]).shift(d));
    } else if (page === "room" && $("#feature").getBoundingClientRect().bottom > 100) {
      step(d);
    } else if (page === "artist" && $("#media") && slides(byId.get(id)).length > 1) {
      updateMedia(sequence(byId.get(id), current).shift(d));
    }
    if (keyboard && !active.isConnected) {
      const action = active.dataset.do;
      const control = $$(scope + " :is(button, a)").find((el) => {
        if (el.dataset.do !== action || el.tagName !== active.tagName) return false;
        if (action === "pick") return el.getAttribute("aria-pressed") === "true";
        return (
          !["step", "photo", "light", "next-colour"].includes(action) ||
          el.dataset.n === active.dataset.n
        );
      });
      const photo = action === "fetch" && $(scope + " .photo");
      (control || photo || $(scope + " .arrows button"))?.focus({ preventScroll: true });
    }
  }
  window.addEventListener("keydown", keys, { signal });
  function keys(e) {
    if (e.key === "Enter" && e.composedPath()[0]?.id === "search") {
      const match = $(".hitgroup a,.hitgroup [data-n]") || $('.hitgroup [data-group="captions"]');
      if (match) {
        e.preventDefault();
        match.click();
      }
      return;
    }
    if (!pop.open && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      find();
      return;
    }
    if (
      e.defaultPrevented ||
      e.isComposing ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.composedPath()[0]?.matches?.("input,select,textarea,[contenteditable]")
    )
      return;
    if (e.key === "/" && !pop.open) {
      e.preventDefault();
      find();
    }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") advance(e.key === "ArrowRight" ? 1 : -1);
  }
  let finger;
  root.addEventListener(
    "touchstart",
    (e) => {
      const ok = e.target.closest(".lightart, .feature .photo, .artframe .photo");
      finger = ok && e.touches.length === 1 ? e.touches[0] : null;
    },
    { passive: true },
  );
  root.addEventListener(
    "touchend",
    (e) => {
      if (!finger || e.touches.length) return;
      const dx = e.changedTouches[0].clientX - finger.clientX,
        dy = e.changedTouches[0].clientY - finger.clientY;
      finger = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) advance(dx > 0 ? -1 : 1);
    },
    { passive: true },
  );
  route();
  return () => {
    clearTimeout(timer);
    nearby?.disconnect();
    abort.abort();
    history.scrollRestoration = restoration;
    document.documentElement.classList.remove("viewing-modal");
    hostNode.replaceChildren();
  };
}

return Object.freeze({ mountViewingRoom });
})();

export function openRoom(host,catalogue){return RoomRuntime.mountViewingRoom(host, catalogue, ":host {\n  display: block;\n  min-height: 100dvh;\n  --bg: #fcfbf8;\n  --ink: #1e1d19;\n  --muted: #686760;\n  --hair: #d8d7cf;\n  --mat: #efeee9;\n  --serif: \"EB Garamond\", Georgia, serif;\n  --pad: clamp(28px, 4.6vw, 92px);\n  --space: clamp(24px, 3vw, 54px);\n}\n* {\n  box-sizing: border-box;\n}\n:host,\nh1,\nh2,\nh3,\np,\ndl,\ndd {\n  margin: 0;\n}\n:host {\n  font:\n    400 17px/1.45 \"Creato Display\",\n    Arial,\n    sans-serif;\n  color: var(--ink);\n  background: var(--bg);\n  text-rendering: optimizeLegibility;\n  -webkit-font-smoothing: antialiased;\n}\n\nh1,\nh2,\nh3 {\n  font-family: var(--serif);\n  font-weight: 400;\n  line-height: 1.02;\n  letter-spacing: -0.036em;\n  text-wrap: balance;\n}\nh1 {\n  font-size: clamp(56px, 5.7vw, 100px);\n}\nh2 {\n  font-size: clamp(40px, 3.6vw, 66px);\n}\nh3 {\n  font-size: clamp(26px, 2vw, 36px);\n  letter-spacing: -0.022em;\n}\nh1,\nh2,\nh3,\np,\ndd,\nspan,\na,\nbutton {\n  overflow-wrap: anywhere;\n}\na {\n  color: inherit;\n  text-decoration: none;\n}\nbutton,\ninput,\nselect {\n  font: inherit;\n  background: none;\n  color: inherit;\n  border: none;\n  padding: 0;\n  border-radius: 0;\n}\nbutton,\na,\nselect,\nsummary,\ninput[type=\"checkbox\"],\nlabel:has(input[type=\"checkbox\"]) {\n  cursor: pointer;\n  touch-action: manipulation;\n}\nbutton,\n.out,\n.primary,\n.outline,\n.endlink,\n.short,\n.actions,\n.backbar a {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 9px;\n}\nbutton {\n  text-align: left;\n}\nbutton:disabled {\n  opacity: 0.6;\n}\nsvg {\n  display: block;\n  flex-shrink: 0;\n}\nimg {\n  display: block;\n  max-width: 100%;\n}\n:focus-visible {\n  outline: 2px solid #3266a5;\n  outline-offset: 4px;\n}\nmain:focus {\n  outline: none;\n}\n::selection {\n  background: #e1dbd0;\n}\n.skip {\n  position: fixed;\n  top: -90px;\n  left: 20px;\n  background: var(--ink);\n  color: white;\n  padding: 12px;\n  z-index: 2;\n}\n.skip:focus {\n  top: 10px;\n}\n.shell {\n  max-width: 1720px;\n  width: calc(100% - var(--pad) * 2);\n  margin: auto;\n}\n.head {\n  min-height: clamp(82px, 7vw, 118px);\n  display: grid;\n  grid-template-columns: 1fr auto 1fr;\n  align-items: center;\n  gap: 30px;\n  border-bottom: 1px solid var(--hair);\n}\n.brand {\n  width: clamp(176px, 15.4vw, 270px);\n}\n.brand {\n  display: block;\n  aspect-ratio: 1800/245;\n  background-size: contain;\n  background-position: left center;\n  background-repeat: no-repeat;\n}\nnav,\n#utilities,\nnav a,\n#utilities a,\n.wall-head > div,\n.filters,\n.control,\n.counter,\n.arrows,\n.bar,\n.pagehead,\n.summary,\n.backbar,\n.caption,\n.compare-head,\n.lightbar,\nfooter {\n  display: flex;\n  align-items: center;\n}\nnav,\n#utilities {\n  gap: clamp(16px, 2.1vw, 50px);\n  font-size: clamp(15px, 1.18vw, 21px);\n  font-weight: 500;\n  white-space: nowrap;\n}\n#utilities {\n  justify-content: flex-end;\n  gap: clamp(12px, 1.5vw, 28px);\n}\nnav a,\n#utilities a,\n#utilities button {\n  position: relative;\n  min-height: 46px;\n}\nnav a:after,\n#utilities a:after {\n  content: \"\";\n  position: absolute;\n  bottom: 5px;\n  left: 0;\n  right: 0;\n  height: 1px;\n  background: currentColor;\n  transform: scaleX(0);\n  transform-origin: left;\n  transition: transform 0.2s;\n}\nnav a[aria-current]:after,\nnav a:hover:after,\n#utilities a[aria-current]:after {\n  transform: scaleX(1);\n}\n.short b {\n  font-weight: 500;\n  font-variant-numeric: tabular-nums;\n}\n#utilities svg {\n  width: 21px;\n  height: 21px;\n}\nmain {\n  min-height: 70vh;\n}\n.feature {\n  display: grid;\n  grid-template-columns: minmax(0, 1.59fr) minmax(0, 1fr);\n  gap: clamp(38px, 5.3vw, 96px);\n  padding: var(--space) 0;\n}\n.photo {\n  width: 100%;\n  position: relative;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  background: var(--mat);\n  cursor: zoom-in;\n  overflow: hidden;\n}\n.photo img {\n  width: 100%;\n  height: 100%;\n  object-fit: contain;\n}\n.feature .photo {\n  aspect-ratio: 1.5;\n  align-self: center;\n}\n.expand {\n  position: absolute;\n  bottom: 14px;\n  right: 14px;\n  width: 40px;\n  height: 40px;\n  background: #fcfbf8e8;\n  color: var(--ink);\n  display: grid;\n  place-items: center;\n  transition: background 0.2s;\n}\n.expand svg {\n  width: 20px;\n}\n.photo:hover .expand {\n  background: white;\n}\n.essay {\n  display: flex;\n  flex-direction: column;\n  justify-content: space-between;\n  padding: clamp(6px, 1vw, 19px) 0 0;\n  max-width: 545px;\n}\n.intro {\n  margin: auto 0;\n}\n.kicker {\n  display: flex;\n  gap: 14px;\n  align-items: center;\n  font-size: clamp(13px, 1vw, 17px);\n  font-weight: 500;\n  letter-spacing: 0.065em;\n  text-transform: uppercase;\n}\n.kicker i {\n  height: 1px;\n  width: 26px;\n  background: #918f87;\n}\n.intro h1,\n.info h1 {\n  font-size: clamp(50px, 4.85vw, 90px);\n  line-height: 0.96;\n  margin: clamp(18px, 1.65vw, 30px) 0;\n  letter-spacing: -0.041em;\n  text-wrap: pretty;\n}\n.intro p,\n.info > p,\n.comp > p,\n.meta p {\n  font-size: clamp(17px, 1.27vw, 22px);\n  line-height: 1.5;\n  color: #474640;\n  max-width: 43ch;\n}\n.actions {\n  flex-wrap: wrap;\n  gap: clamp(14px, 2.1vw, 39px);\n  margin-top: clamp(21px, 2.05vw, 40px);\n  justify-content: flex-start;\n}\n.primary,\n.outline {\n  padding: 0 23px;\n  min-height: 49px;\n  font-size: 17px;\n  gap: 22px;\n  font-weight: 500;\n  transition:\n    background 0.16s,\n    color 0.16s;\n  letter-spacing: 0.005em;\n}\n.primary,\n.outline:hover {\n  background: var(--ink);\n  color: #fff;\n}\n.primary:hover {\n  background: #46453f;\n}\n.primary svg,\n.outline svg {\n  width: 21px;\n}\n.outline {\n  border: 1px solid var(--ink);\n}\n.save {\n  min-width: 43px;\n  min-height: 45px;\n  flex-shrink: 0;\n}\n.save.full {\n  font-size: 17px;\n  font-weight: 500;\n}\n.save:hover,\n.out:hover,\n#utilities button:hover,\n.arrows button:hover,\n.backbar a:hover,\n.backbar button:hover,\n.endlink:hover,\nfooter a:hover,\nfooter button:hover {\n  color: var(--muted);\n}\n.control,\n.caption {\n  justify-content: space-between;\n  gap: 12px;\n  margin-top: clamp(22px, 2.4vw, 56px);\n}\n.counter {\n  gap: 14px;\n  font-size: 15px;\n  font-variant-numeric: tabular-nums;\n  font-weight: 500;\n}\n.counter span {\n  width: clamp(88px, 8vw, 158px);\n  height: 1px;\n  background: #d4d2cc;\n}\n.counter i {\n  display: block;\n  background: var(--ink);\n  height: 1px;\n}\n.arrows {\n  gap: 7px;\n  margin-right: -9px;\n}\n.arrows button,\n.close {\n  width: 46px;\n  height: 44px;\n}\n.arrows svg {\n  width: 28px;\n  height: 28px;\n  stroke-width: 1.25;\n}\n.wall {\n  border-top: 1px solid var(--hair);\n}\n.wall-head {\n  padding: clamp(27px, 2.35vw, 48px) 0 clamp(20px, 1.85vw, 38px);\n  display: flex;\n  align-items: baseline;\n  justify-content: space-between;\n}\n.wall-head > div:first-child {\n  align-items: baseline;\n  gap: 21px;\n}\n.wall-head > div:first-child span,\n.pagehead p,\n.load span,\n.summary,\n.caption,\n.entry span,\nsmall,\nfooter,\n.tile p,\n.compare-pick p {\n  font-size: 16px;\n  color: var(--muted);\n  line-height: 1.45;\n}\n.filters {\n  gap: clamp(18px, 2vw, 38px);\n  flex-wrap: wrap;\n}\n.select {\n  display: inline-flex;\n  position: relative;\n  max-width: 100%;\n}\nselect {\n  appearance: none;\n  -webkit-appearance: none;\n  min-height: 42px;\n  padding-right: 26px;\n  font-size: 16px;\n  font-weight: 500;\n  field-sizing: content;\n  max-width: 100%;\n}\n.select svg {\n  position: absolute;\n  right: 0;\n  top: 50%;\n  transform: translateY(-50%);\n  width: 17px;\n  height: 17px;\n  pointer-events: none;\n}\n.grid {\n  display: grid;\n  grid-template-columns: repeat(4, minmax(0, 1fr));\n  gap: 44px clamp(17px, 1.7vw, 35px);\n}\narticle {\n  position: relative;\n  min-width: 0;\n}\n.tile {\n  display: block;\n}\n.tile img {\n  width: 100%;\n  aspect-ratio: 1.25;\n  object-fit: cover;\n  background: var(--mat);\n  transition: opacity 0.2s;\n}\n.tile:hover img {\n  opacity: 0.9;\n}\n.tile h3 {\n  padding-top: 17px;\n  margin-right: 36px;\n}\n.tile p {\n  margin-top: 6px;\n}\n\n.grid article {\n  display: grid;\n  grid-template-columns: 1fr;\n  align-items: start;\n}\n.grid article .save {\n  position: relative;\n  justify-self: end;\n  grid-area: 1/1;\n  margin-top: 80%;\n  right: -10px;\n  transform: translateY(5px);\n}\n.grid article .tile {\n  grid-area: 1/1;\n}\n.load,\n.blank {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  flex-direction: column;\n  gap: 15px;\n  padding: 50px 0;\n}\n.endlink {\n  justify-content: space-between;\n  border-top: 1px solid var(--hair);\n  width: 100%;\n  padding: 28px 0 0;\n  font: 400 clamp(26px, 2.2vw, 44px) / 1.05 var(--serif);\n  letter-spacing: -0.023em;\n  margin-top: var(--space);\n}\n.endlink svg {\n  width: 32px;\n  height: 32px;\n  stroke-width: 1.25;\n}\nfooter.shell {\n  border-top: 1px solid var(--hair);\n  gap: 28px;\n  margin: 80px auto 0;\n  padding: 28px 0 36px;\n  font-size: 15px;\n}\nfooter span {\n  margin-right: auto;\n}\n.pagehead {\n  padding: clamp(48px, 5vw, 90px) 0 var(--space);\n  justify-content: space-between;\n  align-items: baseline;\n  gap: 10px;\n}\n.pagehead p {\n  font-size: 18px;\n}\n.bar {\n  border-block: 1px solid var(--hair);\n  padding: 13px 0;\n  gap: 18px;\n  justify-content: space-between;\n  flex-wrap: wrap;\n}\n.field {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  flex: 1 1 265px;\n  min-height: 42px;\n}\n.field input {\n  width: 100%;\n  min-width: 0;\n  flex: 1;\n}\n.field input::placeholder {\n  color: var(--muted);\n}\n.grade-switch,\n.compare-pick label {\n  display: inline-flex;\n  align-items: center;\n  gap: 10px;\n  font-size: 16px;\n  min-height: 42px;\n}\ninput[type=\"checkbox\"] {\n  width: 17px;\n  height: 17px;\n  accent-color: var(--ink);\n  margin: 0;\n}\n.summary {\n  justify-content: space-between;\n  min-height: 55px;\n}\n.under {\n  text-decoration: underline;\n  text-underline-offset: 4px;\n}\n.row,\n.listitem,\n.entry,\n.participants > div,\n.quick a,\n.hitgroup > * {\n  border-bottom: 1px solid var(--hair);\n}\n.row {\n  display: flex;\n  align-items: center;\n  gap: 15px;\n}\n.artistrow,\n.listitem {\n  display: grid;\n  align-items: center;\n  flex: 1;\n  gap: 18px;\n  padding: 21px 0;\n}\n.artistrow {\n  grid-template-columns: minmax(0, 1.1fr) 1fr minmax(200px, 0.84fr);\n}\n.artistrow.rated {\n  grid-template-columns: minmax(0, 1.1fr) 1fr minmax(200px, 0.84fr) 64px;\n}\n.listitem {\n  grid-template-columns: minmax(220px, 0.65fr) 1.3fr minmax(0, 1fr) 30px;\n  width: 100%;\n  padding-block: 27px;\n}\n.listitem small,\n.entry small,\n.entry span,\n.linked small,\n.participants small {\n  display: block;\n  margin-top: 4px;\n}\n.row:hover,\n.listitem:hover,\n.hitgroup > *:hover,\n.quick a:hover,\n.linked button:hover,\n.participants > div:hover {\n  background: var(--mat);\n}\n.row span,\n.listitem > span {\n  color: #55544e;\n  font-size: 16px;\n}\n.row .save {\n  margin-right: -9px;\n}\n.out {\n  font-weight: 500;\n  gap: 5px;\n  text-decoration: underline;\n  text-underline-offset: 4px;\n  text-decoration-color: #b7b6ad;\n  justify-content: flex-start;\n  max-width: 100%;\n}\n.out svg,\n.linked svg,\n.participants svg,\n.comp h3 svg {\n  width: 16px;\n  height: 16px;\n  display: inline-block;\n  vertical-align: middle;\n}\n.backbar {\n  padding: 24px 0;\n  justify-content: space-between;\n  min-height: 78px;\n}\n.profile {\n  display: grid;\n  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);\n  gap: 5vw;\n  align-items: start;\n}\n#media {\n  position: sticky;\n  top: 20px;\n}\n.artframe,\n.cmp-img {\n  height: clamp(330px, 39vw, 69vh);\n  background: var(--mat);\n  display: flex;\n}\n.artframe .photo,\n.cmp-img .photo {\n  height: 100%;\n  width: 100%;\n}\n.remote {\n  width: 100%;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  flex-direction: column;\n  gap: 18px;\n  text-align: center;\n  padding: 22px;\n  overflow: auto;\n}\n.remote h3 {\n  font-size: clamp(34px, 3vw, 54px);\n}\n.remote p {\n  color: var(--muted);\n}\n.caption .arrows {\n  margin-right: 0;\n  flex-shrink: 0;\n}\n.caption {\n  margin-top: 8px;\n  color: var(--ink);\n  min-height: 44px;\n}\n.strip {\n  display: grid;\n  grid-template-columns: repeat(10, 1fr);\n  gap: 7px;\n  margin-top: 12px;\n}\n.strip button {\n  aspect-ratio: 1;\n  min-width: 0;\n}\n.strip img {\n  width: 100%;\n  height: 100%;\n  object-fit: cover;\n}\n.strip [aria-pressed=\"true\"] {\n  outline: 1px solid var(--ink);\n  outline-offset: 3px;\n}\n.info {\n  padding-top: 5px;\n}\n.info h1 {\n  font-size: clamp(46px, 4vw, 80px);\n}\n.info .actions {\n  margin-top: 16px;\n}\ndl {\n  margin: 26px 0;\n  border-top: 1px solid var(--hair);\n}\ndl > div {\n  display: grid;\n  grid-template-columns: 30% 1fr;\n  gap: 12px;\n  padding: 12px 0;\n  border-bottom: 1px solid var(--hair);\n  font-size: 16px;\n}\ndt {\n  color: var(--muted);\n}\n.namesake {\n  margin-top: 18px;\n  padding: 14px 0 4px;\n  border-top: 1px solid var(--hair);\n  font-size: 16px;\n}\n.namesake a,\n.cohort {\n  display: flex;\n  min-height: 44px;\n  margin-bottom: -8px;\n  text-align: left;\n  gap: 8px;\n  text-decoration: underline;\n  text-decoration-color: var(--hair);\n  text-underline-offset: 4px;\n}\n.namesake svg,\n.cohort svg {\n  width: 18px;\n}\n.namesake a:hover,\n.cohort:hover {\n  text-decoration-color: currentColor;\n}\n.linked button {\n  display: block;\n  width: 100%;\n  border-bottom: 1px solid var(--hair);\n  font: 400 27px/1.15 var(--serif);\n  padding: 13px 0;\n}\n.linked button small {\n  font:\n    400 15px/1.4 \"Creato Display\",\n    sans-serif;\n  margin: 0 0 4px;\n}\ndetails {\n  border-bottom: 1px solid var(--hair);\n}\nsummary {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  list-style: none;\n  padding: 17px 0;\n  font-weight: 500;\n}\nsummary::-webkit-details-marker {\n  display: none;\n}\nsummary em {\n  font-size: 15px;\n  color: var(--muted);\n  font-weight: 400;\n  font-style: normal;\n}\nsummary svg {\n  margin-left: auto;\n  width: 18px;\n}\ndetails[open] summary svg {\n  transform: rotate(45deg);\n}\n.fold {\n  padding: 0 0 20px;\n  display: grid;\n  gap: 12px;\n}\n.entry {\n  padding: 0 0 14px;\n}\n.entry small {\n  margin: 0 0 5px;\n  text-transform: capitalize;\n}\n.entry:last-child {\n  border: 0;\n}\n.live {\n  margin-top: 26px;\n}\n\n.compare-head {\n  border-top: 1px solid var(--hair);\n  padding: 28px 0 22px;\n  justify-content: space-between;\n  gap: 12px;\n  flex-wrap: wrap;\n}\n.compare-head h2 {\n  font-size: clamp(34px, 3.1vw, 52px);\n}\n.compare {\n  display: grid;\n  gap: var(--space);\n  align-items: start;\n}\n.cols1 {\n  max-width: 740px;\n  margin: auto;\n}\n.cols2 {\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n}\n.cols3 {\n  grid-template-columns: repeat(3, minmax(0, 1fr));\n}\n.cmp-img {\n  height: clamp(260px, 26vw, 55vh);\n}\n.cols2 .cmp-img,\n.cols1 .cmp-img {\n  height: clamp(330px, 32vw, 58vh);\n}\n.cmp-title {\n  display: flex;\n  align-items: start;\n  justify-content: space-between;\n  margin-top: 18px;\n  gap: 10px;\n}\n.cmp-title h3 {\n  font-size: clamp(30px, 2.6vw, 52px);\n}\n.cmp-title .save {\n  margin: -4px -10px 0 0;\n}\n.comp dl {\n  margin: 18px 0;\n}\n.comp .out {\n  margin-top: 20px;\n}\n.rating p,\n.comp > p {\n  margin-bottom: 12px;\n}\n/* Keep the selection box next to the artist and align the remove buttons. */\n.compare-pick {\n  padding: 0 0 28px;\n  align-items: center;\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr));\n  gap: 12px 30px;\n}\n.compare-pick > p {\n  grid-column: 1 / -1;\n}\n.compare-pick > div {\n  display: flex;\n  gap: 6px;\n  align-items: center;\n  justify-content: space-between;\n}\n.compare-pick label {\n  display: grid;\n  grid-template-columns: 17px minmax(0, 1fr);\n  gap: 3px 10px;\n  min-width: 0;\n  overflow-wrap: anywhere;\n}\n.compare-pick input {\n  align-self: start;\n  margin-top: 2px;\n}\n.compare-pick small {\n  font-size: 14px;\n  grid-column: 2;\n  padding-left: 0;\n}\n\ndialog {\n  padding: 42px;\n  border: 0;\n  color: var(--ink);\n  background: var(--bg);\n  width: min(91vw, 660px);\n  max-height: 85vh;\n  overscroll-behavior: contain;\n}\ndialog::backdrop {\n  background: rgba(18, 17, 15, 0.46);\n}\n.close {\n  position: absolute;\n  top: 14px;\n  right: 14px;\n  z-index: 2;\n}\ndialog h2 {\n  font-size: clamp(42px, 3.4vw, 60px);\n  margin: 22px 0;\n}\ndialog .meta {\n  margin: 16px 0;\n}\ndialog.detail h3 {\n  margin: 32px 0 10px;\n}\ndialog .actions {\n  margin-top: 23px;\n}\ndialog.light {\n  width: 100vw;\n  height: 100dvh;\n  max-height: none;\n  max-width: none;\n  background: #131311;\n  color: var(--bg);\n  padding: 25px 5vw;\n  overflow: hidden;\n}\n.light[open] {\n  display: grid;\n  grid-template-rows: minmax(0, 1fr) auto;\n}\n.light .close {\n  background: #131311db;\n}\n.lightart {\n  height: 100%;\n  min-height: 0;\n}\n.lightart img {\n  width: 100%;\n  height: 100%;\n  object-fit: contain;\n}\n.lightbar {\n  justify-content: space-between;\n  gap: 14px;\n  padding-top: 22px;\n}\n.lightbar span {\n  font-size: 15px;\n}\n.lightbar h3 {\n  margin-bottom: 6px;\n}\n.participants > div,\n.quick a,\n.hitgroup > * {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 12px 0;\n  width: 100%;\n}\n.quick small {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n}\n.find h2 {\n  margin: 0 0 26px;\n}\n.find .field {\n  min-height: 52px;\n  font-size: 20px;\n  border-bottom: 1px solid var(--ink);\n}\n.find input:focus-visible {\n  outline: none;\n}\n.find .field:focus-within {\n  border-bottom-color: var(--ink);\n}\n.hitgroup {\n  margin-top: 24px;\n}\n.hitgroup > button:first-child {\n  font-weight: 500;\n  color: var(--muted);\n  font-size: 15px;\n}\n.hitgroup small {\n  max-width: 44%;\n  text-align: right;\n  font-size: 15px;\n}\n#message {\n  position: fixed;\n  bottom: 25px;\n  left: 50%;\n  transform: translateX(-50%);\n  opacity: 0;\n  pointer-events: none;\n  transition: opacity 0.2s;\n  padding: 11px 19px;\n  background: var(--ink);\n  color: #fff;\n  max-width: 90vw;\n  width: max-content;\n  z-index: 5;\n}\n#message.show {\n  opacity: 1;\n}\n@media (min-width: 1550px) {\n  :host {\n    font-size: 19px;\n  }\n  .essay {\n    max-width: 605px;\n  }\n  .primary,\n  .outline {\n    min-height: 54px;\n    font-size: 19px;\n  }\n}\n@media (max-width: 1220px) {\n  .feature {\n    gap: 3.8vw;\n    grid-template-columns: minmax(0, 1.44fr) minmax(0, 1fr);\n  }\n  .intro h1 {\n    font-size: clamp(46px, 4.7vw, 59px);\n  }\n  .intro p,\n  .info > p {\n    font-size: 16px;\n    line-height: 1.45;\n  }\n  .kicker {\n    font-size: 12px;\n    gap: 10px;\n  }\n  .control {\n    margin-top: 13px;\n  }\n  .essay {\n    padding: 0;\n  }\n  .intro h1 {\n    margin: 15px 0;\n  }\n  .intro .actions {\n    margin-top: 18px;\n  }\n  .head {\n    gap: 20px;\n  }\n  nav {\n    gap: 2vw;\n  }\n  .primary,\n  .outline {\n    min-height: 46px;\n    font-size: 16px;\n    padding: 0 18px;\n  }\n  .brand {\n    width: 172px;\n  }\n  .filters {\n    gap: 15px;\n  }\n  .bar {\n    gap: 6px 20px;\n  }\n  .grid {\n    grid-template-columns: repeat(3, minmax(0, 1fr));\n  }\n  .compare .remote {\n    padding: 10px;\n  }\n  #utilities {\n    gap: 17px;\n  }\n}\n@media (max-width: 1140px) {\n  #utilities span {\n    display: none;\n  }\n}\n@media (max-width: 1040px) {\n  :host {\n    --pad: 3.4vw;\n  }\n  #utilities span {\n    display: none;\n  }\n  .head {\n    grid-template-columns: auto 1fr auto;\n  }\n  nav {\n    justify-content: center;\n    gap: 2.5vw;\n  }\n  #utilities a,\n  #utilities button {\n    min-width: 33px;\n  }\n  .feature {\n    gap: 3.5vw;\n    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);\n  }\n  .feature .photo {\n    aspect-ratio: auto;\n    align-self: stretch;\n    min-height: 375px;\n  }\n  .feature .photo img {\n    position: absolute;\n    inset: 0;\n  }\n  .intro h1 {\n    font-size: clamp(44px, 5vw, 56px);\n  }\n  .profile {\n    gap: 3.5vw;\n    grid-template-columns: minmax(0, 1.16fr) minmax(0, 1fr);\n  }\n  .pagehead {\n    align-items: start;\n    flex-direction: column;\n  }\n  .listitem {\n    grid-template-columns: 180px 1fr 1fr 24px;\n  }\n  .artistrow.rated {\n    grid-template-columns: 1.25fr 0.9fr 1fr 46px;\n  }\n  .artistrow {\n    grid-template-columns: 1.25fr 0.9fr 1fr;\n  }\n  .cols3 .cmp-title {\n    min-height: 95px;\n  }\n  .comp dl > div {\n    display: block;\n  }\n  .strip {\n    gap: 4px;\n  }\n  .strip [aria-pressed=\"true\"] {\n    outline-offset: 1px;\n  }\n  .bar {\n    display: block;\n  }\n  .bar .filters {\n    gap: 10px 24px;\n  }\n}\n@media (max-width: 810px) {\n  :host {\n    --pad: 5vw;\n    --space: 24px;\n  }\n  .head {\n    grid-template-columns: 1fr auto;\n    gap: 0;\n    min-height: 0;\n    padding-top: 9px;\n  }\n  .brand {\n    width: 180px;\n  }\n  nav {\n    grid-row: 2;\n    grid-column: 1/-1;\n    justify-content: flex-start;\n    gap: 6vw;\n    font-size: 16px;\n  }\n  nav a {\n    min-height: 50px;\n  }\n  nav a:after {\n    bottom: -1px;\n    height: 2px;\n  }\n  .feature,\n  .profile {\n    display: block;\n  }\n  .feature .photo {\n    aspect-ratio: 1.5;\n    min-height: 0;\n  }\n  .essay {\n    max-width: none;\n    padding-top: 25px;\n  }\n  .intro h1,\n  .info h1 {\n    font-size: clamp(44px, 7vw, 64px);\n    line-height: 1;\n  }\n  .intro p,\n  .info > p {\n    max-width: 64ch;\n    font-size: 17px;\n  }\n  .control {\n    margin-top: 18px;\n  }\n  .wall-head {\n    display: block;\n    padding: 24px 0 14px;\n  }\n  .wall-head > div:first-child {\n    gap: 14px;\n  }\n  .wall-head .filters {\n    margin-top: 8px;\n    gap: 25px;\n  }\n  .grid {\n    grid-template-columns: repeat(2, minmax(0, 1fr));\n    row-gap: 30px;\n  }\n  #media {\n    position: static;\n  }\n  .info {\n    margin-top: 30px;\n  }\n  .artframe {\n    height: clamp(290px, 60vw, 57vh);\n  }\n  .caption {\n    margin-top: 2px;\n  }\n  .backbar {\n    padding: 13px 0;\n    min-height: 56px;\n  }\n  .listitem {\n    grid-template-columns: 1fr 35px;\n    gap: 6px;\n  }\n  .listitem svg {\n    grid-column: 2;\n    grid-row: 1/4;\n    justify-self: end;\n  }\n  .listitem small {\n    display: inline;\n    margin-left: 8px;\n  }\n  .artistrow,\n  .artistrow.rated {\n    grid-template-columns: 1fr auto;\n    gap: 5px 10px;\n    align-items: center;\n  }\n  .artistrow > span {\n    grid-column: 1;\n  }\n  .artistrow strong {\n    grid-column: 2;\n    grid-row: 1/4;\n  }\n  .artistrow h3 {\n    font-size: 29px;\n  }\n  .comp .remote .outline {\n    padding: 8px;\n    font-size: 15px;\n    gap: 6px;\n  }\n  .compare.cols3 {\n    grid-template-columns: repeat(2, minmax(0, 1fr));\n  }\n  .cols3 .cmp-title {\n    min-height: auto;\n  }\n  .cmp-title {\n    gap: 0;\n  }\n  .cmp-title h3 {\n    font-size: 27px;\n  }\n  .comp .cmp-img {\n    height: 34vw;\n  }\n  .compare {\n    gap: 24px 17px;\n  }\n  .pagehead {\n    padding: 36px 0 24px;\n  }\n  footer.shell {\n    margin-top: 50px;\n    flex-wrap: wrap;\n    gap: 12px 24px;\n  }\n  footer span {\n    width: 100%;\n  }\n}\n@media (max-width: 560px) {\n  :host {\n    --space: 19px;\n  }\n  :host {\n    font-size: 16px;\n  }\n  .brand {\n    width: clamp(145px, 44.5vw, 182px);\n  }\n  #utilities {\n    gap: 10px;\n  }\n  #utilities svg {\n    width: 22px;\n    height: 22px;\n  }\n  nav {\n    justify-content: space-between;\n    gap: 6px;\n    font-size: clamp(13px, 3.7vw, 16px);\n  }\n  nav a {\n    min-height: 45px;\n  }\n  .expand {\n    width: 33px;\n    height: 33px;\n    bottom: 10px;\n    right: 10px;\n  }\n  .expand svg {\n    width: 17px;\n  }\n  .essay {\n    padding-top: 23px;\n  }\n  .kicker {\n    font-size: 12px;\n  }\n  .intro h1,\n  .info h1 {\n    font-size: clamp(39px, 11.45vw, 56px);\n    margin: 13px 0;\n    text-wrap: balance;\n  }\n  .intro p,\n  .info > p {\n    font-size: 16px;\n    line-height: 1.45;\n  }\n  .control {\n    margin-top: 10px;\n  }\n  .intro .actions {\n    gap: 25px;\n  }\n  .wall-head h2 {\n    font-size: 36px;\n  }\n  .wall-head > div:first-child {\n    justify-content: space-between;\n    flex-wrap: wrap;\n    gap: 6px 12px;\n  }\n  .wall-head > div:first-child span {\n    font-size: 14px;\n  }\n  .wall-head .filters {\n    gap: 6px 20px;\n  }\n  select,\n  .grade-switch {\n    font-size: 15px;\n  }\n  .grid {\n    column-gap: 14px;\n  }\n  .grid .tile h3 {\n    font-size: 23px;\n    margin-right: 22px;\n    padding-top: 14px;\n  }\n  .grid .tile p {\n    font-size: 14px;\n    line-height: 1.35;\n  }\n  .grid article .save {\n    min-width: 38px;\n    right: -10px;\n    transform: translateY(1px);\n  }\n  .grid .save svg {\n    width: 18px;\n  }\n  .pagehead h1 {\n    font-size: 51px;\n  }\n  .pagehead p {\n    font-size: 16px;\n  }\n  .bar .filters {\n    gap: 0 20px;\n  }\n  .caption {\n    font-size: 14px;\n  }\n  .caption .arrows {\n    gap: 0;\n  }\n  .strip {\n    grid-template-columns: repeat(5, 1fr);\n    gap: 8px;\n  }\n  .strip [aria-pressed=\"true\"] {\n    outline-offset: 2px;\n  }\n  dialog {\n    padding: 35px 22px 26px;\n  }\n  dialog h2 {\n    font-size: 36px;\n  }\n  .find h2 {\n    font-size: 32px;\n    margin-right: 26px;\n  }\n  .find .field {\n    font-size: 16px;\n  }\n  .field {\n    gap: 7px;\n  }\n  .field svg {\n    width: 19px;\n  }\n  dialog.light {\n    padding: 54px var(--pad) 20px;\n  }\n  .lightbar h3 {\n    font-size: 24px;\n  }\n  .lightbar span {\n    font-size: 14px;\n  }\n  .lightbar .arrows {\n    gap: 0;\n  }\n  .lightbar .arrows button {\n    width: 40px;\n  }\n  .lightbar .arrows svg {\n    width: 23px;\n  }\n  .close {\n    top: 5px;\n    right: 5px;\n  }\n  .hitgroup small {\n    font-size: 13px;\n  }\n  .compare.cols2,\n  .compare.cols3 {\n    display: flex;\n    overflow-x: auto;\n    scroll-snap-type: x mandatory;\n    padding: 4px 0 13px;\n  }\n  .compare .comp {\n    flex: 0 0 86%;\n    scroll-snap-align: start;\n  }\n  .comp .cmp-img {\n    height: 61vw;\n  }\n  .comp dl > div {\n    display: grid;\n  }\n  .backbar {\n    gap: 10px;\n  }\n  .backbar button,\n  .backbar a {\n    min-height: 42px;\n    font-size: 15px;\n  }\n  .load {\n    padding: 32px 0;\n  }\n  .listitem small {\n    display: block;\n    margin-left: 0;\n  }\n  .row .save {\n    align-self: flex-start;\n    margin-top: 12px;\n  }\n  .remote {\n    padding: 12px;\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  * {\n    transition: none !important;\n  }\n}\n\n.across {\n  margin-top: 38px;\n  padding-top: 27px;\n  border-top: 1px solid var(--hair);\n}\n.across h3 {\n  font-size: 32px;\n  margin-bottom: 13px;\n}\n.across button {\n  display: flex;\n  width: 100%;\n  min-height: 48px;\n  border-bottom: 1px solid var(--hair);\n  text-align: left;\n  gap: 12px;\n}\n.across small {\n  margin-left: auto;\n  font-size: 15px;\n}\n.across button svg {\n  width: 19px;\n}\n.across button:hover {\n  background: var(--mat);\n}\n.keep {\n  white-space: nowrap;\n}\n.compact {\n  display: none;\n}\n.cmp-more > p {\n  font-size: 17px;\n  line-height: 1.5;\n  margin-bottom: 20px;\n}\n@media (max-width: 560px) {\n  .compare.cols2,\n  .compare.cols3 {\n    display: grid;\n    grid-template-columns: repeat(2, minmax(0, 1fr));\n    gap: 28px 15px;\n    overflow: visible;\n  }\n  .compare:not(.cols1) .comp .cmp-img {\n    height: 35vw;\n  }\n  .compare:not(.cols1) .cmp-more {\n    display: none;\n  }\n  .compare:not(.cols1) .compact {\n    display: block;\n  }\n  .compare:not(.cols1) .cmp-title {\n    display: block;\n    margin: 15px 0 0;\n  }\n  .compare:not(.cols1) .cmp-title h3 {\n    font-size: clamp(22px, 6vw, 30px);\n    text-wrap: pretty;\n  }\n  .compare:not(.cols1) .cmp-title svg:not(button svg) {\n    display: none;\n  }\n  .compare:not(.cols1) .cmp-title button {\n    position: absolute;\n    top: 5px;\n    right: 5px;\n    margin: 0;\n    min-width: 33px;\n    min-height: 34px;\n    background: var(--bg);\n  }\n  .compare:not(.cols1) .cmp-title button svg {\n    width: 19px;\n  }\n  .compact p {\n    font-size: 15px;\n    color: #505049;\n    line-height: 1.4;\n    margin-top: 9px;\n  }\n  .compare .expand {\n    display: none;\n  }\n  .compare:not(.cols1) .remote {\n    gap: 6px;\n    padding: 24px 5px 0;\n  }\n  .compare:not(.cols1) .remote .out {\n    font-size: 14px;\n    margin-top: 2px;\n  }\n  .compare:not(.cols1) .remote .outline {\n    border: 0;\n    font-size: 15px;\n    padding: 4px;\n    text-align: center;\n  }\n  .compare:not(.cols1) .remote .outline svg {\n    display: none;\n  }\n  .compare:not(.cols1) .remote .error {\n    display: none;\n  }\n  .compare-head {\n    padding: 20px 0;\n  }\n  .compare-head h2 {\n    font-size: clamp(26px, 7vw, 34px);\n  }\n}\n\n.desk-items a {\n  min-height: 48px;\n}\n#utilities .desk {\n  min-width: 30px;\n}\n@media (max-width: 380px) {\n  #utilities {\n    gap: 4px;\n  }\n  .brand {\n    width: 40vw;\n  }\n}\n@media (max-width: 345px) {\n  .brand {\n    width: 36vw;\n  }\n  #utilities {\n    gap: 0;\n  }\n}\n\n.modes,\n.display,\n.neighbours,\n.neighbours a {\n  display: flex;\n  align-items: center;\n}\n.modes,\n.neighbours {\n  justify-content: space-between;\n  gap: 16px;\n}\n.modes {\n  flex-wrap: wrap;\n  gap: 4px 18px;\n  padding: 13px 0;\n}\n.modes .select {\n  align-items: center;\n  gap: 8px;\n  font-size: 15px;\n  color: var(--muted);\n}\n.modes select {\n  color: var(--ink);\n}\n.display {\n  gap: 22px;\n}\n.display button {\n  min-height: 42px;\n  color: var(--muted);\n  font-size: 16px;\n}\n.display [aria-pressed=\"true\"] {\n  color: var(--ink);\n  font-weight: 500;\n  text-decoration: underline;\n  text-underline-offset: 8px;\n}\n.tile-art {\n  background: var(--mat);\n  aspect-ratio: 1.25;\n  position: relative;\n}\n.tile-art img,\n.paper {\n  position: absolute;\n  inset: 0;\n}\n.tile-art img {\n  height: 100%;\n}\n.paper {\n  display: flex;\n  padding: 8%;\n  flex-direction: column;\n  justify-content: space-between;\n  gap: 5px;\n}\n.paper span {\n  font-size: clamp(13px, 1.1vw, 17px);\n  color: var(--muted);\n}\n.paper strong {\n  font: 400 clamp(24px, 2vw, 36px) / 1.04 var(--serif);\n  letter-spacing: -0.025em;\n  overflow-wrap: anywhere;\n}\n.tile-art > img:not([src]) {\n  visibility: hidden;\n}\n.neighbours {\n  margin-top: clamp(48px, 5vw, 85px);\n  padding-top: 24px;\n  border-top: 1px solid var(--hair);\n}\n.neighbours a {\n  gap: 18px;\n  min-width: 0;\n}\n.neighbours a:last-child {\n  flex-direction: row-reverse;\n  text-align: right;\n}\n.neighbours a:hover {\n  color: var(--muted);\n}\n.neighbours h3 {\n  margin-top: 4px;\n}\n.remote h3 {\n  max-width: 14em;\n}\n.remote .kicker {\n  justify-content: center;\n}\n#popup .lightart p {\n  color: white;\n  text-align: center;\n  padding: 20vh 0;\n}\n@media (max-width: 640px) {\n  .modes {\n    padding: 6px 0;\n    flex-wrap: wrap;\n    gap: 3px 12px;\n  }\n  .modes .select {\n    font-size: 14px;\n  }\n  .display {\n    gap: 13px;\n  }\n  .paper {\n    padding: 7%;\n    gap: 3px;\n  }\n  .paper strong {\n    font-size: clamp(16px, 4.15vw, 22px);\n    line-height: 1;\n  }\n  .paper span {\n    font-size: 12px;\n    line-height: 1.15;\n  }\n  .neighbours a {\n    flex-direction: column;\n    align-items: flex-start;\n    gap: 9px;\n  }\n  .neighbours a:last-child {\n    flex-direction: column;\n    align-items: flex-end;\n  }\n  .neighbours a h3 {\n    font-size: 23px;\n  }\n  .neighbours a small {\n    font-size: 14px;\n  }\n}\n\n.pin-slot:not(:empty) {\n  padding: 4px 0 10px;\n  font-size: 16px;\n}\n.pin-slot button {\n  min-height: 38px;\n}\n@media (max-width: 810px) {\n  .linked-only:has(.remote) .artframe {\n    height: auto;\n    min-height: 220px;\n  }\n  .linked-only .remote {\n    padding: 20px 14px;\n    gap: 11px;\n  }\n  .linked-only .remote .kicker {\n    font-size: 12px;\n  }\n  .linked-only .remote h3 {\n    font-size: 30px;\n  }\n  .linked-only .remote p {\n    font-size: 15px;\n  }\n  .linked-only .info {\n    margin-top: 16px;\n  }\n}\n@media (max-width: 420px) {\n  .tile-art .paper strong {\n    font-size: 16px;\n  }\n}\n\n@media (max-width: 640px) {\n  .modes .select:has([data-filter=\"course\"]),\n  .modes .storage-filter {\n    order: 3;\n    flex-basis: 100%;\n    min-height: 38px;\n  }\n}\n/* Show the selected school in the same type as the wall title. Keep a\n   native select over the complete label for touch, keyboard and voice. */\n.school-menu {\n  display: inline-block;\n  position: relative;\n  padding: 4px 31px 4px 0;\n  max-width: 100%;\n}\n.school-menu svg {\n  width: 20px;\n  position: absolute;\n  right: 0;\n  top: calc(50% - 10px);\n}\n.school-menu select {\n  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n  opacity: 0;\n  cursor: pointer;\n}\n.school-menu:focus-within {\n  outline: 2px solid currentColor;\n  outline-offset: 4px;\n}\n.wall-head > div:first-child {\n  flex-wrap: wrap;\n}\n.wall-head > div:first-child span {\n  white-space: nowrap;\n}\n.wall-head .filters {\n  flex-shrink: 0;\n}\n@media (max-width: 1040px) {\n  .wall-head {\n    flex-wrap: wrap;\n    gap: 9px 30px;\n  }\n}\n\n.tile img[data-near] {\n  color: transparent;\n}\n\n/* A catalogue citation refers to the whole school page, independent of\n   whether the external host serves an image or a video to this visitor. */\n#media:has(.work-credits) {\n  position: static;\n  display: flex;\n  flex-direction: column;\n}\n.artframe:has(.credit-retry) {\n  order: 1;\n}\n.comp-work {\n  margin-top: 15px;\n}\n.comp-work small {\n  color: var(--muted);\n}\n.comp-work h3 {\n  margin-top: 4px;\n  font-size: clamp(21px, 2vw, 32px);\n  overflow-wrap: anywhere;\n}\n.artframe:empty {\n  display: none;\n}\n.artframe:has(.credit-retry),\n.linked-only .artframe:has(.credit-retry) {\n  height: auto;\n  min-height: 0;\n  background: transparent;\n}\n.artframe .remote.credit-retry {\n  padding: 0;\n  gap: 3px 12px;\n  justify-content: space-between;\n  flex-direction: row;\n  flex-wrap: wrap;\n  color: var(--muted);\n  font-size: 15px;\n  min-height: 50px;\n}\n.credit-retry .outline {\n  background: transparent;\n  padding: 0;\n  border: none;\n  min-height: 44px;\n  color: var(--ink);\n  font-size: inherit;\n  text-decoration: underline;\n  text-underline-offset: 4px;\n  text-decoration-color: #b7b6ad;\n}\n.credit-retry .outline svg {\n  display: none;\n}\n.work-credits {\n  padding: clamp(22px, 3.2vw, 56px);\n  overflow-wrap: anywhere;\n  background: var(--mat);\n}\n.work-credits .kicker {\n  color: var(--muted);\n}\n.work-credits ul {\n  padding: 0;\n  list-style: none;\n  margin: 0;\n}\n.work-credits li,\n.work-credits > h3 {\n  padding-top: clamp(18px, 1.75vw, 32px);\n  margin-top: clamp(18px, 1.75vw, 32px);\n  border-top: 1px solid #cecdc5;\n}\n.work-credits h3 {\n  font-size: clamp(30px, 3vw, 58px);\n  line-height: 1.04;\n  text-wrap: pretty;\n}\n.work-credits p {\n  margin-top: 6px;\n  color: #57564f;\n  font-size: clamp(16px, 1.15vw, 21px);\n}\n.work-credits .out {\n  display: inline-block;\n  margin-top: clamp(18px, 1.75vw, 32px);\n  padding: 10px 0;\n}\n.other-years {\n  margin: 24px 0;\n}\n.other-years h3 {\n  font-size: 27px;\n  margin-bottom: 6px;\n}\n.other-years a {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  min-height: 44px;\n  text-decoration: underline;\n  text-underline-offset: 4px;\n  text-decoration-color: var(--hair);\n}\n.other-years a svg {\n  flex: none;\n}\n.lightart.waiting {\n  position: relative;\n}\n.photo.waiting {\n  cursor: progress;\n}\n.waiting img,\n.waiting .expand {\n  visibility: hidden;\n}\n.loading-label {\n  position: absolute;\n  inset: 0;\n  display: grid;\n  place-items: center;\n  font-size: 16px;\n  pointer-events: none;\n}\n.paper strong {\n  display: -webkit-box;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 3;\n  overflow: hidden;\n  flex-shrink: 1;\n}\n.paper span {\n  flex-shrink: 0;\n}\n.comp .remote .out {\n  margin: 0;\n  padding: 10px 0;\n}\n@media (max-width: 560px) {\n  .compare:not(.cols1) .comp .cmp-img {\n    min-height: 148px;\n  }\n  .compare:not(.cols1) .remote {\n    padding: 42px 4px 6px;\n    gap: 0;\n  }\n  .compare:not(.cols1) .remote .outline,\n  .compare:not(.cols1) .remote .out {\n    min-height: 44px;\n    font-size: 14px;\n    line-height: 1.2;\n    padding: 5px 2px;\n    margin: 0;\n    display: inline-flex;\n    align-items: center;\n    justify-content: center;\n  }\n  .compare:not(.cols1) .remote .out svg {\n    display: none;\n  }\n  .work-credits h3 {\n    font-size: 27px;\n  }\n  .work-credits .out,\n  .other-years a {\n    font-size: 16px;\n  }\n  .artframe .remote.credit-retry {\n    font-size: 14px;\n    gap: 0 6px;\n  }\n  .loading-label {\n    font-size: 14px;\n  }\n}\n\n/* Keep identity above linked media as loading, error and retry states change. */\n@media (max-width: 810px) {\n  .profile.linked-only {\n    display: grid;\n    grid-template-columns: minmax(0, 1fr);\n    gap: 0;\n  }\n  .profile.linked-only .info {\n    display: contents;\n  }\n  .profile.linked-only .info > .kicker,\n  .profile.linked-only .info > h1 {\n    order: -1;\n  }\n  .profile.linked-only .info > h1 {\n    margin: 12px 0 22px;\n  }\n  .linked-only #media {\n    margin-bottom: 10px;\n  }\n}\n\n.work-credits.other-sources h3 a {\n  display: inline;\n  margin: 0;\n  padding: 0;\n  font-weight: 400;\n  text-decoration-thickness: 1px;\n}\n.work-credits.other-sources li p {\n  margin: 0 0 7px;\n}\n\n/* Caption search and reading. Keep the catalogue text beside its own image. */\n.display a {\n  display: inline-flex;\n  align-items: center;\n  min-height: 42px;\n  font-size: 16px;\n  color: var(--muted);\n}\n.display a:hover,\n.suggestions button:hover,\n.views a:hover,\n.passage h3 a:hover {\n  color: var(--ink);\n  text-decoration: underline;\n  text-underline-offset: 5px;\n}\n.suggestions,\n.views {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 0 clamp(18px, 2vw, 38px);\n  font-size: 16px;\n}\n.suggestions {\n  padding: 10px 0;\n  border-bottom: 1px solid var(--hair);\n}\n.suggestions button,\n.views a {\n  display: inline-flex;\n  align-items: center;\n  min-height: 44px;\n  text-decoration: underline;\n  text-underline-offset: 5px;\n  text-decoration-color: #abaaa0;\n}\n.suggestions span,\n.passage small,\n.image-note small {\n  color: var(--muted);\n  font-size: 15px;\n}\n.passage {\n  display: grid;\n  grid-template-columns: minmax(0, 28fr) minmax(0, 52fr) minmax(0, 20fr);\n  gap: var(--space);\n  align-items: start;\n  border-bottom: 1px solid var(--hair);\n  padding: clamp(27px, 2.6vw, 50px) 0;\n}\n.passage h3 {\n  margin: 0 0 7px;\n  font-size: clamp(28px, 2.3vw, 40px);\n}\n.passage h3 a {\n  display: inline-flex;\n  max-width: 100%;\n  align-items: center;\n  gap: 10px;\n}\n.passage h3 svg {\n  width: 19px;\n}\n.passage mark {\n  color: inherit;\n  background: #f5e8b6;\n}\n.caption-back + .pagehead {\n  padding-top: clamp(10px, 2vw, 40px);\n}\n.views {\n  gap: 0 18px;\n  justify-content: end;\n  margin-top: -10px;\n}\n.image-note,\n.passage p {\n  line-height: 1.5;\n  font-size: clamp(17px, 1.22vw, 20px);\n  text-wrap: pretty;\n}\n.passage strong,\n.image-note strong {\n  display: block;\n  margin-bottom: 8px;\n  font-weight: 500;\n  overflow-wrap: anywhere;\n}\n#media:has(.image-note) {\n  position: static;\n  display: flex;\n  flex-direction: column;\n}\n#media .image-note {\n  margin-top: 10px;\n  border-top: 1px solid var(--hair);\n  padding: 16px 0 6px;\n}\n.image-note small {\n  display: block;\n  margin-bottom: 7px;\n}\n#media:has(.credit-retry) .image-note {\n  background: var(--mat);\n  padding: clamp(21px, 3vw, 44px);\n  border: none;\n  order: -1;\n  margin: 0 0 8px;\n}\n#media .image-note summary {\n  padding: 0;\n  min-height: 44px;\n}\n.image-note[open] summary {\n  margin-bottom: 10px;\n}\n.comp .image-note {\n  margin-top: 14px;\n  border-top: 1px solid var(--hair);\n  font-size: 16px;\n}\n.comp .image-note summary {\n  font-size: 15px;\n  line-height: 1.25;\n}\n.comp .image-note[open] {\n  padding-bottom: 16px;\n}\n.lightbar .image-note {\n  max-width: 66ch;\n  font-size: 16px;\n  border-color: #66645f;\n}\n.lightbar .image-note summary {\n  justify-content: start;\n  padding: 0;\n  min-height: 42px;\n  gap: 8px;\n  font-size: 15px;\n}\n.lightbar .image-note summary svg {\n  margin: 0;\n}\n.lightbar:has(.image-note) {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) auto;\n  gap: 4px 12px;\n  align-items: start;\n  max-height: 48dvh;\n  overflow: auto;\n}\n.lightbar:has(.image-note) > div:first-child {\n  display: contents;\n}\n.lightbar:has(.image-note) .arrows {\n  grid-area: 1 / 2 / 3 / 3;\n  margin: 0;\n}\n.lightbar:has(.image-note) h3,\n.lightbar:has(.image-note) > div:first-child > span {\n  grid-column: 1;\n}\n.lightbar .image-note {\n  grid-column: 1 / -1;\n}\n.lightbar .image-note[open] summary {\n  margin-bottom: 0;\n}\n@media (max-width: 810px) {\n  .passage {\n    grid-template-columns: minmax(0, 1fr);\n    gap: 12px;\n    padding: 24px 0 18px;\n  }\n  .views {\n    margin: -4px 0 0;\n    justify-content: start;\n  }\n  .passage h3 {\n    margin-bottom: 3px;\n  }\n}\n@media (max-width: 560px) {\n  .modes .select:has([data-sort]) {\n    font-size: 0;\n    gap: 0;\n  }\n  .modes .select:has([data-sort]) select {\n    font-size: 16px;\n  }\n  .compare:not(.cols1) .image-note summary {\n    gap: 4px;\n    font-size: 14px;\n  }\n  .lightbar:has(.image-note) {\n    padding-top: 12px;\n    gap: 4px;\n  }\n}\n#media:has(.film-list) {\n  position: static;\n}\n.linked-only .artframe:has(.film-list) {\n  height: auto;\n  min-height: 0;\n}\n.artframe .remote.film-list,\n#media > .remote.film-list {\n  display: block;\n  text-align: left;\n  padding: clamp(22px, 3.2vw, 56px);\n}\n.film-list ul {\n  margin: 18px 0 12px;\n  list-style: none;\n  padding: 0;\n}\n.film-list li {\n  padding: 14px 0;\n  border-top: 1px solid var(--hair);\n}\n#media .film-list h3 {\n  font-size: clamp(25px, 2.15vw, 38px);\n}\n\n#media > .remote.film-list {\n  background: transparent;\n  min-height: 0;\n  height: auto;\n  padding: 0;\n}\n#media .film-list .kicker {\n  justify-content: flex-start;\n}\n#media > .film-list ul {\n  margin-top: 0;\n}\n.poster-detail {\n  overflow-wrap: anywhere;\n  line-height: 1.45;\n  padding-block: 12px;\n}\n.poster-detail span {\n  color: var(--muted);\n}\n\n.discovery {\n  margin-top: clamp(56px, 6vw, 106px);\n  border-top: 1px solid var(--hair);\n}\n.discovery-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: baseline;\n  justify-content: space-between;\n  gap: 4px 24px;\n  padding: clamp(24px, 2.5vw, 44px) 0;\n}\n.discovery ul {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 0 var(--space);\n  padding: 0;\n  margin: 0;\n  list-style: none;\n}\n.discovery li {\n  position: relative;\n  display: grid;\n  grid-template-columns: auto minmax(0, 1fr);\n  align-items: center;\n  border-top: 1px solid var(--hair);\n  padding: clamp(17px, 1.7vw, 32px) 0;\n}\n.discovery .tile-art {\n  width: clamp(102px, 12vw, 216px);\n  margin-right: clamp(18px, 2vw, 34px);\n  aspect-ratio: 1.21;\n}\n.discovery .tile-art img {\n  width: 100%;\n  object-fit: contain;\n}\n/* The room's image error handler removes the image. Collapse the whole\n   column in that case, just as for an artist without a recorded artwork. */\n.discovery .tile-art:empty {\n  width: 0;\n  margin: 0;\n}\n.discovery h3 {\n  font-size: clamp(28px, 2.3vw, 42px);\n}\n.discovery a::after {\n  content: \"\";\n  position: absolute;\n  inset: 0;\n}\n.discovery small {\n  display: block;\n  margin-top: 6px;\n}\n.discovery button,\n.discovery-cohort {\n  position: relative;\n  max-width: 100%;\n  font-size: 16px;\n}\n.discovery button {\n  min-height: 44px;\n}\n.discovery button span {\n  text-decoration: underline;\n  text-decoration-color: var(--hair);\n  text-underline-offset: 4px;\n}\n.discovery button svg {\n  width: 17px;\n  height: 17px;\n}\n.discovery a:hover,\n.discovery button:hover {\n  color: var(--muted);\n}\n.discovery button:hover span {\n  text-decoration-color: currentColor;\n}\n@media (max-width: 880px) {\n  .discovery ul {\n    grid-template-columns: minmax(0, 1fr);\n  }\n  .discovery .tile-art {\n    width: clamp(82px, 26vw, 160px);\n    margin-right: 16px;\n    aspect-ratio: 1;\n  }\n  .discovery h3 {\n    font-size: clamp(26px, 5vw, 34px);\n  }\n  .discovery small,\n  .discovery button,\n  .discovery-cohort {\n    font-size: 15px;\n  }\n}\n@media (max-width: 540px) {\n  .discovery-head {\n    display: grid;\n    grid-template-columns: minmax(0, 1fr);\n    justify-items: start;\n    padding-bottom: 16px;\n  }\n}\n\n/* Colour is measured from exhibition photographs, including their setting. */\n.colour-link {\n  display: inline-flex;\n  align-items: center;\n  gap: 9px;\n  min-height: 44px;\n  font-size: 16px;\n  font-weight: 500;\n  white-space: nowrap;\n  color: var(--ink);\n}\n.colour-link svg {\n  width: 18px;\n  height: 18px;\n}\n.colour-link:hover,\n.colour-caption a:hover,\n.colour-light a:hover {\n  text-decoration: underline;\n  text-underline-offset: 4px;\n}\n.colour-mark {\n  display: inline-flex;\n  overflow: hidden;\n}\n.colour-mark i {\n  width: 7px;\n  height: 16px;\n  background: var(--paint);\n}\n.wall-head {\n  flex-wrap: wrap;\n  gap: 4px 20px;\n}\n.wall-head .filters {\n  max-width: 100%;\n}\n.wall-head .colour-link {\n  border-left: 1px solid var(--hair);\n  padding-left: clamp(18px, 2vw, 38px);\n}\n.swatches {\n  display: grid;\n  grid-template-columns: repeat(10, minmax(0, 1fr));\n  gap: 8px;\n}\n.swatches a {\n  display: flex;\n  align-items: center;\n  flex-direction: column;\n  position: relative;\n  gap: 10px;\n  padding-bottom: 10px;\n  border-bottom: 2px solid transparent;\n  font-size: clamp(15px, 1.05vw, 18px);\n}\n.swatches i {\n  display: block;\n  width: 100%;\n  height: clamp(38px, 3.8vw, 72px);\n  background: var(--paint);\n}\n.swatches a:hover {\n  border-color: var(--paint);\n}\n.swatches a[aria-current] {\n  border-color: var(--ink);\n  font-weight: 600;\n}\n.swatches a[aria-current] i:after {\n  content: \"\";\n  display: block;\n  width: 10px;\n  height: 10px;\n  border-radius: 100%;\n  background: var(--bg);\n  box-shadow: 0 0 0 1px #0003;\n  position: relative;\n  margin: auto;\n  top: 50%;\n  transform: translateY(-50%);\n}\n.swatches a:nth-last-child(3)[aria-current] i:after {\n  background: var(--ink);\n}\n.colour-bar,\n.colour-pages,\n.colour-bar > div,\n.colour-seed,\n.colour-light > div:last-child {\n  display: flex;\n  align-items: center;\n  gap: 18px;\n}\n.colour-bar {\n  justify-content: space-between;\n  flex-wrap: wrap;\n  padding: 20px 0;\n  row-gap: 5px;\n}\n.colour-bar h2 {\n  font-size: clamp(30px, 2.65vw, 50px);\n}\n.colour-bar > div:first-child {\n  flex-wrap: wrap;\n  row-gap: 4px;\n}\n.colour-bar .under {\n  font-size: 16px;\n  color: var(--muted);\n  min-height: 42px;\n  display: inline-flex;\n  align-items: center;\n}\n.colour-pages {\n  font-size: 16px;\n  color: var(--muted);\n  font-variant-numeric: tabular-nums;\n}\n.colour-pages .arrows {\n  color: var(--ink);\n}\n.colour-pages button:disabled {\n  opacity: 0.28;\n  cursor: default;\n}\n.colour-pages.bottom {\n  justify-content: flex-end;\n  padding: 30px 0 0;\n}\n.colour-seed {\n  gap: 14px;\n  font-size: clamp(20px, 1.65vw, 26px);\n  font-family: var(--serif);\n  line-height: 1.08;\n}\n.colour-seed img {\n  width: 54px;\n  height: 54px;\n  object-fit: contain;\n}\n.colour-seed:hover {\n  text-decoration: underline;\n  text-underline-offset: 4px;\n}\n#colour-grid {\n  --gutter: clamp(16px, 1.75vw, 32px);\n  display: grid;\n  row-gap: clamp(26px, 3vw, 58px);\n}\n.colour-band {\n  display: flex;\n  column-gap: var(--gutter);\n  align-items: baseline;\n}\n.colour-pair {\n  display: contents;\n}\n.colour-band article {\n  --ratio: var(--aspect);\n  flex: var(--ratio) 1 0;\n  align-self: flex-start;\n}\n.colour-band:has(.colour-pair:only-child) {\n  max-width: 58%;\n}\n.colour-photo {\n  display: block;\n  width: 100%;\n  aspect-ratio: var(--ratio);\n  cursor: zoom-in;\n}\n.colour-photo img {\n  width: 100%;\n  height: 100%;\n  object-fit: contain;\n  object-position: center bottom;\n}\n.colour-photo img[data-near] {\n  visibility: hidden;\n}\n.colour-caption {\n  margin-top: 15px;\n  display: flex;\n  gap: 6px;\n  justify-content: space-between;\n  align-items: start;\n}\n.colour-caption a {\n  display: block;\n  min-width: 0;\n  overflow-wrap: anywhere;\n}\n.colour-caption h3 {\n  font-size: clamp(23px, 1.95vw, 39px);\n  text-wrap: pretty;\n}\n.colour-caption small {\n  display: block;\n  font-size: 15px;\n  margin-top: 7px;\n}\n.colour-caption .save {\n  margin: -7px -9px 0 0;\n  flex: none;\n}\n.colour-light h3 {\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n}\n.colour-light .save {\n  min-width: 44px;\n  min-height: 44px;\n}\n@media (max-width: 900px) {\n  .colour-band {\n    display: grid;\n    gap: 24px;\n  }\n  .colour-pair {\n    display: flex;\n    gap: var(--gutter);\n  }\n  .colour-band:has(.colour-pair:only-child) {\n    max-width: none;\n  }\n  .swatches {\n    grid-template-columns: repeat(5, minmax(0, 1fr));\n    gap: 10px 6px;\n  }\n  .swatches a {\n    gap: 5px;\n    padding-bottom: 5px;\n  }\n  .swatches i {\n    height: 32px;\n  }\n}\n@media (max-width: 560px) {\n  .wall-head .filters {\n    gap: 0 20px;\n  }\n  .wall-head .colour-link {\n    border-left: none;\n    padding: 0;\n    font-size: 15px;\n  }\n  .colour-bar {\n    padding: 16px 0;\n    column-gap: 12px;\n  }\n  .colour-bar h2 {\n    font-size: 27px;\n  }\n  .colour-bar .under,\n  .colour-pages {\n    font-size: 14px;\n  }\n  .colour-bar > div,\n  .colour-pages,\n  .colour-light > div:last-child {\n    gap: 8px;\n  }\n  .colour-bar .arrows {\n    gap: 0;\n  }\n  .colour-pages .arrows button {\n    width: 39px;\n  }\n  .colour-pages .arrows svg {\n    width: 23px;\n  }\n  .colour-bar .colour-pages {\n    margin-left: auto;\n  }\n  .colour-band article {\n    flex: 1;\n    --ratio: 1;\n  }\n  .colour-caption {\n    margin-top: 10px;\n    gap: 4px;\n  }\n  .colour-caption h3 {\n    font-size: clamp(19px, 4.9vw, 25px);\n  }\n  .colour-caption small {\n    font-size: 13px;\n    line-height: 1.3;\n  }\n  .colour-caption .save {\n    width: 34px;\n    height: 38px;\n    margin: -7px -7px 0 0;\n  }\n  .colour-caption .save svg {\n    width: 17px;\n  }\n  .colour-light {\n    flex-wrap: wrap;\n    padding-top: 10px;\n    gap: 0;\n  }\n  .colour-light > div:last-child {\n    margin-left: auto;\n  }\n  .colour-light .arrows {\n    gap: 0;\n  }\n}\n@media (max-width: 360px) {\n  .colour-bar .colour-pages {\n    margin-left: 0;\n  }\n  .colour-bar {\n    justify-content: space-between;\n  }\n  .colour-bar h2 {\n    font-size: 24px;\n  }\n  .colour-bar .under {\n    font-size: 13px;\n  }\n  .colour-pages .arrows button {\n    width: 36px;\n  }\n  .swatches a {\n    font-size: 14px;\n  }\n}\n\n.image-actions {\n  display: flex;\n  align-items: baseline;\n  justify-content: space-between;\n  flex-wrap: wrap;\n  gap: 0 16px;\n}\n.image-actions .colour-link {\n  margin-top: 8px;\n  font-size: 15px;\n}\n.colour-light > div:first-child > a {\n  display: block;\n  margin-bottom: 4px;\n}\n.colour-light > div:first-child h3 {\n  font-size: clamp(24px, 2.1vw, 42px);\n}\n.colour-pair:has(article:only-child) article {\n  max-width: 50%;\n}\n@media (max-width: 560px) {\n  .colour-light > div:first-child {\n    width: 100%;\n  }\n  .colour-light > div:first-child h3 {\n    font-size: 23px;\n  }\n  .colour-caption small {\n    font-size: 12.5px;\n  }\n  .colour-caption .save {\n    margin-right: -6px;\n  }\n  .colour-caption a {\n    min-width: 0;\n  }\n  .colour-pair:has(article:only-child) article {\n    max-width: calc(50% - var(--gutter) / 2);\n  }\n}\n\n.study-feature, .study-links, .study-links a, .study-feature span, .study-intro > a {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n}\n.study-feature {\n  justify-content: space-between;\n  border-top: 1px solid var(--hair);\n  border-bottom: 1px solid var(--hair);\n  padding: 15px 0;\n  margin: 38px 0 -20px;\n}\n.study-feature span:first-child {\n  font: 400 29px/1.1 var(--serif);\n  letter-spacing: -.025em;\n}\n.study-feature:hover span:last-child, .study-link:hover h3, .study-links a:hover, .study-intro > a:hover {\n  text-decoration: underline;\n  text-decoration-thickness: 1px;\n  text-underline-offset: 5px;\n}\n.study-links {\n  flex-wrap: wrap;\n  gap: 0 clamp(18px, 2.25vw, 40px);\n  padding-block: 8px;\n  border-top: 1px solid var(--hair);\n}\n.study-links a {\n  min-height: 44px;\n  color: var(--muted);\n  padding: 4px 0;\n}\n.study-links a[aria-current] {\n  color: var(--ink);\n  font-weight: 500;\n  text-decoration: underline;\n  text-underline-offset: 7px;\n}\n.study-links span { font-variant-numeric: tabular-nums; font-size: .86em; }\n.study-deck { color: var(--muted); max-width: 74ch; margin-bottom: 22px; }\n.study-row {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) 44px;\n  align-items: start;\n  border-bottom: 1px solid var(--hair);\n}\n.study-link {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr) minmax(165px, .7fr);\n  align-items: start;\n  gap: var(--space);\n  padding: 30px var(--space) 30px 0;\n}\n.study-link h3 { margin-bottom: 6px; }\n.study-link p { max-width: 65ch; text-wrap: pretty; }\n.study-link > div:last-child { padding-top: 2px; }\n.study-link > div:last-child span { font-weight: 500; }\n.study-link small, .study-label, .market-entry small { display: block; }\n.study-link small { margin-top: 4px; font-size: 15px; }\n.study-row .save { margin-top: 20px; }\n.study-intro {\n  margin-block: 30px 20px;\n  padding-top: 22px;\n  border-top: 1px solid var(--hair);\n}\n.study-intro > a { display: inline-flex; font-size: 16px; margin-right: 14px; }\n.study-intro > a svg { width: 17px; }\n.study-intro h3 { font-size: clamp(30px,2.4vw,42px); margin: 23px 0 10px; }\n.study-intro p { font: 400 clamp(22px,1.65vw,30px)/1.27 var(--serif); text-wrap: pretty; }\n.study-intro small:last-child { display: block; margin-top: 15px; }\n.cited, .fold p { text-wrap: pretty; }\n.footnote {\n  display: inline-grid;\n  min-width: 26px;\n  min-height: 28px;\n  margin: 1px -1px;\n  place-items: center;\n  font: 500 14px/1 \"Creato Display\", sans-serif;\n  border: 1px solid var(--hair);\n  vertical-align: .15em;\n  font-variant-numeric: tabular-nums;\n}\n.footnote:hover { color: var(--bg); background: var(--ink); }\n.study-label { margin-top: 5px; font-weight: 500; }\n.study-bibliography { display: grid; gap: 12px; padding-bottom: 15px; border-bottom: 1px solid var(--hair); }\n.dimension {\n  display: grid;\n  grid-template-columns: 1fr auto;\n  gap: 3px 12px;\n  padding-top: 11px;\n  border-top: 1px solid var(--hair);\n}\n.dimension p { grid-column: 1/-1; color: var(--muted); font-size: 16px; }\n.dimension b { font-variant-numeric: tabular-nums; font-weight: 500; }\n.dimension small { margin-left: 4px; }\n.track-study { justify-self: start; }\n.track-study:disabled { color: var(--muted); cursor: default; }\n.market-entry { display: grid; gap: 5px; padding: 12px 0; border-top: 1px solid var(--hair); }\n@media (max-width: 900px) {\n  .study-link { grid-template-columns: minmax(0,1fr) minmax(0,1.4fr); gap: 10px 25px; }\n  .study-link > p { grid-area: 1 / 2 / span 2; }\n  .study-link > div:last-child { align-self: end; }\n  .study-links { font-size: 16px; }\n}\n@media (max-width: 640px) {\n  .study-link { display: flex; flex-direction: column; gap: 12px; padding: 23px 0; }\n  .study-link h3 { font-size: 28px; }\n  .study-link p { font-size: 16px; }\n  .study-row .save { margin: 14px 0 0; }\n  .study-feature { margin: 28px 0 -10px; }\n  .study-feature span:first-child { font-size: 26px; }\n  .study-links { gap: 0 15px; }\n  .study-links a { gap: 5px; }\n  .study-deck { font-size: 16px; }\n  .display { flex-wrap: wrap; gap: 0 15px; }\n  .display a { font-size: 16px; }\n}\n\n.reference-bar, .reference-bar button {\n  display: flex;\n  gap: 8px;\n  flex-wrap: wrap;\n  align-items: center;\n  min-height: 42px;\n  font-size: 15px;\n}\n.reference-bar {\n  justify-content: space-between;\n  color: var(--muted);\n  border-top: 1px solid var(--hair);\n}\n.reference-bar button { color: var(--ink); }\n.reference-bar button:hover { text-decoration: underline; text-underline-offset: 4px; }\n.reference-bar svg { width: 17px; }\n\n.brief-tools {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 10px 18px;\n  margin: 2px 0 24px;\n  font-size: 14px;\n}\n.brief-tools .outline { margin: 0; min-height: 44px; }\n");}