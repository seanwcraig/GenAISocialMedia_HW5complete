// Tool declarations for Gemini (YouTube analysis). Names must match public/prompt_chat.txt.

export const YOUTUBE_TOOL_DECLARATIONS = [
  {
    name: 'generateImage',
    description:
      'Generate an image from a text prompt. Optionally use an anchor image (base64) to guide style. Use when the user asks to create an image, illustrate something, or generate a picture. Returns image URL or base64 for display.',
    parameters: {
      type: 'OBJECT',
      properties: {
        prompt: { type: 'STRING', description: 'Text description of the image to generate.' },
        imageBase64: { type: 'STRING', description: 'Optional. Base64-encoded anchor image data (e.g. from user upload).' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'plot_metric_vs_time',
    description:
      'Plot a numeric metric (view_count, like_count, comment_count, duration) vs release_date for the loaded channel videos. Use when the user asks for a time trend, views over time, or chart of a metric vs date.',
    parameters: {
      type: 'OBJECT',
      properties: {
        metric: {
          type: 'STRING',
          description: 'Numeric field name: view_count, like_count, comment_count, or duration.',
        },
      },
      required: ['metric'],
    },
  },
  {
    name: 'play_video',
    description:
      'Return the video to play from channel data. User can specify by title match (e.g. "asbestos video"), ordinal ("first", "play #3"), or "most viewed". Returns title, thumbnail_url, video_url for the UI to render a clickable card.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'How to find the video: title substring, ordinal like "first"/"second"/"#3", or "most viewed".',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'compute_stats_json',
    description:
      'Compute count, mean, median, std (sample), min, max for a numeric field (view_count, like_count, comment_count, duration) in the loaded channel JSON. Use for "stats", "average", "distribution".',
    parameters: {
      type: 'OBJECT',
      properties: {
        field: {
          type: 'STRING',
          description: 'Numeric field name: view_count, like_count, comment_count, or duration.',
        },
      },
      required: ['field'],
    },
  },
];

const NUMERIC_FIELDS = ['view_count', 'like_count', 'comment_count', 'duration'];

function getVideos(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.videos)) return data.videos;
  return [];
}

function median(sorted) {
  if (!sorted.length) return 0;
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[m - 1] + sorted[m]) / 2 : sorted[m];
}

export async function executeYoutubeTool(toolName, args, videos, options = {}) {
  const { callGenerateImage } = options;
  const list = getVideos(videos);
  switch (toolName) {
    case 'generateImage': {
      if (typeof callGenerateImage !== 'function')
        return { error: 'Image generation not available' };
      const result = await callGenerateImage(args.prompt || '', args.imageBase64 || null);
      return result;
    }
    case 'plot_metric_vs_time': {
      const metric = (args.metric || '').trim() || 'view_count';
          const key = NUMERIC_FIELDS.includes(metric) ? metric : 'view_count';
          const points = list
            .map((v) => {
              const x = v.release_date;
              const y = v[key] != null ? Number(v[key]) : null;
              if (x == null || y == null || isNaN(y)) return null;
              return { date: x, [key]: y, name: v.title ? v.title.slice(0, 30) : x };
            })
            .filter(Boolean)
            .sort((a, b) => new Date(a.date) - new Date(b.date));
          return { _chartType: 'metric_vs_time', metric: key, data: points };
    }
    case 'play_video': {
      const q = (args.query || '').trim().toLowerCase();
      if (!q) {
        const v = list[0];
        return v ? { _cardType: 'play_video', title: v.title, thumbnail_url: v.thumbnail_url, video_url: v.video_url } : { error: 'No videos loaded' };
      }
      if (q === 'most viewed' || q === 'most viewed video') {
        const sorted = [...list].sort((a, b) => (b.view_count || 0) - (a.view_count || 0));
        const v = sorted[0];
        return v ? { _cardType: 'play_video', title: v.title, thumbnail_url: v.thumbnail_url, video_url: v.video_url } : { error: 'No videos' };
      }
      const ordMatch = q.match(/(?:first|1st|#1|one)/i) || q.match(/(?:second|2nd|#2|two)/i) || q.match(/(?:third|3rd|#3|three)/i);
      const numMatch = q.match(/#(\d+)/) || q.match(/(\d+)(?:st|nd|rd|th)?\s*(?:video)?/i);
      if (numMatch) {
        const idx = parseInt(numMatch[1], 10);
        const v = list[idx - 1];
        return v ? { _cardType: 'play_video', title: v.title, thumbnail_url: v.thumbnail_url, video_url: v.video_url } : { error: `Video #${idx} not found` };
      }
      if (/first|1st|one/i.test(q)) {
        const v = list[0];
        return v ? { _cardType: 'play_video', title: v.title, thumbnail_url: v.thumbnail_url, video_url: v.video_url } : { error: 'No videos' };
      }
      if (/second|2nd|two/i.test(q)) {
        const v = list[1];
        return v ? { _cardType: 'play_video', title: v.title, thumbnail_url: v.thumbnail_url, video_url: v.video_url } : { error: 'Not enough videos' };
      }
      if (/third|3rd|three/i.test(q)) {
        const v = list[2];
        return v ? { _cardType: 'play_video', title: v.title, thumbnail_url: v.thumbnail_url, video_url: v.video_url } : { error: 'Not enough videos' };
      }
      const titleMatch = list.find((v) => (v.title || '').toLowerCase().includes(q));
      if (titleMatch)
        return { _cardType: 'play_video', title: titleMatch.title, thumbnail_url: titleMatch.thumbnail_url, video_url: titleMatch.video_url };
      return { error: `No video matching "${args.query}"` };
    }
    case 'compute_stats_json': {
      const field = (args.field || '').trim() || 'view_count';
          const key = NUMERIC_FIELDS.includes(field) ? field : 'view_count';
          const vals = list.map((v) => (v[key] != null ? Number(v[key]) : null)).filter((n) => n != null && !isNaN(n));
          if (!vals.length) return { error: `No numeric values for field "${key}"` };
          const sorted = [...vals].sort((a, b) => a - b);
          const count = vals.length;
          const mean = vals.reduce((a, b) => a + b, 0) / count;
          const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (count - 1 || 1);
          const std = Math.sqrt(variance);
          return {
            _tableType: 'stats',
            field: key,
            count,
            mean: +mean.toFixed(4),
            median: +median(sorted).toFixed(4),
            std: +std.toFixed(4),
            min: Math.min(...vals),
            max: Math.max(...vals),
            note: 'std is sample standard deviation',
          };
    }
    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}
