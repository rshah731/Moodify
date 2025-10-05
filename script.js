// Predefined mood keywords
const moodMap = {
    happy: ["happy vibes", "feel good", "sunny mood", "positive energy"],
    sad: ["sad songs", "rainy day", "heartbreak", "melancholy"],
    chill: ["lofi chill", "relax", "coffeehouse", "chill vibes"],
    energetic: ["workout mix", "party hits", "hype", "pump up"],
    focus: ["study playlist", "focus beats", "instrumental", "deep focus"],
    romantic: ["love songs", "romantic", "date night", "sweet tunes"],
    party: ["party hits", "dance", "club mix", "turn up"]
  };
  
  // Pick a random keyword for a given mood
  function pickKeyword(mood) {
    const keywords = moodMap[mood] || [mood];
    return keywords[Math.floor(Math.random() * keywords.length)];
  }
  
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
  
  // Fetch playlists from Node.js backend
  async function generatePlaylist() {
    const input = document.getElementById("moodInput").value.trim();
    const mood = detectMood(input);
    const keyword = pickKeyword(mood);
  
    try {
      const res = await fetch(`http://localhost:3000/playlists/${encodeURIComponent(keyword)}`);
      const playlists = await res.json();
      displayPlaylists(playlists);
    } catch (err) {
      console.error("Error fetching playlists:", err);
    }
  }
  
  // Display playlists with cover images and staggered fade-in
  function displayPlaylists(playlists) {
    const ul = document.getElementById("playlistList");
    ul.innerHTML = "";
  
    if (!playlists || playlists.length === 0) {
      ul.innerHTML = "<li>No playlists found.</li>";
      return;
    }
  
    playlists.forEach((pl, index) => {
      const li = document.createElement("li");
      const imgUrl = pl.images[0]?.url || "";
      li.innerHTML = `
        <a href="${pl.external_urls.spotify}" target="_blank">
          ${imgUrl ? `<img src="${imgUrl}" alt="${pl.name}">` : ""}
          <p>${pl.name}</p>
        </a>
      `;
      // Add animation delay to stagger fade-in
      li.style.animation = `fadeInUp 0.5s forwards`;
      li.style.animationDelay = `${index * 0.2}s`;
      ul.appendChild(li);
    });
  }
  