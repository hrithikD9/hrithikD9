// Generates assets/top-work.svg from live GitHub data.
// Shows your pinned repos (needs GITHUB_TOKEN), otherwise your most recently pushed repos.
// Usage: GITHUB_TOKEN=... node .github/scripts/top-work.mjs
import { writeFileSync } from "node:fs";

const USER = process.env.GH_USER || "hrithikD9";
const OUT = process.env.OUT || "assets/top-work.svg";
const LIMIT = 5;
const TOKEN = process.env.GITHUB_TOKEN;

const headers = { "User-Agent": "profile-readme-generator", Accept: "application/vnd.github+json" };
if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

async function api(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status} ${await res.text()}`);
  return res.json();
}

async function pinned() {
  if (!TOKEN) return [];
  const query = `query($login:String!){user(login:$login){pinnedItems(first:6,types:REPOSITORY){nodes{
    ... on Repository{name description stargazerCount forkCount pushedAt primaryLanguage{name}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login: USER } }),
  });
  if (!res.ok) return [];
  const json = await res.json();
  return (json.data?.user?.pinnedItems?.nodes || []).map((r) => ({
    name: r.name,
    description: r.description,
    stars: r.stargazerCount,
    language: r.primaryLanguage?.name,
    pushedAt: r.pushedAt,
  }));
}

