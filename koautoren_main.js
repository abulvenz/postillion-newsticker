import m from "mithril";
import tagl from "tagl-mithril";

import { tickers } from "./tickers";

const {
  header,
  h3,
  div,
  a,
  input,
  small,
  p,
  span,
  hr,
  img,
  button,
  datalist,
  option,
  label,
} = tagl(m);

const norm = (name) => name.replaceAll("&nbsp;", "").trim();

/* ------------------------------------------------------------------ */
/* Graph aufbauen: Autor -> Ko-Autor -> gemeinsame Ticker              */
/* ------------------------------------------------------------------ */

const tickerCount = {};
const adj = {};

const seen = new Set();
tickers.forEach((ticker) => {
  const key = ticker.content.trim();
  if (seen.has(key)) return;
  seen.add(key);
  const creators = [
    ...new Set((ticker.creators || []).map(norm).filter(Boolean)),
  ];
  creators.forEach((c) => {
    tickerCount[c] = (tickerCount[c] || 0) + 1;
    adj[c] = adj[c] || {};
  });
  creators.forEach((x) =>
    creators.forEach((y) => {
      if (x === y) return;
      (adj[x][y] = adj[x][y] || []).push(ticker);
    })
  );
});

const authors = Object.keys(tickerCount).sort(
  (x, y) => tickerCount[y] - tickerCount[x] || x.localeCompare(y)
);
const HUB = "ssi";
const hub = tickerCount[HUB] ? HUB : authors[0];

/** Breitensuche ab `start`: Abstand und Vorgänger für jeden erreichbaren Autor. */
const bfs = (start) => {
  const dist = { [start]: 0 };
  const prev = {};
  let frontier = [start];
  while (frontier.length) {
    const next = [];
    frontier.forEach((x) =>
      Object.keys(adj[x]).forEach((y) => {
        if (y in dist) return;
        dist[y] = dist[x] + 1;
        prev[y] = x;
        next.push(y);
      })
    );
    frontier = next;
  }
  return { dist, prev };
};

const hubDist = bfs(hub).dist;

/** Kürzeste Kette von `from` nach `to` als Liste [{author, via}] oder null. */
const chain = (from, to) => {
  if (!adj[from] || !adj[to]) return null;
  const { prev, dist } = bfs(from);
  if (!(to in dist)) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  return path.map((author, i) => ({
    author,
    via: i > 0 ? adj[path[i - 1]][author] : null,
  }));
};

const coAuthors = (author) =>
  Object.keys(adj[author] || {}).sort(
    (x, y) =>
      adj[author][y].length - adj[author][x].length || x.localeCompare(y)
  );

const topPairs = authors
  .flatMap((x) =>
    Object.keys(adj[x])
      .filter((y) => x < y)
      .map((y) => ({ x, y, n: adj[x][y].length }))
  )
  .sort((u, v) => v.n - u.n)
  .slice(0, 15);

const mostConnected = authors
  .filter((x) => Object.keys(adj[x]).length > 0)
  .sort((x, y) => Object.keys(adj[y]).length - Object.keys(adj[x]).length)
  .slice(0, 15);

const loners = authors.filter((x) => Object.keys(adj[x]).length === 0).length;

/* ------------------------------------------------------------------ */
/* Zustand + URL                                                       */
/* ------------------------------------------------------------------ */

const params = m.parseQueryString(window.location.search);
let from = params.von && tickerCount[params.von] ? params.von : "";
let to = params.nach && tickerCount[params.nach] ? params.nach : hub;

const writeUrl = () => {
  const q = m.buildQueryString({ von: from, nach: to });
  window.history.replaceState(null, "", window.location.pathname + "?" + q);
};

const pick = (setter) => (name) => {
  setter(name);
  writeUrl();
  window.scrollTo({ top: 0, behavior: "smooth" });
};
const setFrom = pick((n) => (from = n));
const setTo = pick((n) => (to = n));

const searchLink = (names, text) =>
  a({ href: "index.html?" + m.buildQueryString({ byAuthor: names }) }, text);

const authorLink = (name) =>
  a.author(
    { onclick: () => setFrom(name), title: tickerCount[name] + " Ticker" },
    name
  );

const tickerLine = (ticker) =>
  div.ticker(
    "+++ ",
    m.trust(ticker.content),
    " +++ ",
    small((ticker.creators || []).map(norm).join("/")),
    a({ href: ticker.url }, " #" + (ticker.num || "?"))
  );

/* ------------------------------------------------------------------ */
/* Ansicht                                                             */
/* ------------------------------------------------------------------ */

