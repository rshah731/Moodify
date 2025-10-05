function detectMood() {
    const input = document.getElementById("moodInput").value.toLowerCase();
    let mood = "neutral";

    // Simple keyword matching
    if (input.includes("happy") || input.includes("excited") || input.includes("joy")) {
        mood = "happy";
    } else if (input.includes("sad") || input.includes("down") || input.includes("depressed")) {
        mood = "sad";
    } else if (input.includes("tired") || input.includes("relax") || input.includes("chill")) {
        mood = "chill";
    } else if (input.includes("energetic") || input.includes("hype") || input.includes("pump")) {
        mood = "energetic";
    } else if (input.includes("focus") || input.includes("study") || input.includes("work")) {
        mood = "focus";
    }

    document.getElementById("detectedMood").innerText = `Detected mood: ${mood}`;
    // Call your playlist generator function here
    generatePlaylist(mood);
}

// --- CONFIG (replace) ---
const SPOTIFY_CLIENT_ID = "YOUR_SPOTIFY_CLIENT_ID";
const REDIRECT_URI = window.location.origin + window.location.pathname; // or explicit redirect URI
const SCOPES = [
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-private",
  "playlist-modify-public",
  "user-read-private",
  "user-library-read"
].join(" ");

// --- PKCE helpers ---
function base64UrlEncode(arrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(plain) {
  const encoder = new TextEncoder();
  const data = encoder.encode(plain);
  return await crypto.subtle.digest("SHA-256", data);
}

function generateCodeVerifier() {
  const array = new Uint8Array(64);
  crypto.getRandomValues(array);
  return base64UrlEncode(array).slice(0,128);
}

async function generateCodeChallenge(verifier) {
  const hashed = await sha256(verifier);
  return base64UrlEncode(hashed);
}

// --- Auth flow ---
async function redirectToSpotifyAuth() {
  const codeVerifier = generateCodeVerifier();
  sessionStorage.setItem("pkce_code_verifier", codeVerifier);
  const codeChallenge = await generateCodeChallenge(codeVerifier);

  const params = new URLSearchParams({
    response_type: "code",
    client_id: SPOTIFY_CLIENT_ID,
    scope: SCOPES,
    redirect_uri: REDIRECT_URI,
    code_challenge_method: "S256",
    code_challenge: codeChallenge
  });

  window.location = `https://accounts.spotify.com/authorize?${params.toString()}`;
}

// Call this on page load — if redirected back with ?code=..., exchange it.
async function handleSpotifyCallback() {
  const query = new URLSearchParams(window.location.search);
  const code = query.get("code");
  const state = query.get("state");
  if (!code) return null;

  const codeVerifier = sessionStorage.getItem("pkce_code_verifier");
  if (!codeVerifier) throw new Error("PKCE verifier not found in sessionStorage.");

  // Exchange code for tokens
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: code,
    redirect_uri: REDIRECT_URI,
    client_id: SPOTIFY_CLIENT_ID,
    code_verifier: codeVerifier
  });

  // NOTE: This POST might be CORS-blocked by Spotify. If you get CORS errors, use a small serverless token-exchange endpoint.
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error("Token exchange failed: " + text);
  }
  const json = await res.json();
  // contains access_token, token_type, scope, expires_in, refresh_token (if available)
  sessionStorage.setItem("spotify_token", JSON.stringify({
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expires_at: Date.now() + (json.expires_in * 1000) - 60000 // expire 1min early
  }));
  // clear code from URL
  history.replaceState({}, document.title, REDIRECT_URI);
  return json.access_token;
}

async function getAccessToken() {
  const raw = sessionStorage.getItem("spotify_token");
  if (!raw) return null;
  const saved = JSON.parse(raw);
  if (Date.now() < saved.expires_at) return saved.access_token;

  // refresh token flow
  if (!saved.refresh_token) return null;
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: saved.refresh_token,
    client_id: SPOTIFY_CLIENT_ID
  });

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });

  if (!res.ok) {
    sessionStorage.removeItem("spotify_token");
    throw new Error("Refresh token failed");
  }
  const json = await res.json();
  saved.access_token = json.access_token;
  saved.expires_at = Date.now() + (json.expires_in * 1000) - 60000;
  // refresh_token may or may not be returned
  if (json.refresh_token) saved.refresh_token = json.refresh_token;
  sessionStorage.setItem("spotify_token", JSON.stringify(saved));
  return saved.access_token;
}