async function allRepos() {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await api(`/users/${USER}/repos?type=owner&per_page=100&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos;
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const units = [["y", 31536000], ["mo", 2592000], ["w", 604800], ["d", 86400], ["h", 3600], ["m", 60]];
  for (const [u, sec] of units) if (s >= sec) return `${Math.floor(s / sec)}${u} ago`;
  return "just now";
}

const CHAR = { 13: 8.2, 14: 8.6, 15: 9.2, 20: 12.2 }; // approx Courier New bold advance width
const textW = (s, size) => Math.ceil(s.length * CHAR[size]);

function chip(xRight, y, label, fill, ink, size = 14) {
  const w = textW(label, size) + 22;
  const x = xRight - w;
  return {
    w,
    svg: `<rect x="${x + 4}" y="${y + 4}" width="${w}" height="26" fill="#111"/>` +
      `<rect x="${x}" y="${y}" width="${w}" height="26" fill="${fill}" stroke="#111" stroke-width="3"/>` +
      `<text x="${x + w / 2}" y="${y + 18}" text-anchor="middle" font-size="${size}" fill="${ink}">${esc(label)}</text>`,
  };
}

async function main() {
  const [user, repos, pins] = await Promise.all([api(`/users/${USER}`), allRepos(), pinned()]);

  const own = repos.filter((r) => !r.fork && !r.archived && r.name.toLowerCase() !== USER.toLowerCase());
  const totalStars = own.reduce((a, r) => a + r.stargazers_count, 0);
  const langCount = {};
  for (const r of own) if (r.language) langCount[r.language] = (langCount[r.language] || 0) + 1;
  const topLang = Object.entries(langCount).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";

  const usingPins = pins.length > 0;
  const list = (usingPins
    ? pins
    : own
        .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at))
        .map((r) => ({ name: r.name, description: r.description, stars: r.stargazers_count, language: r.language, pushedAt: r.pushed_at }))
  ).slice(0, LIMIT);

  if (!list.length) throw new Error("No repositories found — refusing to overwrite SVG.");

  const PALETTE = ["#FFDE59", "#7BDFF2", "#FF8FAB"];
  const W = 1000, CARD_W = 964, ROW_H = 66, ROW_GAP = 16, ROWS_Y = 186;
  const footerY = ROWS_Y + list.length * (ROW_H + ROW_GAP) + 14;
  const CARD_H = footerY + 26;
  const H = CARD_H + 24;

  const stats = [
    [`${user.public_repos} REPOS`, "#FFDE59"],
    [`★ ${totalStars} STAR${totalStars === 1 ? "" : "S"}`, "#7BDFF2"],
    [`${user.followers} FOLLOWER${user.followers === 1 ? "" : "S"}`, "#FF8FAB"],
    [`TOP: ${topLang.toUpperCase()}`, "#FFFDF5"],
  ];
  let sx = 40;
  const statSvg = stats
    .map(([label, fill]) => {
      const w = textW(label, 14) + 28;
      const out = `<rect x="${sx + 5}" y="117" width="${w}" height="34" fill="#111"/>` +
        `<rect x="${sx}" y="112" width="${w}" height="34" fill="${fill}" stroke="#111" stroke-width="3"/>` +
        `<text x="${sx + w / 2}" y="134" text-anchor="middle" font-size="14" fill="#111">${esc(label)}</text>`;
      sx += w + 16;
      return out;
    })
    .join("\n    ");

  const rows = list
    .map((r, i) => {
      const y = ROWS_Y + i * (ROW_H + ROW_GAP);
      const accent = PALETTE[i % PALETTE.length];
      const lang = chip(924, y + 9, r.language || "Other", "#111", accent, 13);
      const star = chip(924 - lang.w - 12, y + 9, `★ ${r.stars}`, "#FFFDF5", "#111", 13);
      const desc = r.description ? cut(r.description, 62) : "No description yet";
      return `<g class="ln" style="animation-delay:${(0.3 + i * 0.15).toFixed(2)}s">
    <rect x="46" y="${y + 6}" width="898" height="${ROW_H}" fill="#111"/>
    <rect x="40" y="${y}" width="898" height="${ROW_H}" fill="#FFFFFF" stroke="#111" stroke-width="4"/>
    <rect x="40" y="${y}" width="62" height="${ROW_H}" fill="${accent}" stroke="#111" stroke-width="4"/>
    <text x="71" y="${y + 41}" text-anchor="middle" font-size="20" fill="#111">${String(i + 1).padStart(2, "0")}</text>
    <text x="122" y="${y + 29}" font-size="20" fill="#111">${esc(cut(r.name, 40))}</text>
    <text x="122" y="${y + 53}" font-size="14" fill="${r.description ? "#3A3A3A" : "#8A877E"}">${esc(desc)}</text>
    ${star.svg}
    ${lang.svg}
    <text x="924" y="${y + 56}" text-anchor="end" font-size="13" fill="#5A5850">updated ${ago(r.pushedAt)}</text>
  </g>`;
    })
    .join("\n  ");

  const synced = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const cmd = usingPins ? `gh repo list ${USER} --pinned` : `gh repo list ${USER} --sort pushed --limit ${LIMIT}`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>
    .shadow{fill:#111111}
    @media (prefers-color-scheme: dark){ .shadow{fill:#FFFDF5} }
    text{font-family:'Courier New',Courier,monospace;font-weight:700}
    .ln{animation:in .35s ease backwards}
    @keyframes in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
    .blink{animation:bl 1s steps(1) infinite}
    @keyframes bl{50%{opacity:0}}
    .pulse{animation:pu 1.6s ease-in-out infinite}
    @keyframes pu{50%{opacity:.25}}
  </style>

  <rect class="shadow" x="22" y="22" width="${CARD_W}" height="${CARD_H}"/>
  <rect x="10" y="10" width="${CARD_W}" height="${CARD_H}" fill="#FFFDF5" stroke="#111" stroke-width="5"/>

  <rect x="10" y="10" width="${CARD_W}" height="44" fill="#111"/>
  <circle cx="38" cy="32" r="8" fill="#FF8FAB" stroke="#FFFDF5" stroke-width="2"/>
  <circle cx="64" cy="32" r="8" fill="#FFDE59" stroke="#FFFDF5" stroke-width="2"/>
  <circle cx="90" cy="32" r="8" fill="#7BDFF2" stroke="#FFFDF5" stroke-width="2"/>
  <text x="492" y="38" text-anchor="middle" font-size="16" fill="#FFFDF5">${esc(USER.toLowerCase())}@github: ~/top-work</text>
  <rect x="868" y="20" width="88" height="24" fill="#FF8FAB" stroke="#FFFDF5" stroke-width="2"/>
  <circle class="pulse" cx="884" cy="32" r="5" fill="#111"/>
  <text x="920" y="37" text-anchor="middle" font-size="13" fill="#111">LIVE</text>

  <text x="40" y="92" font-size="17" fill="#111"><tspan fill="#E0457B">➜</tspan> <tspan fill="#1A8FA8">~</tspan> ${esc(cmd)}</text>

  <g class="ln" style="animation-delay:.15s">
    ${statSvg}
  </g>

  ${rows}

  <text x="40" y="${footerY}" font-size="13" fill="#5A5850">synced ${synced} · auto-refreshes every 12h</text>
  <text x="924" y="${footerY}" text-anchor="end" font-size="17" fill="#111">➜ <tspan class="blink">█</tspan></text>
</svg>
`;

  writeFileSync(OUT, svg);
  console.log(`Wrote ${OUT} (${list.length} repos, ${usingPins ? "pinned" : "recent"})`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
