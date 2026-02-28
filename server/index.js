require('dotenv').config();
const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

const URI = process.env.REACT_APP_MONGODB_URI || process.env.MONGODB_URI || process.env.REACT_APP_MONGO_URI;
const DB = 'chatapp';

let db;

async function connect() {
  const client = await MongoClient.connect(URI);
  db = client.db(DB);
  console.log('MongoDB connected');
}

app.get('/', (req, res) => {
  res.send(`
    <html>
      <body style="font-family:sans-serif;padding:2rem;background:#00356b;color:white;min-height:100vh;display:flex;align-items:center;justify-content:center;margin:0">
        <div style="text-align:center">
          <h1>Chat API Server</h1>
          <p>Backend is running. Use the React app at <a href="http://localhost:3000" style="color:#ffd700">localhost:3000</a></p>
          <p><a href="/api/status" style="color:#ffd700">Check DB status</a></p>
        </div>
      </body>
    </html>
  `);
});

app.get('/api/status', async (req, res) => {
  try {
    const usersCount = await db.collection('users').countDocuments();
    const sessionsCount = await db.collection('sessions').countDocuments();
    res.json({ usersCount, sessionsCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Users ────────────────────────────────────────────────────────────────────

app.post('/api/users', async (req, res) => {
  try {
    const { username, password, email, firstName, lastName } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const fName = firstName ? String(firstName).trim() : '';
    const lName = lastName ? String(lastName).trim() : '';
    if (!fName || !lName)
      return res.status(400).json({ error: 'First name and last name are required' });
    const name = String(username).trim().toLowerCase();
    const existing = await db.collection('users').findOne({ username: name });
    if (existing) return res.status(400).json({ error: 'Username already exists' });
    const hashed = await bcrypt.hash(password, 10);
    await db.collection('users').insertOne({
      username: name,
      password: hashed,
      email: email ? String(email).trim().toLowerCase() : null,
      firstName: fName,
      lastName: lName,
      createdAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = username.trim().toLowerCase();
    const user = await db.collection('users').findOne({ username: name });
    if (!user) return res.status(401).json({ error: 'User not found' });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid password' });
    res.json({
      ok: true,
      username: name,
      firstName: user.firstName || '',
      lastName: user.lastName || '',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Sessions ─────────────────────────────────────────────────────────────────

app.get('/api/sessions', async (req, res) => {
  try {
    const { username } = req.query;
    if (!username) return res.status(400).json({ error: 'username required' });
    const sessions = await db
      .collection('sessions')
      .find({ username })
      .sort({ createdAt: -1 })
      .toArray();
    res.json(
      sessions.map((s) => ({
        id: s._id.toString(),
        agent: s.agent || null,
        title: s.title || null,
        createdAt: s.createdAt,
        messageCount: (s.messages || []).length,
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions', async (req, res) => {
  try {
    const { username, agent } = req.body;
    if (!username) return res.status(400).json({ error: 'username required' });
    const { title } = req.body;
    const result = await db.collection('sessions').insertOne({
      username,
      agent: agent || null,
      title: title || null,
      createdAt: new Date().toISOString(),
      messages: [],
    });
    res.json({ id: result.insertedId.toString() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', async (req, res) => {
  try {
    await db.collection('sessions').deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id/title', async (req, res) => {
  try {
    const { title } = req.body;
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { title } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Messages ─────────────────────────────────────────────────────────────────

app.post('/api/messages', async (req, res) => {
  try {
    const { session_id, role, content, imageData, charts, toolCalls } = req.body;
    if (!session_id || !role || content === undefined)
      return res.status(400).json({ error: 'session_id, role, content required' });
    const msg = {
      role,
      content,
      timestamp: new Date().toISOString(),
      ...(imageData && {
        imageData: Array.isArray(imageData) ? imageData : [imageData],
      }),
      ...(charts?.length && { charts }),
      ...(toolCalls?.length && { toolCalls }),
    };
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(session_id) },
      { $push: { messages: msg } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const { session_id } = req.query;
    if (!session_id) return res.status(400).json({ error: 'session_id required' });
    const doc = await db
      .collection('sessions')
      .findOne({ _id: new ObjectId(session_id) });
    const raw = doc?.messages || [];
    const msgs = raw.map((m, i) => {
      const arr = m.imageData
        ? Array.isArray(m.imageData)
          ? m.imageData
          : [m.imageData]
        : [];
      return {
        id: `${doc._id}-${i}`,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
        images: arr.length
          ? arr.map((img) => ({ data: img.data, mimeType: img.mimeType }))
          : undefined,
        charts: m.charts?.length ? m.charts : undefined,
        toolCalls: m.toolCalls?.length ? m.toolCalls : undefined,
      };
    });
    res.json(msgs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── YouTube Channel Download (SSE) ───────────────────────────────────────────

function parseIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const h = parseInt(match[1] || '0', 10);
  const m = parseInt(match[2] || '0', 10);
  const s = parseInt(match[3] || '0', 10);
  return h * 3600 + m * 60 + s;
}

async function getChannelIdFromUrl(channelUrl, apiKey) {
  const url = new URL(channelUrl);
  const pathname = url.pathname.replace(/\/+$/, '');
  if (pathname.startsWith('/channel/')) {
    const id = pathname.replace('/channel/', '').trim();
    return id || null;
  }
  if (pathname.startsWith('/@')) {
    const handle = pathname.slice(1);
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent(handle)}&key=${apiKey}`
    );
    const data = await res.json();
    const channel = data.items?.[0];
    return channel?.id || null;
  }
  if (pathname.startsWith('/c/') || pathname.startsWith('/user/')) {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/channels?part=id&forUsername=${encodeURIComponent(pathname.split('/').pop())}&key=${apiKey}`
    );
    const data = await res.json();
    const channel = data.items?.[0];
    return channel?.id || null;
  }
  return null;
}

async function fetchTranscript(videoId) {
  try {
    const { YoutubeTranscript } = await import('youtube-transcript');
    const list = await YoutubeTranscript.fetchTranscript(videoId);
    return Array.isArray(list) ? list.map((e) => e.text).join(' ') : '';
  } catch {
    return '';
  }
}

// Normalize YouTube URL to canonical form and extract video ID for validation
function extractVideoId(url) {
  if (!url || typeof url !== 'string') return null;
  const u = url.trim();
  const m = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

// Fetch video data from URLs (no API key required)
app.post('/api/youtube/fetch-by-url/stream', async (req, res) => {
  let urls = req.body.urls;
  if (Array.isArray(urls)) urls = urls.map((u) => String(u).trim()).filter(Boolean);
  else if (typeof urls === 'string') urls = urls.split(/\n/).map((u) => u.trim()).filter(Boolean);
  else urls = [];
  urls = [...new Set(urls)].slice(0, 100);
  if (!urls.length) {
    return res.status(400).json({ error: 'At least one YouTube video URL is required' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    if (typeof res.flush === 'function') res.flush();
  };

  try {
    const ytdl = (await import('@distube/ytdl-core')).default;
    const videos = [];
    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      const videoId = extractVideoId(url);
      send('progress', { current: i + 1, total: urls.length, message: `Fetching video ${i + 1}/${urls.length}` });
      if (!videoId) {
        continue;
      }
      try {
        const info = await ytdl.getBasicInfo(url);
        const v = info?.videoDetails;
        if (!v) continue;
        let transcript = '';
        try {
          transcript = await fetchTranscript(videoId);
        } catch (_) {}
        const thumb = v.thumbnails?.length ? v.thumbnails[v.thumbnails.length - 1]?.url : '';
        videos.push({
          video_id: videoId,
          title: v.title || '',
          description: v.shortDescription || v.description || '',
          transcript,
          duration: parseInt(v.lengthSeconds || '0', 10),
          release_date: v.publishDate || '',
          view_count: parseInt(v.viewCount || '0', 10),
          like_count: parseInt(v.likeCount || '0', 10),
          comment_count: parseInt(v.commentCount || '0', 10),
          video_url: `https://www.youtube.com/watch?v=${videoId}`,
          thumbnail_url: thumb || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        });
      } catch (err) {
        console.warn('[youtube fetch]', url, err.message);
      }
    }
    send('done', { videos });
  } catch (err) {
    send('error', { message: err.message || 'Fetch failed' });
  }
  res.end();
});

// Optional: channel-based download (requires YOUTUBE_API_KEY in .env)
app.post('/api/youtube/download/stream', async (req, res) => {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Channel download requires YOUTUBE_API_KEY in .env. Use the video URL(s) option instead (no key needed).' });
  }
  const { channelUrl, maxVideos = 10 } = req.body;
  const max = Math.min(100, Math.max(1, parseInt(maxVideos, 10) || 10));

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    if (typeof res.flush === 'function') res.flush();
  };

  try {
    const channelId = await getChannelIdFromUrl(channelUrl, apiKey);
    if (!channelId) {
      send('error', { message: 'Could not resolve channel from URL' });
      return res.end();
    }

    const chRes = await fetch(
      `https://www.googleapis.com/youtube/v3/channels?part=contentDetails,snippet&id=${channelId}&key=${apiKey}`
    );
    const chData = await chRes.json();
    const uploadsId = chData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploadsId) {
      send('error', { message: 'Channel has no uploads playlist' });
      return res.end();
    }

    const videoIds = [];
    let pageToken = '';
    while (videoIds.length < max) {
      const listUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${uploadsId}&maxResults=${Math.min(50, max - videoIds.length)}&key=${apiKey}${pageToken ? `&pageToken=${pageToken}` : ''}`;
      const listRes = await fetch(listUrl);
      const listData = await listRes.json();
      const items = listData.items || [];
      for (const it of items) {
        if (it.contentDetails?.videoId) videoIds.push(it.contentDetails.videoId);
        if (videoIds.length >= max) break;
      }
      pageToken = listData.nextPageToken || '';
      if (!pageToken) break;
    }

    const videos = [];
    for (let i = 0; i < videoIds.length; i++) {
      const id = videoIds[i];
      send('progress', { current: i + 1, total: videoIds.length, message: `Fetching video ${i + 1}/${videoIds.length}` });

      const vRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${id}&key=${apiKey}`
      );
      const vData = await vRes.json();
      const item = vData.items?.[0];
      if (!item) continue;

      const snippet = item.snippet || {};
      const stats = item.statistics || {};
      const contentDetails = item.contentDetails || {};
      const durationSeconds = parseIsoDuration(contentDetails.duration);
      const publishedAt = snippet.publishedAt || '';

      let transcript = '';
      try {
        transcript = await fetchTranscript(id);
      } catch (_) {}

      videos.push({
        video_id: id,
        title: snippet.title || '',
        description: snippet.description || '',
        transcript,
        duration: durationSeconds,
        release_date: publishedAt,
        view_count: parseInt(stats.viewCount || '0', 10),
        like_count: parseInt(stats.likeCount || '0', 10),
        comment_count: parseInt(stats.commentCount || '0', 10),
        video_url: `https://www.youtube.com/watch?v=${id}`,
        thumbnail_url: snippet.thumbnails?.medium?.url || snippet.thumbnails?.default?.url || '',
      });
    }

    send('done', { videos });
  } catch (err) {
    send('error', { message: err.message || 'Download failed' });
  }
  res.end();
});

// ── Upload channel JSON (for tools) ───────────────────────────────────────────

const UPLOADS_DIR = path.join(process.cwd(), 'data', 'uploads');

app.post('/api/uploads/json', async (req, res) => {
  try {
    const { username, data } = req.body;
    if (!username) return res.status(400).json({ error: 'username required' });
    const dir = path.join(UPLOADS_DIR, String(username).replace(/[^a-z0-9_-]/gi, '_'));
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, 'latest.json');
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    fs.writeFileSync(filePath, payload, 'utf8');
    res.json({ ok: true, path: filePath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── OpenAI generate image ─────────────────────────────────────────────────────

app.post('/api/openai/generate-image', async (req, res) => {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return res.status(503).json({ error: 'Image generation is optional. Add OPENAI_API_KEY to .env to enable it.' });
    const OpenAI = (await import('openai')).default;
    const openai = new OpenAI({ apiKey });
    const { prompt, imageBase64 } = req.body;
    if (!prompt || typeof prompt !== 'string') return res.status(400).json({ error: 'prompt required' });

    if (imageBase64) {
      try {
        const tmpPath = path.join(require('os').tmpdir(), `anchor-${Date.now()}.png`);
        fs.writeFileSync(tmpPath, Buffer.from(imageBase64, 'base64'));
        const resp = await openai.images.edit({
          model: 'dall-e-2',
          image: fs.createReadStream(tmpPath),
          prompt: prompt.slice(0, 1000),
          n: 1,
          size: '1024x1024',
        });
        try { fs.unlinkSync(tmpPath); } catch (_) {}
        const url = resp.data?.[0]?.url;
        if (url) return res.json({ imageUrl: url, b64: null });
      } catch (_) {
        // fallback to generate if edit fails (e.g. invalid image)
      }
    }

    const resp = await openai.images.generate({
      model: 'dall-e-3',
      prompt: prompt.slice(0, 4000),
      n: 1,
      size: '1024x1024',
    });
    const url = resp.data?.[0]?.url;
    const b64 = resp.data?.[0]?.b64_json;
    res.json({ imageUrl: url || null, b64: b64 || null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;

connect()
  .then(() => {
    app.listen(PORT, () => console.log(`Server on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