// --- Spotify API helpers ---
async function apiGet(path, params = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Not authenticated");
  const url = new URL(`https://api.spotify.com/v1${path}`);
  Object.keys(params).forEach(k => url.searchParams.append(k, params[k]));
  const res = await fetch(url.toString(), {
    headers: { "Authorization": `Bearer ${token}` }
  });
  if (res.status === 401) { sessionStorage.removeItem("spotify_token"); throw new Error("Unauthorized"); }
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

async function apiPost(path, body) {
  const token = await getAccessToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// --- Data-gathering helpers (pagination + batching) ---
async function getCurrentUser() {
  return apiGet("/me");
}

async function getAllPlaylists() {
  let playlists = [];
  let urlParams = { limit: 50, offset: 0 };
  while (true) {
    const res = await apiGet("/me/playlists", urlParams);
    playlists.push(...res.items);
    if (!res.next) break;
    urlParams.offset += res.items.length;
  }
  return playlists;
}

// fetch tracks for a playlist (returns array of track objects)
async function getTracksFromPlaylist(playlistId) {
  const tracks = [];
  let offset = 0;
  while (true) {
    const res = await apiGet(`/playlists/${playlistId}/tracks`, { limit: 100, offset });
    tracks.push(...res.items.map(i => i.track).filter(Boolean));
    if (!res.next) break;
    offset += res.items.length;
  }
  return tracks;
}

// fetch audio features for up to 100 track IDs at once
async function getAudioFeaturesFor(trackIds) {
  const batches = [];
  for (let i = 0; i < trackIds.length; i += 100) {
    batches.push(trackIds.slice(i, i + 100));
  }
  const results = [];
  for (const batch of batches) {
    const res = await apiGet("/audio-features", { ids: batch.join(",") });
    results.push(...res.audio_features);
  }
  return results;
}

// --- Mood mapping and scoring ---
const MOOD_TARGETS = {
  happy:   { valence: 0.75, energy: 0.7, danceability: 0.6, tempo: 110 },
  sad:     { valence: 0.2,  energy: 0.35, danceability: 0.35, tempo: 75 },
  chill:   { valence: 0.5,  energy: 0.25, danceability: 0.4, tempo: 80 },
  energetic:{valence:0.6,  energy: 0.9,  danceability: 0.8, tempo: 138 },
  focus:   { valence: 0.45, energy: 0.35, instrumentalness: 0.6, tempo: 75 },
  neutral: { valence: 0.5,  energy: 0.5,  danceability: 0.5, tempo: 100 }
};

function scoreFeatureMatch(audio, target) {
  // normalize tempo roughly by dividing by 200 so it fits 0..1
  const tempoNorm = (audio.tempo || 0) / 200;
  const targetTempoNorm = (target.tempo || 100) / 200;

  // pick features present in target
  let diffs = [];
  if (target.valence !== undefined) diffs.push(Math.pow((audio.valence || 0) - target.valence, 2));
  if (target.energy !== undefined) diffs.push(Math.pow((audio.energy || 0) - target.energy, 2));
  if (target.danceability !== undefined) diffs.push(Math.pow((audio.danceability || 0) - target.danceability, 2));
  if (target.instrumentalness !== undefined) diffs.push(Math.pow((audio.instrumentalness || 0) - target.instrumentalness, 2));
  // tempo
  diffs.push(Math.pow(tempoNorm - targetTempoNorm, 2));

  // smaller is better; return Euclidean distance
  return Math.sqrt(diffs.reduce((s, x) => s + x, 0));
}

// --- Core generation: collect user's tracks from their playlists, score, create playlist ---
async function generatePlaylistForMood(mood, targetCount = 25) {
  const user = await getCurrentUser();
  const playlists = await getAllPlaylists();

  // collect tracks from user's playlists only
  const trackMap = new Map(); // id -> track object (keep first seen)
  for (const pl of playlists) {
    const tracks = await getTracksFromPlaylist(pl.id);
    for (const t of tracks) {
      if (!t || !t.id) continue;
      if (!trackMap.has(t.id)) trackMap.set(t.id, t);
    }
  }
  const trackIds = Array.from(trackMap.keys());
  if (trackIds.length === 0) throw new Error("No tracks found in user's playlists.");

  // get audio features in batches
  const audioFeatures = await getAudioFeaturesFor(trackIds);
  // combine and compute score
  const scored = [];
  for (const af of audioFeatures) {
    if (!af || !af.id) continue;
    const track = trackMap.get(af.id);
    if (!track) continue;
    const score = scoreFeatureMatch(af, MOOD_TARGETS[mood] || MOOD_TARGETS.neutral);
    scored.push({ id: af.id, uri: track.uri, name: track.name, artists: track.artists.map(a=>a.name).join(", "), score });
  }
  // pick top targetCount (lowest distance)
  scored.sort((a,b) => a.score - b.score);
  const chosen = scored.slice(0, targetCount);

  // create playlist and add tracks
  const newPlaylist = await apiPost(`/users/${user.id}/playlists`, {
    name: `Moodify: ${mood} — ${new Date().toLocaleDateString()}`,
    description: `Generated by Moodify for mood "${mood}"`,
    public: false
  });
  // add tracks in batches of 100
  for (let i = 0; i < chosen.length; i += 100) {
    const batch = chosen.slice(i, i+100);
    await apiPost(`/playlists/${newPlaylist.id}/tracks`, { uris: batch.map(x=>x.uri) });
  }
  return { playlist: newPlaylist, chosen };
}

// Frontend wrapper to be called from UI. This replaces the earlier Cloudflare worker
// code which belonged in a separate serverless file. The UI calls `generatePlaylist(mood)`
// (detectMood does this) so provide that function and expose the auth helpers.
async function generatePlaylist(mood, targetCount = 25) {
  const btn = document.getElementById("animateBtn");
  const origText = btn ? btn.innerText : null;
  try {
    if (btn) {
      btn.disabled = true;
      btn.innerText = "Generating...";
    }
    const result = await generatePlaylistForMood(mood, targetCount);
    const url = result.playlist.external_urls && result.playlist.external_urls.spotify;
    if (url) {
      // open the created playlist in a new tab
      window.open(url, "_blank");
    } else {
      alert("Playlist created (no URL returned)");
    }
    return result;
  } catch (err) {
    console.error("generatePlaylist error:", err);
    alert("Failed to generate playlist: " + (err.message || err));
    throw err;
  } finally {
    if (btn) {
      btn.disabled = false;
      if (origText) btn.innerText = origText;
    }
  }
}

// Expose some functions to the global window so your `index.html` inline script can call them
window.redirectToSpotifyAuth = redirectToSpotifyAuth;
window.handleSpotifyCallback = handleSpotifyCallback;
window.generatePlaylist = generatePlaylist;