const authorInput = (value, onchange, placeholder) =>
  input({
    list: "authors",
    value,
    placeholder,
    onchange: (e) => {
      const v = norm(e.target.value);
      if (!v || tickerCount[v]) onchange(v);
    },
  });

const chainView = () => {
  if (!from || !to) return null;
  if (from === to) return p("Das ist dieselbe Person. Abstand 0, sehr innig.");
  const path = chain(from, to);
  if (!path)
    return p(
      from,
      " und ",
      to,
      " sind über gemeinsame Ticker nicht verbunden.",
      Object.keys(adj[from] || {}).length === 0
        ? " " + from + " hat noch nie mit jemandem zusammen getickert."
        : ""
    );
  return [
    p.big("Abstand: ", span.dist(path.length - 1)),
    path.map(({ author, via }) => [
      via
        ? div.via(
            small(
              via.length === 1
                ? "gemeinsam:"
                : via.length + " gemeinsame Ticker, z. B.:"
            ),
            tickerLine(via[0])
          )
        : null,
      div.node(
        authorLink(author),
        small(" (" + tickerCount[author] + " Ticker)")
      ),
    ]),
  ];
};

const profileView = () => {
  if (!from) return null;
  const co = coAuthors(from);
  return [
    hr(),
    h3(from),
    p(
      tickerCount[from] + " Ticker, " + co.length + " Ko-Autor*innen. ",
      hubDist[from] !== undefined
        ? from === hub
          ? "Ist selbst der Mittelpunkt."
          : hub + "-Zahl: " + hubDist[from] + "."
        : hub + "-Zahl: ∞.",
      " ",
      searchLink([from], "Alle Ticker ansehen")
    ),
    co.length
      ? div.coList(
          co.map((c) =>
            span.co(
              authorLink(c),
              " ",
              searchLink([from, c], "×" + adj[from][c].length)
            )
          )
        )
      : null,
  ];
};

const statsView = () => {
  const hist = {};
  Object.values(hubDist).forEach((d) => (hist[d] = (hist[d] || 0) + 1));
  return [
    hr(),
    h3("Rundumblick"),
    p(
      authors.length +
        " Autor*innen, davon " +
        loners +
        " immer allein unterwegs. ",
      "Von ",
      authorLink(hub),
      " (" +
        tickerCount[hub] +
        " Ticker) aus erreichbar: " +
        Object.keys(hist)
          .filter((d) => d > 0)
          .sort((x, y) => x - y)
          .map(
            (d) => hist[d] + " in " + d + (d == 1 ? " Schritt" : " Schritten")
          )
          .join(", ") +
        "."
    ),
    div.row(
      div["col-sm-12 col-md-6"](
        p(small("Eingespielteste Duos")),
        topPairs.map(({ x, y, n }) =>
          div.rank(
            span(authorLink(x), " & ", authorLink(y)),
            searchLink([x, y], n + " Ticker")
          )
        )
      ),
      div["col-sm-12 col-md-6"](
        p(small("Die meisten Ko-Autor*innen")),
        mostConnected.map((x) =>
          div.rank(authorLink(x), span(Object.keys(adj[x]).length))
        )
      )
    ),
  ];
};

m.mount(document.body, {
  view: () => [
    header(
      a.logo(
        { href: "index.html" },
        img.logoIcon({
          src: new URL("logo.svg", import.meta.url),
          alt: "Postillon Logo",
        }),
        span.logo("Wer kennt wen?")
      )
    ),
    div.outerContainer(
      p(
        small(
          "Zwei Autor*innen sind verbunden, wenn sie einen Ticker gemeinsam geschrieben haben. ",
          "Gezählt wie die ",
          a(
            { href: "https://de.wikipedia.org/wiki/Erd%C5%91s-Zahl" },
            "Erdős-Zahl"
          ),
          ". ",
          a({ href: "index.html" }, "Zurück zur Suche")
        )
      ),
      datalist(
        { id: "authors" },
        authors.map((x) => option({ value: x }))
      ),
      div.row(
        div["col-sm-12 col-md-5"](
          label("Von"),
          authorInput(from, setFrom, "Autor*in")
        ),
        div["col-sm-12 col-md-5"](label("Nach"), authorInput(to, setTo, hub)),
        div["col-sm-12 col-md-2"](
          button.small(
            {
              onclick: () => {
                [from, to] = [to, from];
                writeUrl();
              },
            },
            "⇅ tauschen"
          )
        )
      ),
      chainView(),
      profileView(),
      statsView()
    ),
  ],
});
