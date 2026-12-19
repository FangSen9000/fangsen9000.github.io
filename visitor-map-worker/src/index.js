const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };
const SOCIAL_FALLBACKS = {
    github: { followers: 65, exact: false, display: '65 (public snapshot)', source: 'public-api-fallback' },
    huggingface: { followers: 1, exact: false, display: '1 (public snapshot)', source: 'public-api-fallback' },
    x: { followers: 107, exact: false, display: '107 (public snapshot)', source: 'public-api-fallback' },
    threads: { followers: 2, exact: false, display: '2 (public snapshot)', source: 'public-profile-fallback' },
    xiaohongshu: { followers: 68, exact: false, display: '68 (public snapshot)', source: 'public-profile-fallback' },
    linkedin: { followers: 129, exact: false, display: '129 (public snapshot)', source: 'public-search-fallback' },
    zhihu: { followers: 0, exact: false, display: '0 (initial snapshot)', source: 'official-api-fallback' }
};

function allowedOrigins(env) {
    return (env.ALLOWED_ORIGINS || '')
        .split(',')
        .map(value => value.trim())
        .filter(Boolean);
}

function isAllowedOrigin(origin, env) {
    if (allowedOrigins(env).includes(origin)) return true;
    try {
        const url = new URL(origin);
        return url.protocol === 'http:' &&
            (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    } catch (_) {
        return false;
    }
}

function corsHeaders(request, env) {
    const origin = request.headers.get('Origin') || '';
    const origins = allowedOrigins(env);
    return {
        'Access-Control-Allow-Origin': isAllowedOrigin(origin, env) ? origin : origins[0] || 'null',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
    };
}

function json(request, env, value, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(value), {
        status,
        headers: { ...JSON_HEADERS, ...corsHeaders(request, env), ...extraHeaders }
    });
}

function isAllowedWriteOrigin(request, env) {
    const origin = request.headers.get('Origin');
    return Boolean(origin && isAllowedOrigin(origin, env));
}

async function sha256(value) {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)]
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');
}

function roundedCoordinate(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.round(number * 2) / 2;
}

function safeText(value, maxLength) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function parseCompactCount(value) {
    const text = String(value || '').replace(/,/g, '').trim();
    const match = text.match(/([\d.]+)\s*([KMB])?/i);
    if (!match) return null;
    const multipliers = { K: 1e3, M: 1e6, B: 1e9 };
    const number = Number(match[1]) * (multipliers[(match[2] || '').toUpperCase()] || 1);
    return Number.isFinite(number) ? Math.floor(number) : null;
}

