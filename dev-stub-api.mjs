import http from "node:http";
const cats = [
  "conflict",
  "politics",
  "climate",
  "health",
  "economy",
  "diplomacy",
  "disaster",
  "science",
  "general",
];
const sevs = ["low", "medium", "high", "critical"];
const places = [
  "Geneva",
  "Lagos",
  "Jakarta",
  "Reykjavik",
  "Santiago",
  "Mumbai",
  "Cairo",
  "Oslo",
  "Manila",
  "Lima",
  "Seoul",
  "Accra",
  "Quito",
  "Tbilisi",
  "Perth",
];
const titles = [
  "Grid instability recorded",
  "Trade corridor renegotiated",
  "Aquifer depletion flagged",
  "Vaccination drive concludes",
  "Currency band widened",
  "Border protocol signed",
  "Seismic swarm detected",
  "Orbital debris event",
  "Census anomaly reported",
];
const ev = [];
for (let i = 0; i < 60; i++) {
  const d = new Date(Date.UTC(2026, 0, 1) + i * 5 * 86400000);
  ev.push({
    id: `e${i}`,
    date: d.toISOString().slice(0, 10),
    title: `${titles[i % titles.length]} ${1000 + i}`,
    location: places[i % places.length],
    severity: sevs[i % sevs.length],
    category: cats[i % cats.length],
  });
}
const stats = {
  totals: { events: ev.length },
  dailyActivity: ev.map((e) => ({ date: e.date, count: 1 })),
};
http
  .createServer((req, res) => {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("content-type", "application/json");
    if (req.url.startsWith("/api/events")) return res.end(JSON.stringify(ev));
    if (req.url.startsWith("/api/stats")) return res.end(JSON.stringify(stats));
    res.statusCode = 404;
    res.end("{}");
  })
  .listen(3001, () => console.log("stub on 3001"));
