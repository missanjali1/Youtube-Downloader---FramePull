import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

const FORMAT_GUIDE = [
  {
    resolution: '2160p 4K (60fps)',
    dimensions: '3840 × 2160',
    streams: 'VP9 / AV1 + Opus or AAC',
    container: 'MP4 / MKV / WEBM',
    notes: 'Adaptive video and audio streams are merged losslessly via FFmpeg.',
  },
  {
    resolution: '1440p QHD (60fps)',
    dimensions: '2560 × 1440',
    streams: 'VP9 / AV1 + Opus or AAC',
    container: 'MP4 / MKV / WEBM',
    notes: 'Crisp high-bitrate stream suited for desktop displays and editing.',
  },
  {
    resolution: '1080p Full HD',
    dimensions: '1920 × 1080',
    streams: 'H.264 / VP9 + AAC',
    container: 'MP4 / MKV',
    notes: 'Universal compatibility across macOS, Windows, iOS, and Android.',
  },
  {
    resolution: '720p HD',
    dimensions: '1280 × 720',
    streams: 'H.264 + AAC',
    container: 'MP4',
    notes: 'Fast downloads with balanced file size for playlists.',
  },
  {
    resolution: 'Audio Only',
    dimensions: 'Up to 320 kbps',
    streams: 'MP3 / M4A / Opus',
    container: 'MP3 / M4A / OPUS',
    notes: 'Direct audio extraction or FFmpeg transcoding at highest bitrate, with optional start/end timestamp trimming.',
  },
  {
    resolution: 'Subtitle Tracks',
    dimensions: 'Multi-language',
    streams: 'Manual + Auto Captions',
    container: 'SRT / VTT',
    notes: 'Export sidecar tracks (.zip), embed directly into video, or download subtitles only.',
  },
  {
    resolution: 'Thumbnail Images',
    dimensions: 'Up to 1280 × 720',
    streams: 'Original / FFmpeg',
    container: 'JPG / WEBP',
    notes: 'Download HD thumbnails directly, bundle as sidecar files (.zip), or embed as cover art.',
  },
];

const CLI_RECIPES = [
  {
    title: 'Single video in 4K MP4',
    command:
      'yt-dlp -f "bestvideo[height<=2160]+bestaudio/best" --merge-output-format mp4 -o "%(title)s.%(ext)s" "YOUTUBE_URL"',
  },
  {
    title: 'Full playlist in 1080p MP4 with numbered filenames',
    command:
      'yt-dlp -f "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=1080]+bestaudio/best" --merge-output-format mp4 -o "%(playlist_index)02d - %(title)s.%(ext)s" "PLAYLIST_URL"',
  },
  {
    title: 'Playlist as 320 kbps MP3 audio archive',
    command:
      'yt-dlp -f bestaudio -x --audio-format mp3 --audio-quality 0 -o "%(playlist_index)02d - %(title)s.%(ext)s" "PLAYLIST_URL"',
  },
];

export function FormatsReference() {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const copyText = async (cmd: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <section className="space-y-8">
      <div className="border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <h2 className="font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
          Supported Resolutions &amp; Containers
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-neutral-600 dark:text-neutral-400">
          YouTube delivers 1080p, 1440p, and 4K videos as separate adaptive video and audio tracks. FramePull uses
          FFmpeg on the server to mux both tracks into a single playable file without re-encoding video frames.
        </p>
      </div>

      <div className="surface-3d overflow-hidden rounded-xl">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <th className="py-3 pl-4 pr-3 font-medium">Profile</th>
                <th className="px-3 py-3 font-medium">Dimensions / Bitrate</th>
                <th className="px-3 py-3 font-medium">Codecs</th>
                <th className="px-3 py-3 font-medium">Containers</th>
                <th className="py-3 pl-3 pr-4 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {FORMAT_GUIDE.map((row) => (
                <tr key={row.resolution} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/40">
                  <td className="py-3.5 pl-4 pr-3 font-medium text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                    {row.resolution}
                  </td>
                  <td className="px-3 py-3.5 font-mono text-xs text-neutral-600 dark:text-neutral-400 tabular-nums whitespace-nowrap">
                    {row.dimensions}
                  </td>
                  <td className="px-3 py-3.5 font-mono text-xs text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                    {row.streams}
                  </td>
                  <td className="px-3 py-3.5 font-mono text-xs text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                    {row.container}
                  </td>
                  <td className="py-3.5 pl-3 pr-4 text-xs text-neutral-600 dark:text-neutral-400">
                    {row.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="font-display text-lg font-bold text-neutral-900 dark:text-neutral-100">
          Local yt-dlp Command Reference
        </h3>
        <div className="surface-3d divide-y divide-neutral-200 dark:divide-neutral-800 overflow-hidden rounded-xl">
          {CLI_RECIPES.map((recipe, idx) => (
            <div key={recipe.title} className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{recipe.title}</span>
                <button
                  type="button"
                  onClick={() => copyText(recipe.command, idx)}
                  className="btn-3d-neutral inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-neutral-700 dark:text-neutral-200 whitespace-nowrap shrink-0"
                >
                  {copiedIdx === idx ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedIdx === idx ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="input-3d-well overflow-x-auto rounded-lg px-3 py-2 font-mono text-xs text-neutral-700 dark:text-neutral-300">
                <code>{recipe.command}</code>
              </pre>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