async function fetchText(url) {
    const response = await fetch(url, {
        headers: { 'User-Agent': 'Sen-Fang-homepage-social-counter/1.0' },
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.text();
}

async function fetchJson(url) {
    const response = await fetch(url, {
        headers: { 'User-Agent': 'Sen-Fang-homepage-social-counter/1.0' },
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.json();
}

function findLinkedInFollowers(searchHtml) {
    const resultBlocks = [
        ...(searchHtml.match(/<item\b[\s\S]*?<\/item>/gi) || []),
        ...(searchHtml.match(/<div[^>]+class="[^"]*\bresult(?:__body|s_links_deep)?\b[^"]*"[\s\S]*?<\/div>\s*<\/div>/gi) || [])
    ];
    for (const block of resultBlocks) {
        const text = block
            .replace(/&quot;/gi, '"')
            .replace(/&#x27;|&#39;/gi, "'")
            .replace(/&amp;/gi, '&')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ');
        if (!/linkedin\.com\/in\/fangsen(?:\b|\/)/i.test(text) || !/\bSen Fang\b/i.test(text)) continue;
        const match = text.match(/([\d,.]+\s*[KMB]?)\+?\s+followers\b/i);
        const followers = parseCompactCount(match?.[1]);
        if (followers !== null) return { followers, display: match[0].replace(/\s+followers$/i, '') };
    }
    return null;
}

async function searchLinkedInFollowers() {
    const query = encodeURIComponent('site:linkedin.com/in/fangsen "Sen Fang" followers');
    const searches = [
        `https://www.bing.com/search?format=rss&q=${query}`,
        `https://html.duckduckgo.com/html/?q=${query}`
    ];
    const results = await Promise.allSettled(searches.map(fetchText));
    for (const result of results) {
        if (result.status !== 'fulfilled') continue;
        const match = findLinkedInFollowers(result.value);
        if (match) {
            return {
                followers: match.followers,
                exact: false,
                display: `${match.display} (public search snapshot)`,
                source: 'linkedin-public-search'
            };
        }
    }
    throw new Error('LinkedIn follower count was not found in public search results');
}

async function fetchZhihuFollowers(env) {
    if (!env.ZHIHU_ACCESS_SECRET) throw new Error('ZHIHU_ACCESS_SECRET is not configured');
    const response = await fetch('https://developer.zhihu.com/api/v1/user/creator_account_stats?ContentType=all', {
        headers: {
            'Authorization': `Bearer ${env.ZHIHU_ACCESS_SECRET}`,
            'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
            'Content-Type': 'application/json',
            'User-Agent': 'Sen-Fang-homepage-social-counter/1.0'
        },
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`Zhihu creator stats: HTTP ${response.status}`);
    const payload = await response.json();
    if (Number(payload.Code) !== 0) throw new Error(`Zhihu creator stats: ${payload.Message || 'API error'}`);
    const followers = Number(payload.Data?.Followers?.Total ?? payload.Data?.CreationCounts?.Follower);
    if (!Number.isFinite(followers) || followers < 0) throw new Error('Zhihu follower count was not found');
    return { followers, exact: true, source: 'zhihu-official-api' };
}

async function collectSocialStats(env) {
    const tasks = {
        github: async () => {
            const data = await fetchJson('https://api.github.com/users/FangSen9000');
            return { followers: Number(data.followers), exact: true, source: 'github-api' };
        },
        huggingface: async () => {
            const data = await fetchJson('https://huggingface.co/api/users/FangSen9000/overview');
            return { followers: Number(data.numFollowers), exact: true, source: 'huggingface-api' };
        },
        x: async () => {
            const data = await fetchJson('https://api.fxtwitter.com/SenFang01');
            return { followers: Number(data.user?.followers), exact: true, source: 'fxtwitter-api' };
        },
        threads: async () => {
            const html = await fetchText('https://www.threads.com/@senfang01');
            const match = html.match(/content="([\d,.]+\s*[KMB]?)\s+Followers\b/i);
            const followers = parseCompactCount(match?.[1]);
            if (followers === null) throw new Error('Threads follower count was not found');
            return { followers, exact: !/[KMB]/i.test(match[1]), display: match[1], source: 'threads-public-profile' };
        },
        xiaohongshu: async () => {
            const html = await fetchText('https://www.xiaohongshu.com/user/profile/671ed236000000000d026aad');
            const match = html.match(/(?:"|\\")type(?:"|\\")\s*:\s*(?:"|\\")fans(?:"|\\")[\s\S]{0,240}?(?:"|\\")count(?:"|\\")\s*:\s*(?:"|\\")([^"\\]+)(?:"|\\")/i);
            const followers = parseCompactCount(match?.[1]);
            if (followers === null) throw new Error('Xiaohongshu follower count was not found');
            const exact = !/[+KMB]/i.test(match[1]);
            return { followers, exact, display: match[1], source: 'xiaohongshu-public-profile' };
        },
        linkedin: searchLinkedInFollowers,
        zhihu: () => fetchZhihuFollowers(env)
    };

    const settled = await Promise.all(Object.entries(tasks).map(async ([platform, task]) => {
        try {
            const result = await task();
            if (!Number.isFinite(result.followers) || result.followers < 0) throw new Error('Invalid follower count');
            return [platform, result];
        } catch (error) {
            console.warn(`Social stats refresh failed for ${platform}: ${error instanceof Error ? error.message : String(error)}`);
            return [platform, SOCIAL_FALLBACKS[platform] || { error: String(error) }];
        }
    }));
    return Object.fromEntries(settled.filter(([, value]) => Number.isFinite(value.followers)));
}

async function refreshSocialStats(env) {
    const platforms = await collectSocialStats(env);
    const updatedAt = new Date().toISOString();
    const statements = Object.entries(platforms).map(([platform, value]) => {
        const conflictAction = value.source.endsWith('-fallback') ? 'NOTHING' : `UPDATE SET
            followers = excluded.followers,
            exact = excluded.exact,
            display = excluded.display,
            source = excluded.source,
            updated_at = excluded.updated_at`;
        return env.DB.prepare(`
        INSERT INTO social_stats (platform, followers, exact, display, source, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(platform) DO ${conflictAction}
    `).bind(platform, value.followers, value.exact ? 1 : 0, value.display || String(value.followers), value.source, updatedAt);
    });
    if (statements.length) await env.DB.batch(statements);
    return getSocialStats(env);
}

async function getSocialStats(env) {
    const result = await env.DB.prepare(`
        SELECT platform, followers, exact, display, source, updated_at
        FROM social_stats
        ORDER BY platform
    `).all();
    const platforms = Object.fromEntries(result.results.map(row => [row.platform, {
        followers: Number(row.followers),
        exact: Boolean(row.exact),
        display: row.display,
        source: row.source
    }]));
    const values = Object.values(platforms);
    return {
        total: values.reduce((sum, item) => sum + item.followers, 0),
        exact: values.length === 7 && values.every(item => item.exact),
        platforms,
        updatedAt: result.results.reduce((latest, row) => row.updated_at > latest ? row.updated_at : latest, '')
    };
}

async function socialStats(request, env) {
    return json(request, env, await getSocialStats(env), 200, { 'Cache-Control': 'public, max-age=3600' });
}

async function isAuthorizedHomepageDeployment(request) {
    const authorization = request.headers.get('Authorization') || '';
    if (!authorization.startsWith('Bearer ')) return false;
    const response = await fetch('https://api.github.com/installation/repositories?per_page=100', {
        headers: {
            'Authorization': authorization,
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'Sen-Fang-homepage-social-counter/1.0'
        },
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return false;
    const payload = await response.json();
    return Array.isArray(payload.repositories)
        && payload.repositories.some(repository => repository.full_name === 'FangSen9000/fangsen9000.github.io');
}

async function refreshSocialStatsFromDeployment(request, env) {
    if (!await isAuthorizedHomepageDeployment(request)) {
        return json(request, env, { error: 'Unauthorized' }, 401, { 'Cache-Control': 'no-store' });
    }
    const stats = await refreshSocialStats(env);
    return json(request, env, stats, 200, { 'Cache-Control': 'no-store' });
}

function isLikelyBot(request) {
    const agent = request.headers.get('User-Agent') || '';
    return /bot|crawler|spider|preview|headless|lighthouse|pagespeed/i.test(agent);
}

async function getStats(env) {
    const [totals, locations, recentVisits] = await env.DB.batch([
        env.DB.prepare(`
            SELECT
                COALESCE(SUM(visits), 0) AS total_visits,
                COUNT(DISTINCT CASE WHEN country_code != '' THEN country_code END) AS total_countries
            FROM locations
        `),
        env.DB.prepare(`
            SELECT country_code, region, city, latitude, longitude, visits, last_seen
            FROM locations
            ORDER BY last_seen DESC
            LIMIT 1000
        `),
        env.DB.prepare(`
            SELECT country_code, region, city, latitude, longitude, visits, visited_at,
                   CASE
                       WHEN visitor_hash LIKE 'legacy:%' THEN 'day'
                       ELSE 'time'
                   END AS visit_precision
            FROM recent_visits
            WHERE visited_at >= datetime('now', '-30 days')
            ORDER BY visited_at DESC, id DESC
            LIMIT 1000
        `)
    ]);
    const total = totals.results[0] || {};
    return {
        totalVisits: Number(total.total_visits || 0),
        totalCountries: Number(total.total_countries || 0),
        locations: locations.results.map(row => ({
            countryCode: row.country_code,
            region: row.region,
            city: row.city,
            latitude: Number(row.latitude),
            longitude: Number(row.longitude),
            visits: Number(row.visits),
            lastSeen: row.last_seen
        })),
        recentVisits: recentVisits.results.map(row => ({
            countryCode: row.country_code,
            region: row.region,
            city: row.city,
            latitude: Number(row.latitude),
            longitude: Number(row.longitude),
            visits: Number(row.visits || 1),
            visitedAt: row.visited_at,
            visitPrecision: row.visit_precision
        }))
    };
}

async function recordVisit(request, env) {
    if (!isAllowedWriteOrigin(request, env)) {
        return json(request, env, { error: 'Origin is not allowed' }, 403);
    }
    if (!env.HASH_SALT) {
        return json(request, env, { error: 'Worker secret HASH_SALT is not configured' }, 503);
    }
    if (isLikelyBot(request)) {
        return json(request, env, await getStats(env));
    }

    let body;
    try {
        body = await request.json();
    } catch (_) {
        return json(request, env, { error: 'Invalid JSON' }, 400);
    }
    const anonymousId = safeText(body.visitorId, 100);
    if (anonymousId.length < 16) {
        return json(request, env, { error: 'Invalid anonymous visitor ID' }, 400);
    }

    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const timestamp = now.toISOString();
    const excludeFromRecent = body.excludeFromRecent === true;
    const stableVisitorHash = await sha256(`${env.HASH_SALT}:visitor:${anonymousId}`);
    const visitorHash = await sha256(`${env.HASH_SALT}:${day}:${anonymousId}`);
    const inserted = await env.DB.prepare(`
        INSERT OR IGNORE INTO visitor_days (day, visitor_hash, created_at)
        VALUES (?, ?, ?)
    `).bind(day, visitorHash, timestamp).run();

    if (Number(inserted.meta?.changes || 0) > 0) {
        const cf = request.cf || {};
        const countryCode = safeText(cf.country, 2);
        const region = safeText(cf.region, 80);
        const city = safeText(cf.city, 80);
        const latitude = roundedCoordinate(cf.latitude);
        const longitude = roundedCoordinate(cf.longitude);
        const locationKey = await sha256(`${countryCode}|${region}|${city}|${latitude}|${longitude}`);

        const statements = [
            env.DB.prepare(`
                INSERT INTO locations (
                    location_key, country_code, region, city, latitude, longitude,
                    visits, first_seen, last_seen
                ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
                ON CONFLICT(location_key) DO UPDATE SET
                    visits = visits + 1,
                    last_seen = excluded.last_seen
            `).bind(locationKey, countryCode, region, city, latitude, longitude, timestamp, timestamp),
            env.DB.prepare(`
                INSERT INTO daily_locations (day, location_key, visits)
                VALUES (?, ?, 1)
                ON CONFLICT(day, location_key) DO UPDATE SET visits = visits + 1
            `).bind(day, locationKey)
        ];
        if (!excludeFromRecent) {
            statements.push(env.DB.prepare(`
                INSERT INTO recent_visits (
                    visited_at, visitor_hash, location_key, country_code, region, city,
                    latitude, longitude, visits
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
            `).bind(timestamp, stableVisitorHash, locationKey, countryCode, region, city, latitude, longitude));
        }
        await env.DB.batch(statements);
    }

    if (excludeFromRecent) {
        await env.DB.prepare(`
            DELETE FROM recent_visits
            WHERE visitor_hash = ?
        `).bind(stableVisitorHash).run();
    }

    return json(request, env, await getStats(env), 200, { 'Cache-Control': 'no-store' });
}

async function exportData(request, env) {
    const authorization = request.headers.get('Authorization') || '';
    if (!env.EXPORT_TOKEN || authorization !== `Bearer ${env.EXPORT_TOKEN}`) {
        return json(request, env, { error: 'Unauthorized' }, 401);
    }
    const [locations, daily, recentVisits] = await env.DB.batch([
        env.DB.prepare('SELECT * FROM locations ORDER BY first_seen'),
        env.DB.prepare('SELECT * FROM daily_locations ORDER BY day, location_key'),
        env.DB.prepare(`
            SELECT id, visited_at, location_key, country_code, region, city,
                   latitude, longitude, visits
            FROM recent_visits
            ORDER BY visited_at, id
        `)
    ]);
    const date = new Date().toISOString().slice(0, 10);
    return json(request, env, {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        locations: locations.results,
        dailyLocations: daily.results,
        recentVisits: recentVisits.results
    }, 200, {
        'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="visitor-map-${date}.json"`
    });
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: corsHeaders(request, env) });
        }
        if (url.pathname === '/api/visit' && request.method === 'POST') {
            return recordVisit(request, env);
        }
        if (url.pathname === '/api/stats' && request.method === 'GET') {
            return json(request, env, await getStats(env), 200, {
                'Cache-Control': 'public, max-age=60'
            });
        }
        if (url.pathname === '/api/social' && request.method === 'GET') {
            return socialStats(request, env);
        }
        if (url.pathname === '/api/social/refresh' && request.method === 'POST') {
            return refreshSocialStatsFromDeployment(request, env);
        }
        if (url.pathname === '/api/export' && request.method === 'GET') {
            return exportData(request, env);
        }
        if (url.pathname === '/health') {
            return json(request, env, { ok: true });
        }
        return json(request, env, { error: 'Not found' }, 404);
    },

    async scheduled(_controller, env) {
        await env.DB.prepare(`
            DELETE FROM visitor_days
            WHERE day < date('now', '-8 days')
        `).run();
    }
};
