// Predefined mood keywords
const moodMapKeywords = {
  happy: ["happy vibes", "feel good", "sunny mood", "positive energy"],
  sad: ["sad songs", "rainy day", "heartbreak", "melancholy"],
  chill: ["lofi chill", "relax", "coffeehouse", "chill vibes"],
  energetic: ["workout mix", "party hits", "hype", "pump up"],
  focus: ["study playlist", "focus beats", "instrumental", "deep focus"],
  romantic: ["love songs", "romantic", "date night", "sweet tunes"],
  party: ["party hits", "dance", "club mix", "turn up"]
};

// Detect mood from input
function detectMood(input) {
  const text = input.toLowerCase();
  if (text.includes("happy") || text.includes("joy") || text.includes("excited")) return "happy";
  if (text.includes("sad") || text.includes("down") || text.includes("depressed")) return "sad";
  if (text.includes("chill") || text.includes("relax") || text.includes("tired")) return "chill";
  if (text.includes("energetic") || text.includes("hype") || text.includes("pump")) return "energetic";
  if (text.includes("focus") || text.includes("study") || text.includes("work")) return "focus";
  if (text.includes("romantic") || text.includes("love") || text.includes("date")) return "romantic";
  if (text.includes("party") || text.includes("dance") || text.includes("club")) return "party";
  return "happy"; // default fallback
}

// Pick a random keyword for a given mood
function pickKeyword(mood) {
  const keywords = moodMapKeywords[mood] || [mood];
  return keywords[Math.floor(Math.random() * keywords.length)];
}

// Display playlist tracks on the page
function displayTracks(tracks) {
  const ul = document.getElementById("playlistList");
  ul.innerHTML = "";

  if (!tracks || tracks.length === 0) {
    ul.innerHTML = "<li>No tracks found.</li>";
    return;
  }

  tracks.forEach((track, index) => {
    const li = document.createElement("li");
    const imgUrl = track.album.images[0]?.url || "";
    li.innerHTML = `
      <a href="${track.external_urls.spotify}" target="_blank">
        ${imgUrl ? `<img src="${imgUrl}" alt="${track.name}">` : ""}
        <p>${track.name} - ${track.artists.map(a => a.name).join(", ")}</p>
      </a>
    `;
    // Animation
    li.style.animation = `fadeInUp 0.5s forwards`;
    li.style.animationDelay = `${index * 0.1}s`;
    ul.appendChild(li);
  });
}

// Fetch tracks from your Node.js backend
async function generatePlaylist() {
  const input = document.getElementById("moodInput").value.trim();
  if (!input) return;

  const mood = detectMood(input);
  const keyword = pickKeyword(mood);

  try {
    // Call your backend
    const res = await fetch(`http://localhost:3000/recommendations/${mood}`);
    if (!res.ok) throw new Error("Failed to fetch tracks from backend");

    const tracks = await res.json();
    displayTracks(tracks);
  } catch (err) {
    console.error("Error fetching playlists:", err);
    const ul = document.getElementById("playlistList");
    ul.innerHTML = "<li>Error fetching playlists. Please try again later.</li>";
  }
}

// Event listener
document.getElementById("generateBtn").addEventListener("click", generatePlaylist);
