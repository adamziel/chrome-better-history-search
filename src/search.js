(function attachSearch(global) {
  const MAX_SCORE = 1000000;

  function normalizeText(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseQuery(input) {
    const tokens = String(input || "")
      .match(/"[^"]+"|\S+/g) || [];
    const include = [];
    const exclude = [];
    let sort = "best";
    let direction = "";
    let limit = 0;

    const sortAliases = {
      best: "best",
      relevance: "best",
      score: "best",
      date: "date",
      recent: "date",
      recency: "date",
      newest: "date",
      visits: "visits",
      visit: "visits",
      frequency: "visits",
      freq: "visits",
      alpha: "alpha",
      alphabetic: "alpha",
      alphabetical: "alpha",
      az: "alpha",
      title: "alpha",
      name: "alpha"
    };

    const directionAliases = {
      asc: "asc",
      ascending: "asc",
      old: "asc",
      oldest: "asc",
      desc: "desc",
      descending: "desc",
      new: "desc",
      newest: "desc"
    };

    function applyDirective(token) {
      const directive = token.match(/^(@|sort:|s:|order:|dir:|limit:|l:)(.+)$/);
      if (!directive) return false;
      const prefix = directive[1];
      const value = directive[2];

      if (prefix === "limit:" || prefix === "l:") {
        const parsedLimit = Number.parseInt(value, 10);
        if (Number.isFinite(parsedLimit) && parsedLimit > 0) {
          limit = Math.min(500, parsedLimit);
        }
        return true;
      }

      if (prefix === "order:" || prefix === "dir:") {
        direction = directionAliases[value] || direction;
        return true;
      }

      if (value === "oldest") {
        sort = "date";
        direction = "asc";
        return true;
      }

      sort = sortAliases[value] || sort;
      return true;
    }

    for (const rawToken of tokens) {
      const isNegative = rawToken.startsWith("-") && rawToken.length > 1;
      let token = isNegative ? rawToken.slice(1) : rawToken;
      token = token.replace(/^"|"$/g, "").trim();
      if (!token) continue;
      const normalized = normalizeText(token);
      if (!isNegative && applyDirective(normalized)) continue;
      (isNegative ? exclude : include).push(normalized);
    }

    return { include, exclude, sort, direction, limit };
  }

  function fuzzyDistance(term, haystack) {
    if (!term) return 0;
    if (!haystack) return MAX_SCORE;
    const exactIndex = haystack.indexOf(term);
    if (exactIndex >= 0) return exactIndex;

    let termIndex = 0;
    let firstIndex = -1;
    let lastIndex = -1;
    let gaps = 0;

    for (let haystackIndex = 0; haystackIndex < haystack.length && termIndex < term.length; haystackIndex += 1) {
      if (haystack[haystackIndex] !== term[termIndex]) continue;
      if (firstIndex === -1) firstIndex = haystackIndex;
      if (lastIndex !== -1) gaps += haystackIndex - lastIndex - 1;
      lastIndex = haystackIndex;
      termIndex += 1;
    }

    if (termIndex !== term.length) return MAX_SCORE;
    return 200 + firstIndex + gaps * 4 + (lastIndex - firstIndex - term.length) * 2;
  }

  function scoreRecord(record, parsedQuery) {
    const title = normalizeText(record.title);
    const url = normalizeText(record.url);
    const domain = normalizeText(record.domain);
    const metadata = normalizeText(record.metadata_text);
    const haystack = `${title} ${domain} ${url} ${metadata}`;

    for (const term of parsedQuery.exclude) {
      if (haystack.includes(term)) return null;
    }

    let score = 0;
    for (const term of parsedQuery.include) {
      const titleDistance = fuzzyDistance(term, title);
      const domainDistance = fuzzyDistance(term, domain);
      const urlDistance = fuzzyDistance(term, url);
      const metadataDistance = fuzzyDistance(term, metadata);
      const bestDistance = Math.min(titleDistance, domainDistance + 15, urlDistance + 30, metadataDistance + 80);
      if (bestDistance >= MAX_SCORE) return null;
      score += bestDistance;
    }

    const lastVisit = Number(record.last_visit_time || 0);
    const visitCount = Number(record.visit_count || 0);
    const typedCount = Number(record.typed_count || 0);
    const recencyBoost = lastVisit > 0 ? Math.min(250, (Date.now() - lastVisit) / 86400000) : 250;
    const frequencyBoost = Math.min(80, visitCount * 3 + typedCount * 8);

    return score + recencyBoost - frequencyBoost;
  }

  function titleForSort(record) {
    return normalizeText(record.title || record.domain || record.url);
  }

  function compareText(a, b) {
    return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  }

  function defaultDirection(sort) {
    return sort === "alpha" ? "asc" : "desc";
  }

  function compareRanked(a, b, parsedQuery) {
    const sort = parsedQuery.sort || "best";
    const direction = parsedQuery.direction || defaultDirection(sort);
    const multiplier = direction === "asc" ? 1 : -1;

    if (sort === "date") {
      const dateDiff = (Number(a.record.last_visit_time || 0) - Number(b.record.last_visit_time || 0)) * multiplier;
      if (dateDiff) return dateDiff;
      return a.score - b.score;
    }

    if (sort === "visits") {
      const visitDiff = (Number(a.record.visit_count || 0) - Number(b.record.visit_count || 0)) * multiplier;
      if (visitDiff) return visitDiff;
      const typedDiff = (Number(a.record.typed_count || 0) - Number(b.record.typed_count || 0)) * multiplier;
      if (typedDiff) return typedDiff;
      return Number(b.record.last_visit_time || 0) - Number(a.record.last_visit_time || 0);
    }

    if (sort === "alpha") {
      const titleDiff = compareText(titleForSort(a.record), titleForSort(b.record)) * (direction === "desc" ? -1 : 1);
      if (titleDiff) return titleDiff;
      return Number(b.record.last_visit_time || 0) - Number(a.record.last_visit_time || 0);
    }

    if (a.score !== b.score) return a.score - b.score;
    return Number(b.record.last_visit_time || 0) - Number(a.record.last_visit_time || 0);
  }

  function rankRecords(records, query, options = {}) {
    const requestedLimit = typeof options === "number" ? options : options.limit;
    const parsed = parseQuery(query);
    const limit = Math.min(500, Math.max(1, Number(requestedLimit || parsed.limit || 20)));
    if (typeof options === "object" && options.sort) parsed.sort = options.sort;
    if (typeof options === "object" && options.direction) parsed.direction = options.direction;
    const ranked = [];
    const emptyPositiveQuery = parsed.include.length === 0;

    for (const record of records) {
      if (emptyPositiveQuery) {
        const haystack = normalizeText(`${record.title} ${record.url} ${record.domain} ${record.metadata_text}`);
        if (parsed.exclude.some((term) => haystack.includes(term))) continue;
        ranked.push({
          record,
          score: -(Number(record.last_visit_time || 0) / 1000000000) - Number(record.visit_count || 0)
        });
        continue;
      }

      const score = scoreRecord(record, parsed);
      if (score === null) continue;
      ranked.push({ record, score });
    }

    ranked.sort((a, b) => compareRanked(a, b, parsed));
    return ranked.slice(0, limit).map((entry) => entry.record);
  }

  const api = { normalizeText, parseQuery, fuzzyDistance, scoreRecord, rankRecords };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    global.BetterHistorySearch = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
